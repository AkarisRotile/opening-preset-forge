'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..');
const oldSrc = fs.readFileSync(path.join(DIR,'tools','index-v150.js'),'utf8').replace(/\r\n/g,'\n');
const newSrc = fs.readFileSync(path.join(DIR,'开局预设生成器','index.js'),'utf8').replace(/\r\n/g,'\n');
function grab(src, name){
  // 支持 async function 与行首或行中出现的 function 声明
  const m = src.match(new RegExp('(?:^|\\n)(async\\s+)?function\\s+' + name + '\\s*\\(', 'm'));
  if (!m) return null;
  const fIdx = m.index + m[0].length - 1 - (name.length) - 'function '.length - (m[1]?6:0);
  const brace = src.indexOf('{', m.index);
  let depth = 0, i = brace;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(brace, i + 1);
}
const check = ['extractJson','runAll','runOne','callModel','runQuick','runFrom','refinePhase','suggestPhaseDirections','runCompliance','renderMetaStatus'];
check.forEach(f => {
  const o = grab(oldSrc, f), n = grab(newSrc, f);
  if (o === null || n === null) { console.log(f, '一侧缺失'); return; }
  console.log(f, o === n ? '一致' : '有改动');
});
console.log('\n--- extractJson 差异 ---');
const o = grab(oldSrc, 'extractJson'), n = grab(newSrc, 'extractJson');
if (o !== n) {
  const ol = o.split('\n'), nl = n.split('\n');
  for (let i = 0; i < Math.max(ol.length, nl.length); i++) {
    if ((ol[i]||'') !== (nl[i]||'')) { console.log('old:', (ol[i]||'').slice(0,120)); console.log('new:', (nl[i]||'').slice(0,120)); }
  }
}
console.log('\n--- renderRunButtons 差异 ---');
const o2 = grab(oldSrc, 'renderRunButtons'), n2 = grab(newSrc, 'renderRunButtons');
if (o2 !== n2) {
  const ol = o2.split('\n'), nl = n2.split('\n');
  for (let i = 0; i < Math.max(ol.length, nl.length); i++) {
    if ((ol[i]||'') !== (nl[i]||'')) { console.log('old:', (ol[i]||'').slice(0,120)); console.log('new:', (nl[i]||'').slice(0,120)); }
  }
}
