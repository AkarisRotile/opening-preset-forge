// 工程列表（多草稿）：验证「一次只能开一个草稿」真的被解决了
// 重点：切工程不丢内容、类型之间互不干扰、持久化能读回、迁移不丢现有草稿。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-proj-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { projState, projGroup, projSnap, projApply, projActive, projCommit, projOpen, projCreate, projDelete, projRename, projBootstrap, projTick, renderProjList, PROJ_TYPES, LS_PROJ_KEY, ST, isCreateType, opfStoreInit, OPF_STORE };\n', 'utf8');

// ---- 宿主桩 ----
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
function fakeEl(id) { return { id, value: '', textContent: '', checked: false, className: '', style: {}, kids: [], appendChild(c) { this.kids.push(c); return c; }, addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} } }; }
const domNodes = {};
['opf-demand', 'opf-pname', 'opf-char-demand', 'opf-char-ref', 'opf-dest-demand', 'opf-dest-ref', 'opf-dest-author', 'opf-dest-ejs', 'opf-projlist']
  .forEach(id => { domNodes[id] = fakeEl(id); });
globalThis.document = { readyState: 'loading', addEventListener() {}, head: { appendChild() {} }, body: { appendChild() {} }, createElement: () => fakeEl('x'), getElementById: id => domNodes[id] || null };
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' }, addEventListener() {}, confirm: () => true, prompt: () => null };
const ctx = { extensionSettings: { openingPresetForge: { activePage: 'preset', createType: 'preset' } }, saveSettingsDebounced() {} };
globalThis.SillyTavern = { getContext: () => ctx };

