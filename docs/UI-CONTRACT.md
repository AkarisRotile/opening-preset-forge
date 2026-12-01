# UI 契约 · v2.0（业务页只拼积木）

v2.0 的界面分两层：**结构**由 `src/41-ui-kit.js` 的工厂函数产出，**皮肤**由
`src/styles/*.css` 按文件名字典序拼接决定（v2.0 样式已去 `@layer`，层叠靠顺序与选择器权重；
仅保留 `@layer opf-legacy` 承接旧业务页注入的最低层样式）。业务页（30–39、80 等）不碰 CSS，只拼积木。

## 一、四套母版与积木组合

选型看页面在干什么，不按页号。一套母版内部允许少用某块，但不要混搭出第五种骨架。

| 母版 | 用在 | 积木组合（按 DOM 顺序） |
| --- | --- | --- |
| **A 分段创作工坊** | 开局预设、二创角色、命定核心等「填一段 → 出一段」的流程页 | `opfUiHero` → `opfUiTrack`（六段管线，带 done/active）→ `opfUiCassette`（高阶设定，可折叠）→ `.opf-asymmetric` 内两张 `opfUiSheet`（左编辑、右 readonly 预览）→ `opfUiBtn` / `opfUiEmpty` |
| **B Hub 校验沙箱** | 命定系统枢纽、核心精修、正则工坊等「切子页 + 跑校验 + 看沙箱」的页 | `opfUiHero` → `opfUiSubtabs`（页内子标签）→ `.opf-asymmetric`：左 `opfUiSheet`（ribbon + 输入 + actions），右 `opfUiSheet({secondary:true})`（ribbon-meta 标 SANDBOX，内容区自己挂预览容器）→ `opfUiBtn` |
| **C 资产列表工作区** | 自备开局库、造物工坊、酒馆世界书等「左列表、右详情」的页 | `opfUiHero` → `opfUiToolbar`（搜索 + 批量动作）→ `.opf-split-list` 左 `.opf-list` 内多个 `opfUiListItem`，右 `opfUiSheet` 详情 → 空列表用 `opfUiEmpty` 收尾 |
| **D 对谈与设置** | 与始弦聊天、设置页等「对话或表单」的页 | `opfUiHero` → `.opf-chat-stage` 内 `opfUiDialogue`（用户侧传 `user:true`）+ `.opf-composer`；设置页改用 `.opf-form-grid` + `opfUiSwitch` / `opfUiBtn` |

各母版的边界（允许省略，不许替换）：

- **A**：允许 Step 少一栏、Track 项少于 6 个、右侧 Sheet 换成 `opfUiEmpty`；禁止把 Track 改成 Subtabs。
- **B**：允许右栏只留预览、不放输入；禁止页内再造一套 tab 样式（只能 `opfUiSubtabs`）。
- **C**：允许没有搜索、只留批量动作；禁止在列表条目里再嵌 `.opf-card`（用 `opfUiListItem` 的 sub/tags）。
- **D**：允许对话没有 foot；禁止给气泡写背景/描边（用户侧只传 `user:true`）。

## 二、业务页禁写 CSS（红线）

1. 禁止在 `src/*.js` 里出现 `<style`、`OPF_*_CSS` 这类 CSS 字符串注入，也禁止 `document.createElement("style")` 现造样式。
2. 禁止内联**配色 / 圆角 / 阴影**：`style="color:…"`、`style="border-radius:…"`、`style="box-shadow:…"` 一律不许。
   需要强调色就连 03b 的 `.is-danger` / `.is-ok` / `.is-warn` 或主题变量，不要自己写色值。
3. 结构必须调 41-ui-kit。缺积木 → 先在 kit 加函数，再在 `03-components.css` / `03b-components-extra.css` 加类，最后改业务页；不许页内临时造类硬凑。
4. 允许的例外只有：业务算出来的**百分比宽度**（如进度 gauge 的 `width: 42%`），颜色、圆角、阴影仍走变量/类。
5. 用户可见文本一律 `textContent`（或 kit 函数），不拼 HTML 字符串。

### 命名与 token 规约

