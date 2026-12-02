// 酒馆世界书独立页验收：列表读取 / 搜索 / 使用中标记 / 确认闸门 / 批量删除 / 兜底接口 / 页面接线
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEN_DIR, IS_WORKSPACE_LAYOUT } from './lib/harness.mjs';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const GEN = GEN_DIR;
// v2.0-A：构建产物开头多一行 var OPF_STYLES_CSS = "...";（外置样式常量），比对 JS 分块时先剥掉
const stripStyles = (s) => String(s || '').replace(/^var OPF_STYLES_CSS = .*;\n/, '');
const built = fs.readFileSync(GEN + '/index.js', 'utf8');

let pass = 0;
const fails = [];
function ok(label, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fails.push(label + (detail ? '｜' + detail : '')); console.log('  ✗ ' + label + (detail ? '｜' + detail : '')); }
}
function section(t) { console.log('\n===== ' + t + ' ====='); }

// ---------- 最小 DOM ----------
const DOM = { els: {} };
function makeEl(tag) {
  const el = {
    tagName: tag, id: '', className: '', textContent: '', title: '', value: '', type: '', placeholder: '',
    checked: false, disabled: false, style: {}, children: [], listeners: {}, attrs: {}, parentNode: null,
    appendChild(c) { this.children.push(c); if (c) { c.parentNode = this; if (c.id) DOM.els[c.id] = c; } return c; },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } }
  };
  return el;
}
const doc = {
  head: makeEl('head'), body: makeEl('body'), activeElement: null,
  createElement: makeEl,
  createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
  getElementById(id) { return DOM.els[id] || null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {},
  get readyState() { return 'complete'; }
};
function addEl(id, tag) {
  const el = makeEl(tag || 'div'); el.id = id; DOM.els[id] = el; return el;
}

// ---------- 宿主 mock ----------
const logs = [];
const ctx = {
  console: { log() { logs.push(Array.prototype.slice.call(arguments).join(' ')); }, warn() {}, error() {} },
  setTimeout, clearTimeout,
  Promise, JSON, Array, Object, String, Number, Math, Date, RegExp, Error
};
vm.createContext(ctx);
let loadErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { loadErr = e; }
ok('index.js 可装载', !loadErr, loadErr && loadErr.message);

const deletedCalls = [];
let rescanCalls = 0;
const mod = {
  world_names: ['alpha', 'beta', 'gamma', 'Zeta', 'delta', ''],
  selected_world_info: ['beta'],
  updateWorldInfoList: function () { rescanCalls++; return Promise.resolve(); },
  deleteWorldInfo: function (name) {
    var i = this.world_names.indexOf(name);
    if (i < 0) return Promise.resolve(false);
    this.world_names.splice(i, 1);
    deletedCalls.push(name);
    return Promise.resolve(true);
  }
};
const fetchCalls = [];
const updateListCalls = [];
let confirmAnswer = true;
let confirmMsg = '';
let hideModule = false;

const host = {
  characters: [{ data: { extensions: { world: 'alpha' } } }],
  characterId: 0,
  chatMetadata: { world_info: 'Zeta' },
  getWorldInfoNames: function () { return mod.world_names.filter(Boolean).slice(); },
  getRequestHeaders: function () { return { 'Content-Type': 'application/json' }; },
  updateWorldInfoList: function () { updateListCalls.push(1); }
};
ctx.SillyTavern = { getContext: function () { return host; } };
ctx.document = doc;
ctx.window = { confirm: function (m) { confirmMsg = m; return confirmAnswer; } };
ctx.probeWorldModule = function () { return Promise.resolve(hideModule ? null : mod); };
let trashAdds = 0, backupFail = false, promptAnswer = '确认删除';
ctx.stwReadBook = function () { return backupFail ? Promise.reject(new Error('假装读不到')) : Promise.resolve('{"entries":{}}'); };
ctx.stwTrashAdd = function (recs) { trashAdds += recs.length; return Promise.resolve(); };
ctx.stwTrashTrim = function () { return Promise.resolve(); };
ctx.window.prompt = function () { return promptAnswer; };
ctx.fetch = function (url, opts) {
  fetchCalls.push({ url: url, opts: opts });
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve([]); } });
};

