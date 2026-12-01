// 快速开局验收：模块删除 / 条目名解析 / 地点索引 / 智能勾选计划 / UI 与产物的接线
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

// ---- 装载产物（无 DOM 环境；函数声明会挂到 context 上）----
const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {} };
vm.createContext(ctx);
let loadErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { loadErr = e; }
ok('index.js 可在无 DOM 环境装载', !loadErr, loadErr && loadErr.message);

// ---- 1. 文本总结模块已删除 ----
section('1. 「网游核心 · 文本总结」模块已删除');
ok('产物无 initMemo', built.indexOf('initMemo') < 0);
ok('产物无 addMemoUI', built.indexOf('addMemoUI') < 0);
ok('产物无 opf-memo 样式/节点', built.indexOf('opf-memo') < 0);
ok('产物无「文本总结」文案', built.indexOf('文本总结') < 0);
ok('产物无「网游核心」文案', built.indexOf('网游核心') < 0);
const tools = fs.readFileSync(GEN + '/src/34-preset-tools.js', 'utf8');
ok('34-preset-tools.js 不再有 MEMO 定义', tools.indexOf('MEMO') < 0);
ok('34-preset-tools.js 保留合规自检', tools.indexOf('function maybeAutoCompliance') >= 0);
const boot = fs.readFileSync(GEN + '/src/99-boot.js', 'utf8');
ok('99-boot.js 不再调用 initMemo', boot.indexOf('initMemo') < 0);

// ---- 2. 条目名解析 ----
section('2. 条目名解析（qsParseComment）');
const P = ctx.qsParseComment;
ok('qsParseComment 可用', typeof P === 'function');
const c1 = P('[本体][势力][奥古斯提姆帝国]艾瑟嘉德(快乐柠萌茶)');
ok('普通地点：国家/名字/无上级', c1 && c1.country === '奥古斯提姆帝国' && c1.name === '艾瑟嘉德' && c1.group === '', JSON.stringify(c1));
const c2 = P('[本体][势力][奥古斯提姆帝国][红叶镇]赤枫堡(快乐柠萌茶)');
ok('下一级地点：带上级', c2 && c2.group === '红叶镇' && c2.name === '赤枫堡', JSON.stringify(c2));
const c3 = P('[本体][势力][诺斯加德联盟]节庆总览');
ok('专题条目也能解析出名', c3 && c3.name === '节庆总览', JSON.stringify(c3));
const c4 = P('[DLC][扩展][克苏鲁扩展][食尸鬼势力]食尸鬼势力-政治与社会(风见幽冷，Aoo改)');
ok('DLC 扩展条目不当地点', c4 === null, JSON.stringify(c4));
const c5 = P('[本体][额外设定]核心数值表');
ok('规则条目不当地点', c5 === null);
ok('冒险区域按地区组解析', (function () { var p = P('[本体][冒险区域][无尽树海]臭鱼窝'); return p && p.country === '无尽树海' && p.name === '臭鱼窝'; })());
const c6 = P('[本体][势力][诺斯加德联盟][城镇][挽歌堡]挽歌堡');
ok('多层标签：chain 全保留、最后一个是上级', c6 && c6.chain.join(',') === '城镇,挽歌堡' && c6.group === '挽歌堡' && c6.name === '挽歌堡', JSON.stringify(c6));
ok('类型词可识别', ctx.qsTypeOf(c6) === '城镇');

