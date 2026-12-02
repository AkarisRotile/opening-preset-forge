// 构建：src/*.js（按文件名排序）→ 开局预设生成器/index.js（+ 分发副本 / docs / 模块地图）
// 用法：node tools/build.mjs            构建并同步
//       node tools/build.mjs --check    只检查同步状态（不写文件）
//
// 唯一版本号真源：开局预设生成器/manifest.json
//   构建期把版本写进 index.js 的 OPF_VERSION，并同步到 opening-preset-forge/ 与 .deploy/opf/。
//   同时校验 README 的「当前版本」与版本历史行，版本漂移会让构建直接失败。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DEV_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 两种布局自适应：
//   本地开发工作区：DEV_ROOT/开局预设生成器（与 .deploy、tools 同级），且有分发副本 opening-preset-forge/
//   GitHub 仓库克隆：DEV_ROOT 本身就是仓库根（manifest.json 与 src/ 直接在根）
// 不能只看「开局预设生成器/manifest.json」——仓库布局下 run-tests 会建同名 junction 指向仓库根，
// existsSync 会透过联接误判。用只在工作区布局才存在的分发副本来区分。
const IS_WORKSPACE_LAYOUT = fs.existsSync(
  path.join(DEV_ROOT, '开局预设生成器', 'opening-preset-forge', 'manifest.json')
);
const ROOT = IS_WORKSPACE_LAYOUT ? path.join(DEV_ROOT, '开局预设生成器') : DEV_ROOT;
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'index.js');
// 本地分发副本与部署仓库镜像只在工作区布局存在；仓库布局下跳过这两个写目标
const DIST = IS_WORKSPACE_LAYOUT ? path.join(ROOT, 'opening-preset-forge') : null;
const DEPLOY = fs.existsSync(path.join(DEV_ROOT, '.deploy', 'opf')) ? path.join(DEV_ROOT, '.deploy', 'opf') : null;
const MANIFEST = path.join(ROOT, 'manifest.json');
const README = path.join(ROOT, 'README.md');
const MAP = path.join(ROOT, '模块地图.md');
const PLAN = path.join(ROOT, '架构优化方案.yaml');
const DOCS = path.join(ROOT, 'docs');
const STYLES = path.join(ROOT, 'src', 'styles');
const UI_CONTRACT = path.join(DOCS, 'UI-CONTRACT.md');
const SPECS = ['命定系统标准.md', '命定核心EJS规范.md', '命定系统EJS进阶规范.md'];
const checkOnly = process.argv.indexOf('--check') >= 0;

const problems = [];
const writes = [];

function rel(p) { return path.relative(DEV_ROOT, p); }
function readIf(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function same(a, b) { return a === b; }
function wantWrite(file, content, label) {
  const cur = readIf(file);
  if (same(cur, content)) return false;
  writes.push(label);
  if (!checkOnly) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content, 'utf8'); }
  return true;
}
function ensureDir(dir) { if (!checkOnly) fs.mkdirSync(dir, { recursive: true }); }
function walk(dir) {
  const out = [];
  (function rec(d) {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) rec(p); else out.push(p);
    }
  })(dir);
  return out;
}
// 把 srcDir 整棵树镜像到 dstDir（查模式下只报差异，不写）
function syncTree(srcDir, dstDir, label) {
  if (!fs.existsSync(srcDir)) { problems.push('缺少源目录：' + rel(srcDir)); return; }
  const srcFiles = walk(srcDir);
  const relFiles = srcFiles.map(f => path.relative(srcDir, f));
  for (const r of relFiles) {
    const content = fs.readFileSync(path.join(srcDir, r));
    const dst = path.join(dstDir, r);
    const cur = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    if (cur && cur.equals(content)) continue;
    writes.push(label + '/' + r.split(path.sep).join('/'));
    if (!checkOnly) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, content); }
  }
  if (fs.existsSync(dstDir)) {
    for (const f of walk(dstDir)) {
      const r = path.relative(dstDir, f);
      if (relFiles.indexOf(r) < 0) {
        problems.push('分发副本里有源目录已不存在的文件：' + rel(path.join(dstDir, r)));
        if (!checkOnly) fs.unlinkSync(f);
      }
    }
  }
}

