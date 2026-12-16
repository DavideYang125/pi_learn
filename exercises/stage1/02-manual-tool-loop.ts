/**
 * 阶段 1 练习 02：手写完整的工具调用循环（不借助 Agent 类）
 *
 * 运行: npx tsx stage1/02-manual-tool-loop.ts
 *
 * 这是整个学习路线最重要的一个练习：
 * agent loop 的本质 = 重复"调用模型 → 执行工具 → 回灌结果"直到模型不再要工具。
 * 这个文件把它手工展开。阶段 2 的 Agent 类只是把这个 while 循环产品化。
 *
 * 练习点:
 * 1. 跑通后把 get_time 换成 read_file（node:fs/promises），问"这个文件有多少行"
 * 2. 累计整轮循环的成本，打印"本次对话花费 $X"
 * 3. 数一数 while 循环跑了几轮，每轮模型要了哪些工具
 */

import { Type, type Context, type Tool } from "@earendil-works/pi-ai";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";

// 自动加载 exercises/.env（若存在）；没有时依赖 shell 里 export 的环境变量
try {
	process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
	// .env 不存在，跳过
}

const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";

const models = builtinModels();
const model = models.getModel(PROVIDER, MODEL_ID);
if (!model) throw new Error(`Model not found: ${PROVIDER}/${MODEL_ID}`);

// ---- 1) 工具定义：TypeBox schema 同时服务类型推导、LLM 描述、参数校验 ----
const tools: Tool[] = [
	{
		name: "get_time",
		description: "Get the current time",
		parameters: Type.Object({
			timezone: Type.Optional(Type.String({ description: "Optional timezone (e.g. Asia/Shanghai)" })),
		}),
	},
];

// ---- 2) 工具执行器：普通的 (args) => string 函数 ----
function executeTool(name: string, args: Record<string, unknown>): string {
	if (name === "get_time") {
		const timezone = (args.timezone as string | undefined) ?? "UTC";
		return new Date().toLocaleString("en-US", { timeZone: timezone, dateStyle: "full", timeStyle: "long" });
	}
	throw new Error(`Unknown tool: ${name}`);
}

// ---- 3) 对话上下文 ----
const context: Context = {
	systemPrompt: "你是一个简洁的中文助手。需要时间信息时必须调用工具，不要编造。",
	messages: [
		{ role: "user", content: "现在上海和纽约分别几点？", timestamp: Date.now() },
	],
	tools,
};

// ---- 4) 手写 agent loop ----
let totalCost = 0;
let round = 0;

while (round < 5) {
	round++;
	console.log(`\n========== 第 ${round} 轮调用 ==========`);

	const s = models.stream(model, context);
	for await (const event of s) {
		if (event.type === "text_delta") process.stdout.write(event.delta);
		if (event.type === "toolcall_end") {
			console.log(`\n[模型请求工具] ${event.toolCall.name}(${JSON.stringify(event.toolCall.arguments)})`);
		}
	}

	const assistant = await s.result();
	context.messages.push(assistant); // 关键：assistant 消息必须先入上下文

	// 成本累计（usage 挂在 assistant 消息上）
	totalCost += assistant.usage.cost.total;
	console.log(`[tokens] in=${assistant.usage.input} out=${assistant.usage.output} cost=$${assistant.usage.cost.total.toFixed(4)}`);

	// 提取工具调用
	const toolCalls = assistant.content.filter((b) => b.type === "toolCall");
	if (toolCalls.length === 0) {
		console.log("\n[模型不再请求工具，循环结束]");
		break;
	}

	// 执行并回灌 toolResult（注意字段完整性：toolCallId / toolName / content / isError）
	for (const call of toolCalls) {
		let result: string;
		let isError = false;
		try {
			result = executeTool(call.name, call.arguments as Record<string, unknown>);
		} catch (err) {
			// 正确做法：失败时抛错的等价物 —— isError 标记，让模型明确知道失败
			result = err instanceof Error ? err.message : String(err);
			isError = true;
		}
		context.messages.push({
			role: "toolResult",
			toolCallId: call.id,
			toolName: call.name,
			content: [{ type: "text", text: result }],
			isError,
			timestamp: Date.now(),
		});
	}
	// 回到 while 顶部：带着工具结果再次调用模型
}

console.log(`\n========== 汇总 ==========`);
console.log(`共 ${round} 轮调用，总花费 $${totalCost.toFixed(4)}`);
