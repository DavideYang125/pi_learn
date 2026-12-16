# 阶段 5：造自己的 Mini Harness（毕业项目）

## 阶段目标

不抄示例，从零实现一个约 100-200 行的命令行 coding agent，具备：

1. REPL 交互（流式输出）。
2. 三个工具：`read_file`、`write_file`、`run_bash`。
3. 会话持久化为 JSONL（含树结构加分）。
4. `/compact` 简版压缩 或 上下文裁剪策略。
5. 每轮打印 token 用量与成本。

完成后你将真正拥有"我能开发 agent"的凭据，而不只是"我读过 pi 源码"。

## 前置

完成阶段 1-4。

## 技术选型

- **底层路线（推荐）**：`@earendil-works/pi-ai` + `@earendil-works/pi-agent-core`。你只写 REPL、工具、持久化，agent 循环复用 pi 的。
- **SDK 路线**：`@earendil-works/pi-coding-agent` 的 `createAgentSession()`——起点更高（自带会话/压缩/扩展），你只做薄封装。适合想快速做出可用产品的人。
- **硬核路线（选做）**：只用 pi-ai，自己实现 agent 循环（阶段 1 的手写循环扩展成状态机）。最能检验理解，但工程量大。

## 参考骨架（底层路线）

`exercises/stage5/01-mini-harness.ts` 给出了可运行的起点，结构：

```text
mini-harness.ts
├── 工具定义        read_file / write_file / run_bash（AgentTool + execute）
├── Agent 组装      new Agent({ initialState, streamFn }) + state.tools
├── 事件订阅        message_update 流式打印；turn_end 累计 usage/cost
├── REPL            node:readline 循环：读输入 → agent.prompt() → 落盘
├── JSONL 持久化    启动加载历史消息进 state；每条消息 append 到文件
└── 压缩（练习）     超过 N 条消息时调 models.complete 生成 summary 并裁剪
```

**怎么运行**（在 exercises 目录下执行；可选参数是工作目录，不传就用当前目录）：

```powershell
cd exercises

npx tsx stage5/01-mini-harness.ts
# 或指定一个工作目录让它操作：
npx tsx stage5/01-mini-harness.ts <某项目目录>
# 进去后试试: 这个目录里有哪些包？把它们的 package.json 版本汇总成表格写到 versions.md
# /cost 看累计花费，/quit 退出
```

## 实现要点与提示

1. **工具的描述文案就是提示词**。`run_bash` 的 description 写清楚"长时间命令用 timeout、Windows 下用 powershell 语法"，模型准确率会明显不同。这是阶段 3 读内置工具文案的直接应用。
2. **失败要 throw**：`run_bash` 非零退出码时抛错，让模型看到 `isError: true` 的结果并自行修正命令。
3. **持久化的最小实现**：`agent.subscribe` 里把 `message_end` 的消息 `JSON.stringify` 追加到文件；启动时读回 `state.initialMessages`（具体字段名以 `packages/agent/README.md` 和类型定义为准）。树结构（id/parentId）是加分项，参照阶段 3 的会话格式。
4. **成本统计**：turn_end / agent_end 事件里能拿到消息，从 assistant 消息的 `usage` 累加（字段见阶段 1）。
5. **安全**：`run_bash` 天生危险。至少加一个确认门（`beforeToolCall` + readline 同步询问 y/n）——这是阶段 4 权限门练习的复用。

## 练习任务（分级交付）

| 级别 | 任务 | 验收 |
|------|------|------|
| P0 | 跑通参考骨架 | 能完成"列目录→读文件→写汇总文件"三步任务 |
| P0 | 成本统计 | 每轮打印 in/out tokens 与 $ 成本 |
| P1 | 会话持久化 | 退出重进后能接续上次对话 |
| P1 | 权限门 | `run_bash` 危险命令需人工确认 |
| P2 | 树状会话 | id/parentId 结构 + `/back N` 回跳 N 轮 |
| P2 | 压缩 | 超 40 条消息自动总结裁剪，能说清丢了什么 |
| P3 | 多模型 | `/model glm` `/model claude` 运行中切换（Context 可迁移性应用） |
| P3 | 跨厂商接力 | 前 10 轮用便宜模型，压缩后切强模型继续 |

## 自测清单（毕业验收）

- [ ] P0/P1 全部完成，P2 至少一项
- [ ] 能在不打开参考骨架的情况下白板写出工具定义 + Agent 组装 + REPL 主循环
- [ ] 能解释你的每一处设计与 pi 对应实现的差异，以及 pi 为什么那样选（例：你的裁剪 vs pi 的压缩；你的确认门 vs pi 的"交给扩展"）
- [ ] 故意制造一次工具失败，验证模型能自我修正
- [ ] （口头）向一个没学过的人 5 分钟讲清"harness 到底是什么"

## 常见坑

- Windows 下 `run_bash` 实际是 powershell/cmd 语义，工具描述里要写明，否则模型写 bash 语法执行失败。
- REPL 里忘了 `await agent.prompt()`：输入队列错乱。
- 持久化读回时消息类型不匹配：LLM 消息直接可用，但含 UI 自定义类型时要先过滤（回顾阶段 2 的 `convertToLlm`）。
- 无限工具循环（模型反复读同一文件）：给工具结果加长度截断，并在系统提示里写"重复信息不要重复读取"。