// ---- 3. 地点索引 ----
section('3. 地点索引（qsIndex）');
const E = (id, comment, size) => ({ id: id, comment: comment, content: 'x'.repeat(size || 100), sel: false, cat: '', region: '' });
const LIST = [
  E('a1', '[本体][势力][奥古斯提姆帝国]奥古斯提姆帝国(作者)'),
  E('a2', '[本体][势力][奥古斯提姆帝国]政治与社会'),
  E('a3', '[本体][势力][奥古斯提姆帝国]文化'),
  E('a4', '[本体][势力][奥古斯提姆帝国]艾瑟尼亚省(快乐柠萌茶)'),
  E('a5', '[本体][势力][奥古斯提姆帝国]艾瑟嘉德(快乐柠萌茶)'),
  E('a6', '[本体][势力][奥古斯提姆帝国][红叶镇]红叶镇(快乐柠萌茶)'),
  E('a7', '[本体][势力][奥古斯提姆帝国][红叶镇]赤枫堡(快乐柠萌茶)'),
  E('a8', '[本体][势力][奥古斯提姆帝国][时钟塔城]派阀(快乐柠萌茶)'),
  E('n1', '[本体][势力][诺斯加德联盟]总览'),
  E('n2', '[本体][势力][诺斯加德联盟]文化'),
  E('n3', '[本体][势力][诺斯加德联盟]政治与社会'),
  E('n4', '[本体][势力][诺斯加德联盟]节庆总览'),
  E('n5', '[本体][势力][诺斯加德联盟][节庆]耀日回归祭'),
  E('n6', '[本体][势力][诺斯加德联盟]挽歌堡'),
  E('n7', '[本体][势力][诺斯加德联盟][城镇][挽歌堡]挽歌堡'),
  E('n8', '[本体][势力][诺斯加德联盟][城镇][挽歌堡][黑冠台]黑冠台'),
  E('s1', '[本体][势力][索伦蒂斯王国]索伦蒂斯王国(△一串)'),
  E('s2', '[本体][势力][索伦蒂斯王国]地理与文化'),
  E('s3', '[本体][势力][索伦蒂斯王国]银帆城'),
  E('b1', '[本体][势力][伯伦斯法环]政治与社会'),
  E('b2', '[本体][势力][伯伦斯法环]雾晶港'),
  E('b3', '[本体][势力][伯伦斯法环][雾晶港]政治与社会'),
  E('r1', '[本体][额外设定]核心数值表'),
  E('r2', '[本体][额外设定]品质效果限定'),
  E('r3', '[本体][额外设定]技能装备道具生成规则'),
  E('r4', '[本体][额外设定]经济价格指南'),
  E('r5', '[本体][额外设定]角色生成'),
  E('r6', '[本体][额外设定]角色辅助指导'),
  E('r7', '[本体][额外设定]战斗协议'),
  E('w1', '[本体][世界设定]生命层级与社会阶级'),
  E('w2', '[本体][世界设定]世界主设定'),
  E('x1', '[本体][种族]种族概览'),
  E('x2', '[本体][势力]势力概览'),
  E('x3', '[本体][势力][兽族联盟]文化'),
];
const idx = ctx.qsIndex(LIST);
ok('qsIndex 可用', !!idx && Array.isArray(idx.groups));
const oug = (idx.groups || []).find(g => g.country === '奥古斯提姆帝国');
const ougNames = oug ? oug.locs.map(l => l.name) : [];
ok('地点下拉含省份与城镇', ['艾瑟尼亚省', '艾瑟嘉德', '红叶镇', '赤枫堡'].every(n => ougNames.indexOf(n) >= 0), ougNames.join('/'));
ok('地点下拉排除国家总览与专题', ['奥古斯提姆帝国', '政治与社会', '文化', '派阀'].every(n => ougNames.indexOf(n) < 0), ougNames.join('/'));
ok('地点下拉排除节庆单条', !(idx.groups || []).some(g => g.locs.some(l => l.name === '耀日回归祭')));

// ---- 4. 勾选计划 ----
section('4. 智能勾选（qsPlan）');
const plan = ctx.qsPlan;
const ids = marks => marks.map(m => m.id).sort().join(',');
const marksOf = loc => plan(LIST, loc);
const mChifeng = marksOf('[本体][势力][奥古斯提姆帝国][红叶镇]赤枫堡(快乐柠萌茶)');
ok('选中下级地点时勾上地点本身', mChifeng.some(m => m.id === 'a7' && m.topic === 'loc'));
ok('同时勾上级地点', mChifeng.some(m => m.id === 'a6' && m.topic === 'parent'));
ok('勾国家总览（用自己的那条）', mChifeng.some(m => m.id === 'a1' && m.topic === 'overview'));
ok('勾国家文化', mChifeng.some(m => m.id === 'a3' && m.topic === 'culture'));
ok('勾国家政治与社会', mChifeng.some(m => m.id === 'a2' && m.topic === 'politics'));
ok('不勾别国条目', !mChifeng.some(m => ['n1', 'n2', 'n3', 'n4', 's3', 'x3'].indexOf(m.id) >= 0));
ok('不勾专题里的无关条目（派阀等）', !mChifeng.some(m => m.id === 'a8'));

const mWange = marksOf('[本体][势力][诺斯加德联盟]挽歌堡');
ok('节庆只勾「节庆总览」', mWange.some(m => m.id === 'n4' && m.topic === 'festival'));
ok('节庆单条不勾', !mWange.some(m => m.id === 'n5'));
ok('总览用「总览」那条兜底', mWange.some(m => m.id === 'n1' && m.topic === 'overview'));

const mHeiguan = marksOf('[本体][势力][诺斯加德联盟][城镇][挽歌堡][黑冠台]黑冠台');
ok('三层层级：勾地点自己', mHeiguan.some(m => m.id === 'n8' && m.topic === 'loc'));
ok('三层层级：上级取「挽歌堡」而不是类型词', mHeiguan.some(m => m.id === 'n7' && m.topic === 'parent'), mHeiguan.map(m => m.id + ':' + m.topic).join(' '));
ok('三层层级：不把「城镇」当地点找', !mHeiguan.some(m => m.id === 'n6'));

