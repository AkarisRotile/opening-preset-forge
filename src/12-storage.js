//@module 12-storage — 统一 IndexedDB 存储层（P1-⑤ Commit ①：大三元迁移 / Commit ②：四个大草稿）
// ============================================================================
// 改造前：世界书缓存 / 工程列表 / 自备开局库三个大键全塞 localStorage，同源配额约 5MB，
// 单是前两个的自限（4.5MB + 4MB）就超过配额；写失败时用户看不见（P1-② 才补上提示）。
//
// 这一层的做法：
//  · 新建统一库 openingPresetForge_db：kv 存 {key, json, savedAt}，json 保留迁移时的原始
//    字符串，可以逐字节读回校验；meta 存迁移信息。
//  · 老的 3 个 IDB（atelier / stwtrash_v1 / shixian）不搬迁、不碰存量。
//  · 同步内存镜像 OPF_STORE.mem：受管键的 lsGet 读镜像、lsSet 写镜像 + 异步落 IDB，
//    现有同步调用方（世界书缓存 / 工程列表 / 自备库）一行都不用改。
//  · 迁移由 OPF_STORE.managedKeys 列表驱动，每次 init 都扫一遍 localStorage：
//    Commit ② 往列表里加新键时，老用户下次启动会自动迁移（不靠 idbmig_v1 布尔短路）。
//  · 同一 key 的在途写事务合并（writing / dirty）：正在写就标脏，oncomplete 后把最新
//    mem 再落一次，避免连续写入乱序；IDB 写失败接 P1-② 的 20s 节流提示。
//  · IDB 打开超 3s 或失败 → mode='ls' 降级：旧键一个不删，行为回到改造前，只提示一次。
//
// Commit ②（本轮）：把 ③ 二创角色 / ④ 命定系统 / ⑦ 命定核心精修 / ⑤ 正则工坊 四个页面的
// 「大草稿」也纳入受管键（refine_v1 / destinydraft_v1 / chardraft_v1 / regexdraft_v1）。
// 这四页的读写本来就都走 lsGet/lsSet，调用方一行不改；老用户下次启动按 managedKeys 列表
// 自动迁移并删旧键。刻意不动的三个小键见下方注释。
// ============================================================================
var OPF_STORE_DB_NAME = NS + '_db';
var OPF_STORE_DB_VER = 1;
var OPF_STORE_OPEN_TIMEOUT_MS = 3000;
var OPF_STORE_MEM_GUARD = 32 * 1024 * 1024;   // idb 模式的内存保护阈值（不是配额，只用于告警/自限）
var OPF_KEY_WORLDCACHE = NS + '_worldcache_v1';
var OPF_KEY_PROJECTS = NS + '_projects_v1';
var OPF_KEY_OPENINGLIB = NS + '_openinglib_v1';
// Commit ② 新纳管：四个页面的大草稿（本文件先定义，各页只做别名，避免 var 初始化顺序踩空）
var OPF_KEY_REFINE = NS + '_refine_v1';          // ⑦ 命定核心精修：原文/分析/改法/成品全文
var OPF_KEY_DESTDRAFT = NS + '_destinydraft_v1'; // ④ 命定系统：分段草稿与拼装结果
var OPF_KEY_CHARDRAFT = NS + '_chardraft_v1';    // ③ 二创角色：需求/分段/最终稿
var OPF_KEY_RXDRAFT = NS + '_regexdraft_v1';     // ⑤ 正则工坊：核心文本 + 正则条目
// 刻意**不**纳管（体积小、读写频繁，放 localStorage 更快也更省一次 IDB 往返）：
//   openingPresetForge_transport_v1  —— 传输配置（P1-④ 独立键）
//   openingPresetForge_shixiancfg_v1 —— ⑥ 与她聊天的少量设置
//   openingPresetForge_atelierdraft_v1 —— ⑧ 造物工坊编辑区草稿（工作区本体在它自己的老 IDB）

var OPF_STORE = {
  dbName: OPF_STORE_DB_NAME,
  dbVer: OPF_STORE_DB_VER,
  // 受管键白名单：加键即可；迁移是「列表驱动 + 幂等」的。
  // 顺序 = 迁移顺序。regexdraft 排在传输键迁移之前也没关系：P1-④ 的 cfg 迁移发生在
  // rxCacheRestore（init 完成之后），届时草稿已在内存镜像里，cfg 照样搬得走。
  managedKeys: [OPF_KEY_WORLDCACHE, OPF_KEY_PROJECTS, OPF_KEY_OPENINGLIB,
    OPF_KEY_REFINE, OPF_KEY_DESTDRAFT, OPF_KEY_CHARDRAFT, OPF_KEY_RXDRAFT],
  mem: {},          // key -> 解析后的对象（同步镜像）
  memRaw: {},       // key -> JSON 字符串（落盘用，迁移时保留原始字节）
  ready: false,
  mode: 'idb',      // 'idb' | 'ls'（ls = 降级到 localStorage）
  db: null,
  dbPromise: null,
  initPromise: null,
  writing: {},      // key -> true：有在途写事务
  dirty: {},        // key -> true：在途期间又写过，完成后再补一次
  pendingDel: {},   // key -> true：在途写完成后要删掉的键
  migrateInfo: {},  // key -> { at, bytes, already? }
  notReady: {},     // key -> 被拒写次数（只记第一次日志，防刷屏）
  degradeNotified: false
};