const wait = (ms) => new Promise(r => setTimeout(r, ms || 20));
async function waitIdle() {
  for (let i = 0; i < 100; i++) {
    const s = ctx.ST.stw;
    if (!s || (!s.loading && !s.busy)) { await wait(5); if (!s || (!s.loading && !s.busy)) return; }
    await wait(5);
  }
  throw new Error('等待空闲超时');
}

// ---- 页面骨架元素（渲染只查 id，不用真解析 HTML） ----
addEl('opf-page-stw');
const listEl = addEl('opf-stw-list');
const cntEl = addEl('opf-stw-count');
const filtEl = addEl('opf-stw-filter', 'input');
const hidEl = addEl('opf-stw-hideactive', 'input');
const ackEl = addEl('opf-stw-ack', 'input');
const delEl = addEl('opf-stw-del', 'button');
const sumEl = addEl('opf-stw-delsum');

// ---- 1. 书名排序 / 去重 ----
section('1. stwSortNames：排序 + 大小写去重');
const sorted = ctx.stwSortNames(['b', 'A', 'a', '']).map(String);
ok('去重后 2 个（A/a 视为同名）', sorted.length === 2, JSON.stringify(sorted));
ok('空串被丢掉', sorted.indexOf('') < 0, JSON.stringify(sorted));
ok('中文排序不炸且保留全部', ctx.stwSortNames(['第 2 本', '第 10 本', '第 1 本']).length === 3);

// ---- 2. 读取列表 ----
section('2. stwRefresh：从酒馆读世界书清单');
ctx.stwRefresh(false);
await waitIdle();
const stw = ctx.ST.stw;
ok('loading 结束', stw.loading === false);
ok('读到 5 本（去空）', (stw.names || []).length === 5, JSON.stringify(stw.names));
ok('模块已缓存', !!stw.mod && typeof stw.mod.deleteWorldInfo === 'function');
ok('页面状态行显示共 5 本', cntEl.textContent.indexOf('共 5 本') >= 0, cntEl.textContent);

// ---- 2.5 刷新时重扫磁盘 ----
section('2.5 点「刷新列表」会重扫酒馆 world_names');
ctx.stwRefresh(true);
await waitIdle();
ok('调了一次 updateWorldInfoList', rescanCalls === 1, String(rescanCalls));
ok('刷新后书单仍有 5 本', (ctx.ST.stw.names || []).length === 5, JSON.stringify(ctx.ST.stw.names));

// ---- 3. 使用中标记 ----
section('3. 使用中标记：全局 / 角色 / 聊天');
ok('beta 是全局激活', ctx.stwTags('beta').indexOf('全局') >= 0, JSON.stringify(ctx.stwTags('beta')));
ok('alpha 是当前角色主书', ctx.stwTags('alpha').indexOf('角色') >= 0, JSON.stringify(ctx.stwTags('alpha')));
ok('Zeta 是聊天绑定书', ctx.stwTags('Zeta').indexOf('聊天') >= 0, JSON.stringify(ctx.stwTags('Zeta')));
ok('gamma 没被使用', ctx.stwUsed('gamma') === false);

// ---- 4. 搜索 / 只看未使用 ----
section('4. 搜索 + 只看未使用');
stw.filter = 'mm'; stw.hideActive = false;
ok('筛选 mm 只剩 gamma', ctx.stwVisibleNames().length === 1 && ctx.stwVisibleNames()[0] === 'gamma', JSON.stringify(ctx.stwVisibleNames()));
stw.filter = ''; stw.hideActive = true;
const unused = ctx.stwVisibleNames();
ok('只看未使用滤掉 alpha/beta/Zeta', unused.indexOf('alpha') < 0 && unused.indexOf('beta') < 0 && unused.indexOf('Zeta') < 0 && unused.indexOf('gamma') >= 0, JSON.stringify(unused));
stw.filter = 'AL'; stw.hideActive = false;
ok('搜索不区分大小写', ctx.stwVisibleNames().length === 1 && ctx.stwVisibleNames()[0] === 'alpha', JSON.stringify(ctx.stwVisibleNames()));
stw.filter = ''; stw.hideActive = false;

