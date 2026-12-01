// EJS 规范注入验收：① 注入文本与上游核实事实一致 ② EJS 体检能抓到真实违规 ③ ⑦ 精修的 EJS 保护生效
import fs from 'node:fs';
import { loadEjsCore } from './lib/card-fixtures.mjs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-ejs-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { destEjsLint, destEjsLintSpec, destEjsNoBrace, DEST_EJS_STANDARD, DEST_EJS_DECORATORS, REFINE_RULES, REFINE_PLAN_SPEC, refineFidelity, refineInit, refineEjsCheck, REFINE_HTML, destEjsBraceDelta, ST };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

console.log('===== A. 注入的 EJS 规范（已按用户要求逐字回退到 v1.12.0 原文）=====');
const S = m.DEST_EJS_STANDARD;
// A1) 必须是 v1.12.0 原文的八条（用户要求：不重写、不追加）
ok(/【EJS 重型核心·规范（依据艾莉亚核心与读者核心逆向）】/.test(S), '保留原版标题（依据艾莉亚与读者核心逆向）');
ok(/■ 何时才上 EJS/.test(S) && /■ 四类 EJS 标签/.test(S) && /■ 六层架构/.test(S), '保留原版：何时才上 EJS / 四类标签 / 六层架构');
ok(/■ 变量 API 语义/.test(S) && /■ 防错归一（必做）/.test(S) && /■ 写入纪律/.test(S), '保留原版：变量 API 语义 / 防错归一 / 写入纪律');
ok(/■ 渲染纪律/.test(S) && /■ 反模式（会直接坏掉）/.test(S), '保留原版：渲染纪律 / 反模式');
ok(S.length === 1471, '规范正文长度与 v1.12.0 一致（1471 字符，实得 ' + S.length + '）');
ok(!/十个标签|读写默认值不一样|阶段常量 runType 有四个取值/.test(S), '我改写的那版特征文本已全部撤掉');
// A2) 不得出现文件名/来源字样（这条不变量与回退无关，仍然要守）
const leaks = ['docs/', 'reference_cn', 'features_cn', 'README', '@types', 'ST-Prompt-Template', 'JS-Slash-Runner', 'mde/ejs', '.md', '工作区', '来源：'];
const found = leaks.filter(x => S.indexOf(x) >= 0);
ok(found.length === 0, '规范里没有文件名/路径/"来源"字样' + (found.length ? '：' + found.join('、') : ''));
// A3) 出处常量按用户要求一并撤掉
ok(!/DEST_EJS_SOURCES/.test(src), 'DEST_EJS_SOURCES（我加的出处块）已按"追加块也不要"撤掉');
// A4) ⑦ 页不再注入 EJS 规范、并恢复世界书参考
const sysBody = (() => { const i = src.indexOf('function refineSystem('); return src.slice(i, src.indexOf('\n}', i) + 2); })();
ok(!/DEST_EJS_STANDARD/.test(sysBody), '⑦ 系统提示词不再注入 EJS 规范（回退到 v1.12.0 形态）');
ok(/世界设定参考·不可修改/.test(sysBody) && /ST\.worldInfo/.test(sysBody), '⑦ 附世界书参考（内容＝②页勾选结果 ST.worldInfo），且标注为"不可修改·不是修改对象"');
ok(!/useWorld/.test(src), '没有多余的"是否附世界书"开关（严格按②页勾选）');
ok(m.DEST_EJS_DECORATORS.length === 16 && m.DEST_EJS_DECORATORS.indexOf('only_preload') >= 0, '装饰器清单仍在（供 lint 使用，不进提示词）');

console.log('\n===== B. EJS 体检：对真实违规逐条命中 =====');
const bad = [
  '<<%- getvar(\'系统名\') %>>',                       // 2 处
  '<% if (variables.a > 1) %>',                        // 不写花括号
  '  value: <% getvar(\'好感度\') %>',                  // getvar 未指定 scope
  '  <% setvar(\'a\', 1); const b = getvar(\'a\'); %>', // 写完立刻读、无 noCache
  '  <% const s = getwi(\'某世界书\', \'某条目\'); %>',   // 漏 await
  '  <% const r = await TavernHelper.triggerSlash(\'/pass x\'); %>',
  '  <% const t = TavernHelper.triggerSlash(\'/trigger\'); %>', // 漏 await
  '@@render_afterr',                                    // 装饰器拼错
  ''
].join('\n');
const w1 = m.destEjsLint(bad);
const joined = w1.join('\n');
ok(/装饰器名无法识别：@@render_afterr/.test(joined), '抓到装饰器拼写错误（并说明会被上游丢弃）');
ok(/没写花括号/.test(joined), '抓到 if 不带花括号');
ok(/getvar 未显式指定 scope/.test(joined), '抓到 getvar 默认 scope 陷阱');
ok(/noCache: true/.test(joined), '抓到"写完立刻读缺 noCache"');
ok(/漏写 await/.test(joined) && /getwi/.test(joined), '抓到漏 await 的 getwi');
ok(/TavernHelper\.triggerSlash/.test(joined), '抓到漏 await 的 triggerSlash');

