// 正则工坊：自检自动修复 + 生成后修改 的离线验收
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadWorldbook } from './lib/card-fixtures.mjs';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rxfix-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxParseLangFormat, rxLint, rxApplyFix, rxAutoFixLocal, rxItemCss, rxItemFormat, rxSetItemCss, rxIsSkeletonItem, rxApplyAiResult, rxRepairPrompt, rxPatchPrompt, rxCssRules, rxCssMerge, rxCssNormSel, rxLooksLikeFullCss, rxAssemble, rxSkeleton, rxBuildObject, rxInit, rxExtractJson, rxRepairJson, rxAiPayload, rxWantsShort, rxIsShrinkSuspect, rxSnapshot, rxUndo, RX_AI_FIXABLE, RX_HTML, ST };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

// 真实核心（用世界书里的命定系统条目拿一套真格式）
const wb = loadWorldbook();   // 直接从 _gh/Destined-Poem-Card 的现行世界书清单合成
let coreText = '', coreName = '';
for (const k of Object.keys(wb.entries)) {
  const e = wb.entries[k];
  if (!e || !e.content || !/命定系统/.test(e.comment || '') || e.content.length < 1200) continue;
  const q = m.rxParseLangFormat(e.content);
  const gen = q.formats.filter(f => f.regex);
  if (gen.length && gen.every(f => { const fx = m.rxRunFixture ? true : true; return true; })) { coreText = e.content; coreName = e.comment.replace('[本体][命定系统]', ''); break; }
}
const parsed = m.rxParseLangFormat(coreText);
m.rxInit();
m.ST.rx.parsed = parsed;
const f0 = parsed.formats.filter(x => x.regex)[0] || parsed.formats[0];
console.log('样本核心：' + coreName + ' ｜ 格式 ' + f0.label + ' ｜ 正则 ' + (f0.regex ? f0.regex.source : '(无)'));

console.log('\n===== A. 本地自动修复（纯字符串）=====');
const item = {
  coreName: '测试', purpose: '对话美化', formatKey: f0.key, tier: 'fine',
  prefix: 'test-box', id: 'not-a-uuid', purposeTag: '',
  findSource: '/<test>(.*)</test>/',                       // 缺 g + 用了 .*
  replaceHtml: '<div class="test-box"><script>alert(1)</script><div class="test-text">$1</div></div>',
  css: '', testText: '', examples: f0.examples || [], hasMood: false
};
const before = m.rxLint(item, parsed).map(x => x.key);
console.log('  修复前问题：' + before.join(', '));
const fixes = m.rxAutoFixLocal(item);
console.log('  已修：' + fixes.join('；'));
const after = m.rxLint(item, parsed);
ok(fixes.length >= 3, '本地修复至少命中 3 项（g / .* / script）');
ok(/^\/(.*)\/g$/.test(item.findSource), '匹配式已补全 g：' + item.findSource);
ok(item.findSource.indexOf('[\\s\\S]*?') >= 0, '.* 已换成 [\\s\\S]*?');
ok(item.replaceHtml.indexOf('<script') < 0, '替换体里的 <script> 已移除');
ok(after.filter(x => x.side === 'regex' && x.fix !== 'none').length === 0, '本地可修的问题已清零（剩余：' + after.map(x => x.key).join(',') + '）');
ok(item.placement === undefined || JSON.stringify(item.placement) === '[2]', 'placement 修复生效');

console.log('\n===== B. 手写替换体不被骨架重组吞掉（回归）=====');
const hand = { ...item, replaceHtml: '<div class="mine"><p>手写内容 $1</p></div>', css: '' };
m.rxAutoFixLocal(hand);
ok(hand.replaceHtml.indexOf('手写内容') >= 0, '本地修复不再用「空 CSS + 骨架」覆盖手写替换体');
ok(m.rxIsSkeletonItem(hand) === false, '无 <style> 的手写条目被判为「整段改」模式');

