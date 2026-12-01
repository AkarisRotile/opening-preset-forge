// tools/test-ui-contract.mjs — v2.0 UI 契约守卫（零依赖）
// 1) src/styles/*.css：零 !important、零全局 :root、层顺序固定
// 2) 04/05/06 三套主题核心 token 齐全；03b 有状态色
// 3) 95-ui-skin.js：旧巨型皮肤已清、无 60ms MutationObserver 改字器
// 4) MIGRATED_2_0_FILES：名单内 src/*.js 无 <style 字符串、无内联配色/圆角/阴影
// 5) 41-ui-kit.js：11 个工厂齐全，opfUiBtn 文字包 span（轻量 DOM 桩实跑）
// 失败退出码 1。跑法：node tools/test-ui-contract.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = path.join(ROOT, '开局预设生成器');
const SRC = path.join(GEN, 'src');
const STYLES = path.join(SRC, 'styles');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

let total = 0, bad = 0;
function ok(cond, label, extra) {
  total++;
  if (!cond) bad++;
  console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : ''));
  return !!cond;
}
function section(title) { console.log('\n===== ' + title + ' ====='); }
function readText(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
// CSS 注释里允许出现 "禁止 !important / 零 :root" 这类说明，检查前先剥掉
function stripCssComments(s) { return String(s).replace(/\/\*[\s\S]*?\*\//g, ''); }

// ---------- 1. 样式文件公共纪律 ----------
section('1. styles/*.css：零 !important / 零全局 :root / 固定层顺序');
let cssFiles = [];
try {
  cssFiles = fs.readdirSync(STYLES).filter((f) => f.endsWith('.css')).sort();
} catch (e) { cssFiles = []; }
ok(cssFiles.length > 0, 'src/styles/ 下存在 CSS 分块', cssFiles.length ? cssFiles.join(', ') : '（目录缺失）');

const CLEAN = {};
for (const f of cssFiles) CLEAN[f] = stripCssComments(readText(path.join(STYLES, f)) || '');

const bangFiles = cssFiles.filter((f) => /!important/.test(CLEAN[f]));
ok(bangFiles.length === 0, '所有 CSS 文件零 !important', bangFiles.length ? bangFiles.join(', ') : '0 处');

const rootFiles = cssFiles.filter((f) => /(^|[^#\w-]):root\b/.test(CLEAN[f]));
ok(rootFiles.length === 0, '所有 CSS 文件零全局 :root（变量只挂 #opf-shell）', rootFiles.length ? rootFiles.join(', ') : '0 处');

const LAYER_EXPECT = ['opf-legacy', 'opf-base', 'opf-stage', 'opf-components', 'opf-theme', 'opf-mobile'];
const layersSrc = CLEAN['00-layers.css'];
if (!layersSrc) {
  ok(false, '00-layers.css 存在', '文件缺失');
} else {
  const m = layersSrc.match(/@layer\s+([^{};]+);/);
  const got = m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
  ok(got.length === LAYER_EXPECT.length && got.every((v, i) => v === LAYER_EXPECT[i]),
    '00-layers.css 层顺序精确等于 ' + LAYER_EXPECT.join(', '),
    got.length ? got.join(', ') : '（没找到 @layer 语句）');
}

// ---------- 2. 主题 token ----------
section('2. 四套主题核心 token + 03b 状态色');
const TOKENS = ['--opf-bg', '--opf-sheet', '--opf-sheet-alt', '--opf-editor', '--opf-accent',
  '--opf-accent-ink', '--opf-stark', '--opf-stark-ink', '--opf-text', '--opf-text-dim',
  '--opf-border', '--opf-ink', '--opf-word-stroke'];
for (const f of ['04-theme-frost.css', '05-theme-astral.css', '06-theme-clock.css', '06b-theme-minimal.css']) {
  if (!CLEAN[f]) { ok(false, f + ' 存在', '文件缺失'); continue; }
  const miss = TOKENS.filter((t) => !new RegExp(t.replace(/-/g, '\\-') + '\\s*:').test(CLEAN[f]));
  ok(miss.length === 0, f + ' 含 ' + TOKENS.length + ' 个核心 token', miss.length ? '缺 ' + miss.join(', ') : '齐全');
}
const extra = CLEAN['03b-components-extra.css'];
if (!extra) {
  ok(false, '03b-components-extra.css 存在', '文件缺失');
} else {
  const status = ['--opf-danger', '--opf-ok', '--opf-warn'];
  const miss = status.filter((t) => !new RegExp(t.replace(/-/g, '\\-') + '\\s*:').test(extra));
  ok(miss.length === 0, '03b 含状态色 --opf-danger / --opf-ok / --opf-warn', miss.length ? '缺 ' + miss.join(', ') : '齐全');
}

// ---------- 3. 95-ui-skin 旧债 ----------
section('3. 95-ui-skin.js：旧皮肤与 60ms 改字器已清');
const skin = readText(path.join(SRC, '95-ui-skin.js'));
if (skin == null) {
  ok(false, '95-ui-skin.js 存在', '文件缺失');
} else {
  ok(!/\bOPF_SKIN_CSS\s*=/.test(skin), '无 OPF_SKIN_CSS 声明/赋值（10 万字符单行皮肤已删，注释里的清理说明不算）');
  const lines = skin.split('\n');
  let worst = 0, worstNo = 0;
  for (let i = 0; i < lines.length; i++) if (lines[i].length > worst) { worst = lines[i].length; worstNo = i + 1; }
  ok(worst < 5000, '单行长度 < 5000', '最长 ' + worst + ' 字符（第 ' + worstNo + ' 行）');
  const has60 = /setTimeout\([^)]*,\s*60\s*\)/.test(skin);
  const hasMO = skin.includes('MutationObserver');
  ok(!(has60 && hasMO), '无「60ms 定时器 + MutationObserver」改字器', has60 && hasMO ? '两者同时存在' : '已清');
}

// ---------- 4. 迁移守卫 ----------
section('4. MIGRATED_2_0_FILES 迁移守卫');
// 2.0-B 每迁一页就往这里加一个 src 文件名；本轮为空。
const MIGRATED_2_0_FILES = [];
ok(Array.isArray(MIGRATED_2_0_FILES), 'MIGRATED_2_0_FILES 是数组（当前 ' + MIGRATED_2_0_FILES.length + ' 个文件）');
const STYLE_TAG_RE = /<style\b/i;
const INLINE_BAD_RE = /style\s*=\s*(["'])[^"']*(?:color|border-radius|box-shadow)[^"']*\1/i;
for (const f of MIGRATED_2_0_FILES) {
  const t = readText(path.join(SRC, f));
  if (t == null) { ok(false, f + ' 存在', '文件缺失'); continue; }
  ok(!STYLE_TAG_RE.test(t), f + ' 无 <style 字符串');
  ok(!INLINE_BAD_RE.test(t), f + ' 无内联配色/圆角/阴影');
}

// ---------- 5. 41-ui-kit ----------
section('5. 41-ui-kit.js：11 个工厂 + 结构抽查');
const kitSrc = readText(path.join(SRC, '41-ui-kit.js'));
if (kitSrc == null) {
  ok(false, '41-ui-kit.js 存在', '文件缺失');
} else {
  const API = ['opfUiHero', 'opfUiTrack', 'opfUiCassette', 'opfUiSheet', 'opfUiBtn', 'opfUiSubtabs',
    'opfUiToolbar', 'opfUiListItem', 'opfUiSwitch', 'opfUiEmpty', 'opfUiDialogue'];
  const missFn = API.filter((n) => !new RegExp('^function\\s+' + n + '\\s*\\(', 'm').test(kitSrc));
  ok(missFn.length === 0, '11 个工厂函数齐全', missFn.length ? '缺 ' + missFn.join(', ') : API.length + ' 个');

  // 轻量 DOM 桩：只实现工厂用到的那点接口，用来实跑 opfUiBtn 等结构
  function makeEl(tag) {
    return {
      nodeType: 1, tagName: String(tag).toUpperCase(), className: '', id: '', textContent: '',
      type: '', checked: false, placeholder: '', title: '', open: false, value: '',
      children: [], attributes: {}, listeners: {},
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] == null ? null : this.attributes[k]; },
      querySelector() { return null; },
      querySelectorAll() { return []; }
    };
  }
  const stubDoc = {
    createElement: makeEl,
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; }
  };
  const ctx = vm.createContext({ document: stubDoc, window: {}, console: { log() {}, warn() {}, error() {} } });
  let loadErr = null;
  try { vm.runInContext(kitSrc, ctx, { filename: '41-ui-kit.js' }); } catch (e) { loadErr = e; }
  ok(loadErr == null, '工厂代码可在 DOM 桩里加载执行', loadErr ? loadErr.message : 'ok');
  if (loadErr == null) {
    const has = (el, cls) => el && (' ' + el.className + ' ').indexOf(' ' + cls + ' ') >= 0;
    const find = (el, cls) => {
      if (!el || !el.children) return null;
      for (const c of el.children) {
        if (c.nodeType === 1 && has(c, cls)) return c;
        const deep = find(c, cls);
        if (deep) return deep;
      }
      return null;
    };
    const btn = ctx.opfUiBtn('保存', { danger: true });
    ok(has(btn, 'opf-btn') && has(btn, 'is-danger'), 'opfUiBtn 产出 .opf-btn.is-danger');
    ok(btn.children.length === 1 && btn.children[0].tagName === 'SPAN' && btn.children[0].textContent === '保存',
      'opfUiBtn 文字包在 <span> 里');

    const hero = ctx.opfUiHero({ num: '01', title: '标题', sub: 'SUB', tools: [{ label: '导入' }, { label: '生成', cta: true }] });
    ok(has(hero, 'opf-hero') && !!find(hero, 'opf-hero-num') && !!find(hero, 'opf-hero-sub'), 'opfUiHero 结构完整');
    const heroTools = find(hero, 'opf-hero-tools');
    ok(!!heroTools && heroTools.children.length === 2 && has(heroTools.children[1], 'opf-cta'), 'opfUiHero tools 支持普通按钮与 cta');

    const track = ctx.opfUiTrack([{ k: '01', v: '技能' }, { v: '世界书', done: true, active: true }]);
    ok(has(track, 'opf-track') && track.children.length === 2 && has(track.children[1], 'is-done') && has(track.children[1], 'is-active'),
      'opfUiTrack 输出 .opf-node + done/active');
    ok(!!find(track, 'opf-node-k') && !!find(track, 'opf-node-v'), 'opfUiTrack 节点含 .opf-node-k / .opf-node-v');

    const cas = ctx.opfUiCassette({ title: '高阶', chips: ['A'], body: '正文' });
    ok(cas.tagName === 'DETAILS' && has(cas, 'opf-cassette') && !!find(cas, 'opf-cassette-title') && !!find(cas, 'opf-chip') && !!find(cas, 'opf-cassette-body'),
      'opfUiCassette 输出 details/summary/chips/body');

    const sheet = ctx.opfUiSheet({ ribbon: 'R', meta: 'M', secondary: true, children: '内容' });
    ok(has(sheet, 'opf-sheet') && has(sheet, 'is-secondary') && !!find(sheet, 'opf-ribbon') && !!find(sheet, 'opf-ribbon-meta'),
      'opfUiSheet 输出 ribbon/meta/secondary');

    const subs = ctx.opfUiSubtabs([{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }], 'b', () => {});
    ok(has(subs, 'opf-subtabs') && subs.children.length === 2 && has(subs.children[1], 'is-active') && !!find(subs, 'opf-subtab'),
      'opfUiSubtabs 输出 .opf-subtab 并标记 active');

    const bar = ctx.opfUiToolbar({ search: '搜索条目', actions: [{ label: '批量' }] });
    ok(has(bar, 'opf-toolbar') && !!find(bar, 'opf-search') && !!find(bar, 'opf-btn'), 'opfUiToolbar 输出搜索框 + 动作按钮');

    const li = ctx.opfUiListItem({ title: '条目', sub: 'SUB', selected: true, overCap: true, tags: ['标签', { label: '超限', tone: 'danger' }] });
    ok(has(li, 'opf-list-item') && has(li, 'is-selected') && has(li, 'is-over-cap'), 'opfUiListItem 选中/超限状态类正确');
    ok(!!find(li, 'opf-list-main') && !!find(li, 'opf-list-title') && !!find(li, 'opf-list-sub') && !!find(li, 'opf-tag'),
      'opfUiListItem 含 .opf-list-main / title / sub / tag');
    ok(!!find(li, 'is-danger'), 'opfUiListItem 标签支持 danger 色调');

    const sw = ctx.opfUiSwitch({ label: '启用', checked: true });
    const inp = sw.children[0];
    ok(has(sw, 'opf-switch') && inp.tagName === 'INPUT' && inp.type === 'checkbox' && inp.checked === true,
      'opfUiSwitch 用原生 input[type=checkbox]');

    const empty = ctx.opfUiEmpty({ title: '空', desc: '说明', action: { label: '新建' } });
    const hasDesc = empty.children.some((c) => c.nodeType === 1 && String(c.textContent) === '说明');
    ok(has(empty, 'opf-empty') && !!find(empty, 'opf-empty-title') && hasDesc && !!find(empty, 'opf-btn'),
      'opfUiEmpty 输出标题/说明/操作');

    const dlg = ctx.opfUiDialogue({ speaker: '始弦', text: '正文', foot: ['◆ 记忆', '◆ 世界书'], user: true });
    ok(has(dlg, 'opf-dialogue') && has(dlg, 'is-user') && !!find(dlg, 'opf-speaker') && !!find(dlg, 'opf-dialogue-text') && !!find(dlg, 'opf-dialogue-foot'),
      'opfUiDialogue 输出 speaker/text/foot/is-user');
  }
}

// ---------- 汇总 ----------
console.log('\n' + (bad
  ? '✗ ' + bad + '/' + total + ' 项失败（UI 契约未满足）'
  : '✓ 全部通过（' + total + ' 项断言）'));
process.exit(bad ? 1 : 0);
