// 世界书去重验收：同名/同内容重复导入不翻倍、勾选保留、② 页入口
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

const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {} };
vm.createContext(ctx);
let loadErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { loadErr = e; }
ctx.document = { getElementById: () => null };
ok('index.js 可装载', !loadErr, loadErr && loadErr.message);
ctx.getSettings();

const raw = (n, prefix) => Array.from({ length: n }, (_, i) => ({
  uid: i + 1,
  comment: `${prefix}-条目${i + 1}`,
  key: ['关键词' + (i + 1)],
  constant: i === 0,
  content: `${prefix} 第 ${i + 1} 条正文。` + '内容'.repeat(5),
}));
const BOOK = raw(5, '命定之诗');

// ---- 1. 书名归一 ----
section('1. 书名归一（同名世界书识别）');
const L = ctx.wpkNormLabel;
ok('wpkNormLabel 可用', typeof L === 'function');
ok('v4.3 (6) 与 v4.3 (7) 视为同一本', L('命定之诗与黄昏之歌v4.3 (6).json') === L('命定之诗与黄昏之歌v4.3 (7).json'), L('命定之诗与黄昏之歌v4.3 (6).json') + ' vs ' + L('命定之诗与黄昏之歌v4.3 (7).json'));
ok('去了扩展名', L('abc.json') === 'abc');
ok('不同书不相等', L('命定之诗v4.3.json') !== L('网游核心v4.3.json'));
ok('酒馆激活不是文件名', L('酒馆激活') !== L('命定之诗与黄昏之歌v4.3 (6).json'));

// ---- 2. 同文件重复导入 ----
section('2. 同一文件导入两次');
ctx.clearWorldbook();
let r1 = ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
let n1 = ctx.ST.wb.entries.length;
let r2 = ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
ok('第一次 5 条', n1 === 5, String(n1));
ok('第二次条数不变', ctx.ST.wb.entries.length === 5, String(ctx.ST.wb.entries.length));
ok('书仍只 1 本', ctx.ST.wb.books.length === 1, JSON.stringify(ctx.ST.wb.books));
ok('第二次是整本替换', r2.replaced === 0 && r2.added === 5, JSON.stringify(r2));

// ---- 3. 换文件名重导（同内容） ----
section('3. 换文件名重导同一本（v4.3 (6) → (7)）');
ctx.clearWorldbook();
ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
const r3 = ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (7).json');
ok('条数不翻倍', ctx.ST.wb.entries.length === 5, String(ctx.ST.wb.entries.length));
ok('书仍是 1 本', ctx.ST.wb.books.length === 1, JSON.stringify(ctx.ST.wb.books));
ok('发生了整本替换', r3.replaced === 1, JSON.stringify(r3));
ok('书名换成新导入的那本', ctx.ST.wb.books[0] === '命定之诗与黄昏之歌v4.3 (7)', ctx.ST.wb.books[0]);

// ---- 4. 酒馆激活 + 手动导入同一本 ----
section('4. 文件导入后再从酒馆读同一本');
ctx.clearWorldbook();
ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
const r4 = ctx.importWorldEntries(BOOK, 'st', null);
ok('条数不翻倍', ctx.ST.wb.entries.length === 5, String(ctx.ST.wb.entries.length));
ok('全部判为重复被跳过', r4.added === 0 && r4.skipped === 5, JSON.stringify(r4));
ok('没多出第二本书', ctx.ST.wb.books.length === 1, JSON.stringify(ctx.ST.wb.books));
// 回归：以前每次生成都会自动读一次酒馆世界书，srcKey 少个冒号就对不上 → 每轮翻倍
ctx.importWorldEntries(BOOK, 'st', null);
ctx.importWorldEntries(BOOK, 'st', null);
ctx.importWorldEntries(BOOK, 'st', null);
ok('连读 3 次酒馆世界书也不翻倍', ctx.ST.wb.entries.length === 5, String(ctx.ST.wb.entries.length));
ok('条目的 srcKey 与书单键一致（书签能对上）', ctx.ST.wb.entries.every(e => Object.prototype.hasOwnProperty.call(ctx.ST.wb.bookOf, e.srcKey)), JSON.stringify(Object.keys(ctx.ST.wb.bookOf)));

// ---- 5. 不同世界书并存 ----
section('5. 两本不同的世界书');
ctx.clearWorldbook();
ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
ctx.importWorldEntries(raw(3, '网游核心'), 'file', '网游核心v1.2.json');
ok('两本共存', ctx.ST.wb.books.length === 2, JSON.stringify(ctx.ST.wb.books));
ok('条目是 5+3', ctx.ST.wb.entries.length === 8, String(ctx.ST.wb.entries.length));
const r5 = ctx.importWorldEntries(raw(3, '网游核心'), 'file', '网游核心v1.2.json');
ok('再导其中一本只刷新那一本', ctx.ST.wb.entries.length === 8, String(ctx.ST.wb.entries.length));

// ---- 6. 勾选跨重导保留 ----
section('6. 重导时保留勾选');
ctx.clearWorldbook();
ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (6).json');
ctx.ST.wb.entries[2].sel = true;                       // 手动勾一条
const keepComment = ctx.ST.wb.entries[2].comment;
ctx.importWorldEntries(BOOK, 'file', '命定之诗与黄昏之歌v4.3 (7).json');
const after = ctx.ST.wb.entries.find(e => e.comment === keepComment);
ok('换名重导后勾选还在', !!after && after.sel === true, JSON.stringify(after && after.sel));

