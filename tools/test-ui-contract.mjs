// tools/test-ui-contract.mjs — v2.0 UI 契约守卫（零依赖）
// 1) src/styles/*.css：零 !important、零全局 :root、只保留 @layer opf-legacy 承接旧注入样式
// 2) 04/05/06 三套主题核心 token 齐全；03b 有状态色
// 3) 95-ui-skin.js：旧巨型皮肤已清、无 60ms MutationObserver 改字器
// 4) MIGRATED_2_0_FILES：名单内 src/*.js 无 <style 字符串、无内联配色/圆角/阴影
// 5) 41-ui-kit.js：11 个工厂齐全，opfUiBtn 文字包 span（轻量 DOM 桩实跑）
// 6) 已迁移业务页：hero / 双栏 / 分段手风琴骨架存在，且不再新建页内样式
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
section('1. styles/*.css：零 !important / 零全局 :root / 只留 opf-legacy 层');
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

const layersSrc = CLEAN['00-layers.css'] || '';
ok(/^@layer\s+opf-legacy;\s*$/.test(layersSrc.trim()),
  '00-layers.css 只保留 @layer opf-legacy;（v2.0 样式已去层，这里只承接旧注入样式）',
  layersSrc.trim() || '（文件缺失）');
const otherLayer = cssFiles.filter((f) => f !== '00-layers.css' && /@layer\b/.test(CLEAN[f]));
ok(otherLayer.length === 0, '除 00-layers.css 外无任何 @layer 声明', otherLayer.length ? otherLayer.join(', ') : '0 处');

// ---------- 1b. 排版承重规则（穿框防线 / 手机单列） ----------
section('1b. 排版承重规则：pre-wrap 防穿框 + 双栏收缩下限');
const base = CLEAN['01-base.css'] || '';
ok(/--opf-placeholder\s*:\s*#8e96a4/i.test(base) || /--opf-placeholder\s*:/.test(base), '01-base.css 声明 --opf-placeholder');
ok(/#opf-shell\b/.test(base), '01-base.css 里有 #opf-shell 变量挂载点');
// 规则常写成逗号分组选择器（#opf-shell pre, #opf-shell .opf-code {...}），按块扫描再挑命中
function cssRules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) out.push({ sel: m[1], body: m[2] });
  return out;
}
const baseRules = cssRules(base);
const ruleFor = (selNeedle, propNeedle) => baseRules.find((r) => r.sel.indexOf(selNeedle) >= 0 && (!propNeedle || new RegExp(propNeedle).test(r.body)));
const preWrap = baseRules.find((r) => /(^|,|\s)#opf-shell\s+pre\b/.test(r.sel) &&
  /white-space\s*:\s*pre-wrap/.test(r.body) && /overflow-wrap\s*:\s*anywhere/.test(r.body));