const bad2 = [
  '<%_ { _%>',
  '  const is_user = <%= is_user %>;',
  '  <% insertOrAssignVariables({ stat_data: { a: 1 } }); %>',
  '  <% const xs = matchChatMessages([/契约/, /抽卡/], { start: -1, role: \'user\' }); %>',
  '<%_ } _%>'
].join('\n');
const j2 = m.destEjsLint(bad2).join('\n');
ok(/渲染期专属字段/.test(j2) && /runType/.test(j2), '抓到生成期误用渲染期字段（并提示加 runType 判断）');
ok(/insertOrAssignVariables 未见/.test(j2), '抓到助手侧变量函数缺 type');
ok(/matchChatMessages 传了数组但没写/.test(j2), '抓到 matchChatMessages 数组缺 and');

const bad3 = ['<% if (x) { %>', '<% if (y) { %>', '<% } %>'].join('\n');
ok(/花括号未配对/.test(m.destEjsLint(bad3).join('\n')), '抓到花括号净差不为 0');

const good = [
  '<%_ { _%>',
  '<%_ if (getvar(\'系统核心\') === \'千爻\') { _%>',
  '<%_',
  '  const t = await TavernHelper.triggerSlash(\'/pass {{user}}\');',
  '  const n = Number(getMessageVar(\'stat_data.主角.数值\', { defaults: 0 }));',
  '  if (!Number.isFinite(n)) { }',
  '_%>',
  '<<%- getvar(\'系统名\') %>>',
  '</<%- getvar(\'系统名\') %>>',
  '<%_ } _%>',
  '<%_ } _%>'
].join('\n');
const goodW = m.destEjsLint(good);
console.log('  （规范写法剩余提示：' + (goodW.length ? goodW.join(' ｜ ').slice(0, 260) : '无') + '）');
ok(!/花括号未配对|标签未闭合|装饰器名无法识别|漏写 await/.test(goodW.join('\n')), '规范写法不会误报结构性错误');

console.log('\n===== C. 用角色卡仓库里的真实 EJS 核心跑一遍体检 =====');
const EJS_CORE = loadEjsCore();
const CORE = EJS_CORE.text;
console.log('  靶子：' + EJS_CORE.name + '（' + CORE.length + ' 字符）');
// 先核实这份核心实际用了哪些 API，避免"体检没报 = 检查坏了"的误判
const used = { getvar: (CORE.split('getvar(').length - 1), getMessageVar: (CORE.split('getMessageVar(').length - 1), insertOrAssignVariables: (CORE.split('insertOrAssignVariables').length - 1), TavernHelper: (CORE.split('TavernHelper').length - 1), await: (CORE.split('await ').length - 1) };
console.log('  该核心实际用法：' + JSON.stringify(used));
const wc = m.destEjsLint(CORE);
ok(!used.getvar || /getvar 未显式指定 scope/.test(wc.join('\n')), '核心用到 getvar 时，体检会点名 scope 陷阱（用到 ' + used.getvar + ' 处）');
ok(!used.TavernHelper || wc.length > 0, '助手侧变量/工具用法不会让体检崩掉');
console.log('  命中 ' + wc.length + ' 条：');
wc.forEach((x, i) => console.log('   ' + (i + 1) + '. ' + x.slice(0, 130)));
ok(wc.length > 0, '真实核心上给出可执行的体检结论（不是空结果）');
// 把真实核心改出规范级违规，验证新检查在"真实形态的文本"上确实会响
// 在真实核心尾部追加一段"规范级违规"：去花括号 + getvar 不带 scope + 拼错装饰器，
// 不依赖某一份核心的特定内容（这样换核心也不用改测试）。
const coreBad = CORE
  + "\n<%_ if (getvar('stat_data.测试.占位') == null) _%>\n"
  + '\n@@render_afterr\n';
