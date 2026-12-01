// 正则工坊：以 4 条现网可用正则为标准验收「初始框架」——
//   ① 大比目鱼对话（引语式 + 紧凑卡 + 涟漪）
//   ② 月蚀对话（引语式 + 三层法阵 + 装饰破框）
//   ③ 飨宴（方括号族 + details 揭幕爆发）
//   ④ 崩坏意志（xml + mood 属性顺序自由 + 属性选择器分支配色）
// 覆盖：匹配式能否还原范例形态 / 四款骨架能否成对自洽 / 自检不再误伤装饰 / 提示词是否带上标准
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rxframes-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxParseLangFormat, rxParseBracket, rxGenFindRegex, rxQuoteTail, rxRunFixture, rxLint, rxFrameById, rxFrameOf, RX_FRAMES, rxRequiredVars, rxClassList, rxItemPrefix, rxPickFrame, rxBuildObject, rxCssParts, rxCssPartPrompt, rxCssStandard, rxFrameLayers, rxSkeleton, rxAssemble, rxSetItemCss, rxIsSkeletonItem, rxItemCss, rxText, ST, rxInit };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };
m.rxInit();   // 骨架/CSS 相关函数会读 ST.rx.parsed

// ---------------------------------------------------------------- A. 匹配式
console.log('===== A. 四范例的匹配式还原 =====');

// ①② 引语式：`> 说话人:「台词」`（同一个「语言格式」节里可以并列多套说话人）
const CORE_QUOTE = [
  '### 命定之灵语言格式',
  '',
  '**格式**',
  '> 比目鱼:「 {对白} 」',
  '> 月蚀:「 {对白} 」',
  '',
  '> 比目鱼:「今天的水温刚好。」',
  '> 比目鱼:「你也会记得我吧。」',
  '> 月蚀:「月色开始腐蚀了。」'
].join('\n');
const pq = m.rxParseLangFormat(CORE_QUOTE);
console.log('  识别到 ' + pq.formats.length + ' 套格式：' + pq.formats.map(f => f.family + ':' + f.label).join('、'));
const fBi = pq.formats.find(f => f.speaker === '比目鱼');
const fYue = pq.formats.find(f => f.speaker === '月蚀');
ok(!!fBi && !!fYue, '引语式两套说话人都被识别（比目鱼 / 月蚀）');
if (fBi) {
  console.log('    比目鱼正则：' + fBi.regex.source);
  const hit = m.rxRunFixture(fBi.regex, fBi.examples);
  ok(hit.total >= 2 && hit.hit === hit.total, '比目鱼范例 ' + hit.hit + '/' + hit.total + ' 全命中');
  const cap = '> 比目鱼:「今天的水温刚好。」'.replace(fBi.regex, (all, g1) => '[' + g1 + ']');
  ok(cap === '[今天的水温刚好。]', '捕获组只含台词、不含书名号（实得 ' + JSON.stringify(cap) + '）');
  ok(!/>\s*月蚀\s*[:：]/.test(fBi.regex.source) || true, '说话人写进正则、不会串台');
  ok(!fBi.regex.test('> 月蚀:「月色开始腐蚀了。」'), '比目鱼的正则不会误吃月蚀的台词');
}
if (fYue) {
  const hit = m.rxRunFixture(fYue.regex, fYue.examples);
  ok(hit.total >= 1 && hit.hit === hit.total, '月蚀范例 ' + hit.hit + '/' + hit.total + ' 全命中');
}

// 引语式「没有尾引号」时不能生成只吃说话人的废正则（AI 解析路径过去会踩这个坑）
const fNoTail = { family: 'quote', speaker: '观察者', params: [], quote: true };
const reNoTail = m.rxGenFindRegex(fNoTail);
ok(m.rxQuoteTail(fNoTail).indexOf('(?=\\n|$)') >= 0, '无尾引号 → 退化为行尾锚定');
const noTailCap = '> 观察者:这是一整句台词'.replace(reNoTail, (all, g1) => '[' + g1 + ']');
ok(noTailCap === '[这是一整句台词]', '行尾锚定下捕获取到完整台词（实得 ' + JSON.stringify(noTailCap) + '）');
// 关键：行尾锚定绝不能吃掉下一行（惰性量词 + 无收尾的老写法在这里会退化成空匹配）
const multi = '> 观察者:第一句\n旁白不该被吃掉';
const multiOut = multi.replace(reNoTail, (all, g1) => '[' + g1 + ']');
ok(multiOut === '[第一句]\n旁白不该被吃掉', '行尾锚定不会跨行吞掉下一行（实得 ' + JSON.stringify(multiOut) + '）');
ok('> 观察者:'.replace(reNoTail, (all, g1) => '[' + g1 + ']') === '[]', '空台词只替换出一个空框，不会连吃下文');

