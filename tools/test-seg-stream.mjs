// 分段写「真流式 + 自动重roll」回归：
//   · 默认（transport=st）必须与从前完全等价：只走 generateRaw，不碰 fetch；
//   · 配了真流式后走 SSE（绕开 Cloudflare 100 秒墙），增量能实时报到界面；
//   · 524 是「返回了一个错误」而不是「没响应」——必须被判为可重试并自动重roll；
//   · 鉴权类真错误不得被重试（免得白烧钱）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-seg-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { callModel, callModelSeg, genStreamReady, genCfg, genTransportLabel, isSegRetryable, segRetryReason, SEG_RETRY_MAX, rxTransportUsable };\n', 'utf8');

// ---- 宿主桩 ----
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
const domNodes = {};
// readyState='loading' + addEventListener 空实现：让 99-boot 的 tryBoot 永不被触发，
// 这样测试不需要造一整套 DOM，也不会在启动阶段刷一屏无意义的 boot error。
globalThis.document = { readyState: 'loading', addEventListener() {}, getElementById: id => domNodes[id] || null };
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' } };
globalThis.setTimeout = globalThis.setTimeout;

let rawCalls = 0, rawText = '【来自主 API 的非流式结果】';
const ctx = {
  extensionSettings: { openingPresetForge: { segAutoRetry: false, retryTimeoutSec: 180 } },
  saveSettingsDebounced() {},
  generateRaw: async () => { rawCalls++; return rawText; },
  getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' })
};
globalThis.SillyTavern = { getContext: () => ctx };

const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');

const enc = new TextEncoder();
function sseResponse(chunks) {
  return {
    ok: true, status: 200,
    body: new ReadableStream({
      start(c) { chunks.forEach(t => c.enqueue(enc.encode(t))); c.close(); }
    })
  };
}
function sseFrames(list) {
  return list.map(o => 'data: ' + JSON.stringify(o) + '\n\n');
}
const OPENAI = t => ({ choices: [{ delta: { content: t } }] });
const GOOGLE = t => ({ candidates: [{ content: { parts: [{ text: t }] } }] });

console.log('\n===== 1. 可重试判定：524 必须算「可重试」（这是用户踩的那个坑）=====');
const cases = [
  ['524 Cloudflare HTML', 'Google AI Studio API returned error: 524 <none> <!DOCTYPE html>'],
  ['502', '酒馆服务端转发失败 HTTP 502 Bad Gateway'],
  ['空返回', '模型返回空（可能被中转截断或安全策略拦下），可重试。'],
  ['内部超时标记', 'OPF_SEG_TIMEOUT:180000'],
  ['鉴权错误（不该重试）', 'HTTP 401 Unauthorized: invalid api key'],
  ['参数错误（不该重试）', 'HTTP 400 Bad Request: model not found'],
];
cases.forEach(([label, msg]) => {
  const ok = m.isSegRetryable(new Error(msg));
  console.log('  ' + label.padEnd(24) + ' → ' + (ok ? '可重试 ✓' : '不重试') + '   | 说明：' + m.segRetryReason(new Error(msg), 180000));
});

console.log('\n===== 2. 默认档（transport=st）：行为必须与从前一致，绝不碰 fetch =====');
let fetchCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async () => { fetchCalls++; throw new Error('不该走到 fetch'); };
const cfg = m.genCfg();
cfg.transport = 'st';
console.log('  genStreamReady = ' + m.genStreamReady() + '（应为 false）｜ 传输 = ' + m.genTransportLabel());
rawCalls = 0;
let out = await m.callModelSeg([{ role: 'user', content: '写技能' }], '创作技能');
console.log('  generateRaw 调用 ' + rawCalls + ' 次 ｜ fetch 调用 ' + fetchCalls + ' 次（应为 0）');
console.log('  返回：' + out);
console.log('  开关关闭时无超时重roll：' + (rawCalls === 1 ? '✓' : '✗'));

console.log('\n===== 3. 真流式档（transport=server）：走 SSE，增量与最终全文都要对 =====');
cfg.transport = 'server'; cfg.source = 'makersuite'; cfg.reverseProxy = 'https://gcli.ggchan.dev';
cfg.proxyPassword = 'sk-test'; cfg.model = 'gemini-2.5-pro';
console.log('  genStreamReady = ' + m.genStreamReady() + '（应为 true）｜ 传输 = ' + m.genTransportLabel());
let sentBody = null, notes = [];
globalThis.fetch = async (url, opt) => {
  fetchCalls++;
  sentBody = JSON.parse(opt.body);
  return sseResponse(sseFrames([OPENAI('闪电'), GOOGLE('链'), OPENAI('成形。')]));
};
out = await m.callModelSeg([{ role: 'system', content: '你是始弦' }, { role: 'user', content: '写技能' }], '创作技能', n => notes.push(n));
console.log('  请求体 stream = ' + sentBody.stream + '（必须 true，这才是绕开 100 秒墙的关键）');
console.log('  请求体 messages = ' + sentBody.messages.length + ' 条 ｜ model = ' + sentBody.model);
console.log('  请求体 max_tokens = ' + sentBody.max_tokens + '（应为 60000）');
console.log('  OpenAI/Google 两种分片混合拼接结果：' + out);
console.log('  进度回调触发 ' + notes.length + ' 次，末次：' + (notes[notes.length - 1] || '(无)'));

