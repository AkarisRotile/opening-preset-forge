// 开局预设格式验收：模板结构 / 点数区间 / 天赋档位 / 产物同步
// 卡片的读取逻辑与数据表在 _gh/Destined-Poem-Card（HEAD），这里只做静态交叉核对。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEN_DIR, IS_WORKSPACE_LAYOUT } from './lib/harness.mjs';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const GEN = GEN_DIR;
// 格式契约参照夹具随工程链入库（tools/fixtures），不再依赖工作区根的散文件
const TPL = path.join(WS, 'tools', 'fixtures', 'destiny_AI一键生成开局预设格式.preset.json');

let pass = 0;
const fails = [];
function ok(label, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fails.push(label + (detail ? '｜' + detail : '')); console.log('  ✗ ' + label + (detail ? '｜' + detail : '')); }
}
function section(t) { console.log('\n===== ' + t + ' ====='); }

// ---- 与卡片一致的常量（来源：base-info.ts / cost-calculator.ts）----
const ATTR = ['力量', '敏捷', '体质', '智力', '精神'];
const TALENT_POINTS = { '平庸': 20, '普通': 22, '出众': 25, '卓越': 28, '天纵奇才': 30 };
const ITEM_RANGES = { common: [5, 30], uncommon: [20, 60], rare: [35, 100], epic: [80, 200], legendary: [150, 400], mythic: [300, 1000], only: [666, 666] };
const ASSET_RANGES = { common: [100, 180], uncommon: [180, 350], rare: [350, 700], epic: [700, 1300], legendary: [1300, 2200], mythic: [2200, 3000], only: [666, 666] };
const FUNCTION_TAGS = ['伤害', '治疗', '控制', '增益', '减益', '功能'];
const TARGET_TAGS = ['单体', '范围', '自身', '环境'];

const tpl = JSON.parse(fs.readFileSync(TPL, 'utf8'));
const isPlaceholder = e => /^（/.test(String(e.name || ''));

// ---- 1. character ----
section('1. character（天赋档位 / 基础点 / 姓名）');
const ch = tpl.character || {};
ok('character 存在', !!ch && typeof ch === 'object');
ok('不再写 name（卡片取酒馆人设名）', !('name' in ch), JSON.stringify(ch.name));
ok('talentLevel 合法', ch.talentLevel in TALENT_POINTS, String(ch.talentLevel));
const bpSum = ATTR.reduce((n, k) => n + (Number(ch.basePoints?.[k]) || 0), 0);
ok('basePoints 五维和 = 档位点数', bpSum === TALENT_POINTS[ch.talentLevel], bpSum + ' vs ' + TALENT_POINTS[ch.talentLevel]);
ok('basePoints 单项 ≤ 6', ATTR.every(k => (Number(ch.basePoints?.[k]) || 0) <= 6));
ok('attributePoints 总和 = Lv-1', ATTR.reduce((n, k) => n + (Number(ch.attributePoints?.[k]) || 0), 0) === Number(ch.level) - 1);
ok('reincarnationPoints 不少于 20000（不再卡 10000 上限）', Number(ch.reincarnationPoints) >= 20000, String(ch.reincarnationPoints));

// ---- 2. 条目 ----
section('2. 条目：isCustom / _隐藏 / 点数区间');
const groups = ['equipments', 'items', 'skills', 'assets', 'partners'];
ok('五类栏目齐全', groups.every(g => Array.isArray(tpl[g])), groups.filter(g => !Array.isArray(tpl[g])).join(','));
for (const g of groups) {
  const list = tpl[g] || [];
  ok(g + ' 全部带 isCustom: true', list.every(e => e.isCustom === true), list.filter(e => e.isCustom !== true).map(e => e.name).join('、'));
}
const assets = tpl.assets || [];
ok('assets 全部带 _隐藏: false', assets.every(a => a._隐藏 === false));
ok('assets 结算用 Z 计价', assets.every(a => !/\d\s*G|\d万G|万G/.test(String(a.结算 || ''))), assets.filter(a => /G/.test(String(a.结算 || ''))).map(a => a.name).join('、'));
for (const a of assets) {
  const r = ASSET_RANGES[a.rarity];
  ok('资产 cost 在资产区间：' + a.name, !!r && Number(a.cost) >= r[0] && Number(a.cost) <= r[1], a.rarity + ' ' + a.cost + ' 期望 ' + (r ? r[0] + '-' + r[1] : '未知'));
}
for (const g of ['equipments', 'items', 'skills']) {
  for (const e of tpl[g] || []) {
    const r = ITEM_RANGES[e.rarity];
    ok(g + ' cost 在物品区间：' + e.name, !!r && Number(e.cost) >= r[0] && Number(e.cost) <= r[1], e.rarity + ' ' + e.cost);
  }
}

