// EJS 安全层验收（v1.16.6）：
// 所有出站提示词统一预处理（转义 <% %>）、所有模型返回统一后处理（还原），
// 并如实记录"送进去几处 EJS、回来几处"——少了就报警，不让残缺内容静默落地。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-ejssafe-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { opfEjsPre, opfEjsPost, opfEjsCountText, opfEjsNotice, opfEjsPrepareMessages, opfEjsRestore, opfEjsLastStat, callModel, refineForPrompt, refineFromPrompt, atlGenPrompt, atlFixPrompt, atlSystem, refineParseGenBlocks, ST, getCtx };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

console.log('===== A. 预处理：EJS 变体全部转义，且不误伤正文 =====');
const EJS = [
  '<%_ if (x) { _%>',
  '<%= getvar("hp") %>',
  '<%- raw %>',
  '<%# 注释 %>',
  '<%! 预处理 %>',
  '<% foo %>'
].join('\n');
const pre = m.opfEjsPre(EJS);
ok((pre.match(/&lt;%/g) || []).length === 6, '六种 EJS 变体的左标签全部转义（实得 ' + (pre.match(/&lt;%/g) || []).length + ' 处）');
ok(pre.indexOf('<%') < 0, '转义后文本里不再有裸 <%（不会被宿主模板引擎执行）');
ok((pre.match(/%&gt;/g) || []).length === 6, '右标签 %> 也全部转义');
ok(m.opfEjsPre('普通文本 <b>加粗</b> & 符号 http://a.com/?x=1&y=2') === '普通文本 <b>加粗</b> & 符号 http://a.com/?x=1&y=2',
  '不含 EJS 的正文（HTML 标签 / & 符号 / URL 查询串）一个字都不动');
ok(m.opfEjsPre(pre) === pre, '预处理是幂等的：已经转义过的文本再处理一次不会变成 &amp;lt;%（防双重转义）');

console.log('\n===== B. 后处理：还原成真实 EJS =====');
ok(m.opfEjsPost(pre) === EJS, '转义 → 还原 可以完整往返（往返后与原文逐字一致）');
ok(m.opfEjsPost('&amp;lt;% x %&amp;gt;') === '<% x %>', '模型自行二次转义（&amp;lt;%）也能还原');
ok(m.opfEjsPost('正文里的 &lt; 与 &gt; 不动') === '正文里的 &lt; 与 &gt; 不动', '只认 &lt;% 与 %&gt; 这两条窄映射，不误伤普通实体');
ok(m.opfEjsPost('这里没有 EJS') === '这里没有 EJS', '无标记的普通文本原样返回');

console.log('\n===== C. 出站：告知 + 计数（只对含 EJS 的调用追加）=====');
const pk = m.opfEjsPrepareMessages([
  { role: 'system', content: '你是助手' },
  { role: 'user', content: '改这段：\n' + EJS }
]);
ok(pk.count === 6, '统计出 6 处 EJS 标签');
ok(pk.msgs[1].content.indexOf('&lt;%') >= 0 && pk.msgs[1].content.indexOf('<%') < 0, '含 EJS 的消息被转义');
ok(/已转义|沿用同样的转义写法/.test(pk.msgs[1].content), '追加了"沿用转义写法"的告知（模型知道该怎么回）');
ok(pk.msgs[0].content === '你是助手', '不含 EJS 的消息不加告知、不改一个字');
ok(m.opfEjsPrepareMessages([{ role: 'user', content: '没有 EJS 的普通提示' }]).count === 0, '不含 EJS 时计数为 0、不追加告知');
ok(m.opfEjsNotice('没有 EJS') === '', '无 EJS 时不产生告知文本');

console.log('\n===== D. 入站：还原 + 如实统计（统计照旧记录；v1.16.9 起不再往界面播报）=====');
const back = m.opfEjsRestore(pre, { count: 6 });
ok(back === EJS, '入站还原成真实 EJS');
const st = m.opfEjsLastStat('(未标记)');
ok(st.inCount === 6 && st.outCount === 6, '统计记录输入 6 / 输出 6');
ok(typeof m.opfEjsWarn === 'undefined', '播报函数 opfEjsWarn 已删除（用户反馈"有点碍事"，不再占页面）');
m.opfEjsRestore('模型把 EJS 全丢了', { count: 6 });
ok(m.opfEjsLastStat('(未标记)').outCount === 0, '全丢时统计仍如实记下 0（需要排障时读得到）');
m.opfEjsRestore('只剩 <% x %> 一处', { count: 6 });
ok(m.opfEjsLastStat('(未标记)').outCount === 1, '部分丢失也如实记下数量差');
m.opfEjsRestore('普通返回', { count: 0 });
ok(m.opfEjsLastStat('(未标记)').inCount === 0, '本来就没有 EJS 的调用记 0');
ok(m.opfEjsCountText('a <% b %> c <% d %>') === 2, '计数函数只数左标签');

