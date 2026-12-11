// tools/test-boot-launcher.mjs — 启动冒烟：✦ 悬浮入口必须「带样式」挂上，且点一下能开壳
// 背景：v2.0-B1 把 30-preset-ui 的内联 OPF_CSS 删干净后，注入点只剩 buildShell（惰性）。
// 结果启动时先挂入口、后注入 CSS，入口在 #opf-shell 之外，拿不到 #opf-launcher 的
// position:fixed，于是只剩一个裸 ✦ 文本——现象就是「唤起按钮不见了」。
// 本测例锁死：injectStyle() 必须在建壳之前就把 #opf-launcher 的定位规则放进 <head>。
import fs from 'node:fs';
import path from 'node:path';
import { loadExtension, cleanupTemp, DEV_ROOT } from './lib/harness.mjs';

let failed = 0;
function ok(cond, name, detail) {
  if (cond) console.log('  ✓ ' + name + (detail ? '：' + detail : ''));
  else { failed++; console.log('  ✗ ' + name + (detail ? '：' + detail : '')); }
}

// ---- 能记录父子关系的 DOM 桩：验证「谁被挂到 body 上」和「<head> 里有没有 style」 ----
const byId = new Map();
const _qcache = {};
const headKids = [];
const bodyKids = [];
function makeNode(tag) {
  const n = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '', className: '', textContent: '', innerHTML: '', title: '',
    style: {}, dataset: {}, children: [], childNodes: [], parentNode: null,
    _listeners: {},
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      toggle(c, on) { const has = this._s.has(c); const want = on === undefined ? !has : !!on; if (want) this._s.add(c); else this._s.delete(c); return want; },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.push(c); n.childNodes.push(c); if (c.id) byId.set(c.id, c); return c; },
    insertBefore(c) { return n.appendChild(c); },
    removeChild(c) { const i = n.children.indexOf(c); if (i >= 0) n.children.splice(i, 1); const j = n.childNodes.indexOf(c); if (j >= 0) n.childNodes.splice(j, 1); c.parentNode = null; return c; },
    remove() { if (n.parentNode) n.parentNode.removeChild(n); },
    addEventListener(t, fn) { (n._listeners[t] = n._listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = n._listeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    setAttribute(k, v) { n._attrs[k] = String(v); if (k === 'id') { n.id = String(v); byId.set(n.id, n); } },
    removeAttribute(k) { delete n._attrs[k]; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(n._attrs, k) ? n._attrs[k] : null; },
    _attrs: {},
    querySelector(sel) { const k = n.tagName + ' ' + sel; if (!_qcache[k]) _qcache[k] = makeNode('div'); return _qcache[k]; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 44, bottom: 44, width: 44, height: 44 }; },
    get offsetWidth() { return 44; },
    get offsetHeight() { return 44; },
    focus() {}, blur() {}, click() { (n._listeners.click || []).forEach((fn) => fn({ target: n, preventDefault() {}, stopPropagation() {} })); }
  };
  return n;
}
const head = makeNode('head');
const body = makeNode('body');
head.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = head; headKids.push(c); if (c.id) byId.set(c.id, c); return c; };
body.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = body; bodyKids.push(c); if (c.id) byId.set(c.id, c); return c; };

globalThis.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; }
};
globalThis.document = {
  // 停在 loading：99-boot 会挂 DOMContentLoaded 而不立刻 tryBoot，
  // 免得它对着桩连试 60 次（每次 500ms）把测例拖成半分钟。
  readyState: 'loading',
  addEventListener() {}, removeEventListener() {},
  createElement: (t) => makeNode(t),
  createTextNode: (t) => { const n = makeNode('#text'); n.textContent = t; return n; },
  getElementById: (id) => byId.get(id) || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  head, body,
  documentElement: head
};
globalThis.window = {
  location: { origin: 'http://127.0.0.1:8000' },
  innerWidth: 1280, innerHeight: 900,
  addEventListener() {}, removeEventListener() {},
  matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }; },
  setTimeout, clearTimeout, setInterval, clearInterval
};
if (typeof globalThis.navigator === 'undefined') globalThis.navigator = { userAgent: 'opf-test' };

// 预设页的表单控件是 innerHTML 字符串里的节点，桩不解析 HTML；建壳时会去读它们，
// 这里先行注册几个壳内必读的 id，避免把「桩缺节点」误当成产品缺陷。
for (const id of ['opf-ck-card', 'opf-ck-world', 'opf-ck-const', 'opf-ck-quick', 'opf-ck-meta', 'opf-cap', 'opf-pname']) {
  const n = makeNode('input'); n.id = id; byId.set(id, n);
}

const mod = await loadExtension(['injectStyle', 'launcher', 'opfStylesReady', 'buildShell', 'opfSetTheme', 'opfThemeKey']);
cleanupTemp();

