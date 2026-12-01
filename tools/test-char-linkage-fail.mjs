// 二创角色「交火梳理」中途失败：报告不许丢、能断点续跑（v1.27.1）
//
// 起因（用户实报）：点「⚔ 交火梳理」等到最后报
//   「酒馆服务端转发失败 HTTP 404 {"error":{"code":404,"message":"[,[5,\"Ambiguous request for service ''
//    and method '/GenerativeService.StreamGenerateContentPerUserQuota'\"]]","status":"NOT_FOUND"}}」
// 而 runCharLinkage 的 catch 直接把整块报告框覆盖成「梳理失败：…」——看起来就像"AI 生成完了却没写进框"。
//
// 本用例钉死四件事：
//   1. 第二步某段失败时，第一步的报告必须保留（ST.char.report 与界面都不许被换成报错）；
//   2. 失败段落之前的改写保留，失败段落原文保留；
//   3. 记住「失败到第几段 + 当时的分段快照」，再点交火梳理可以沿用报告从那段续跑（不再整体审查）；
//   4. 分段被改过 → 续跑失效，不会拿旧报告套新内容。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = '开局预设生成器';
const files = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
const src = files.map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
const tmp = path.join(os.tmpdir(), 'opf-char-fail-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\n'
  + 'export { ST, CHAR_SEGS, runCharLinkage, runDestLinkage, destSegs, rxSseText, rxUpstreamError, rxGatewayRetryable, rxGatewayRetry };\n', 'utf8');

// ---- 宿主桩（与 tools/test-seg-guard.mjs 同一套极简 DOM） ----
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
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' }, toastr: globalThis.toastr, confirm: () => false };

let reportCalls = 0, segCalls = 0, failOnSegCall = 0;
const UPSTREAM_404 = '反代返回 HTTP 404：Ambiguous request for service \'\' and method '
  + '\'/GenerativeService.StreamGenerateContentPerUserQuota\' —— 这是中转/反代那侧的错误，不是模型拒绝内容';
const ctx = {
  extensionSettings: { openingPresetForge: { segAutoRetry: false, retryTimeoutSec: 180 } },
  saveSettingsDebounced() {},
  getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' }),
  generateRaw: async (opts) => {
    const msgs = (opts && opts.prompt) || [];
    const user = msgs.filter(x => x && x.role === 'user').pop();
    const c = String((user && user.content) || '');
    if (c.indexOf('第一步：整体审查') >= 0) {
      reportCalls++;
      return '【测试报告】\nL1 ✓一致\n改动清单：\n- 定位与基础：无\n- 战斗配置：装备品质越阶，需要压低';
    }
    segCalls++;
    if (failOnSegCall && segCalls === failOnSegCall) throw new Error(UPSTREAM_404);
    const i = c.indexOf('[本段现行内容]\n');
    if (i < 0) return '（测试桩没找到本段内容）';
    let body = c.slice(i + '[本段现行内容]\n'.length);
    const j = body.indexOf('\n\n[冻结区块');
    if (j >= 0) body = body.slice(0, j);
    return body.trim() + '\n（联动修订）';
  }
};
globalThis.SillyTavern = { getContext: () => ctx };

let m = null, importErr = null;
try { m = await import('file://' + tmp.replace(/\\/g, '/')); }
catch (e) { importErr = e; }
let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };
if (importErr) { console.log('✗ 装载失败：' + importErr.message); process.exit(1); }
console.log('ES 模块语义校验：通过（' + files.length + ' 个源文件分块）');

const SEG_TEXT = (title, i) => '【' + title + '】\n名称：测试\n叙述：' + ('第' + i + '段内容。').repeat(40);

function resetChar() {
  m.ST.char = { demand: '测试角色', ref: '', segs: {}, status: {}, report: '', out: '', outNote: [], name: '', _inited: true };
  m.CHAR_SEGS.forEach((s, i) => { m.ST.char.segs[s.id] = SEG_TEXT(s.title, i); });
  reportCalls = 0; segCalls = 0; failOnSegCall = 0;
  globalThis.document.getElementById('opf-char-report').textContent = '';
  toasts.length = 0;
  globalThis.window.confirm = () => false;
}