// ---------- ⓪ 外置样式：src/styles/*.css（字典序）→ 构建期常量 OPF_STYLES_CSS ----------
// 安全脱水：只去注释 + 压缩空白换行；引号内（含 data:image/svg+xml）原样保留，
// calc() 运算符两侧的空格保留（只压 json/逗号/花括号/冒号附近的空白）。
function minifyCss(css) {
  let out = '';
  let quote = '';
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += css[i + 1] || ''; i++; }
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; out += c; continue; }
    if (c === '/' && css[i + 1] === '*') {
      i += 2;
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) i++;
      i++;
      continue;
    }
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f') {
      let j = i;
      while (j < css.length && /\s/.test(css[j])) j++;
      const prev = out[out.length - 1] || '';
      const next = css[j] || '';
      if (!prev || !next) { i = j - 1; continue; }
      if ('{};,>:'.indexOf(prev) >= 0) { i = j - 1; continue; }
      if ('{};,>:'.indexOf(next) >= 0) { i = j - 1; continue; }
      out += ' ';
      i = j - 1;
      continue;
    }
    out += c;
  }
  return out.trim();
}
const styleFiles = fs.existsSync(STYLES) ? fs.readdirSync(STYLES).filter(f => f.endsWith('.css')).sort() : [];
if (!styleFiles.length) { console.log('✗ src/styles/ 里没有 .css 文件'); process.exit(1); }
if (styleFiles.indexOf('00-layers.css') < 0) { console.log('✗ src/styles/00-layers.css 缺失（@layer 声明必须最先）'); process.exit(1); }
const rawStyles = styleFiles.map(f => fs.readFileSync(path.join(STYLES, f), 'utf8').replace(/^\uFEFF/, ''));
const rawStyleChars = rawStyles.reduce((a, s) => a + s.length, 0);
const stylesCss = minifyCss(rawStyles.join('\n'));
const layerDecl = rawStyles[0];
if (!/@layer\s+opf-legacy,\s*opf-base,\s*opf-stage,\s*opf-components,\s*opf-theme,\s*opf-mobile;/.test(layerDecl)) {
  console.log('✗ 00-layers.css 的层顺序不是 opf-legacy, opf-base, opf-stage, opf-components, opf-theme, opf-mobile'); process.exit(1);
}
const styleDecl = 'var OPF_STYLES_CSS = ' + JSON.stringify(stylesCss) + ';';

// ---------- ① 读源码 ----------
const files = fs.readdirSync(SRC).filter(f => f.endsWith('.js')).sort();
if (!files.length) { console.log('✗ src/ 里没有分块文件'); process.exit(1); }
const parts = files.map(f => ({ f, text: fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^\uFEFF/, '') }));

// ---------- ② 版本号（唯一真源 = manifest.json） ----------
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ''))) {
  console.log('✗ manifest.version 不是合法 semver：' + manifest.version); process.exit(1);
}
const version = manifest.version;

// README 必须与 manifest 同步（防止 1.26.1 / 1.26.2 这类漂移）
const readme = fs.readFileSync(README, 'utf8');
if (readme.indexOf('当前版本 **v' + version + '**') < 0) {
  problems.push('README 的「当前版本 **v' + version + '**」与 manifest 不一致（真源是 manifest）');
}
if (readme.indexOf('| v' + version + ' |') < 0) {
  problems.push('README 缺少 v' + version + ' 的版本历史行');
}

// ---------- ③ 拼包 + 注入版本（写到 src/00-header.js，保证 src 拼回来与 index.js 一致） ----------
const COPYRIGHT_BANNER = [
  "/*!",
  " * opening-preset-forge (始弦的魔法大典)",
  " * Copyright (c) 2026 AkarisRotile. All Rights Reserved.",
  " * Source-Available / NOT Open Source.",
  " * 严禁未经事前书面授权的二改、二传、分发、移植、摘抄或“先斩后奏”式使用。",
  " * Upstream card spec attribution: [https://github.com/The-poem-of-destiny/Destined-Poem-Card](https://github.com/The-poem-of-destiny/Destined-Poem-Card)",
  " */"
].join('\n');
const BANNER_RE = /^\/\*!\n \* opening-preset-forge[\s\S]*?\n \*\/\n/;
const verRe = /^var OPF_VERSION = "[^"]*";$/m;
const headerPart = parts.filter(p => p.f === '00-header.js')[0];
if (!headerPart) { console.log('✗ 找不到 00-header.js，无法注入版本'); process.exit(1); }
if (!verRe.test(headerPart.text)) { console.log('✗ 00-header.js 里找不到 var OPF_VERSION 行，无法注入版本'); process.exit(1); }
const headerText = headerPart.text.replace(BANNER_RE, '');
const patchedHeader = COPYRIGHT_BANNER + '\n' + headerText.replace(verRe, 'var OPF_VERSION = "' + version + '";');
if (patchedHeader !== headerPart.text) {
  if (checkOnly) {
    problems.push('src/00-header.js 的版权头或 OPF_VERSION 与构建脚本不一致（跑 node tools/build.mjs 会写入）');
  } else {
    fs.writeFileSync(path.join(SRC, '00-header.js'), patchedHeader, 'utf8');
    headerPart.text = patchedHeader;
    writes.push('src/00-header.js');
  }
}
const built = styleDecl + '\n' + parts.map(p => p.text).join('\n');

