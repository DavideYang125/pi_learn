# 阶段 4：扩展系统实战（ExtensionAPI）

## 阶段目标

学完本阶段你能够：

1. 独立编写并加载 pi 扩展：自定义工具、`/命令`、事件钩子三者至少各一个。
2. 解释 ExtensionAPI 的四类扩展点（工具 / 命令与快捷键 / 事件 / UI）各自的适用场景。
3. 用扩展实现一个真实的安全或效率功能（权限门、路径保护、自动提交等）。
4. 理解"pi 把功能留给扩展"的架构决策：核心保持多小，生态就能长多大。

这是 pi 区别于 Claude Code 的核心机制，也是检验前三阶段理解的试金石：**写扩展 = 在真实 harness 上做 agent 开发**。

## 前置

完成阶段 1-3。理解了工具、事件、会话之后，ExtensionAPI 只是把这些能力开放给你的门。

## 核心概念

- **扩展即 TypeScript 模块**：默认导出一个工厂函数 `function (pi: ExtensionAPI)`，经 jiti 加载，无需编译。放 `~/.pi/agent/extensions/`（全局）、`.pi/extensions/`（项目）或用 `pi -e ./my-ext.ts` 临时加载；改完 `/reload` 热重载。
- **四类扩展点**：
  1. `pi.registerTool()` / `defineTool()`：给模型新工具（或整体替换内置工具）。
  2. `pi.registerCommand()` / `pi.registerShortcut()` / `pi.registerFlag()`：给用户新命令、快捷键、CLI flag。
  3. `pi.on("tool_call", handler)` 等事件：拦截/观察工具调用，实现权限门、审计、自动提交。
  4. UI 组件：自定义编辑器、状态栏、页脚、弹层（`ctx.ui.custom()`）。
- **`ctx.ui`**：扩展与用户交互的通道（select / confirm / input / notify）。
- **官方示例即教材**：`packages/coding-agent/examples/extensions/` 下 60+ 个可运行示例，覆盖了子代理、计划模式、权限门等 pi "没内置"的一切功能。

## 阅读清单（按顺序）

| 文件（相对 pi 仓库根目录） | 读什么 |
|------|--------|
| `packages/coding-agent/docs/extensions.md` | 通读，API 参考 |
| `exercises/stage4/my-first-extension.ts` | 跑通（见下方示例） |
| `packages/coding-agent/examples/extensions/hello.ts` | 最小工具扩展（26 行） |
| `examples/extensions/permission-gate.ts` | 事件钩子做权限确认——**精读** |
| `examples/extensions/todo.ts` | 用自定义消息 + 渲染做待办（pi 说"不内置 todo"，这就是答案） |
| `examples/extensions/plan-mode/` | 用扩展实现计划模式 |
| `examples/extensions/subagent/` | 用扩展实现子代理 |
| `examples/extensions/custom-compaction.ts` | 接管压缩（衔接阶段 3） |
| `examples/extensions/git-checkpoint.ts` | 每回合自动 git 存档 |

## 示例

`exercises/stage4/my-first-extension.ts`（三合一入门扩展）：

```typescript
import { Type } from "@earendil-works/pi-ai";
import { defineTool, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const wordCountTool = defineTool({
  name: "word_count",
  label: "Word Count",
  description: "Count words in the given text",
  parameters: Type.Object({ text: Type.String({ description: "Text to count" }) }),
  async execute(_toolCallId, params) {
    const count = params.text.trim().split(/\s+/).filter(Boolean).length;
    return { content: [{ type: "text", text: `${count} words` }], details: { count } };
  },
});

export default function (pi: ExtensionAPI) {
  // 1) 给模型一个工具
  pi.registerTool(wordCountTool);

  // 2) 给用户一个命令
  pi.registerCommand("hello", {
    description: "Say hello",
    handler: async (args, ctx) => {
      ctx.ui.notify(`Hello ${args || "world"}!`, "info");
    },
  });

  // 3) 观察每一次工具调用
  pi.on("tool_call", async (event) => {
    // 先只观察不改行为；练熟后在这里实现拦截
    console.log(`[ext] tool_call: ${JSON.stringify(event).slice(0, 200)}`);
  });
}
```

加载与验证：

```powershell
# 在 exercises 目录下执行（和其他练习的位置一致；也可用任意指向该文件的路径）
pi -e ./stage4/my-first-extension.ts
# 进入 pi 后输入: /hello pi        （触发命令）
# 再输入: 数一下 "hello world foo" 有几个词   （触发工具）
```

## 练习任务

1. **基础**：跑通示例扩展；把 `word_count` 改成 `dir_stats`（列目录并统计文件类型分布），观察模型何时选择调用它。
2. **基础**：把 `tool_call` 观察器升级为审计器：每次工具调用 `ctx.ui.notify` 显示工具名和参数摘要。
3. **进阶（权限门）**：参照 `permission-gate.ts`，拦截 `bash` 工具中含 `rm -rf`、`git push --force` 的命令，用 `ctx.ui.confirm` 让用户确认。
4. **进阶（路径保护）**：参照 `protected-paths.ts` 思路，阻止 `write`/`edit` 工具触碰 `.env` 和 `node_modules/`。
5. **挑战**：写一个 `review` 命令扩展：`/review` 时读取当前 git diff（`bash` 执行 `git diff`），把结果作为上下文发给模型做代码审查，输出结论。这综合了命令、工具、会话注入。
6. **挑战**：把阶段 3 读过的压缩换成自己的策略（参照 `custom-compaction.ts`）。

## 自测清单

- [ ] 不查文档能写出工具扩展的完整骨架（default export + defineTool + registerTool）
- [ ] 能说出四类扩展点各适合做什么，各举一个官方示例为证
- [ ] 实现过一个会改变模型行为的钩子（拦截/改写），而不只是观察
- [ ] 知道扩展的三种加载位置与信任机制（项目扩展需 trust）
- [ ] 能向别人解释：为什么"todo、plan mode、subagent 都是扩展而非内置"不是功能缺失

## 常见坑

- 扩展文件里用了 ESM 之外的语法导致 jiti 加载失败：看启动时的报错行号，`/reload` 后重试。
- 在 `pi.on("tool_call")` 里做异步确认但忘了 await：拦截不生效。
- 项目级 `.pi/extensions/` 不生效：项目未被信任，`/trust` 后重启。
- 修改扩展后不 `/reload`，以为改了没效果。
