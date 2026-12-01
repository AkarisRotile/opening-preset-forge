// 交火处理 + 反八股提示词验收：原文注入、背景阶段、报告/修订两步、UI 接线、撤销
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEN_DIR, IS_WORKSPACE_LAYOUT } from './lib/harness.mjs';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = GEN_DIR;

// v2.0-A：构建产物开头多一行 var OPF_STYLES_CSS = "...";（外置样式常量），比对 JS 分块时先剥掉
const stripStyles = (s) => String(s || '').replace(/^var OPF_STYLES_CSS = .*;\n/, '');
const built = fs.readFileSync(GEN + '/index.js', 'utf8');

let pass = 0;
const fails = [];
function ok(label, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fails.push(label + (detail ? '｜' + detail : '')); console.log('  ✗ ' + label + (detail ? '｜' + detail : '')); }
}
function section(t) { console.log('\n===== ' + t + ' ====='); }

const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {} };
vm.createContext(ctx);
let loadErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { loadErr = e; }
ctx.document = { getElementById: () => null };
ctx.getSettings();
ok('index.js 可装载', !loadErr, loadErr && loadErr.message);

// ---- 1. 反八股原文 ----
section('1. 反八股 / 信息边界（原文）');
const RULES = String(ctx.ANTI_SLOP_RULES || '');
const lines = RULES.split('\n').filter(Boolean);
ok('一共 13 条', lines.length === 13, String(lines.length));
const must = [
  '避免“不是……而是／是……”及“不像……像……”句式',
  '少量用“一些、些许、一点”等',
  '避免“不容”开头的词',
  '不用小猫、小兽、幼兽等动物',
  '解释概念不用括号',
  '程度不用最高强度副词',
  '避免将原因限定为唯一因素',
  '前文、摘要、面板及Recorder掌握的事实不等于角色已知',
  '在场不等于看见或听见',
  '不在场的角色不会自动获知事件',
  '镜头切到其他场景或信息面板展示的内容只给Participant看',
  '常见漏洞：初见即叫出<user>的名字',
  '角色只把自己确认过的信息当作事实',
];
must.forEach(function (m) { ok('第 ' + (must.indexOf(m) + 1) + ' 条在：' + m.slice(0, 14) + '…', RULES.indexOf(m) >= 0); });
ok('保留 <user> 占位（未改写）', (RULES.match(/<user>/g) || []).length === 3, String((RULES.match(/<user>/g) || []).length));
ok('每条都以「- 」开头', lines.every(l => l.indexOf('- ') === 0));

// ---- 2. 背景阶段注入 ----
section('2. 背景阶段带上这一段，其它阶段不带');
const phase = k => ctx.PHASES.find(p => p.key === k);
const bgPrompt = ctx.phasePrompt(phase('background'));
ok('背景阶段有 [文风与信息边界]', bgPrompt.indexOf('[文风与信息边界]') >= 0);
ok('背景阶段带全部 13 条', lines.every(l => bgPrompt.indexOf(l) >= 0));
ok('背景阶段仍保留任务句', bgPrompt.indexOf('一次性产出本栏完整内容') >= 0);
ok('技能阶段不带（只在背景前）', ctx.phasePrompt(phase('skill')).indexOf('[文风与信息边界]') < 0);
ok('汇总阶段不带', ctx.phasePrompt(phase('final')).indexOf('[文风与信息边界]') < 0);
ok('背景阶段的这一段排在任务句之前', bgPrompt.indexOf('[文风与信息边界]') < bgPrompt.indexOf('一次性产出本栏完整内容'));