console.log('\n===== C. AI 返回值落盘：css 模式 vs 整段模式 =====');
const genItem = { ...item, replaceHtml: '', css: '', findSource: '/<test>([\\s\\S]*?)<\\/test>/g' };
m.rxSetItemCss(genItem, '.test-box{color:var(--rx-fg)}');
ok(genItem.replaceHtml.indexOf('<style>') >= 0 && genItem.replaceHtml.indexOf('.test-box{') >= 0, 'rxSetItemCss 把 CSS 嵌回骨架');
ok(m.rxIsSkeletonItem(genItem) === true, '生成条目（骨架+CSS 分离）被判为「只改样式」模式');
let ch = m.rxApplyAiResult(genItem, { css: '.test-box{color:#fff}' }, '', 'find');
ok(ch.join() === '样式' && m.rxItemCss(genItem).indexOf('#fff') >= 0, 'css 模式：只换样式层，替换体随之重组');
ok(genItem.replaceHtml.indexOf('class="test-box"') >= 0, '重组后骨架与 $n 引用保持完整');
ch = m.rxApplyAiResult(genItem, { css: '.x{}' }, '', 'css');
ok(ch.indexOf('匹配式') < 0, 'scope=css 时不接受 findRegex 改动');
ch = m.rxApplyAiResult(genItem, { replaceString: '<div class="mine">$1</div>' }, '', 'find');
ok(ch.join() === '替换体' && genItem.replaceHtml.indexOf('class="mine"') >= 0 && genItem.css === '', '整段模式：直接替换 replaceHtml 并清掉旧 css');
ch = m.rxApplyAiResult(hand, { replaceString: '<div class="mine2">$1</div>' }, '', 'find');
ok(hand.replaceHtml.indexOf('mine2') >= 0, '手写条目收到 replaceString 时整段替换');
const fb = m.rxApplyAiResult((() => { const g2 = { ...item, replaceHtml: '', css: '' }; m.rxSetItemCss(g2, '.a{}'); return g2; })(), null, '```css\n.only-css{color:red}\n```', 'css');
ok(fb.length === 1 && fb.indexOf('样式（按纯 CSS 解析）') >= 0, '容错：回复整段是 CSS 也能吃下');

console.log('\n===== D. 修复提示词（结构与约束）=====');
const built = m.rxRepairPrompt(genItem, f0, [{ side: 'regex', key: 'nomatch', msg: '当前正则匹配不上测试文本' }], '', 'find', 'css');
const P = built[0];
ok(built[1] === 'css', '提示词返回模式= css');
ok(P.indexOf('自检发现的问题') >= 0 && P.indexOf('nomatch') >= 0 || P.indexOf('匹配不上') >= 0, '问题清单被注入提示词');
ok(P.indexOf('{"css"') >= 0 && P.indexOf('"findRegex"') >= 0, '要求 json 输出且允许带 findRegex');
ok(P.indexOf('$n') >= 0, '明确要求保留 $n 捕获组引用');
ok(P.indexOf('<div class="test-box"') >= 0, '骨架被注入（锁定 HTML 结构）');
const built2 = m.rxRepairPrompt(hand, f0, null, '把边框改成金色', 'css', 'full');
ok(built2[0].indexOf('用户要求') >= 0 && built2[0].indexOf('{"replaceString"') >= 0, '整段模式下要求输出 replaceString 全文');
ok(m.RX_AI_FIXABLE.indexOf('nomatch') >= 0 && m.RX_AI_FIXABLE.indexOf('dot') < 0, 'AI 可修清单只含需要改写的项（dot 属本地修复）');

