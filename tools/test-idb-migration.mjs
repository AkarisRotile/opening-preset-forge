// P1-⑤ Commit ①：统一 IndexedDB 存储层 + 大三元迁移（worldcache / projects / openinglib）
// P1-⑤ Commit ②：四个页面大草稿（refine / destinydraft / chardraft / regexdraft）纳入受管键
// 12 个场景：大键迁移与配额释放、读回校验失败保留旧键、IDB 不可用降级 ls、未就绪期定时保存
// 不覆写旧数据、迁移幂等、在途写合并、异步写失败触发 lsSetFailed 提示、分批扩键兼容；
// 以及四个大草稿的迁移/清理/恢复时机、regexdraft 旧 cfg 与迁移顺序不冲突（直升与中间版本升级两条路径）。
import { installBrowserStubs, installIndexedDBStub, loadExtension, cleanupTemp } from './lib/harness.mjs';

const EXPORTS = [
  'lsGet', 'lsSet', 'lsDel', '__lsWarn', 'opfStoreInit', 'OPF_STORE', 'ST',
  'OPF_KEY_WORLDCACHE', 'OPF_KEY_PROJECTS', 'OPF_KEY_OPENINGLIB', 'LS_PROJ_KEY',
  'OPF_KEY_REFINE', 'OPF_KEY_DESTDRAFT', 'OPF_KEY_CHARDRAFT', 'OPF_KEY_RXDRAFT',
  'OPF_TX_KEY', 'OPF_LEGACY_RX_KEY',
  'projTick', 'projAutosaveStart', 'worldCachePersistSel',
  'charDraftRestore', 'destDraftRestore', 'refineCacheRestore', 'rxCacheRestore',
  'rxCacheSave', 'rxTransportRestore', 'rxTransportRead'
];

let toasts = [];
let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// 每个场景一套全新的浏览器桩 + 全新模块实例（模块级 OPF_STORE 也跟着重置）
async function fresh(opts) {
  installBrowserStubs();
  toasts = [];
  globalThis.toastr = {
    info() {}, success() {},
    warning(m) { toasts.push({ type: 'warning', msg: m }); },
    error(m) { toasts.push({ type: 'error', msg: m }); }
  };
  globalThis.window.toastr = globalThis.toastr;
  const idb = installIndexedDBStub(opts || {});
  const m = await loadExtension(EXPORTS);
  return { m, idb };
}
const rawOf = (key, val) => { const s = JSON.stringify(val); globalThis.localStorage.setItem(key, s); return s; };

// ---------------------------------------------------------------- 1
console.log('\n===== 1. 大键迁移：写入 IDB、逐字节校验、删除旧键释放配额 =====');
{
  const { m, idb } = await fresh();
  const key = m.OPF_KEY_WORLDCACHE;
  const val = { books: { 'a.json': { name: 'a', entries: [{ content: 'x'.repeat(4000) }] } } };
  const raw = rawOf(key, val);
  const beforeBytes = raw.length;
  await m.opfStoreInit();
  ok(m.OPF_STORE.ready === true && m.OPF_STORE.mode === 'idb', '初始化完成且走 idb 模式');
  ok(globalThis.localStorage.getItem(key) === null, '迁移成功后旧 localStorage 键已删除（释放约 ' + Math.round(beforeBytes / 1024) + 'KB）');
  const rec = idb.data.get('kv') && idb.data.get('kv').get(key);
  ok(!!rec && rec.json === raw, '库里的 json 与迁移前的原始串逐字节一致');
  ok(!!(idb.data.get('meta') && idb.data.get('meta').get('migrate:' + key)), 'meta store 写入迁移信息');
  ok(m.OPF_STORE.memRaw[key] === raw, '内存镜像保留原始 JSON 串');
  ok(m.lsGet(key) && m.lsGet(key).books['a.json'].entries[0].content.length === 4000, 'lsGet 同步读内存镜像，内容完整');
}

