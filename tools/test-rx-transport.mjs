// 验证三种传输（重点是「经酒馆服务端转发」）：请求体形状、SSE 双形状解析、诊断
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-tx-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxCfg, rxSseText, rxGeminiBody, rxDiagError, RX_HTML, SETTINGS_HTML, rxServerStream, rxFetchModels, rxFillModelList, rxModelsRaw, rxDedupeModels, rxRememberModel, rxPullFromTavern, rxRenderAllModels, rxPickModel };\n', 'utf8');

globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; } };
const domNodes = {};
globalThis.document = { getElementById: id => domNodes[id] || null };   // getEl 走这里
const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');

console.log('\n===== 1. 配置默认值与持久化 =====');
const c = m.rxCfg();
console.log('  transport=' + c.transport + ' | source=' + c.source + ' | directProtocol=' + c.directProtocol);
c.transport = 'server'; c.source = 'makersuite'; c.reverseProxy = 'https://gcli.ggchan.dev'; c.proxyPassword = 'sk-xxx'; c.model = 'gemini-2.5-pro';
console.log('  设置后: ' + JSON.stringify({ t: m.rxCfg().transport, rp: m.rxCfg().reverseProxy, model: m.rxCfg().model }));

console.log('\n===== 2. SSE 双形状解析（同一份解析器同时吃 OpenAI 与 Google）=====');
const cases = [
  ['OpenAI 形状', { choices: [{ delta: { content: '你好' } }] }],
  ['OpenAI message 形状', { choices: [{ message: { content: '老式' } }] }],
  ['Google 原生形状', { candidates: [{ content: { parts: [{ text: '崩坏' }] } }] }],
  ['Google 多 parts', { candidates: [{ content: { parts: [{ text: 'A' }, { text: 'B' }] } }] }],
  ['Google 空 parts', { candidates: [{ content: {} }] }],
  ['心跳/无内容', { candidates: [{ finishReason: 'STOP' }] }],
  ['完全无关', { foo: 1 }]
];
cases.forEach(([label, obj]) => console.log('  ' + label.padEnd(20) + ' → ' + JSON.stringify(m.rxSseText(obj))));

console.log('\n===== 3. Google 原生请求体（直连 gemini 协议时用）=====');
const gb = m.rxGeminiBody([
  { role: 'system', content: '你是始弦' },
  { role: 'user', content: '第一句' },
  { role: 'assistant', content: '回一句' },
  { role: 'user', content: '第二句' }
]);
console.log('  systemInstruction: ' + JSON.stringify(gb.systemInstruction));
console.log('  contents 角色序列: ' + gb.contents.map(x => x.role).join(' → '));
console.log('  generationConfig: ' + JSON.stringify(gb.generationConfig));

console.log('\n===== 4. 经服务端转发的守卫（未填字段应给出明确错误而不是静默失败）=====');
const cfg = m.rxCfg();
cfg.transport = 'server'; cfg.model = ''; cfg.reverseProxy = '';
try { await m.rxServerStream([{ role: 'user', content: 'x' }], null); console.log('  ✗ 竟然没有报错'); }
catch (e) { console.log('  缺模型 → ' + e.message); }
cfg.model = 'gemini-2.5-pro';
try { await m.rxServerStream([{ role: 'user', content: 'x' }], null); console.log('  ✗ 竟然没有报错'); }
catch (e) { console.log('  缺反代地址 → ' + e.message); }