// ---- 3. 交火处理两步 ----
section('3. 交火处理：报告 + 逐栏修订');
ctx.ST.results = { skill: '技能旧稿', equip: '装备旧稿', item: '道具旧稿', asset: '资产旧稿', background: '背景旧稿' };
ok('linkCols 五栏', JSON.stringify(ctx.linkCols()) === JSON.stringify(['skill', 'equip', 'item', 'asset', 'background']), JSON.stringify(ctx.linkCols()));
const rep = ctx.presetLinkReportTask();
ok('报告任务带 13 条', lines.every(l => rep.indexOf(l) >= 0));
ok('报告任务要求只出报告', rep.indexOf('只输出报告') >= 0 && rep.indexOf('不要输出 JSON') >= 0);
ok('报告任务带联动链条', rep.indexOf('L1 人物') >= 0 && rep.indexOf('L7 格式') >= 0);
ok('报告任务带各栏现状', rep.indexOf('技能旧稿') >= 0 && rep.indexOf('背景旧稿') >= 0);
const ap = ctx.presetLinkApplyTask('skill', '报告正文');
ok('修订任务带 13 条', lines.every(l => ap.indexOf(l) >= 0));
ok('修订任务只改一栏', ap.indexOf('只输出「技能」这一栏修订后的完整内容') >= 0);
ok('修订任务带报告', ap.indexOf('报告正文') >= 0);
ok('修订任务带本栏现状', ap.indexOf('技能旧稿') >= 0);
ok('修订任务要求「无改动」', ap.indexOf('只输出四个字：无改动') >= 0);
ok('技能栏专属规则（消耗与点数分开）', ap.indexOf('被动技不写') >= 0);
const apAsset = ctx.presetLinkApplyTask('asset', 'R');
ok('资产栏专属规则（资产区间）', apAsset.indexOf('资产区间') >= 0);
const apBg = ctx.presetLinkApplyTask('background', 'R');
ok('背景栏专属规则（不改既有事实）', apBg.indexOf('不改人物与条目的既有事实') >= 0);

// ---- 4. 落地守门 ----
section('4. 落地守门（复用 20-seg-guard）');
const g0 = ctx.opfSegApplyGuard('旧'.repeat(200), '无改动', '技能', () => false);
ok('回「无改动」→ 保留原文', g0.action === 'keep' && g0.reason === 'nochange');
const g1 = ctx.opfSegApplyGuard('旧'.repeat(200), '一句话的说明', '技能', () => false);
ok('疑似空转 → 拦下并保留原文', g1.action === 'keep' && g1.reason === 'blocked');
const g2 = ctx.opfSegApplyGuard('旧'.repeat(100), '新'.repeat(120), '技能', () => false);
ok('正常修订稿 → 落地', g2.action === 'write' && g2.text.length === 120);
const jd = ctx.opfSegJudge('旧'.repeat(200), '一句话的说明');
ok('opfSegJudge：字数可疑 → review（不写也不丢，交用户看全文）', jd.action === 'review' && jd.text === '一句话的说明');
ok('opfSegJudge：正常修订 → write', ctx.opfSegJudge('旧'.repeat(100), '新'.repeat(120)).action === 'write');
const linkSrc = fs.readFileSync(GEN + '/src/37-preset-linkage.js', 'utf8');
ok('① 交火各栏完整注入（不再 4000 截断）', !/cap = cap \|\| 4000/.test(linkSrc) && linkSrc.indexOf('过长会截断') < 0);
ok('① 修订报告完整注入（不再 6000 截断）', !/slice\(0,\s*6000\)/.test(linkSrc));
ok('① 交火有「待你决定」清单宿主 id', linkSrc.indexOf('opf-lk-review') >= 0 && /opfSegRenderReview\(/.test(linkSrc));

// ---- 5. 守卫与撤销 ----
section('5. 运行时守卫与撤销');
ok('五栏未齐时不跑（守卫函数在）', /交火处理需要先跑出这些栏目/.test(built));
ctx.ST.lkSnapshot = { skill: 'A', equip: 'B', item: 'C', asset: 'D', background: 'E' };
ctx.ST.results = { skill: 'A2', equip: 'B', item: 'C', asset: 'D2', background: 'E' };
ctx.undoPresetLinkage();
ok('撤销把改过的栏还原', ctx.ST.results.skill === 'A' && ctx.ST.results.asset === 'D', JSON.stringify(ctx.ST.results));
ok('撤销后快照清空', !ctx.ST.lkSnapshot);

// ---- 6. UI 与接线 ----
section('6. UI 与接线');
ok('① 页有交火按钮 id', built.indexOf('opf-lk-run') >= 0);
ok('① 页有撤销按钮 id', built.indexOf('opf-lk-undo') >= 0);
ok('报告框 id 存在', built.indexOf('opf-lk-report') >= 0);
ok('buildShell 挂载 addPresetLinkageUI', built.indexOf('addPresetLinkageUI(root)') >= 0);
ok('按钮文案：⚔ 交火处理 / ↩ 撤销交火改动', built.indexOf('⚔ 交火处理') >= 0 && built.indexOf('↩ 撤销交火改动') >= 0);

// ---- 7. 构建同步 ----
section('7. 构建同步');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
ok('index.js 与 src/ 同步（' + srcFiles.length + ' 分块）', stripStyles(built) === concat);
ok('37 排在 40-shell 之前', srcFiles.indexOf('37-preset-linkage.js') < srcFiles.indexOf('40-shell.js'));
// 分发副本只在工作区布局存在；仓库布局下跳过
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);