// ---------------------------------------------------------------- 2
console.log('\n===== 2. 读回校验失败：保留旧键，不吞掉坏记录，不阻塞其他键 =====');
{
  const { m, idb } = await fresh();
  const key = m.OPF_KEY_WORLDCACHE;
  const other = m.OPF_KEY_PROJECTS;
  const raw = rawOf(key, { books: { 'b.json': { entries: [] } }, tag: 'world' });
  const rawOther = rawOf(other, { preset: { list: [{ id: 'p1', name: '工程甲' }], active: 'p1' } });
  idb.corruptKeys.add(key);
  await m.opfStoreInit();
  ok(globalThis.localStorage.getItem(key) === raw, '校验失败的键保留旧值（不删）');
  ok(!(idb.data.get('kv') && idb.data.get('kv').has(key)), '坏记录被清掉，避免下次被当成「已迁移」');
  ok(m.lsGet(key) && m.lsGet(key).tag === 'world', '迁移未完成的键仍能同步读到旧数据（不会看到空库）');
  ok(globalThis.localStorage.getItem(other) === null, '其他键不受影响，照常迁移');
  ok(idb.data.get('kv').get(other).json === rawOther, '其他键内容正确落库');
  idb.corruptKeys.clear();
  await m.opfStoreInit();   // 幂等重试
  ok(globalThis.localStorage.getItem(key) === null, '重试后该键迁移成功并删旧键');
  ok(idb.data.get('kv').get(key).json === raw, '重试后内容仍是原始串');
}

// ---------------------------------------------------------------- 3
console.log('\n===== 3. IndexedDB 不可用：降级 ls，旧键一个不删 =====');
{
  const { m } = await fresh({ omitIndexedDB: true });
  const key = m.OPF_KEY_OPENINGLIB;
  const raw = rawOf(key, { v: 1, kits: [{ id: 'k1', name: '旧库' }], activeId: 'k1' });
  await m.opfStoreInit();
  ok(m.OPF_STORE.mode === 'ls' && m.OPF_STORE.ready === true, '降级 mode=ls 且仍算就绪');
  ok(globalThis.localStorage.getItem(key) === raw, '降级不删任何旧键');
  ok(m.lsGet(key).kits[0].name === '旧库', '降级后照样能读旧数据');
  ok(m.lsSet(key, { v: 1, kits: [{ id: 'k2', name: '新库' }], activeId: 'k2' }) === true, '降级后写入返回 true');
  ok(JSON.parse(globalThis.localStorage.getItem(key)).kits[0].name === '新库', '降级后写回 localStorage（行为回到改造前）');
  ok(toasts.some(t => t.type === 'warning' && /升级未生效/.test(t.msg)), '降级有一次可见提示');
}

// ---------------------------------------------------------------- 4
console.log('\n===== 4. 未就绪期定时保存：不覆写旧数据 =====');
{
  const { m, idb } = await fresh({ openDelayMs: 40 });
  const key = m.OPF_KEY_PROJECTS;
  const raw = rawOf(key, { preset: { list: [{ id: 'p1', name: '旧草稿', data: { results: { skill: '【旧】' } } }], active: 'p1' } });
  const p = m.opfStoreInit();          // 故意不 await：模拟等 IDB 的窗口
  ok(m.OPF_STORE.ready === false, '打开 IDB 期间 ready=false');
  ok(m.lsSet(key, { preset: { list: [], active: null } }) === false, '未就绪时受管键写入被拒绝');
  m.projAutosaveStart();
  m.projTick();
  m.worldCachePersistSel();
  await wait(10);
  ok(globalThis.localStorage.getItem(key) === raw, '定时保存没有覆写旧数据');
  ok(m.OPF_STORE.ready === false, '40ms 延迟内仍处于未就绪（说明上面没写，不是写完又回滚）');
  await p;
  ok(m.OPF_STORE.ready === true, 'init 最终完成');
  ok(idb.data.get('kv').get(key).json === raw, '迁移进库的是旧草稿而不是空状态');
  ok(m.lsGet(key).preset.list[0].data.results.skill === '【旧】', '旧草稿完整可读');
}

// ---------------------------------------------------------------- 5
console.log('\n===== 5. 迁移幂等：重复 init 不重复写库 =====');
{
  const { m, idb } = await fresh();
  const keys = [m.OPF_KEY_WORLDCACHE, m.OPF_KEY_PROJECTS, m.OPF_KEY_OPENINGLIB];
  const vals = [{ books: { c: { entries: [{ content: 'w' }] } } }, { preset: { list: [], active: null } }, { v: 1, kits: [], activeId: null }];
  keys.forEach((k, i) => rawOf(k, vals[i]));
  await m.opfStoreInit();
  ok(keys.every(k => globalThis.localStorage.getItem(k) === null), '三键首轮全部迁移');
  const putsBefore = idb.puts;
  const snap = JSON.stringify(m.lsGet(keys[0]));
  await m.opfStoreInit();              // 再 init 一次
  ok(idb.puts === putsBefore, '重复 init 不再写库（puts ' + putsBefore + ' → ' + idb.puts + '）');
  ok(JSON.stringify(m.lsGet(keys[0])) === snap, '数据没有被二次迁移改写');
  ok(keys.every(k => globalThis.localStorage.getItem(k) === null), '旧键保持已删除');
  ok(!!idb.data.get('kv').get(keys[2]), '第三键也在库里');
}

