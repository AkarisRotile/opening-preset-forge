// tools/lib/harness.mjs — 统一测试基座
// 提供：浏览器桩（localStorage/document/window）、从 index.js 载入扩展并导出符号、
// 读源码文本。新测例优先用这里，不要再各自复制一份。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV_ROOT_DYNAMIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const DEV_ROOT = DEV_ROOT_DYNAMIC; // 动态定位仓库根（tools/lib 上两级），搬家不报错
// 布局探针：不能只看「开局预设生成器/manifest.json」是否存在——仓库布局下 run-tests
// 会建同名 junction 指回仓库根，existsSync 会透过联接误判。改用「是否有分发副本目录」
// 这个只在工作区布局才存在的实物来区分。
//   工作区布局：DEV_ROOT/开局预设生成器/{src,index.js,opening-preset-forge}
//   仓库布局：DEV_ROOT/{src,index.js}（无 opening-preset-forge，可能有指向自己的 junction）
export const IS_WORKSPACE_LAYOUT = fs.existsSync(
  path.join(DEV_ROOT, '开局预设生成器', 'opening-preset-forge', 'manifest.json')
);
// 仓库布局下 manifest.json 直接在根、没有「开局预设生成器」子目录，GEN_DIR 就是根本身
export const GEN_DIR = IS_WORKSPACE_LAYOUT
  ? path.join(DEV_ROOT, '开局预设生成器')
  : DEV_ROOT;
// 分发副本（zip 用的 opening-preset-forge/）只在工作区布局存在；仓库布局为 null。
export const DIST_DIR = IS_WORKSPACE_LAYOUT
  ? path.join(GEN_DIR, 'opening-preset-forge')
  : null;

function resolveGenFile(file) {
  const rel = file || 'index.js';
  return path.join(GEN_DIR, rel.replace(/^开局预设生成器[\\/]/, ''));
}

export function readExtensionSource(file) {
  return fs.readFileSync(resolveGenFile(file || '开局预设生成器/index.js'), 'utf8');
}

// 安装最小浏览器桩；返回 { nodes }（getElementById 可注入的节点表）
export function installBrowserStubs(nodes) {
  const store = nodes || {};
  globalThis.localStorage = {
    _d: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; },
    clear() { this._d = {}; }
  };
  const el = () => ({
    style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild() {}, insertBefore() {}, removeChild() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    innerHTML: '', textContent: '', id: '', className: '', value: '', checked: false,
    children: [], firstChild: null, parentNode: null
  });
  globalThis.document = {
    readyState: 'loading',
    addEventListener() {}, removeEventListener() {},
    createElement() { return el(); },
    createTextNode() { return el(); },
    getElementById(id) { return store[id] || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    head: { appendChild() {} },
    body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } }
  };
  globalThis.window = {
    location: { origin: 'http://127.0.0.1:8000' },
    addEventListener() {}, removeEventListener() {},
    matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }; },
    setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval
  };
  if (typeof globalThis.navigator === 'undefined') globalThis.navigator = { userAgent: 'opf-test' };
  return { nodes: store };
}

const temps = [];
// 从 index.js 载入扩展并导出指定顶层符号；脚本末尾调用 cleanupTemp()
export async function loadExtension(exportNames, opts) {
  opts = opts || {};
  const src = fs.readFileSync(resolveGenFile(opts.file || '开局预设生成器/index.js'), 'utf8');
  const tmp = path.join(os.tmpdir(), 'opf-harness-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.mjs');
  fs.writeFileSync(tmp, src + '\nexport { ' + exportNames.join(', ') + ' };\n', 'utf8');
  temps.push(tmp);
  return await import('file://' + tmp.replace(/\\/g, '/'));
}
export function cleanupTemp() {
  for (const t of temps.splice(0)) { try { fs.unlinkSync(t); } catch (e) {} }
}


