'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..');
const oldSrc = fs.readFileSync(path.join(DIR,'tools','index-v150.js'),'utf8').replace(/\r\n/g,'\n');
const newSrc = fs.readFileSync(path.join(DIR,'开局预设生成器','index.js'),'utf8').replace(/\r\n/g,'\n');

function grab(src, name){
  const idx = src.indexOf('function ' + name + '(');
  if (idx < 0) return null;
  const brace = src.indexOf('{', idx);
  if (brace < 0) return null;
  let depth = 0, i = brace;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(brace, i + 1);
}
const norm = s => (s || '').replace(/\s+/g, ' ').trim();

const names = ['extractJson','renderRunButtons','runAll','runOne','callModel','runQuick','runFrom','refinePhase','suggestPhaseDirections','runCompliance','renderMetaStatus','buildSystemContent','phasePrompt','validatePreset'];
names.forEach(f => {
  const o = grab(oldSrc, f), n = grab(newSrc, f);
  if (o === null && n === null) { console.log(f, ': 两侧都无'); return; }
  if (o === null) { console.log(f, ': 仅新版有'); return; }
  if (n === null) { console.log(f, ': 仅旧版有'); return; }
  console.log(f, ':', norm(o) === norm(n) ? '一致（忽略空白差异）' : '✎ 有改动');
});
console.log('\n--- extractJson 差异（若有）---');
{
  const o = norm(grab(oldSrc, 'extractJson')), n = norm(grab(newSrc, 'extractJson'));
  if (o !== n) { console.log('old:', o.slice(0, 400)); console.log('new:', n.slice(0, 400)); }
}