// ---------------------------------------------------------------- 6
console.log('\n===== 6. 在途写合并：连续写入只落最新值 =====');
{
  const { m, idb } = await fresh();
  await m.opfStoreInit();
  const key = m.OPF_KEY_PROJECTS;
  const putsBefore = idb.puts;
  m.lsSet(key, { v: 1 });
  m.lsSet(key, { v: 2 });
  m.lsSet(key, { v: 3 });
  await wait(20);
  const rec = idb.data.get('kv').get(key);
  ok(!!rec && rec.json === JSON.stringify({ v: 3 }), '落盘是最后一次写入的值');
  ok(idb.puts - putsBefore === 2, '连续 3 次写只落 2 次（首次 + 合并补写）', 'puts=' + (idb.puts - putsBefore));
  ok(!m.OPF_STORE.writing[key] && !m.OPF_STORE.dirty[key], '写状态已清空');
}

// ---------------------------------------------------------------- 7
console.log('\n===== 7. 后台异步写失败：触发 P1-② 的节流提示 =====');
{
  const { m, idb } = await fresh();
  await m.opfStoreInit();
  const key = m.OPF_KEY_OPENINGLIB;
  toasts = [];
  m.__lsWarn.lastAt = 0; m.__lsWarn.pending = 0; m.__lsWarn.timer = null;
  idb.failPuts = 1;
  ok(m.lsSet(key, { v: 1, kits: [] }) === true, '同步写入内存镜像先返回 true（不阻塞调用方）');
  await wait(20);
  ok(toasts.some(t => t.type === 'error' && /本地存储写入失败/.test(t.msg)), '异步落盘失败有可见提示（不静默）');
  ok(!idb.data.get('kv').has(key), '失败的记录没有进库');
}

// ---------------------------------------------------------------- 8
console.log('\n===== 8. 分批扩键：列表驱动，后续加键时老用户仍会自动迁移 =====');
{
  const { m, idb } = await fresh();
  const all = [m.OPF_KEY_WORLDCACHE, m.OPF_KEY_PROJECTS, m.OPF_KEY_OPENINGLIB,
    m.OPF_KEY_REFINE, m.OPF_KEY_DESTDRAFT, m.OPF_KEY_CHARDRAFT, m.OPF_KEY_RXDRAFT];
  ok(all.length === 7 && m.OPF_STORE.managedKeys.length === 7, '受管键共 7 个（3 大键 + Commit ② 的 4 个大草稿）');
  all.forEach((k, i) => rawOf(k, { n: i }));
  await m.opfStoreInit();
  ok(all.every(k => globalThis.localStorage.getItem(k) === null), '7 键首轮全部迁移并删旧键');
  // 以后再加键（Commit ③ 或更后），已迁过的用户重启也不会漏迁
  const newKey = 'openingPresetForge_fakedraft_v1';
  const rawNew = rawOf(newKey, { segs: { base: '【后加的草稿】' } });
  m.OPF_STORE.managedKeys.push(newKey);
  await m.opfStoreInit();
  ok(globalThis.localStorage.getItem(newKey) === null, '新加入列表的键被自动迁移并删旧键');
  ok(idb.data.get('kv').get(newKey).json === rawNew, '后加键的内容逐字节一致');
  ok(m.lsGet(newKey).segs.base === '【后加的草稿】', '后加键同步可读');
  ok(m.OPF_STORE.managedKeys.length === 8, '受管键列表按预期扩到 8 个');
}

