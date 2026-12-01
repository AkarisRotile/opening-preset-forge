// ③ 二创角色「可选结构维度」回归：
//   · 8 个维度，勾中才注入对应分段提示词、并作为最终 YAML 额外字段；
//   · 不勾 = 与从前完全等价（提示词为空、YAML 模板原样）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const base = fs.readFileSync('开局预设生成器/src/10-base.js', 'utf8');
const char = fs.readFileSync('开局预设生成器/src/50-char.js', 'utf8');
const src = base + '\n' + char;
const tmp = path.join(os.tmpdir(), 'opf-char-mod-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { CHAR_MODULES, CHAR_YAML_SPEC, charModulePrompt, charYamlSpecWithModules, charModulesOn };\n', 'utf8');

const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
globalThis.document = { readyState: 'loading', addEventListener() {}, getElementById: () => null };
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' } };
const S = {};
const ctx = { extensionSettings: { openingPresetForge: S }, saveSettingsDebounced() {}, getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' }) };
globalThis.SillyTavern = { getContext: () => ctx };

const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');

let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('\n===== 1. 维度清单（8 个，id 唯一，字段齐全）=====');
ok(m.CHAR_MODULES.length === 8, '共 8 个维度', m.CHAR_MODULES.map(x => x.id).join(','));
const ids = m.CHAR_MODULES.map(x => x.id);
ok(new Set(ids).size === 8, 'id 不重复');
ok(m.CHAR_MODULES.every(x => x.seg === 'mind' || x.seg === 'story'), 'seg 只落 mind/story 两段');
ok(m.CHAR_MODULES.every(x => x.prompt && x.prompt.length > 20), '每条都有注入提示词');
ok(m.CHAR_MODULES.every(x => x.yamlField && x.yamlField.length > 3), '每条都有 YAML 字段');
ok(['alignment', 'goals', 'drives'].every(x => ids.indexOf(x) >= 0), '用户点名的 阵营/目标/驱动力 都在');

console.log('\n===== 2. 不勾 = 与从前等价 =====');
S.charModules = [];
ok(m.charModulesOn().length === 0, '默认不勾');
ok(m.charModulePrompt('mind') === '' && m.charModulePrompt('story') === '' && m.charModulePrompt('look') === '', '提示词为空（不注入任何维度）');
ok(m.charYamlSpecWithModules() === m.CHAR_YAML_SPEC, 'YAML 模板原样不变');

console.log('\n===== 3. 勾中后按段注入 =====');
S.charModules = ['alignment', 'goals'];
const mind = m.charModulePrompt('mind'), story = m.charModulePrompt('story');
ok(/阵营/.test(mind) && !/目标/.test(mind), '性格段只注入 阵营（不掺目标）');
ok(/目标/.test(story) && !/阵营/.test(story), '背景段只注入 目标（不掺阵营）');
ok(m.charModulePrompt('look') === '', '外貌段（非 mind/story）不注入');

console.log('\n===== 4. YAML 模板按勾选插字段 =====');
const y1 = m.charYamlSpecWithModules();
ok(/  阵营:/.test(y1) && /  目标:/.test(y1), '阵营 + 目标 都进了模板');
ok(y1.indexOf('  阵营:') < y1.indexOf('  喜好:'), '阵营字段插在「喜好」之前');
ok(y1.indexOf('  目标:') < y1.indexOf('  关系锚点:'), '目标字段插在「关系锚点」之前');
S.charModules = ['alignment', 'drives', 'values', 'fears'];
const y2 = m.charYamlSpecWithModules();
ok(['阵营', '驱动力', '价值观', '恐惧'].every(t => y2.indexOf(t) >= 0), '四个 mind 维度都进了模板');
ok(y2.indexOf('  关系锚点:') === y1.indexOf('  关系锚点:') || y2.indexOf('  目标:') < 0, 'story 维度未勾时，目标字段不再出现');

console.log('');
console.log(bad === 0 ? '✓ 全部通过' : '✗ 失败 ' + bad + ' 处');
fs.unlinkSync(tmp);
process.exit(bad ? 1 : 0);