console.log('\n===== E. 统一入口：callModel 真的做了预处理与后处理 =====');
let seen = null;
globalThis.SillyTavern = { getContext: () => ({ generateRaw: async (o) => { seen = o.prompt; return '```yaml\n名称: 甲\n```\n' + ('&lt;%_ if (a) { _%>'); } }) };
const out = await m.callModel([{ role: 'user', content: '改这段：\n' + EJS }]);
ok(!!seen && seen.length === 1 && seen[0].content.indexOf('&lt;%') >= 0 && seen[0].content.indexOf('<%') < 0,
  '发出去的提示词里 EJS 已被转义（宿主模板引擎拿不到可执行的 <% %>）');
ok(out.indexOf('<%_ if (a) { _%>') >= 0, '模型返回的转义 EJS 被还原成真实标签');
ok(out.indexOf('&lt;%') < 0, '返回值里不再残留 &lt;%');
// 不含 EJS 的调用：提示词与返回都不动
const plain = await m.callModel([{ role: 'user', content: '就一句普通话' }]);
ok(seen[0].content === '就一句普通话' && plain === '```yaml\n名称: 甲\n```\n<%_ if (a) { _%>', '不含 EJS 的调用：提示词不加料、返回只做还原');
// 上一轮的 ⑦ 页专用函数现在走同一层（幂等，不会二次转义）
ok(m.refineForPrompt(EJS) === m.opfEjsPre(EJS) && m.refineFromPrompt(pre) === EJS, '⑦ 页的 refineForPrompt/refineFromPrompt 已并入统一层且行为不变');
ok(m.refineForPrompt(m.refineForPrompt(EJS)) === m.refineForPrompt(EJS), '⑦ 页函数也不会二次转义');
delete globalThis.SillyTavern;

console.log('\n===== F. 端到端：含 EJS 的稿子往返后仍然完整 =====');
const CORE = ['<命定之爻>', '  核心机制:', '  <%_ const hp = getvar("hp") || 0; _%>', '  隐蔽原则: 不得暴露身份', '</命定之爻>'].join('\n');
let sentF = '';
// mock 不"还原"标签（真实模型多半也照抄转义写法）：直接把收到的提示词原样回传，
// 正好检验插件的后处理能不能把 &lt;% 补回真实的 <% ——而提示词里的"告知文本"会一并返回，
// 所以比对时只取稿子那一段（告知文本本来就不属于稿子）。
// 注意：插件的 getCtx() 会把宿主上下文缓存在 CTX 里，所以换 mock 之前必须先清掉宿主对象，
// 否则这一节拿到的还是 E 节的旧 mock（第一次就踩了这个坑：sentF 一直是空串）。
delete globalThis.SillyTavern;
globalThis.SillyTavern = { getContext: () => ({ generateRaw: async (o) => { sentF = String(o.prompt[0].content); return sentF; } }) };
const sent = await m.callModel([{ role: 'user', content: CORE }]);
ok(sentF.indexOf('&lt;%_ const hp') >= 0 && sentF.indexOf('<%_ const hp') < 0,
  '含 EJS 的核心稿子出站时被转义（模型看到的是完整的一行代码，而不是被掏空）｜实得：' + JSON.stringify(sentF.slice(0, 60)));
const coreBack = sent.slice(0, CORE.length);
ok(coreBack === CORE, '同一份稿子往返后逐字一致（EJS 行完好，没缺标签、没被吃掉）｜实得：' + JSON.stringify(coreBack.slice(0, 60)));
ok((sent.match(/<%_/g) || []).length === 1, '往返后真实 EJS 左标签数量不变');
// ⑦ 的补丁解析路径：模型按转义写法回内容，插件要还原成真实 EJS 才能对上锚点
const parsed = m.refineParseGenBlocks('###改动1\n类型: 后插\n意图: 加守卫\n内容:\n<<<\n&lt;%_ if (!hp) { _%>\n&lt;%_ } _%>\n>>>');
ok(parsed.ok && parsed.units.length === 1 && parsed.units[0]['内容'].indexOf('if (!hp) {') >= 0 && parsed.units[0]['内容'].indexOf('<%_') >= 0,
  '⑦ 补丁解析把转义写法的内容还原成真实 EJS（锚点才能和原文对上）');
delete globalThis.SillyTavern;

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
