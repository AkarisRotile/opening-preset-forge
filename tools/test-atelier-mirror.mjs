// P1-⑤ Commit ③：安全废除 ⑧ 造物工坊的 localStorage 冗余镜像 openingPresetForge_atelierdraft_v1_store
// 核心判据：只有「镜像里的每一条都能在数据库里找到完全一致的对应记录」时才允许删旧键。
// 场景：
//  1) 数据库已有作品 + 镜像里有库里没有的条目 → 并入，一件都不丢；已有条目原封不动
//  2) 数据库为空 → 迁回（rescued），读回校验通过才删旧键；重复结算幂等
//  3) 写一半失败 → 旧键保留；下次启动按同一套比对把缺的补齐后才删（部分写入不回滚而是幂等补写）
//  4) 数据库里只有自动建的「未归档」→ 不算「已有数据」，照旧迁回
//  5) 同 id 但内容不同 → 冲突：保留备份、不覆盖数据库、给显式提示
//  6) 空镜像 / 坏 JSON 的边界处理
//  7) 降级路径（浏览器禁用 IDB）→ 内存态工作，不再写回 1MB，显式提示导出备份
//  8) 结构断言：boot 启动即结算、atelierdraft 两个键仍不在受管列表里
import fs from 'node:fs';
import { installBrowserStubs, installIndexedDBStub, loadExtension, cleanupTemp } from './lib/harness.mjs';

const EXPORTS = ['atlInit', 'atlLoad', 'atlStoreAll', 'atlStorePut', 'atlStoreClear', 'atlPutItem',
  'atlMirrorSettle', 'atlMirrorRaw', 'ATL_MEM', 'LS_ATL_KEY', 'LS_ATL_MIRROR_KEY', 'ST', 'OPF_STORE'];

let bad = 0, toasts = [];
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };
const rawOf = (key, val) => { const s = JSON.stringify(val); globalThis.localStorage.setItem(key, s); return s; };

async function fresh(opts) {
  installBrowserStubs();
  toasts = [];
  globalThis.toastr = {
    info() {}, success(m) { toasts.push({ type: 'success', msg: m }); },
    warning(m) { toasts.push({ type: 'warning', msg: m }); },
    error(m) { toasts.push({ type: 'error', msg: m }); }
  };
  globalThis.window.toastr = globalThis.toastr;
  const idb = installIndexedDBStub(opts || {});
  const m = await loadExtension(EXPORTS);
  return { m, idb };
}
const mirrorVal = (opts) => {
  opts = opts || {};
  return {
    spaces: opts.spaces || { s9: { id: 's9', name: '老工作区', open: true, order: 0, createdAt: 1 } },
    items: opts.items || { i9: { id: 'i9', spaceId: 's9', name: '老条目', kind: 'skill', yaml: '名称: 老条目\n品质: 稀有', sel: false, createdAt: 1, updatedAt: 1 } },
    meta: {}
  };
};

// ---------------------------------------------------------------- 1
console.log('\n===== 1. 数据库已有作品 + 镜像里有库里没有的条目：并入，一件都不丢 =====');
{
  const { m, idb } = await fresh();
  await m.atlStorePut('spaces', { id: 's1', name: '已有工作区', open: true, order: 0, createdAt: 1 });
  await m.atlStorePut('items', { id: 'i1', spaceId: 's1', name: '已有条目', kind: 'skill', yaml: '名称: 已有条目', sel: false, createdAt: 1, updatedAt: 1 });
  rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal());
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '补齐并逐一校验通过后才删旧键（释放配额）');
  ok(idb.data.get('items').get('i1').yaml === '名称: 已有条目', '数据库里已有的作品原封不动');
  ok(!!idb.data.get('items').get('i9') && idb.data.get('items').get('i9').yaml.indexOf('老条目') >= 0, '镜像里库里没有的条目被补写进数据库（不再当冗余删掉）');
  ok(!!idb.data.get('spaces').get('s9'), '镜像里的工作区也一起补进来');
  ok(m.ST.atl.items.length === 2 && m.ST.atl.items.some(i => i.name === '老条目'), '页面里两份作品都看得到');
  ok(toasts.some(t => t.type === 'success' && /并入工作区/.test(t.msg)), '给了一条明确的并入提示');
}