// ---- 3. 技能写法 ----
section('3. 技能：标签三类 / 主动有消耗、被动无消耗');
for (const s of tpl.skills || []) {
  if (isPlaceholder(s)) continue;
  const tags = s.tag || [];
  ok('标签含关联属性：' + s.name, tags.some(t => ATTR.includes(t)));
  ok('标签含目标类型：' + s.name, tags.some(t => TARGET_TAGS.some(x => String(t).startsWith(x))));
  ok('标签含核心功能：' + s.name, tags.some(t => FUNCTION_TAGS.some(x => String(t).includes(x))));
  if (s.type === '被动') {
    ok('被动技不写 consume：' + s.name, !('consume' in s));
    ok('被动技不带威力/伤害：' + s.name, !tags.some(t => String(t).startsWith('威力')) && !tags.includes('伤害'));
  } else {
    ok('主动技有 consume：' + s.name, !!s.consume, String(s.consume));
    ok('主动技消耗前缀合法：' + s.name, /^(攻击|动作)\s*[:：]/.test(String(s.consume || '')), String(s.consume));
  }
}

// ---- 4. 开局剧情 ----
section('4. background / customInjectionSettings');
ok('background.name 是【自定义开局】', tpl.background?.name === '【自定义开局】', String(tpl.background?.name));
ok('background.description 非空', String(tpl.background?.description || '').length > 10);
ok('customInjectionSettings 五键全 true', ['equipment', 'item', 'asset', 'skill', 'partner'].every(k => tpl.customInjectionSettings?.[k] === true));

// ---- 5. 产物与提示词 ----
section('5. index.js 产物：模板 / 校验 / 同步');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
// v2.0-A：构建产物开头多一行 var OPF_STYLES_CSS = "...";（外置样式常量），比对 JS 分块时先剥掉
const stripStyles = (s) => String(s || '').replace(/^var OPF_STYLES_CSS = .*;\n/, '');
const built = fs.readFileSync(GEN + '/index.js', 'utf8');
ok('index.js 与 src/ 同步（' + srcFiles.length + ' 个分块）', stripStyles(built) === concat);
// 分发副本只在工作区布局存在；仓库布局下没有 opening-preset-forge/，跳过该断言
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像 index.js 同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}

const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {} };
vm.createContext(ctx);
let bootErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { bootErr = e; }
ok('index.js 在无 DOM 环境下可直接装载', !bootErr, bootErr && bootErr.message);

const payload = ctx.PAYLOAD;
ok('PAYLOAD.final 含天赋档位说明', /talentLevel/.test(String(payload?.final || '')) && /天纵奇才/.test(String(payload?.final || '')));
ok('PAYLOAD.final 含 Z 计价与资产区间', /资产估价: 1800万Z|Z 计价|Z计价/.test(String(payload?.final || '')) && /350-700/.test(String(payload?.final || '')));
const geshiRaw = String(payload?.final || '').split('<geshi>')[1] || '';
const geshiJson = geshiRaw.split('</geshi>')[0].replace(/^\s*```(?:text|json)?\s*/, '').replace(/```\s*$/, '').trim();
let gDoc = null;
try { gDoc = JSON.parse(geshiJson); } catch (e) { /* 下面报失败 */ }
ok('<geshi> 模板可 JSON.parse', !!gDoc);
ok('<geshi> 模板 character 有 talentLevel', gDoc?.character?.talentLevel in TALENT_POINTS);
ok('<geshi> 模板 character 无 name', gDoc && !('name' in (gDoc.character || {})));
ok('<geshi> 模板条目带 isCustom', !!gDoc && (gDoc.equipments || []).every(e => e.isCustom === true));