console.log('\n===== 4. 524 后自动重roll（用户的原始故障场景）=====');
ctx.extensionSettings.openingPresetForge.segAutoRetry = true;
ctx.extensionSettings.openingPresetForge.retryTimeoutSec = 180;
let attempt = 0;
globalThis.fetch = async () => {
  attempt++;
  if (attempt === 1) {
    return { ok: false, status: 524, text: async () => '<!DOCTYPE html><html>524: A timeout occurred (gcli.ggchan.dev)</html>' };
  }
  return sseResponse(sseFrames([OPENAI('重roll之后'), OPENAI('成功了。')]));
};
out = await m.callModelSeg([{ role: 'user', content: '写背景' }], '开局背景', () => {});
console.log('  共发起 ' + attempt + ' 次请求（应为 2：第一次 524 → 自动重roll）');
console.log('  最终返回：' + out);

console.log('\n===== 5. 重roll 上限：连续 524 只能试 ' + m.SEG_RETRY_MAX + ' 次就停 =====');
attempt = 0;
globalThis.fetch = async () => { attempt++; return { ok: false, status: 524, text: async () => 'timeout' }; };
let failed = null;
try { await m.callModelSeg([{ role: 'user', content: 'x' }], '创作装备', () => {}); }
catch (e) { failed = e; }
console.log('  发起次数 = ' + attempt + '（应等于 ' + m.SEG_RETRY_MAX + '）');
console.log('  抛出：' + (failed ? failed.message : '(没抛，✗)'));
console.log('  保留原始原因：' + (failed && failed.cause ? String(failed.cause.message).slice(0, 40) : '(无)'));
console.log('  被标记为分段超时：' + !!(failed && failed.isSegTimeout));

console.log('\n===== 6. 开关关闭时不得重roll（即便配了真流式）=====');
ctx.extensionSettings.openingPresetForge.segAutoRetry = false;
attempt = 0;
globalThis.fetch = async () => { attempt++; return { ok: false, status: 524, text: async () => 'timeout' }; };
try { await m.callModelSeg([{ role: 'user', content: 'x' }], '创作道具', () => {}); } catch (e) {}
console.log('  发起次数 = ' + attempt + '（应为 1：开关关着就不重roll）');

console.log('\n===== 7. 界面接线：①③⑧ 三处都接上了带进度的分段通道 =====');
const want = [
  ["① runOne 传进度", /callModelSeg\(msgs,\s*phase\.title,\s*function/],
  ["③ runCharSeg 传进度", /callModelSeg\(msgs,\s*seg\.title,\s*function/],
  ["⑧ atlCall 走分段通道", /callModelSeg\(msgs,\s*label,\s*function/],
  ["①③⑧ 共用同一份传输配置", /function genCfg\(\)/],
  ["传输选择器只留在 ⑤ 一处（单一配置入口）", /id=\\"opf-rx-transport\\"/],
  ["① 页不再重复传输选择器", /id=\\"opf-tx-transport\\"/],
  ["cfg 已纳入持久化", /items:\s*ST\.rx\.items,\s*cfg:\s*ST\.rx\.cfg/],
];
// 说明：最后一条「① 页不再重复」是**反向断言**——如果匹配上（该 id 又出现在 ① 页）就说明重复了，判 ✗。
want.forEach(([label, re]) => {
  const hit = re.test(src);
  const ok = (label === "① 页不再重复传输选择器") ? !hit : hit;
  console.log('  ' + (ok ? '✓' : '✗') + ' ' + label + (label.indexOf('不再') >= 0 && hit ? '（重复了！）' : ''));
});

console.log('\n===== 8. callModel 统一入口也走流式（封装/精修/建议不再漏）=====');
cfg.transport = 'server'; cfg.reverseProxy = 'https://gcli.ggchan.dev'; cfg.model = 'gemini-2.5-pro'; cfg.proxyPassword = 'sk-test';
let fetchN = 0; rawCalls = 0;
globalThis.fetch = async () => { fetchN++; return sseResponse(sseFrames([OPENAI('封装'), OPENAI('完成。')])); };
const direct = await m.callModel([{ role: 'user', content: '最终封装' }]);
console.log('  直接 callModel 返回：' + direct);
console.log('  fetch 调用 ' + fetchN + ' 次（应为 1）｜ generateRaw ' + rawCalls + ' 次（应为 0）');
console.log('  ' + (fetchN === 1 && rawCalls === 0 && direct.indexOf('封装完成') >= 0 ? '✓ callModel 现在也走流式' : '✗'));
// 回到默认档：callModel 应退化回 generateRaw（不碰 fetch）
cfg.transport = 'st';
fetchN = 0; rawCalls = 0;
const direct2 = await m.callModel([{ role: 'user', content: 'x' }]);
console.log('  默认档：fetch ' + fetchN + ' 次（应为 0）｜ generateRaw ' + rawCalls + ' 次（应为 1）');
console.log('  ' + (fetchN === 0 && rawCalls === 1 ? '✓ 默认档仍走 generateRaw' : '✗'));

globalThis.fetch = realFetch;
fs.unlinkSync(tmp);
process.exit(0);
