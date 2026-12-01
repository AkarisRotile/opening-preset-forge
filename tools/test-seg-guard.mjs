// ③④ 分段「AI 回复落地」守门回归（v1.18.3）
// 起因（用户反馈的现网故障）：③ 页点「⚔ 交火梳理」后，模型回了一句
//   「按照你的规则，对于这一段，我的回答是：无改动」
// 而落地判断是 /^无改动[。．.]*$/（要求整条回复只有这三个字）：多一个字就不匹配，
// 于是这句客套话被当成「修订后的整段正文」写回分段，原文被覆盖；六段同一条判断，
// 模型只要一直这么答，六段会一起被清空（草稿是单份快照＋自动存档，找不回来）。
//
// 本用例要钉死四件事：
//   1. 判定：那句话与各种变体（列表符号/加粗/后缀/前缀）都算「本段无需改动」→ 保留原文；
//      真正文（含 名称：/品质：/叙述： 或多行）绝不能被误判成空转。
//   2. 闸门：疑似只回了一句空转/说明（偏短、丢结构）时**不静默落地**，默认保留原文，
//      用户点「确定」才替换（与 ⑤ 正则工坊既有的"偏短裁决"同一惯例）。
//   3. 端到端：用真实的 runCharLinkage / runDestLinkage 跑一遍——模型每段都回那句话，
//      六段/七段原文必须一字不动。
//   4. 撤销：梳理前存快照，出事了能一键退回。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = '开局预设生成器';
const files = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
const src = files.map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
const tmp = path.join(os.tmpdir(), 'opf-seg-guard-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\n'
  + 'export { ST, CHAR_SEGS, DEST_SEGS, destSegs, runCharLinkage, runDestLinkage, undoCharChange, undoDestChange,'
  + ' opfIsNoChangeReply, opfSegJudge, opfSegApplyGuard, opfSegStripReplyPreamble, opfSegRenderReview, segUndoPush, segUndoPop, SEG_UNDO_MAX };\n', 'utf8');

// ---- 宿主桩（沿用 tools/test-atelier.mjs 的极简 DOM：所有 id 自动生成节点，null 安全的代码都能跑） ----
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };

function fakeNode(tag) {
  const e = {
    tagName: String(tag || 'div').toUpperCase(), id: '', className: '', type: '', value: '', title: '', placeholder: '',
    checked: false, disabled: false, open: false, files: null,
    style: {}, dataset: {}, children: [], _h: {}, _a: {}, _text: '',
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); return c; },
    addEventListener(t, fn) { (this._h[t] = this._h[t] || []).push(fn); },
    fire(t, ev) { (this._h[t] || []).forEach(fn => fn.call(this, ev || { preventDefault() {}, stopPropagation() {} })); },
    setAttribute(k, v) { this._a[k] = v; }, getAttribute(k) { return this._a[k] === undefined ? null : this._a[k]; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    click() {}, focus() {}, select() {}, remove() {}, blur() {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }
  };
  Object.defineProperty(e, 'textContent', { get() { return this._text; }, set(v) { this._text = String(v == null ? '' : v); } });
  return e;
}
const byId = {};
globalThis.document = {
  readyState: 'loading', addEventListener() {},
  createElement: t => fakeNode(t), createTextNode: t => fakeNode('text'),
  getElementById(id) { if (!byId[id]) { byId[id] = fakeNode('div'); byId[id].id = id; } return byId[id]; },
  head: fakeNode('head'), body: fakeNode('body'), execCommand: () => true, querySelector: () => null, querySelectorAll: () => []
};
const toasts = [];
globalThis.toastr = { success: t => toasts.push(['success', t]), warning: t => toasts.push(['warning', t]), error: t => toasts.push(['error', t]), info: t => toasts.push(['info', t]) };
// toast() 读的是 window.toastr（10-base.js），所以桩要挂在 window 上
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' }, toastr: globalThis.toastr, confirm: () => false };

