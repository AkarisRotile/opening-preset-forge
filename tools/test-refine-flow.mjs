// ⑦ 核心精修：补丁引擎 / 保真校验 / 流程接线 验收（用真实 千爻核心2.0 当靶子）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadEjsCore } from './lib/card-fixtures.mjs';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rf-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { refineInit, refineScan, refineApplyPatch, refineFindAnchor, refineAnchorHint, refineLineDiff, refineFidelity, refineRenderDiff, refinePhrases, refinePaths, refineLoad, refineFormatAnalysis, refineFormatPlan, refineParsePatch, refineParseBlocks, refineParseGenBlocks, refineParseLocate, refineLocateByIntent, refineSim, refineTruncDiag, refineTaintPool, refineNamePool, refineFindTaint, refineFindNames, refineAnalysisTaint, refinePatchTaint, refineRefText, refineForPrompt, refineFromPrompt, refineEjsEscNote, refineReadSrc, refineSrcHealth, refineSrcDiag, refineIsDeleteType, refineIsExplicitDelete, refineSpanForDelete, REFINE_DEL_MARK, REFINE_ISOLATION, REFINE_GEN_SPEC, REFINE_LOCATE_SPEC, REFINE_HTML, REFINE_RULES, REFINE_ANALYZE_SPEC, REFINE_PLAN_SPEC, REFINE_PATCH_SPEC, DEST_EJS_STANDARD, PAGE_DEFS, ST };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

const CORE_INFO = loadEjsCore('艾莉亚');
const CORE = CORE_INFO.text;
console.log('靶子：' + CORE_INFO.name + ' ｜ ' + CORE.length + ' 字符 / ' + CORE.split('\n').length + ' 行');

