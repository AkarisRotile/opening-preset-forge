// 手动停止生成：验证「点一下真能停」
// 重点不是"设了个标志位"，而是：
//   · 在途请求被真正掐断（流式 abort reader / 非流式走 /abort）；
//   · 停止**不会**触发自动重roll（否则越点越跑）；
//   · 流式收到的半截内容**不会被当成成功**写进结果。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-stop-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { callModelSeg, stopGeneration, genCfg, ST, isSegRetryable };\n', 'utf8');

const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
const domNodes = {};
globalThis.document = { readyState: 'loading', addEventListener() {}, getElementById: id => domNodes[id] || null };
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' } };

let rawCalls = 0, pendingReject = null;
const ctx = {
  extensionSettings: { openingPresetForge: { segAutoRetry: true, retryTimeoutSec: 180 } },
  saveSettingsDebounced() {},
  generateRaw: () => { rawCalls++; return new Promise((_, rej) => { pendingReject = rej; }); },  // 挂住不返回
  getRequestHeaders: () => ({})
};
globalThis.SillyTavern = { getContext: () => ctx };
// 模拟 STscript 的 /abort：真正把挂住的 generateRaw 打断
globalThis.TavernHelper = { triggerSlash: async (cmd) => { if (cmd === '/abort' && pendingReject) { const r = pendingReject; pendingReject = null; r(new Error('aborted by user')); } return ''; } };

const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');
// 硬超时保护：真 hang 了就 30 秒内 fail 退出，绝不无限挂起
setTimeout(function () { console.log('✗ 测试超时（30 秒未完成，说明仍有 hang）'); process.exit(1); }, 30000);
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const enc = new TextEncoder();
const OPENAI = t => ({ choices: [{ delta: { content: t } }] });

console.log('\n===== 1. 没在跑的时候点停止：如实说没在跑，不假装成功 =====');
m.ST.running = false; m.ST.stopReq = false;
console.log('  返回 = ' + m.stopGeneration() + '（应为 false）');

console.log('\n===== 2. 非流式档：/abort 真把在途请求掐断，且不重roll =====');
const cfg = m.genCfg();
cfg.transport = 'st';
m.ST.running = true; m.ST.stopReq = false;
rawCalls = 0;
const p1 = m.callModelSeg([{ role: 'user', content: '写技能' }], '创作技能');
await tick(40);
console.log('  发起后 generateRaw 调用次数 = ' + rawCalls + '（应为 1，说明确实在途）');
m.stopGeneration();
let e1 = null; try { await p1; } catch (e) { e1 = e; }
console.log('  调用结束于：' + (e1 ? e1.message : '（成功返回——✗ 不该）'));
console.log('  generateRaw 总调用次数 = ' + rawCalls + '（仍应为 1：停止不触发重roll）');
console.log('  stopReq 已置位：' + m.ST.stopReq);

console.log('\n===== 2b. 非流式档：即便 /abort 无效，手动停止也立即结束（用户实测的"卡到自动停止时间"）=====');
cfg.transport = 'st';
ctx.extensionSettings.openingPresetForge.segAutoRetry = true;
ctx.extensionSettings.openingPresetForge.retryTimeoutSec = 180;   // 墙钟 180s；若等它，这里早就超时了
const realTrigger = globalThis.TavernHelper.triggerSlash;
globalThis.TavernHelper.triggerSlash = async () => '';            // 模拟 /abort 没真打断 generateRaw
m.ST.running = true; m.ST.stopReq = false;
const t0 = Date.now();
const p2b = m.callModelSeg([{ role: 'user', content: '写装备' }], '创作装备');
await tick(40);
m.stopGeneration();
let e2b = null; try { await p2b; } catch (e) { e2b = e; }
const ms2b = Date.now() - t0;
console.log('  结束于：' + (e2b ? e2b.message : '（成功返回——✗ 不该）'));
console.log('  从发起到结束用了 ' + ms2b + 'ms（应远小于 180s）');
console.log('  ' + ((ms2b < 2000 && e2b && e2b.message === '已停止') ? '✓ 立即结束' : '✗ 没立即结束'));
globalThis.TavernHelper.triggerSlash = realTrigger;

console.log('\n===== 3. 真流式档：abort 掐断 reader；半截内容不许当成功 =====');
cfg.transport = 'server'; cfg.reverseProxy = 'https://gcli.ggchan.dev'; cfg.model = 'gemini-2.5-pro'; cfg.proxyPassword = 'k';
ctx.extensionSettings.openingPresetForge.segAutoRetry = false;   // 单次，排除"靠重roll收尾"的可能
let fetchCalls = 0;
globalThis.fetch = async () => {
  fetchCalls++;
  return {
    ok: true, status: 200,
    body: new ReadableStream({ start(c) { c.enqueue(enc.encode('data: ' + JSON.stringify(OPENAI('这是半截，不该被保存')) + '\n\n')); /* 故意不 close：模拟模型还在慢慢吐 */ } })
  };
};
m.ST.running = true; m.ST.stopReq = false;
const p2 = m.callModelSeg([{ role: 'user', content: '写背景' }], '开局背景', () => {});
await tick(60);
console.log('  已开始收流（fetch 调用 ' + fetchCalls + ' 次）');
const ok2 = m.stopGeneration();
console.log('  stopGeneration 返回 = ' + ok2 + '（应为 true）');
let e2 = null; try { await p2; } catch (e) { e2 = e; }
console.log('  调用结束于：' + (e2 ? e2.message : '（成功返回——✗ 半截被当成功保存了）'));
console.log('  fetch 总调用次数 = ' + fetchCalls + '（应为 1：停止后不重试）');

