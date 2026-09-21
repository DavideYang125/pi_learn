/**
 * 阶段 4 练习：三合一入门扩展（工具 + 命令 + 事件钩子）
 *
 * 加载: pi -e <指向本文件的路径>，例如在教程根目录执行:
 *        pi -e exercises/stage4/my-first-extension.ts
 * （或复制到项目的 .pi/extensions/ 下，/trust 后自动加载）
 *
 * 验证:
 *   1. 进入 pi 后输入  /hello pi          -> 触发命令
 *   2. 输入  用 word_count 数一下 "hello world foo" 有几个词 -> 触发工具
 *   3. 随便让它读个文件                     -> 观察事件钩子的日志输出
 *
 * 练习点（对照 stage-4 文档）:
 * 1. 把 word_count 换成 dir_stats（列目录并统计文件类型分布）
 * 2. 把事件观察器升级为审计器：ctx.ui.notify 显示工具名和参数摘要
 * 3. 参照 examples/extensions/permission-gate.ts 实现拦截
 */

import { Type } from "@earendil-works/pi-ai";
import { defineTool, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const wordCountTool = defineTool({
	name: "word_count",
	label: "Word Count",
	description: "Count words in the given text. Use this whenever the user asks to count words.",
	parameters: Type.Object({
		text: Type.String({ description: "Text to count words in" }),
	}),
	async execute(_toolCallId, params) {
		const count = params.text.trim().split(/\s+/).filter(Boolean).length;
		return {
			content: [{ type: "text", text: `${count} words` }],
			details: { count },
		};
	},
});

export default function (pi: ExtensionAPI) {
	// 扩展点 1：给模型一个工具
	pi.registerTool(wordCountTool);

	// 扩展点 2：给用户一个命令
	pi.registerCommand("hello", {
		description: "Say hello",
		handler: async (args, ctx) => {
			ctx.ui.notify(`Hello ${args || "world"}!`, "info");
		},
	});

	// 扩展点 3：观察每一次工具调用（先只观察；练熟后在这里实现拦截）
	pi.on("tool_call", async (event) => {
		// 先看真实事件长什么样，再决定取哪些字段
		console.log(`[ext] tool_call: ${JSON.stringify(event).slice(0, 200)}`);
	});
}
