/**
 * 阶段 5 毕业项目：Mini Coding Agent（参考骨架）
 *
 * 运行: npx tsx stage5/01-mini-harness.ts [工作目录]
 * 试试: npx tsx 01-mini-harness.ts <任意项目目录>
 *       > 这个目录里有什么？把所有 md 文件的标题汇总写到 summary.md
 *
 * 已实现（P0）:
 *   REPL 循环 + 流式输出 + read_file / write_file / run_command 三工具 + 成本统计
 * 留给练习（对照 stage-5 文档的任务表）:
 *   P1 会话持久化 / P1 权限门 / P2 树状会话 / P2 压缩 / P3 多模型切换
 */

import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { createModels, Type } from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";

// 自动加载 exercises/.env（若存在）；没有时依赖 shell 里 export 的环境变量
try {
	process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
	// .env 不存在，跳过
}

const execAsync = promisify(exec);

const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";
const CWD = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();

// ---------- 工具：描述文案就是提示词，写清楚边界行为 ----------

const readFileTool: AgentTool = {
	name: "read_file",
	label: "Read",
	description: "Read a UTF-8 text file. Returns up to 8000 characters; longer files are truncated.",
	parameters: Type.Object({ path: Type.String({ description: "Path relative to the workspace" }) }),
	async execute(_id, params) {
		const full = path.resolve(CWD, params.path);
		const content = await readFile(full, "utf-8"); // 读不到会 throw -> 模型看到错误并自我修正
		const truncated = content.length > 8000 ? `${content.slice(0, 8000)}\n... (truncated)` : content;
		return { content: [{ type: "text", text: truncated }], details: { path: full } };
	},
};

const writeFileTool: AgentTool = {
	name: "write_file",
	label: "Write",
	description: "Create or overwrite a file with the given UTF-8 content.",
	parameters: Type.Object({
		path: Type.String({ description: "Path relative to the workspace" }),
		content: Type.String({ description: "Full file content" }),
	}),
	async execute(_id, params) {
		const full = path.resolve(CWD, params.path);
		await writeFile(full, params.content, "utf-8");
		return { content: [{ type: "text", text: `Wrote ${params.content.length} chars to ${params.path}` }] };
	},
};

const runCommandTool: AgentTool = {
	name: "run_command",
	label: "Run",
	description:
		"Run a shell command in the workspace and return stdout/stderr. " +
		"Non-zero exit is reported as an error. Commands may take up to 30s.",
	parameters: Type.Object({ command: Type.String({ description: "Command line to run" }) }),
	executionMode: "sequential",
	async execute(_id, params) {
		const { stdout, stderr } = await execAsync(params.command, {
			cwd: CWD,
			timeout: 30_000,
			maxBuffer: 1024 * 1024,
		});
		const out = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ""}`.slice(0, 4000) || "(no output)";
		return { content: [{ type: "text", text: out }] };
	},
};

// P1 权限门练习位置：给 run_command 加 beforeToolCall 确认（见 stage-5 文档提示 5）

// ---------- Agent 组装 ----------

const models = createModels();
models.setProvider(deepseekProvider());
const model = models.getModel(PROVIDER, MODEL_ID);
if (!model) throw new Error(`Model not found: ${PROVIDER}/${MODEL_ID}`);

const agent = new Agent({
	initialState: {
		systemPrompt:
			`你是一个工作在 ${CWD} 的编码助手。可用工具：read_file / write_file / run_command。` +
			"先列目录了解结构（run_command 执行 ls），再动手。写文件前先读已有内容。回答用中文，简洁。",
		model,
	},
	streamFn: models.streamSimple.bind(models),
});
agent.state.tools = [readFileTool, writeFileTool, runCommandTool];

// ---------- 事件订阅：流式输出 + 成本统计 ----------

let costTotal = 0;
let tokensIn = 0;
let tokensOut = 0;

agent.subscribe((event) => {
	if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
		process.stdout.write(event.assistantMessageEvent.delta);
	}
	if (event.type === "tool_execution_start") {
		console.log(`\n[tool] ${event.toolName} ${JSON.stringify(event.args).slice(0, 100)}`);
	}
	if (event.type === "message_end" && event.message.role === "assistant") {
		// usage 挂在 assistant 消息上（见阶段 1）；宽化类型避免依赖内部类型名
		const u = (event.message as unknown as {
			usage?: { input?: number; output?: number; cost?: { total?: number } };
		}).usage;
		if (u) {
			tokensIn += u.input ?? 0;
			tokensOut += u.output ?? 0;
			costTotal += u.cost?.total ?? 0;
		}
	}
});

// P1 持久化练习位置：
//   启动时读 mini-session.jsonl 恢复历史消息到 agent 的初始状态（字段名查
//   node_modules/@earendil-works/pi-agent-core 的类型定义，不要猜）；
//   上面 message_end 里把消息 JSON.stringify 追加写入同一文件。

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

const rl = readline.createInterface({ input, output });
console.log("Mini coding agent（/quit 退出）");
await listWorkspace();

while (true) {
	const line = (await rl.question("\n> ")).trim();
	if (!line) continue;
	if (line === "/quit" || line === "/exit") break;
	if (line === "/cost") {
		console.log(`tokens: ${tokensIn} in / ${tokensOut} out, cost: $${costTotal.toFixed(4)}`);
		continue;
	}
	try {
		await agent.prompt(line);
		console.log(); // 换行收尾
	} catch (err) {
		console.error(`[error] ${err instanceof Error ? err.message : String(err)}`);
	}
}

rl.close();