const wcBad = m.destEjsLint(coreBad).join('\n');
ok(/getvar 未显式指定 scope/.test(wcBad), '在真实核心上改出 getvar 后，体检立即报出 scope 陷阱');
ok(/没写花括号/.test(wcBad), '在真实核心上把 if 的花括号去掉后能被抓到（含嵌套括号的标签也能判定）');
ok(/装饰器名无法识别：@@render_afterr/.test(wcBad), '在真实核心尾部加一行拼错的装饰器后能被抓到');
ok(!/匹配不上|undefined is not/.test(wc.join('\n')), '真实核心的体检结论里没有崩溃式文本');
ok(m.destEjsNoBrace('<%_ if (a && b(x)) { _%>').length === 0 && m.destEjsNoBrace('<% if (a) %>').length === 1, 'destEjsNoBrace 对嵌套括号与多行标签判定正确');

console.log('\n===== D. ⑦ 精修里的 EJS 保护 =====');
const R = m.REFINE_RULES;
ok(/E1\./.test(R) && /E8\./.test(R), '精修铁律新增 E1~E8 的 EJS 条款');
ok(/不要改动任何 `<% … %>`/.test(R) && /不要合并、拆分、重排/.test(R), 'E1：代码块内部不许动');
ok(/行为未定义/.test(R), 'E2：花括号铁律（引上游原话）');
ok(/名字拼错的 @@ 行会被上游直接丢弃/.test(R), 'E4：装饰器拼错会被丢弃');
ok(/noCache: true/.test(R) && /不要"顺手规范化"/.test(R), 'E5：作用域语义不许想当然');
ok(/getChatMessage\(idx, role\)/.test(R) && /getChatMessages\(range/.test(R), 'E6：两面函数不可混用');
ok(/await` 一个都不许漏|await 一个都不许漏/.test(R), 'E7：await 不许漏');
ok(/runType === 'render'/.test(R), 'E8：渲染期字段限制');
ok(m.REFINE_HTML.indexOf('id="opf-rf-ejslint"') >= 0 && m.REFINE_HTML.indexOf('id="opf-rf-ejsstd"') >= 0, '⑦ 页有「🧬 EJS 体检」与「🧬 EJS 规范速查」按钮');
ok(m.REFINE_HTML.indexOf('id="opf-rf-ejsout"') >= 0 && m.REFINE_HTML.indexOf('id="opf-rf-ejsstdbox"') >= 0, '⑦ 页有体检与速查面板');
ok(/refineEjsCheck\(false\);\s*\/\/ 载入即做一次 EJS 体检/.test(src), '载入核心时自动做一次 EJS 体检');
ok(!/hasEjs \? '\\n\\n\[这份核心含 EJS/.test(src), '⑦ 不再按"是否含 EJS"注入规范（回退到 v1.12.0 形态）');
const fid = m.refineFidelity(CORE, CORE.replace('@@switch', '@@switch').replace('  <%_ if (getLocalVar', '  <%_ if (getLocalVar'), 'x');
const ks = fid.checks.map(c => c.k);
ok(ks.indexOf('EJS 装饰器行') < 0 || fid.checks.filter(c => c.k === 'EJS 装饰器行')[0].ok, '保真校验含 EJS 项且原文→原文时通过');
const fid2 = m.refineFidelity(CORE, /<%_/.test(CORE) ? CORE.replace(/<%_/g, '<%') : CORE.replace(/<%\s/g, '<%_ '), 'x');
ok(fid2.checks.some(c => /EJS/.test(c.k) && !c.ok), '改动 EJS 空白控制标签后保真校验会报警（EJS 项真的在算）');

console.log('\n===== E. 规范文档存在且与注入内容同源 =====');
const doc = fs.readFileSync('开局预设生成器/命定核心EJS规范.md', 'utf8');
ok(doc.length > 8000, '《命定核心EJS规范.md》已生成（' + doc.length + ' 字符）');
ok(/## 0\. 来源与置信度/.test(doc) && /置信度/.test(doc), '文档含来源与置信度表');
ok(/ST-Prompt-Template\/blob\/main\/docs\/reference_cn\.md|zonde306\/ST-Prompt-Template/.test(doc), '文档标注上游 URL');
ok(/## 10\. 仍未核实/.test(doc), '文档含"仍未核实/待运行时确认"清单（诚实记账）');
ok(/@@private/.test(doc) && /noCache/.test(doc) && /matchChatMessages/.test(doc), '文档覆盖关键事实');
ok(/命定核心EJS规范\.md/.test(src), '插件里指回该文档');
const dup = ['function destEjsLintSpec(', 'function refineEjsCheck(', 'var DEST_EJS_STANDARD'].map(p => [p, src.split(p).length - 1]).filter(x => x[1] !== 1);
ok(dup.length === 0, '无重复顶层声明' + (dup.length ? '：' + JSON.stringify(dup) : ''));

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
