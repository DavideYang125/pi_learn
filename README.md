# Pi Agent 开发学习路线

基于 [pi 源码仓库](https://github.com/earendil-works/pi) 的 agent 开发系统教程。目标：从零理解一个生产级 coding agent 的完整构成，最终能独立造出自己的 mini harness。

开始前先 clone 源码：`git clone https://github.com/earendil-works/pi`。本教程所有阅读清单路径均**相对 pi 仓库根目录**。

配套练习代码在 [exercises/](exercises/README.md)，参考资料在 [resources.md](resources.md)，**学习方法是必读的 [how-to-learn.md](how-to-learn.md)**。

## 路线总览

| 阶段 | 主题 | 学什么 | 产出 | 预计时长（业余时间） |
|------|------|--------|------|---------------------|
| [1](stage-1-llm-layer.md) | LLM 统一层（pi-ai） | 消息模型、流式事件、工具 schema、用量计费 | 手写一个完整的"模型 + 工具调用"循环 | 1 周 |
| [2](stage-2-agent-loop.md) | 代理循环（pi-agent-core） | Agent 状态机、工具执行、事件流、钩子 | 带多工具和权限门的命令行 agent | 1 周 |
| [3](stage-3-sessions-tools-compaction.md) | 会话与上下文工程 | JSONL 树状会话、分支、自动压缩、内置工具设计 | 读懂 coding-agent 核心，写上下文管理分析笔记 | 1-2 周 |
| [4](stage-4-extensions.md) | 扩展系统 | ExtensionAPI 四类扩展点：工具/命令/事件/UI | 3 个可用的 pi 扩展 | 1 周 |
| [5](stage-5-build-your-own.md) | 造自己的 harness | 综合运用前四阶段 | 一个 ~150 行的 mini coding agent | 1-2 周 |
| [6](stage-6-dsh-topics.md)（选修） | dsh 专题进阶 | 权限/沙箱/子代理/MCP 的工业级实现 | 按专题精读笔记 | 按需 |

总周期约 6-8 周。每阶段文档结构统一：**阶段目标 → 核心概念 → 阅读清单（真实文件路径）→ 示例 → 练习 → 自测清单**。自测不过关不进入下一阶段。

## 学习原则

1. **先跑后读**：每个阶段先把示例代码跑通，再去读源码。源码是答案，不是教材。
2. **读真路径**：所有阅读清单都是 pi 仓库下的真实文件（路径相对仓库根目录）。读不懂某个文件时，先看它的测试文件（`packages/*/test/`），测试是最好的用法文档。
3. **改源码验证理解**：在 pi 源码里做小改动（加 console.log、改一个事件名），用 `./pi-test.sh`（Windows 用 `pi-test.ps1`）跑起来观察行为，然后还原。
4. **每阶段有产出**：不写代码的阅读等于没学。

## 环境准备

```bash
# 1. Node >= 22.19（pi 的硬性要求）
node -v

# 2. 安装发布版 pi（学习期对照使用：观察成熟产品的行为）
npm install -g --ignore-scripts @earendil-works/pi-coding-agent

# 3. 准备一个 API key（二选一）
export ANTHROPIC_API_KEY=sk-ant-...     # Anthropic
export ZAI_API_KEY=...                  # GLM Coding Plan（国际版；国内版为 ZAI_CODING_CN_API_KEY）

# 4. 验证
pi --list-models                        # 看可用模型目录
```

练习代码的运行说明见 [exercises/README.md](exercises/README.md)。

## 总验收标准

全部完成后，你应该能不查任何资料：

1. 画出 pi 的四层架构图（LLM API → agent loop → session/上下文 → UI），并说出每层对应的包名。
2. 解释一次"用户提问 → 工具调用 → 结果回灌 → 最终回答"的完整事件序列。
3. 从零写出 stage-5 的 mini harness。
4. 回答：为什么 pi 不内置 MCP/子代理/计划模式，这个取舍的代价和收益是什么。

做到 4 条，你就具备了开发 agent 系统（而不只是使用 agent）的基础。
