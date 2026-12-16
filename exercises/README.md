# 练习环境说明

## 环境要求

- Node >= 22.19
- 一个 API key，填入 `exercises/.env`（模板见同目录 `.env.example`；`.env` 已被 gitignore，不会提交）：

```bash
# exercises/.env —— 按手头的 key 填，可多填
ZAI_API_KEY=              # GLM Coding Plan 国际版（provider: zai）
ZAI_CODING_CN_API_KEY=    # GLM Coding Plan 国内版（provider: zai-coding-cn）
DEEPSEEK_API_KEY=         # DeepSeek（provider: deepseek）
```

练习代码启动时自动加载 `exercises/.env`；不放文件、直接在 shell 里 `export` 同名变量也可以。

## 一次性安装（在本目录执行）

```bash
cd <本教程根目录>/exercises
npm install
```

`package.json` 已写好全部依赖（运行时：pi-ai / pi-agent-core / tsx；开发：typescript / @types/node），npm install 一次装齐。

注意：这些练习调用真实 API，会花少量钱（单次练习通常 < $0.05）。用便宜模型可进一步降低。

## 运行

**所有命令都在 exercises 目录下执行**。`npx tsx 文件.ts` 的意思是：用 tsx 这个小工具直接运行 TypeScript 文件，不需要先编译——对 TS 不熟也不用管编译这件事。

```powershell
cd exercises    # 先进入本目录，下面所有命令都从这里执行

npx tsx stage1/01-hello-stream.ts       # 流式事件观察（第一个跑这个）
npx tsx stage1/02-manual-tool-loop.ts   # 手写工具调用循环
npx tsx stage2/01-agent-with-tools.ts   # Agent 类 + 多工具（可加参数指定目录）
npx tsx stage5/01-mini-harness.ts       # mini coding agent 完整实现（/cost /model /back /clear /quit）
```

stage4 的扩展不是独立程序，而是加载进 pi 本体运行：

```powershell
# 同样在 exercises 目录下执行
pi -e ./stage4/my-first-extension.ts
# 进入 pi 后：/hello 触发命令；"数一下 xxx 有几个词" 触发工具
```

## 换模型 / 换厂商

每个练习文件顶部都有两个常量（当前默认 DeepSeek）：

```typescript
const PROVIDER = "deepseek";
const MODEL_ID = "deepseek-flash";
```

模型 ID 以本地目录为准（模型目录随版本刷新，不要猜 ID）：查 `node_modules/@earendil-works/pi-ai/dist/providers/data/deepseek.json` 这类文件，或看 `packages/ai/README.md`。

换成 GLM 时：`PROVIDER = "zai"`（国内订阅 `zai-coding-cn`），模型 ID 用 `pi --list-models glm` 查（先在 pi 里 /login 对应厂商）。stage2 用 `createModels()` 选择性注册，provider 工厂导入也要相应换（如 `zaiProvider`），见 `packages/ai/README.md` 的 Provider Factories 一节；stage1 用 `builtinModels()` 注册全部 provider，只改常量即可；stage5 按 `.env` 里有哪些 key 自动注册对应 provider，运行中 `/model` 切换。

## 文件清单

| 文件 | 阶段 | 内容 |
|------|------|------|
| `stage1/01-hello-stream.ts` | 1 | 流式事件观察 |
| `stage1/02-manual-tool-loop.ts` | 1 | 手写完整工具调用循环 |
| `stage2/01-agent-with-tools.ts` | 2 | Agent 类 + 多工具 + 事件流 |
| `stage4/my-first-extension.ts` | 4 | 工具 + 命令 + 事件三合一扩展 |
| `stage5/01-mini-harness.ts` | 5 | mini coding agent 完整实现（持久化/权限门/树状 /back/压缩/多模型切换） |