console.log('\n===== 5. 模型列表：双通道合并（绕开 ST 的 supportedGenerationMethods 过滤）=====');
const cfg2 = m.rxCfg();
cfg2.transport = 'server'; cfg2.model = ''; cfg2.reverseProxy = ''; cfg2.customModels = [];
// 打桩：ST /status 只返回被过滤过的 2 个老模型；反代原始列表多出 3 个新模型
const realFetch = globalThis.fetch;
const calls = [];
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' } };
cfg2.reverseProxy = 'https://gcli.ggchan.dev';
cfg2.proxyPassword = 'sk-test';
globalThis.fetch = async (url, opt) => {
  const u = String(url);
  calls.push(u);
  if (u.indexOf('/api/backends/chat-completions/status') >= 0) {
    return { ok: true, status: 200, json: async () => ({ data: [{ id: 'gemini-2.0-flash' }, { id: 'gemini-1.5-pro' }] }) };
  }
  return { ok: true, status: 200, json: async () => ({ models: [
    { name: 'models/gemini-2.0-flash' }, { name: 'models/gemini-1.5-pro' },
    { name: 'models/gemini-3-pro-preview' }, { name: 'models/gemini-3-flash' }, { name: 'models/gemini-2.5-pro' }
  ] }) };
};
let res = await m.rxFetchModels();
console.log('  通道调用：');
calls.forEach(u => console.log('    · ' + u));
console.log('  合并结果 ' + res.list.length + ' 个（原始 ' + res.raw + ' / ST 过滤后 ' + res.server + ' / 自定义 ' + res.custom + '）');
console.log('  列表：' + res.list.join('、'));
console.log('  新增的老列表里没有的模型被保住了：' + ['gemini-3-pro-preview', 'gemini-3-flash'].every(x => res.list.indexOf(x) >= 0));

console.log('\n===== 6. 自定义模型名永久保留（手填即记住）=====');
cfg2.customModels = [];
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) });   // 两个通道都空
cfg2.model = 'gemini-2.5-pro';   // 保持 server 档可用（配置完整才走 server 通道）
try { await m.rxFetchModels(); console.log('  ✗ 空列表竟然没报错'); }
catch (e) { console.log('  两通道皆空 + 无自定义 → ' + e.message.slice(0, 70)); }
m.rxRememberModel('gemini-3-ultra-preview');
m.rxRememberModel('gemini-3-ultra-preview');   // 重复不应重复写入
globalThis.fetch = async (url) => {
  if (String(url).indexOf('/status') >= 0) return { ok: true, status: 200, json: async () => ({ data: [{ id: 'gemini-2.0-flash' }] }) };
  throw new Error('CORS blocked');
};
res = await m.rxFetchModels();
console.log('  反代直连被 CORS 拦时仍可用：列表 ' + res.list.length + ' 个 = ' + res.list.join('、'));
console.log('  含自定义项：' + (res.list.indexOf('gemini-3-ultra-preview') >= 0) + ' ｜ 去重正常：' + (res.list.filter(x => x === 'gemini-3-ultra-preview').length === 1));
console.log('  失败通道已记录：' + (res.errs.length ? res.errs.map(e => e.slice(0, 40)).join('；') : '（无）'));
globalThis.fetch = realFetch;

console.log('\n===== 7. 一键读酒馆的反代设置（省得手打）=====');
domNodes['openai_reverse_proxy'] = { value: 'https://gcli.ggchan.dev' };
domNodes['openai_proxy_password'] = { value: 'sk-from-tavern' };
domNodes['opf-rx-transport'] = { value: '' };
domNodes['opf-rx-reverse'] = { value: '' };
domNodes['opf-rx-proxypass'] = { value: '' };
let pulled = null;
try { pulled = m.rxPullFromTavern(); } catch (e) { pulled = 'throw: ' + e.message; }
const cfgAfter = m.rxCfg();
console.log('  读取结果 = ' + pulled + '（应为 true）');
console.log('  cfg.reverseProxy = ' + cfgAfter.reverseProxy + ' ｜ cfg.transport = ' + cfgAfter.transport + '（应自动切到 server）');
console.log('  UI 同步：transport=' + domNodes['opf-rx-transport'].value + ' reverse=' + domNodes['opf-rx-reverse'].value + ' pass=' + (domNodes['opf-rx-proxypass'].value ? '已填' : '空'));
domNodes['openai_reverse_proxy'].value = ''; domNodes['openai_proxy_password'].value = '';
let pulled2 = null;
try { pulled2 = m.rxPullFromTavern(); } catch (e) { pulled2 = 'throw: ' + e.message; }
console.log('  酒馆未配置反代时 = ' + pulled2 + '（应为 false，且不改动已有配置）');
console.log('  配置未被清空：reverseProxy 仍为 ' + m.rxCfg().reverseProxy);