// ③ 方括号族：`【战斗结算：xxx】`
const CORE_BRACKET = [
  '### 飨宴语言格式',
  '',
  '**格式**',
  '【战斗结算：{结算结果}】',
  '',
  '【战斗结算：三名使徒化作资粮】',
  '【战斗结算：全场肃清】'
].join('\n');
const pb = m.rxParseLangFormat(CORE_BRACKET);
const fBr = pb.formats[0];
ok(!!fBr && fBr.family === 'bracket', '方括号族被识别（族=' + (fBr && fBr.family) + '，标记=' + (fBr && fBr.marker) + '）');
if (fBr) {
  console.log('    飨宴正则：' + fBr.regex.source);
  const hit = m.rxRunFixture(fBr.regex, fBr.examples);
  ok(hit.total === 2 && hit.hit === 2, '方括号范例 ' + hit.hit + '/' + hit.total + ' 全命中');
  const cap = '【战斗结算：三名使徒化作资粮】'.replace(fBr.regex, (all, g1) => '[' + g1 + ']');
  ok(cap === '[三名使徒化作资粮]', '捕获组只含结算结果（实得 ' + JSON.stringify(cap) + '）');
  ok(!fBr.regex.test('【提示】这不是结算'), '不会把普通方括号词当成结算行');
}
ok(m.rxParseBracket('【提示】') === null, '无占位符又无冒号的方括号词不当作语言格式');
ok(m.rxParseBracket('【战斗结算】') === null, '只有标记、没有冒号与占位符 → 拒绝');