console.log('\n===== 1. 第二步第 3 段撞上反代 404：报告必须保住、前两段改写保留 =====');
resetChar();
const before = JSON.stringify(m.ST.char.segs);
failOnSegCall = 3;
await m.runCharLinkage();
const reportText = byId['opf-char-report'].textContent;
ok(reportCalls === 1, '整体审查只发了一次', 'reportCalls=' + reportCalls);
ok(m.ST.char.report.indexOf('【测试报告】') >= 0, '报告内容还在 ST.char.report 里（没被错误覆盖）');
ok(reportText.indexOf('【测试报告】') >= 0, '界面报告框保留了报告正文');
ok(reportText.indexOf('梳理失败') < 0, '界面不再整块替换成「梳理失败：…」');
ok(reportText.indexOf('已中止') >= 0 && reportText.indexOf('第 3 段') >= 0, '追加了「已中止：第 3 段…」说明');
ok(/反代|404/.test(reportText), '中止说明里带着原始错误（反代 404）');
const s0 = m.ST.char.segs[m.CHAR_SEGS[0].id], s2 = m.ST.char.segs[m.CHAR_SEGS[2].id];
ok(/联动修订/.test(s0), '第 1 段已经改写的部分保留了');
ok(JSON.stringify(s2) === JSON.stringify(SEG_TEXT(m.CHAR_SEGS[2].title, 2)), '失败的第 3 段原文一字未动');
ok(m.ST.char.resume && m.ST.char.resume.at === 2, '记住了续跑位置 = 第 3 段（0 基 2）');
ok(m.ST.char.resume.snap === JSON.stringify(m.ST.char.segs), '快照 = 失败当下的分段内容（用于判断之后有没有被改过）');

console.log('\n===== 2. 再点「交火梳理」→ 沿用报告，从第 3 段续跑（不重新整体审查）=====');
globalThis.window.confirm = () => true;
failOnSegCall = 0;
const reportCallsBefore = reportCalls;
const segCallsBefore = segCalls;
await m.runCharLinkage();
ok(reportCalls === reportCallsBefore, '没有重新发整体审查（沿用已有报告）', 'reportCalls=' + reportCalls);
ok(segCalls - segCallsBefore === 4, '只补跑剩下的 4 段（第 3~6 段），前两段没重跑', 'segCalls=' + (segCalls - segCallsBefore));
ok(/改写 4 段/.test(byId['opf-char-report'].textContent), '续跑把剩下的段落都应用完了', String(byId['opf-char-report'].textContent).slice(-50));
ok(m.ST.char.resume === null, '成功后清掉续跑标记');
ok(m.CHAR_SEGS.every((s, i) => /联动修订/.test(m.ST.char.segs[s.id])), '六段最终都带上了修订');

console.log('\n===== 3. 分段被手动改过 → 旧报告不能硬套（续跑失效，走完整审查）=====');
resetChar();
failOnSegCall = 3;
await m.runCharLinkage();
ok(m.ST.char.resume && m.ST.char.resume.at === 2, '先制造一次中途失败');
m.ST.char.segs[m.CHAR_SEGS[0].id] += '\n（用户自己补了一句）';
globalThis.window.confirm = () => true;
const reportCalls2 = reportCalls;
await m.runCharLinkage();
ok(reportCalls === reportCalls2 + 1, '分段变了 → 不续跑，重新整体审查一次', 'reportCalls=' + reportCalls);