console.log('\n===== A. 结构体检（脚本，零 AI）=====');
const sc = m.refineScan(CORE);
console.log(sc.text.split('\n').map(l => '    ' + l).join('\n'));
ok(!!sc.wrap && CORE.indexOf('<' + sc.wrap + '>') >= 0, '认出包裹标签 <' + sc.wrap + '>');
ok(sc.slots.length === 10, '十槽齐全（' + sc.slots.length + '/10）');
ok(sc.sections.length >= 5 && sc.sections.indexOf('定义') >= 0 && sc.sections.indexOf('关键能力') >= 0, '一级节切出真实节名（' + sc.sections.join(' / ') + '），代码行噪声已排除');
ok(/EJS 核心，正文由条件分支动态拼装/.test(sc.text), 'EJS 核心如实声明"顶层键切不准，交给 ① 整体分析"，不假装能切');
const plain = m.refineScan('<命定之诗>\n命定之诗:\n  定义: x\n  核心机制:\n    隐蔽原则:\n      - y\n</命定之诗>\n{{setvar::系统名::命定之诗}}');
ok(plain.top.length === 1 && plain.top[0] === '命定之诗', '静态核心：顶层键只认出与包裹标签同名的那一个（' + plain.top.join(',') + '）');
ok(plain.sections.join() === '定义,核心机制', '静态核心：一级节只收 2 空格层（定义/核心机制；隐蔽原则在 4 空格层，按标准它可作二级）');
ok(sc.sections.filter(x => /\/|<|\[/.test(x)).length === 0, '清单里不再混入 // 注释、[Oracle 之类的代码行');
ok(sc.ejsOpen === sc.ejsClose && sc.ejsOpen > 0, 'EJS 标签 <% 与 %> 数量相等（' + sc.ejsOpen + '）');

console.log('\n===== B. 补丁引擎：逐字唯一命中，all-or-nothing =====');
// 从当前靶子里挑一条「全篇只出现一次」的真实行当锚点，不写死某份旧核心的内容。
const anchor1 = CORE.split(/\r?\n/).find(l => /^ {6}- /.test(l) && l.trim().length > 20 && CORE.split(l).length - 1 === 1);
if (!anchor1) { console.log('✗ 靶子里找不到唯一的长行当锚点'); process.exit(1); }
const r1 = m.refineApplyPatch(CORE, [{ '类型': '后插', '锚点': anchor1, '新内容': '      - 【新测试能力】: 仅用于验收', '理由': '新增一条功能' }]);
ok(r1.ok && r1.applied.length === 1, '正常补丁：唯一锚点命中并应用');
const onlyChange = m.refineFidelity(CORE, r1.text, '新增一条功能');
ok(onlyChange.stats.add === 1 && onlyChange.stats.del === 0, '只新增 1 行、删除 0 行（未变动 ' + onlyChange.stats.same + ' 行）');
ok(r1.text.indexOf(anchor1) > 0 && r1.text.indexOf('【新测试能力】') > anchor1.length, '新内容插在锚点之后，锚点本身原样保留');

const r2 = m.refineApplyPatch(CORE, [{ '类型': '替换', '锚点': '{{setvar::', '新内容': 'X' }]);
ok(!r2.ok && /多次/.test(r2.failed[0].why), '锚点出现多次 → 拒绝并说明原因（绝不猜一处改）');

const r3 = m.refineApplyPatch(CORE, [{ '类型': '替换', '锚点': '这段文字原文里根本不存在啊', '新内容': 'x' }]);
ok(!r3.ok && /找不到/.test(r3.failed[0].why), '锚点找不到 → 拒绝');

const half = m.refineApplyPatch(CORE, [
  { '类型': '后插', '锚点': anchor1, '新内容': '      - 【甲】: a' },
  { '类型': '替换', '锚点': '不存在的锚点', '新内容': 'y' }
]);
ok(!half.ok && half.failed.length === 1, '一处失败即整体放弃（all-or-nothing，不会留半份改动）');
ok(half.text.indexOf('【甲】') >= 0, '（引擎内部仍会算出半成品文本，但调用方按 ok=false 拒绝落地）');

const r4 = m.refineApplyPatch(CORE, [{ '类型': '替换', '锚点': '{{setvar::', '新内容': '{{setvar::' }]);
ok(!r4.ok, '同内容替换同样要过唯一性校验（「{{setvar::」出现多次 → 拒绝）');

const pre = m.refineApplyPatch(CORE, [{ '类型': '前插', '锚点': '{{setvar::系统名::' + sc.wrap + '}}', '新内容': '# 追加说明' }]);
ok(pre.ok && /# 追加说明\n\{\{setvar::系统名/.test(pre.text), '前插：内容插在锚点之前');

console.log('\n===== C. 保真校验：把"绝对保持"变成可核对的事实 =====');
const bad = CORE
  .replace(/观察者的标记/g, '观察者的印记')                              // 既有短语被改写
  .replace(/stat_data\.主角\.状态效果/g, 'stat_data.主角.效果')
  .replace(/\{\{setvar::系统核心名::[^}]*\}\}\n?/g, '');
const fid = m.refineFidelity(CORE, bad, '随便改点什么');
const chk = {};
fid.checks.forEach(c => { chk[c.k] = c; });
ok(chk['包裹标签'].ok === true, '包裹标签未变 → ✓');
ok(chk['十槽存在性'].ok === false && /系统核心名/.test(chk['十槽存在性'].v), '槽位被删 → ⚠ 并点名是哪一个');
ok(chk['既有短语/口令'].ok === false && /观察者的标记/.test(chk['既有短语/口令'].v), '既有短语「观察者的标记」被改 → ⚠ 被点名（这正是"偷偷改坏功能"的信号）');
ok(chk['变量/状态路径'].ok === false && /状态效果/.test(chk['变量/状态路径'].v), '状态路径消失 → ⚠ 点名');
ok(chk['功能条目数'].ok === true, '功能条目数未减 → ✓');
ok(fid.stats.del >= 3, '行级 diff 记下删除 ' + fid.stats.del + ' 行');
const fid2 = m.refineFidelity(CORE, CORE, 'noop');
ok(fid2.checks.every(c => c.ok) && fid2.stats.add === 0 && fid2.stats.del === 0, '原文→原文：全部校验 ✓ 且 0 增 0 删（无误报）');
ok(fid2.stats.same === CORE.split(/\r?\n/).length, '未变动行数 = 总行数（' + fid2.stats.same + '）');

console.log('\n===== D. 行级 diff 与差异预览 =====');
const small = ['a', 'b', 'c', 'd', 'e'].join('\n');
const small2 = ['a', 'B', 'c', 'd', 'E', 'f'].join('\n');
const d = m.refineLineDiff(small, small2);
const st = { same: 0, add: 0, del: 0 };
d.forEach(o => st[o.t === 'same' ? 'same' : o.t]++);
ok(st.same === 3 && st.add === 3 && st.del === 2, 'LCS diff 正确：相同 3 / 新增 3（B,E,f）/ 删除 2（b,e）（实得 ' + JSON.stringify(st) + '）');
const pv = m.refineRenderDiff(small, small2, d);
ok(/-  b/.test(pv) && /\+  B/.test(pv) && /── 变更 2 ──/.test(pv), '差异预览输出两个变更块并带 - / + 标记');

console.log('\n===== E. 分析/改法的可读渲染 =====');
const fa = m.refineFormatAnalysis({ '条目名': '千爻', '系统名': '命定之爻', '一级节': ['定义', '关键能力'], '十槽': { '齐全': false, '缺': ['复活机制'] }, '功能清单': ['天机推演 = 占卜'], '人设要点': { '性格': '活泼' }, '口令与关键词': ['可要起卦'] });
ok(/· 系统名（包裹标签）：命定之爻/.test(fa) && /缺 复活机制/.test(fa) && /天机推演/.test(fa), '分析渲染成可读清单（含缺槽提示）');
const fp = m.refineFormatPlan({ '可否': '部分可以', '理解': '想加一个字段', '影响评估': [{ '点': '卦象卡片', '影响': '渲染正则需同步', '是否触及既有功能': '是' }], '拟定改法': [{ '位置': '天机推演-步骤4', '做法': '在 Verse 后加 Rumor' }], '冲突': ['正则未同步会显示原文'], '确认提示': '确认后只加一个字段' });
ok(/能否修改：部分可以/.test(fp) && /是否触及既有功能：是/.test(fp) && /冲突\/无法实现/.test(fp), '改法渲染含影响面/冲突/确认提示');

console.log('\n===== G. 分步执行 + 截断处理（本次实测问题）=====');
// 1) 分块格式解析（对截断友好）
const blk = [
  '###变更1',
  '类型: 后插',
  '锚点:',
  '<<<',
  anchor1,
  '>>>',
  '新内容:',
  '<<<',
  '<%_ { _%>',
  '  const a = 1;',
  '_%>',
  '>>>',
  '理由: 插入 EJS 守卫',
  '',
  '###变更2',
  '类型: 替换',
  '锚点:',
  '<<<',
  anchor1,
  '>>>',
  '新内容:',
  '<<<',
  anchor1 + '（改写）',
  '>>>',
  '理由: 改定义'
].join('\n');
const p1 = m.refineParsePatch(blk);
ok(p1.format === '分块' && p1.changes.length === 2 && p1.truncated === 0, '分块格式解析出 2 个变更');
ok(p1.changes[0]['新内容'].indexOf('<%_ { _%>') === 0 && p1.changes[0]['新内容'].indexOf('>>>') < 0, '新内容逐字取出（不含标记行）');
ok(p1.changes[1]['类型'] === '替换' && p1.changes[1]['锚点'] === anchor1, '锚点与类型正确');
ok(m.refineApplyPatch(CORE, p1.changes).ok, '分块解析出的变更能直接落地');

// 2) 截断：最后一块缺 >>> → 完整的块仍然可用，且能报出"1 块被截断"
const cutAt = blk.indexOf('###变更2') + blk.slice(blk.indexOf('###变更2')).indexOf('新内容:') + 30;
const cut = blk.slice(0, cutAt);                       // 在第二块的"新内容"中途截断
const p2 = m.refineParsePatch(cut);
ok(p2.changes.length === 1 && p2.truncated === 1, '分块格式被截断时：完整块仍可用 + 明确报出 1 块被截断（实得 changes=' + p2.changes.length + ' truncated=' + p2.truncated + '）');
ok(m.refineApplyPatch(CORE, p2.changes).ok, '只用完整的那些块也能安全落地');
const diag = m.refineTruncDiag(cut);
ok(/最后一块被截断/.test(diag) && /结尾 40 字符/.test(diag), '截断诊断指出标记不匹配并打印结尾片段');

// 3) 旧 JSON 格式仍然兼容
const p3 = m.refineParsePatch('```json\n{"变更":[{"类型":"后插","锚点":"' + anchor1.replace(/"/g, '\\"') + '","新内容":"X"}]}\n```');
ok(p3.format === 'JSON' && p3.changes.length === 1, '兼容旧的 JSON 补丁格式');
const p4 = m.refineParsePatch('{"变更":[{"类型":"替换","锚点":"a","新内容":"b"');
ok(p4.changes.length === 0 && p4.truncated === 1, '被截断的 JSON 判为截断（而不是"格式错误"）');

// 4) 分步机制接线
ok(/执行步骤/.test(m.REFINE_PLAN_SPEC) && /1200/.test(m.REFINE_PLAN_SPEC), '② 要求模型给出「执行步骤」并声明单步输出上限');
ok(/先判断这个改法需要几步/.test(m.REFINE_PLAN_SPEC) && /每步只做一件事/.test(m.REFINE_PLAN_SPEC), '② 写明"先判断几步、每步只做一件事"');
ok(/若某一步无论如何都无法在 1200 字符内完成/.test(m.REFINE_PLAN_SPEC), '② 覆盖"某步无法拆小"的兜底策略');
ok(/ST\.refine\.steps = st\.map/.test(src) && /ST\.refine\.working = src/.test(src), '② 解析分步计划并初始化工作稿');
ok(/\[本次只做这一步\]/.test(src) && /不要顺手做后面的步骤/.test(src), '③ 每轮只把当前步骤交给模型');
ok(/ST\.refine\.working = res\.text/.test(src) && /ST\.refine\.stepIndex = Math\.min\(si \+ 1, steps\.length\)/.test(src), '③ 落地后推进到下一步');
ok(/确认无误，执行第 /.test(src) && /全部步骤已完成/.test(src), '按钮文案随步骤推进（第 N/M 步 → 全部完成）');
ok(m.REFINE_HTML.indexOf('id="opf-rf-splitstep"') >= 0 && /Math\.max\(400, Math\.round\(cur \/ 2\)\)/.test(src), '「拆细本步」把输出上限减半并拆分该步');
ok(m.REFINE_HTML.indexOf('id="opf-rf-skipstep"') >= 0 && m.REFINE_HTML.indexOf('id="opf-rf-retrystep"') >= 0, '有「重新生成这一步」「跳过本步」');
ok(/先只处理已完整的/.test(src) && /本轮整份放弃/.test(src), '阶段 A 截断时弹窗让用户选"先处理已完整块"或"整份放弃"');
ok(/阶段 A（生成内容）：没能解析出可用的内容/.test(src) && /输出被截断 → 点「✂ 拆细本步/.test(src), '阶段 A 解析失败时给出"截断 vs 格式"两种原因与对策');
ok(/ST\.refine\.pendingGen = gen\.units/.test(src), '阶段 A 的内容先留存在 pendingGen（定位失败也不丢内容）');

// 5) 模型提示词里不再出现"我的电脑路径/文件名"
const modelFacing = [m.DEST_EJS_STANDARD, m.REFINE_RULES, m.REFINE_PLAN_SPEC, m.REFINE_PATCH_SPEC, m.REFINE_ANALYZE_SPEC].join('\n');
const leaks = ['docs/', 'reference_cn', 'features_cn', 'README', '@types', 'ST-Prompt-Template', 'JS-Slash-Runner', 'mde/ejs', '.md', '工作区', '来源：'];
const found = leaks.filter(x => modelFacing.indexOf(x) >= 0);
ok(found.length === 0, '模型可见的规范文本里不再出现文件名/路径/来源标记' + (found.length ? '：' + found.join('、') : ''));
ok(!/DEST_EJS_SOURCES/.test(src), '出处块（DEST_EJS_SOURCES）已按用户要求撤掉，规范不留任何"给人看"的附加段');

console.log('\n===== H. 锚点放宽 + 自动回灌（本次实测：锚点凭记忆写对不上）=====');
// ① 内部空白差异：模型凭记忆把 ": " 打成了 ":  "（不是原文的子串，只有空白归一才能对上）
const wrongIndent = anchor1.replace(': ', ':  ');
const f1 = m.refineFindAnchor(CORE, wrongIndent, '后插');
ok(CORE.indexOf(wrongIndent) < 0 && f1.ok && /空白归一/.test(f1.how), '内部空白不一致时按空白归一匹配上（' + (f1.how || f1.why) + '）');
ok(f1.degraded === true, '并如实标记为"近似定位"（不假装逐字命中）');
const ap1 = m.refineApplyPatch(CORE, [{ '类型': '后插', '锚点': wrongIndent, '新内容': '      - 【X】: y' }]);
ok(ap1.ok && ap1.degraded === 1, '近似定位能落地且报告 degraded 数');
ok(ap1.text.indexOf(anchor1) > 0, '原文被匹配到的那一段未被破坏');

// ② 行尾空格差异
const f2 = m.refineFindAnchor(CORE, anchor1 + '   ', '替换');
ok(f2.ok, '行尾多空格也能匹配');

// ③ 插入类退化为"按最长行定位"
const fakeMulti = '这段话原文里根本不存在\n' + anchor1 + '\n也不存在的一段';
const f3 = m.refineFindAnchor(CORE, fakeMulti, '后插');
ok(f3.ok && /最长行/.test(f3.how), '插入类：整体对不上时退化为按最长行定位（' + (f3.how || f3.why) + '）');
const f3r = m.refineFindAnchor(CORE, fakeMulti, '替换');
ok(!f3r.ok, '替换类绝不退化定位（避免误删原文）');
ok(!m.refineApplyPatch(CORE, [{ '类型': '替换', '锚点': fakeMulti, '新内容': 'x' }]).ok, '替换类对不上就整体放弃');

// ④ 唯一性仍然强制
const dupHit = m.refineFindAnchor(CORE, '{{setvar::', '替换');
ok(!dupHit.ok && dupHit.dup, '归一化后仍要求唯一（出现多次照样拒绝）');

// ⑤ "你是不是想找这段"：给出原文里最接近的真实片段
const memAnchor = '崩坏神意:\n  初始觉醒:\n    提示: 虚数空间向你敞开';
const HOST = [
  '<崩坏神意>',
  '崩坏神意:',
  '  初始觉醒:',
  '    提示: 虚数空间向你敞开，崩坏权能正在等待承载它的受体。',
  '    可选列表: 理之律者 / 空之律者'
].join('\n');
const hint = m.refineAnchorHint(HOST, memAnchor.slice(0, memAnchor.indexOf('\n    提示')));
ok(hint && hint.indexOf('崩坏神意:') === 0, '能在原文里找出最接近的真实片段（' + JSON.stringify(hint.split('\n')[0]) + '）');
const hint2 = m.refineAnchorHint(HOST, '完全不存在的锚点字串啊啊啊');
ok(!hint2 || /崩坏神意/.test(hint2), '完全对不上时要么给不出提示、要么给最接近的一段（不编造）');
const failRes = m.refineApplyPatch(HOST, [{ '类型': '后插', '锚点': '不存在的锚点', '新内容': 'x' }]);
ok(!failRes.ok && typeof failRes.failed[0].hint === 'string', '失败时带上 hint 字段供回灌');

// ⑥ 回灌接线：失败 → 记下 lastFailed → 下次提示词里带出"请用它当锚点"
ok(/ST\.refine\.lastFailed = res\.failed\.map/.test(src), '失败时记录 lastFailed（锚点/原因/最接近片段）');
ok(/请直接使用下面给出的原文片段作为锚点/.test(src) && /原文里最接近的一段实际是这样/.test(src), '下次生成时把这些片段回灌给模型');
ok(/锚点请从核心当前稿里\*\*复制粘贴\*\*/.test(src), '定位阶段提示词里有"复制粘贴、不要凭记忆手打"的锚点纪律');
ok(/ST\.refine\.lastFailed = null;/.test(src) && (src.match(/ST\.refine\.lastFailed = null;/g) || []).length >= 3, '成功/重新分析/回退时清掉过期的回灌提示');

// ⑦ ③ 阶段把整份工作稿交给模型（输入分两档：原文 60 万 / 工作稿 40 万）
ok(/var REFINE_INPUT_CAP = 600000;/.test(src) && /var REFINE_WORKING_CAP = 400000;/.test(src) && !/CTX_CAP/.test(src) && /当前稿过长已截断显示/.test(src), '③ 输入上限分两档：核心原文 60 万（REFINE_INPUT_CAP）、置入工作稿 40 万（REFINE_WORKING_CAP），旧 CTX_CAP 已移除，超限时仍明确告知模型"超出部分你看不到"');

// ⑧ 按钮可见性（本次实测：按钮被 display:none 藏住了）
ok(/id="opf-rf-retrystep">↻ 重新生成这一步/.test(m.REFINE_HTML), '「↻ 重新生成这一步」按钮在 HTML 里可见（不再默认 display:none）');
ok(/if \(r\) r\.style\.display = \(ST\.refine\.plan \|\| \(ST\.refine\.steps && ST\.refine\.steps\.length\)\) \? '' : 'none';/.test(src), '只要有改法/分步计划就显示它');
ok((src.match(/refineSyncButtons\(\);/g) || []).length >= 5, '失败、落地、分析、载入等路径都会刷新按钮状态（共 ' + (src.match(/refineSyncButtons\(\);/g) || []).length + ' 处）');

console.log('\n===== I. 材料隔离（② 世界书＝只读参考 / ⑦ 文本＝待改二创）=====');
// ① 参考池：只取"参考里有、目标里没有"的整行
const TARGET = [
  '<命定之爻>',
  '命定之爻:',
  '  定义: 千爻以星盘窥探天机，陪伴<user>的旅途。',
  '  关键能力:',
  '    - 【天机推演】: 消耗500FP起卦',
  '</命定之爻>',
  '{{setvar::系统名::命定之爻}}'
].join('\n');
const WORLD = [
  '变量更新规则:',
  '  stat_data.主角.好感度: 每次互动按 +1 到 +5 递增，上限 100，超过上限时不再增长但保留显示值。',
  '  stat_data.主角.背包: 写入时必须使用 insert 操作，路径必须以 /主角/背包 开头，禁止直接替换整个背包对象。',
  '战斗&生产规则:',
  '  攻击检定: 使用 d20 + 相关属性修正对抗目标防御，差值决定伤害档位。'
].join('\n');
const pool = m.refineTaintPool(TARGET, WORLD);
ok(pool.length >= 2, '参考池只收"参考里有、目标里没有"的长行（实得 ' + pool.length + ' 段）');
ok(pool.every(s => TARGET.indexOf(s) < 0), '目标里已有的行不会被当成参考独有');
ok(m.refineTaintPool(TARGET, TARGET).length === 0, '目标当参考时池为空（不会误报）');

// ② 分析串台：模型把世界规则写进了"这个核心的功能/一级节"
const names = m.refineNamePool(TARGET, WORLD);
const tainted = {
  '条目名': '命定之爻', '系统名': '命定之爻',
  '一级节': ['定义', '关键能力', '变量更新规则:'],                      // ← 世界书里的节名（名字层应抓到）
  '功能清单': ['好感度递增 = 每次互动 +1 到 +5，上限 100，超过上限时不再增长但保留显示值'],  // ← 换句话重述世界规则
  '机制要点': ['天机推演 = 消耗500FP起卦']
};
const t1 = m.refineAnalysisTaint(tainted, pool, names);
ok(t1.length >= 1, '抓到"把世界参考当核心内容"的分析串台（' + t1.length + ' 段：' + t1.join('、').slice(0, 60) + '）');
ok(t1.join(' ').indexOf('变量更新规则') >= 0, '把世界书的小节名当成核心一级节 → 按"名字层"点名');
const SIMTXT = '好感度递增 = 每次互动 +1 到 +5，上限 100，超过上限时不再增长但保留显示值';
const t1b = m.refineAnalysisTaint({ '功能清单': [SIMTXT] }, pool, names);
const sim0 = m.refineSim(SIMTXT, pool[0]);
ok(t1b.length >= 1 || sim0 > 0.4, '换句话重述世界规则也能被相似度层发现（相似度 ' + sim0.toFixed(2) + '）');
const clean = { '条目名': '命定之爻', '系统名': '命定之爻', '一级节': ['定义', '关键能力'], '功能清单': ['天机推演 = 消耗500FP起卦'], '机制要点': ['起卦消耗 500FP'] };
ok(m.refineAnalysisTaint(clean, pool, names).length === 0, '干净的分析结果不误报');

// ③ 补丁串台：把世界规则整段插进核心
const badChanges = [{ '类型': '后插', '锚点': '  定义: 千爻以星盘窥探天机，陪伴<user>的旅途。', '新内容': '  变量更新规则:\n  stat_data.主角.好感度: 每次互动按 +1 到 +5 递增，上限 100，超过上限时不再增长但保留显示值。' }];
const t2 = m.refinePatchTaint(badChanges, pool, names);
ok(t2.length >= 1 && t2.join(' ').indexOf('好感度') >= 0, '抓到"把世界规则整段搬进核心"的补丁串台（' + t2.length + ' 段）');
const okChanges = [{ '类型': '后插', '锚点': '  定义: 千爻以星盘窥探天机，陪伴<user>的旅途。', '新内容': '    - 【新能力】: 只属于千爻的占卜（原创内容）' }];
ok(m.refinePatchTaint(okChanges, pool, names).length === 0, '正常的原创新内容不误报');
ok(m.refineNamePool(TARGET, WORLD).indexOf('变量更新规则') >= 0 && m.refineNamePool(TARGET, WORLD).indexOf('好感度') < 0, '名字池只收"参考独有"的小节名（变量更新规则 ✓；目标里已有词不算）');
// ④ 提示词侧：两种材料的角色写死、目标文本被包起来
ok(/A\. 待修改的二创核心/.test(m.REFINE_ISOLATION) && /B\. 世界设定参考/.test(m.REFINE_ISOLATION), '隔离条款明确区分 A 待改核心 / B 世界参考');
ok(/R1\. 参考不是核心的一部分/.test(m.REFINE_ISOLATION) && /R3\. 不要"补全"/.test(m.REFINE_ISOLATION), 'R1/R3：参考不是核心的一部分、不要因为参考里有就替核心补上');
ok(/R4\. 两者口径不一致时/.test(m.REFINE_ISOLATION) && /不要自作主张改核心/.test(m.REFINE_ISOLATION), 'R4：口径冲突时不自作主张改核心，只在报告里指出');
ok(/R5\. 引用时标明来源/.test(m.REFINE_ISOLATION), 'R5：汇报时区分"核心原文/世界参考"');
ok(/\[世界设定参考·不可修改｜不是修改对象/.test(src), '世界书块的标题写明"不可修改·不是修改对象"');
ok(/<<<二创核心原文/.test(src) && /二创核心原文结束>>>/.test(src) && /<<<二创核心当前稿/.test(src), '① ② ③ 都用显式分隔符包住待改文本（③ 两阶段都用「当前稿」）');
ok(/\[待修改的二创核心（唯一的分析对象/.test(src) && /\[待修改的二创核心（唯一会被改动的对象）\]/.test(src), '标题里点名"唯一修改对象"');
ok(/不要\*\*把世界设定参考里的内容抄进来/.test(m.REFINE_GEN_SPEC), '阶段 A 的规范里声明"不要把参考内容抄进来"');
ok(/材料隔离核对：以下 /.test(src) && /只在存在于②页|只存在于②页/.test(src), '① 分析后给出材料隔离核对结论（串台时点名）');
ok(/在落刀之前/.test(src) && /材料隔离核对发现问题/.test(src), '③ 落地前先做隔离核对并拦下（需要用户确认才落地）');
ok(/材料隔离核对通过：新内容里没有出现/.test(src), '通过时也给出正面结论（可见、可核对）');
const dup2 = ['function refineTaintPool(', 'function refineFindTaint(', 'function refineAnalysisTaint(', 'function refinePatchTaint(', 'var REFINE_ISOLATION'].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup2.length === 0, '隔离相关的新声明无重复' + (dup2.length ? '：' + JSON.stringify(dup2) : ''));

console.log('\n===== J. 两阶段：先「生成内容」再「定位」（锚点抓不到也不丢内容）=====');
// 阶段 A 解析：###改动N / 类型 / 意图 / 内容 <<< … >>>
const genRaw = [
  '###改动1',
  '类型: 后插',
  '意图: 在「初始觉醒」列表之后加入状态机判定',
  '内容:',
  '<<<',
  '<%_ { _%>',
  '  const a = 1;',
  '_%>',
  '>>>',
  '',
  '###改动2',
  '类型: 前插',
  '意图: 在定义之前插入一句世界观补充',
  '内容:',
  '<<<',
  '  补充定义: 千爻来自东方龙裔一族',
  '>>>'
].join('\n');
const g1 = m.refineParseGenBlocks(genRaw);
ok(g1.ok && g1.units.length === 2 && g1.truncated === 0, '阶段 A 解析出 2 个改动单元（内容 + 意图 + 类型）');
ok(g1.units[0]['内容'].indexOf('<%_ { _%>') === 0 && g1.units[0]['内容'].indexOf('>>>') < 0, '内容逐字取出（不含标记行）');
ok(g1.units[0]['意图'].indexOf('初始觉醒') >= 0 && g1.units[1]['类型'] === '前插', '类型与意图都解析正确');
ok(!/<<</.test(JSON.stringify(g1.units)), '解析结果里不含分隔标记');

// 阶段 B 解析：###定位N / 锚点 <<< … >>> / 说明
const locRaw = [
  '###定位1',
  '锚点:',
  '<<<',
  '  定义: 千爻以星盘窥探天机，陪伴<user>的旅途。',
  '  关键能力:',
  '>>>',
  '说明: 放在「初始觉醒」列表之后',
  '',
  '###定位2',
  '锚点:',
  '<<<',
  '（找不到）',
  '>>>',
  '说明: 当前稿里没有与之对应的章节'
].join('\n');
const l1 = m.refineParseLocate(locRaw);
ok(l1.ok && l1.anchors.length === 2, '阶段 B 解析出 2 条定位');
ok(l1.anchors[0]['锚点'].indexOf('定义: 千爻') === 0 && l1.anchors[0]['说明'].indexOf('初始觉醒') >= 0, '锚点与说明都解析正确');
ok(l1.anchors[1]['锚点'] === '', '「（找不到）」被识别为空锚点（而不是当成锚点文本）');

// 截断：末块缺 >>> 时，完整的块仍可用
const cutGen = genRaw.slice(0, genRaw.indexOf('###改动2') + 20);
const g2 = m.refineParseGenBlocks(cutGen);
ok(g2.units.length === 1 && g2.truncated === 1, '阶段 A 被截断时：完整块可用 + 报出 1 块被截断（实得 ' + g2.units.length + '/' + g2.truncated + '）');

// 脚本兜底定位：用"意图"里的节名在当前稿里找唯一一行
const work = ['<命定之爻>', '命定之爻:', '  初始觉醒:', '    可选列表: 理之律者 / 空之律者', '  定义: x', '</命定之爻>'].join('\n');
const fb = m.refineLocateByIntent(work, '在「初始觉醒」列表之后加入状态机判定');
ok(fb.indexOf('初始觉醒:') >= 0, '脚本兜底：按意图里的节名定位到「初始觉醒」（' + JSON.stringify(fb.split('\n')[0]) + '）');
ok(m.refineLocateByIntent(work, '随便说点什么没有节名的话') === '', '没有可定位的节名时返回空（不瞎猜）');

// 流程接线：两阶段都接上、内容留存、可只重跑定位
ok(/REFINE_GEN_SPEC/.test(src) && /REFINE_LOCATE_SPEC/.test(src), '两个阶段的规范都注入了');
ok(/在给定文本里定位/.test(src) && /不改写、不补充、不引用任何其它资料/.test(src), '阶段 B 的系统提示词把角色限死为"只定位、不引用其它资料"');
ok(/只给你「核心当前稿 \+ 本次改动清单」，不带世界参考/.test(src) || /只给「核心当前稿 \+ 本次改动清单」/.test(src) || /本阶段不要读任何其它资料/.test(src), '阶段 B 的输入只有核心当前稿 + 改动清单（不带世界参考）');
ok(/refineApply\('locate'\)/.test(src) && m.REFINE_HTML.indexOf('id="opf-rf-relocate"') >= 0, '有「📍 只重跑定位」按钮（沿用已生成的内容，不重新写）');
ok(/var gen = locateOnly[\s\S]{0,120}ST\.refine\.pendingGen/.test(src), 'locate 模式直接沿用 pendingGen，不重新生成内容');
ok(/如果没有定位到位置/.test(src) || /没能定位到插入位置/.test(src), '定位失败时明确说明"内容已写好、只是位置待定"');
ok(/ST\.refine\.pendingLoc = merged/.test(src), '定位结果留在 pendingLoc（便于复核）');
ok(/阶段 A（生成内容）/.test(src) && /阶段 B · 正在定位插入位置/.test(src), '状态行分别报告两个阶段');
ok(/merged\.filter\(function \(x\) \{ return \/兜底\/\.test\(x\._how\); \}\)/.test(src), '记录有多少处靠脚本兜底定位');
const dup3 = ['function refineParseGenBlocks(', 'function refineParseLocate(', 'function refineLocateByIntent(', 'function refineNamePool(', 'function refineFindNames(', 'function refineSim(', 'var REFINE_GEN_SPEC', 'var REFINE_LOCATE_SPEC'].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup3.length === 0, '两阶段相关的新声明无重复' + (dup3.length ? '：' + JSON.stringify(dup3) : ''));

console.log('\n===== K. EJS 转义（发出去前转义、拿回来还原）=====');
// 起因：核心里全是 <%_ … _%>，提示词经过酒馆管线时被 ST-Prompt-Template 当 EJS 执行掉，
// 模型收到的是"十个换行"（本地结构体检却正常，因为那是直接读文本框算的）。
const EJS = '<%_ { _%>\n<%_ if (getMessageVar(\'stat_data.主角\') == null) { _%>\n  定义: x\n<%_ } _%>\n<%_ } _%>';
const esc = m.refineForPrompt(EJS);
ok(esc.indexOf('<%') < 0 && esc.indexOf('%>') < 0, '转义后不含任何裸的 <% 或 %>（宿主引擎无从执行）');
ok(esc.indexOf('&lt;%_ { _%&gt;') === 0, '开头被转义为 &lt;%_ { _%&gt;');
ok(m.refineFromPrompt(esc) === EJS, '还原后与原文逐字一致（往返无损）');
ok(m.refineFromPrompt('正文里的 &lt; 不该被误还原') === '正文里的 &lt; 不该被误还原', '只还原 &lt;% 与 %&gt; 两条窄映射，不误伤普通 &lt;');
ok(/本文含 4 处 EJS 标签/.test(m.refineEjsEscNote(EJS)), '提示词里会告知模型"已转义、输出请沿用同样写法"（实得：' + m.refineEjsEscNote(EJS).slice(0, 46) + '…）');
ok(m.refineEjsEscNote('纯文本没有 EJS') === '', '不含 EJS 时不加这段说明');

// 模型回来的锚点/内容若带转义 → 必须还原，否则对不上真实文本
const anchorEsc = m.refineForPrompt('  定义: x\n<%_ } _%>');            // 模型照抄的是转义后的文本
const ap = m.refineApplyPatch(EJS, [{ '类型': '后插', '锚点': anchorEsc, '新内容': '  新增: &lt;%_ x _%&gt;' }]);
ok(ap.ok, '带转义的锚点经还原后能在原文里命中（' + (ap.ok ? '命中' : ap.failed[0].why) + '）');
ok(ap.text.indexOf('<%_ x _%>') > 0, '新内容里的转义被还原成真实 EJS 标签后才落地');
const g3 = m.refineParseGenBlocks('###改动1\n类型: 后插\n意图: x\n内容:\n<<<\n&lt;%_ y _%&gt;\n>>>');
ok(g3.units[0]['内容'] === '<%_ y _%>', '阶段 A 解析出的内容已还原（&lt;% → <%）');
const l3 = m.refineParseLocate('###定位1\n锚点:\n<<<\n&lt;%_ if (a) { _%&gt;\n>>>\n说明: x');
ok(l3.anchors[0]['锚点'] === '<%_ if (a) { _%>', '阶段 B 解析出的锚点已还原');

// 所有"把待改文本嵌进提示词"的地方都必须转义（这是本次事故的根因，必须全接上）
const embedPoints = (src.match(/refineForPrompt\(/g) || []).length;
ok(embedPoints >= 6, '① ② ③（阶段 A/B）与改动清单共 6 处嵌入全部走转义（实得 ' + embedPoints + ' 处）');
ok(!/'<<<二创核心原文\\n' \+ src\.slice/.test(src) && !/'<<<二创核心当前稿\\n' \+ ctxText/.test(src), '没有漏网的"直接拼接未转义文本"');
ok(/refineFromPrompt\(content\)/.test(src) && /refineFromPrompt\(anchor\)/.test(src), '解析阶段 A 内容 / 阶段 B 锚点时都做了还原');
ok(/var anchor = refineFromPrompt\(String\(ch\['锚点'\]/.test(src), '通用补丁应用路径也对锚点做还原');

// 读取路径 + 硬校验 + 诊断
ok(/function refineReadSrc\(syncBack\)/.test(src) && (src.match(/refineReadSrc\(\)/g) || []).length >= 5, '所有步骤统一走 refineReadSrc（框里有就用框里的，框里空而状态里有就用状态并回填）');
ok(/refineSrcHealth\(src\)\.ok/.test(src) && /没有发送请求/.test(src), '内容为空/过短时拒绝发送，而不是发出一个空请求');
ok(m.REFINE_HTML.indexOf('id="opf-rf-srcchk"') >= 0 && m.REFINE_HTML.indexOf('id="opf-rf-srcout"') >= 0, '有「🔍 读一下文本框」诊断按钮与面板');
ok(/文本框 ' \+ this\.value\.length \+ ' 字符/.test(src), '输入时就实时显示"文本框 N 字符 / M 行"（粘贴没落进去能立刻发现）');
ok(/if \(!refineReadSrc\(false\)\.trim\(\)\) refineCacheRestore\(\)/.test(src), '页面打开时只在框为空时回填缓存，绝不覆盖已粘贴内容');

console.log('\n===== F. 提示词铁律与流程接线 =====');
ok(/禁止输出整份文件/.test(m.REFINE_RULES) && /逐字存在且唯一/.test(m.REFINE_RULES) && /不许动|不要去动/.test(m.REFINE_RULES), '铁律：禁全文重写 + 锚点必须逐字唯一 + 不许动无关内容');
ok(/只描述"它现在是什么"/.test(m.REFINE_ANALYZE_SPEC), '① 分析只读（不许顺手改）');
ok(/本步\*\*不许输出任何正文改动\*\*/.test(m.REFINE_PLAN_SPEC) && /影响评估/.test(m.REFINE_PLAN_SPEC), '② 只出改法与影响评估，不动正文');
ok(/###变更1/.test(m.REFINE_PATCH_SPEC) && /类型: 替换\|后插\|前插/.test(m.REFINE_PATCH_SPEC), '③ 输出补丁（三类操作 + 分块格式，对截断友好）');
ok(/输出前逐条核对/.test(m.REFINE_PATCH_SPEC) && /不要超过 1200 字符/.test(m.REFINE_PATCH_SPEC), '③ 含自检清单与本步输出上限');
ok(m.PAGE_DEFS.some(p => p.id === 'refine' && /核心精修/.test(p.label)), '新增页 ⑦ 核心精修（占位页顺延为 ⑧⑨⑩）');
ok(m.PAGE_DEFS.some(p => p.id === 'atelier' && /造物工坊/.test(p.label)), '⑧ 已换成实页「造物工坊」（v1.16.0）');
ok(m.PAGE_DEFS.some(p => p.id === 'settings' && /设置/.test(p.label)), '⑨ 换成实页「⚙ 设置」（生成传输/API/模型独立成页）');
ok(m.PAGE_DEFS.filter(p => p.ph).length === 0, '占位页已清空（v1.27 起 p6 已从 PAGE_DEFS 删除）');
['opf-rf-src','opf-rf-file','opf-rf-fromdest','opf-rf-scan','opf-rf-analyze','opf-rf-analysis','opf-rf-req','opf-rf-plan','opf-rf-suggest','opf-rf-planout','opf-rf-apply','opf-rf-retrystep','opf-rf-relocate','opf-rf-splitstep','opf-rf-skipstep','opf-rf-rollback','opf-rf-applyout','opf-rf-fidelity','opf-rf-diff','opf-rf-result','opf-rf-copy','opf-rf-download','opf-rf-reload','opf-rf-status','opf-rf-ejslint','opf-rf-ejsstd','opf-rf-ejsout','opf-rf-ejsstdbox'].forEach(id => {
  const inHtml = m.REFINE_HTML.indexOf('id="' + id + '"') >= 0;
  // 接线可以是字面量 getEl('<id>')，也可以是 render/清空这类按 id 变量批量取值
  const wired = new RegExp("getEl\\('" + id + "'\\)").test(src) || new RegExp("'" + id + "'").test(src);
  if (!inHtml || !wired) { console.log('    ✗ ' + id + ' html=' + inHtml + ' wired=' + wired); fail++; }
});
ok(true, '22 个 UI id 均已定义并接线');
const ids = [...m.REFINE_HTML.matchAll(/id="(opf-rf-[a-z0-9]+)"/g)].map(x => x[1]);
const used = [...new Set([...src.matchAll(/getEl\('(opf-rf-[a-z0-9]+)'\)/g)].map(x => x[1]))];
ok(used.filter(u => ids.indexOf(u) < 0).length === 0, '没有引用未定义的 id（孤儿：' + (used.filter(u => ids.indexOf(u) < 0).join(',') || '无') + '）');
ok(/refineApplyPatch\(ST\.refine\.working, usable\)/.test(src) && /if \(!res\.ok && hardFailed\.length\)/.test(src), '流程在补丁校验失败时明确放弃，不落地半成品');
ok(/delFailed/.test(src) && /refineIsDeleteType/.test(src), '删除失败不连累整份补丁（单列出来提示重试，其余改动照常落地）');
// 删除契约：这条链是"AI 改完只会叠加"的根治点，逐项钉住
ok(/var REFINE_DEL_MARK = '<<<删除>>>'/.test(src) || /REFINE_DEL_MARK = '<<<删除>>>'/.test(src), '删除标记常量已定义');
ok(/function refineIsDeleteType/.test(src) && /function refineIsExplicitDelete/.test(src), '删除类型判定已实现');
ok(/function refineSpanForDelete/.test(src), '删除范围只吃锚点所在行（不做向外扩张的段落吞噬）');
ok(/先做插入，再做替换，最后做删除/.test(src), '应用顺序：插入 → 替换 → 删除');
ok(/要删除请把类型写成「删除」/.test(src), '空内容但没声明删除时仍判失败（不把"模型忘写"误当删除）');
ok(/删除类允许内容为空/.test(src), '解析侧允许删除类内容为空');
ok(/refineIsDeleteType\(String\(f\.ch && f\.ch\['类型'\]/.test(src), '删除失败在 UI 侧被单独归类');
ok(/refineFidelity\(src, ST\.refine\.working, req\)/.test(src) && /refineRenderDiff\(src, ST\.refine\.working/.test(src), '落地后自动跑保真校验与差异预览（对比"原始文本 vs 当前工作稿"）');
ok(/原始文本一直是原文/.test(src) && /↩ 回退到原文/.test(m.REFINE_HTML), '原文永不被覆盖，随时可回退（补丁只生成工作稿）');
ok(/bindRefinePage\(\);/.test(src.slice(src.indexOf('function buildShell'))), '页面初始化已绑定');
const dup = ['function refineApplyPatch(', 'function refineFidelity(', 'function refineLineDiff(', 'function refineScan(', 'function bindRefinePage(', 'function refineAnalyze(', 'function refinePlan(', 'function refineApply('].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup.length === 0, '无重复顶层声明' + (dup.length ? '：' + JSON.stringify(dup) : ''));

// ---------------------------------------------------------------- L. 删除契约（"AI 只叠加、删不掉"的根治）
// 用户实测：因为做了防破坏性更新，AI 改完不会删掉原来错的内容，而是直接叠起来。
// 这里逐条钉住"删"这条路真的通、且不能误删、也不能把"模型忘写"当成删除。
console.log('\n===== L. 删除契约：删得掉、删得准、不误删 =====');
const SRC_L = [
  '包裹: <测试>',
  '核心机制:',
  '  隐蔽原则: 不得暴露身份',
  '  旧说明: 这一段是上一轮叠加出来的重复内容',
  '  keep: 这一行必须原样保留',
  '口令: 天亮了'
].join('\n');
const apply1 = (changes, text) => m.refineApplyPatch(text || SRC_L, changes);
// ① 基本的两种删除写法
const rDelType = apply1([{ '类型': '删除', '锚点': '  旧说明: 这一段是上一轮叠加出来的重复内容', '新内容': '' }]);
ok(rDelType.ok && rDelType.deleted === 1, '类型＝删除：整行被删掉（' + rDelType.deleted + ' 行）');
ok(rDelType.text.indexOf('旧说明') < 0, '删掉的行确实从文本里消失了');
ok(rDelType.text.indexOf('隐蔽原则') >= 0 && rDelType.text.indexOf('口令: 天亮了') >= 0, '邻行一个字都没动');
ok(rDelType.applied[0].delLines === 1 && /旧说明/.test(rDelType.applied[0].delText), '删除结果如实记录（UI 才能显示"删掉了什么"）');
const rDelMark = apply1([{ '类型': '替换', '锚点': '  旧说明: 这一段是上一轮叠加出来的重复内容', '新内容': m.REFINE_DEL_MARK }]);
ok(rDelMark.ok && rDelMark.text.indexOf('旧说明') < 0, '新内容里写 <<<删除>>> 也能删（模型更爱这么写）');
// ② 不许把"模型忘写新内容"当成删除
const rEmpty = apply1([{ '类型': '替换', '锚点': '  旧说明: 这一段是上一轮叠加出来的重复内容', '新内容': '' }]);
ok(!rEmpty.ok && /要删除请把类型写成「删除」/.test(rEmpty.failed[0].why), '空内容但没声明删除 → 判失败并给出正确写法（不误删）');
ok(rEmpty.text === SRC_L, '这一处失败时文本没被动过');
// ③ 删除的边界：只吃锚点所在行，绝不吃邻行
const rMulti = apply1([{ '类型': '删除', '锚点': '  隐蔽原则: 不得暴露身份\n  旧说明: 这一段是上一轮叠加出来的重复内容', '新内容': '' }]);
ok(rMulti.ok && rMulti.text.indexOf('隐蔽原则') < 0 && rMulti.text.indexOf('旧说明') < 0 && rMulti.text.indexOf('keep') >= 0,
  '多行锚点＝整段删除，范围外的行保留');
// ④ 锚点写歪（凭记忆抄）时：单行删除允许近似定位，多行删除不许（防误删）
// 注意用"多余缩进/空格差异"造近似：删掉一个字符反而会被归一化匹配上，那不算近似定位
const rDeg = apply1([{ '类型': '删除', '锚点': '    旧说明: 这一段是上一轮叠加出来的重复内容  ', '新内容': '' }]);
ok(rDeg.ok && /近似|差异/.test(rDeg.applied[0].how) && rDeg.text.indexOf('旧说明') < 0, '单行删除的锚点有空白差异时按最长行近似定位并删掉（标为近似：' + (rDeg.applied[0] && rDeg.applied[0].how) + '）');
const rDegMulti = apply1([{ '类型': '删除', '锚点': '隐蔽原则: 不得暴露身份\n旧说明: 这一段是上一轮叠加出来的重复内X', '新内容': '' }]);
ok(!rDegMulti.ok && /多行锚点必须逐字命中/.test(rDegMulti.failed[0].why), '多行删除锚点没命中 → 拒绝（宁可不动，也不连带删掉邻行）：' + rDegMulti.failed[0].why.slice(0, 40));
// ⑤ 应用顺序：插入先做，删除最后做（删除会缩短文本，先删可能让后面的锚点找不到）
const rOrder = apply1([
  { '类型': '后插', '锚点': '  隐蔽原则: 不得暴露身份', '新内容': '  新规则: 第一轮叠加出来的错内容' },
  { '类型': '删除', '锚点': '  新规则: 第一轮叠加出来的错内容', '新内容': '' }
]);
ok(rOrder.ok && rOrder.text.indexOf('新规则') < 0 && rOrder.applied.length === 2,
  '插入 → 删除 的顺序正确（先插入的内容也能在同一批里被删掉）');
// ⑥ 删除失败不连累其它改动（不再"整份放弃"）
const rPartial = apply1([
  { '类型': '替换', '锚点': '口令: 天亮了', '新内容': '口令: 天黑了' },
  { '类型': '删除', '锚点': '这一行原文里根本不存在', '新内容': '' }
]);
ok(!rPartial.ok && rPartial.applied.length === 1 && rPartial.failed.length === 1, '一处删除失败时，其余改动仍然被应用（ok=false 供 UI 提示）');
ok(rPartial.text.indexOf('天黑了') >= 0 && rPartial.text.indexOf('这一行原文里根本不存在') < 0, '成功的替换落地，失败的删除没有留下垃圾');
ok(m.refineIsDeleteType('删除') && !m.refineIsDeleteType('替换'), '删除类型判定只认删除语义');
ok(m.REFINE_PATCH_SPEC.indexOf(m.REFINE_DEL_MARK) >= 0 && /接在旧内容后面凑成一段/.test(m.REFINE_PATCH_SPEC),
  '补丁规范里写明删除写法（真标记，不是 undefined），并明确禁止"把新内容接在旧内容后面"');
ok(m.REFINE_RULES.indexOf('被点名要改或要删的部分必须真的改掉、真的删掉') >= 0, '铁律里补上"该删的必须真删"（原来只说原文不许动）');

// ---------------------------------------------------------------- M. 2026-12-02 四处修复回归（堆叠根因 / 进度推进 / 保真失真 / 缓存丢进度）
console.log('\n===== M. 堆叠与保真四处修复回归 =====');
// M1 两阶段规范必须教「删除」——这是"旧 EJS 不删、新 EJS 一直加"的根因
ok(/前插\|后插\|替换\|删除/.test(m.REFINE_GEN_SPEC), 'GEN_SPEC 类型行包含「删除」（原来只有前插/后插/替换，删除意图直接蒸发）');
ok(m.REFINE_GEN_SPEC.indexOf(m.REFINE_DEL_MARK) >= 0 && /叠加/.test(m.REFINE_GEN_SPEC), 'GEN_SPEC 写明删除写法并禁止新旧内容叠加');
ok(/删除类怎么定位/.test(m.REFINE_LOCATE_SPEC) && /要被删掉的那一段原文/.test(m.REFINE_LOCATE_SPEC), 'LOCATE_SPEC 教模型给删除单元圈"删哪段"的锚点');
// GEN 解析：删除类空内容必须保留为一个单元（不被当残次品丢弃），整条删除链才存在
const gDel = m.refineParseGenBlocks(['###改动1', '类型: 删除', '意图: 删掉旧版结算', '内容:', '<<<', '>>>', '', '###改动2', '类型: 后插', '意图: 加新版', '内容:', '<<<', '新版结算 v2', '>>>'].join('\n'));
ok(gDel.units.length === 2 && m.refineIsDeleteType(gDel.units[0]['类型']) && gDel.units[0]['内容'] === '' && gDel.truncated === 0,
  'GEN 阶段的删除单元（空内容）被保留而不是丢弃（实得 ' + gDel.units.length + ' 单元 / truncated=' + gDel.truncated + '）');
// 两阶段端到端：GEN 出删除 + 后插，merged 后能真正删旧增新（复现用户堆叠场景的正确解法）
const WORK_M = ['<X>', '  旧版结算逻辑 v1', '  保留行', '</X>'].join('\n');
const mergedM = gDel.units.map((u, i) => ({ '类型': u['类型'], '锚点': i === 0 ? '  旧版结算逻辑 v1' : '  保留行', '新内容': u['内容'], '理由': u['意图'] }));
const resM = m.refineApplyPatch(WORK_M, mergedM);
ok(resM.ok && resM.text.indexOf('旧版') < 0 && resM.text.indexOf('新版结算 v2') >= 0, '删除+后插同批落地：旧 EJS 消失、新 EJS 在位，不堆叠');
// 非删除类空内容仍要丢弃（别把"模型忘写"误当删除，这条旧契约不能回退）
const gEmpty = m.refineParseGenBlocks('###改动1\n类型: 替换\n意图: x\n内容:\n<<<\n   \n>>>');
ok(gEmpty.units.length === 0 && gEmpty.truncated === 1, '非删除类空内容仍判截断丢弃（删除的宽松只给删除类型）');

// M2 保真校验 EJS 标签配对：变量交叉修复后，改后真失衡必须 ok=false（旧实现恒为 true）
const balanced = '<X>\n<%_ if (a) { _%>\n  定义: x\n<%_ } _%>\n</X>';
const unbalanced = balanced + '\n<%_ 裸开标签没闭合 _%>'.replace(' _%>', '');   // 多一个 <% 而没有配对的 %>
ok(m.refineFidelity(balanced, balanced, 'noop').checks.find(c => c.k === 'EJS 标签配对').ok === true, '标签平衡：配对项 ok=true（无误报）');
const fidBad = m.refineFidelity(balanced, unbalanced, '加一段');
const pairChk = fidBad.checks.find(c => c.k === 'EJS 标签配对');
ok(pairChk.ok === false && /失衡|⚠/.test(pairChk.v), '改后标签未闭合：配对项 ok=false 且文案报警（旧实现这里漏检，恒报通过）');
const fidNoop = m.refineFidelity(balanced, balanced, 'noop');
ok(fidNoop.checks.every(c => c.ok), '原文→原文仍全部 ✓（修复没引入误报）');

// M3 删除失败不推进进度（源码接线钉死；纯 UI 编排靠浏览器交互，这里钉关键判定）
ok(/var partial = delFailed\.length > 0/.test(src) && /if \(cur && !partial\) \{ cur\.done = true/.test(src), '删除失败时 partial=true，本步不标 done、不推进 stepIndex');
ok(/cur\.partial = true/.test(src) && /部分落地，待重试/.test(src), '部分落地的步骤打 ◐ 标记并在进度清单注明');
ok(/本步在删除落地前不计完成、进度不推进，别带着未删的旧内容继续下一步/.test(src) && /别直接继续/.test(src), '删除失败的提示明确告诉用户别带着旧内容继续下一步');

// M4 缓存必须存/取 working、steps、stepIndex（刷新不再丢分步进度）
ok(/working: ST\.refine\.working, steps: ST\.refine\.steps, stepIndex: ST\.refine\.stepIndex/.test(src), 'refineCacheSave 落盘 working/steps/stepIndex');
ok(/ST\.refine\.working = c\.working \|\| c\.result \|\| ''/.test(src) && /ST\.refine\.steps = Array\.isArray\(c\.steps\)/.test(src) && /typeof c\.stepIndex === 'number'/.test(src), 'refineCacheRestore 恢复三字段，且对旧缓存（无此字段）安全回退');

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