let mode = 'nochange';
let rawCalls = 0;
const ctx = {
  extensionSettings: { openingPresetForge: { segAutoRetry: false, retryTimeoutSec: 180 } },
  saveSettingsDebounced() {},
  getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' }),
  generateRaw: async (opts) => {
    rawCalls++;
    if (mode === 'nochange') return '按照你的规则，对于这一段，我的回答是：无改动';
    if (mode === 'nochange2') return '- **无改动**（本段无需修改）';
    if (mode === 'junk') return '好的，我看看。';
    if (mode === 'revise') {
      const msgs = (opts && opts.prompt) || [];
      const lastUser = msgs.filter(x => x && x.role === 'user').pop();
      const c = String((lastUser && lastUser.content) || '');
      const i = c.indexOf('[本段现行内容]\n');
      if (i < 0) return '【测试报告】\n无';
      let body = c.slice(i + '[本段现行内容]\n'.length);
      const j = body.indexOf('\n\n[冻结区块');
      if (j >= 0) body = body.slice(0, j);
      return body.trim() + '\n（联动修订）';
    }
    return '（未定义的测试模式）';
  }
};
globalThis.SillyTavern = { getContext: () => ctx };

let m = null, importErr = null;
try { m = await import('file://' + tmp.replace(/\\/g, '/')); }
catch (e) { importErr = e; }

let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

if (importErr) {
  console.log('✗ 守门代码尚未接上（导出缺失）：' + importErr.message);
  console.log('\n✗ 失败 1 处（先写用例，后修代码：这一步本来就该是红的）');
  try { fs.unlinkSync(tmp); } catch (e) {}
  process.exit(1);
}
console.log('ES 模块语义校验：通过（' + files.length + ' 个源文件分块）');

// ---------------- 1. 空转判定 ----------------
console.log('\n===== 1. 「其实就是无改动」必须认出来（截图原话在内）=====');
const NOCHANGE_CASES = [
  ['截图里那句原话', '按照你的规则，对于这一段，我的回答是：无改动'],
  ['裸回复', '无改动'],
  ['带句号', '无改动。'],
  ['带前后空白', '  无改动\n'],
  ['列表符号', '- 无改动'],
  ['加粗', '**无改动**'],
  ['带括号后缀', '无改动（本段无需修改）'],
  ['带段名前缀', '【战斗配置】\n无改动'],
  ['同义说法', '本段无需改动，其余分段保持原样。'],
  ['寒暄+结论', '好的，我明白了。这一段不需要修改。'],
  ['空回复', ''],
  ['只有装饰符号', '——'],
];
NOCHANGE_CASES.forEach(([label, text]) => {
  const got = m.opfIsNoChangeReply(text);
  ok(got, label, JSON.stringify(String(text).slice(0, 40)));
});

const CONTENT_CASES = [
  ['真·战斗配置正文', '【战斗配置】\n名称：闪电链\n品质：稀有\n叙述：造成范围伤害，命中修正-2，持续2回合。'],
  ['真·多行正文', '【定位与基础】\n名称：灰风\n种族：人类/北境\n生命层级：第三层级(精英)'],
  ['含关键词的真正文', '技能：无改动冷却的瞬发；装备：学徒魔导书。'],
  ['长正文', '叙述：'.repeat(1) + '说明。'.repeat(120)],
];
CONTENT_CASES.forEach(([label, text]) => {
  const got = m.opfIsNoChangeReply(text);
  ok(!got, '不误判为无改动 → ' + label, got ? '被误判了！' : '');
});

console.log('\n===== 2. 写入闸门：默认保留原文，点「确定」才替换 =====');
const oldText = '【战斗配置】\n' + '名称：测试\n品质：优良\n叙述：' + '细节说明。'.repeat(60);
ok(oldText.length > 200, '测试用原文够长', oldText.length + ' 字符');

let g = m.opfSegApplyGuard(oldText, '按照你的规则，对于这一段，我的回答是：无改动', '战斗配置');
ok(g.action === 'keep' && g.reason === 'nochange', '空转回复 → 保留原文（连确认框都不弹）', g.action + '/' + g.reason);