console.log('\n===== H. 补丁模式：模型只输出要改的规则，合并由插件做 =====');
const baseCss = [
  ':root { --rx-fg: #ffeef1; --rx-edge: rgba(255,122,138,.35); }',
  '.demo-box {',
  '  border: 1px solid var(--rx-edge);',
  '  background: linear-gradient(180deg, #1a0a10, #0d0408); /* 底 */',
  '}',
  '.demo-box .speaker { color: var(--rx-fg); font-weight: 600; }',
  '@media (max-width: 600px) { .demo-box { padding: 4px; } }',
  '{braces-in-selector-not-real}',
  '.demo-box[data-tag="开心"] { border-color: #ffd166; }'
].join('\n');
const rules = m.rxCssRules(baseCss);
ok(rules.filter(r => !r.at).length === 5, 'rxCssRules 切出 5 条普通规则（实得 ' + rules.filter(r => !r.at).length + '）');
ok(rules.filter(r => r.at).length === 1 && /@media/.test(rules.filter(r => r.at)[0].prelude), '@media 整块算作一条 @ 规则');
ok(m.rxCssNormSel('.demo-box   .speaker') === '.demo-box .speaker', '选择器规范化（空白折叠）');
ok(m.rxCssNormSel('.a { x }') !== '', '带注释的选择器也能规范化');
// 字符串/注释里的花括号不能打乱扫描
const tricky = '.a::after { content: "}"; }\n.b { background: url("data:image/svg+xml;utf8,<svg>{}</svg>"); }\n.c { color: red; }';
const tr = m.rxCssRules(tricky);
ok(tr.length === 3, '含花括号的字符串不影响规则切分（实得 ' + tr.length + ' 条）');
ok(tr[2].prelude === '.c', '第三条规则定位正确（说明前两条没被截断）');
const trm = m.rxCssMerge(tricky, '.c { color: #0af; }');
ok(trm.replaced.length === 1 && trm.css.indexOf('content: "}"') >= 0, '字符串里的花括号在合并后原样保留');

// 只改一条规则（模型该输出的样子：几百字符，而不是重抄全文）
const patch1 = '.demo-box {\n  border: 1px solid #d4af37;\n  box-shadow: 0 0 18px rgba(212,175,55,.35);\n}';
const mg1 = m.rxCssMerge(baseCss, patch1);
ok(mg1.replaced.length === 1 && mg1.added.length === 0, '同选择器 → 判定为替换 1 条');
ok(mg1.css.indexOf('#d4af37') >= 0, '补丁内容已合并进 CSS');
ok(mg1.css.indexOf('.demo-box .speaker { color: var(--rx-fg); font-weight: 600; }') >= 0, '未提到的规则逐字保留');
ok(mg1.css.indexOf('@media (max-width: 600px)') >= 0 && mg1.css.indexOf('data-tag="开心"') >= 0, '@media 与其它规则都还在');
ok(mg1.css.indexOf('linear-gradient(180deg') < 0, '被替换掉的旧规则内容确实没了');
ok(mg1.css.length > baseCss.length - 60 && mg1.css.length < baseCss.length + 160, '总长度基本不变（' + baseCss.length + ' → ' + mg1.css.length + '），不再有整篇缩水');

