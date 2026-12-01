// P1-④ 回归：传输层拆出 15-transport.js + 传输配置独立键（旧 regexdraft 键自动迁移并清理）
// 覆盖：
//   1) 15-transport 声明三档传输，76 不再声明；15 不引用 76 专属符号（不靠函数提升跨界借用）
//   2) 独立键读写：rxTransportSave 写 openingPresetForge_transport_v1
//   3) 旧 regexdraft_v1 自动迁移：写入成功后删掉旧 cfg，明文密钥只剩一份
//   4) 清空正则草稿不影响传输配置
//   5) TaskContext 的 AbortController.signal 从 rxStreamCall 一路透传到 fetch / SSE 读取
import fs from 'node:fs';
// P1-⑤ Commit ② 起 regexdraft_v1 是受管键（真源在 IndexedDB），本测例改用同一套
// 浏览器桩 + IndexedDB 桩，并按「老用户升级」的真实顺序：先铺旧 localStorage 原始串，
// 再跑 opfStoreInit 的列表驱动迁移，然后才验证传输配置的迁移与清理。
import { installBrowserStubs, installIndexedDBStub, loadExtension, cleanupTemp } from './lib/harness.mjs';

installBrowserStubs();
const idb = installIndexedDBStub();
globalThis.toastr = { info() {}, success() {}, warning() {}, error() {} };
globalThis.window.toastr = globalThis.toastr;

const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };
let bad = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const m = await loadExtension(['ST', 'rxCfg', 'rxTransportSave', 'rxTransportRestore', 'rxTransportRead', 'rxCacheSave',
  'rxStreamCall', 'genCfg', 'OPF_TX_KEY', 'OPF_LEGACY_RX_KEY', 'opfStoreInit', 'lsGet']);

// 模拟 1.26.2 老用户：旧 regexdraft_v1 里既有草稿、也有传输配置（cfg）
const LEGACY_DRAFT = {
  core: '核心全文', coreName: '旧核心', items: [{ id: 'r1' }],
  cfg: { transport: 'direct', baseUrl: 'https://api.example/v1', apiKey: 'sk-legacy-secret', chatModel: 'gpt-x', directProtocol: 'openai' }
};
const rawOf = (k, v) => { const s = JSON.stringify(v); globalThis.localStorage.setItem(k, s); return s; };
rawOf('openingPresetForge_regexdraft_v1', LEGACY_DRAFT);
await m.opfStoreInit();

console.log('===== 1. 结构：传输实现只在 15-transport.js，76 不再声明 =====');
const src15 = fs.readFileSync('开局预设生成器/src/15-transport.js', 'utf8');
const src76 = fs.readFileSync('开局预设生成器/src/76-regex-main.js', 'utf8');
// 10-base 已按 P3 拆成「常量/提示词 10-base.js + 生成执行 10b-gen-run.js」，两块合起来看
const src10 = fs.readFileSync('开局预设生成器/src/10-base.js', 'utf8')
  + '\n' + fs.readFileSync('开局预设生成器/src/10b-gen-run.js', 'utf8');
const built = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const moved = ['rxCfg', 'rxTransportUsable', 'rxTransportWhy', 'rxHeaders', 'rxSseText', 'rxReadSse',
  'rxServerStream', 'rxGeminiBody', 'rxDirectStream', 'rxStreamCall', 'rxTransportSave', 'rxTransportRestore'];
const missing15 = moved.filter((f) => !new RegExp('function ' + f + '\\(').test(src15));
const still76 = moved.filter((f) => new RegExp('function ' + f + '\\(').test(src76));
ok(src15.length > 0, '15-transport.js 存在');
ok(!missing15.length, '三档传输与配置读写都在 15-transport.js', missing15.join(',') || '全部命中');
ok(!still76.length, '76-regex-main.js 已无这些声明', still76.join(',') || '已清空');
// 15 不能引用任何 76 专属符号（否则还是靠函数提升借用）
const forbidden = ['rxCacheSave', 'rxCacheRestore', 'rxRenderItems', 'rxDiagError', 'rxSyncTransportUi',
  'rxDoFetchModels', 'rxGenerate', 'bindRxPage', 'rxFetchModels', 'rxPing', 'rxModelsViaServer', 'rxRememberModel'];
