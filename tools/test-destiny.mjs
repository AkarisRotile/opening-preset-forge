// 静态验收：以 ES 模块语义加载扩展源码，跑基础 lint（20 个真实核心）+ EJS lint（2 个重型核心 + 反例夹具）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadWorldbook } from './lib/card-fixtures.mjs';

const SRC = '开局预设生成器/index.js';
const src = fs.readFileSync(SRC, 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-destiny-probe-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { destLint, destEjsLint, destEjsBraceDelta, destEjsTags, extractDestEntry, destSlotValue, DEST_SEGS, DEST_EJS_SEGS, DEST_SLOT_ORDER, DEST_SPEC, DEST_RULES, DEST_STANDARD, DEST_EJS_STANDARD };\n', 'utf8');
const mod = await import('file://' + tmp.replace(/\\/g, '/'));

console.log('ES 模块语义校验：通过');
console.log('基础分段 ' + mod.DEST_SEGS.length + ' 段 / 进阶 EJS 分段 ' + mod.DEST_EJS_SEGS.length + ' 段（开启后共 ' + (mod.DEST_SEGS.length + mod.DEST_EJS_SEGS.length) + ' 段）');
console.log('规范块体积：RULES ' + mod.DEST_RULES.length + ' / STANDARD ' + mod.DEST_STANDARD.length + ' / EJS_STANDARD ' + mod.DEST_EJS_STANDARD.length + ' / SPEC ' + mod.DEST_SPEC.length);

// ---------- 1. 基础 lint：20 个真实核心 ----------
const wb = loadWorldbook();   // 直接从 _gh/Destined-Poem-Card 的现行世界书清单合成
const cores = [];
for (const k of Object.keys(wb.entries)) {
  const e = wb.entries[k];
  if (!e || !e.content || !/命定系统/.test(e.comment || '')) continue;
  if (!/(核心|灵|读姬|先祖|类脑娘|观光者|阿比盖尔|茶茶|lily|九十九夜梦)/i.test(e.comment)) continue;
  if ((e.content || '').length < 500) continue;
  cores.push({ name: e.comment.replace(/^\[本体\]\[命定系统\]/, ''), content: e.content });
}
let structuralTotal = 0;
console.log('\n===== 基础 lint（20 个真实核心）=====');
for (const c of cores) {
  const w = mod.destLint(c.content);
  const structural = w.filter(x => !/重名/.test(x));
  structuralTotal += structural.length;
  console.log('  ' + c.name.padEnd(24) + String(c.content.length).padStart(6) + ' 字符  警告 ' + String(w.length).padStart(2) + '（结构性 ' + structural.length + '）' + (structural.length === 0 ? '  ✓ 通过标准骨架' : ''));
}
console.log('  结构性警告合计 ' + structuralTotal + ' 条（梅林核心为 0 条，是干净范本）');

// ---------- 2. EJS lint：2 个重型核心 ----------
console.log('\n===== EJS lint（2 个重型核心）=====');
const heavy = ['344222__[本体][命定系统]艾莉亚核心(by_那什么阿法).txt', '951741__[本体][命定系统]读者核心(Angtuck).txt'];
for (const f of heavy) {
  const s = fs.readFileSync('tools/dump-命运/' + f, 'utf8');
  const w = mod.destEjsLint(s);
  console.log('  ' + f.replace(/^\d+__\[本体\]\[命定系统\]/, '').replace(/\.txt$/, '').padEnd(24) + String(s.length).padStart(6) + ' 字符  EJS 警告 ' + w.length + ' 条');
  w.forEach(x => console.log('      · ' + x));
}

// ---------- 3. EJS lint 反例夹具 ----------
console.log('\n===== EJS lint 反例夹具（应全部命中）=====');
const fixtures = [
  ['缺块作用域+缺守卫', '<他者之眼>\n<%_ if (x) { _%>\n正文\n<%_ } _%>\n</他者之眼>', /块作用域|身份守卫/],
  ['块配对不平衡', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<{{getvar::系统名}}>\n正文\n</{{getvar::系统名}}>\n<%_ } _%>', /花括号未配对/],
  ['包裹标签漏闭合', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n{{setvar::系统名::命定之诗}}\n<%_ if (a) { _%>\n<命定之诗>\n</命定之诗>\n<%_ } else { _%>\n<命定之诗>\n<%_ } _%>\n<%_ } _%>\n<%_ } _%>', /开闭数量不等/],
  ['setMessageVar 缺 scope', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<%_ setMessageVar(\'stat_data.命运点数\', 1); _%>\n<{{getvar::系统名}}>\n</{{getvar::系统名}}>\n<%_ } _%>\n<%_ } _%>', /scope/],
  ['越界调用', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<%_ const r = await fetch(\'http://x\'); localStorage.setItem(\'a\',1); _%>\n<{{getvar::系统名}}>\n</{{getvar::系统名}}>\n<%_ } _%>\n<%_ } _%>', /越界调用/],
  ['数值无 isFinite 守卫', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<%_ let n = Number(getMessageVar(\'stat_data.命运点数\')); _%>\n<{{getvar::系统名}}>\n</{{getvar::系统名}}>\n<%_ } _%>\n<%_ } _%>', /Number\.isFinite/],
  ['正则无 try', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<%_ const re = new RegExp(cfg.pattern); _%>\n<{{getvar::系统名}}>\n</{{getvar::系统名}}>\n<%_ } _%>\n<%_ } _%>', /try\/catch/],
  ['缺 <{{getvar::系统名}}>', '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<命定之诗>\n正文\n</命定之诗>\n<%_ } _%>\n<%_ } _%>', /getvar::系统名/]
];
let pass = 0;
for (const [label, code, expect] of fixtures) {
  const w = mod.destEjsLint(code);
  const hit = w.some(x => expect.test(x));
  if (hit) pass++;
  console.log((hit ? '  OK   ' : '  FAIL ') + label.padEnd(22) + (hit ? '' : ' 预期匹配 ' + expect + '，实得：' + JSON.stringify(w)));
}
console.log('  反例命中 ' + pass + '/' + fixtures.length);

// ---------- 4. 干净夹具（不应误报）----------
const clean = '<%_ { _%>\n<%_ if (getvar(\'系统核心\') === \'X\') { _%>\n<%_\nconst _xRel = getMessageVar(\'stat_data.关系列表\', { defaults: {} }) || {};\nconst _xRaw = String(getLocalVar(\'x_text\') || \'\');\nconst _xText = _xRaw.replace(/[\\r\\n<>]/g, \' \').replace(/\\s+/g, \' \').trim().slice(0, 80);\nlet _xFp = Number(getMessageVar(\'stat_data.命运点数\', { defaults: 0 }));\nif (!Number.isFinite(_xFp) || _xFp < 0) _xFp = 0;\nsetMessageVar(\'stat_data.命运点数\', _xFp, { scope: \'message\' });\n_%>\n<{{getvar::系统名}}>\n  自定义: <%- _xText %>\n</{{getvar::系统名}}>\n<%_ } _%>\n<%_ } _%>';
const cw = mod.destEjsLint(clean);
console.log('\n干净夹具（合规 EJS）：警告 ' + cw.length + ' 条' + (cw.length ? ' → ' + JSON.stringify(cw) : '  ✓ 无误报'));

fs.unlinkSync(tmp);
