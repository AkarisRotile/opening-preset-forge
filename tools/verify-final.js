'use strict';
// 最终验证：从交付的 index.js 中提取真实分类函数，对 (3)/(6) 两本书跑分类
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DIR = path.resolve(__dirname, '..');

const src = fs.readFileSync(path.join(DIR, '开局预设生成器', 'index.js'), 'utf8');

function extractFunc(src, name) {
  const start = src.indexOf('function ' + name);
  if (start < 0) throw new Error('function not found: ' + name);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(start, i + 1);
}

const fns = ['dlcKind', 'wpkCategory', 'leadingTags', 'wpkRegion'].map(n => extractFunc(src, n));
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fns.join('\n'), sandbox);
const { dlcKind, wpkCategory, wpkRegion } = sandbox;

const load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const toArr = e => Array.isArray(e) ? e : Object.values(e);

function analyze(file, label) {
  const es = toArr(load(path.join(DIR, file)).entries);
  const cnt = {};
  const other = [];
  es.forEach(e => {
    const c = wpkCategory(e);
    cnt[c] = (cnt[c] || 0) + 1;
    if (c === '其他') other.push(e.comment);
  });
  console.log('== ' + label + ' (' + es.length + ' 条) ==');
  Object.keys(cnt).sort((a, b) => a.localeCompare(b, 'zh')).forEach(c => console.log('  ', c + ':', cnt[c]));
  console.log('  其他:', other.length ? other : '无');
  return { es, cnt };
}

const r6 = analyze('命定之诗与黄昏之歌v4.3 (6).json', 'v4.3 (6)');
const r3 = analyze('命定之诗与黄昏之歌v4.3 (3).json', 'v4.3 (3)');

// 地区索引抽样（(6)）
console.log('\n== (6) 地区·地理二级索引抽样 ==');
const regs = {};
r6.es.forEach(e => {
  if (wpkCategory(e) !== '地区·地理') return;
  const r = wpkRegion(e.comment || '') || '未分组';
  (regs[r] = regs[r] || []).push(e.comment);
});
Object.keys(regs).sort((a, b) => a.localeCompare(b, 'zh')).forEach(r => console.log('  [' + r + '] ×' + regs[r].length));

// 导览开关抽样
console.log('\n== (6) 导览开关抽样 ==');
r6.es.filter(e => wpkCategory(e) === '导览开关').slice(0, 8).forEach(e => console.log('  ', e.comment));

// 断言
const assert = (cond, msg) => { if (!cond) { console.error('FAIL: ' + msg); process.exitCode = 1; } else console.log('PASS: ' + msg); };
assert(r6.cnt['其他'] === undefined, '(6) 其他=0');
assert(r6.cnt['DLC扩展'] === 51 && r6.cnt['DLC事件'] === 15, '(6) DLC扩展51/DLC事件15');
assert(r6.cnt['地区·地理'] === 283, '(6) 地区·地理=283');
assert(r6.cnt['节庆'] === 15, '(6) 节庆=15');
assert(r3.cnt['其他'] === undefined, '(3) 回归：其他=0');
assert(r3.cnt['DLC扩展'] === 37, '(3) 回归：DLC扩展=37');
console.log('\nDONE');