const leaked = forbidden.filter((f) => src15.indexOf(f) >= 0);
ok(!leaked.length, '15-transport 不引用 76 专属符号', leaked.join(',') || '无');
ok(!/ST\.stopReq|ST\.abortCtl/.test(src15), '15-transport 不读全局中止变量（signal 只从 opts 进）');
ok(/15-transport\.js/.test(src10), '10-base 注释里显式声明依赖 15-transport');
const at15 = built.indexOf('//@module 15-transport');
const at76 = built.indexOf('//@module 76-regex-main');
ok(at15 > 0 && at76 > at15, '拼包顺序：15-transport 在 76-regex-main 之前', '15@' + at15 + ' / 76@' + at76);
ok(built.indexOf('function rxStreamCall(') < at76, 'rxStreamCall 实现位于 76 之前（10-base 显式依赖）');

console.log('\n===== 2. 独立键读写：传输配置不再进 regexdraft_v1 =====');
const txKey = m.OPF_TX_KEY, oldKey = m.OPF_LEGACY_RX_KEY;
ok(txKey === 'openingPresetForge_transport_v1', '独立键名正确', txKey);
// 这里刻意不调 rxCfg()：旧 regexdraft 里的 cfg 留着给第 3 节验证「首次读取自动迁移」，
// 这里直接写一份完整配置进独立键即可（rxTransportSave 只做白名单整形）。
const c = {
  transport: 'server', source: 'makersuite', model: 'gemini-2.5-pro',
  reverseProxy: 'https://proxy.example', proxyPassword: 'sk-tx-secret',
  directProtocol: 'openai', baseUrl: '', apiKey: '', chatModel: '', customModels: ['gemini-2.5-pro']
};
ok(m.rxTransportSave(c) === true, 'rxTransportSave 写入成功');
const own = JSON.parse(globalThis.localStorage.getItem(txKey) || 'null');
ok(own && own.transport === 'server' && own.model === 'gemini-2.5-pro', '独立键里是传输配置', JSON.stringify({ t: own && own.transport, m: own && own.model }));
ok(globalThis.localStorage.getItem(oldKey) === null, '写配置不会顺手创建旧 regexdraft 键');
ok(m.rxTransportRead().transport === 'server', '独立键可直接读回（genCfg 的同一份来源，见第 3 节）');

console.log('\n===== 3. 旧 regexdraft_v1 自动迁移 + 清理旧字段 =====');
// Commit ②：这个键已经是受管键，升级时 opfStoreInit 会把整份草稿（含旧 cfg）迁进 IndexedDB,
// 并删掉 localStorage 原始串——所以这里断言的是「迁移 + 释放配额」。
ok(globalThis.localStorage.getItem(oldKey) === null, '旧 regexdraft 键已迁入 IndexedDB，localStorage 原始串已删除');
ok(m.lsGet(oldKey) && m.lsGet(oldKey).core === '核心全文', '迁移后草稿仍可同步读到（内存镜像）');
globalThis.localStorage.removeItem(txKey);
m.ST.txLoaded = false; m.ST.rx = null;            // 模拟新会话首次读取
const restored = m.rxCfg();
const migrated = JSON.parse(globalThis.localStorage.getItem(txKey) || 'null');
await sleep(60);                                   // 等清理旧 cfg 的异步落盘
const legacyAfter = m.lsGet(oldKey);
ok(restored.transport === 'direct' && restored.apiKey === 'sk-legacy-secret', '首次读取自动迁入新键');
ok(m.genCfg().transport === 'direct' && m.genCfg().apiKey === 'sk-legacy-secret', '10-base genCfg 通过 15-transport 读到同一份配置');
ok(migrated && migrated.chatModel === 'gpt-x', '白名单字段完整迁移', JSON.stringify({ t: migrated && migrated.transport, cm: migrated && migrated.chatModel }));
ok(legacyAfter && !legacyAfter.cfg, '旧键里的 cfg 已删除（不留双份密钥）');
ok(legacyAfter && legacyAfter.core === '核心全文' && legacyAfter.items.length === 1, '旧键里的正则草稿原样保留');
// 明文密钥在「两块存储」里合计只该留一份：localStorage 的独立传输键。
const rawDump = Object.keys(globalThis.localStorage._d).map((k) => globalThis.localStorage._d[k]).join('|')
  + '|' + JSON.stringify([...idb.data.entries()].map(([, mp]) => [...mp.values()]));