// ---- 5. 页面渲染 + 确认闸门 ----
section('5. 页面渲染与「我确认」闸门');
listEl.children = [];
ctx.stwRenderPage();
ok('列表渲染出 5 本书', listEl.children.length === 5, String(listEl.children.length));
ok('使用中的书带标记', listEl.children.some(row => row.children.some(c => c.className === 'opf-stw-tag')), '没有 opf-stw-tag');
ok('没勾选时删除键禁用', delEl.disabled === true);
ok('勾选前提示还没勾选', sumEl.textContent.indexOf('还没勾选') >= 0, sumEl.textContent);
stw.checked = { gamma: true };
ctx.stwSyncPage();
ok('勾了但没确认时删除键仍禁用', delEl.disabled === true, 'disabled=' + delEl.disabled);
ok('提示还要勾确认', sumEl.textContent.indexOf('确认') >= 0, sumEl.textContent);
ackEl.checked = true;
ctx.stwSyncPage();
ok('确认后才可点删除', delEl.disabled === false, 'disabled=' + delEl.disabled);
ok('删除键带数量', delEl.textContent.indexOf('（1）') >= 0, delEl.textContent);
// 勾选一变，确认自动失效
ctx.stwResetAck();
ctx.stwSyncPage();
ok('勾选变化会重置确认', ackEl.checked === false && delEl.disabled === true, 'disabled=' + delEl.disabled);

// ---- 6. 不再有「全选」这种一键操作 ----
section('6. 没有全选键');
ok('页面没有全选按钮', built.indexOf('opf-stw-all') < 0 && built.indexOf('stwSetAllVisible') < 0);
stw.filter = 'gamma'; listEl.children = [];
ctx.stwRenderList();
stw.filter = ''; ctx.stwRenderList();

// ---- 7. 删除前确认框 ----
section('7. 删除前确认框');
stw.checked = { alpha: true, gamma: true };
ackEl.checked = true;
confirmAnswer = false;
const beforeCalls = mod.world_names.slice();
ctx.stwConfirmDelete();
await wait(30);
ok('点取消不删文件', JSON.stringify(mod.world_names) === JSON.stringify(beforeCalls), JSON.stringify(mod.world_names));
ok('确认框有书名预览', confirmMsg.indexOf('alpha') >= 0 && confirmMsg.indexOf('gamma') >= 0, confirmMsg.slice(0, 120));
ok('提示正被使用的书', confirmMsg.indexOf('正被使用') >= 0 && confirmMsg.indexOf('alpha') >= 0, confirmMsg.slice(0, 300));
ok('说明删的是 worlds 里的 json', confirmMsg.indexOf('worlds') >= 0, confirmMsg.slice(0, 400));
// 没勾确认时根本不进删除
ackEl.checked = false;
confirmAnswer = true;
const before2 = mod.world_names.slice();
ctx.stwConfirmDelete();
await wait(30);
ok('没勾「我确认」时拒绝删除', JSON.stringify(mod.world_names) === JSON.stringify(before2), JSON.stringify(mod.world_names));

// ---- 8. 批量删除（走酒馆内部接口） ----
section('8. 批量删除');
ackEl.checked = true;
ctx.stwConfirmDelete();
await waitIdle();
ok('删了 alpha 和 gamma', deletedCalls.indexOf('alpha') >= 0 && deletedCalls.indexOf('gamma') >= 0, JSON.stringify(deletedCalls));
ok('书单刷新后少了这两本', ctx.ST.stw.names.indexOf('alpha') < 0 && ctx.ST.stw.names.indexOf('gamma') < 0, JSON.stringify(ctx.ST.stw.names));
ok('剩余 3 本', ctx.ST.stw.names.length === 3, JSON.stringify(ctx.ST.stw.names));
ok('勾选被清空', ctx.stwCheckedNames().length === 0);
ok('确认被重置', ackEl.checked === false);
ok('busy 已复位', ctx.ST.stw.busy === false);
ok('toast 报删除数量', logs.some(l => l.indexOf('已删除 2 本世界书') >= 0), logs.slice(-3).join(' | '));
ok('删之前备份了 2 本', trashAdds === 2, String(trashAdds));