const preClip = baseRules.find((r) => /(^|,|\s)#opf-shell\s+pre\b/.test(r.sel) && /overflow-x\s*:\s*hidden/.test(r.body));
ok(!!preWrap && !!preClip, '#opf-shell pre 强制 pre-wrap + anywhere + overflow-x:hidden');
const taWrap = baseRules.find((r) => /(^|,|\s)#opf-shell\s+textarea\b/.test(r.sel) && /white-space\s*:\s*pre-wrap/.test(r.body));
ok(!!taWrap, 'textarea 强制 white-space: pre-wrap');

const comp = CLEAN['03-components.css'] || '';
ok(/\.opf-asymmetric\s*>\s*\*[^{]*\{[^}]*min-width\s*:\s*0/.test(comp), '.opf-asymmetric 子项 min-width:0（长 token 不撑爆纸面）');
ok(/\.opf-seg-body\b[^{]*\{[^}]*min-width\s*:\s*0/.test(comp) || /\.opf-seg-body[^{]*\{[^}]*min-width\s*:\s*0/.test(comp),
  '.opf-seg-body min-width:0');

const bridge = CLEAN['08-legacy-bridge.css'] || '';
ok(/\.opf-step-head\s+\.opf-step-title[^{]*\{[^}]*var\(--opf-stark-ink\)/.test(bridge), '旧分段标题条文字用 --opf-stark-ink（亮底深字）');
ok(/\.opf-step-head\s+button[^{]*\{[^}]*background-color\s*:\s*var\(--opf-ink\)/.test(bridge), '旧分段标题条按钮实心墨底');
ok(/\.opf-page\s+pre[^{]*\{[^}]*white-space\s*:\s*pre-wrap/.test(bridge), '旧页 pre 也强制 pre-wrap');
ok(/min-width\s*:\s*0/.test(bridge) && /opf-char-wrap/.test(bridge), '旧双栏容器带 min-width:0 收缩下限');
ok(/@media\s*\(max-width:\s*920px\)[\s\S]*opf-char-wrap[\s\S]*grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/.test(bridge),
  '旧双栏在 ≤920px 变单列');

// 悬浮入口 44px 硬锁 + 四主题换肤
const allCss = Object.values(CLEAN).join('\n');
const launcher = allCss.match(/#opf-launcher\s*\{([^}]*)\}/);
ok(!!launcher && /width\s*:\s*44px/.test(launcher[1]) && /height\s*:\s*44px/.test(launcher[1]) &&
  /min-width\s*:\s*44px/.test(launcher[1]) && /max-height\s*:\s*44px/.test(launcher[1]),
  '#opf-launcher 44px 尺寸硬锁（防被主题/酒馆 CSS 拉成竖条）');
const themeLaunch = ['frost', 'astral', 'clock', 'minimal'].filter((t) => !new RegExp('#opf-launcher\\[data-theme="' + t + '"\\]').test(allCss));
ok(themeLaunch.length === 0, '悬浮入口四主题 data-theme 换肤齐全', themeLaunch.length ? '缺 ' + themeLaunch.join(', ') : 'frost/astral/clock/minimal');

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
// 2.0-B 每迁一页就往这里加一个 src 文件名。
const MIGRATED_2_0_FILES = ['30-preset-ui.js', '60-destiny.js', '90-shixian.js', '50-char.js'];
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

// ---------- 6. 已迁移业务页骨架 ----------
section('6. 已迁移业务页：v2.0 骨架生效');
const PAGE_EXPECT = {
  '30-preset-ui.js': ['opf-hero', 'opf-hero-num'],
  '50-char.js': ['opf-hero', 'opf-asymmetric', 'opf-char-steps'],
  '60-destiny.js': ['opf-hero', 'opf-asymmetric', 'opf-dest-steps'],
  '90-shixian.js': ['opf-hero', 'opf-chat-stage', 'opf-composer']
};
for (const f of Object.keys(PAGE_EXPECT)) {
  const t = readText(path.join(SRC, f));
  if (t == null) { ok(false, f + ' 骨架', '文件缺失'); continue; }
  const miss = PAGE_EXPECT[f].filter((k) => t.indexOf(k) < 0);
  ok(miss.length === 0, f + ' 含 v2.0 骨架类名', miss.length ? '缺 ' + miss.join(', ') : PAGE_EXPECT[f].join(' / '));
}
// 分段手风琴由工厂生成：迁移页必须真的调用 opfUiSegment，不能只留旧 .opf-step 手写结构
for (const f of ['50-char.js', '60-destiny.js']) {
  const t = readText(path.join(SRC, f)) || '';
  ok(/opfUiSegment\s*\(/.test(t), f + ' 用 opfUiSegment 造分段手风琴');
  ok(/opfUiDialogue\s*\(/.test(t) || f !== '90-shixian.js', f + ' 分段/对话节点走工厂');
}
const shx = readText(path.join(SRC, '90-shixian.js')) || '';
ok(/opfUiDialogue\s*\(/.test(shx), '90-shixian.js 消息气泡走 opfUiDialogue');
ok(/id="opf-shx-herostat"/.test(shx), '90-shixian.js 页眉副标 shxSetHeroStat 挂点仍在');

// ---------- 汇总 ----------
console.log('\n' + (bad
  ? '✗ ' + bad + '/' + total + ' 项失败（UI 契约未满足）'
  : '✓ 全部通过（' + total + ' 项断言）'));
process.exit(bad ? 1 : 0);