console.log('\n===== 4. 停止不被当成「可重试失败」 =====');
console.log('  “已停止”可重试？' + m.isSegRetryable(new Error('已停止')) + '（必须 false）');
console.log('  AbortError 可重试？' + m.isSegRetryable(Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' })) + '（必须 false）');
console.log('  （对照组）524 可重试？' + m.isSegRetryable(new Error('HTTP 524')) + '（应为 true）');

console.log('\n===== 5. 界面接线：运行时按钮变成「停止生成」而不是被禁用 =====');
const checks = [
  ['① 生成按钮变停止', /run\.textContent = ST\.running \? \(ST\.stopReq \? "■ 停止中…" : "■ 停止生成"\)/],
  ['③ 分段按钮变停止', /cRun\.textContent = ST\.running \? \(ST\.stopReq \? "■ 停止中…" : "■ 停止生成"\)/],
  ['④ 分段按钮变停止', /r\.textContent = ST\.running \? \(ST\.stopReq \? '■ 停止中…' : '■ 停止生成'\)/],
  ['⑤ 生成按钮变停止', /g\.textContent = ST\.running \? \(ST\.stopReq \? '■ 停止中…' : '■ 停止生成'\)/],
  ['⑥ 发送按钮变停止', /sb\.textContent = ST\.running \? \(ST\.stopReq \? '■ 停止中…' : '■ 停止生成'\)/],
  ['⑧ 生成按钮变停止', /g\.textContent = on \? \(ST\.stopReq \? '■ 停止中…' : '■ 停止生成'\)/],
  ['① 点按走 stopGeneration', /function runFlow\(quick\)\{\s*\n\s*if \(ST\.running\) \{ stopGeneration\(\); return; \}/],
  ['③ 点按走 stopGeneration', /run\.addEventListener\("click", function\(\)\{ if \(ST\.running\) \{ stopGeneration\(\); return; \} runCharDraft\(\); \}\)/],
  ['④ 点按走 stopGeneration', /run\.addEventListener\('click', function\(\)\{ if \(ST\.running\) \{ stopGeneration\(\); return; \} runDestDraft\(\); \}\)/],
  ['⑤ 点按走 stopGeneration', /getEl\('opf-rx-gen'\)\.addEventListener\('click', function\(\)\{ if \(ST\.running\) \{ stopGeneration\(\); return; \} rxGenerate\(\); \}\)/],
  ['⑧ 点按走 stopGeneration', /on\('opf-atl-gen', function \(\) \{ if \(ST\.running\) \{ stopGeneration\(\); return; \} atlDoGenerate\(\); \}\)/],
  ['旧死代码已清除（ST.stopReq = true; toast("正在停止…")）', null],
  ['流式 fetch 带 signal', /body: JSON\.stringify\(body\), signal: o\.signal \}\)/],
  ['SSE 读取监听 abort', /sig\.addEventListener\('abort', onAbort\)/],
];
checks.forEach(([label, re]) => {
  if (re === null) {
    const dead = /ST\.stopReq = true; toast\(["']正在停止/.test(src);
    console.log('  ' + (dead ? '✗' : '✓') + ' ' + label + (dead ? '（仍有残留）' : ''));
    return;
  }
  console.log('  ' + (re.test(src) ? '✓' : '✗') + ' ' + label);
});

console.log('\n===== 6. 每个任务开始都走 TaskContext（P1-③）=====');
// 只设 ST.running = true 而不清 stopReq 的任务，会在用户点过一次停止后永久"中毒"；
// 用全局锁又会让旧 finally 误清新锁。现在统一走 opfNewTask / opfFinishTask。
const runStarts = [...src.matchAll(/var task = opfNewTask\(/g)];
const finishes = [...src.matchAll(/opfFinishTask\(task\)/g)];
const legacyStarts = [...src.matchAll(/ST\.running = true; ST\.stopReq = false;/g)];
console.log('  var task = opfNewTask( 共 ' + runStarts.length + ' 处 ｜ opfFinishTask(task) 共 ' + finishes.length + ' 处');
console.log('  仍直接写 ST.running = true; ST.stopReq = false; 的：' + legacyStarts.length + ' 处（必须为 0）');
console.log('  ' + (legacyStarts.length === 0 ? '✓ 生成/分段流程全部走 TaskContext，开始即复位 stopReq' : '✗ 有流程没走 TaskContext'));
const important = [
  ['定点修改（refineCharSeg）', /async function refineCharSeg[\s\S]{0,900}?var task = opfNewTask\('refineCharSeg'\)/],
  ['该段建议（suggestCharDir）', /async function suggestCharDir[\s\S]{0,900}?var task = opfNewTask\('suggestCharDir'\)/],
  ['④ 定点修改（refineDestSeg）', /async function refineDestSeg[\s\S]{0,900}?var task = opfNewTask\('refineDestSeg'\)/],
];
important.forEach(([label, re]) => console.log('  ' + (re.test(src) ? '✓' : '✗') + ' ' + label));

fs.unlinkSync(tmp);
process.exit(0);
