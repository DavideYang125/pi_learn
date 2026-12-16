# 阶段 2：代理循环（@earendil-works/pi-agent-core）

## 阶段目标

学完本阶段你能够：

1. 用 `Agent` 类搭一个带自定义工具、流式输出的命令行 agent。
2. 默画 `prompt()` 的完整事件树（含工具调用分支），并解释每个事件的时机。
3. 解释 `transformContext` → `convertToLlm` 这条消息流水线为什么存在（`AgentMessage` vs LLM `Message` 的区别）。
4. 用 `beforeToolCall` / `afterToolCall` 钩子实现工具权限门和结果改写。
5. 说清并行工具执行的语义（完成顺序 vs 持久化顺序）和 `terminate: true` 的停止条件。

阶段 1 你手写了"调用一次工具"的循环；本阶段学的是把该循环产品化需要的全部状态管理。

## 前置

完成阶段 1（能不看示例手写工具循环）。

## 核心概念

- **Agent 状态机**：`prompt()` 触发 `agent_start → turn_start → message_* → tool_execution_* → turn_end →（自动下一 turn）→ agent_end`。有工具调用时自动续 turn，这是与阶段 1 手写循环的本质区别。
- **AgentMessage**：比 LLM 消息更宽的类型——允许 app 自定义消息类型（UI 通知、书签等）。发给 LLM 前经过两级变换：
  - `transformContext`（可选）：修剪旧消息、注入外部上下文——压缩的挂载点。
  - `convertToLlm`（必需）：过滤 UI-only 消息、把自定义类型转成 LLM 格式。
- **AgentTool**：在阶段 1 的 `Tool` 上加 `execute`、`label`、`executionMode`。约定：失败要 `throw`，不要把错误文本当正常结果返回。
- **钩子**：`beforeToolCall`（可拦截）→ 执行 → `afterToolCall`（可改写结果）。批内所有工具结果都置 `terminate: true` 才会跳过后续 LLM 调用。
- **工具执行模式**：`parallel`（默认，并发执行、`tool_execution_end` 按完成顺序、持久化按源顺序）vs `sequential`。

## 阅读清单（按顺序）

| 文件（相对 pi 仓库根目录） | 读什么 |
|------|--------|
| `packages/agent/README.md` | 通读。**两棵事件序列图是本阶段最重要的材料**，逐行标注理解 |
| `exercises/stage2/01-agent-with-tools.ts` | 跑通（见下方示例） |
| `packages/agent/src/agent.ts` | Agent 类本体：状态管理、turn 循环、steering/follow-up 队列 |
| `packages/agent/docs/harness.md` | harness 层的设计文档 |
| `packages/agent/src/` 下的测试文件 | 挑 2-3 个测试读，看事件顺序如何被断言 |

## 示例

`exercises/stage2/01-agent-with-tools.ts` 核心结构：

**怎么运行**（在 exercises 目录下执行；可选参数是要分析的目录，不传就用当前目录）：

```powershell
cd exercises

npx tsx stage2/01-agent-with-tools.ts              # 分析 exercises 目录本身
npx tsx stage2/01-agent-with-tools.ts <某项目目录>   # 让 agent 去读你指定的任何项目
```

```typescript
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { createModels, Type } from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";

const models = createModels();
models.setProvider(deepseekProvider());
const model = models.getModel("deepseek", "deepseek-flash");
if (!model) throw new Error("Model not found");

const readFileTool: AgentTool = {
  name: "read_file",
  label: "Read File",
  description: "Read a file's contents",
  parameters: Type.Object({ path: Type.String({ description: "File path" }) }),
  executionMode: "sequential",
  execute: async (toolCallId, params, signal, onUpdate) => {
    const content = await fs.readFile(params.path, "utf-8");
    onUpdate?.({ content: [{ type: "text", text: "Reading..." }], details: {} }); // 流式进度
    return {
      content: [{ type: "text", text: content }],
      details: { path: params.path, size: content.length },
    };
  },
};

const agent = new Agent({
  initialState: { systemPrompt: "You are a helpful assistant.", model },
  streamFn: models.streamSimple.bind(models),
});

agent.state.tools = [readFileTool /*, listFilesTool */];

agent.subscribe((event) => {
  if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
    process.stdout.write(event.assistantMessageEvent.delta);
  }
});

await agent.prompt("读一下 package.json 并总结");
```

## 练习任务

1. **基础**：跑通示例，把订阅回调里的事件 `console.dir` 出来，对照 README 的事件树逐个核对。
2. **基础**：再加一个 `list_files` 工具，让模型先列目录再读文件，观察 `tool_execution_*` 事件。
3. **进阶（权限门）**：加 `beforeToolCall` 钩子，当 `read_file` 的参数路径包含 `.env` 时拦截（返回 blocked 结果），观察模型如何应对被拒。
4. **进阶**：用 `transformContext` 注入一段"当前时间是 X"的上下文，验证模型能看到；再实现"只保留最近 20 条消息"的裁剪，观察模型行为退化——这会让你直观理解阶段 3 的压缩为什么难。
5. **进阶**：让某个工具返回 `terminate: true`，验证整个批次都 terminate 时循环提前停止。
6. **思考题**：parallel 模式下为什么持久化顺序必须按源顺序而不是完成顺序？（提示：LLM 线协议要求 toolResult 与 toolCall 一一配对）

## 自测清单

- [ ] 能默画含两次工具调用的 `prompt()` 事件树
- [ ] 能解释 `AgentMessage` 与 LLM `Message` 的区别，以及两级变换各自的职责
- [ ] 能说出 `beforeToolCall` 拦截后模型的"视野"里发生了什么
- [ ] 工具失败时的正确写法（throw，不是返回错误文本）及理由
- [ ] 能解释 steering 消息为什么在"当前 turn 的工具执行完之后"才投递（读 agent.ts 中的队列投递逻辑）

## 常见坑

- `streamFn` 忘了 `.bind(models)`：运行时 `this` 丢失报错。
- 在 `execute` 里返回错误字符串而不抛错：模型以为操作成功，行为错乱。
- 以为 `terminate: true` 会中断正在执行的流——它只是跳过后续 LLM 调用，不会 abort provider 流、不会取消运行中的工具。