function opfStoreIsManaged(k) { return OPF_STORE.managedKeys.indexOf(k) >= 0; }
function opfStoreReady() { return OPF_STORE.ready === true; }
function opfStoreMemGuard() { return OPF_STORE_MEM_GUARD; }

// ---------------- IDB 基础操作 ----------------
function opfStoreOpenDb() {
  if (OPF_STORE.dbPromise) return OPF_STORE.dbPromise;
  OPF_STORE.dbPromise = new Promise(function (resolve, reject) {
    if (typeof indexedDB === 'undefined' || !indexedDB) { reject(new Error('IndexedDB 不可用')); return; }
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      OPF_STORE.dbPromise = null;
      reject(new Error('OPF_IDB_OPEN_TIMEOUT:打开 IndexedDB 超时（' + OPF_STORE_OPEN_TIMEOUT_MS + 'ms）'));
    }, OPF_STORE_OPEN_TIMEOUT_MS);
    function done(db) { if (settled) return; settled = true; clearTimeout(timer); resolve(db); }
    function fail(e) { if (settled) return; settled = true; clearTimeout(timer); OPF_STORE.dbPromise = null; reject(e || new Error('打开 IndexedDB 失败')); }
    var req;
    try { req = indexedDB.open(OPF_STORE.dbName, OPF_STORE.dbVer); } catch (e) { fail(e); return; }
    req.onupgradeneeded = function () {
      var db = req.result;
      try {
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      } catch (e) { opfErr('opfStore upgrade', e); }
    };
    req.onsuccess = function () { done(req.result); };
    req.onerror = function () { fail(req.error); };
  });
  // 失败后清掉缓存的 promise，避免把一次瞬时失败永久钉死（init 自己会降级）
  OPF_STORE.dbPromise.catch(function () { if (OPF_STORE.dbPromise) OPF_STORE.dbPromise = null; });
  return OPF_STORE.dbPromise;
}
function opfStorePutRecord(storeName, rec) {
  return new Promise(function (resolve, reject) {
    var tx;
    try { tx = OPF_STORE.db.transaction([storeName], 'readwrite'); } catch (e) { reject(e); return; }
    try { tx.objectStore(storeName).put(rec); } catch (e) { reject(e); return; }
    tx.oncomplete = function () { resolve(true); };
    tx.onerror = function () { reject(tx.error || new Error('IndexedDB 写入失败')); };
    tx.onabort = function () { reject(tx.error || new Error('IndexedDB 写入被中止')); };
  });
}
function opfStoreGetRecord(storeName, key) {
  return new Promise(function (resolve, reject) {
    var tx, req;
    try {
      tx = OPF_STORE.db.transaction([storeName], 'readonly');
      req = tx.objectStore(storeName).get(key);
    } catch (e) { reject(e); return; }
    req.onsuccess = function () { resolve(req.result || null); };
    req.onerror = function () { reject(req.error || new Error('IndexedDB 读取失败')); };
  });
}
function opfStoreDeleteRecord(storeName, key) {
  return new Promise(function (resolve, reject) {
    var tx;
    try { tx = OPF_STORE.db.transaction([storeName], 'readwrite'); tx.objectStore(storeName).delete(key); }
    catch (e) { reject(e); return; }
    tx.oncomplete = function () { resolve(true); };
    tx.onerror = function () { reject(tx.error || new Error('IndexedDB 删除失败')); };
  });
}