console.log('\n===== 3.5 ④ 命定系统：同样的失败也必须保住报告（v1.27.1 一并修）=====');
reportCalls = 0; segCalls = 0; failOnSegCall = 4;
m.ST.dest = { demand: '测试核心', ref: '', author: '', segs: {}, status: {}, report: '', out: '', body: '', meta: '', outNote: [], ejs: false, _inited: true };
m.destSegs().forEach((s, i) => { m.ST.dest.segs[s.id] = '【' + s.title + '】\n' + ('第' + i + '段内容。').repeat(40); });
await m.runDestLinkage();
const destReport = globalThis.document.getElementById('opf-dest-report').textContent;
ok(reportCalls === 1 && segCalls === 4, '④ 走完整体审查、在第 4 段失败', 'report=' + reportCalls + ' seg=' + segCalls);
ok(m.ST.dest.report.indexOf('【测试报告】') >= 0, '④ 报告还在 ST.dest.report 里');
ok(destReport.indexOf('【测试报告】') >= 0 && destReport.indexOf('梳理失败') < 0, '④ 界面报告框保留报告、没被换成「梳理失败」');
ok(destReport.indexOf('第 4 段') >= 0, '④ 中止说明写清了失败段'); 

console.log('\n===== 4. 传输层：反代错误整理与重试判定 =====');
const e404 = m.rxUpstreamError(404, JSON.stringify({ error: { code: 404, message: 'Ambiguous request for service', status: 'NOT_FOUND' } }));
ok(/HTTP 404/.test(e404.message) && /Ambiguous request for service/.test(e404.message), 'JSON 错误正文被展开成人话');
ok(/不是模型拒绝内容/.test(e404.message), '明确标出"不是模型拒绝内容"');
ok(e404.opfGateway === true && e404.opfStatus === 404, '带上了 opfGateway / opfStatus 标记');
ok(m.rxGatewayRetryable(e404) === true, '404 反代错误允许自动重试');
const e401 = m.rxUpstreamError(401, JSON.stringify({ error: { message: 'invalid api key' } }));
ok(m.rxGatewayRetryable(e401) === false, '401 密钥错误不重试（不白烧额度）');
const e400 = m.rxUpstreamError(400, JSON.stringify({ error: { message: 'bad request' } }));
ok(m.rxGatewayRetryable(e400) === false, '400 参数错误不重试');
const e429 = m.rxUpstreamError(429, JSON.stringify({ error: { message: 'quota exceeded' } }));
ok(m.rxGatewayRetryable(e429) === true, '429 配额/限流允许重试');
const eHtml = m.rxUpstreamError(524, '<!DOCTYPE html><html>timeout</html>');
ok(/HTTP 524/.test(eHtml.message) && /text\/html|<!DOCTYPE|timeout/i.test(eHtml.message), 'HTML 错误页也能变成可读消息');

let calls = 0;
const flaky = await m.rxGatewayRetry(async () => { calls++; if (calls < 3) throw m.rxUpstreamError(404, '{"error":{"message":"Ambiguous request"}}'); return 'ok'; }, null, { tries: 3, delayMs: 1 });
ok(flaky === 'ok' && calls === 3, '第 1、2 次 404、第 3 次成功 → 自动重试成功', 'calls=' + calls);
let calls2 = 0;
let threw = null;
try { await m.rxGatewayRetry(async () => { calls2++; throw m.rxUpstreamError(404, '{"error":{"message":"Ambiguous request"}}'); }, null, { tries: 3, delayMs: 1 }); }
catch (e) { threw = e; }
ok(threw && calls2 === 3, '连续 404 到底仍失败 → 如实抛出（重试次数有上限）', 'calls=' + calls2);

console.log('\n===== 5. 流式解析：thought 思维链不混进正文 =====');
const t = m.rxSseText({ candidates: [{ content: { parts: [{ text: '🔒思考过程', thought: true }, { text: '正文A' }, { text: '正文B' }] } }] });
ok(t === '正文A正文B', 'thought:true 的 part 被跳过', JSON.stringify(t));
const t2 = m.rxSseText({ candidates: [{ content: { parts: [{ text: 'A' }, { text: 'B' }] } }] });
ok(t2 === 'AB', '普通多 parts 行为不变', JSON.stringify(t2));

console.log('');
console.log(bad === 0 ? '✓ 全部通过' : '✗ 失败 ' + bad + ' 处');
try { fs.unlinkSync(tmp); } catch (e) {}
process.exit(bad ? 1 : 0);
