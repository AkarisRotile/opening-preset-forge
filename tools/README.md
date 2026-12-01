# tools/ — 工程链（开发工作区专用）

这目录只在开发工作区跑，不随单文件扩展分发。酒馆里只加载 `开局预设生成器/index.js`。

## 两个入口

```bash
node tools/build.mjs          # 重建：src/*.js + styles/*.css → index.js，并同步分发副本
node tools/build.mjs --check  # 只校验产物与源码/文档是否同步，不写文件
node tools/run-tests.mjs      # 先 build --check，再跑全部 test-*.mjs（39 项，约 35s）
node tools/run-tests.mjs --verify   # 额外跑 verify-*.js（验收脚本）
node tools/run-tests.mjs --live     # 才跑 test-stw-live.mjs（真机，默认跳过）
```

单个测例可直接跑，例如 `node tools/test-atelier.mjs`，退出码 0 = 通过。

## 目录

- `lib/harness.mjs` — 浏览器桩 + `loadExtension()`：把 index.js 的 export 追加进去再 import，测例都靠它拿运行时符号。
- `fixtures/` — 卡片、世界书等测试数据。
- `dump-命运/` — ⑦ 命定页测例直接读的样本（文件名被 test-destiny.mjs 硬编码，别改名）。
- `ui-preview/` — 2.0-B 翻新要对照的基线页面（opf-dev.html 按分块加载 src，改样式时能直接刷）。
- `oneoff/` — 一次性脚本与中间产物，随时可删；输出统一放 `oneoff/out/`。
- 早期归档（人设源文、AI 改写任务、ejs 校验等）已移出，见 `归档/2026-12-02-tools整理/`。

## 提示词可视图（在仓库外）

`开局预设生成器/docs/提示词工程可视化.html` 是生成物，数据源在仓库外的 `.prompt-viz/`：

```bash
node .prompt-viz/gen/gen-regex.mjs   # 10 页各有 gen-*.mjs，从 src 取真值写 extract/<page>.json
node .prompt-viz/check.mjs           # 逐份 JSON 校验 + 统计
node .prompt-viz/build-html.mjs      # 拼成单文件 HTML
node tools/build.mjs                 # 再把 HTML 同步到分发副本
```

改了提示词常量就重跑 `gen-*.mjs`，别直接手改 `extract/*.json`——那是双写，迟早对不上。

## 改源码的纪律

1. `src/` 按文件名字典序拼接，`99-boot.js` 必须最后；插新块用 `80a-`/`80b-` 这种后缀控制顺序。
2. 每块首行写 `//@module 文件名 — 一句话职责`，模块地图由 build 自动生成。
3. 改名/拆文件后要同步改读源码的测例（`test-atelier.mjs`、`test-transport-split.mjs` 这类按文件名 grep 的）。
4. 交付前：`node tools/build.mjs && node tools/run-tests.mjs` 两边都得绿。
