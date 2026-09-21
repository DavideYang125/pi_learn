# 阶段 6（选修）：DeepSeek Harness 专题进阶

## 定位

pi 的学习主线（阶段 1-5）完成后，用 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（下称 dsh）做专题精读。clone 后阅读，路径相对 dsh 仓库根目录。dsh 是"一切皆插件 + 工业级全家桶"的另一极：pi 没内置的功能（权限、沙箱、子代理、MCP、计划模式）在 dsh 里都是独立插件包，每个都是现成的进阶案例。

**不要通读 dsh**。它是开发者预览（0.1.x，明确会有破坏性变更），代码量大（60+ 包、Web 前端、native addon、Cordis 组合框架），通读的投入产出比极低。带着问题按专题读。

## 前置

完成阶段 1-5。

## 专题清单（按价值排序）

| 专题 | 读什么（相对 dsh 仓库根目录） | 带着什么问题去 |
|------|------|----------------|
| 权限与审批 | `packages/guard/`、`docs/subsystems/`（guard 相关） | pi 把权限留给扩展，dsh 做成系统。策略如何声明？审批 UI 和工具执行如何解耦？ |
| 沙箱 | `packages/sandbox/` | 比 pi 的"容器化文档"进一步：沙箱作为插件如何抽象执行环境？ |
| 子代理 | `packages/subagent/`、pi 的 `examples/extensions/subagent/` | 两种实现（插件生态 vs 官方包）对照，各自的进程模型、上下文隔离、结果回传 |
| MCP | `packages/mcp/` | pi 说"你不需要 MCP"，dsh 内置了。MCP 客户端到底要处理哪些工程问题（生命周期、能力协商、工具映射）？读后自己判断两派立场 |
| 计划与待办 | `packages/plan/`、`packages/todo/` | 状态如何持久化？如何注入上下文？与 pi 的 todo.ts 扩展示例对比 |
| LLM 适配器缝 | `packages/llm/llm-deepseek/` vs `packages/llm/llm-pi-ai/` | 同一接口的两种实现（DeepSeek 原生 vs 基于 pi-ai）。缝（seam）切在哪里，为什么这样切 |
| 压缩 | `packages/compaction/` | 与 pi 的 compaction 对照：策略可配置化怎么做 |
| 架构思想 | `docs/architecture.zh.md`、`docs/capability-seams.zh.md`、`docs/agent-lifecycle.zh.md` | "一切皆插件"和"能力缝"的完整论述，中文一手资料 |
| 插件体系 | `packages/boot/`、`apps/cli/README.zh.md` | profile 组合、配置分层 patch、HMR——框架设计课，与 agent 本体关系较远，最后读 |

## 学习方式建议

1. 每个专题控制在半天以内：先读该包 README（都有中文版），再挑 2-3 个核心文件精读，写一页对比笔记"dsh 这么做 vs pi 那么做 vs 我会怎么做"。
2. 对照实验：dsh 装一个 `npx @deepseek-ai/dsh web`，在 Web UI 里实际触发一次审批、看一次计划模式，再回头读代码。
3. 把结论沉淀回你阶段 5 的 mini harness：挑一个专题（比如给 `run_bash` 加真正的策略化权限）实现进去。

## 自测清单

- [ ] 完成至少 4 个专题的对比笔记
- [ ] 能有依据地论述"内置全家桶 vs 极简内核 + 扩展"两条路线的取舍（引用两边代码为证，而不是复述口号）
- [ ] 把至少一个 dsh 专题的设计移植进了自己的 mini harness