- 类名一律 `opf-` 前缀；状态用 `.is-*`（`is-active` / `is-done` / `is-selected` / `is-danger` …）；数据钩子用 `data-opf-*`。
- CSS 变量只允许 `--opf-*`，且必须挂在 `#opf-shell`（或其主题类）下；不新增全局变量、不借用旧 `--ink-*`。
- 主题覆盖只写 `#opf-shell.opf-theme-frost|astral|clock`；手机版式只写进 07-mobile.css（去层后根选择器用 `#opf-shell#opf-shell` 双 ID 权重稳压桌面主题，零 !important）。

## 三、新页面接入 4 步

1. **登记**：在 `40-shell.js` 的 `PAGE_DEFS`（必要时加进 `NAV_GROUPS` 分组）补页 id 与显示名；页容器自动生成 `#opf-page-<id>`。
2. **写页**：新建/改 `src/<编号>-*.js`，`render` 函数里只用 41-ui-kit 的 11 个工厂拼 DOM，事件用回调传入，文本走 `textContent`。
3. **写样式**：新类只进 `src/styles/03-components.css`（或 03b）；主题差异进 04/05/06；手机版式进 07。变量一律挂在 `#opf-shell` 下，禁止全局 `:root` 与 `!important`。
4. **上闸门**：把该 `src/*.js` 文件名加进 `tools/test-ui-contract.mjs` 的 `MIGRATED_2_0_FILES`；本地跑 `node tools/test-ui-contract.mjs` 与 `node --check`，完整构建和 `node tools/run-tests.mjs` 交给 Lead。

## 四、层顺序、变量与字号

`src/styles/00-layers.css` 现在只保留一条声明：

`@layer opf-legacy;`

- `opf-legacy`：唯一保留的层，专门承接旧业务分块（30–39、80 等）往 `document.head` 注入的
  `@layer opf-legacy { ... }` 旧样式。它最先声明、处在最低层，保证 v2.0 无层样式永远压得住它；
  旧页面全部迁移完后连这条一起删。
- v2.0 自有样式（01-base 到 08-legacy-bridge）**不再使用任何 `@layer`**，层叠顺序完全由
  `build.mjs` 的文件名字典序拼接保证：base → stage → components（含 03b）→ 四主题 → mobile（双 ID 权重）→ legacy-bridge。
- 手机版式的强制优先级不靠层，而靠 07-mobile.css 里的 `#opf-shell#opf-shell` 双 ID 选择器权重。

核心 token（每套主题都必须齐）：`--opf-bg` `--opf-sheet` `--opf-sheet-alt` `--opf-editor` `--opf-accent` `--opf-accent-ink` `--opf-stark` `--opf-stark-ink` `--opf-text` `--opf-text-dim` `--opf-border` `--opf-ink` `--opf-word-stroke`，外加 03b 的状态色 `--opf-danger` / `--opf-ok` / `--opf-warn`。

字号 4 档：`sm / md / lg / xl`，默认 `md`。入口是 HUD 的 **A- / A+** 与设置页「字号」；
状态写在 `#opf-shell.dataset.fs`（同时持久化 `uiFontSize`）。四档只改 `01-base.css` 的
`--opf-fs-body/editor/code/chat`，业务页禁止写死 px 字号。

## 五、测例守卫 `MIGRATED_2_0_FILES`

`tools/test-ui-contract.mjs` 顶部维护一个名单。本轮（2.0-A）为空：

```js
const MIGRATED_2_0_FILES = [];   // 例：['30-preset-ui.js', '32-world.js']
```

加入流程（以 2.0-B 迁 `30-preset-ui.js` 为例）：

1. 删掉该页所有 `<style` / `OPF_CSS` 字符串注入，改成 41-ui-kit + 03/03b 的类；
2. 把文件名追加进数组：`const MIGRATED_2_0_FILES = ['30-preset-ui.js'];`；
3. 跑 `node tools/test-ui-contract.mjs`，该文件的两项检查（无 `<style`、无内联配色）应变绿。

名单里的 `src/*.js` 逐条检查：无 `<style` 字符串、无 `style="…color/border-radius/box-shadow…"` 内联。
失败时按项排：CSS 文件缺失 → 找 css-forge；`:root` / `!important` → 规则挪进 `#opf-shell` 或换类；95 旧皮肤未清 → 找 shell-forge；工厂结构不对 → 对照 03/03b 的类名补 kit。别改别人文件，先报 Lead。