console.log('\n===== 8. UI 字段齐全（配置搬进了设置页）=====');
// 配置类 id 现在在 SETTINGS_HTML；⑤ 页只剩创作相关 id。分别核对，别把"搬走"误判成"缺失"。
const workIds = ['opf-rx-ping', 'opf-rx-statusline'];
const cfgIds = ['opf-rx-transport', 'opf-rx-source', 'opf-rx-reverse', 'opf-rx-proxypass', 'opf-rx-model', 'opf-rx-modellist', 'opf-rx-models', 'opf-rx-proto', 'opf-rx-base', 'opf-rx-key', 'opf-rx-chatmodel'];
const rxIds = [...m.RX_HTML.matchAll(/id="(opf-rx-[a-z0-9]+)"/g)].map(x => x[1]);
const setIds = [...m.SETTINGS_HTML.matchAll(/id="(opf-[a-z0-9-]+)"/g)].map(x => x[1]);
const missWork = workIds.filter(w => rxIds.indexOf(w) < 0);
const missCfg = cfgIds.filter(w => setIds.indexOf(w) < 0);
console.log('  ⑤ 页仍保留：' + (missWork.length ? '缺 ' + missWork.join(', ') : 'ping/statusline 都在 ✓'));
console.log('  设置页持有配置：' + (missCfg.length ? '缺 ' + missCfg.join(', ') : '全部 11 个配置 id 都在 ✓'));
console.log('  设置页有自己的状态行 opf-set-status：' + (setIds.indexOf('opf-set-status') >= 0 ? '✓' : '✗'));
console.log('\n===== 9. 模型清单一条不省（75 个就列 75 个）=====');
// datalist 只在聚焦时弹、浏览器还会自行截断，所以必须有常驻的完整清单
const allBox = { textContent: '', kids: [], appendChild(c) { this.kids.push(c); return c; } };
domNodes['opf-rx-modelall'] = allBox;
domNodes['opf-rx-modelall-wrap'] = { style: {} };
domNodes['opf-rx-modelall-note'] = { textContent: '' };
globalThis.document.createElement = (t) => ({ tagName: t, className: '', textContent: '', title: '', type: '', addEventListener() {} });
const many = Array.from({ length: 75 }, (_, i) => 'model-' + i);
m.rxRenderAllModels(many);
console.log('  传 75 个 → 清单实际渲染 ' + allBox.kids.length + ' 个（必须 75，不许截断）');
console.log('  计数文案：' + domNodes['opf-rx-modelall-note'].textContent);
console.log('  wrap 已显示：' + (domNodes['opf-rx-modelall-wrap'].style.display === ''));
console.log('  每条都可点（绑了 click）：' + allBox.kids.every(x => typeof x.addEventListener === 'function'));
console.log('  HTML 里有常驻清单容器：' + (m.RX_HTML.indexOf('opf-rx-modelall') >= 0));
console.log('  状态行去掉了 slice(0, 8) 截断：' + (src.indexOf('r.list.slice(0, 8)') < 0));
m.rxRenderAllModels([]);
console.log('  传 0 个 → 清单隐藏：' + (domNodes['opf-rx-modelall-wrap'].style.display === 'none'));

domNodes['opf-rx-model'] = { value: '' };
domNodes['opf-rx-statusline'] = { textContent: '' };
const cfg3 = m.rxCfg(); cfg3.transport = 'server'; cfg3.reverseProxy = 'https://gcli.ggchan.dev'; cfg3.model = 'gemini-2.5-pro';
m.rxPickModel('gemini-2.5-pro-maxthinking');
console.log('  点一条即选中：输入框 = ' + domNodes['opf-rx-model'].value + ' ｜ 共用配置 model = ' + m.rxCfg().model);
console.log('  状态行反馈：' + domNodes['opf-rx-statusline'].textContent);