// ---------------------------------------------------------------- 9
console.log('\n===== 9. Commit ②：四个大草稿键迁移 + 旧键清理 =====');
{
  const { m, idb } = await fresh();
  const vals = [
    [m.OPF_KEY_REFINE, { name: '命定核心', src: '<核心>'.repeat(200), analysis: '分析', plan: '改法', result: '成品' }],
    [m.OPF_KEY_DESTDRAFT, { demand: '需求', segs: { s1: '分段一', s2: '分段二' }, out: '<成品>', status: { s1: 'ok' } }],
    [m.OPF_KEY_CHARDRAFT, { demand: '角色需求', segs: { base: '基础' }, out: '最终稿', outNote: ['提示'] }],
    [m.OPF_KEY_RXDRAFT, { core: '语言格式核心', coreName: '核心名', items: [{ id: 'r1', name: '正则一' }] }]
  ];
  const raws = vals.map(([k, v]) => [k, rawOf(k, v)]);
  await m.opfStoreInit();
  ok(raws.every(([k]) => globalThis.localStorage.getItem(k) === null), '四个草稿键迁移完成后旧 localStorage 键已删除');
  ok(raws.every(([k, raw]) => { const r = idb.data.get('kv').get(k); return r && r.json === raw; }), '库里的 json 与迁移前原始串逐字节一致');
  ok(m.lsGet(m.OPF_KEY_RXDRAFT).items[0].name === '正则一' && m.lsGet(m.OPF_KEY_CHARDRAFT).out === '最终稿', 'lsGet 同步读到草稿（四个页面调用方一行未改）');
  ok(m.lsSet(m.OPF_KEY_DESTDRAFT, { demand: '改过的需求', segs: {}, out: '' }) === true, '迁移后继续写草稿返回 true');
  await wait(20);
  ok(idb.data.get('kv').get(m.OPF_KEY_DESTDRAFT).json === JSON.stringify({ demand: '改过的需求', segs: {}, out: '' }), '改写后的草稿落进同一个库');
  ok(m.lsGet(m.OPF_KEY_DESTDRAFT).demand === '改过的需求', '内存镜像同步更新');
}

// ---------------------------------------------------------------- 10
console.log('\n===== 10. 四个大草稿：未就绪期拒写，init 完成后四页恢复出旧草稿 =====');
{
  const { m, idb } = await fresh({ openDelayMs: 30 });
  rawOf(m.OPF_KEY_CHARDRAFT, { demand: '旧角色需求', segs: { base: '旧分段' }, status: { base: 'ok' }, out: '旧最终稿' });
  rawOf(m.OPF_KEY_DESTDRAFT, { demand: '旧命定需求', segs: {}, out: '旧成品', body: '', meta: '', outNote: [] });
  rawOf(m.OPF_KEY_REFINE, { name: '旧核心', src: '旧核心原文', scan: '扫描结果', analysis: '旧分析' });
  rawOf(m.OPF_KEY_RXDRAFT, { core: '旧核心文本', coreName: '旧核心名', items: [{ id: 'r1' }] });
  const p = m.opfStoreInit();
  ok(m.OPF_STORE.ready === false, '打开 IDB 期间仍处于未就绪');
  ok(m.lsSet(m.OPF_KEY_CHARDRAFT, { demand: '', segs: {} }) === false, '未就绪时草稿写入被拒绝（不会把空状态写进去）');
  await p;
  ok(m.OPF_STORE.ready === true, 'init 完成');
  // 四页的恢复函数都在 init 之后调用（与 99-boot 的 bootAsync 顺序一致）
  m.charDraftRestore();
  ok(m.ST.char.demand === '旧角色需求' && m.ST.char.out === '旧最终稿', '③ 二创角色：恢复出旧草稿');
  m.destDraftRestore();
  ok(m.ST.dest.demand === '旧命定需求' && m.ST.dest.out === '旧成品', '④ 命定系统：恢复出旧草稿');
  m.refineCacheRestore();
  ok(m.ST.refine.name === '旧核心' && m.ST.refine.src === '旧核心原文', '⑦ 命定核心精修：恢复出旧草稿');
  m.rxCacheRestore();
  ok(m.ST.rx.core === '旧核心文本' && m.ST.rx.items.length === 1, '⑤ 正则工坊：恢复出旧草稿');
  ok(idb.data.get('kv').has(m.OPF_KEY_RXDRAFT), '恢复读的是库里的草稿（库里确实有它）');
}