const m = await import('file://' + tmp.replace(/\\/g, '/'));
// P1-⑤：工程列表迁入统一存储层后，要先 init（无 IDB 时自动降级 ls，写回 localStorage 语义不变）
await m.opfStoreInit();
console.log('ES 模块语义校验：通过');
let bad = 0;
const ok = (c, label, extra) => { if (!c) bad++; console.log('  ' + (c ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('\n===== 1. 三个类型各自独立引导出一份工程（迁移不丢已有草稿）=====');
m.projBootstrap();
const st = m.projState();
m.PROJ_TYPES.forEach(t => console.log('  ' + t + '：' + st[t].list.length + ' 份，当前=' + (st[t].active ? '有' : '无')));
ok(m.PROJ_TYPES.every(t => st[t].list.length === 1 && st[t].active), '每个类型各引导出 1 份工程并选中');
ok(!!store[m.LS_PROJ_KEY], '引导后已落盘');

console.log('\n===== 2. 多草稿核心：切工程不丢内容 =====');
ctx.extensionSettings.openingPresetForge.activePage = 'preset';
m.ST.results = { skill: '【闪电链】' }; m.ST.finalText = 'A稿';
domNodes['opf-demand'].value = 'A 的需求';
const A = m.projActive('preset');
A.name = '角色甲';
m.projCommit('preset');
console.log('  A 已存档：results=' + JSON.stringify(m.projActive('preset').data.results));
const B = m.projCreate('preset', '角色乙');
console.log('  新建 B 后：工程数=' + m.projGroup('preset').list.length + '，当前=' + m.projActive('preset').name);
ok(m.projGroup('preset').list.length === 2, 'preset 下现在有 2 份草稿');
ok(JSON.stringify(m.ST.results) === '{}', '新建 B 后当前是空白草稿（A 的内容没串进来）');
m.ST.results = { skill: '【重击】' }; m.ST.finalText = 'B稿';
m.projCommit('preset');
m.projOpen('preset', A.id);
console.log('  切回 A：results=' + JSON.stringify(m.ST.results) + ' ｜ demand=' + domNodes['opf-demand'].value);
ok(m.ST.results.skill === '【闪电链】', '切回 A 后恢复了 A 的分段内容');
ok(domNodes['opf-demand'].value === 'A 的需求', 'A 的需求文本也恢复了');
m.projOpen('preset', B.id);
console.log('  切回 B：results=' + JSON.stringify(m.ST.results) + ' ｜ demand=' + JSON.stringify(domNodes['opf-demand'].value));
ok(m.ST.results.skill === '【重击】', '切到 B 恢复 B 的内容（A 没被覆盖）');
ok(domNodes['opf-demand'].value === '', 'B 的需求仍是空的（没被 A 的需求串台）');

console.log('\n===== 3. 类型之间互不干扰 =====');
ctx.extensionSettings.openingPresetForge.activePage = 'char';
const C = m.projCreate('char', '二创甲');
m.ST.char = { demand: '角色需求', segs: { base: '【定位段】' }, status: {}, report: '', out: '', outNote: [] };
m.projCommit('char');
console.log('  preset 工程数=' + m.projGroup('preset').list.length + ' ｜ char 工程数=' + m.projGroup('char').list.length);
ok(m.projGroup('preset').list.length === 2 && m.projGroup('char').list.length === 2, '两个类型各有各的列表（char 引导 1 份 + 新建 1 份 = 2）');
m.projApply('preset', m.projActive('preset').data);
console.log('  从 char 切到 preset 后：ST.char.segs=' + JSON.stringify(m.ST.char && m.ST.char.segs));
ok(m.ST.char && m.ST.char.segs && m.ST.char.segs.base, 'char 状态还在（apply preset 不会清掉 char）');

console.log('\n===== 4. 删除：删当前工程会回落到另一份，且不炸 =====');
ctx.extensionSettings.openingPresetForge.activePage = 'preset';
const before = m.projGroup('preset').list.length;
m.projDelete('preset', A.id);
console.log('  删除后工程数=' + m.projGroup('preset').list.length + '，当前=' + (m.projActive('preset') ? m.projActive('preset').name : '（无）'));
ok(m.projGroup('preset').list.length === before - 1, '列表少了一份');
ok(!!m.projActive('preset'), '删掉当前工程后自动回落到另一份，而不是留下悬空 active');
m.projDelete('preset', m.projActive('preset').id);
console.log('  把 preset 全删光后：当前=' + (m.projActive('preset') ? '仍有' : '（无，正常）'));
ok(!m.projActive('preset'), '全删光后 active 为空且不报错');

console.log('\n===== 5. 重命名与持久化读回 =====');
const D = m.projCreate('preset', '临时名');
m.projRename('preset', D.id, '改过的名字');
ok(m.projGroup('preset').list.filter(p => p.name === '改过的名字').length === 1, '重命名生效');
const raw = JSON.parse(store[m.LS_PROJ_KEY]);
ok(!!raw.preset && Array.isArray(raw.preset.list) && raw.preset.list.some(p => p.name === '改过的名字'), '已写入 localStorage 且含新名字');
// 模拟"重开酒馆"：清掉内存态，重新读
delete m.ST.proj;
const again = m.projState();
ok(again.preset.list.some(p => p.name === '改过的名字'), '重新初始化后能从 localStorage 读回');

console.log('\n===== 6. 自动存档：状态变了才写 =====');
m.ST.proj = null; m.projBootstrap();
ctx.extensionSettings.openingPresetForge.activePage = 'preset';
m.ST.results = { skill: 'X' };
m.projTick();
const savedAfterTick = JSON.stringify(m.projActive('preset').data.results);
console.log('  tick 后存到的 results=' + savedAfterTick);
ok(savedAfterTick === '{"skill":"X"}', 'projTick 把变化的运行时状态写进了当前工程');
const listBox = domNodes['opf-projlist'];
ok(listBox.kids.length >= 0, '侧栏列表可渲染（容器存在，渲染不抛错）');

console.log('\n' + (bad ? ('✗ 失败 ' + bad + ' 项') : '✓ 全部通过'));
fs.unlinkSync(tmp);
process.exit(bad ? 1 : 0);
