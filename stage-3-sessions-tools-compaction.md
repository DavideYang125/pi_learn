# 阶段 3：会话与上下文工程（pi-coding-agent 核心）

## 阶段目标

学完本阶段你能够：

1. 解释 pi 的会话文件格式：JSONL + `id`/`parentId` 树，以及它如何支撑 `/tree` 就地分支、`/fork`、`/clone`。
2. 描述自动压缩（compaction）的触发时机、保留策略和恢复方式。
3. 读懂内置工具（read/edit/write/bash）的提示词与实现设计，能说出"为什么默认只有 4 个工具"背后的取舍。
4. 用使用者视角和源码视角双向验证：在 pi 里实际操作 `/tree`、`/compact`，再读对应源码。

前两阶段学的是"一次对话怎么跑通"；本阶段学长跑：**上下文无限增长时，harness 如何记忆、取舍和恢复**。这是 coding agent 工程含量的主体。

## 前置

完成阶段 2；已安装发布版 pi 并有可用 key。

## 核心概念

- **JSONL 树状会话**：每条记录带 `id` 和 `parentId`，一个文件内构成树。回跳 = 把"当前分支指针"移到历史节点，旧分支不删。这解决了线性会话的两大痛点：试错成本（回滚即分支）和文件爆炸（不复制历史）。
- **压缩（compaction）**：上下文逼近上限时，用模型把旧消息总结成 summary，保留近期消息。两种触发：溢出恢复（recovery）与主动（proactive）。**压缩有损**——完整历史仍在 JSONL 里，`/tree` 可回看。
- **内置工具极简主义**：默认只给 `read`/`write`/`edit`/`bash`（Windows 加 `powershell`）。理由：工具越多，模型选择越容易出错、上下文占用越大；`grep`/`find`/`ls` 也内置但核心哲学是"能用 bash 表达的不单独造工具"。
- **模型运行时**：`ModelRuntime` 管理模型目录、鉴权、缓存预热——harness 与 pi-ai 之间的中间层。

## 阅读清单（按顺序）

| 文件（`E:\demo\github\pi` 下） | 读什么 |
|------|--------|
| 先用 pi 做一次完整操作 | 见下方"体验任务"，先建立直觉 |
| `packages/coding-agent/docs/session-format.md` | 会话文件格式规范，逐字段读 |
| `packages/coding-agent/src/core/session-manager.ts` | 树的实现：追加、分支切换、活动路径维护 |
| `packages/coding-agent/docs/compaction.md` | 压缩机制文档 |
| `packages/coding-agent/src/core/compaction/` | 压缩实现：触发判定、summary 生成、恢复 |
| `packages/coding-agent/src/core/tools/` | 内置工具实现 + 各自的提示词描述 |
| `packages/coding-agent/src/core/agent-session.ts` | 顶层组装：把 agent、会话、工具、事件总线拼起来。**浏览主流程即可，不求全懂** |
| `packages/coding-agent/src/core/cache-warmer.ts` | 一个精巧的真实技巧：预写缓存前缀省钱。浏览 |

## 体验任务（读代码前做）

1. `pi` 启动，让模型做一个小任务（比如"列出本目录的 ts 文件"）。
2. 连续对话 3-4 轮后按两下 `Escape` 打开 `/tree`，选最早的一轮继续对话——观察分支如何产生。
3. 运行 `/session` 看会话文件路径，打开该 JSONL，对照 `session-format.md` 找出 `id`/`parentId` 构成的树、你刚才的分支点。
4. 运行 `/compact 总结一下我们在做什么`，观察压缩前后 footer 的 token 变化。
5. `pi --export <会话文件> out.html` 导出 HTML，直观看到整棵树。

## 示例（伪代码级理解目标）

会话 JSONL 结构示意（以真实文件格式为准）：

```jsonc
// 每行一个对象，关键字段：
{ "id": "m1", "parentId": null, "role": "user", "content": "任务A" }
{ "id": "m2", "parentId": "m1", "role": "assistant", "content": "..." }
{ "id": "m3", "parentId": "m2", "role": "user", "content": "改成任务B" }   // 分支点
{ "id": "m4", "parentId": "m2", "role": "user", "content": "继续任务A" } // 另一分支
```

"当前分支"是从根到某节点的路径；`/tree` 换分支 = 换这条路径的端点。历史永不删除。

## 练习任务

1. **基础**：完成上面 5 个体验任务，写一页笔记：`/tree`、`/fork`、`/clone`、`--fork` 四者的区别（提示：前三个基于树/新文件，`/fork` 复制到新文件并允许改写提示）。
2. **基础**：手画你自己的会话树（从 JSONL 里提取 id/parentId），标注当前活动分支。
3. **进阶**：读 `core/compaction/` 后回答：压缩保留哪些消息？summary 写成什么类型的记录？如果压缩错了怎么恢复？（用 `/tree` 实际验证）
4. **进阶**：对比 `core/tools/` 里 `bash` 工具的 description 文案与你自己会怎么写，思考提示词工程对工具使用准确率的影响。写 3 条观察。
5. **进阶**：`pi --tools read,grep,find,ls -p "审查这个项目的依赖风险"` 跑一次只读模式，然后解释 `--tools` allowlist 在 agent-session.ts 里如何生效。

## 自测清单

- [ ] 能画出含一个分支的五节点会话树，并说出"切换分支"在数据结构上是什么操作
- [ ] 能说出压缩的两种触发时机和恢复手段
- [ ] 能解释"压缩有损但历史不丢"为什么不矛盾
- [ ] 能列举默认 4 工具 + Windows powershell，并陈述极简工具集的利弊
- [ ] 读过 agent-session.ts 的主流程并能指出：用户输入进来后依次经过哪些模块

## 常见坑

- 把 JSONL 当日志顺序读——它是树，不是列表；当前分支才是"对话"。
- 以为 `/compact` 删除了历史：只是当前活动路径换了视图，完整树还在文件里。
- 在 pi 源码目录里实验时记得用 `--no-session` 或指定 `--session-dir`，避免实验会话混进默认目录。
