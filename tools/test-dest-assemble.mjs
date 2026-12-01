// 脚本封装验收：用真实核心当"标准答案"，反推分段 → 脚本拼装 → 与原文比对
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadWorldbook } from './lib/card-fixtures.mjs';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-destasm-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { destAssemble, destFinalizeScript, destExtractSlots, destShiftIndent, destSegCleanup, destCleanMarkdown, destFrameValue, destGuessSystemName, destLint, destBuildFrame, destSlotValue, destReviewSegId, destInit, destDraftRestore, DEST_HTML, RX_HTML, ST };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

const wb = loadWorldbook();   // 直接从 _gh/Destined-Poem-Card 的现行世界书清单合成
const cores = Object.values(wb.entries).filter(e => e && e.content && /命定系统/.test(e.comment || '') && e.content.length > 1500 && /语言格式/.test(e.content));

console.log('===== A. 纯函数：缩进平移 / 槽位抽取 / 标签行剥离 =====');
ok(m.destShiftIndent('a\n  b\n    c', 2) === '  a\n    b\n      c', '缩进平移：整体 +2，相对层级不变');
ok(m.destShiftIndent('    a\n      b\n', 4) === '    a\n      b', '缩进平移：先去掉公共最小缩进再加基数（幂等）');const slotTxt = [
  '{{setvar::系统名::命定之诗}}',
  '{{setvar::技能获取系统优势::',
  '# 命定之诗的加护',
  '  - 通过书本/传授，<user>因命定之灵可消耗FP瞬间学会',
  '}}',
  '{{setvar::复活机制::<复活机制> 核心: x 复活消耗: y </复活机制>}}'
].join('\n');
const got = m.destExtractSlots(slotTxt);
ok(got.order.length === 3, '抽出 3 个槽位（实得 ' + got.order.length + '）');
ok(got.map['技能获取系统优势'].split('\n').length === 4 && /\}\}$/.test(got.map['技能获取系统优势']), '多行槽位整块保留（含换行与结尾 }}）');
const nested = m.destExtractSlots('{{setvar::A::前置 {{setvar::B::x}} 后置}}');
ok(nested.order.length === 1 && /B::x/.test(nested.map['A']) && /后置/.test(nested.map['A']), '值里出现嵌套花括号时不会提前截断（整块保留到真正的结尾）');
ok(m.destSegCleanup('【契约与核心机制】\n定义: 源自虚海', { id: 'pact', title: '契约与核心机制', short: '' }) === '定义: 源自虚海', '剥离模型抄回来的分段名标签行');
ok(m.destSegCleanup('- 契约与核心机制：\n定义: x', { id: 'pact', title: '契约与核心机制', short: '' }) === '定义: x', '列表式标签行也能剥掉');
ok(m.destSegCleanup('定义: 源自虚海', { id: 'pact', title: '契约与核心机制', short: '' }) === '定义: 源自虚海', '「定义:」不是标签行，绝不能被吃掉');

