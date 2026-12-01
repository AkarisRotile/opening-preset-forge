// 自备开局库验收：随机点数 / 库存取 / 锁定选取 / 提示词块 / 最终 JSON 合并 / 工程快照 / 接线
// 重点不是"页面好不好看"，而是用户手写的内容在 AI 管线里真的一个字都没被改。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-lib-' + Date.now() + '.mjs');
const EXPORTS = [
  'libInit', 'libSave', 'libKits', 'libKit', 'libActiveKit', 'libNewKit', 'libDeleteKit', 'libRenameKit', 'libSetSummary',
  'libGroups', 'libAddEntry', 'libRemoveEntry', 'libFindEntry', 'libDeep', 'libStripMeta', 'libToPresetEntry', 'libCleanEntry', 'libSyncInjectEntry', 'libPartnerCost',
  'libRandCost', 'libNewCost', 'libEntryName', 'libEntryMeta',
  'libInjectEnsure', 'libInjectList', 'libInjectCount', 'libInjectClear', 'libInjectAdd', 'libInjectRemove', 'libInjectHas',
  'libInjectPromptBlock', 'libMergeIntoPreset', 'libStripInjected', 'libStripPresetMarkers', 'libRenderInjectCard', 'libRender', 'libBindPage', 'libPickOpen',
  'libParseCollectionPack', 'libImportCollectionPacks', 'libToPackLibrary', 'libBuildPackDoc', 'libPackPayloadWarn', 'libExportAsPack',
  'libAiGenerate', 'libParseAiResult', 'libExportKit', 'libExportAll', 'libImportKit',
  'ST', 'projSnap', 'projApply', 'projActive', 'projState', 'projBootstrap', 'projCommit', 'PROJ_TYPES', 'PHASES', 'PAGE_DEFS', 'NAV_GROUPS', 'buildExportDoc', 'renderJsonOut',
  'opfStoreInit',
];
fs.writeFileSync(tmp, src + '\nexport { ' + EXPORTS.join(', ') + ' };\n', 'utf8');

// ---- 宿主桩 ----
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
function fakeEl(tag) {
  const el = {
    tagName: tag || 'div', id: '', className: '', textContent: '', innerHTML: '', value: '', checked: false, disabled: false, title: '',
    style: {}, children: [], childNodes: [], options: [], selectedIndex: -1,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); this.childNodes.push(c); return c; },
    removeChild() {}, insertBefore(c) { this.children.push(c); return c; }, replaceChild() {},
    addEventListener() {}, removeEventListener() {}, setAttribute(k, v) { this[k] = v; }, getAttribute() { return null; },
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; },
    focus() {}, click() {}, remove() {}, contains() { return false; }, scrollIntoView() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }, setPointerCapture() {},
  };
  return el;
}
const domNodes = {};
['opf-demand', 'opf-pname', 'opf-json-out', 'opf-inject-card', 'opf-page-library',
  'opf-lib-kitlist', 'opf-lib-kitcard', 'opf-lib-entries', 'opf-lib-name', 'opf-lib-summary', 'opf-lib-status',
  'opf-lib-editor', 'opf-lib-editor-body', 'opf-lib-editor-title', 'opf-lib-editor-mode', 'opf-lib-editor-warn',
  'opf-lib-new', 'opf-lib-import', 'opf-lib-importpack', 'opf-lib-export', 'opf-lib-save', 'opf-lib-aiall', 'opf-lib-expkit', 'opf-lib-exppack', 'opf-lib-delkit',
  'opf-lib-editor-save', 'opf-lib-editor-cancel']
  .forEach(id => { domNodes[id] = fakeEl('div'); domNodes[id].id = id; });
