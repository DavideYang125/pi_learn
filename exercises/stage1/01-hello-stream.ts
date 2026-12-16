/**
 * 阶段 1 练习 01：观察 pi-ai 的全部流式事件
 *
 * 运行: npx tsx stage1/01-hello-stream.ts
 * 前置: 在 exercises/.env 里填 DEEPSEEK_API_KEY（GLM 用户填 ZAI_CODING_CN_API_KEY 并改下面常量）
 *
 * 练习点:
 * 1. 跑通后把 switch 里注释掉的事件类型逐个打开，观察时机
 * 2. 在最终消息上找到 usage / cost 字段（console.dir 的输出里找）
 * 3. 换一个思考型模型 + 加 thinking 配置，观察 thinking_* 事件
 */

import { type Context } from "@earendil-works/pi-ai";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";

// 自动加载 exercises/.env（若存在）；没有时依赖 shell 里 export 的环境变量
try {
	process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
	// .env 不存在，跳过
}

const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";
// 目录里还有一个 "deepseek-v4-pro"（贵、纯文本）。两个都是思考型，都有 thinking_* 事件
// GLM 用户: PROVIDER = "zai-coding-cn"，MODEL_ID 先用 `pi --list-models glm` 查

const models = builtinModels();
const model = models.getModel(PROVIDER, MODEL_ID);
if (!model) throw new Error(`Model not found: ${PROVIDER}/${MODEL_ID}（用 pi --list-models 查可用 ID）`);

const context: Context = {
	systemPrompt: "你是一个简洁的中文助手。",
	messages: [
		{ role: "user", content: "用一句话解释什么是 agent harness", timestamp: Date.now() },
	],
	tools: [],
};

console.log(`model: ${model.provider}/${model.id}\n`);

const s = models.stream(model, context);
for await (const event of s) {
	switch (event.type) {
		case "start":
			console.log(`[start] ${event.partial.model}`);
			break;
		case "text_start":
			console.log("\n--- text ---");
			break;
		case "text_delta":
			process.stdout.write(event.delta);
			break;
		case "text_end":
			console.log("\n--- /text ---");
			break;
		case "thinking_start":
			console.log("[thinking...]");
			break;
		case "thinking_delta":
			// 思考内容默认不打印，想看就取消下一行注释
			process.stdout.write(event.delta);
			break;
		case "thinking_end":
			console.log("[/thinking]");
			break;
		case "toolcall_start":
			console.log(`[toolcall start: index ${event.contentIndex}]`);
			break;
		case "toolcall_delta":
			// 部分参数 JSON 正在流入；想观察就取消注释
			// console.log(`  partial: ${JSON.stringify(event.partial.content[event.contentIndex])}`);
			break;
		case "toolcall_end":
			console.log(`[toolcall end: ${event.toolCall.name}(${JSON.stringify(event.toolCall.arguments)})]`);
			break;
		case "done":
			console.log(`\n[done] stop reason: ${event.reason}`);
			break;
		case "error":
			console.error(`[error] ${JSON.stringify(event.error)}`);
			break;
	}
}

const final = await s.result();
console.log("\n=== 最终消息完整结构（在这里找 usage / cost）===");
console.dir(final, { depth: 6 });