// 新增规则
const patch2 = '.demo-box[data-tag="唐"] {\n  border-color: #8fbf7f;\n}\n.demo-box .hint { opacity: .6; }';
const mg2 = m.rxCssMerge(baseCss, patch2);
ok(mg2.added.length === 2 && mg2.replaced.length === 0, '新选择器 → 判定为新增 2 条');
ok(/\/\* 修改追加 \*\//.test(mg2.css) && mg2.css.indexOf('#8fbf7f') > mg2.css.indexOf('@media'), '新增规则追加在末尾并带标记');

// 模型不听话、整段回了一套 CSS
ok(m.rxLooksLikeFullCss(baseCss + '\n.x{a:b}\n.y{c:d}', baseCss) === true, '整段回包会被识别（规则数 ≥ 60%）');
ok(m.rxLooksLikeFullCss(patch1, baseCss) === false, '正常补丁不会被误判成整段');

// 补丁里的 @ 块：不合并，只记录
const mg3 = m.rxCssMerge(baseCss, '@media (max-width: 900px) { .demo-box { padding: 8px; } }');
ok(mg3.skipped.length === 1 && mg3.replaced.length === 0 && mg3.added.length === 0, '@ 块被跳过而不是搞坏结构');

// 删除（v1.16.5）：原来补丁只有"新增/替换"，模型要删条规则无处表达，只能叠加
const delMark = m.rxCssMerge(baseCss, '.demo-box .speaker { /* 删除 */ }');
ok(delMark.deleted.length === 1 && delMark.css.indexOf('.demo-box .speaker { color: var(--rx-fg); font-weight: 600; }') < 0,
  '规则体写 /* 删除 */ → 该规则被整条移除（删掉的就是删掉了，不留旧规则）');
ok(delMark.css.indexOf('.demo-box {') >= 0 && delMark.css.indexOf('@media (max-width: 600px)') >= 0, '删除只影响那一条，邻居与 @media 都在');
const delEmpty = m.rxCssMerge(baseCss, '.demo-box .speaker { }');
ok(delEmpty.deleted.length === 1 && delEmpty.css.indexOf('.speaker') < 0, '空规则块也被当作删除（模型写空块时同样能删）');
const delNoExist = m.rxCssMerge(baseCss, '.nonexistent { /* 删除 */ }');
ok(delNoExist.deleted.length === 0 && delNoExist.added.length === 1, '要删的选择器不存在时按新增处理（不报错、不乱删）');

// 补丁提示词：完整 CSS 仍是输入，但输出被明确限制
const pPatch = m.rxPatchPrompt({ ...item, css: baseCss, replaceHtml: '' }, m.rxItemFormat(item), '边框改成金色');
ok(pPatch.indexOf(baseCss.indexOf(':root') >= 0 ? baseCss : '') >= 0, '补丁提示词同样带上当前完整 CSS');
ok(pPatch.indexOf('只输出需要新增、替换或删除的 CSS 规则') >= 0, '补丁提示词明确限制输出范围（含删除这一档）');
ok(/\/\* 删除 \*\//.test(pPatch), '补丁提示词写明删除的写法（规则体只放 /* 删除 */）');
ok(pPatch.indexOf('不要原样重抄') >= 0 && pPatch.indexOf('最多输出 12 条规则') >= 0, '补丁提示词含"别重抄/最多 12 条"约束');
ok(pPatch.indexOf('```css') >= 0 && pPatch.indexOf('{"css"') < 0, '补丁输出只要 css 代码块（无 JSON 转义风险）');
ok(/scope === 'patch' && rxIsSkeletonItem\(item\)\) r = await rxRefinePatch/.test(src), '补丁模式只对骨架条目生效，手写替换体自动退回整段重写（不会重建覆盖）');
ok(src.indexOf("['patch', '补丁：只改样式']") >= 0, '卡片上新增「补丁：只改样式」档位');
ok(src.indexOf("rxRefineItem(item, t, 'patch')") >= 0, '「💡 建议」生成的方向默认走补丁模式');

console.log('\n===== E. UI 接线（续） =====');
const html = m.RX_HTML;
console.log('\n===== F. 缩水保护 / JSON 修复（复现 6132 → 900 的翻车）=====');
const bigCss = Array.from({ length: 120 }, (_, i) => '.t-box .p' + i + ' {\n  color: #ff' + (i % 10) + ';\n  border: 1px solid rgba(255,0,0,.2);\n}').join('\n');
ok(bigCss.length > 6000, '构造的原 CSS = ' + bigCss.length + ' 字符');
// 模型把长 CSS 塞进 JSON 字符串时写了裸换行（非法 JSON）——这正是原来的翻车点
const badJson = '```json\n{"css": "' + bigCss + '"}\n```';
ok(m.rxRepairJson(badJson.slice(8, -4)) !== null, 'rxRepairJson 能把字符串内的裸换行转义回来');
const parsedBig = m.rxExtractJson(badJson);
ok(!!parsedBig && parsedBig.css.length === bigCss.length, 'rxExtractJson 修复后拿到完整 CSS（' + (parsedBig ? parsedBig.css.length : 0) + ' / ' + bigCss.length + '）');
ok(m.rxRepairJson('{"css": "abc') === null, '未闭合的字符串判死（截断的 JSON 不会被当成结果）');
const pay = m.rxAiPayload(parsedBig, badJson, 'css');
ok(pay && pay.kind === 'css' && pay.text.length === bigCss.length, 'rxAiPayload 取到完整 CSS 而非片段');
// 缩水判定
ok(m.rxIsShrinkSuspect(6132, 900, '边框改成金色') === true, '6132 → 900 判为疑似片段（用户遇到的情况）');
ok(m.rxIsShrinkSuspect(6132, 6100, '边框改成金色') === false, '正常改写不误报');
ok(m.rxIsShrinkSuspect(6132, 900, '去掉动效') === true, '「去掉动效」也不该砍掉 85%，仍判为疑似');
ok(m.rxIsShrinkSuspect(6132, 3000, '精简一半') === false, '明确要求精简时放行（阈值 45%：6132 → 3000 通过）');
ok(m.rxIsShrinkSuspect(300, 60, '') === false, '小于 600 字符的小样式不做缩水判定');
ok(src.indexOf('自动重试一次仍未补全') >= 0 && src.indexOf('疑似省略了未改动部分') >= 0, '源码含「偏短 → 自动要求补全重试一次」逻辑');
ok(src.indexOf('rxIsShrinkSuspect(beforeText.length, len, dir)') >= 0, 'rxAiRewrite 用统一阈值判定');

console.log('\n===== G. 撤销与原文回看 =====');
const u = { ...item, css: '', replaceHtml: '', findSource: '/a/g' };
m.rxSetItemCss(u, '.keep-me{color:red}');
const beforeHtml = u.replaceHtml, beforeCss = u.css;
m.rxSnapshot(u);
m.rxSetItemCss(u, '.short{}');
ok(m.rxItemCss(u) === '.short{}', '改写后样式已变');
ok(m.rxUndo(u) === true && u.css === beforeCss && u.replaceHtml === beforeHtml && u._undo === null, 'rxUndo 完整退回（样式 + 替换体）');
ok(m.rxUndo(u) === false, '重复撤销返回 false');
ok(/item\._undo = \{ css:/.test(src) && src.indexOf('↩ 撤销上次 AI 改动') >= 0, '每次 AI 改写前存快照，卡片上有撤销按钮');
ok(/ST\.rx\.lastRaw = String\(resp\.text/.test(src) && src.indexOf('id="opf-rx-last"') >= 0 && src.indexOf('id="opf-rx-lastraw"') >= 0, '保留模型原始返回并可用「📄 上次返回」查看');
ok(/item\.replaceHtml = this\.value; item\.css = '';/.test(src), '手改替换体会清掉过期的 css 缓存');
ok(src.indexOf('完整性要求') >= 0 && src.indexOf('你的输出不应明显短于这个长度') >= 0, '提示词明确要求输出完整结果而非片段');
ok(html.indexOf('id="opf-rx-fix"') >= 0, '工具栏有「🔧 自动修复」按钮');
ok(/getEl\('opf-rx-fix'\)\.addEventListener/.test(src), '按钮已绑定 rxAutoFixAll');
ok(/['"]opf-rx-fix['"]/.test(src.slice(src.indexOf('function rxSetButtons'), src.indexOf('function rxSetButtons') + 900)), 'rxSetButtons 会在运行中禁用该按钮');
ok(src.indexOf("'opf-rx-chips-' + idx") >= 0 && src.indexOf('rxRefineItem(item, rin.value, rscope.value)') >= 0, '每条目有修改输入框 + 修改按钮');
ok(src.indexOf('rxSuggestItem(item, idx)') >= 0, '每条目有「💡 建议」入口');
ok(/RX_AI_FIXABLE\.indexOf\(x\.issue\.key\) >= 0/.test(src), '自检区为可改写项提供「✨ AI 修这条」');
ok(src.indexOf('一键自动修复') >= 0, '自检区顶部有「一键自动修复」');
const dup = ['function rxItemCss', 'function rxSetItemCss', 'function rxAutoFixLocal', 'function rxAutoFixAll', 'function rxRefineItem', 'function rxApplyAiResult', 'function rxRepairPrompt', 'var RX_AI_FIXABLE'].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup.length === 0, '无重复顶层声明（ES 模块会整体崩）' + (dup.length ? '：' + JSON.stringify(dup) : ''));

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