console.log('===== 1. 启动阶段就先注入样式（建壳之前） =====');
ok(byId.get('opf-shell') == null, '建壳前 #opf-shell 不存在（惰性启动前提）');
mod.injectStyle();
const styleEl = byId.get('openingPresetForge_css_v2');
ok(!!styleEl, '<head> 里出现 style#openingPresetForge_css_v2');
ok(!!styleEl && headKids.indexOf(styleEl) >= 0, 'style 挂在 <head>（不是 body）');
ok(!!styleEl && mod.opfStylesReady() === true, 'opfStylesReady() 返回 true');
const css = styleEl ? styleEl.textContent : '';
ok(css.length > 10000, 'CSS 非空', css.length + ' 字符');

console.log('===== 2. #opf-launcher 的可见性规则真的在 CSS 里 =====');
const block = (css.match(/#opf-launcher\s*\{[^}]*\}/) || [''])[0];
ok(/position:\s*fixed/.test(block), 'position: fixed');
ok(/z-index:\s*\d+/.test(block), 'z-index 有值', (block.match(/z-index:\s*([\d]+)/) || [])[1] || '');
ok(/display:\s*inline-flex/.test(block), 'display: inline-flex（有盒子，不是裸文本）');
ok(/height:\s*44px/.test(block) && /min-height:\s*44px/.test(block) && /max-height:\s*44px/.test(block),
  '高度硬锁 44px（top/bottom 打架也拉不成竖条）');
ok(/width:\s*44px/.test(block) && /min-width:\s*44px/.test(block) && /max-width:\s*44px/.test(block),
  '宽度同为 44px（44x44 徽章，不是宽矩形）');
ok(/top:\s*auto/.test(block) && /left:\s*auto/.test(block), '默认只吃 right/bottom 定位');
ok(/\.opf-la-dot[\s\S]{0,160}?position:\s*absolute/.test(css), '状态点绝对定位成角标（不与 ✦ 并排）');
ok(/(--opf-la-bg|background(-color)?):/.test(block) && /(--opf-la-fg|color):/.test(block),
  '有底色与字色（v2.0-B2 起皮肤值走 --opf-la-bg/--opf-la-fg 变量，规则内声明变量即算）');
ok(!/#opf-shell\s+#opf-launcher/.test(css), '没有被误套 #opf-shell 前缀（入口在壳外）');
const skinHits = ['frost', 'astral', 'clock', 'minimal'].filter((t) => new RegExp('#opf-launcher\\[data-theme="' + t + '"\\]').test(css));
ok(skinHits.length === 4, '四套 [data-theme] 皮肤都在 CSS 里', skinHits.join(', ') || '缺');

console.log('===== 3. ✦ 入口挂到 body，点一下能开壳 =====');
const la = mod.launcher();
ok(!!la && la.id === 'opf-launcher', 'launcher() 返回 #opf-launcher');
ok(bodyKids.indexOf(la) >= 0, '#opf-launcher 挂在 body 上');
ok(la && /✦/.test(String(la.childNodes.map((c) => c.textContent).join(''))), '入口含 ✦ 字形');
ok(la && (la._listeners.click || []).length === 1, '入口绑定了 click');
if (la) la.click();
await new Promise((r) => setTimeout(r, 50));   // 首次点击只触发建壳，展开在 promise 链里补一遍
ok(byId.get('opf-shell') != null, '点击后 #opf-shell 已建出来（可打开工作台）');
ok(!!byId.get('opf-shell') && !byId.get('opf-shell').classList.contains('opf-shell-hidden'), '壳处于展开态（无 opf-shell-hidden）');
ok(la && la.style.display === 'none', '开壳后入口自动隐藏');
ok(!!la && /position:\s*fixed/.test(String(la.style.cssText || '')), '保命样式内联：position:fixed 不依赖外部样式表');
ok(!!la && /z-index:\s*2147483000/.test(String(la.style.cssText || '')), '保命样式内联：层级内联');
ok(!!la && /width:44px/.test(String(la.style.cssText || '')) && /height:44px/.test(String(la.style.cssText || '')),
  '保命样式内联：44x44 硬锁在元素自身');
ok(!!la && /var\(--opf-la-bg/.test(String(la.style.cssText || '')), '皮肤走 CSS 变量并带兜底值（样式表缺失时仍有默认外观）');
ok(!!la && ['frost', 'astral', 'clock', 'minimal'].indexOf(la.getAttribute('data-theme')) >= 0,
  '入口自带 data-theme（皮肤跟着主题走）', la ? String(la.getAttribute('data-theme')) : '');

console.log('===== 4. 切主题时入口的 data-theme 必须同步（四套） =====');
for (const t of ['astral', 'clock', 'minimal', 'frost']) {
  mod.opfSetTheme(t, false);
  ok(!!la && la.getAttribute('data-theme') === t, '切到 ' + t + ' → 入口 data-theme 同步', la ? String(la.getAttribute('data-theme')) : '');
}
ok(!!la && la.getAttribute('data-theme') === mod.opfThemeKey(), '入口键名与 opfThemeKey() 一致（纯键，不带 opf-theme- 前缀）', mod.opfThemeKey());

if (failed) { console.log('\n✗ ' + failed + ' 项失败'); process.exit(1); }
console.log('\n✓ 全部通过');