const validate = ctx.validatePreset;
ok('validatePreset 可用', typeof validate === 'function');
if (typeof validate === 'function') {
  // 模板里的开局剧情是占位符，校验器会按“太短”告警；这里填一段够长的正文再验，其余占位字段不参与校验。
  const filled = JSON.parse(JSON.stringify(tpl));
  filled.background.description = '（测试用开局剧情）'.padEnd(520, '这段文字用于满足开局剧情不少于五百字的校验要求。');
  const warns = validate(filled);
  ok('模板结构零告警', Array.isArray(warns) && warns.length === 0, (warns || []).map(w => w.msg).join('；'));
  // 反向用例：旧格式（无 talentLevel、带 name、资产越区间、被动带 consume）必须被抓出来
  const legacy = JSON.parse(JSON.stringify(tpl));
  legacy.character.name = '旧名字';
  delete legacy.character.talentLevel;
  legacy.assets[1].cost = 60;
  legacy.skills.push({ name: '假被动', type: '被动', consume: '攻击: 10MP', tag: [], rarity: 'common', cost: 10, effect: {}, description: '', isCustom: true });
  const legacyMsgs = validate(legacy).map(w => w.msg).join('｜');
  ok('抓得到 talentLevel 缺失', /talentLevel/.test(legacyMsgs));
  ok('抓得到残留 character.name', /character\.name/.test(legacyMsgs));
  ok('抓得到资产 cost 越区间', /资产区间/.test(legacyMsgs));
  ok('抓得到被动带 consume', /被动技/.test(legacyMsgs));
}

// ---- 6. 点数（cost）----
section('6. 点数（cost）：补齐与校验');
const norm = ctx.normalizeCostTree;
ok('normalizeCostTree 可用', typeof norm === 'function');
const draft = {
  equipments: [{ name: 'A', rarity: 'rare' }],
  items: [{ name: 'B', rarity: 'epic', cost: 'x' }],
  skills: [{ name: 'C', rarity: 'common', cost: 20 }],
  assets: [{ name: 'D', rarity: 'rare' }],
  partners: [{ name: 'E', lifeLevel: '第三层级/精英层级' }],
};
const fixes = norm(draft, []);
ok('稀有装备补中值 68', draft.equipments[0].cost === 68, String(draft.equipments[0].cost));
ok('非法 cost 也补（史诗 140）', draft.items[0].cost === 140, String(draft.items[0].cost));
ok('已有合法 cost 不动', draft.skills[0].cost === 20);
ok('资产按资产区间补（稀有 525）', draft.assets[0].cost === 525, String(draft.assets[0].cost));
ok('伙伴按层级补（第三层级 456）', draft.partners[0].cost === 456, String(draft.partners[0].cost));
ok('修补清单 4 条', fixes.length === 4, String(fixes.length));

