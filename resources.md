# 参考资料

## 官方文档

- pi 项目站与文档：https://pi.dev ，https://pi.dev/docs/latest
- pi 源码内文档（优先读这些，与你的代码版本严格一致）：
  - `E:\demo\github\pi\packages\ai\README.md` — pi-ai 完整 API 手册
  - `E:\demo\github\pi\packages\agent\README.md` — agent 核心，事件序列图
  - `E:\demo\github\pi\packages\agent\docs\harness.md` — harness 设计
  - `E:\demo\github\pi\packages\coding-agent\docs\` — extensions / sessions / compaction / sdk / providers / rpc / settings 等专题文档目录

## 作者文章（设计思想一手来源）

- Pi coding agent 发布文与设计理由：https://mariozechner.at/posts/2025-11-30-pi-coding-agent/
- "要是你不需要 MCP 呢"：https://mariozechner.at/posts/2025-11-02-what-if-you-dont-need-mcp/
- 作者博客总目录：https://mariozechner.at

## 真实会话数据（学 agent 行为设计的稀缺材料）

- badlogic 的 pi-mono 开发会话数据集（含完整工具调用轨迹、失败与修复）：
  https://huggingface.co/datasets/badlogicgames/pi-mono
- 会话分享工具：https://github.com/badlogic/pi-share-hf
- 用法建议：挑 2-3 个长会话，对照阶段 2 的事件序列图，观察真实场景里模型如何选工具、如何从错误中恢复、压缩如何介入。

## 相关标准与生态

- Agent Skills 标准（pi 的 skills 遵循它）：https://agentskills.io
- pi 包生态（npm 搜 `keywords:pi-package`）：https://www.npmjs.com/search?q=keywords%3Api-package
- pi Discord（问题与生态讨论）：https://discord.com/invite/3cU7Bz4UPx

## 对照阅读：DeepSeek Harness

- 仓库：https://github.com/deepseek-ai/deepseek-harness
- 文档站（含中文）：https://deepseek-harness.github.io/deepseek-harness/
- 本地：`E:\demo\github\deepseek-harness`（专题精读指南见 stage-6）

## 本教程的编写依据

所有代码示例的 API 均核对自 pi 仓库（v0.86.x）以下位置，升级 pi 后如示例报错，优先回这些文件核对签名变化：

- pi-ai 快速上手与工具循环：`packages/ai/README.md` Quick Start / Tools 节
- Agent 类与 AgentTool：`packages/agent/README.md` Quick Start / Tools 节
- 扩展 API：`packages/coding-agent/docs/extensions.md` 与 `examples/extensions/hello.ts`