let asked = [];
const denyAll = (msg) => { asked.push(msg); return false; };
g = m.opfSegApplyGuard(oldText, '好的，我看看。', '战斗配置', denyAll);
ok(g.action === 'keep' && g.reason === 'blocked', '疑似空转（偏短）→ 默认保留原文', g.action + '/' + g.reason);
ok(asked.length === 1 && /替换/.test(asked[0]), '确实弹了确认框问用户', asked.length + ' 次');
ok(/原 \d+ 字/.test(g.note || ''), '说明里带了字数对比（可核对）', String(g.note).slice(0, 60));

const allowAll = () => true;
g = m.opfSegApplyGuard(oldText, '好的，我看看。', '战斗配置', allowAll);
ok(g.action === 'write' && g.text === '好的，我看看。', '用户点「确定」→ 允许替换（不阻塞用户）', g.action);

const legit = '【战斗配置】\n' + '名称：测试\n品质：优良\n叙述：' + '细节说明。'.repeat(60) + '\n（联动修订）';
g = m.opfSegApplyGuard(oldText, legit, '战斗配置', denyAll);
ok(g.action === 'write' && g.text === legit, '正常长度的修订 → 直接写回（不打扰用户）', g.action);
ok(asked.length === 1, '正常修订不弹框', asked.length + ' 次');

console.log('\n===== 2b. opfSegJudge（交火三页用的纯判定，不自动拦）=====');
const j1 = m.opfSegJudge(oldText, '好的，我看看。');
ok(j1.action === 'review' && j1.text === '好的，我看看。', '字数可疑 → review（原文不改、回复全文保留给用户看）', j1.action);
ok(/原 \d+ 字/.test(j1.note || ''), 'review 带字数对比说明', String(j1.note).slice(0, 50));
const j2 = m.opfSegJudge(oldText, legit);
ok(j2.action === 'write', '正常修订 → write', j2.action);
const j3 = m.opfSegJudge(oldText, '无改动');
ok(j3.action === 'keep' && j3.reason === 'nochange', '无改动 → keep', j3.action + '/' + j3.reason);

console.log('\n===== 3. 前言剥离（"按照…我的回答是…"不该被写进正文）=====');
const stripped = m.opfSegStripReplyPreamble('按照你的规则，对于这一段，我的回答是：\n【战斗配置】\n名称：闪电链\n品质：稀有\n叙述：瞬发。');
ok(stripped.indexOf('按照') < 0 && stripped.indexOf('名称：闪电链') >= 0, '剥掉元说明行，留下真正文', JSON.stringify(stripped.slice(0, 30)));
const untouched = m.opfSegStripReplyPreamble('【战斗配置】\n名称：闪电链\n品质：稀有');
ok(untouched === '【战斗配置】\n名称：闪电链\n品质：稀有', '真正文原样不动（不多剥一个字）');

console.log('\n===== 4. 端到端：真实 runCharLinkage，模型每段都回那句原话 =====');
m.ST.char = { demand: '测试角色', ref: '', segs: {}, status: {}, report: '', out: '', outNote: [], name: '', _inited: true };
m.CHAR_SEGS.forEach((s, i) => { m.ST.char.segs[s.id] = '【' + s.title + '】\n名称：测试\n叙述：' + ('第' + i + '段内容。').repeat(40); });
const charBefore = JSON.stringify(m.ST.char.segs);
mode = 'nochange';
rawCalls = 0;
await m.runCharLinkage();
console.log('  （本次共 ' + rawCalls + ' 次模型调用：1 次报告 + ' + m.CHAR_SEGS.length + ' 次逐段应用）');
ok(JSON.stringify(m.ST.char.segs) === charBefore, '六段原文一字未动（这就是修复前被清空的那一步）');
ok(/无需改动 6 段/.test(byId['opf-char-report'].textContent), '报告里如实写了"无需改动 6 段"', String(byId['opf-char-report'].textContent).slice(-40));
ok(/改写 0 段/.test(byId['opf-char-report'].textContent), '报告里如实写了"改写 0 段"');

