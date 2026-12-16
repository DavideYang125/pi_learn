# 阶段 1：LLM 统一层（@earendil-works/pi-ai）

## 阶段目标

学完本阶段你能够：

1. 用 pi-ai 发起流式/非流式 LLM 请求，并解释每一个流式事件的含义。
2. 手写一个完整的工具调用循环：定义工具 → 模型发起 toolCall → 执行 → 把 toolResult 塞回上下文 → 拿到最终回答（**不借助任何 Agent 类**）。
3. 说清 `Context`、`Tool`、`Message`、`Provider`、`Models` 五个概念的角色。
4. 读取 token 用量和成本，知道它们在哪个对象上。

这是整个 agent 开发的地基：**agent 循环的本质就是"重复调用这一层直到模型不再要工具"**。

## 前置

- Node >= 22.19，一个 API key（见主 README 环境准备）。
- 了解基本 TypeScript。

## 核心概念

- **Provider**：运行时单元，拥有自己的模型目录、鉴权（API key / OAuth）和流行为。30+ 家厂商各自实现，内部共享少数几种线协议（`anthropic-messages`、`openai-responses`、`openai-completions`）。
- **Models 集合**：持有多个 provider，按模型路由请求。`getModel(provider, id)` 同步查表。
- **Context**：一次对话的完整状态（systemPrompt + messages + tools），可序列化、可在模型间迁移——这是"跨厂商换模型"的关键设计。
- **Tool**：name + description + TypeBox 参数 schema。schema 同时服务两端：给 TypeScript 类型推导，给 LLM 结构化描述，给运行时参数校验。
- **流式事件**：`start` / `text_delta` / `thinking_delta` / `toolcall_start` / `toolcall_delta` / `toolcall_end` / `done` / `error`。工具参数是**边流边解析的部分 JSON**。

## 阅读清单（按顺序）

| 文件（相对 pi 仓库根目录） | 读什么 |
|------|--------|
| `packages/ai/README.md` | 通读。Quick Start 和 Tools 两节逐行理解，后面章节（auth、thinking、错误处理）浏览留印象 |
| `exercises/stage1/01-hello-stream.ts` | 先跑通它（见下方示例） |
| `packages/ai/src/types.ts` | 找到 `Context`、`Tool`、`StreamEvent`、`Message` 的类型定义，对照 README 的事件表 |
| `packages/ai/src/api.ts` | `stream()` / `complete()` 的统一入口，看请求如何路由到 provider |
| `packages/ai/src/providers/anthropic.ts` | 读一个真实 provider 实现：线协议适配、事件翻译、错误归一 |
| `packages/ai/src/env-api-keys.ts` | 所有厂商 key 的环境变量映射（包括 `ZAI_API_KEY`），10 分钟扫完 |

## 示例

两个可运行练习在 `exercises/stage1/`。

**怎么运行**（在 exercises 目录下执行；`npx tsx 文件.ts` = 用 tsx 工具直接运行 TypeScript，无需编译。前提：已 `npm install`、`.env` 已填 key）：

```powershell
cd exercises                      # 进入练习目录，之后所有命令都在这里执行

npx tsx stage1/01-hello-stream.ts     # 练习 01：观察全部流式事件
npx tsx stage1/02-manual-tool-loop.ts # 练习 02：手写工具调用循环
```


### 01-hello-stream.ts —— 观察所有流式事件

核心代码：

```typescript
import { type Context } from "@earendil-works/pi-ai";
import { builtinModels } from "@earendil-works/pi-ai/providers/all";

const models = builtinModels();
const model = models.getModel("deepseek", "deepseek-flash");
if (!model) throw new Error("model not found");

const context: Context = {
  systemPrompt: "你是一个简洁的中文助手。",
  messages: [{ role: "user", content: "用一句话解释什么是 agent harness", timestamp: Date.now() }],
  tools: [],
};

const s = models.stream(model, context);
for await (const event of s) {
  switch (event.type) {
    case "text_delta":
      process.stdout.write(event.delta);
      break;
    case "done":
      console.log(`\n[stop reason: ${event.reason}]`);
      break;
  }
}
const final = await s.result();
console.dir(final, { depth: 4 }); // 练习：在输出里找到 usage.input / usage.output / usage.cost
```

### 02-manual-tool-loop.ts —— 手写工具调用循环（本阶段核心）

```typescript
// 定义工具（TypeBox schema）
const tools: Tool[] = [{
  name: "get_time",
  description: "Get the current time",
  parameters: Type.Object({
    timezone: Type.Optional(Type.String({ description: "Optional timezone" })),
  }),
}];

// 1) 第一次调用
const s = models.stream(model, context);
for await (const event of s) { /* 处理事件 */ }
const finalMessage = await s.result();
context.messages.push(finalMessage);

// 2) 提取工具调用
const toolCalls = finalMessage.content.filter((b) => b.type === "toolCall");

// 3) 执行并回灌 toolResult
for (const call of toolCalls) {
  const result = /* 真正执行工具 */;
  context.messages.push({
    role: "toolResult",
    toolCallId: call.id,
    toolName: call.name,
    content: [{ type: "text", text: result }],
    isError: false,
    timestamp: Date.now(),
  });
}

// 4) 再次调用，模型基于工具结果回答
if (toolCalls.length > 0) {
  const continuation = await models.complete(model, context);
  context.messages.push(continuation);
}
```

把第 2-4 步套进 `while` 循环，你就手工实现了阶段 2 要学的 agent loop。

## 练习任务

1. **基础**：跑通两个示例；把 01 的 switch 补全（`thinking_start/delta/end`、`toolcall_*`），观察 GLM/Claude 的事件差异。
2. **基础**：在 02 里给 `get_time` 换成/加上一个 `read_file` 工具（`node:fs/promises`），让模型回答"这个文件有多少行"。
3. **进阶**：统计整个循环的总成本（累加每条 assistant 消息的 `usage.cost.total`），打印"本次对话花费 $X"。
4. **进阶（GLM 用户）**：`export ZAI_API_KEY=...` 后把 provider 换成 `zai`（国内订阅用 `zai-coding-cn` + `ZAI_CODING_CN_API_KEY`），模型 ID 先用 `pi --list-models glm` 查。跑通即理解了"统一层"的价值。
5. **进阶**：实现 `AbortController` 中断流式请求，观察 abort 事件；再给上下文追加一条用户消息继续对话（读 README 的 "Continuing After Abort" 一节）。

## 自测清单

- [ ] 能默写 8 种流式事件并说明各自时机
- [ ] 能解释 TypeBox schema 的三重作用（类型/描述/校验）
- [ ] 能说出 `models.stream()` 和 `models.complete()` 的关系与取舍
- [ ] 手写工具循环时不看示例也能写出 toolResult 消息的完整字段
- [ ] 知道 usage/cost 挂在哪个对象、如何累加
- [ ] 能解释为什么 `Context` 可序列化这件事支撑了"会话中途换模型"

## 常见坑

- 模型 ID 写错（如目录里不存在的版本号）：`getModel` 返回 `undefined`，先 `pi --list-models` 查。
- 忘记把 assistant 消息 push 回 `context.messages` 就回灌 toolResult：线协议会报消息顺序错误。
- 工具执行失败时不要把错误文本当正常 content 返回，正确做法是抛错或置 `isError: true`，让模型明确知道失败（阶段 2 的 Agent 会统一处理）。