// ---------------------------------------------------------------- 2
console.log('\n===== 2. 数据库为空：迁回（rescued），读回校验通过才删旧键 =====');
{
  const { m, idb } = await fresh();
  rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal());
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '迁入并读回校验通过后才删旧键');
  ok(!!idb.data.get('items').get('i9') && !!idb.data.get('spaces').get('s9'), '条目与工作区都进了数据库');
  ok(m.ST.atl.spaces.some(s => s.name === '老工作区') && m.ST.atl.items.some(i => i.name === '老条目'), '页面直接看到迁回来的作品');
  ok(toasts.some(t => t.type === 'success' && /迁回工作区/.test(t.msg)), '给了一条明确的成功提示');
  const again = await m.atlMirrorSettle();
  ok(again === 'rescued' && globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '结算只做一次（boot 与 ⑧ 页共用同一个任务）');
}

// ---------------------------------------------------------------- 3
console.log('\n===== 3. 上次抢救只写了一半：下次启动补缺，绝不把旧键当冗余删 =====');
const TWO_ITEMS = {
  i1: { id: 'i1', spaceId: 's9', name: '条目甲', kind: 'skill', yaml: '名称: 条目甲', sel: false, createdAt: 1, updatedAt: 1 },
  i2: { id: 'i2', spaceId: 's9', name: '条目乙', kind: 'skill', yaml: '名称: 条目乙', sel: false, createdAt: 2, updatedAt: 2 }
};
{
  // 3a. 上次抢救写进去了工作区 + 条目甲，条目乙还没写就失败了 → 库里「非空」但旧键不能删
  const { m, idb } = await fresh();
  await m.atlStorePut('spaces', mirrorVal().spaces.s9);
  await m.atlStorePut('items', TWO_ITEMS.i1);
  rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal({ items: TWO_ITEMS }));
  await m.atlLoad();
  ok(!!idb.data.get('items').get('i2'), '下次启动把上次没写完的条目乙补进数据库');
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '补齐并逐一校验通过后才删旧键');
  ok(m.ST.atl.items.length === 2, '页面能看到全部条目（' + m.ST.atl.items.map(x => x.name).join('、') + '）');
}
{
  // 3b. 这次第一条就写失败：旧键保留；下次启动（同一份存储、新模块实例）补齐后才删
  const { m, idb } = await fresh({ failPuts: 1 });
  const raw = rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal({ items: TWO_ITEMS }));
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === raw, '写失败：旧备份原样保留（没丢、没删）');
  ok(toasts.some(t => t.type === 'error' && /原样保留/.test(t.msg)), '有显式失败提示（不静默）');
  ok(!idb.data.get('items').get('i1'), '这次一条都没写进库（失败后不假装成功）');
  const m2 = await loadExtension(EXPORTS);   // 模拟下一次启动：同一份 IndexedDB / localStorage
  await m2.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '下次启动补齐、全部校验通过后才删旧键');
  ok(!!idb.data.get('items').get('i1') && !!idb.data.get('items').get('i2'), '两条条目都补进数据库');
  ok(m2.ST.atl.items.length === 2, '页面能看到全部条目');
}

// ---------------------------------------------------------------- 4
console.log('\n===== 4. 数据库里只有自动建的「未归档」：不算已有数据，照旧迁回 =====');
{
  const { m, idb } = await fresh();
  await m.atlStorePut('spaces', { id: 'sp-default', name: '未归档', open: true, order: 0, createdAt: 1 });
  rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal());
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '默认工作区挡不住迁回：旧键仍被正确处理');
  ok(!!idb.data.get('items').get('i9'), '镜像里的条目被迁进数据库');
  ok(idb.data.get('spaces').get('sp-default').name === '未归档', '原来自动建的默认工作区保留');
}

// ---------------------------------------------------------------- 5
console.log('\n===== 5. 同 id 但内容不同：冲突 → 保留备份、不覆盖数据库 =====');
{
  const { m, idb } = await fresh();
  await m.atlStorePut('items', { id: 'i9', spaceId: 's9', name: '新版内容', kind: 'skill', yaml: '名称: 新版', sel: false, createdAt: 2, updatedAt: 2 });
  const raw = rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal());
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === raw, '有冲突时旧备份原样保留（不删）');
  ok(idb.data.get('items').get('i9').yaml === '名称: 新版', '数据库里的现有内容没被旧备份改写');
  ok(toasts.some(t => t.type === 'warning' && /对不上/.test(t.msg)), '给出「对不上、已保留备份」的提示');
  ok(m.ST.atl.items.some(i => i.name === '新版内容'), '页面照常读到数据库那份');
}