console.log('\n===== 5. 端到端：模型回一句空转说明（不自动拦，改由用户看全文决定）=====');
mode = 'junk';
asked = [];
globalThis.window.confirm = denyAll;
toasts.length = 0;
await m.runCharLinkage();
ok(JSON.stringify(m.ST.char.segs) === charBefore, '六段原文仍然一字未动（没有自动落地）');
const rep5 = byId['opf-char-report'].textContent;
ok(/待你确认/.test(rep5), '报告里写「N 段待你确认」（而不是「拦下」）', rep5.slice(-70));
ok(!/拦下/.test(rep5), '不再用「拦下」这个口径');
const rv = byId['opf-char-review'];
ok(rv && rv.children.length >= 8, '页面出现「待你决定」清单（说明 2 块 + 6 段各一块）', rv ? rv.children.length : -1);
const firstBox = rv && rv.children[2];
ok(firstBox && /好的，我看看/.test(String(firstBox.children[1].textContent)), '清单里给的是模型回复全文，不是 300 字预览');
ok(toasts.some(t => /待你决定|字数可疑/.test(t[1])), 'toast 提示去「待你决定」看全文');
// 点「采用这次改写」→ 该段真的写回；之后还原，继续后面的用例
const takeBtn = firstBox.children[2];
takeBtn.fire('click');
ok(/好的，我看看/.test(m.ST.char.segs[m.CHAR_SEGS[0].id] || ''), '点「采用这次改写」→ 这一段被替换');
// 点「保留原文」→ 什么都不写
const keepBox = rv.children[3];
keepBox.children[3].fire('click');
ok(JSON.stringify(m.ST.char.segs[m.CHAR_SEGS[1].id]) === JSON.stringify(JSON.parse(charBefore)[m.CHAR_SEGS[1].id]), '点「保留原文」→ 那一段保持原样');
m.ST.char.segs = JSON.parse(charBefore);   // 还原，供后面的撤销用例继续用

console.log('\n===== 6. 端到端：模型正常给全文 → 该改还是要改 =====');
mode = 'revise';
await m.runCharLinkage();
const afterRevise = JSON.stringify(m.ST.char.segs);
ok(afterRevise !== charBefore, '六段真的被改写了（守门不能把正常修订也挡了）');
ok(/改写 6 段/.test(byId['opf-char-report'].textContent), '报告里写了"改写 6 段"', String(byId['opf-char-report'].textContent).slice(-40));
ok(/联动修订/.test(m.ST.char.segs.base || ''), '改写内容确实落地');

console.log('\n===== 7. 撤销：一键退回改动之前 =====');
ok(byId['opf-char-undo'].disabled === false, '跑完一轮后「撤销」按钮自动变为可用（不用刷新页面）');
ok(/撤销/.test(byId['opf-char-undo'].textContent), '按钮上写着这次要退回到哪一步', byId['opf-char-undo'].textContent);
ok(m.undoCharChange() !== false, '撤销可用（有快照）');
ok(JSON.stringify(m.ST.char.segs) === charBefore, '六段回到「交火梳理」之前的样子');
m.ST.char._undo = [];                       // 清空后再验"没有快照时如实失败"
ok(m.undoCharChange() === false, '没有更多快照时如实返回失败（不会假装成功）');
m.segUndoPush(m.ST.char, 'A', { a: 1 }); m.segUndoPush(m.ST.char, 'B', { b: 2 }); m.segUndoPush(m.ST.char, 'C', { c: 3 }); m.segUndoPush(m.ST.char, 'D', { d: 4 });
ok((m.ST.char._undo || []).length === m.SEG_UNDO_MAX, '快照栈有上限（不会无限占内存）', '最多 ' + m.SEG_UNDO_MAX + ' 份');
ok(m.segUndoPop(m.ST.char).label === 'D', '撤销取的是最近一份');

