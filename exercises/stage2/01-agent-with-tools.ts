/**
 * 阶段 2 练习 01：Agent 类 + 多工具 + 事件流
 *
 * 运行: npx tsx stage2/01-agent-with-tools.ts
 *
 * 与阶段 1 的区别：不再手写 while 循环。Agent 类自动处理
 * "模型要工具 → 执行 → 回灌 → 再调用"直到完成，并通过事件流向你汇报全过程。
 *
 * 练习点:
 * 1. 跑通后取消 subscribe 里被注释的 console.dir，对照 README 的事件树核对每个事件
 * 2. 观察 list_files 和 read_file 的 tool_execution_start 事件（顺序/并行）
 * 3. 加 beforeToolCall 钩子拦截含 .env 的 read_file（见文件尾部注释）
 */

import { readFile, readdir } from "node:fs/promises";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { createModels, Type } from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";

// 自动加载 exercises/.env（若存在）；没有时依赖 shell 里 export 的环境变量
try {
	process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
	// .env 不存在，跳过
}
// GLM 用户: import { zaiProvider } from "@earendil-works/pi-ai/providers/zai";
// 并把下面 setProvider 的参数换成 zaiProvider()，MODEL_ID 用 `pi --list-models glm` 查

const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";

const models = createModels();
models.setProvider(deepseekProvider());
const model = models.getModel(PROVIDER, MODEL_ID);
if (!model) throw new Error(`Model not found: ${PROVIDER}/${MODEL_ID}`);

// ---- 工具 1：列目录 ----
const listFilesTool: AgentTool = {
	name: "list_files",
	label: "List Files",
	description: "List file and directory names in the given directory. Use '.' for the current directory.",
	parameters: Type.Object({
		dir: Type.Optional(Type.String({ description: "Directory path, defaults to '.'" })),
	}),
	async execute(_toolCallId, params) {
		const entries = await readdir(params.dir ?? ".", { withFileTypes: true });
		const lines = entries.map((e) => `${e.isDirectory() ? "d" : "-"} ${e.name}`);
		return { content: [{ type: "text", text: lines.join("\n") }], details: { count: entries.length } };
	},
};

// ---- 工具 2：读文件（失败要 throw，不要返回错误文本） ----
const readFileTool: AgentTool = {
	name: "read_file",
	label: "Read File",
	description: "Read a UTF-8 text file's contents.",
	parameters: Type.Object({
		path: Type.String({ description: "File path (relative or absolute)" }),
	}),
	executionMode: "sequential",
	async execute(_toolCallId, params) {
		try {
			const content = await readFile(params.path, "utf-8");
			const truncated = content.length > 4000 ? `${content.slice(0, 4000)}\n... (truncated)` : content;
			return { content: [{ type: "text", text: truncated }], details: { path: params.path } };
		} catch (err) {
			// 抛错 -> Agent 捕获并以 isError 工具结果回灌给模型，模型会自行修正
			throw new Error(`Cannot read ${params.path}: ${err instanceof Error ? err.message : String(err)}`);
		}
	},
};

// ---- Agent 组装 ----
const agent = new Agent({
	initialState: {
		systemPrompt: "你是一个文件助手。先列目录了解结构，再读需要的文件。回答用中文。",
		model,
	},
	streamFn: models.streamSimple.bind(models), // 注意 .bind
});
agent.state.tools = [listFilesTool, readFileTool];

// ---- 事件订阅：对照 packages/agent/README.md 的事件序列图 ----
agent.subscribe((event) => {
	switch (event.type) {
		case "message_update":
			if (event.assistantMessageEvent.type === "text_delta") {
				process.stdout.write(event.assistantMessageEvent.delta);
			}
			break;
		case "tool_execution_start":
			console.log(`\n[tool] ${event.toolName}(${JSON.stringify(event.args).slice(0, 120)})`);
			break;
		case "tool_execution_end":
			console.log(`[tool done] ${event.toolName}`);
			break;
		case "turn_end":
			console.log(`\n--- turn end ---`);
			break;
		case "agent_end":
			console.log("\n--- agent end ---");
			break;
	}
	// 练习 1：取消注释观察完整事件结构
	// console.dir(event, { depth: 4 });
});

// ---- 运行 ----
const target = process.argv[2] ?? process.cwd(); // 默认当前目录，可传参指定
console.log(`任务: 总结 ${target} 的目录结构并读取其中的 package.json\n`);
await agent.prompt(`请总结 ${target} 目录下有什么，并读取你能找到的 package.json，告诉我项目名和依赖数量。`);

/**
 * 练习 3 参考提示（beforeToolCall 权限门）：
 *
 * agent.state 上或 AgentOptions 中配置 beforeToolCall（具体挂载点见
 * packages/agent/README.md 的 Hooks 一节），在钩子里判断
 * toolCall.name === "read_file" && toolCall.args.path.includes(".env")
 * 时返回 blocked 结果并置 terminate 提示，观察模型如何应对被拒。
 */