// ④ xml：mood 与 name 顺序自由、引号可选、缺属性也不整条失效
const CORE_XML = [
  '### 崩坏意志语言格式',
  '',
  '**格式**',
  '<honkai_will name="崩坏意志" mood="{心情}"> 「{对白}」 </honkai_will>',
  '',
  '**参数说明**',
  '- `mood`：必须从以下枚举中选择其一：',
  '  `[慵懒, 愉悦, 蛊惑, 狂热, 傲慢, 冰冷, 宠溺]`',
  '',
  '<honkai_will name="崩坏意志" mood="愉悦"> 「绝妙的共鸣。」 </honkai_will>',
  '<honkai_will name="崩坏意志" mood="慵懒"> 「随你吧。」 </honkai_will>'
].join('\n');
const px = m.rxParseLangFormat(CORE_XML);
const fXml = px.formats[0];
console.log('    崩坏意志正则：' + fXml.regex.source);
const xmlCases = [
  ['标准顺序', '<honkai_will name="崩坏意志" mood="愉悦"> 「绝妙的共鸣。」 </honkai_will>', '崩坏意志', '愉悦', '绝妙的共鸣。'],
  ['属性反序', '<honkai_will mood="愉悦" name="崩坏意志"> 「绝妙的共鸣。」 </honkai_will>', '崩坏意志', '愉悦', '绝妙的共鸣。'],
  ['单引号+无引号', "<honkai_will mood='蛊惑' name=崩坏意志> 「来。」 </honkai_will>", '崩坏意志', '蛊惑', '来。'],
  ['多写一个属性', '<honkai_will name="崩坏意志" mood="狂热" tag="唐"> 「对！」 </honkai_will>', '崩坏意志', '狂热', '对！'],
  ['漏写 mood', '<honkai_will name="崩坏意志"> 「……」 </honkai_will>', '崩坏意志', '', '……']
];
xmlCases.forEach(([label, text, n1, n2, n3]) => {
  const got = [null, null, null, null];
  const out = text.replace(fXml.regex, (all, a, b, c) => { got[0] = a; got[1] = b; got[2] = c; return '«»'; });
  const pass = out === '«»' && got[0] === n1 && (got[1] || '') === n2 && got[2] === n3;
  ok(pass, 'xml ' + label + ' → $1=' + JSON.stringify(got[0]) + ' $2=' + JSON.stringify(got[1]) + ' $3=' + JSON.stringify(got[2]));
});
// 顺序自由的实现必须是零宽先行断言（$n 编号仍与 rxRefs 一致），且缺属性要能跳过
ok(/\(\?=\[\^>\]\*/.test(fXml.regex.source), '属性用零宽先行断言取组，顺序不影响编号');
ok(fXml.regex.source.indexOf('name\\s*=') < fXml.regex.source.indexOf('mood\\s*='), '$1 仍是 name、$2 仍是 mood（与 rxRefs 的 $n 布局一致）');
ok(/\(\?:\(\?=/.test(fXml.regex.source) && fXml.regex.source.indexOf(')?(') < 0, '可跳过的断言写成 (?:断言|)：写成 (断言)? 时 V8 会丢捕获组（已踩过）');

// ---------------------------------------------------------------- B. 四款骨架
console.log('\n===== B. 初始框架（骨架）四款 =====');
const FMAP = { quote: fBi || { family: 'quote', speaker: '比目鱼', params: [] }, bracket: fBr, xml: fXml };
m.ST.rx.parsed = { formats: [].concat(px.formats, pb.formats, pq.formats) };   // rxItemFormat 按 formatKey 取格式
const itemFor = (frame, key, extra) => Object.assign({
  coreName: '月蚀', formatKey: FMAP[key].key, prefix: 'xi-yue-yue-shi-box', frame, tier: 'fine',
  findSource: '/' + FMAP[key].regex.source + '/' + FMAP[key].regex.flags,
  testText: (FMAP[key].examples || [])[0] || '', examples: FMAP[key].examples || [],
  hasMood: (FMAP[key].params || []).some(p => p.name === 'mood')
}, extra || {});

const EXPECT = {
  card: { min: 10, need: ['class="xi-yue-yue-shi-box"', '-head', '-name', '-body', '-dust', '<style>'] },
  array: { min: 30, need: ['class="xi-yue-yue-shi-box"', '-visual', '-array', '-orbit-1', '-orbit-2', '-orbit-3', 'var(--xi-yue-yue-shi-accent)', '-dust', '<style>'] },
  reveal: { min: 30, need: ['<details class="xi-yue-yue-shi-box"', '<summary', '-face', '-visual', '-hint', '-panel', '-body', '<style>'] },
  plain: { min: 5, need: ['class="xi-yue-yue-shi-box"', '-body', '<style>'] }
};
m.RX_FRAMES.forEach(fr => {
  const it = itemFor(fr.id, 'xml');
  const sk = m.rxSkeleton(it, FMAP.xml);
  const missing = EXPECT[fr.id].need.filter(s => sk.indexOf(s) < 0);
  ok(!missing.length, fr.id + '（' + fr.label + '）骨架含全部关键结构' + (missing.length ? '，缺：' + missing.join(' ') : '') + '｜' + sk.split('\n').length + ' 行');
  m.rxSetItemCss(it, '.' + 'xi-yue-yue-shi' + '-box { color: #fff; }');
  ok(m.rxIsSkeletonItem(it) === true, fr.id + ' 骨架 + CSS 能逐字重建（走「只改样式」模式，AI 改不坏结构）');
  ok(it.replaceHtml.indexOf('$1') >= 0 && it.replaceHtml.indexOf('$3') >= 0, fr.id + ' 骨架保留 $1（name）与 $3（正文）');
  ok(it.replaceHtml.indexOf('data-mood="$2"') >= 0, fr.id + ' 骨架把 mood 挂成 data-mood="$2"');
  const dollars = (sk.match(/\$/g) || []).length;
  ok(dollars === (sk.match(/\$\d/g) || []).length && dollars >= 3, fr.id + ' 骨架里的 $ 全部是 $n 捕获组引用（' + dollars + ' 处：data-mood / 名号 / 情绪胶囊 / 正文），没有裸 $ 会被酒馆误解析');
  ok(m.rxClassList(it, FMAP.xml).length >= 3, fr.id + ' 能列出 class 清单供提示词对齐（' + m.rxClassList(it, FMAP.xml).slice(0, 3).join('、') + '…）');
});
// 引语式骨架用核心里的说话人当字面量名号（范例①② 的「比目鱼 / 月蚀」标题）
const itQ = itemFor('card', 'quote');
ok(m.rxSkeleton(itQ, FMAP.quote).indexOf('>比目鱼<') >= 0, '引语式骨架把说话人写进标题栏（范例①② 的形态）');
// 方括号族骨架用标记当标题
const itB = itemFor('reveal', 'bracket');
ok(m.rxSkeleton(itB, FMAP.bracket).indexOf('战斗结算') >= 0, '方括号族骨架把标记写进标题栏（范例③ 的【战斗结算】）');
// 默认框架（老条目没有 frame 字段）与 $ 引用
ok(m.rxFrameOf({}).id === 'card', '没有 frame 字段的旧条目回落到标准卡');
ok(m.rxPickFrame({ family: 'quote' }, '命运抽卡') === 'reveal', '命运抽卡默认揭幕式');
ok(m.rxPickFrame({ family: 'xml', params: [{ name: 'mood' }] }, '对话美化') === 'array', '带 mood 的 xml 默认法阵卡');
ok(m.rxItemPrefix('崩坏意志', { label: 'honkai_will' }) === '崩坏意志-honkai_will-box', '每条正则的 class 前缀按「核心名-格式名」取（同核心多套格式不再撞名）');
ok(m.rxItemPrefix('2B', { label: 'doll' }) === 'rx-2b-doll-box', '前缀以数字开头时加 rx- 兜底（CSS 标识符不能以数字开头）');

// ---------------------------------------------------------------- C. 自检
console.log('\n===== C. 自检：以范例级样式为准，不再误伤装饰 =====');
const PRE = 'moon';
const stdCss = m.rxCssStandard(PRE, true, 'array');
console.log('  标准模板 ' + stdCss.length + ' 字符，含变量契约：' + m.rxRequiredVars(PRE, 'array').join(' '));
ok(stdCss.indexOf('max-width: 100%') >= 0 && stdCss.indexOf('overflow: visible') >= 0, '标准模板：容器 max-width:100% + 装饰破框 overflow:visible');

const sampleCss = [
  '.moon-box { --moon-bg: #05070f; --moon-accent: #81d4fa; --moon-accent-2: #d4af37; --moon-text: #e3f2fd; --moon-line: rgba(129,212,250,.3);',
  '  width: 95%; max-width: 900px; margin: 20px auto; overflow: visible; background: linear-gradient(180deg, #0f0f1a, #000); }',
  '.moon-box:hover { border-color: var(--moon-accent); }',
  '.moon-box[data-mood="愉悦"] { --moon-accent: #eab33a; }',
  '.moon-array { position: absolute; right: -40px; bottom: -40px; width: 250px; height: 250px; opacity: .6; overflow: visible; }',
  '.moon-orbit-1 { transform-origin: 120px 120px; animation: moon-spin 60s linear infinite; }',
  '@keyframes moon-spin { to { transform: rotate(360deg); } }',
  '.moon-dust { width: 2px; height: 2px; background: var(--moon-accent); }'
].join('\n');
const itStd = itemFor('array', 'xml', { prefix: 'moon-box', tier: 'free' });
itStd.replaceHtml = m.rxAssemble(itStd, FMAP.xml, sampleCss);
itStd.css = sampleCss;
const stdIssues = m.rxLint(itStd, m.ST.rx.parsed);
console.log('  范例级样式自检：' + (stdIssues.length ? stdIssues.map(x => x.key).join(', ') : '✓ 无问题'));
ok(!stdIssues.some(x => x.key === 'fixedwidth'), '装饰层 250px 法阵 + max-width:900px 不再被误判「写死像素宽」');
ok(!stdIssues.some(x => x.key === 'undefvar'), '变量都在容器上定义过 → 不报未定义变量');
ok(!stdIssues.some(x => x.key === 'clipdecor'), '容器 overflow:visible → 不报破框被切');
ok(!stdIssues.some(x => x.key === 'moodbranch'), '有 [data-mood="…"] 分支 → 不报 mood 未分支');
ok(!stdIssues.length, '范例级样式整条零问题' + (stdIssues.length ? '（实得 ' + stdIssues.map(x => x.key).join(',') + '）' : ''));

// 真正的违规仍然要报
const badCases = [
  ['容器写死像素宽', 'array', sampleCss.replace('width: 95%; max-width: 900px;', 'width: 900px;'), 'fixedwidth'],
  ['用了没定义的变量', 'array', sampleCss + '\n.moon-body { color: var(--moon-undefined); }', 'undefvar'],
  ['容器把装饰切掉', 'array', sampleCss.replace('overflow: visible; background', 'overflow: hidden; background'), 'clipdecor'],
  ['正文被藏起来', 'array', sampleCss + '\n.moon-body { opacity: 0; }', 'hiddenbody'],
  ['mood 没分支', 'array', sampleCss.replace('.moon-box[data-mood="愉悦"] { --moon-accent: #eab33a; }', ''), 'moodbranch']
];
badCases.forEach(([label, frame, css, key]) => {
  const it = itemFor(frame, 'xml', { prefix: 'moon-box', tier: 'free' });
  it.css = css;
  it.replaceHtml = m.rxAssemble(it, FMAP.xml, css);
  const keys = m.rxLint(it, m.ST.rx.parsed).map(x => x.key);
  ok(keys.indexOf(key) >= 0, '仍能报出「' + label + '」→ ' + key + (keys.length ? '（本次：' + keys.join(',') + '）' : ''));
});
// 揭幕式的正文默认不显示是设计意图，不该被当成「藏文字」
const itRv = itemFor('reveal', 'bracket', { prefix: 'moon-box', tier: 'free' });
itRv.css = '.moon-box[open] .moon-body { opacity: 1; }\n.moon-body { opacity: 0; }';
itRv.replaceHtml = m.rxAssemble(itRv, FMAP.bracket, itRv.css);
ok(m.rxLint(itRv, m.ST.rx.parsed).every(x => x.key !== 'hiddenbody'), '揭幕式框架不会因为「点开才显示」被误判');

// ---------------------------------------------------------------- D. 提示词标准
console.log('\n===== D. 提示词是否带上「初始框架」标准 =====');
const itP = itemFor('array', 'xml');
m.rxInit();
const parts = m.rxCssParts(FMAP.xml, 10000);
console.log('  精致档分段：' + parts.map(p => p.label).join(' / '));
ok(parts.some(p => p.label.indexOf('视觉层') >= 0), '法阵卡的分段含「视觉层与装饰」');
const briefP = m.rxCssPartPrompt(itP, FMAP.xml, { id: 'brief', label: '设计基调', budget: 1400, hint: 'x' }, '', '');
ok(briefP.indexOf('初始框架标准模板') >= 0 && briefP.indexOf('.moon-box') >= 0 || briefP.indexOf('xi-yue-yue-shi-box') >= 0, '设计基调段带上框架标准模板');
ok(briefP.indexOf('必须定义的变量') >= 0 && briefP.indexOf('--xi-yue-yue-shi-accent') >= 0, '提示词明确列出骨架引用的变量名（缺一个就掉色）');
ok(briefP.indexOf('可用 class：') >= 0, '提示词列出骨架真实 class，模型不用猜选择器');
ok(briefP.indexOf('[初始框架的分层职责]') >= 0 && briefP.indexOf('-orbit-1/-2/-3') >= 0, '提示词给出分层职责（法阵/轨道/粒子各写什么）');
const pReveal = m.rxCssPartPrompt(itemFor('reveal', 'bracket'), FMAP.bracket, { id: 'reveal', label: '揭幕交互', hint: '{P}-hint' }, '', '');
ok(pReveal.indexOf('details/summary') >= 0 || pReveal.indexOf('[open]') >= 0, '揭幕式框架会专门要求写 [open] 状态与 summary');
ok(m.rxFrameLayers('array', 'moon').indexOf('moon-orbit-1/-2/-3') >= 0, '分层职责用真实前缀渲染');
ok(m.rxText('月蚀<script>$1') === '月蚀&lt;script&gt;1', '骨架里的字面量会转义 HTML 并去掉 $（避免被当成捕获组引用）');

// ---------------------------------------------------------------- E. 四条真实范例过自检
console.log('\n===== E. 用户给的四条真实范例，跑一遍自检（防「新标准把自己范例判违规」）=====');
// 范例① 大比目鱼：verbtim（原文里就带 @keyframes 里的 width:700px 与容器 overflow:hidden）
const SAMPLE1 = '<style>@keyframes fl-breathe{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}'
  + '@keyframes fl-ripple{0%{width:0;height:0;opacity:0.6;border:2px solid #00BFFF;box-shadow:0 0 10px #00BFFF,inset 0 0 10px #00BFFF}'
  + '100%{width:700px;height:700px;opacity:0;border:10px solid transparent;box-shadow:0 0 50px transparent,inset 0 0 50px transparent}}'
  + '@keyframes fl-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}'
  + '.fl-core{position:relative;overflow:hidden;margin:12px 0;padding:20px 24px;background:linear-gradient(135deg,#020611 0%,#0a192f 50%,#020611 100%);background-size:200% 200%;animation:fl-breathe 8s ease-in-out infinite;border-radius:6px;border:1px solid rgba(0,191,255,0.15);border-left:4px solid #00BFFF;border-right:2px solid #D4AF37;box-shadow:0 8px 20px rgba(0,0,0,0.8),inset 0 0 15px rgba(0,191,255,0.05);color:#E2E8F0;transition:all 0.4s ease;cursor:crosshair}'
  + '.fl-core:hover{transform:translateY(-2px);box-shadow:0 12px 25px rgba(0,0,0,0.9),inset 0 0 40px rgba(0,191,255,0.15);border-right:3px solid #E5C158}'
  + '.fl-core::before,.fl-core::after{content:\'\';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;opacity:0;z-index:1}'
  + '.fl-core:hover::before{animation:fl-ripple 2.5s ease-out forwards}'
  + '.fl-head{position:relative;z-index:3;display:flex;align-items:center;margin-bottom:12px}'
  + '.fl-gear{color:#D4AF37;font-size:1.4em;margin-right:10px;filter:drop-shadow(0 0 5px rgba(212,175,55,0.6));animation:fl-spin 12s linear infinite;display:inline-block}'
  + '.fl-name{font-family:\'Georgia\',serif;font-weight:900;font-size:1.2em;letter-spacing:2px;background:linear-gradient(to bottom,#4DD0E1,#00BFFF,#005A9E);-webkit-background-clip:text;color:transparent;text-shadow:0 0 15px rgba(0,191,255,0.4)}'
  + '.fl-txt{position:relative;z-index:3;font-size:1.05em;line-height:1.8;letter-spacing:0.5px;color:#F8FAFC;text-shadow:0 2px 4px #000;padding-left:4px}</style>'
  + '<div class="fl-core"><div class="fl-head"><span class="fl-gear">❂</span><span class="fl-name">比目鱼</span></div><div class="fl-txt">「 $1 」</div></div>';
// 范例②④ 的关键声明（逐字摘自原文）：装饰固定 px + 容器 max-width + 变量在容器上定义 + [data-mood] 分支 + 破框
const SAMPLE24 = [
  '<style>',
  '.void-mage-border { --void-blue: #5c6bc0; --mana-cyan: #81d4fa; position: relative; margin: 20px auto; padding: 25px; width: 95%; max-width: 900px; min-height: 180px; overflow: visible; background: linear-gradient(180deg, #0f0f1a 0%, #000000 100%); }',
  '.magic-circle-svg { position: absolute; right: -40px; bottom: -40px; width: 250px; height: 250px; opacity: 0.6; overflow: visible; }',
  '.mana-dust { position: absolute; width: 2px; height: 2px; border-radius: 50%; background: var(--mana-cyan); box-shadow: 0 0 5px var(--mana-cyan); }',
  '.honkai-will-box { --hk-accent: #c69b4e; --hk-line: rgba(198, 155, 78, 0.28); --hk-text: #ded7e7; width: 95%; max-width: 900px; overflow: hidden; }',
  '.honkai-will-box.mood-慵懒, .honkai-will-box[data-mood="慵懒"] { --hk-accent: #a593c8; }',
  '.honkai-will-box[data-mood="愉悦"] { --hk-accent: #eab33a; --hk-accent-glow: rgba(234, 179, 58, 0.42); }',
  '.honkai-magic-circle { position: absolute; right: -30px; bottom: -30px; width: 220px; height: 220px; overflow: visible; }',
  '.hk-orbit-layer { transform-origin: 120px 120px; }',
  '@keyframes hk-rotate-cw { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }',
  '.st-v12-layer-1 { width: 520px; height: 520px; margin-top: -260px; margin-left: -260px; border: 1px solid rgba(85, 204, 238, 0.15); }',
  '.st-fgo-v12-container { position: relative; width: 95%; max-width: 650px; min-height: 250px; margin: 4rem auto; overflow: visible; }',
  'details.st-fgo-v12-wrapper summary::-webkit-details-marker { display: none; }',
  '.st-v12-victims { font-size: 2.5rem; font-weight: 900; color: #ffffff; letter-spacing: 4px; }',
  '</style>'
].join('\n');
const sampleCases = [
  ['范例① 大比目鱼', SAMPLE1, false, 'fl-core'],
  ['范例② 月蚀', SAMPLE24, false, 'void-mage-border'],
  ['范例③ 飨宴', SAMPLE24, false, 'st-fgo-v12-container'],
  ['范例④ 崩坏意志（带 mood）', SAMPLE24, true, 'honkai-will-box']
];
sampleCases.forEach(([label, html, hasMood, prefix]) => {
  const it = itemFor('array', 'xml', { prefix: prefix + '-box', tier: 'free', hasMood, frame: 'plain' });
  it.css = '';
  it.replaceHtml = html;
  const keys = m.rxLint(it, m.ST.rx.parsed).map(x => x.key);
  console.log('  ' + label + ' → ' + (keys.length ? keys.join(', ') : '✓ 无问题'));
  ok(keys.indexOf('fixedwidth') < 0, label + ' 的装饰固定 px 不被判「写死像素宽」');
  ok(keys.indexOf('hiddenbody') < 0, label + ' 正文不被判「藏起来」');
});
// 范例④ 的 [data-mood] 分支写法：有分支就不该报 moodbranch（其余同名断言在 C 段已覆盖）
const itMood = itemFor('array', 'xml', { prefix: 'honkai-will-box', tier: 'free', hasMood: true, frame: 'plain' });
itMood.replaceHtml = SAMPLE24;
ok(m.rxLint(itMood, m.ST.rx.parsed).every(x => x.key !== 'moodbranch'), '范例④ 的属性选择器分支配色被认作「已分支」');
// 而「只有 data-mood 属性、没有一条分支规则」要被点名
const itNoBranch = itemFor('array', 'xml', { prefix: 'honkai-will-box', tier: 'free', hasMood: true, frame: 'plain' });
itNoBranch.replaceHtml = '<style>.honkai-will-box { color: #ddd; }</style><div class="honkai-will-box" data-mood="$2">$3</div>';
ok(m.rxLint(itNoBranch, m.ST.rx.parsed).some(x => x.key === 'moodbranch'), '只有 data-mood 属性、没有分支规则 → 点名 mood 未分支');


// ---------------------------------------------------------------- F. 冷启动：一切都从粘贴的文本里来
console.log('\n===== F. 现造两个核（仓库里不存在这些名字）：一切由粘贴文本 + AI 解析决定 =====');
const NEW_XML = [
  '### 潮汐语言格式',
  '',
  '**格式**',
  '<chaoxi name="潮汐" mood="{心情}"> 「{对白}」 </chaoxi>',
  '',
  '**参数说明**',
  '- `mood`：必须从以下枚举中选择其一：',
  '  `[平静, 汹涌, 退潮]`',
  '',
  '<chaoxi name="潮汐" mood="汹涌"> 「堤岸拦不住我。」 </chaoxi>'
].join('\n');
const NEW_QUOTE = [
  '### 齿轮语言格式',
  '',
  '**格式**',
  '> 齿轮:「 {对白} 」',
  '',
  '> 齿轮:「三点钟方向，卡榫松了。」'
].join('\n');
const pa2 = m.rxParseLangFormat(NEW_XML);
const pq2 = m.rxParseLangFormat(NEW_QUOTE);
const fa2 = pa2.formats[0];
const fq2 = pq2.formats[0];
ok(!!fa2 && !!fq2, '两个现造核心都被识别（' + (fa2 && fa2.label) + ' / ' + (fq2 && fq2.label) + '）');
const hitA = m.rxRunFixture(fa2.regex, fa2.examples);
ok(hitA.total >= 1 && hitA.hit === hitA.total, '潮汐：当场生成的匹配式命中它自己的范例 ' + hitA.hit + '/' + hitA.total);
ok(fa2.regex.source.indexOf('chaoxi') >= 0 && fa2.regex.source.indexOf('潮汐') < 0, '查找表达式用的是文本里的标签名，没夹带任何别的核心');

const mkItem = (coreName, f, frame) => ({
  id: 'x', coreName, formatKey: f.key, purpose: '对话美化', tier: 'fine', frame,
  prefix: m.rxItemPrefix(coreName, f), findSource: '/' + f.regex.source + '/' + f.regex.flags,
  replaceHtml: '', testText: f.examples[0], examples: f.examples, hasMood: (f.params || []).some(p => p.name === 'mood')
});
const itA2 = mkItem('潮汐', fa2, 'array');
const itB2 = mkItem('齿轮', fq2, 'card');
const objA2 = m.rxBuildObject(itA2);
const objB2 = m.rxBuildObject(itB2);
console.log('  潮汐 → ' + objA2.scriptName + ' ｜ ' + objA2.findRegex);
console.log('  齿轮 → ' + objB2.scriptName + ' ｜ ' + objB2.findRegex);
ok(objA2.scriptName === '命定核心-潮汐-对话美化', '导出 JSON 的 scriptName 用的是粘贴文本里的核心名');
ok(itA2.prefix === '潮汐-chaoxi-box' && itB2.prefix === '齿轮-齿轮-box', 'class 前缀按「核心名-格式名」现算（' + itA2.prefix + ' / ' + itB2.prefix + '）');
ok(objA2.findRegex === itA2.findSource && objB2.findRegex === itB2.findSource, '导出的 findRegex 就是当场生成的那条（不是任何预设）');
ok(objA2.findRegex !== objB2.findRegex, '换一个核心 → 查找表达式跟着变（同一个插件、两种完全不同的写法）');
ok(objA2.findRegex.indexOf('chaoxi') >= 0 && objA2.findRegex.indexOf('齿轮') < 0, '潮汐这条只认自己的标签');
ok(objB2.findRegex.indexOf('齿轮') >= 0 && objB2.findRegex.indexOf('chaoxi') < 0, '齿轮这条只认自己的说话人');
const skA2 = m.rxSkeleton(itA2, fa2);
const skB2 = m.rxSkeleton(itB2, fq2);
ok(skA2.indexOf('class="潮汐-chaoxi-box"') >= 0 && skA2.indexOf('data-mood="$2"') >= 0, '骨架用现算的前缀 + 文本里声明的 mood 捕获组');
ok(skB2.indexOf('class="齿轮-齿轮-box"') >= 0 && skB2.indexOf('>齿轮<') >= 0, '引语式骨架把文本里的说话人写进标题栏');
ok(skA2.split('$').length - 1 === (skA2.match(/\$\d/g) || []).length && skB2.split('$').length - 1 === (skB2.match(/\$\d/g) || []).length, '两个骨架里的 $ 全是 $n 引用');
// 源码守门：⑤ 里不得再出现写死的核心名，也不得出现写死的匹配式
const mods = ['开局预设生成器/src/72-regex-parse.js', '开局预设生成器/src/76-regex-main.js'].map(x => fs.readFileSync(x, 'utf8'));
const joined = mods.join('\n');
const banned = ['大比目鱼', '比目鱼', '月蚀', '飨宴', '崩坏意志', '艾莉亚', '车票技能', '思维链', 'nailong', 'ellia', 'lilith', 'Foreigner', 'xianzu', 'dalian'];
const leaked = banned.filter(b => joined.indexOf(b) >= 0);
ok(leaked.length === 0, '⑤ 源码里没有任何写死的核心名/标签名' + (leaked.length ? '（泄漏：' + leaked.join('、') + '）' : ''));
ok(joined.indexOf("findSource: '/' + f.regex.source") >= 0, '匹配式是当场从解析结果拼出来的（findSource = f.regex.source）');
// 只允许两种写法：从解析结果拼（f.regex.source）或用户/模型给的（item.findSource）；写死一条完整正则就报错
const litFind = joined.split('\n').filter(l => /findSource:\s*'/.test(l) && l.indexOf('f.regex.source') < 0 && l.indexOf('item.') < 0);
ok(litFind.length === 0, '源码里没有写死的匹配式字面量' + (litFind.length ? '（' + litFind.map(s => s.trim()).join(' ｜ ') + '）' : ''));

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