// ---------------------------------------------------------------- 6
console.log('\n===== 6. 边界：空镜像直接删 / 坏 JSON 保留 =====');
{
  const { m } = await fresh();
  rawOf(m.LS_ATL_MIRROR_KEY, { spaces: {}, items: {}, meta: {} });
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === null, '空镜像直接移除（不占配额）');
}
{
  const { m } = await fresh();
  const raw = '{"spaces":{"s9":' + 'x'.repeat(10);
  globalThis.localStorage.setItem(m.LS_ATL_MIRROR_KEY, raw);
  await m.atlLoad();
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === raw, '坏 JSON 的旧备份原样保留（不删、不猜）');
  ok(toasts.some(t => t.type === 'warning' && /读不出来/.test(t.msg)), '给出「读不出来，已保留」的提示');
}

// ---------------------------------------------------------------- 7
console.log('\n===== 7. 降级路径（IDB 不可用）：内存态工作，不再写回 localStorage =====');
{
  const { m } = await fresh({ omitIndexedDB: true });
  const raw = rawOf(m.LS_ATL_MIRROR_KEY, mirrorVal());
  await m.atlLoad();
  ok(m.ST.atl.items.some(i => i.name === '老条目'), '降级时仍能从旧备份读到作品（只读兜底）');
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === raw, '降级时不删、也不改写旧备份键');
  await m.atlPutItem({ id: 'inew', spaceId: 's9', name: '新条目', kind: 'skill', yaml: '名称: 新条目', sel: true, createdAt: 2, updatedAt: 2 });
  ok(globalThis.localStorage.getItem(m.LS_ATL_MIRROR_KEY) === raw, '保存新条目不再把整个工作区塞回 localStorage 镜像');
  ok(toasts.some(t => t.type === 'error' && /本页内存里/.test(t.msg) && /导出全部/.test(t.msg)), '显式提示：只在内存、会丢、请导出备份');
  ok(m.ST.atl.items.some(x => x.name === '新条目'), '本次会话内照常可编辑');
}

// ---------------------------------------------------------------- 8
console.log('\n===== 8. 结构：启动结算 + 两个 atelierdraft 键仍在 localStorage 这一侧 =====');
{
  const { m } = await fresh();
  const bootSrc = fs.readFileSync('开局预设生成器/src/99-boot.js', 'utf8');
  const atlSrc = fs.readFileSync('开局预设生成器/src/80-atelier.js', 'utf8');
  ok(/atlMirrorSettle\(\)/.test(bootSrc), '99-boot 启动即结算旧镜像（不等到用户打开 ⑧ 页）');
  ok(bootSrc.indexOf('await opfStoreInit()') < bootSrc.indexOf('atlMirrorSettle()'), '结算发生在统一存储层 init 之后');
  ok(atlSrc.indexOf('localStorage.setItem') < 0, '80-atelier 里没有直接写 localStorage 的镜像代码了');
  ok(/atlMirrorDiff\(/.test(atlSrc) && /kept-conflict/.test(atlSrc), '结算走「逐条比对 + 冲突保留」，不是「数据库非空就删」');
  ok(/localStorage.removeItem\(LS_ATL_MIRROR_KEY\)/.test(atlSrc), '只有结算路径会删这个旧键');
  const managed = m.OPF_STORE.managedKeys;
  ok(managed.indexOf('openingPresetForge_atelierdraft_v1_store') < 0, 'atelierdraft_v1_store 不进受管键列表（它是要被废除的旧镜像）');
  ok(managed.indexOf('openingPresetForge_atelierdraft_v1') < 0, 'atelierdraft_v1（编辑区草稿）也保持 localStorage 热路径');
  ok(m.LS_ATL_MIRROR_KEY === 'openingPresetForge_atelierdraft_v1_store', '旧镜像键名没变（老用户的那份还找得到）');
}

cleanupTemp();
console.log('\n' + (bad ? '✗ 造物工坊旧镜像回归失败 ' + bad + ' 项' : '✓ 造物工坊旧镜像回归全部通过'));
process.exit(bad ? 1 : 0);