// ① 语法解析（纯脚本、无 ESM 语法，vm.Script 可直接解析）
try { new vm.Script(built, { filename: 'index.js' }); }
catch (e) { console.log('✗ 语法错误：' + e.message); process.exit(1); }

// ② 顶层声明重复检查（ES 模块语义下重复声明会让整包不加载——本插件最容易踩的坑）
const decls = {};
const dup = [];
built.split('\n').forEach((l, i) => {
  const m = l.match(/^(?:function|var|const|let|class)\s+([A-Za-z_$][\w$]*)/);
  if (!m) return;
  const n = m[1];
  if (decls[n] != null) dup.push(n + '（第 ' + decls[n] + ' 行 与 第 ' + (i + 1) + ' 行）');
  else decls[n] = i + 1;
});
if (dup.length) { console.log('✗ 顶层声明重复 ' + dup.length + ' 个：\n   ' + dup.join('\n   ')); process.exit(1); }

// ③ 启动块必须在最后
const last = files[files.length - 1];
if (last.indexOf('99-boot') !== 0) console.log('⚠ 最后一个分块不是 99-boot（当前 ' + last + '），启动顺序可能不对');
if (built.indexOf('function tryBoot(') < 0 || built.lastIndexOf('tryBoot(0)') < built.indexOf('function tryBoot(')) console.log('⚠ 未找到预期的启动代码');

// ---------- ④ 模块地图（行数与说明取自各分块 //@module；最后一列保留手写） ----------
const hints = {};
if (fs.existsSync(MAP)) {
  for (const line of readIf(MAP).split('\n')) {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (m) hints[m[1]] = m[4].trim();
  }
}
const mapRows = parts.map(p => {
  const mm = p.text.match(/^\/\/@module\s+([^\n]+)/m);
  let desc = mm ? mm[1].replace(/^[^—]*—\s*/, '').trim() : '';
  if (!desc) desc = mm ? mm[1] : '（无 @module 注释）';
  const lines = p.text.split('\n').length;
  const hint = hints[p.f] || '—';
  return '| `' + p.f + '` | ' + lines + ' | ' + desc + ' | ' + hint + ' |';
});
const totalLines = parts.reduce((a, p) => a + p.text.split('\n').length, 0);
const mapText = [
  '# 模块地图 · 改哪一页只读哪一块',
  '',
  '> **为什么有这份东西**：插件原本是单个 7157 行 / 43 万字符的文件，改任何一页都得整份读，',
  '> 结果就是把 A 页的提示词改到 B 页、把上下文串台。现在源码按页切块放在 `src/`，',
  '> 分发/安装仍然是单文件（酒馆只加载 `index.js`）。',
  '',
  '> **本文件由 `tools/build.mjs` 自动生成**：行数与说明取自每个分块首行的 `//@module`，',
  '> 最后一列「什么时候读它」是手写提示，构建时原样保留。手改会自动被覆盖。',
  '',
  '> **UI 契约（v2.0 起）**：新增页面 / 翻新业务页前先读 [`docs/UI-CONTRACT.md`](docs/UI-CONTRACT.md)——四套母版选型、禁写 CSS 红线、UI 积木工厂与测例守卫。',
  '',
  '## 铁律',
  '',
  '1. **改哪一页，只读/只改那一块**（下表）。跨页改动才同时打开两块，并在提交信息里写明。',
  '2. **改完必须构建**：`node tools/build.mjs` → 拼回 `index.js`，并同步分发副本、docs 与本文件。',
  '3. **构建后必须过闸门**：`node tools/build.mjs --check` + `node tools/run-tests.mjs`。',
  '4. `index.js` 是**产物**，不要直接改它——下次构建就覆盖了。',
  '5. 分块顺序 = 文件名排序；**启动代码必须留在 `99-boot.js`**（函数声明会提升，但 `var` 初始化按顺序执行）。',
  '',
  '## 分块表',
  '',
  '| 文件 | 行数 | 对应页面 / 内容（`//@module`） | 什么时候读它 |',
  '| --- | --- | --- | --- |',
  ...mapRows,
  '| **合计** | **' + totalLines + '** | **' + parts.length + ' 个分块** | |',
  '',
  '> ① / ⑤ / ⑦ 各占两个文件，是因为代码在原始文件里本来就交错。**编号即拼接顺序**，不要改名打乱顺序。',
  '',
  '## 常用命令',
  '',
  '```powershell',
  '# 构建：拼包 + 语法/重复声明检查 + 同步分发副本 / docs / 本文件',
  'node tools/build.mjs',
  '# 只检查"产物、分发副本、文档是否都跟源码同步"（提交前跑）',
  'node tools/build.mjs --check',
  '# 全部离线单测（真机测试加 --live；验收脚本加 --verify）',
  'node tools/run-tests.mjs',
  '```',
  '',
  '`tools/` 只在开发工作区，不随仓库分发。',
  '',
  '## 分发物与源码的关系',
  '',
  '- **安装/分发**：`opening-preset-forge/`（单文件 `index.js` + `manifest.json` + `README.md` + 三份规范）。',
  '- **源码**：`src/`（' + parts.length + ' 个分块）+ `docs/`（使用手册与截图，构建时同步到 `.deploy/opf/docs`）。',
  '- **部署仓库**：`.deploy/opf`（构建时同步 `src/`、`docs/`、`index.js`、`manifest.json`、`README.md`、本文件、规范三件套与《架构优化方案》）。',
  '- 修改插件行为时：**先改 `src/`，再构建**，永远不要反向修改 `index.js`。',
  ''
].join('\n');