// ---- 8.5 备份失败就不删 ----
section('8.5 备份失败时拒绝删除');
backupFail = true;
stw.checked = { delta: true };
ackEl.checked = true;
confirmAnswer = true;
ctx.stwConfirmDelete();
await waitIdle();
ok('备份失败文件仍在', mod.world_names.indexOf('delta') >= 0, JSON.stringify(mod.world_names));
ok('没执行删除', deletedCalls.indexOf('delta') < 0, JSON.stringify(deletedCalls));
backupFail = false;
stw.checked = {};

// ---- 9. 兜底：拿不到模块时直接调接口 ----
section('9. 兜底删除接口');
hideModule = true;
ctx.ST.stw.mod = null;
ctx.ST.stw.modPromise = null;
await ctx.stwDeleteOne(null, 'dummy');
ok('调了 /api/worldinfo/delete', fetchCalls.some(x => x.url === '/api/worldinfo/delete' && x.opts && JSON.parse(x.opts.body).name === 'dummy'), JSON.stringify(fetchCalls));
ok('删完刷新酒馆列表', updateListCalls.length === 1, String(updateListCalls.length));
ctx.fetch = function () { return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve([]); } }); };
let rejected = false;
try { await ctx.stwDeleteOne(null, 'dummy2'); } catch (e) { rejected = true; }
ok('接口失败会 reject', rejected);
hideModule = false;

// ---- 10. 页面接线 ----
section('10. 独立页接线');
ok('PAGE_DEFS 里有 stw 页', /\{ id: "stw",\s+label: "酒馆世界书" \}/.test(built));
ok('导航「管理」组里有 stw', /\{ title: "管理", items: \["stw"\] \}/.test(built));
ok('建页时注入 STW_HTML', /p\.id === "stw"/.test(built) && /d\.innerHTML = STW_HTML/.test(built));
ok('启动时绑页面', /stwBindPage\(\);/.test(built));
ok('切到 stw 时渲染', /if \(id === "stw"\) \{ try \{ stwRenderPage\(\); \} catch \(e\) \{\} \}/.test(built));
ok('新舞台 rail 用 NAV_GROUPS 渲染 #opf-tab-<id>（含 stw）', /nav\.appendChild\(opfNavButton\(id, label, PAGE_WORDS\[id\] \|\| "", PAGE_NUMS\[id\], false\)\)/.test(built) && /id = "opf-tab-" \+ id/.test(built));
ok('页面有刷新/筛选/清空', built.indexOf('opf-stw-refresh') >= 0 && built.indexOf('opf-stw-filter') >= 0 && built.indexOf('opf-stw-none') >= 0);
ok('页面没有全选（防误触）', built.indexOf('opf-stw-all') < 0);
ok('有回收站与恢复', built.indexOf('opf-stw-trash') >= 0 && built.indexOf('stwRestoreBook') >= 0);
ok('删前先备份', built.indexOf('stwTrashAdd') >= 0 && built.indexOf('先备份进回收站') >= 0);
ok('超过 3 本要打字确认', built.indexOf('确认删除') >= 0 && built.indexOf('window.prompt') >= 0);
ok('页面有确认勾选与删除键', built.indexOf('opf-stw-ack') >= 0 && built.indexOf('opf-stw-del') >= 0);
ok('世界书侧栏不再有批量删除页签', built.indexOf('opf-lside-tab-stw') < 0 && built.indexOf('stwBuildTabs') < 0 && built.indexOf('LSIDE_CSS4') < 0);
ok('模块顺序：39 在 40 前面', fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort().indexOf('39-stworld.js') < fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort().indexOf('40-shell.js'));

// ---- 11. 构建同步 ----
section('11. 构建同步');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
ok('index.js 与 src/ 同步', stripStyles(built) === concat);
// 分发副本只在工作区布局存在；仓库布局下跳过
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);