console.log('\n===== 10. 上游分页：跟着 nextPageToken 翻到底（不设条数上限）=====');
const pages = [
  { models: Array.from({ length: 50 }, (_, i) => ({ name: 'models/p1-' + i })), nextPageToken: 'T2' },
  { models: Array.from({ length: 30 }, (_, i) => ({ name: 'models/p2-' + i })), nextPageToken: '' }
];
const pageHits = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  pageHits.push(u);
  return { ok: true, status: 200, json: async () => pages[u.indexOf('pageToken=') >= 0 ? 1 : 0] };
};
const raw80 = await m.rxModelsRaw('https://gcli.ggchan.dev', 'sk-test', 'gemini');
console.log('  第1页 50 + 第2页 30 → 合计 ' + raw80.length + ' 个（应为 80，一个不少）');
console.log('  共请求 ' + pageHits.length + ' 次（应为 2：第二页靠 token 触发）');
console.log('  第二次确实带上了 token：' + ((pageHits[1] || '').indexOf('pageToken=T2') >= 0));
console.log('  每次都带 pageSize（这是"每趟多要一点"，不是上限）：' + pageHits.every(u => u.indexOf('pageSize=') >= 0));
console.log('  头/尾：' + raw80[0] + ' … ' + raw80[raw80.length - 1]);

console.log('\n===== 11. 显示侧无上限：给多少渲染多少 =====');
[80, 300, 800].forEach(n => {
  const big = Array.from({ length: n }, (_, i) => 'm' + i);
  allBox.kids = [];
  m.rxRenderAllModels(big);
  console.log('  ' + String(n).padStart(4) + ' 个 → 渲染 ' + String(allBox.kids.length).padStart(4) + ' 个 ' + (allBox.kids.length === n ? '✓' : '✗'));
});
console.log('  渲染代码里没有任何 slice / 截断：' + !/rxRenderAllModels[\s\S]{0,600}?\.slice\(/.test(src));

console.log('\n===== 12. 最大输出长度 = 六万 =====');
console.log('  常量声明：' + (/var GEN_MAX_OUTPUT_TOKENS = 60000;/.test(src) ? 'GEN_MAX_OUTPUT_TOKENS = 60000 ✓' : '✗ 没找到'));
const gg = m.rxGeminiBody([{ role: 'user', content: 'x' }]);
console.log('  Gemini 原生体默认 maxOutputTokens = ' + gg.generationConfig.maxOutputTokens + '（应为 60000）');
console.log('  源码里已无 8192 残留：' + (src.indexOf('8192') < 0));
console.log('  ⑤ 页 CSS 分段的自有预算 16000 未被误改：' + /maxTokens: 16000/.test(src));
console.log('  ⑤ 页「建议」的小预算 1500 未被误改：' + /maxTokens: 1500/.test(src));
// 调用方显式给 maxTokens 时必须盖过默认值（⑤ 页的小任务不能被撑成六万）
const gb2 = m.rxGeminiBody([{ role: 'user', content: 'x' }]);
gb2.generationConfig.maxOutputTokens = 1500;
console.log('  显式传 maxTokens 时以调用方为准（rxDirectStream 里覆盖默认值）：' + /if \(o\.maxTokens\) body\.generationConfig[\s\S]{0,120}maxOutputTokens = Number\(o\.maxTokens\)/.test(src));

console.log('\n===== 13. 顶栏「传输：X」chip 与设置页保持一致（用户实测的两边不一致）=====');
console.log('  renderTxStatus 存在：' + /function renderTxStatus\(\)/.test(src));
console.log('  rxSyncTransportUi 结尾刷新 chip：' + /rxSyncTransportUi[\s\S]{0,700}?renderTxStatus\(\)/.test(src));
console.log('  rxCacheSave 也刷新 chip（改模型/地址兜底）：' + /rxCacheSave[\s\S]{0,1000}?renderTxStatus\(\)/.test(src));
console.log('  rxCacheRestore 恢复后会同步（→ 间接触发 chip 刷新）：' + /rxCacheRestore[\s\S]{0,1000}?rxSyncTransportUi\(\)/.test(src));
console.log('  chip 文案由 genTransportLabel 决定（与 rxTransportUsable 同源）：' + /function genTransportLabel\(\)[\s\S]{0,200}?genStreamReady/.test(src));

fs.unlinkSync(tmp);
process.exit(0);