// ---------------- IndexedDB 内存桩（P1-⑤ 统一存储层测例用） ----------------
// opts: { omitIndexedDB, failOpen, failPuts, openDelayMs, corruptKeys }
// 返回的 state 可直接改：state.failPuts = 1（下一次 put 失败）、
// state.corruptKeys.add(key)（该 key 的 get 读回被篡改）、state.delayMs 等。
// data: Map<storeName, Map<key, record>>，测例可以直接断言落库内容。
export function installIndexedDBStub(opts) {
  opts = opts || {};
  const state = {
    omitIndexedDB: !!opts.omitIndexedDB,
    failOpen: !!opts.failOpen,
    failPuts: Number(opts.failPuts) || 0,
    openDelayMs: Number(opts.openDelayMs) || 0,
    corruptKeys: new Set(opts.corruptKeys || []),
    dbs: new Map(),
    data: new Map(),
    opens: 0, puts: 0, gets: 0, deletes: 0
  };
  if (state.omitIndexedDB) {
    try { delete globalThis.indexedDB; } catch (e) {}
    return state;
  }
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  function storeData(name) {
    if (!state.data.has(name)) state.data.set(name, new Map());
    return state.data.get(name);
  }
  function makeTx(list, mode, keyPaths) {
    const tx = { mode, error: null, oncomplete: null, onerror: null, onabort: null, _pending: 0, _failed: false, _done: false };
    function finishCheck() {
      if (tx._done || tx._pending > 0) return;
      tx._done = true;
      queueMicrotask(function () {
        if (tx._failed) { if (typeof tx.onerror === 'function') tx.onerror({ target: tx }); }
        else if (typeof tx.oncomplete === 'function') tx.oncomplete({ target: tx });
      });
    }
    function request(fn) {
      const req = { onsuccess: null, onerror: null, result: undefined, error: null };
      tx._pending++;
      queueMicrotask(function () {
        try {
          req.result = fn();
          if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
        } catch (e) {
          tx._failed = true;
          if (!tx.error) tx.error = e;
          req.error = e;
          if (typeof req.onerror === 'function') req.onerror({ target: req });
        }
        tx._pending--;
        finishCheck();
      });
      return req;
    }
    function objectStore(name) {
      if (list.indexOf(name) < 0) { const e = new Error('NotFoundError: ' + name); e.name = 'NotFoundError'; throw e; }
      // keyPath 支持两种库：统一存储层用 { keyPath: 'key' }，造物工坊老库用 { keyPath: 'id' }
      const kp = (keyPaths && keyPaths[name]) || 'key';
      return {
        put(value) {
          return request(function () {
            if (state.failPuts > 0) {
              state.failPuts--;
              const e = new Error('QuotaExceededError: stub put failed');
              e.name = 'QuotaExceededError';
              e.code = 22;
              throw e;
            }
            state.puts++;
            const rec = clone(value);
            const recKey = rec[kp];
            storeData(name).set(recKey, rec);
            return recKey;
          });
        },
        get(key) {
          return request(function () {
            state.gets++;
            let rec = storeData(name).get(key);
            if (rec && state.corruptKeys.has(key)) rec = Object.assign({}, rec, { json: String(rec.json) + '~~corrupt' });
            return rec ? clone(rec) : undefined;
          });
        },
        delete(key) {
          return request(function () { state.deletes++; storeData(name).delete(key); return undefined; });
        },
        // getAll / clear：造物工坊（⑧）的老库按整表读，Commit ③ 的镜像迁移测例要用（P1-⑤）
        getAll() {
          return request(function () { return [...storeData(name).values()].map(clone); });
        },
        clear() {
          return request(function () { storeData(name).clear(); return undefined; });
        }
      };
    }
    tx.objectStore = objectStore;
    return tx;
  }
  function makeDb(name) {
    const db = {
      name: name, version: 1, _stores: [], _keyPaths: {},
      objectStoreNames: {
        contains(n) { return db._stores.indexOf(n) >= 0; },
        item(i) { return db._stores[i] || null; },
        get length() { return db._stores.length; }
      },
      createObjectStore(n, opts) {
        if (db._stores.indexOf(n) >= 0) { const e = new Error('ConstraintError'); e.name = 'ConstraintError'; throw e; }
        db._stores.push(n);
        db._keyPaths[n] = (opts && opts.keyPath) || 'key';
        storeData(n);
        return { name: n };
      },
      transaction(names, mode) {
        const list = Array.isArray(names) ? names.slice() : [names];
        return makeTx(list, mode || 'readonly', db._keyPaths);
      },
      close() {}
    };
    return db;
  }
  globalThis.indexedDB = {
    open(name, version) {
      state.opens++;
      const req = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: null, error: null };
      const proceed = function () {
        if (state.failOpen) {
          req.error = new Error('stub open failed');
          if (typeof req.onerror === 'function') req.onerror({ target: req });
          return;
        }
        let db = state.dbs.get(name);
        let upgrade = false;
        if (!db) { db = makeDb(name); state.dbs.set(name, db); upgrade = true; }
        req.result = db;
        if (upgrade && typeof req.onupgradeneeded === 'function') {
          try { req.onupgradeneeded({ target: req, oldVersion: 0, newVersion: version || 1 }); }
          catch (e) { req.error = e; if (typeof req.onerror === 'function') req.onerror({ target: req }); return; }
        }
        if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
      };
      if (state.openDelayMs > 0) setTimeout(proceed, state.openDelayMs);
      else queueMicrotask(proceed);
      return req;
    }
  };
  return state;
}

// 结果行小工具：返回 ok(cond, label)，最后用 report(rows) 汇总退出码
export function makeChecker() {
  const rows = [];
  const ok = (cond, label, extra) => {
    rows.push((cond ? '  ✓ ' : '  ✗ ') + label + (extra ? '：' + extra : ''));
    return cond;
  };
  ok.rows = rows;
  ok.report = function (title) {
    console.log(rows.join('\n'));
    const bad = rows.filter(r => r.startsWith('  ✗')).length;
    console.log('\n' + (bad ? '✗ ' + (title || '失败') + ' ' + bad + ' 项' : '✓ ' + (title || '全部通过')));
    return bad;
  };
  return ok;
}