const mWujing = marksOf('[本体][势力][伯伦斯法环]雾晶港');
ok('地点自己的政治与社会一并勾上', mWujing.some(m => m.id === 'b3' && m.topic === 'locpol'));
ok('国家层级专题也勾上', mWujing.some(m => m.id === 'b1' && m.topic === 'politics'));

const mYinfan = marksOf('[本体][势力][索伦蒂斯王国]银帆城');
ok('「地理与文化」算文化', mYinfan.some(m => m.id === 's2' && m.topic === 'culture'));

const mRules = plan(LIST, '');
ok('不选地点时只勾生成规则', mRules.every(m => m.topic === 'rule'), mRules.map(m => m.id).join(','));
ok('规则包含六条生成规则 + 生命层级', ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'w1'].every(id => mRules.some(m => m.id === id)), ids(mRules));
ok('规则包不含战斗协议与世界主设定', !mRules.some(m => m.id === 'r7' || m.id === 'w2'));
ok('规则包不含种族/势力概览', !mRules.some(m => m.id === 'x1' || m.id === 'x2'));

const mAll = marksOf('[本体][势力][奥古斯提姆帝国]艾瑟嘉德(快乐柠萌茶)');
ok('同一条目不会重复出现', new Set(mAll.map(m => m.id)).size === mAll.length);
ok('每条都能对上真实条目', mAll.every(m => LIST.some(e => e.id === m.id)));

// ---- 5. UI 与接线 ----
section('5. UI 结构 / 接线 / 设置项');
ok('① 页有快速开局卡片', built.indexOf('opf-qs-card') >= 0);
ok('快速开关键与地点下拉存在', built.indexOf('opf-ck-fast') >= 0 && built.indexOf('opf-qs-loc') >= 0);
ok('可视化清单容器存在', built.indexOf('opf-qs-list') >= 0);
ok('卡片式布局（4 个编号卡 + 快速开局卡）', (built.match(/opf-card-no/g) || []).length >= 5, String((built.match(/opf-card-no/g) || []).length));
ok('buildShell 挂载 addQuickStartUI', built.indexOf('addQuickStartUI(root)') >= 0);
ok('世界书勾选变化会刷新清单', built.indexOf("typeof qsRender === 'function'") >= 0);
ok('设置项 quickStart / quickStartLoc 已注册', /quickStart:\s*false/.test(built) && /quickStartLoc:\s*''/.test(built));
ok('开局地点会写进提示词', built.indexOf('[开局地点]') >= 0);
ok('快速开局会强制打开「带世界书」', built.indexOf('s.includeWorld = true') >= 0);
ok('超上限时提供「调高注入上限」', built.indexOf('opf-qs-raise') >= 0);
// ① 页 HTML 的 id 覆盖率：bindPanel / syncFromSettings 绑的每个 id 都必须真的在页面上
const uiSrc = fs.readFileSync(GEN + '/src/30-preset-ui.js', 'utf8');
const htmlMatch = uiSrc.match(/^var OPF_HTML = (".*");$/m);
let uiHtml = '';
try { uiHtml = htmlMatch ? JSON.parse(htmlMatch[1]) : ''; } catch (e) { uiHtml = ''; }
const wantIds = ['opf-body', 'opf-meta', 'opf-demand', 'opf-ck-card', 'opf-ck-world', 'opf-ck-const', 'opf-cap', 'opf-pname',
  'opf-ck-quick', 'opf-ck-meta', 'opf-wload', 'opf-wclear', 'opf-steps', 'opf-json-out', 'opf-actions',
  'opf-btn-run', 'opf-btn-quick', 'opf-btn-save', 'opf-btn-copy', 'opf-qs-card'];
const missIds = wantIds.filter(id => uiHtml.indexOf('id="' + id + '"') < 0);
ok('① 页 HTML 含全部被绑定的 id', !missIds.length, missIds.join(','));