// ---------- ⑤ 写产物与分发副本 ----------
wantWrite(OUT, built, 'index.js');
if (DIST) {
  ensureDir(DIST);
  wantWrite(path.join(DIST, 'index.js'), built, 'opening-preset-forge/index.js');
  wantWrite(path.join(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'opening-preset-forge/manifest.json');
  wantWrite(path.join(DIST, 'README.md'), readme, 'opening-preset-forge/README.md');
  for (const s of SPECS) {
    const txt = readIf(path.join(ROOT, s));
    if (txt != null) wantWrite(path.join(DIST, s), txt, 'opening-preset-forge/' + s);
  }
}
wantWrite(MAP, mapText, '模块地图.md');

if (DEPLOY && fs.existsSync(DEPLOY)) {
  wantWrite(path.join(DEPLOY, 'index.js'), built, '.deploy/opf/index.js');
  wantWrite(path.join(DEPLOY, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', '.deploy/opf/manifest.json');
  wantWrite(path.join(DEPLOY, 'README.md'), readme, '.deploy/opf/README.md');
  wantWrite(path.join(DEPLOY, '模块地图.md'), mapText, '.deploy/opf/模块地图.md');
  for (const s of SPECS) {
    const txt = readIf(path.join(ROOT, s));
    if (txt != null) wantWrite(path.join(DEPLOY, s), txt, '.deploy/opf/' + s);
  }
  if (fs.existsSync(PLAN)) wantWrite(path.join(DEPLOY, path.basename(PLAN)), readIf(PLAN), '.deploy/opf/' + path.basename(PLAN));
  syncTree(SRC, path.join(DEPLOY, 'src'), '.deploy/opf/src');
  if (fs.existsSync(DOCS)) syncTree(DOCS, path.join(DEPLOY, 'docs'), '.deploy/opf/docs');
} else if (ROOT !== DEV_ROOT) {
  console.log('⚠ 找不到 .deploy/opf，跳过部署仓库同步');
}

// ---------- ⑥ 汇总 ----------
console.log('分块 ' + files.length + ' 个 ｜ 样式 ' + styleFiles.length + ' 个（' + rawStyleChars + '→' + stylesCss.length + ' 字符）｜ 版本 ' + version + ' ｜ 产物 ' + built.length + ' 字符 ｜ 顶层声明 ' + Object.keys(decls).length + ' 个 ｜ 语法 ✓ ｜ 重复声明 0');
if (!fs.existsSync(UI_CONTRACT)) problems.push('缺少 docs/UI-CONTRACT.md（v2.0 UI 契约文档）');
if (problems.length) {
  console.log('\n✗ 同步/版本问题 ' + problems.length + ' 项：');
  problems.forEach(p => console.log('   · ' + p));
}
if (checkOnly) {
  if (writes.length) { console.log('\n✗ 有 ' + writes.length + ' 处未同步：\n   ' + writes.join('\n   ')); process.exit(1); }
  if (problems.length) process.exit(1);
  console.log('✓ 产物、分发副本、文档全部同步');
} else {
  if (writes.length) console.log('\n✓ 已写入 ' + writes.length + ' 处：\n   ' + writes.join('\n   '));
  else console.log('\n✓ 所有产物已是最新');
  if (problems.length) process.exit(1);
  console.log('\n下一步：node tools/build.mjs --check && node tools/run-tests.mjs');
}
