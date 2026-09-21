# 练习环境说明

## 环境要求

- Node >= 22.19
- 一个 API key（二选一）：
  - `export ANTHROPIC_API_KEY=sk-ant-...`
  - GLM Coding Plan 用户：`export ZAI_API_KEY=...`（国内版：`ZAI_CODING_CN_API_KEY`，provider 名 `zai-coding-cn`）

## 一次性安装（在本目录执行）

```bash
cd /e/demo/github/pi_learn/exercises
npm install @earendil-works/pi-ai @earendil-works/pi-agent-core tsx
```

`package.json` 已建好（`"type": "module"`），上面的命令会自动把依赖写进去。

注意：这些练习调用真实 API，会花少量钱（单次练习通常 < $0.05）。用便宜模型可进一步降低。

## 运行

```bash
npx tsx stage1/01-hello-stream.ts
npx tsx stage1/02-manual-tool-loop.ts
npx tsx stage2/01-agent-with-tools.ts
npx tsx stage5/01-mini-harness.ts
```

stage4 的扩展不在本目录运行，而是加载进 pi：

```bash
pi -e /e/demo/github/pi_learn/exercises/stage4/my-first-extension.ts
```

## 换模型 / 换厂商

每个练习文件顶部都有两个常量：

```typescript
const PROVIDER = "anthropic";
const MODEL_ID = "claude-sonnet-4-6";
```

换成 GLM 时：`PROVIDER = "zai"`（国内订阅 `zai-coding-cn`），模型 ID 先用 `pi --list-models glm` 查（模型目录随版本刷新，不要猜 ID）。provider 注册也要相应换成本目录导入的对应工厂（如 `zaiProvider`），见 `packages/ai/README.md` 的 Provider Factories 一节。

## 文件清单

| 文件 | 阶段 | 内容 |
|------|------|------|
| `stage1/01-hello-stream.ts` | 1 | 流式事件观察 |
| `stage1/02-manual-tool-loop.ts` | 1 | 手写完整工具调用循环 |
| `stage2/01-agent-with-tools.ts` | 2 | Agent 类 + 多工具 + 事件流 |
| `stage4/my-first-extension.ts` | 4 | 工具 + 命令 + 事件三合一扩展 |
| `stage5/01-mini-harness.ts` | 5 | mini coding agent 骨架 |
