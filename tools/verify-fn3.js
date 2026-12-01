'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..');
const oldSrc = fs.readFileSync(path.join(DIR,'tools','index-v150.js'),'utf8').replace(/\r\n/g,'\n');
const newSrc = fs.readFileSync(path.join(DIR,'开局预设生成器','index.js'),'utf8').replace(/\r\n/g,'\n');

function grabLines(src, name){
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (new RegExp('^(async )?function ' + name + '\\(').test(lines[i])) { start = i; break; }
    if (new RegExp('^(async )?function ' + name + '\\s*\\(').test(lines[i])) { start = i; break; }
  }
  if (start < 0) return null;
  const out = [lines[start]];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^(async )?function |^var [A-Za-z_$][\w$]*\s*=/.test(lines[i])) break; // 下一个顶层声明
    out.push(lines[i]);
  }
  return out.join('\n');
}
const norm = s => (s || '').replace(/\s+/g, ' ').trim();

const names = ['extractJson','renderRunButtons','runAll','runOne','callModel','runQuick','runFrom','refinePhase','suggestPhaseDirections','runCompliance','renderMetaStatus','buildSystemContent','buildUser0','phasePrompt','handleModelReply','balancedJson','validatePreset','buildExportDoc','downloadPreset','copyPreset','runFlow','renderJsonOut','macroFill','collectCardText'];
names.forEach(f => {
  const o = grabLines(oldSrc, f), n = grabLines(newSrc, f);
  if (o === null && n === null) { console.log(f, ': 两侧都无'); return; }
  if (o === null) { console.log(f, ': 仅新版有'); return; }
  if (n === null) { console.log(f, ': 仅旧版有'); return; }
  console.log(f, ':', norm(o) === norm(n) ? '一致' : '✎ 有改动');
});
console.log('\n--- extractJson 差异（若有）---');
{
  const o = norm(grabLines(oldSrc,'extractJson')), n = norm(grabLines(newSrc,'extractJson'));
  if (o !== n) { let p=0; while(p<o.length&&p<n.length&&o[p]===n[p])p++; console.log('old@'+p+':', o.slice(Math.max(0,p-60), p+120)); console.log('new@'+p+':', n.slice(Math.max(0,p-60), p+120)); }
  else console.log('无差异');
}