// ---- 6. 构建与版本 ----
section('6. 构建同步与版本');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
ok('index.js 与 src/ 同步（' + srcFiles.length + ' 个分块）', stripStyles(built) === concat);
// 分发副本只在工作区布局存在；仓库布局下跳过
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}
ok('33-quickstart.js 在 99-boot 之前', srcFiles.indexOf('33-quickstart.js') > 0 && srcFiles.indexOf('33-quickstart.js') < srcFiles.indexOf('99-boot.js'));
const mf = JSON.parse(fs.readFileSync(GEN + '/manifest.json', 'utf8'));
const rdm = fs.readFileSync(GEN + '/README.md', 'utf8');
ok('manifest 版本合法', /^\d+\.\d+\.\d+$/.test(mf.version), mf.version);
if (IS_WORKSPACE_LAYOUT) {
  const mfM = JSON.parse(fs.readFileSync(GEN + '/opening-preset-forge/manifest.json', 'utf8'));
  ok('镜像 manifest 同步', mfM.version === mf.version);
}
ok('README 当前版本 = manifest', rdm.includes('当前版本 **v' + mf.version + '**'), mf.version);
ok('README 有本版历史行', rdm.includes('| v' + mf.version + ' |'));
ok('README 已无文本总结条目', rdm.indexOf('网游核心·文本总结（独立模块') < 0);
ok('README 有快速开局说明', rdm.indexOf('### 快速开局（v1.19.0）') >= 0);

// ---- 7. 渲染冒烟（极简假 DOM：只验证「不报错 + 清/选择/清单」这条链）----
section('7. 渲染冒烟（假 DOM）');
function makeEl(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(), children: [], parentNode: null,
    style: {}, className: '', id: '', value: '', type: '', checked: false,
    disabled: false, title: '', placeholder: '', _html: '', _text: '',
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); return c; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  };
  Object.defineProperty(el, 'textContent', {
    get() { return el._text; },
    set(v) { el._text = String(v); el.children.length = 0; },
  });
  Object.defineProperty(el, 'innerHTML', { get() { return el._html; }, set(v) { el._html = String(v); } });
  Object.defineProperty(el, 'options', {
    get() {
      const out = [];
      (function walk(n) { n.children.forEach(c => (c.tagName === 'OPTGROUP' ? walk(c) : out.push(c))); })(el);
      return out;
    },
  });
  return el;
}
const domIds = {};
['opf-qs-loc', 'opf-qs-list', 'opf-qs-stat', 'opf-ck-fast', 'opf-qs-body', 'opf-qs-reapply', 'opf-qs-clear', 'opf-qs-raise', 'opf-cap', 'opf-ck-world', 'opf-meta']
  .forEach(id => { domIds[id] = makeEl(id === 'opf-qs-loc' ? 'select' : 'div'); domIds[id].id = id; });
const cardEl = makeEl('section');
const fakeDoc = {
  createElement: makeEl,
  head: makeEl('head'), body: makeEl('body'), readyState: 'complete',
  getElementById: id => domIds[id] || null,
  addEventListener() {},
};
ctx.document = fakeDoc;
const rootStub = { querySelector: sel => (sel === '#opf-qs-card' ? cardEl : null) };

let smokeErr = null;
const WB = LIST.map(e => Object.assign({}, e));
try {
  ctx.ST.wb = { entries: WB };
  ctx.addQuickStartUI(rootStub);
  ctx.qsRender();
  const s = ctx.getSettings();
  s.quickStart = true;
  s.quickStartLoc = '[本体][势力][奥古斯提姆帝国][红叶镇]赤枫堡(快乐柠萌茶)';
  ctx.qsApply(true);
  ctx.qsRender();
} catch (e) { smokeErr = e; }
ok('addQuickStartUI + qsRender + qsApply 不报错', !smokeErr, smokeErr && (smokeErr.message + '\n' + (smokeErr.stack || '').split('\n')[1]));
ok('地点下拉按国家分组（optgroup）', cardEl._html.indexOf('opf-qs-loc') >= 0 && domIds['opf-qs-loc'].children.some(c => c.tagName === 'OPTGROUP'));
const optNames = domIds['opf-qs-loc'].options.map(o => o.textContent);
ok('下拉里能选到具体地点', optNames.some(t => t.indexOf('赤枫堡') === 0), optNames.slice(0, 5).join(' / '));
ok('下拉含「只勾生成规则」入口', domIds['opf-qs-loc'].options.some(o => o.value === ''));
ok('智能勾选真的写进了 ST.wb', WB.filter(e => e.sel).length === (ctx.QS.marks || []).length && WB.filter(e => e.sel).length >= 10, String(WB.filter(e => e.sel).length));
ok('清单按类别渲染出条目', domIds['opf-qs-list'].children.length >= 3, String(domIds['opf-qs-list'].children.length));
ok('状态行有字数统计', /本功能 \d+ 条/.test(domIds['opf-qs-stat'].textContent), domIds['opf-qs-stat'].textContent);
const firstMark = ctx.QS.marks[0];
ctx.qsToggleMark(firstMark.id, false);
ok('取消一条会写回 sel=false', WB.find(e => e.id === firstMark.id).sel === false);

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);