const missing = JSON.parse(JSON.stringify(tpl));
delete missing.skills[1].cost;
missing.items[0].cost = 9999;
const cWarns = validate(ctx.normalizeCostTree(missing, []));
ok('补齐后不再报缺点数', !cWarns.some(w => /没有点数/.test(w.msg)), cWarns.map(w => w.msg).join('；'));
const missing2 = JSON.parse(JSON.stringify(tpl));
delete missing2.skills[1].cost;
ok('未补齐时能报「没有点数」', validate(missing2).some(w => /没有点数/.test(w.msg)));
const outR = JSON.parse(JSON.stringify(tpl));
outR.items[0].cost = 9999;
ok('点数越区间会告警', validate(outR).some(w => /不在 common 区间/.test(w.msg)), validate(outR).map(w => w.msg).join('；'));
ok('分步规范里写了点数要求', built.indexOf('点数(cost)：每条都必须写一个整数') >= 0);
ok('分步格式里带点数行', built.indexOf('点数：（整数，按该品质的区间；资产用资产区间）') >= 0);
ok('分步例子带点数数字', built.indexOf('名称：闪电链\\n品质：稀有\\n点数：80') >= 0);
ok('汇总硬规矩要求 cost', built.indexOf('每条 equipments/items/assets/skills 都必须写') >= 0);
ok('handleModelReply 会补点数', built.indexOf('normalizeCostTree(ex.obj, [])') >= 0);
// 转生点：不设上限，但至少够付（条目点数合计 ×2，且不低于 20000）
const np = ctx.normalizePoints;
ok('normalizePoints 可用', typeof np === 'function');
const ptsLow = { character: { reincarnationPoints: 3000 }, equipments: [{ cost: 100 }], items: [], skills: [], assets: [], partners: [] };
const pf1 = np(ptsLow, []);
ok('太小 → 补到下限 20000', ptsLow.character.reincarnationPoints === 20000, String(ptsLow.character.reincarnationPoints));
ok('修补清单有记录', pf1.length === 1 && /reincarnationPoints/.test(pf1[0]), JSON.stringify(pf1));
const ptsBig = { character: { reincarnationPoints: 5000 }, equipments: [], items: [], skills: [{ cost: 20000 }], assets: [{ cost: 3000 }], partners: [] };
np(ptsBig, []);
ok('条目贵 → 按合计×2 抬到 46000', ptsBig.character.reincarnationPoints === 46000, String(ptsBig.character.reincarnationPoints));
const ptsKeep = { character: { reincarnationPoints: 88888 }, equipments: [], items: [], skills: [{ cost: 10 }], assets: [], partners: [] };
np(ptsKeep, []);
ok('已经够大就不动', ptsKeep.character.reincarnationPoints === 88888, String(ptsKeep.character.reincarnationPoints));
ok('提示词已写明不设上限', built.indexOf('它不设上限，原来那套 1000-10000 的随机范围不再适用') >= 0);
ok('模板示例改成 20000', /"reincarnationPoints": 20000/.test(fs.readFileSync(TPL, 'utf8')));
ok('WORLD_RULES 也写了不设上限', built.indexOf('不设上限，够付甚至宽裕即可') >= 0);
// 技能专用：消耗（MP/SP）与点数（cost）是两回事，两个都要写
ok('技能格式里有「消耗」行', built.indexOf('消耗：（主动技必填，写「攻击: X MP」或「动作: X MP/SP」；被动技这一栏留空不写）') >= 0);
ok('技能例子带消耗与点数', built.indexOf('名称：闪电链\\n品质：稀有\\n点数：80\\n类型：主动\\n消耗：攻击: 45MP') >= 0);
ok('汇总硬规矩写明消耗≠点数、两个都要有', built.indexOf('与 \\"cost\\"（点数，开局花的转生点）是两回事') >= 0 && built.indexOf('两个字段都要有') >= 0);
ok('分步规范也区分消耗与点数', built.indexOf('消耗与点数是两回事') >= 0);
ok('技能例子不再有繁体「滅益」', built.indexOf('塑能、滅益') < 0);

// ---- 7. 版本 ----
section('7. 版本一致性');
const mf = JSON.parse(fs.readFileSync(GEN + '/manifest.json', 'utf8'));
const rd = fs.readFileSync(GEN + '/README.md', 'utf8');
ok('manifest 版本是合法 semver', /^\d+\.\d+\.\d+$/.test(mf.version), mf.version);
if (IS_WORKSPACE_LAYOUT) {
  const mfMirror = JSON.parse(fs.readFileSync(GEN + '/opening-preset-forge/manifest.json', 'utf8'));
  ok('镜像 manifest 同步', mfMirror.version === mf.version);
}
ok('README 当前版本 = manifest', rd.includes('当前版本 **v' + mf.version + '**'));
ok('README 有 v' + mf.version + ' 的历史行', rd.includes('| v' + mf.version + ' |'));

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);