// ---------------- 迁移（列表驱动 + 幂等） ----------------
function opfStoreHydrateOne(k, rec) {
  if (!rec || typeof rec.json !== 'string') return false;
  try {
    OPF_STORE.mem[k] = JSON.parse(rec.json);
    OPF_STORE.memRaw[k] = rec.json;
    return true;
  } catch (e) { opfErr('opfStore hydrate: 库里的 JSON 解析失败，跳过', k, e); return false; }
}
async function opfStoreHydrate() {
  var keys = OPF_STORE.managedKeys.slice();
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (Object.prototype.hasOwnProperty.call(OPF_STORE.mem, k)) continue;
    var rec = null;
    try { rec = await opfStoreGetRecord('kv', k); } catch (e) { opfErr('opfStore hydrate', k, e); continue; }
    if (rec) opfStoreHydrateOne(k, rec);
  }
}
// 单个受管键：LS 原始串 → parse → IDB put → get 读回校验 json === raw → meta → removeItem
// 任一步失败都保留旧键（下次启动重试）；库里已有记录时以库为准，只补做删旧键。
async function opfStoreMigrateOne(k) {
  var raw = null;
  try { raw = (typeof localStorage !== 'undefined') ? localStorage.getItem(k) : null; } catch (e) { raw = null; }
  var rec = null;
  try { rec = await opfStoreGetRecord('kv', k); }
  catch (e) { opfErr('opfStore migrate: 读库失败，保留旧键待下次重试', k, e); return { key: k, status: 'read-failed' }; }
  if (rec && typeof rec.json === 'string') {
    if (opfStoreHydrateOne(k, rec)) {
      try { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); } catch (e) {}
      OPF_STORE.migrateInfo[k] = { at: Date.now(), bytes: raw ? raw.length : 0, already: true };
      return { key: k, status: 'already' };
    }
    // 库里的记录解析不了（理论上只会在写坏/外部篡改时出现）：清掉它，继续按 LS 迁移
    try { await opfStoreDeleteRecord('kv', k); } catch (e) {}
  }
  if (raw == null) return { key: k, status: 'none' };
  var val;
  try { val = JSON.parse(raw); }
  catch (e) {
    // 旧数据本身就坏了：保留旧键（不删、不覆盖），记日志，不阻塞其他键
    opfErr('opfStore migrate: 旧键 JSON 已损坏，保留旧键不迁移', k, e);
    return { key: k, status: 'corrupt' };
  }
  try { await opfStorePutRecord('kv', { key: k, json: raw, savedAt: Date.now() }); }
  catch (e) { opfErr('opfStore migrate: 写入失败，保留旧键待下次重试', k, e); return { key: k, status: 'put-failed' }; }
  var back = null;
  try { back = await opfStoreGetRecord('kv', k); } catch (e) { back = null; }
  if (!back || back.json !== raw) {
    // 读回不一致说明这次写进去的东西不可信：清掉坏记录，旧键保留，下次重试
    try { await opfStoreDeleteRecord('kv', k); } catch (e) {}
    opfErr('opfStore migrate: 读回校验失败（json 与原始串不一致），已清掉坏记录并保留旧键', k);
    return { key: k, status: 'verify-failed' };
  }
  try {
    await opfStorePutRecord('meta', { key: 'migrate:' + k, json: JSON.stringify({ at: Date.now(), bytes: raw.length }), savedAt: Date.now() });
  } catch (e) { opfErr('opfStore migrate: 迁移标记写入失败（不影响数据）', k, e); }
  OPF_STORE.mem[k] = val;
  OPF_STORE.memRaw[k] = raw;
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); } catch (e) {}
  OPF_STORE.migrateInfo[k] = { at: Date.now(), bytes: raw.length };
  return { key: k, status: 'migrated' };
}
function opfStoreLogMigration(results) {
  var moved = 0; var kept = [];
  (results || []).forEach(function (r) {
    if (!r) return;
    if (r.status === 'migrated') moved++;
    else if (r.status !== 'none' && r.status !== 'already') kept.push(r.key);
  });
  if (moved) opfLog('本地大键已迁入 IndexedDB：' + moved + ' 个，旧 localStorage 键已删除释放配额');
  if (kept.length) opfLog('以下大键本轮未迁移（旧键保留，下次启动重试）：' + kept.join(', '));
}

// ---------------- 降级 ----------------
function opfStoreDegrade(e) {
  OPF_STORE.mode = 'ls';
  OPF_STORE.ready = true;
  OPF_STORE.db = null;
  opfErr('opfStore: IndexedDB 不可用或打开失败，降级 localStorage（旧键一个不删）', e);
  if (!OPF_STORE.degradeNotified) {
    OPF_STORE.degradeNotified = true;
    toast('本地存储升级未生效（IndexedDB 不可用或打开超时），已回退到浏览器本地存储：数据照旧保存，旧键不会被删除。', 'warning');
  }
}

// ---------------- 初始化（自带防重入） ----------------
async function opfStoreInitRun() {
  if (OPF_STORE.mode === 'ls') { OPF_STORE.ready = true; return []; }
  var db = null;
  try { db = await opfStoreOpenDb(); }
  catch (e) { opfStoreDegrade(e); return []; }
  OPF_STORE.db = db;
  await opfStoreHydrate();
  var keys = OPF_STORE.managedKeys.slice();
  var results = [];
  for (var i = 0; i < keys.length; i++) results.push(await opfStoreMigrateOne(keys[i]));
  OPF_STORE.ready = true;
  opfStoreLogMigration(results);
  return results;
}
// 并发调用共享同一个 promise（防重入）；完成后清空，方便「扩键后再次 init」重新扫一遍
function opfStoreInit() {
  if (OPF_STORE.initPromise) return OPF_STORE.initPromise;
  var p = opfStoreInitRun().catch(function (e) {
    opfErr('opfStore init failed', e);
    if (!OPF_STORE.ready) opfStoreDegrade(e);
  });
  OPF_STORE.initPromise = p;
  p.then(function () { if (OPF_STORE.initPromise === p) OPF_STORE.initPromise = null; },
         function () { if (OPF_STORE.initPromise === p) OPF_STORE.initPromise = null; });
  return p;
}