globalThis.document = {
  readyState: 'loading', addEventListener() {},
  head: { kids: [], appendChild(c) { this.kids.push(c); } }, body: { appendChild() {} },
  createElement: (t) => fakeEl(t), getElementById: id => domNodes[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
};
globalThis.window = { location: { origin: 'http://127.0.0.1:8000' }, addEventListener() {}, confirm: () => true, prompt: () => null };
const ctx = { extensionSettings: { openingPresetForge: { activePage: 'preset', createType: 'preset' } }, saveSettingsDebounced() {} };
globalThis.SillyTavern = { getContext: () => ctx };

const m = await import('file://' + tmp.replace(/\\/g, '/'));
// P1-⑤：受管键（本测例用到 openinglib/projects）要等存储层就绪后才能写；无 IDB 时自动降级 ls
await m.opfStoreInit();
console.log('ES 模块语义校验：通过');
let bad = 0;
const ok = (c, label, extra) => { if (!c) bad++; console.log('  ' + (c ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };
const rangeOk = (key, rarity, v) => {
  const R = key === 'assets' || key === 'asset' ? { common: [100, 180], uncommon: [180, 350], rare: [350, 700], epic: [700, 1300], legendary: [1300, 2200], mythic: [2200, 3000], only: [666, 666] }
    : { common: [5, 30], uncommon: [20, 60], rare: [35, 100], epic: [80, 200], legendary: [150, 400], mythic: [300, 1000], only: [666, 666] };
  const r = R[rarity];
  return !!r && Number.isInteger(v) && v >= r[0] && v <= r[1];
};

console.log('\n===== 1. 初始化 / 新建库 / 默认条目 =====');
const L = m.libInit();
ok(!!L && Array.isArray(L.kits), 'libInit 返回 { kits: [] }');
const kit = m.libNewKit('流浪剑士开局');
ok(!!kit && m.libActiveKit() === kit, '新建库后成为当前库');
ok(['skills', 'equipments', 'items', 'assets', 'partners', 'background'].every(k => k in kit.entries), '六类条目容器齐全');
ok(m.libGroups().map(g => g.key).join() === 'skills,equipments,items,assets,partners,background', 'libGroups 六类顺序正确');

console.log('\n===== 2. 随机点数：每个品质都落在自己的区间 =====');
const RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'only'];
for (const key of ['skills', 'equipments', 'items', 'assets']) {
  let all = true, badv = [];
  for (const rar of RAR) for (let i = 0; i < 40; i++) {
    const v = m.libRandCost(key, rar);
    if (!rangeOk(key, rar, v)) { all = false; badv.push(rar + ':' + v); }
  }
  ok(all, key + ' 随机点数全在区间内（7 品质 × 40 次）', badv.slice(0, 5).join(','));
}
ok(rangeOk('skills', 'only', m.libRandCost('skills', 'only')), 'only 固定 666');
let partnerOk = true;
for (let i = 0; i < 50; i++) if (m.libRandCost('partners', 'common') !== 100) partnerOk = false;
ok(partnerOk, '伙伴默认第一层级 100（解析不出层级时的兜底）');
const added = m.libAddEntry(kit, 'skills');
ok(!!added && !!added._lid && rangeOk('skills', added.rarity || 'common', added.cost), '新增技能条目带 _lid 与合法随机点数', JSON.stringify(added && { name: added.name, rarity: added.rarity, cost: added.cost }));
ok(kit.entries.skills.length === 1, '条目进了对应分类');
const beforeCost = added.cost;
m.libNewCost('skills', added);
ok(added.cost !== beforeCost || rangeOk('skills', added.rarity, added.cost), '🎲 重新随机点数仍合法');

console.log('\n===== 3. 内部字段剥离 / 注入提示词 =====');
const stripped = m.libStripMeta(added);
ok(!!stripped && !('_lid' in stripped), 'libStripMeta 去掉 _lid');
ok(m.libToPresetEntry('skills', added).isCustom === true, '技能导出补 isCustom');
const asset = m.libAddEntry(kit, 'assets');
ok(m.libToPresetEntry('assets', asset)._隐藏 === false, '资产导出补 _隐藏: false');
// 背景不是条目：不能带 cost/rarity
const pureBg = m.libAddEntry(kit, 'background');
ok(!!pureBg && !('cost' in pureBg) && !('rarity' in pureBg), '背景条目不带 cost/rarity');
// 伙伴点数按生命层级：第四层级应 2678
const partner = m.libAddEntry(kit, 'partners');
partner.lifeLevel = '第四层级 (精英)';
m.libNewCost('partners', partner);
ok(partner.cost === 2678 && !('rarity' in partner), '伙伴点数按生命层级取（第四层级 2678）且不带 rarity', JSON.stringify({ cost: partner.cost, rarity: partner.rarity }));
// 导入/旧数据缺点数时 clean 会补随机点数
const cleaned = m.libCleanEntry('skills', { name: '旧技能', rarity: 'rare' });
ok(!!cleaned && rangeOk('skills', 'rare', cleaned.cost), 'libCleanEntry 会给缺点数的旧条目补随机点数', String(cleaned && cleaned.cost));

m.libInjectEnsure();
m.libInjectAdd('skills', added);
m.libInjectAdd('assets', asset);
ok(m.libInjectCount('skills') === 1 && m.libInjectCount('assets') === 1, '选取后注入计数正确');
const pSkill = m.libInjectPromptBlock('skill');
ok(/已锁定|锁定|手写/.test(pSkill), '技能阶段提示词块含锁定说明');
ok(pSkill.indexOf(added.name) >= 0 && pSkill.indexOf('_lid') < 0, '提示词里是条目本体、没有内部字段');
ok(m.libInjectPromptBlock('equip') === '', '没选装备时装备阶段不产生空块');
const pFinal = m.libInjectPromptBlock('final');
ok(pFinal.indexOf(added.name) >= 0 && pFinal.indexOf(asset.name) >= 0, 'final 阶段块同时含技能与资产');
ok((pFinal.match(/```json/g) || []).length >= 2, 'final 块按类分代码块');
m.libInjectAdd('background', pureBg);
const bgBlock = m.libInjectPromptBlock('background');
const bgJsonStr = bgBlock.split('```json')[1] || '';
ok(bgJsonStr.trim().charAt(0) === '{', '背景注入块是对象不是数组', bgJsonStr.slice(0, 40));
// 库里改了已锁定的条目，快照要跟着更新
added.name = '改过名的技能'; m.libNewCost('skills', added);
m.libSyncInjectEntry('skills', added);
ok(m.libInjectList('skills')[0].name === '改过名的技能' && m.libInjectList('skills')[0].cost === added.cost, '锁定快照跟随库条目更新');

console.log('\n===== 4. 合并进最终 JSON：同名替换、异名追加、背景覆盖、快照不变 =====');
const obj = {
  equipments: [], items: [],
  skills: [{ name: added.name, cost: 999, type: '主动', consume: '攻击: 1MP', tag: [], rarity: 'common', effect: {}, description: 'AI 乱写的', isCustom: true }],
  assets: [], partners: [],
  background: { name: '【自定义开局】', description: 'AI 写的背景' },
};
const bg = m.libAddEntry(kit, 'background');
bg.name = '【自定义开局】'; bg.description = '用户手写的开局背景';
m.libInjectAdd('background', bg);
const snapshot = JSON.stringify(m.libInjectList('skills'));
const merged = m.libMergeIntoPreset(obj);
ok(merged === obj, 'libMergeIntoPreset 返回同一个 obj');
const sk = obj.skills.filter(s => s.name === added.name);
ok(sk.length === 1 && sk[0].description === added.description && sk[0].cost === added.cost, '同名技能被用户手写版整体替换', JSON.stringify(sk[0] && { cost: sk[0].cost, desc: sk[0].description }));
ok(sk[0].isCustom === true, '合并后条目仍带 isCustom');
ok(obj.background.description === '用户手写的开局背景', '锁定背景整体覆盖 AI 背景');
ok(JSON.stringify(m.libInjectList('skills')) === snapshot, '合并不改动 ST.inject 里的快照');

console.log('\n===== 4b. 取消勾选 / 重复合并：不残留、不重复 =====');
// 取消勾选后，上一轮并进最终 JSON 的条目必须能被清掉（否则导出会残留）
const emptyObj = { skills: [], equipments: [], items: [], assets: [], partners: [], background: null };
m.libInjectClear('skills'); m.libInjectClear('background');
m.libMergeIntoPreset(emptyObj);
ok(emptyObj.skills.length === 0, '取消技能勾选后，合并会清掉上一轮注入');
ok(!emptyObj.background, '取消背景勾选后，合并会还原/清掉上一轮注入的背景');
// 同一批注入合并两次，条目数不能翻倍
m.libInjectAdd('skills', added);
const twice = { skills: [], equipments: [], items: [], assets: [], partners: [], background: null };
m.libMergeIntoPreset(twice); m.libMergeIntoPreset(twice);
ok(twice.skills.filter(s => s.name === added.name).length === 1, '重复合并不重复追加（幂等）');
ok(JSON.stringify(twice).indexOf('_opfl') >= 0, '合并结果带内部标记（供下次取消时清理）');
m.libStripInjected(twice);
ok(twice.skills.length === 0, 'libStripInjected 能按标记摘掉注入条目');

console.log('\n===== 5. AI 结果解析与规范化 =====');
const aiText = '好的\n```json\n' + JSON.stringify({
  skills: [{ name: '火球术', rarity: 'rare', type: '主动', consume: '攻击: 20MP', tag: ['智力', '单体', '伤害'], effect: { '能量伤害': '造成100%能量伤害' }, description: '一团火' }],
  equipments: [{ name: '铁剑', rarity: 'common', type: '武器', tag: ['攻击: 10'], effect: {}, description: '普通' }],
  items: [], assets: [], partners: [],
  background: { name: '【自定义开局】', description: '背景'.repeat(300) },
}) + '\n```';
const parsed = m.libParseAiResult(aiText, '');
ok(!!parsed && Array.isArray(parsed.skills) && parsed.skills.length === 1, 'libParseAiResult 能从代码块里解出条目');
ok(parsed.skills[0].name === '火球术', '条目名解析正确');

console.log('\n===== 6. 持久化与工程快照 =====');
m.libSave();
const raw = JSON.parse(store['openingPresetForge_openinglib_v1'] || 'null');
ok(!!raw && raw.kits.length === 1, 'libSave 写入 localStorage');
const kitCount = raw.kits[0].entries.skills.length;
m.ST.lib = null;
const again = m.libInit();
ok(again.kits.length === 1 && again.kits[0].entries.skills.length === kitCount, '重新 libInit 能读回条目');
ok(!!again.kits[0].entries.background, '背景也持久化了');

// 快照前恢复一份完整选取（4b 里刚清过），用于验证工程存取
m.libInjectClear('skills');
m.libInjectAdd('skills', added);
m.libInjectAdd('background', bg);
ctx.extensionSettings.openingPresetForge.activePage = 'preset';
m.projBootstrap();
m.ST.results = { skill: '【已有】' };
m.projCommit('preset');
const snap = m.projSnap('preset');
ok(!!snap.inject, 'projSnap 把锁定选取一起存档');
m.ST.inject = null; m.libInjectEnsure();
m.projApply('preset', snap);
ok(m.libInjectCount('skills') === 1 && m.libInjectCount('background') === 1, 'projApply 恢复锁定选取');

console.log('\n===== 7. 接线：提示词 / 合并 / 合规 / 导出 / 页面 =====');
ok(src.indexOf('function presetInjectBlock(') >= 0, 'phasePrompt 有自备注入块入口');
ok(src.indexOf("presetInjectBlock('final')") >= 0, 'final 与快出模式都带注入块');
ok(/libMergeIntoPreset\(ex\.obj\)/.test(src), 'handleModelReply / 合规自检都会回填锁定条目');
ok(/libMergeIntoPreset\(obj\)/.test(src), '导出前再并一次锁定条目');
ok(src.indexOf('libRenderInjectCard') >= 0 && src.indexOf('id=\\"opf-inject-card\\"') >= 0, '① 页有注入卡容器并调用渲染');
ok(src.indexOf('{ id: "library", label: "自备开局" }') >= 0, 'PAGE_DEFS 注册了自备开局页');
ok(src.indexOf("items: [\"preset\", \"library\", \"char\", \"destinyhub\"]") >= 0, '创作组导航含自备开局');
ok(/if \(id === "library"\)/.test(src) && /libRender\(\)/.test(src), 'switchPage 会渲染自备开局页');
ok(/libBindPage\(\)/.test(src) && /libBindPage\(\)/.test(src), 'buildShell 绑定自备开局页');

console.log('\n===== 8. 导出链路：锁定条目进、取消后不残留 =====');
m.ST.finalJson = {
  name: 'X', createdAt: 1, updatedAt: 1,
  character: { level: 1, talentLevel: '平庸', basePoints: {}, attributePoints: {}, reincarnationPoints: 20000 },
  equipments: [], items: [], assets: [],
  skills: [{ name: 'AI技能', rarity: 'common', type: '主动', consume: '攻击: 5MP', tag: [], effect: {}, description: '', isCustom: true }],
  partners: [],
  background: { name: '【自定义开局】', description: 'AI 背景' },
  customInjectionSettings: { equipment: true, item: true, asset: true, skill: true, partner: true },
};
m.libInjectClear('skills');
m.libInjectAdd('skills', added);
let doc = m.buildExportDoc();
ok(!!doc && doc.skills.some(s => s.name === added.name), '导出文档包含选中的锁定条目');
ok(JSON.stringify(doc).indexOf('_opfl') < 0, '导出文档不带内部注入标记');
ok(doc.skills.some(s => s.name === 'AI技能'), 'AI 自己的条目保留');
m.libInjectClear('skills');
doc = m.buildExportDoc();
ok(!!doc && !doc.skills.some(s => s.name === added.name), '取消勾选后导出不残留锁定条目');
ok(doc.skills.some(s => s.name === 'AI技能'), '取消后 AI 条目仍在');
// 展示面板同样应显示“去掉标记后的成品”
m.libInjectAdd('skills', added);
m.renderJsonOut(m.ST.finalJson, []);
const shown = domNodes['opf-json-out'].textContent || '';
ok(shown.indexOf(added.name) >= 0 && shown.indexOf('_opfl') < 0, '预设 JSON 面板显示合并后内容且无内部标记');

console.log('\n===== 9. 页面渲染冒烟（假 DOM）=====');
let smokeErr = null;
try { m.libBindPage(); m.libRender(); m.libRenderInjectCard(); } catch (e) { smokeErr = e; }
ok(!smokeErr, 'libBindPage / libRender / libRenderInjectCard 不抛错', smokeErr && smokeErr.message);
ok(domNodes['opf-lib-kitlist'].children.length > 0, '库列表渲染出内容');
ok(domNodes['opf-inject-card'].children.length > 0, '① 页注入卡渲染出内容');
ok((document.head.kids || []).some(x => /_css_lib$/.test(String(x.id))), 'LIB_CSS 已注入到 <style>（不是只写了常量）');

console.log('\n===== 10. 捏物收藏扩展（fated-opening-templates）导入 =====');
const packSample = {
  format: 'fated-opening-templates', schemaVersion: 1,
  templates: [
    {
      id: 'tpl-1', name: '捏物收藏测试包', updatedAt: new Date().toISOString(),
      library: {
        equipment: [{ id: 'eq-1', payload: { name: '导入的短剑', rarity: 'rare', type: '武器', cost: 77, tag: ['攻击: 20'], effect: { '锋锐': '伤害+2' }, description: '一把旧剑', isCustom: true } }],
        item: [],
        asset: [],
        skill: [{ id: 'sk-1', payload: { name: '导入的火球', rarity: 'uncommon', type: '主动', consume: '攻击: 12MP', cost: 33, tag: ['智力', '单体', '伤害'], effect: { '能量伤害': '造成100%能量伤害' }, description: '一团火' } }],
        partner: [],
        background: [{ id: 'bg-1', payload: { name: '【自定义开局】', description: '导入的开局剧情', requiredRace: '人类' } }]
      }
    },
    {
      id: 'tpl-2', name: '捏物收藏测试包', updatedAt: new Date().toISOString(),
      library: { equipment: [], item: [], asset: [], skill: [{ id: 'sk-2', payload: { name: '第二个包的被动', rarity: 'common', type: '被动', cost: 10, tag: ['力量', '自身', '增益'], effect: {}, description: '' } }], partner: [], background: [] }
    }
  ]
};
const parsedPacks = m.libParseCollectionPack(packSample, '捏物包.json');
ok(Array.isArray(parsedPacks) && parsedPacks.length === 2, '能认出扩展导出的捏物包（format + templates）', parsedPacks && parsedPacks.length);
const kitsBefore = m.libKits().length;
const rr = m.libImportCollectionPacks(parsedPacks);
ok(rr.kits === 2 && rr.entries === 4 && rr.skipped === 0, '两个捏物包各自变成一个库、条目数正确', JSON.stringify({ kits: rr.kits, entries: rr.entries, skipped: rr.skipped }));
ok(m.libKits().length === kitsBefore + 2, '库数量增加 2');
const kitA = m.libKits().find(k => k.name === '捏物收藏测试包');
ok(!!kitA, '导入后能按包名找到库');
ok(kitA && kitA.entries.equipments.some(e => e.name === '导入的短剑' && e.cost === 77), '装备按 equipment → equipments 映射且点数原样保留');
ok(kitA && kitA.entries.skills.some(e => e.name === '导入的火球' && e.cost === 33), '技能按 skill → skills 映射且点数原样保留');
ok(kitA && kitA.entries.background && kitA.entries.background.description === '导入的开局剧情', '背景按 background → background 映射');
ok(kitA && kitA.entries.background.requiredRace === '人类', '背景的扩展字段（requiredRace）原样保留');
ok(m.libKits().filter(k => k.name === '捏物收藏测试包').length === 1 && m.libKits().some(k => k.name === '捏物收藏测试包 2'), '同名捏物包自动加后缀，不互相覆盖');
// 扩展本地存储形态（{schemaVersion, library, templates:[]}）
const storageForm = { schemaVersion: 1, templates: [], library: { equipment: [{ id: 'e1', payload: { name: '本地存储装备', rarity: 'common', type: '防具', cost: 12, tag: [], effect: {}, description: '' } }], item: [], asset: [], skill: [], partner: [], background: [] } };
const storagePacks = m.libParseCollectionPack(storageForm, 'storage.json');
ok(Array.isArray(storagePacks) && storagePacks.length === 1 && storagePacks[0].library.equipment.length === 1, '也认扩展本地存储形态（library + templates:[]）');
// 无效包 & 本工具自己的格式不能被误判成捏物包
ok(m.libParseCollectionPack({ _opfLibKit: 1, name: 'x', entries: { skills: [] } }, 'x.json') === null, '本工具导出的库不会被误判成捏物包');
const badPack = { format: 'fated-opening-templates', schemaVersion: 1, templates: [{ id: 't', name: '坏包', updatedAt: new Date().toISOString(), library: { skill: [{ id: 'x', payload: {} }], equipment: [], item: [], asset: [], partner: [], background: [] } }] };
const badPacks = m.libParseCollectionPack(badPack, 'bad.json');
const badRes = m.libImportCollectionPacks(badPacks);
ok(badRes.kits === 0 && badRes.skipped >= 1, '没有 name 的条目会被跳过而不是生成空条目');
ok(src.indexOf('opf-lib-importpack') >= 0 && src.indexOf('fated-opening-templates') >= 0, '页面有「导入捏物包」入口并认识该格式');

console.log('\n===== 11. 按包导出（本工具格式 + 捏物包格式）=====');
const exportKit = m.libKits().find(k => k.name === '捏物收藏测试包');
ok(!!exportKit, '找到用于导出的库');
const packLib = m.libToPackLibrary(exportKit);
ok(packLib.equipment.length === 1 && packLib.skill.length === 1 && Array.isArray(packLib.background), '按分类转成捏物包的 library 结构');
ok(packLib.equipment[0].id && packLib.equipment[0].payload && packLib.equipment[0].payload.name === '导入的短剑', '条目带 id + payload');
ok(!('_lid' in packLib.equipment[0].payload), 'payload 不带自备库内部字段');
ok(packLib.equipment[0].payload.cost === 77, '点数原样带出');
const exportDoc = m.libBuildPackDoc(exportKit);
ok(exportDoc.format === 'fated-opening-templates' && exportDoc.schemaVersion === 1 && exportDoc.templates.length === 1, '导出文档是合法的捏物包结构');
ok(exportDoc.templates[0].name === exportKit.name && /^\d{4}-/.test(exportDoc.templates[0].updatedAt), '包名与更新时间写入');
// 往返：导出的捏物包再被本工具识别并导入，内容不丢
const backPacks = m.libParseCollectionPack(exportDoc, 'roundtrip.json');
ok(Array.isArray(backPacks) && backPacks.length === 1, '导出的包能被本工具重新识别');
const beforeCount = m.libKits().length;
const backRes = m.libImportCollectionPacks(backPacks);
ok(backRes.kits === 1 && backRes.entries === 3, '往返导入条目数一致', JSON.stringify(backRes));
ok(m.libKits().length === beforeCount + 1, '往返导入新增一个库');
// 导出前校验：空背景描述会被点名
const warnKit = m.libNewKit('格式提示测试');
m.libAddEntry(warnKit, 'background');
const warns = m.libPackPayloadWarn(warnKit);
ok(warns.some(w => /背景/.test(w) && /描述为空/.test(w)), '背景描述为空时导出校验会点名', JSON.stringify(warns));
ok(src.indexOf('opf-lib-exppack') >= 0 && src.indexOf('libExportAsPack') >= 0, '页面有「导出为捏物包」入口');

console.log('\n' + (bad ? ('✗ 失败 ' + bad + ' 项') : '✓ 全部通过'));
fs.unlinkSync(tmp);
process.exit(bad ? 1 : 0);
