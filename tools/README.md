# 工程链（tools/）

插件本体零第三方运行依赖、单文件分发（仓库根 `index.js` 是构建产物，酒馆只加载它）。
本目录是它的构建与测试工程链，同样零依赖，只用 Node 内置模块，Node >= 18 即可。

## 常用命令

```bash
node tools/build.mjs            # 构建：拼接 src 分块 + 压缩 CSS，产出 index.js 并做同步校验
node tools/build.mjs --check    # 只校验源码/产物/文档是否同步，不写文件（CI 闸门）
node tools/run-tests.mjs        # 先过 --check，再跑全部离线测例
node tools/run-tests.mjs --verify  # 额外跑 verify-* 验收脚本
node tools/run-tests.mjs --live    # 额外跑需要本机酒馆/Edge 的真机测试（默认跳过）
```

或用 package.json 脚本：`npm run build` / `npm run check` / `npm test`（无需 npm install，没有依赖）。

## 两种目录布局

同一套工具链自适应两种布局，靠「是否存在 `opening-preset-forge/` 分发副本」判断，
不靠目录名，因此仓库布局下的临时联接不会造成误判。

1. **仓库布局（本仓库）**：源码 `src/`、`manifest.json`、`index.js` 都在仓库根。
   构建产物就地写根 `index.js`，没有额外分发副本（DIST 为 null）。
2. **本地开发布局**：源码在 `开局预设生成器/` 子目录，构建同时写三处——
   子目录内的 `index.js`、`opening-preset-forge/` 分发副本、以及（若存在）`.deploy/opf/` 部署镜像。

测例里有约 60 处沿用开发布局的相对路径（`开局预设生成器/...`）。仓库布局下 run-tests 会
临时建一个指向仓库根的 junction（`开局预设生成器 -> .`），让这些路径原样可用，进程退出时
自动删除。**Windows 上删 junction 必须用 `fs.rmdirSync` 只删链接本身；`fs.rmSync` 在
Node 24/Windows 会原生崩溃（0xC0000409）并有跟进目标目录的风险。**

## 外部角色卡 fixture 与跳过机制

命定系统相关的 7 个测例（test-dest-assemble、test-destiny、test-ejs-spec、test-refine-flow、
test-regex-workshop、test-rx-autofix、test-rx-prompt-audit）需要另一个**私有仓库**
`Destined-Poem-Card`（github.com/The-poem-of-destiny，约 250MB、585 个 worldbook 文件）
作为素材源。该仓库不随本插件分发，CI 和陌生克隆都拿不到。

`lib/card-fixtures.mjs` 导出 `cardFixturesAvailable()` 探测素材是否就位（默认找
`<工作区>/_gh/Destined-Poem-Card/worldbook/命定之诗.yaml`）。不可用时这 7 个测例打印
「缺角色卡 fixture，跳过」并不计失败；本地有权限时，设环境变量指向克隆位置即可启用：

```bash
# Windows PowerShell
$env:OPF_CARD_ROOT = "D:\path\to\Destined-Poem-Card"; node tools/run-tests.mjs
```

## 目录说明

- `build.mjs`：构建器。按文件名字典序拼接 `src/` 分块（99-boot 必须最后），压缩
  `src/styles/` 的 CSS 为内联常量，做 vm 语法检查、顶层重复声明检查，并自动生成模块地图。
- `run-tests.mjs`：测试入口。每个 test-*.mjs 在独立子进程跑（300s 超时），互不污染。
- `lib/`：测试基座。`harness.mjs` 提供浏览器桩与扩展源码加载，`card-fixtures.mjs` 处理外部素材。
- `fixtures/`：入库的小型静态夹具（如 preset 格式契约样本）。
- `test-*.mjs`：39 个离线单测。
- `verify-* `：7 个验收脚本，`--verify` 时才跑。

## 为什么 oneoff 等目录不入库

开发机上的 tools/ 还有一批**一次性脚本与中间产物**：probe/dump/diff/extract/smoke/census
类探查脚本（oneoff/）、UI 预览截图与浏览器 profile（ui-preview/，约 10MB）、数据 dump
（dump-rules/、dump-命运/）、人设提取中间件（persona-extract/、persona-src/）、
Gemini 任务与 EJS 检查草稿（gemini-tasks/、ejs-check/）。它们服务于单次排查，没有回归价值，
入库只会制造噪音和体积，故只保留 build/run-tests/lib/fixtures 与正式 test/verify。