ok((rawDump.match(/sk-legacy-secret/g) || []).length === 1, '明文密钥在 localStorage + IndexedDB 里合计只剩一份');

console.log('\n===== 4. 清空正则草稿不影响传输配置 =====');
m.ST.rx = { core: '草稿正文', coreName: '草稿', items: [{ id: 'd1' }] };
m.rxCacheSave();
await sleep(650);
let draft = m.lsGet(oldKey);                       // 受管键：从内存镜像读
ok(draft && draft.core === '草稿正文' && !draft.cfg, '草稿落盘时不再夹带 cfg');
const beforeClear = globalThis.localStorage.getItem(txKey);
m.ST.rx = { core: '', coreName: '', parsed: null, items: [] };   // 等价 rxClear
m.rxCacheSave();
await sleep(650);
draft = m.lsGet(oldKey);
ok(draft && draft.core === '' && draft.items.length === 0, '草稿已清空');
ok(globalThis.localStorage.getItem(txKey) === beforeClear, '传输配置键原封不动');
const still = m.rxCfg();
ok(still.apiKey === 'sk-legacy-secret' && still.chatModel === 'gpt-x', '清空草稿后仍能读到 API 配置');

console.log('\n===== 5. signal 透传：TaskContext 的 controller 一路到 fetch / SSE =====');
const direct = m.rxCfg();
direct.transport = 'direct'; direct.directProtocol = 'openai'; direct.baseUrl = 'https://api.example/v1'; direct.chatModel = 'gpt-x'; direct.apiKey = 'k';
m.rxTransportSave(direct);
const ctl = new AbortController();
let seenSignal = null, cancelCalled = false, readResolve = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  seenSignal = opt && opt.signal;
  return {
    ok: true, status: 200,
    body: { getReader: () => ({ read: () => new Promise((res) => { readResolve = res; }), cancel: () => { cancelCalled = true; if (readResolve) readResolve({ done: true }); return Promise.resolve(); } }) }
  };
};
const p = m.rxStreamCall([{ role: 'user', content: 'hi' }], null, { signal: ctl.signal, idleMs: 5000 });
await sleep(30);
ctl.abort();
const sr = await p;
globalThis.fetch = realFetch;
ok(seenSignal === ctl.signal, 'fetch 收到的就是 TaskContext 的 signal');
ok(cancelCalled === true, 'abort 后 reader.cancel 被调用（SSE 立刻收流）');
ok(sr && sr.aborted === true, 'rxStreamCall 返回 aborted=true');

console.log('\n===== 6. 迁移只在首次读取做一次（新键已存在时不再覆盖）=====');
m.ST.txLoaded = false; m.ST.rx = null;
const c2 = m.rxCfg();
ok(c2.apiKey === 'k', '第二次恢复读新键（不被旧数据盖回）', c2.apiKey);
ok(JSON.parse(globalThis.localStorage.getItem(txKey)).apiKey === 'k', '新键未被修改');

cleanupTemp();
console.log('\n' + (bad ? '✗ 传输拆分回归失败 ' + bad + ' 项' : '✓ 传输拆分回归全部通过'));
process.exit(bad ? 1 : 0);
