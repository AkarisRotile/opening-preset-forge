'use strict';
// 核对：开局预设生成流程相关代码 在 v1.5.0(2d10ee7) → 当前 之间是否被改动
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..');
const OLD = path.join(DIR, 'tools', 'index-v150.js');
const NEW = path.join(DIR, '开局预设生成器', 'index.js');
if (!fs.existsSync(OLD)) { console.log('缺少旧版文件 index-v150.js'); process.exit(1); }

function extractTop(src, name, kind) {
  // kind: 'var' | 'function'
  const re = kind === 'var' ? new RegExp('^var ' + name + '\\s*=', 'm') : new RegExp('^function ' + name + '\\s*\\(', 'm');
  const m = src.match(re);
  if (!m) return null;
  let start = src.lastIndexOf('\n', m.index) + 1;
  let i = m.index;
  if (kind === 'function') {
    let depth = 0;
    for (i = src.indexOf('{', m.index); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (!depth) break; }
    }
    return src.slice(start, i + 1);
  }
  // var: 到行尾（多数是单行字面量）
  let end = src.indexOf('\n', m.index);
  return src.slice(start, end < 0 ? src.length : end);
}

const oldSrc = fs.readFileSync(OLD, 'utf8').replace(/\r\n/g, '\n');
const newSrc = fs.readFileSync(NEW, 'utf8').replace(/\r\n/g, '\n');
const FUNCS = ['buildSystemContent','buildUser0','phasePrompt','systemCtxBudgetOk','callModel','runOne','runAll','runQuick','handleModelReply','balancedJson','extractJson','validatePreset','presetNameValue','buildExportDoc','safeName','tsName','downloadPreset','copyPreset','renderSteps','renderMetaStatus','renderRunButtons','runFlow','runFrom','renderJsonOut','refinePhase','suggestPhaseDirections','renderPhaseChips','addWorkflowUI','runCompliance','maybeAutoCompliance','normalizeRarityTree','rarityCanon','addComplianceToggle','macroFill','collectCardText'];
const VARS = ['PAYLOAD','WORLD_RULES','SPEC_PROMPT','COMPLIANCE_SPEC','PHASES','DEFAULT_SETTINGS'];
console.log('== 函数级比对（v1.5.0 → 当前，忽略行尾差异）==');
let same = 0, diff = 0, neither = 0, onlyOld = 0, onlyNew = 0;
FUNCS.forEach(f => {
  const o = extractTop(oldSrc, f, 'function');
  const n = extractTop(newSrc, f, 'function');
  if (!o && !n) { neither++; console.log('  [两侧都无]', f); return; }
  if (!o) { onlyNew++; console.log('  [仅新版有]', f); return; }
  if (!n) { onlyOld++; console.log('  [仅旧版有]', f); return; }
  if (o === n) { same++; }
  else { diff++; console.log('  ✎ 有改动:', f); }
});
VARS.forEach(v => {
  const o = extractTop(oldSrc, v, 'var');
  const n = extractTop(newSrc, v, 'var');
  if (!o && !n) { neither++; console.log('  [两侧都无]', v); return; }
  if (!o) { onlyNew++; console.log('  [仅新版有]', v); return; }
  if (!n) { onlyOld++; console.log('  [仅旧版有]', v); return; }
  if (o === n) { same++; }
  else { diff++; console.log('  ✎ 有改动:', v); }
});
console.log('\n未改动:', same, ' 有改动:', diff, ' 两侧都无:', neither, ' 仅旧版:', onlyOld, ' 仅新版:', onlyNew);
