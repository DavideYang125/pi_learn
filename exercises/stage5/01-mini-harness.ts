/**
 * 阶段 5 毕业项目：Mini Coding Agent（落地实现）
 *
 * 运行: npx tsx stage5/01-mini-harness.ts [工作目录]
 * 试试: npx tsx stage5/01-mini-harness.ts <任意项目目录>
 *       > 这个目录里有什么？把所有 md 文件的标题汇总写到 summary.md
 * 命令: /cost 花费 · /model [provider/id] 列出/切换模型 · /back N 回跳 N 轮 · /clear 清空 · /quit 退出
 *
 * 对照 stage-5 任务表的完成情况:
 *   P0 REPL + 流式 + read_file/write_file/run_command + 每轮 token/成本打印
 *   P1 会话持久化   mini-session.jsonl，每行 {id,parentId,message}，追加式
 *   P1 权限门       run_command 命中危险模式时 beforeToolCall 人工确认 y/n
 *   P2 树状会话     id/parentId 链 + /back N 按记录链回跳；/clear 回到根
 *   P2 压缩         超 40 条消息自动总结成 1 条 + 保留最近 10 条
 *   P3 多模型       /model 运行中切换（有哪家 key 就注册哪家 provider）
 *   P3 跨厂商接力   留作练习：改造 maybeCompact，在压缩后把 agent.state.model 换成强模型
 *
 * 设计取舍（对照 pi，自测清单第 3 条会让你解释这些差异）:
 *   - 会话文件是唯一事实源（完整树，只追加）；压缩只改内存视图，/back 或重启
 *     都能取回原文。pi 的 /compact 把摘要写回会话文件：文件更小，但原文永久丢弃。
 *   - 权限门是"内置黑名单 + 同步询问"的最小实现；pi 把权限决策整个交给扩展系统
 *     （allowlist / 模式 / 审批回调），换来的灵活性见阶段 4。
 */

import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { appendFile, readFile, writeFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Agent, type AgentMessage, type AgentTool } from "@earendil-works/pi-agent-core";
import { createModels, Type, type Message } from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { zaiProvider } from "@earendil-works/pi-ai/providers/zai";
import { zaiCodingCnProvider } from "@earendil-works/pi-ai/providers/zai-coding-cn";

// 自动加载 exercises/.env（若存在）；没有时依赖 shell 里 export 的环境变量
try {
	process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
	// .env 不存在，跳过
}

const execAsync = promisify(exec);

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SESSION_FILE = path.join(SCRIPT_DIR, "mini-session.jsonl"); // exercises/**/*.jsonl 已被 gitignore
const CWD = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();

const COMPACT_AT = 40; // 消息总数超过它就触发压缩（P2）
const COMPACT_KEEP = 10; // 压缩时保留最近多少条原文

// ---------- 工具：描述文案就是提示词，写清楚边界行为 ----------

const readFileParams = Type.Object({ path: Type.String({ description: "Path relative to the workspace" }) });
const readFileTool: AgentTool<typeof readFileParams> = {
	name: "read_file",
	label: "Read",
	description: "Read a UTF-8 text file. Returns up to 8000 characters; longer files are truncated.",
	parameters: readFileParams,
	async execute(_id, params) {
		const full = path.resolve(CWD, params.path);
		const content = await readFile(full, "utf-8"); // 读不到会 throw -> 模型看到错误并自我修正
		const truncated = content.length > 8000 ? `${content.slice(0, 8000)}\n... (truncated)` : content;
		return { content: [{ type: "text", text: truncated }], details: { path: full } };
	},
};

const writeFileParams = Type.Object({
	path: Type.String({ description: "Path relative to the workspace" }),
	content: Type.String({ description: "Full file content" }),
});
const writeFileTool: AgentTool<typeof writeFileParams> = {
	name: "write_file",
	label: "Write",
	description: "Create or overwrite a file with the given UTF-8 content.",
	parameters: writeFileParams,
	async execute(_id, params) {
		const full = path.resolve(CWD, params.path);
		await writeFile(full, params.content, "utf-8");
		return { content: [{ type: "text", text: `Wrote ${params.content.length} chars to ${params.path}` }], details: { path: full } };
	},
};