console.log('\n===== B. 真实核心反推：把成品拆成分段，再让脚本拼回去 =====');
function splitRealCore(content, sysName, coreName) {
  // 用真实成品反推分段（按一级节切，模拟"分段初稿"的输出；不丢任何内容行）
  const iFp = content.search(/^ *命运点数/m);
  const iSp = content.search(new RegExp('^ *' + coreName + ':$', 'm'));
  const iVo = content.search(new RegExp('^ *' + coreName + '语言格式:', 'm'));
  const iClose = content.indexOf('</' + sysName + '>');
  const iOpenEnd = content.indexOf('\n') + 1;
  const headEnd = content.indexOf('\n' + sysName + ':') + 1;
  const bodyStart = content.indexOf('\n', headEnd + sysName.length) + 1;
  const strip = (t) => t.split(/\r?\n/).map(l => l.replace(/^ +/, '')).join('\n').replace(/^\n+|\n+$/g, '');
  return {
    frame: ['系统名: ' + sysName, '系统核心名: ' + coreName, '系统核心: ' + content.match(/注释名|核心/), '原型出处: 原创', '一句话概念: 见定义节'].join('\n'),
    pact: strip(content.slice(bodyStart, iFp)),
    fp: strip(content.slice(content.indexOf('\n', iFp) + 1, iSp)),
    spirit: strip(content.slice(content.indexOf('\n', iSp) + 1, iVo)),
    voice: strip(content.slice(content.indexOf('\n', iVo) + 1, iClose)),
    slots: content.slice(iClose).split(/\r?\n/).filter(l => l.trim() !== '</' + sysName + '>' && l.trim() !== '').join('\n').trim()
  };
}
const real = cores.find(e => /梅林核心/.test(e.comment)) || cores[0];
const realSys = '命定之诗', realCore = '命定之灵';
const segs = splitRealCore(real.content, realSys, realCore);
m.destInit();
m.ST.dest.segs = segs;
const asm = m.destAssemble();
console.log('  真实核心：' + real.comment + ' ｜ 原文 ' + real.content.length + ' 字符 → 拼装 ' + asm.body.length + ' 字符');
// 内容零丢失：原文里每一行正文（去掉缩进与 ** 装饰后）都必须出现在拼装结果里
const normLines = (t) => m.destCleanMarkdown(t).text.split(/\r?\n/).map(l => l.trim().replace(/\*\*/g, ''))
  .filter(l => l && !/^<\/?[^>]+>$/.test(l) && !new RegExp('^' + realSys + ':$').test(l)
    && !new RegExp('^' + realCore + '(:|语言格式:)$').test(l) && !/^命运点数\(FP\):$/.test(l) && !/^\{\{setvar::/.test(l));
const want = normLines(real.content);
const have = new Set(normLines(asm.body));
const lost = want.filter(l => !have.has(l));
ok(lost.length === 0, '原文 ' + want.length + ' 行正文全部保留在拼装结果里' + (lost.length ? '（丢了 ' + lost.length + ' 行：' + lost.slice(0, 3).join(' / ') + '）' : ''));
ok(asm.body.indexOf('<命定之诗>') === 0, '开头是包裹标签 <命定之诗>');
ok(asm.body.indexOf('\n命定之诗:') > 0, '第二行是与标签同名的一级键');
ok(/^ {2}命运点数\(FP\):$/m.test(asm.body), '一级节「命运点数(FP)」2 空格缩进');
ok(/^ {2}命定之灵:$/m.test(asm.body), '一级节「命定之灵」2 空格缩进（用系统核心名，不用通用名）');
ok(/^ {2}命定之灵语言格式:$/m.test(asm.body), '一级节「{灵名}语言格式」2 空格缩进');
ok(/<\/命定之诗>\n\{\{setvar::系统名::命定之诗\}\}/.test(asm.body), '闭合标签之后紧跟十槽（版式与真实核心一致）');
const asmSlots = m.destExtractSlots(asm.body);
const realSlots = m.destExtractSlots(real.content.replace(/\r/g, ''));
const DEST_SLOT_ORDER = ['系统名','系统核心名','系统核心','fp定义','爆料风格','登神长阶系统优势','生命层级成长系统优势','技能获取系统优势','经验值获取系统优势','复活机制'];
ok(DEST_SLOT_ORDER.every(n => asmSlots.map[n]), '十个槽位一个不少（' + DEST_SLOT_ORDER.filter(n => asmSlots.map[n]).length + '/10）');
const slotDiff = DEST_SLOT_ORDER.filter(n => !realSlots.map[n] || asmSlots.map[n] !== realSlots.map[n]);
ok(slotDiff.length === 0, '每个槽位的内容与真实核心逐字一致（行尾规范化为 \\n）' + (slotDiff.length ? '：差异 ' + slotDiff.map(n => n + '(orig ' + JSON.stringify(String(realSlots.map[n] || '').slice(-20)) + ' vs asm ' + JSON.stringify(String(asmSlots.map[n] || '').slice(-20)) + ')').join(' / ') : ''));
ok(DEST_SLOT_ORDER.every((n, i) => asm.body.indexOf('{{setvar::' + n + '::') > (i === 0 ? -1 : asm.body.indexOf('{{setvar::' + DEST_SLOT_ORDER[i-1] + '::'))), '十槽顺序与规定一致');
ok(asm.body.indexOf('</命定之诗>') > 0 && (asm.body.match(/<\/命定之诗>/g) || []).length === 1, '包裹标签开闭恰好一对');
ok(asm.body.indexOf('<命定之诗>') === 0 && asm.body.indexOf('</命定之诗>') < asm.body.indexOf('{{setvar::'), '槽位在包裹标签之外（真实核心的写法）');
ok(asm.body.indexOf('{{//自定义配置}}') > 0, '夹在十槽之间的 {{//自定义配置}} 标记被原样保留（不再被"只认 setvar"吃掉）');
ok(asm.body.indexOf('{{//自定义配置}}') > asm.body.indexOf('{{setvar::系统核心::') && asm.body.indexOf('{{//自定义配置}}') < asm.body.indexOf('{{setvar::fp定义::'), '标记还留在原来的相对位置（系统核心 与 fp定义 之间）');
ok(!/\*\*/.test(asm.body.split('{{setvar::')[0]), '正文部分没有 markdown 加粗残留');
const lint = m.destLint(asm.body);
ok(lint.filter(x => /缺少 setvar|顺序|闭合|包裹标签/.test(x)).length === 0, '拼装结果通过结构性自检（剩余提示：' + (lint.join('；') || '无') + '）');

console.log('\n===== C. 结构由代码兜底：分段脏数据也不能拼坏 =====');
m.ST.dest.segs = {
  frame: '系统名：铁王冠\n系统核心名：王冠之灵\n系统核心：铁王冠核心',
  pact: '【契约与核心机制】\n定义: 从灰烬中诞生\n核心机制:\n  【锻炉】: 铸造成本减半\n隐蔽原则:\n  - 诸神不可察\n**加粗不该出现**',
  fp: '概念: 因果的具象\n消耗:\n  缔结契约: 一层级200 | 二500 | 三2500 | 四10000 | 五50000 | 六150000\n**装饰**',
  spirit: '开场白: |\n  「我是王冠之灵。」\n人设:\n  性格: 冷峻',
  voice: '格式: > 王冠之灵:「 {对白} 」',
  slots: '{{setvar::系统名::铁王冠}}\n{{setvar::系统核心名::王冠之灵}}\n{{setvar::铁王冠【锻造】::铸造检定+2}}',
  hooks: '无'
};
const asm2 = m.destAssemble();
ok(asm2.body.indexOf('{{setvar::铁王冠【锻造】::铸造检定+2}}') > 0 && asm2.info.extraSlots.join() === '铁王冠【锻造】', '非标准槽位（额外变量钩子）不会被静默丢弃，原样附在十槽之后');
ok(asm2.body.indexOf('<铁王冠>') === 0 && asm2.body.indexOf('</铁王冠>') > 0, '系统名从「系统名：」读出来并包成标签');
ok(/^ {2}王冠之灵:$/m.test(asm2.body) && /^ {2}王冠之灵语言格式:$/m.test(asm2.body), '一级节用系统核心名');
ok(!/\*\*/.test(asm2.body), '分段里的 markdown 加粗被清掉（硬约束）');
ok(asm2.body.indexOf('技能获取系统优势') < 0 && m.destExtractSlots(asm2.body).map['技能获取系统优势'] === undefined, '缺失的槽位没有被凭空编造');
ok(/缺少 setvar/.test(asm2.notes.join('；')) || asm2.info.missing.length > 0, '缺槽被记进 info.missing / notes（漏槽可见而不是静默）');
ok(asm2.info.missing.length === 7, '识别出缺 7 条槽位（实得 ' + asm2.info.missing.length + '）');
ok(asm2.body.indexOf('{{setvar::系统核心::铁王冠核心}}') > 0, '「系统核心」缺失时由脚本按命名段补上');
ok(asm2.body.indexOf('可选扩展') < 0 && asm2.info.hooks === '', '「可选扩展」写“无”→ 不并入正文也不进附区');
ok(asm2.notes.some(n => /markdown/.test(n)), '清理动作被记录（可追溯）');

m.ST.dest.segs = { frame: '', pact: '定义: x', fp: '', spirit: '', voice: '', slots: '' };
const asm3 = m.destAssemble();
ok(asm3.body.indexOf('<未命名系统>') === 0 && asm3.notes.some(n => /系统名/.test(n)), '读不出系统名时用占位并在 notes 里明确要求补');

console.log('\n===== E. 全量普查：' + cores.length + ' 个真实核心逐个做「拆段 → 脚本拼装」往返 =====');
function roundTrip(content) {
  const sys = (content.match(/^<([^>\s]+)>/m) || [])[1];
  if (!sys) return { skip: '没有包裹标签' };
  const close = '</' + sys + '>';
  const iClose = content.indexOf(close);
  if (iClose < 0) return { skip: '包裹标签未闭合' };
  const core = (content.match(/\{\{setvar::系统核心名::([^\n}]*)\}\}/) || [])[1];
  if (!core) return { skip: '没有系统核心名槽' };
  // 包裹标签不一定在第一行（重型 EJS 核心的标签在 EJS 里）→ 逐行剥掉标签行，其余全保留
  const bodyTxt = content.slice(0, iClose).split(/\r?\n/).filter(l => l.trim() !== '<' + sys + '>').join('\n');
  const iFp = bodyTxt.search(/^ *命运点数/m);
  const iSp = bodyTxt.search(new RegExp('^ *' + core + ': *$', 'm'));
  const iVo = bodyTxt.search(new RegExp('^ *' + core + '语言格式:', 'm'));
  if (iFp < 0 || iSp < 0 || iVo < 0) return { skip: '一级节名不是标准形（' + [iFp < 0 ? '命运点数' : '', iSp < 0 ? core : '', iVo < 0 ? core + '语言格式' : ''].filter(Boolean).join('/') + '）' };
  const strip = (x) => x.split(/\r?\n/).map(l => l.replace(/^ +/, '')).join('\n').replace(/^\n+|\n+$/g, '');
  const segs = {
    frame: '系统名: ' + sys + '\n系统核心名: ' + core + '\n系统核心: ' + ((content.match(/\{\{setvar::系统核心::([^\n}]*)\}\}/) || [])[1] || core + '核心'),
    pact: strip(bodyTxt.slice(0, iFp)), fp: strip(bodyTxt.slice(iFp, iSp)),
    spirit: strip(bodyTxt.slice(iSp, iVo)), voice: strip(bodyTxt.slice(iVo)),
    slots: content.slice(iClose).split(/\r?\n/).filter(l => l.trim() && l.trim() !== close).join('\n').trim()
  };
  m.destInit();
  m.ST.dest.segs = segs;
  const a = m.destAssemble();
  const norm = (t) => new Set(m.destCleanMarkdown(t).text.split(/\r?\n/).map(l => l.trim().replace(/\*\*/g, ''))
    .filter(l => l && !/^<\/?[^>]+>$/.test(l) && !/^\{\{setvar::/.test(l) && l !== sys + ':' && l !== core + ':' && l !== core + '语言格式:' && !/^命运点数/.test(l)));
  const want = norm(content), have = norm(a.body);
  const lost = [...want].filter(l => !have.has(l)).length;
  const wOpen = (a.body.match(new RegExp('<' + sys + '>', 'g')) || []).length;
  const wClose = (a.body.match(new RegExp('</' + sys + '>', 'g')) || []).length;
  return { sys, core, total: want.size, lost, slots: a.info.slots.length, missing: a.info.missing.length, wrapperOk: wOpen === 1 && wClose === 1, size: a.body.length, src: content.length };
}
let pass = 0, skipped = [], bad = [];
cores.forEach(e => {
  const name = (e.comment || '').replace('[本体][命定系统]', '');
  const r = roundTrip(e.content);
  if (r.skip) { skipped.push(name + '（' + r.skip + '）'); console.log('  ○ ' + name.padEnd(22) + r.skip); return; }
  const good = r.lost === 0 && r.slots >= 10 && r.wrapperOk;
  if (good) pass++; else bad.push(name);
  console.log('  ' + (good ? '✓' : '✗') + ' ' + name.padEnd(22) + '正文 ' + String(r.total).padStart(3) + ' 行 丢 ' + r.lost
    + ' ｜十槽 ' + r.slots + '/10' + (r.missing ? '（缺 ' + r.missing + '）' : '') + ' ｜标签配对 ' + (r.wrapperOk ? '✓' : '✗')
    + ' ｜' + r.src + ' → ' + r.size + ' 字符');
});
console.log('\n  往返无损 ' + pass + ' 个 ｜ 不适用 ' + skipped.length + ' 个' + (bad.length ? ' ｜ 有问题：' + bad.join('、') : ''));
ok(pass >= 12, '至少 12 个真实核心做到「零丢行 + 十槽齐全 + 标签配对」（实得 ' + pass + '，按角色卡仓库 2026-11 的 20 个核心）');
ok(bad.length === 0, '没有任何核心在往返中丢内容或坏结构' + (bad.length ? '：' + bad.join('、') : ''));
ok(pass + skipped.length === cores.length, '每个核心都有结论：无损 ' + pass + ' 个 / 如实记为不适用 ' + skipped.length + ' 个（共 ' + cores.length + '）');

console.log('\n===== D. UI / 流程接线 =====');
ok(m.DEST_HTML.indexOf('id="opf-dest-final"') >= 0 && /🎁 脚本封装/.test(m.DEST_HTML), '按钮改名「🎁 脚本封装」');
ok(/id="opf-dest-reviewbtn"/.test(m.DEST_HTML) && /id="opf-dest-finalai"/.test(m.DEST_HTML), '新增「🔎 AI 检查」与「🧠 AI 整合（备用）」按钮');
ok(/id="opf-dest-reviewbox"/.test(m.DEST_HTML) && /id="opf-dest-review"/.test(m.DEST_HTML), '新增检查报告区');
ok(/id="opf-dest-extras"/.test(m.DEST_HTML), '新增「附：可选扩展」区（命运抽卡等独立条目内容不再塞进正文）');
ok(/getEl\('opf-dest-final'\)\.addEventListener\('click', function\(\)\{ destFinalizeScript\(false\)/.test(src), '「脚本封装」绑定零 AI 拼装');
ok(/getEl\('opf-dest-reviewbtn'\)\.addEventListener\('click', function\(\)\{ destAiReview\(\)/.test(src), '「AI 检查」绑定审校');
ok(/if \(ST\.dest\.body\) destFinalizeScript\(true\);/.test(src), '改完任一分段自动重新拼装成品');
ok(/destFinalizeScript\(true\);\s*$/m.test(src) && /destRenderReview\(\);\s*$/m.test(src), 'AI 检查的「修这一段」改完会重新拼装并刷新报告');
ok(!/destFinalizeScript[^\n]*callModel/.test(src), '拼装路径里没有任何模型调用（纯脚本）');
ok(m.destReviewSegId('命运点数(FP) 消耗 档位不全') === 'fp' && m.destReviewSegId('语言格式 标签名撞车') === 'voice' && m.destReviewSegId('setvar 缺失') === 'slots', '审校问题的「段」字段能映射回分段 id');
ok(/reviewIssues/.test(src) && /destRenderReview/.test(src), '检查结果可点「✨ 修这一段 / 我自己看 / 忽略」');
const dup = ['function destAssemble(', 'function destFinalizeScript(', 'function destExtractSlots(', 'function destSegCleanup(', 'function destShiftIndent(', 'function destAiReview(', 'function destRenderReview('].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup.length === 0, '无重复顶层声明' + (dup.length ? '：' + JSON.stringify(dup) : ''));

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
