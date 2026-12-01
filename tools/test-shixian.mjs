// 与始弦聊天模块验收：ES 模块语义 + 纯函数（向量/记忆/世界书检索/提示词）+ 接线
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-shx-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { shxHash, shxCos, shxWbNorm, shxWbAdd, shxWbPick, shxWbText, shxFill, SHX_HTML, SHX_PERSONA, SHX_DEFAULTS, shxInit };\n', 'utf8');
// SHX_WB 是模块内 let，无法直接导出；用 getter 包一层
fs.appendFileSync(tmp, 'export function __wb(){ return SHX_WB; }\n');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');

console.log('\n===== 1. 向量工具 =====');
const h1 = m.shxHash('你好世界'), h2 = m.shxHash('你好世界'), h3 = m.shxHash('你好世界！');
console.log('  同文本同哈希: ' + (h1 === h2) + ' ｜ 不同文本不同哈希: ' + (h1 !== h3));
console.log('  余弦自相似=1: ' + (Math.abs(m.shxCos([1, 2, 3], [1, 2, 3]) - 1) < 1e-9));
console.log('  余弦正交=0: ' + (m.shxCos([1, 0], [0, 1]) === 0) + ' ｜ 长度不等=0: ' + (m.shxCos([1], [1, 2]) === 0));

console.log('\n===== 2. 面板世界书（与其它板块隔离）=====');
const raw = [
  { uid: 1, comment: '[本体][世界设定]登神长阶', key: ['登神', '长阶'], content: '凡人蜕变至高神祗的唯一通途……', constant: true },
  { uid: 2, comment: '[本体][势力][精灵王庭]艾尔文海姆', key: ['精灵', '艾尔文海姆'], content: '根心圣域，精灵王庭的首都……', constant: false },
  { uid: 3, comment: '[DLC][角色]梅林', key: ['梅林'], content: '花之魔术师……', constant: false }
];
const n = m.shxWbAdd(raw, 'file:test', 'test');
const wb = m.__wb();
console.log('  载入 ' + n + ' 条 ｜ 常驻自动勾选: ' + wb.entries.filter(e => e.constant && e.sel).length + ' 条');
console.log('  书籍登记: ' + JSON.stringify(wb.books));

console.log('\n===== 3. 全馆藏检索（常驻优先 + 关键词打分）=====');
[
  ['我想去精灵的城市看看', '应命中 艾尔文海姆'],
  ['登神需要什么条件', '应命中 登神长阶（常驻）'],
  ['梅林是谁', '应命中 梅林'],
  ['完全无关的一句话', '只应命中常驻']
].forEach(([q, expect]) => {
  const r = m.shxWbPick(q, 12000);
  console.log('  「' + q + '」→ ' + r.picked.map(p => (p.entry.comment || '').replace(/\[[^\]]*\]/g, '') + '(' + p.why + ')').join('、') + '   ｜ ' + expect);
});

console.log('\n===== 4. 提示词与宏替换（本面板专属 {{user}}）=====');
m.shxInit();
// 模拟面板设置
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } };
console.log('  shxFill 使用面板名: ' + m.shxFill('你好{{user}}，我是{{user}}的司书').slice(0, 40));
console.log('  SHX_PERSONA 含观察者定位: ' + /不是那个世界里的任何角色/.test(m.SHX_PERSONA) + ' ｜ 含全馆藏: ' + /全馆藏查询/.test(m.SHX_PERSONA));

console.log('\n===== 5. UI 接线 =====');
const ids = [...m.SHX_HTML.matchAll(/id="(opf-shx-[a-z0-9]+)"/g)].map(x => x[1]);
const used = [...new Set([...src.matchAll(/getEl\('(opf-shx-[a-z0-9]+)'\)/g)].map(x => x[1]))];
const orphan = used.filter(u => ids.indexOf(u) < 0);
console.log('  HTML 定义 ' + ids.length + ' 个 id ｜ 脚本引用 ' + used.length + ' 个 ｜ 孤儿: ' + (orphan.length ? orphan.join(',') : '无'));
const fns = ['shxDb', 'shxTx', 'shxPut', 'shxAll', 'shxDel', 'shxClearStore', 'shxCfg', 'shxSaveCfg', 'shxFetchModels', 'shxEmbedTexts',
  'shxEmbedCached', 'shxRetrieve', 'shxWbNorm', 'shxWbAdd', 'shxWbImportFile', 'shxWbUseActive', 'shxWbPick', 'shxWbText',
  'shxInit', 'shxFill', 'shxRecent', 'shxBuildSystem', 'shxBuildMemoryBlock', 'shxRenderMsgs', 'shxSend', 'shxCompress',
  'shxRenderMem', 'shxLoadHistory', 'shxExport', 'shxClearAll', 'renderShxWb', 'shxRenderBooks', 'shxSyncCfgFromUi',
  'shxLoadCfgToUi', 'bindShxPage', 'shxPickFile'];
const miss = fns.filter(f => !new RegExp('function ' + f + '\\s*\\(').test(src) && !new RegExp('async function ' + f + '\\s*\\(').test(src));
console.log('  函数定义: ' + (fns.length - miss.length) + '/' + fns.length + (miss.length ? '  缺: ' + miss.join(',') : '  ✓'));

fs.unlinkSync(tmp);
process.exit(0);