// ---------------------------------------------------------------- 11
console.log('\n===== 11. 升级路径：regexdraft_v1 的旧 cfg 与 IDB 迁移顺序不冲突 =====');
{
  // 11a. 从 1.26.2 直升：旧草稿里还带着 cfg
  {
    const { m } = await fresh();
    rawOf(m.OPF_LEGACY_RX_KEY, { core: '核心全文', items: [{ id: 'r1' }], cfg: { transport: 'direct', baseUrl: 'https://x/v1', apiKey: 'sk-old', chatModel: 'gpt-x', directProtocol: 'openai' } });
    await m.opfStoreInit();
    ok(globalThis.localStorage.getItem(m.OPF_LEGACY_RX_KEY) === null, '整份旧草稿（含 cfg）先被迁进 IndexedDB');
    m.rxCacheRestore();                              // 和 boot 一样：init 之后才恢复
    const tx = JSON.parse(globalThis.localStorage.getItem(m.OPF_TX_KEY) || 'null');
    ok(tx && tx.apiKey === 'sk-old' && tx.chatModel === 'gpt-x', '旧 cfg 完整迁到独立传输键');
    ok(tx && tx.transport === 'direct', '传输档位也跟着迁移');
    await wait(30);
    const draftNow = m.lsGet(m.OPF_LEGACY_RX_KEY);
    ok(draftNow && draftNow.core === '核心全文' && !draftNow.cfg, '草稿保住、cfg 已从草稿里删掉（不留双份明文密钥）');
    ok(m.ST.rx.cfg.apiKey === 'sk-old', '运行时配置就是迁移过来的那份');
  }
  // 11b. 极端顺序：先存了一次草稿、之后才恢复传输配置 → cfg 在这一步也不能被冲掉
  {
    const { m } = await fresh();
    rawOf(m.OPF_LEGACY_RX_KEY, { core: '核心全文', items: [], cfg: { transport: 'server', reverseProxy: 'https://p', model: 'm1', proxyPassword: 'pk', apiKey: '' } });
    await m.opfStoreInit();
    m.ST.rx = { core: '新写的核心', coreName: '', parsed: null, items: [] };
    m.rxCacheSave();
    await wait(650);
    const kept = m.lsGet(m.OPF_LEGACY_RX_KEY);
    ok(kept && kept.core === '新写的核心', '草稿照常保存新内容');
    ok(kept && kept.cfg && kept.cfg.reverseProxy === 'https://p', '旧 cfg 被保底带在新草稿里（存草稿不会弄丢 API 配置）');
    ok(globalThis.localStorage.getItem(m.OPF_TX_KEY) === null, '此时独立传输键还没写（迁移还没发生）');
    m.rxTransportRestore();
    const tx2 = JSON.parse(globalThis.localStorage.getItem(m.OPF_TX_KEY) || 'null');
    ok(tx2 && tx2.reverseProxy === 'https://p' && tx2.model === 'm1', '随后迁移仍能拿到完整配置');
    await wait(30);
    ok(!m.lsGet(m.OPF_LEGACY_RX_KEY).cfg, '迁移后草稿里的 cfg 清掉');
  }
  // 11c. 从中间提交（P1-④ 已完成）直升：草稿无 cfg、独立键已有配置
  {
    const { m } = await fresh();
    rawOf(m.OPF_LEGACY_RX_KEY, { core: '中间版草稿', items: [] });
    const rawTx = rawOf(m.OPF_TX_KEY, { transport: 'direct', apiKey: 'sk-mid', baseUrl: 'https://mid', chatModel: 'mm' });
    await m.opfStoreInit();
    m.rxCacheRestore();
    ok(globalThis.localStorage.getItem(m.OPF_TX_KEY) === rawTx, '已有独立键配置不被改写');
    ok(m.lsGet(m.OPF_LEGACY_RX_KEY).core === '中间版草稿', '草稿原样恢复');
    ok(m.ST.rx.cfg.apiKey === 'sk-mid', '运行时读到原有配置');
  }
}

// ---------------------------------------------------------------- 12
console.log('\n===== 12. 受管草稿的删除：IDB 与内存镜像一起清掉 =====');
{
  const { m, idb } = await fresh();
  rawOf(m.OPF_KEY_CHARDRAFT, { demand: 'x', segs: {} });
  await m.opfStoreInit();
  ok(!!idb.data.get('kv').get(m.OPF_KEY_CHARDRAFT), '迁移进库');
  m.lsDel(m.OPF_KEY_CHARDRAFT);
  await wait(20);
  ok(!idb.data.get('kv').has(m.OPF_KEY_CHARDRAFT), 'IDB 记录已删除（释放空间）');
  ok(m.lsGet(m.OPF_KEY_CHARDRAFT) === null, '读回来是空（不会再看到已删草稿）');
  ok(m.lsSet(m.OPF_KEY_CHARDRAFT, { demand: '重写', segs: {} }) === true && m.lsGet(m.OPF_KEY_CHARDRAFT).demand === '重写', '删掉后还能正常再写');
}

cleanupTemp();
console.log('\n' + (bad ? '✗ P1-⑤ 存储层迁移回归失败 ' + bad + ' 项' : '✓ P1-⑤ 存储层迁移回归全部通过'));
process.exit(bad ? 1 : 0);