console.log('\n===== 8. 端到端：真实 runDestLinkage（④ 命定系统，同一个 bug）=====');
m.ST.dest = { demand: '测试核心', ref: '', author: '', segs: {}, status: {}, report: '', out: '', body: '', meta: '', outNote: [], ejs: false, _inited: true };
m.destSegs().forEach((s, i) => { m.ST.dest.segs[s.id] = '【' + s.title + '】\n' + ('第' + i + '段内容。').repeat(60); });
const destBefore = JSON.stringify(m.ST.dest.segs);
mode = 'nochange';
await m.runDestLinkage();
ok(JSON.stringify(m.ST.dest.segs) === destBefore, '七段原文一字未动');
ok(/无需改动 7 段/.test(byId['opf-dest-report'].textContent), '④ 报告同样如实统计', String(byId['opf-dest-report'].textContent).slice(-40));
ok(m.undoDestChange() !== false && JSON.stringify(m.ST.dest.segs) === destBefore, '④ 也能撤销回改动之前');

console.log('\n===== 9. 接线：旧判断必须消失，新守门必须真的被调用 =====');
const charSrc = fs.readFileSync(path.join(ROOT, 'src/50-char.js'), 'utf8');
const destSrc = fs.readFileSync(path.join(ROOT, 'src/60-destiny.js'), 'utf8');
const guardSrc = fs.readFileSync(path.join(ROOT, 'src/20-seg-guard.js'), 'utf8');
const linkSrc = fs.readFileSync(path.join(ROOT, 'src/37-preset-linkage.js'), 'utf8');
const wires = [
  ['③ 交火梳理不再用 /^无改动[。．.]*$/ 硬碰', !/\^无改动\[。．\.\]\*\$/.test(charSrc)],
  ['④ 交火梳理不再用 /^无改动[。．.]*$/ 硬碰', !/\^无改动\[。．\.\]\*\$/.test(destSrc)],
  ['③ 交火梳理改走 opfSegJudge（不再自动拦）', /opfSegJudge\(/.test(charSrc)],
  ['④ 交火梳理改走 opfSegJudge（不再自动拦）', /opfSegJudge\(/.test(destSrc)],
  ['① 交火处理改走 opfSegJudge（不再自动拦）', /opfSegJudge\(/.test(linkSrc)],
  ['③ 交火把待决定清单铺到页面', /opfSegRenderReview\(/.test(charSrc) && /opf-char-review/.test(charSrc)],
  ['④ 交火把待决定清单铺到页面', /opfSegRenderReview\(/.test(destSrc) && /opf-dest-review/.test(destSrc)],
  ['① 交火把待决定清单铺到页面', /opfSegRenderReview\(/.test(linkSrc) && /opf-lk-review/.test(linkSrc)],
  ['③ 定点修改仍走确认式闸门', /opfSegApplyGuard\(/.test(charSrc)],
  ['④ 定点修改仍走确认式闸门', /opfSegApplyGuard\(/.test(destSrc)],
  ['交火审查稿不再截到 1800 字', !/slice\(0,\s*1800\)/.test(charSrc + destSrc)],
  ['交火冻结区块不再截到 1200 字', !/slice\(0,\s*1200\)/.test(charSrc + destSrc)],
  ['① 交火各栏不再 4000 截断', !/cap = cap \|\| 4000/.test(linkSrc)],
  ['① 修订报告不再 6000 截断', !/slice\(0,\s*6000\)/.test(linkSrc)],
  ['③ 有撤销按钮', /id=\\?"opf-char-undo\\?"/.test(charSrc)],
  ['④ 有撤销按钮', /id=\\?"opf-dest-undo\\?"/.test(destSrc)],
  ['③ 梳理前存快照', /segUndoPush\(ST\.char/.test(charSrc)],
  ['④ 梳理前存快照', /segUndoPush\(ST\.dest/.test(destSrc)],
  ['提示词加固：无改动 = 只准四个字', /只输出四个字|只回复“无改动”，不要写|不得写任何前言/.test(charSrc) && /只输出四个字|只回复“无改动”，不要写|不得写任何前言/.test(destSrc)],
  ['守门模块自述了起因（可追溯）', /按照你的规则/.test(guardSrc)],
];
wires.forEach(([label, pass]) => ok(pass, label));

console.log('');
console.log(bad === 0 ? '✓ 全部通过' : '✗ 失败 ' + bad + ' 处');
try { fs.unlinkSync(tmp); } catch (e) {}
process.exit(bad ? 1 : 0);