// ---------------- 同步镜像读写 + 异步落盘 ----------------
function opfStoreRejectNotReady(k) {
  var n = OPF_STORE.notReady[k] || 0;
  if (!n) opfErr('opfStore: 初始化完成前拒绝写入受管键（旧数据未被覆盖）', k);
  OPF_STORE.notReady[k] = n + 1;
}
function opfStoreGet(k) {
  // 降级或未就绪时保持老语义（直接读 localStorage），保证旧数据在新代码跑到一半时也读得到
  if (!opfStoreReady() || OPF_STORE.mode === 'ls') return lsRawGet(k);
  if (!Object.prototype.hasOwnProperty.call(OPF_STORE.mem, k)) {
    // 该键还没迁进来（读回校验失败/写入失败时旧键被特意保留）：旧数据仍然可用，
    // 不能让用户在这个窗口里看到「库空了」。
    var legacy = lsRawGet(k);
    if (legacy != null) return legacy;
    return null;
  }
  var v = OPF_STORE.mem[k];
  if (v == null) return null;
  // 老的 lsGet 每次都返回新 parse 出来的对象；镜像同样给副本，避免调用方改到内存镜像
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
}
function opfStoreSet(k, v) {
  if (opfStoreReady() && OPF_STORE.mode === 'ls') return lsRawSet(k, v);
  if (!opfStoreReady()) { opfStoreRejectNotReady(k); return false; }
  var raw;
  try { raw = JSON.stringify(v); }
  catch (e) { lsSetFailed(k, e); return false; }
  if (raw.length > OPF_STORE_MEM_GUARD) {
    opfErr('opfStore: 受管键超过内存保护阈值（' + Math.round(raw.length / 1048576) + 'MB / ' + Math.round(OPF_STORE_MEM_GUARD / 1048576) + 'MB），仍会尝试写入', k);
  }
  OPF_STORE.mem[k] = v;
  OPF_STORE.memRaw[k] = raw;
  opfStoreFlush(k);
  return true;
}
function opfStoreDel(k) {
  if (opfStoreIsManaged(k)) {
    delete OPF_STORE.mem[k];
    delete OPF_STORE.memRaw[k];
    delete OPF_STORE.dirty[k];
    if (OPF_STORE.writing[k]) {
      // 在途写落完再删，否则删完又被补写回来
      OPF_STORE.pendingDel[k] = true;
    } else if (opfStoreReady() && OPF_STORE.mode === 'idb' && OPF_STORE.db) {
      opfStoreDeleteRecord('kv', k).catch(function (e) { opfErr('opfStore del', k, e); });
    }
  }
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); } catch (e) {}
  return true;
}
// 同一 key 的在途写合并：有在途事务时只标脏，oncomplete 后补写最新 mem
function opfStoreFlush(k) {
  if (!opfStoreReady() || OPF_STORE.mode !== 'idb' || !OPF_STORE.db) return;
  if (OPF_STORE.writing[k]) { OPF_STORE.dirty[k] = true; return; }
  var raw = OPF_STORE.memRaw[k];
  if (typeof raw !== 'string') return;
  OPF_STORE.writing[k] = true;
  opfStorePutRecord('kv', { key: k, json: raw, savedAt: Date.now() }).then(function () {
    OPF_STORE.writing[k] = false;
    // 后台又写成功了：和 lsSet 一致，撤销攒着的失败提示
    if (__lsWarn.pending) {
      if (__lsWarn.timer) { clearTimeout(__lsWarn.timer); __lsWarn.timer = null; }
      __lsWarn.pending = 0;
    }
    if (OPF_STORE.pendingDel[k]) {
      OPF_STORE.pendingDel[k] = false;
      opfStoreDeleteRecord('kv', k).catch(function (e) { opfErr('opfStore del after write', k, e); });
    } else if (OPF_STORE.dirty[k]) {
      OPF_STORE.dirty[k] = false;
      opfStoreFlush(k);
    }
  }, function (err) {
    OPF_STORE.writing[k] = false;
    OPF_STORE.dirty[k] = false;
    // 后台写失败不能静默：走 P1-② 的同一条 20s 节流告警
    lsSetFailed(k, err);
  });
}