const runCommandParams = Type.Object({ command: Type.String({ description: "Command line to run" }) });
const runCommandTool: AgentTool<typeof runCommandParams> = {
	name: "run_command",
	label: "Run",
	description:
		"Run a shell command in the workspace and return stdout/stderr. " +
		"Non-zero exit is reported as an error. Commands may take up to 30s. " +
		"Note: on Windows this runs cmd.exe syntax (dir, type), not bash.",
	parameters: runCommandParams,
	executionMode: "sequential",
	async execute(_id, params) {
		const { stdout, stderr } = await execAsync(params.command, {
			cwd: CWD,
			timeout: 30_000,
			maxBuffer: 1024 * 1024,
		});
		const out = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ""}`.slice(0, 4000) || "(no output)";
		return { content: [{ type: "text", text: out }], details: { command: params.command } };
	},
};

// ---------- P1 权限门：run_command 命中危险模式时人工确认 ----------
// 黑名单只是启发式（\\b 词边界避免 transform 误伤 rm 之类）；真正的门是人的眼睛。
// 对照 pi：pi 把权限决策整个交给扩展系统，这里内联一个最小版。

const DANGEROUS =
	/\b(rm|rmdir|del|rd|format|mkfs|dd|sudo|shutdown|reboot|iex)\b|remove-item|invoke-expression|git\s+(push|reset\s+--hard|clean|checkout\s+--|branch\s+-[dD])|npm\s+publish/i;

// ---------- 模型注册（P3：有哪家 key 就注册哪家，/model 才能切过去） ----------

const models = createModels();
if (process.env.DEEPSEEK_API_KEY) models.setProvider(deepseekProvider());
if (process.env.ZAI_API_KEY) models.setProvider(zaiProvider());
if (process.env.ZAI_CODING_CN_API_KEY) models.setProvider(zaiCodingCnProvider());
if (process.env.ANTHROPIC_API_KEY) models.setProvider(anthropicProvider());

const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";
const model = models.getModel(PROVIDER, MODEL_ID) ?? models.getModels()[0];
if (!model) throw new Error("没有可用模型：在 exercises/.env 里填 DEEPSEEK_API_KEY（或 ZAI/ANTHROPIC key）后重试");

// ---------- P1/P2 会话持久化与树状历史 ----------
// 文件是唯一事实源，只追加不修改，两种行：
//   普通行 {"id","parentId","message"}   message_end 时追加，串成一棵树
//   回跳行 {"type":"back","n"|"all"}     /back、/clear 时追加
// 启动时按行重放即恢复整棵树和"当前在哪条枝上"。/back 走记录链而不是截内存数组，
// 所以即使上下文已被压缩，也能从树上取回完整原文（见下面 maybeCompact 的取舍说明）。

type SessionRecord = { id: string; parentId: string | null; message: Message };
const records = new Map<string, SessionRecord>(); // id -> 记录（全树）
let leafId: string | null = null; // 当前活跃分支的叶

function activeBranch(): Message[] {
	const branch: Message[] = [];
	for (let id = leafId; id; ) {
		const rec = records.get(id);
		if (!rec) break; // 防御：文件损坏导致链断时停在断点
		branch.unshift(rec.message);
		id = rec.parentId;
	}
	return branch;
}

/** 从叶往回退 n 个 user 轮次（不满 n 轮则回到根）；n 为 "all" 直接回根。返回新的叶 id。 */
function walkBack(n: number | "all"): string | null {
	if (n === "all") return null;
	for (let id = leafId; id; ) {
		const rec = records.get(id);
		if (!rec) break;
		if (rec.message.role === "user" && --n <= 0) return rec.parentId;
		id = rec.parentId;
	}
	return null;
}

async function appendLine(line: unknown) {
	await appendFile(SESSION_FILE, `${JSON.stringify(line)}\n`, "utf-8");
}

/** message_end 时把消息挂到当前叶下。system 消息跳过：agent 每次启动会自动重建。 */
async function persistMessage(message: AgentMessage) {
	if (message.role === "system") return;
	const id = randomUUID();
	await appendLine({ id, parentId: leafId, message });
	records.set(id, { id, parentId: leafId, message: message as Message });
	leafId = id;
}

// 启动：重放会话文件，恢复树与活跃分支
try {
	for (const line of (await readFile(SESSION_FILE, "utf-8")).split("\n")) {
		if (!line.trim()) continue;
		const entry = JSON.parse(line) as {
			type?: "back";
			id?: string;
			parentId?: string | null;
			n?: number | "all";
			message?: { role?: string };
		};
		if (entry.type === "back") {
			leafId = walkBack(entry.n ?? 1);
		} else if (typeof entry.id === "string" && entry.parentId !== undefined && entry.message?.role && entry.message.role !== "system") {
			// 结构检查 + 孤儿记录（parentId 指向不存在的行，多半是写入中断）直接丢弃
			if (entry.parentId === null || records.has(entry.parentId)) {
				records.set(entry.id, { id: entry.id, parentId: entry.parentId ?? null, message: entry.message as Message });
				leafId = entry.id;
			}
		}
	}
} catch {
	// 首次运行没有会话文件，从空历史开始
}
const history = activeBranch();

// ---------- P0 成本统计：本次运行 + 恢复出来的活跃分支历史一起累计 ----------

let tokensIn = 0;
let tokensOut = 0;
let costTotal = 0;
for (const m of history) {
	if (m.role !== "assistant" || !m.usage) continue; // usage 挂在 assistant 消息上（字段见 pi-ai 的 Usage）
	tokensIn += m.usage.input;
	tokensOut += m.usage.output;
	costTotal += m.usage.cost.total;
}

// ---------- Agent 组装（含 P1 权限门） ----------

// stdin 统一走一个行队列：readline 的 question() 有个坑——question 挂起之前到达的行
// 只会进 "line" 事件，之后的 question() 拿不到（管道/脚本输入必现丢单；人类敲键盘感知不到）。
// 所以这里自己排队，交互和管道输入行为一致，EOF（Ctrl+D / 输入结束）视为 /quit。

const rl = readline.createInterface({ input, output });
const lineQueue: string[] = [];
let lineWaiter: ((line: string | null) => void) | null = null;
let stdinClosed = false;
rl.on("line", (l) => {
	const w = lineWaiter;
	if (w) {
		lineWaiter = null;
		w(l);
	} else lineQueue.push(l);
});
rl.on("close", () => {
	stdinClosed = true;
	const w = lineWaiter;
	if (w) {
		lineWaiter = null;
		w(null);
	}
});

/** 读一行输入；stdin 已结束返回 null。先吐队列里已有的行，再等新行。 */
async function readLine(prompt: string): Promise<string | null> {
	const queued = lineQueue.shift();
	if (queued !== undefined) return queued;
	if (stdinClosed) return null;
	process.stdout.write(prompt);
	return new Promise<string | null>((resolve) => {
		lineWaiter = resolve;
	});
}

const agent = new Agent({
	initialState: {
		// 常见坑第 1 条：本机 shell 语义写进系统提示，模型才不会写错语法（Windows 是 cmd.exe，没有 ls）
		// 常见坑第 5 条：没有"别重复读"的约束时，模型会反复尝试同类命令找回信息（实测会连读 10 条 dir/type）
		systemPrompt:
			`你是一个工作在 ${CWD} 的编码助手。可用工具：read_file / write_file / run_command。` +
			`当前系统是 ${process.platform === "win32" ? "Windows（cmd.exe 语法：dir/type，不是 bash）" : "Unix（bash 语法）"}。` +
			"先列目录了解结构（run_command 执行列目录命令），再动手。写文件前先读已有内容。回答用中文，简洁。" +
			"上下文里已有的信息不要重复读取；同类命令失败不要反复重试；禁止读取会话日志（如 mini-session.jsonl）。",
		model,
		tools: [readFileTool, writeFileTool, runCommandTool],
		messages: history, // P1 持久化：重启续聊；agent 会自动在最前面补系统消息
	},
	streamFn: models.streamSimple.bind(models),
	beforeToolCall: async (ctx) => {
		if (ctx.toolCall.name !== "run_command") return; // 文件读写不拦
		const command = String((ctx.args as { command?: unknown }).command ?? "");
		if (!DANGEROUS.test(command)) return;
		const answer = ((await readLine(`\n⚠ 即将执行: ${command}\n允许吗？(y/n) `)) ?? "").trim().toLowerCase(); // EOF 时默认拒绝
		if (answer === "y" || answer === "yes") return;
		return { block: true, reason: "用户拒绝执行该命令。请改用更安全的方式，或先说明你打算做什么再询问。" };
	},
});

// ---------- 事件订阅：流式输出 + 持久化 + 成本累计 ----------

agent.subscribe(async (event) => {
	if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
		process.stdout.write(event.assistantMessageEvent.delta);
	}
	if (event.type === "tool_execution_start") {
		console.log(`\n[tool] ${event.toolName} ${JSON.stringify(event.args).slice(0, 100)}`);
	}
	if (event.type === "message_end") {
		await persistMessage(event.message); // P1：用户输入、assistant、工具结果全部落盘
		if (event.message.role === "assistant" && event.message.usage) {
			tokensIn += event.message.usage.input;
			tokensOut += event.message.usage.output;
			costTotal += event.message.usage.cost.total;
		}
	}
});

// ---------- P2 压缩：超过 COMPACT_AT 条时把头部总结成一条 ----------
// 只改内存视图（state.messages），不写会话文件——原文仍在树上，/back 或重启即还原。
// 对照 pi：pi 的 /compact 把摘要持久化回会话，文件更小，但原文就真没了。

function messageText(m: Message): string {
	if (m.role === "assistant")
		return m.content
			.map((c) => (c.type === "text" ? c.text : c.type === "toolCall" ? `[调用 ${c.name}(${JSON.stringify(c.arguments)})]` : ""))
			.filter(Boolean)
			.join("\n");
	if (m.role === "toolResult") return m.content.map((c) => (c.type === "text" ? c.text : "[图片]")).join("\n");
	return typeof m.content === "string" ? m.content : JSON.stringify(m.content);
}

async function maybeCompact() {
	const msgs = agent.state.messages;
	if (msgs.length <= COMPACT_AT) return;
	const systemMsg = msgs[0]?.role === "system" ? msgs[0] : undefined;
	const tail = msgs.slice(-COMPACT_KEEP);
	const head = msgs.filter((_m, i) => i > 0 && i < msgs.length - COMPACT_KEEP && _m.role !== "system");
	// 切分点不能落在 toolResult 上：对应的 toolCall 被总结掉后，孤儿工具结果会被部分 API 拒收
	while (tail.length && tail[0].role === "toolResult") {
		head.push(tail.shift()!);
	}
	const summary = await models.complete(agent.state.model, {
		systemPrompt:
			"你是对话压缩器。把编码助手的对话历史压成要点：保留任务目标、已完成操作、涉及的文件路径、关键决定、未完成事项。直接输出摘要正文。",
		messages: [
			{
				role: "user",
				timestamp: Date.now(),
				content: `请压缩以下对话历史：\n\n${head.map((m) => `${m.role}: ${messageText(m)}`).join("\n\n")}`,
			},
		],
	});
	if (summary.usage) {
		tokensIn += summary.usage.input;
		tokensOut += summary.usage.output;
		costTotal += summary.usage.cost.total;
	}
	const summaryText = summary.content.map((c) => (c.type === "text" ? c.text : "")).join("\n").trim();
	const compacted: AgentMessage[] = [
		...(systemMsg ? [systemMsg] : []), // 系统消息承载 systemPrompt 与工具声明，必须保留
		{
			role: "user",
			timestamp: Date.now(),
			content: [{ type: "text", text: `[自动摘要] 更早的 ${head.length} 条对话已压缩，要点如下：\n${summaryText}` }],
		},
		...tail,
	];
	agent.state.messages = compacted;
	console.log(
		`\n[compact] ${msgs.length} → ${compacted.length} 条：中间 ${head.length} 条总结成 1 条摘要，保留最近 ${tail.length} 条原文` +
			`（压缩本身花费 $${(summary.usage?.cost.total ?? 0).toFixed(4)}；原文在树上，/back 1 可取回）`,
	);
}

// ---------- REPL ----------

async function listWorkspace() {
	try {
		const entries = await readdir(CWD, { withFileTypes: true });
		console.log(`workspace: ${CWD}`);
		console.log(entries.map((e) => e.name).join("  ").slice(0, 300));
	} catch {
		console.log(`workspace: ${CWD} (not listable)`);
	}
}

/** /back、/clear 共用：回写标记 → 移动叶 → 从树上重建内存消息（压缩后的内存视图也随之还原）。 */
async function rewind(n: number | "all") {
	leafId = walkBack(n);
	await appendLine({ type: "back", n });
	const branch = activeBranch();
	const systemMsg = agent.state.messages.find((m) => m.role === "system");
	agent.state.messages = systemMsg ? [systemMsg, ...branch] : branch;
	console.log(n === "all" ? "已清空会话（原文仍在 mini-session.jsonl 的树上）" : `已回跳，当前 ${branch.length} 条消息`);
}

console.log("Mini coding agent（/cost 花费 · /model [id] 切模型 · /back N 回跳 · /clear 清空 · /quit 退出）");
await listWorkspace();
if (history.length) console.log(`已恢复上次会话：${history.length} 条消息`);

while (true) {
	const raw = await readLine("\n> ");
	if (raw === null) break; // stdin 结束（Ctrl+D / 管道 EOF）= /quit
	const line = raw.trim();
	if (!line) continue;
	if (line === "/quit" || line === "/exit") break;
	if (line === "/cost") {
		console.log(`tokens: ${tokensIn} in / ${tokensOut} out, cost: $${costTotal.toFixed(4)}`);
		continue;
	}
	if (line === "/model" || line === "/models") {
		console.log(models.getModels().map((m) => `  ${m.provider}/${m.id}${m.provider === agent.state.model.provider && m.id === agent.state.model.id ? "  ← 当前" : ""}`).join("\n"));
		continue;
	}
	if (line.startsWith("/model ")) {
		const arg = line.slice("/model ".length).trim();
		const [p, id] = arg.split("/");
		const found = p && id ? models.getModel(p, id) : models.getModels().find((m) => m.id === arg);
		if (!found) console.log(`找不到模型 ${arg}（/model 查看列表）`);
		else {
			agent.state.model = found; // P3：消息历史与模型解耦，Context 可迁移，随切随用
			console.log(`已切换到 ${found.provider}/${found.id}`);
		}
		continue;
	}
	if (line === "/clear") {
		await rewind("all");
		continue;
	}
	if (line.startsWith("/back")) {
		const n = Number(line.slice(5).trim());
		if (!Number.isInteger(n) || n < 1) console.log("用法: /back N（回跳 N 个用户轮次）");
		else await rewind(n);
		continue;
	}
	const before = { tokensIn, tokensOut, costTotal };
	try {
		await agent.prompt(line);
		console.log(`\n[本轮] +${tokensIn - before.tokensIn} in / +${tokensOut - before.tokensOut} out, $${(costTotal - before.costTotal).toFixed(4)}（累计 $${costTotal.toFixed(4)}）`);
		await maybeCompact();
	} catch (err) {
		console.error(`[error] ${err instanceof Error ? err.message : String(err)}`);
	}
}

rl.close();