// ---- 7. 去重优先保留勾选那条 ----
section('7. wpkDedupeEntries 细节');
ctx.ST.wb = {
  entries: [
    { id: 'a:1', srcKey: 'a', comment: '同名', content: '同正文', sel: false, cat: '其他' },
    { id: 'b:1', srcKey: 'b', comment: '同名', content: '同正文', sel: true, cat: '其他' },
  ],
  books: ['甲', '乙'], bookOf: { a: '甲', b: '乙' }, loaded: {},
};
const removed = ctx.wpkDedupeEntries();
ok('去重删掉 1 条', removed === 1, String(removed));
ok('留下的是勾选那条', ctx.ST.wb.entries.length === 1 && ctx.ST.wb.entries[0].sel === true);
ok('清空的那本书从书单里移除', ctx.ST.wb.books.length === 1, JSON.stringify(ctx.ST.wb.books));

// ---- 8. ② 页入口 ----
section('8. 世界书页的导入 / 清空按钮');
ok('② 页有导入按钮 id', built.indexOf('opf-lside-import') >= 0);
ok('② 页有清空按钮 id', built.indexOf('opf-lside-clear') >= 0);
ok('导入按钮走同一个文件选择器', built.indexOf('bImport.addEventListener') >= 0 && built.indexOf('ST.fileInput.click()') >= 0);
ok('清空按钮调 clearWorldbook', built.indexOf('bClear') >= 0 && /clearWorldbook\(\)/.test(built));
ok('工具行顺序：导入 → 清空 → 全选…', /tools\.appendChild\(bImport\); tools\.appendChild\(bClear\); tools\.appendChild\(bAll\)/.test(built));
ok('缓存恢复后会去重', /typeof wpkDedupeEntries === "function"/.test(built));

// ---- 9. 构建同步 ----
section('9. 构建同步');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
ok('index.js 与 src/ 同步', stripStyles(built) === concat);
// 分发副本只在工作区布局存在；仓库布局下跳过
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}

// ---- 10. 世界书超限：按优先级整条剔除 ----
section('10. 世界书超限按优先级整条剔除');
const body = (ch) => ch.repeat(100);
const mkE = (id, ch, constant, order, sel) => ({ id: id, srcKey: 'pr', comment: '条' + ch, key: 'k' + ch, content: body(ch), constant: constant, order: order, sel: sel, cat: '其他' });
const s10 = ctx.getSettings();
const oldCap = s10.capChars, oldInc = s10.includeWorld, oldConstOnly = s10.worldConstantOnly;
s10.includeWorld = true; s10.worldConstantOnly = false; s10.capChars = 250;
ctx.ST.wb = {
  entries: [
    mkE('pr:u1', 'A', true, 100, true),    // 常驻，优先级最高
    mkE('pr:u2', 'B', false, 900, true),   // 关键词里 order 最大
    mkE('pr:u3', 'C', false, 10, true),    // 关键词里 order 最小 → 该被整条剔除
    mkE('pr:u4', 'D', false, 500, false),  // 没勾选，不该进候选
  ],
  books: ['测'], bookOf: { pr: '测' }, loaded: {},
};
ctx.updateSendText();
const wi = ctx.ST.worldInfo;
ok('常驻条目留下', wi.indexOf('AAAA') >= 0);
ok('高 order 关键词条目留下', wi.indexOf('BBBB') >= 0);
ok('低 order 条目被整条剔除', wi.indexOf('CCCC') < 0);
ok('未勾选条目本来就不发', wi.indexOf('DDDD') < 0);
ok('剔除计数是 1（不算未勾选的）', ctx.ST.worldDropped === 1, String(ctx.ST.worldDropped));
ok('ST.worldTrunc 置真', ctx.ST.worldTrunc === true);
ok('被剔条目记进 worldDropIds', ctx.ST.worldDropIds['pr:u3'] === 1 && !ctx.ST.worldDropIds['pr:u1'], JSON.stringify(Object.keys(ctx.ST.worldDropIds)));
ok('尾部提示写明省去条数', wi.indexOf('整条省去 1 条') >= 0, wi.slice(-40));
ok('输出保持书的原顺序（A 在 B 前）', wi.indexOf('AAAA') < wi.indexOf('BBBB'));

// 放得下时不该有提示、不该有剔除
s10.capChars = 1000;
ctx.updateSendText();
ok('够放时零剔除', ctx.ST.worldDropped === 0 && ctx.ST.worldTrunc === false);
ok('够放时没有截断提示', ctx.ST.worldInfo.indexOf('注入上限') < 0);
ok('够放时三条都发', ctx.ST.worldInfo.indexOf('AAAA') >= 0 && ctx.ST.worldInfo.indexOf('BBBB') >= 0 && ctx.ST.worldInfo.indexOf('CCCC') >= 0);

// 导入时 order 要留下来（超限剔除靠它排序）
const normed = ctx.wpkNorm([{ uid: 1, comment: '有次序', key: ['k'], content: '正文一则', order: 777, constant: false }], 'bk:', 'bk');
ok('导入保留 order', normed.length === 1 && normed[0].order === 777, JSON.stringify(normed[0] && normed[0].order));
const normed2 = ctx.wpkNorm([{ uid: 2, comment: '没次序', key: ['k'], content: '正文二则', constant: false }], 'bk2:', 'bk2');
ok('缺 order 时默认 100', normed2[0].order === 100, String(normed2[0].order));
ok('缺 order 时默认 100（数组形式也行）', normed2.length === 1);
s10.capChars = oldCap; s10.includeWorld = oldInc; s10.worldConstantOnly = oldConstOnly;
ctx.clearWorldbook();

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);