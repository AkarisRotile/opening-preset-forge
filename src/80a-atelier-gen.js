//@module 80a-atelier-gen — ⑧造物工坊：YAML 抽取与脚本自检、提示词组装（含联动上下文）、司书台词、条目增删改动作（类型目录/状态/CRUD 在 80-atelier.js，渲染在 80b-atelier-ui.js）
// YAML 工具：抽正文 + 脚本自检（不依赖任何 YAML 库）
// ============================================================================
function atlExtractYaml(text) {
  var t = String(text || '');
  var F = fence();
  var i = t.indexOf(F + 'yaml');
  if (i < 0) i = t.indexOf(F + 'yml');
  if (i < 0) i = t.indexOf(F);
  if (i >= 0) {
    var s = t.indexOf('\n', i);
    var e = t.indexOf(F, s + 1);
    t = s >= 0 ? (e > s ? t.slice(s + 1, e) : t.slice(s + 1)) : t;
  }
  return t.replace(/^\s*(?:yaml|yml)\s*\n/i, '').replace(/^\n+/, '').replace(/\s+$/, '');
}
// 逐行扫描：缩进栈 + 键值行统计
function atlYamlScan(text) {
  var lines = String(text || '').split(/\r?\n/);
  var rows = [], topKeys = [], stack = [];
  for (var i = 0; i < lines.length; i++) {
    var raw = lines[i];
    if (!raw.trim()) { rows.push({ n: i + 1, raw: raw, kind: 'blank' }); continue; }
    var ind = (raw.match(/^ */) || [''])[0].length;
    var body = raw.slice(ind);
    var kind = 'kv';
    if (/^#/.test(body)) kind = 'comment';
    else if (/^-\s/.test(body) || body === '-') kind = 'dash';
    else if (!/^[^:]+:(\s|$)/.test(body)) kind = 'plain';
    var key = '';
    if (kind === 'kv') key = body.slice(0, body.indexOf(':')).trim();
    else if (kind === 'dash' && /^-\s+[^:]+:(\s|$)/.test(body)) key = body.replace(/^-\s+/, '').split(':')[0].trim();
    rows.push({ n: i + 1, raw: raw, ind: ind, body: body, kind: kind, key: key });
    if (kind === 'comment' || kind === 'blank') continue;
    while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop();
    if (kind === 'kv' && key && ind === 0) topKeys.push(key);
    stack.push({ ind: ind, key: key, n: i + 1 });
  }
  return { rows: rows, topKeys: topKeys };
}
// 自检：返回 { stats, issues }，issues[].level = 'error' | 'warn'
function atlYamlLint(text, kindId) {
  var t = String(text || '');
  var kind = atlKind(kindId);
  var issues = [];
  var lines = t.split(/\r?\n/);
  var nonEmpty = lines.filter(function (l) { return l.trim() && !/^\s*#/.test(l); });
  var chars = t.length;
  if (!t.trim()) return { stats: { lines: 0, chars: 0, fields: 0 }, issues: [{ level: 'error', msg: '产出是空的：先点「🎨 生成 YAML」' }] };
  if (/\t/.test(t)) issues.push({ level: 'error', msg: '含 Tab 字符：YAML 不允许用 Tab 缩进（请全部改成空格）' });
  if (/^\s*---\s*$/m.test(t) || /^\s*\.\.\.\s*$/m.test(t)) issues.push({ level: 'warn', msg: '出现 YAML 文档分隔符（--- / ...）：单件条目不需要，部分解析器会把它当成第二份文档' });
  // 全角冒号当分隔符（中文输入法最常见的坑）
  lines.forEach(function (l, i) {
    if (/^\s*#/.test(l)) return;
    var body = l.replace(/^\s*-\s*/, '');
    if (body.indexOf(':') >= 0) return;
    if (/^[^\s:：][^:：]{0,30}：/.test(body)) issues.push({ level: 'error', msg: '第 ' + (i + 1) + ' 行用了全角冒号「：」当键分隔符：YAML 只认半角「: 」（值里用全角冒号没问题）' });
  });
  // 缩进与引号
  lines.forEach(function (l, i) {
    if (!l.trim()) return;
    var ind = (l.match(/^ */) || [''])[0].length;
    if (ind % 2 !== 0) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行缩进是 ' + ind + ' 个空格：建议保持 2 的倍数' });
    var q1 = (l.match(/"/g) || []).length, q2 = (l.match(/'/g) || []).length;
    if (q1 % 2 !== 0 || q2 % 2 !== 0) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行引号没有配对（" ' + q1 + ' 个 / \' ' + q2 + ' 个）' });
    var o1 = (l.match(/\[/g) || []).length, c1 = (l.match(/\]/g) || []).length;
    if (o1 !== c1) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行方括号不配对（[ ' + o1 + ' / ] ' + c1 + '）' });
  });
  // 冒号后面没空格：YAML 要求 `键: 值`；`范围:4` 这种写法容易被解析成嵌套映射（值里带冒号请加引号）
  lines.forEach(function (l, i) {
    if (!l.trim() || /^\s*#/.test(l)) return;
    var mm = l.match(/^(\s*)(?:-\s*)?([\u4e00-\u9fa5\w][^:\s]*):(\S.*)$/);
    if (!mm) return;
    if (/^\/\//.test(mm[3])) return;                      // URL 之类：https://…
    if (mm[3].indexOf('"') === 0 || mm[3].indexOf("'") === 0) return;
    issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行冒号后面没有空格（' + mm[2] + ':' + mm[3].slice(0, 12) + '）：YAML 要写 `键: 值`；值里带冒号请加引号，如 `- "范围:4"`' });
  });
  // 重复键 / 空值 / 占位符
  // 注意作用域：列表项（`- 效果名: …`）各自是一次独立的映射，同名键在不同项里不算重复，
  // 所以只对普通键行去重，作用域取「最近一个祖先列表项的行号」。
  var scan = atlYamlScan(t);
  var seen = {}, dup = [], dashStack = [];
  scan.rows.forEach(function (r) {
    if (r.kind === 'comment' || r.kind === 'blank') return;
    while (dashStack.length && (r.ind || 0) <= dashStack[dashStack.length - 1].ind) dashStack.pop();
    var scope = dashStack.length ? dashStack[dashStack.length - 1].n : 0;
    if (r.kind === 'dash') { dashStack.push({ ind: r.ind || 0, n: r.n }); return; }
    if (r.kind !== 'kv' || !r.key) return;
    var k = scope + '|' + r.ind + '|' + r.key;
    if (seen[k]) dup.push(r.key + '（第 ' + seen[k] + ' 行与第 ' + r.n + ' 行）'); else seen[k] = r.n;
  });
  if (dup.length) issues.push({ level: 'warn', msg: '同一层级出现重复键：' + dup.slice(0, 4).join('、') + '（后者会覆盖前者）' });
  // 空值：只有「后面没有更深一层的内容」时才算没填（`标签:` 后跟列表是正常写法）
  var ph = [];
  scan.rows.forEach(function (r, idx) {
    if (r.kind === 'comment' || r.kind === 'blank') return;
    if (/\{[^}]*\}|<[^>]{1,20}>|\bTODO\b|\bXXX\b|待定|待填/.test(r.raw)) { ph.push(r.n); return; }
    var empty = /^[^:#]+:\s*$/.test(r.body) || /^-\s*$/.test(r.body) || /^-\s*[^:]+:\s*$/.test(r.body);
    if (!empty) return;
    var hasChild = false;
    for (var k2 = idx + 1; k2 < scan.rows.length; k2++) {
      var nx = scan.rows[k2];
      if (nx.kind === 'blank' || nx.kind === 'comment') continue;
      if ((nx.ind || 0) > (r.ind || 0)) hasChild = true;
      break;
    }
    if (!hasChild) ph.push(r.n);
  });
  if (ph.length) issues.push({ level: 'warn', msg: '有 ' + ph.length + ' 处空值或占位符没填（第 ' + ph.slice(0, 6).join('、') + ' 行）：确认不是漏写或忘替换' });
  // 骨架字段缺失（技能另判：只有主动技需要「消耗」，被动技本来就没有这一行）
  var needFields = (kind.fields || []).slice();
  if (kind.id === 'skill') {
    // 技能：类型必须真的填成 主动 / 被动 之一（写「主动/被动」等于占位没换掉）
    var tv = String((t.match(/类型[ \t]*[:：][ \t]*([^\n]*)/) || [])[1] || '').trim();
    if (!/主动|被动|攻击技|动作技/.test(tv) || /[\/／]/.test(tv)) {
      issues.push({ level: 'warn', msg: '「类型」这一行要填「主动」或「被动」（被动技不写消耗与威力）' });
    }
    if (atlSkillIsPassive(t)) needFields = needFields.filter(function (f) { return f !== '消耗'; });
  }
  var missing = needFields.filter(function (f) { return !new RegExp('^\\s*(?:-\\s*)?' + f + '\\s*:', 'm').test(t); });
  if (missing.length) issues.push({ level: 'warn', msg: '缺「' + kind.label + '」骨架字段：' + missing.join('、') + '（可以增补字段，但骨架字段不该少）' });
  // 技能专属：品质 ↔ 消耗 ↔ 威力 三挡核对。这一层是**本地脚本算的**，不发提示词——
  // 发给模型的规则会被它当成跟用户平级的另一套权威，转头拿来反驳用户。
  if (kind.id === 'skill') {
    atlSkillQualityAudit(t).forEach(function (x) { issues.push(x); });
  }
  var errN = issues.filter(function (x) { return x.level === 'error'; }).length;
  return {
    stats: { lines: nonEmpty.length, chars: chars, fields: scan.topKeys.length, kind: kind.label, topKeys: scan.topKeys },
    issues: issues, ok: errN === 0
  };
}

// ============================================================================
// 提示词：联动上下文只含勾选条目；每条都带类型与名称，超限按整条丢弃并报告
// ============================================================================
function atlCtxBundle() {
  var picked = atlSelected();
  var parts = [], used = 0, dropped = [];
  picked.forEach(function (it) {
    var block = '【' + atlKind(it.kind).label + '·' + (it.name || '未命名') + '】\n' + String(it.yaml || '').trim();
    if (used + block.length > ATL_CTX_MAX) { dropped.push(it.name || '未命名'); return; }
    used += block.length;
    parts.push(block);
  });
  return { text: parts.join('\n\n'), count: parts.length, chars: used, dropped: dropped, total: picked.length };
}
function atlCtxBlock() {
  var b = atlCtxBundle();
  if (!b.count) return '';
  // 只说"这是参考"，不说"这是约束"：说成约束，模型就会拿它当依据去驳回用户。
  var L = ['[已经攒下的部件（{{user}}勾选的 ' + b.count + ' 条，' + b.chars + ' 字符，仅供参考）]'];
  if (b.dropped.length) L.push('（因上下文上限省略了 ' + b.dropped.length + ' 条：' + b.dropped.join('、') + '——如需一起参考，请减少勾选数量）');
  L.push(b.text);
  return L.join('\n');
}
// ============================================================================
// 司书在台前：始弦的台词统一放这里，别再散落各处硬写
// ----------------------------------------------------------------------------
// 分工写死，不许越界：
//   · 写知识的是 AI，播报与点评是始弦——她的台词不得编造世界规则，只解释已有结论；
//   · 机械提示（档位、条数、文件路径）保持事实口吻，她的语气只加在措辞层；
//   · 她的台词只出现在「事后」与「空态」，流程按钮文案保持简洁，不抢戏。
// 她的话以 ATL_NOTE_OPEN/CLOSE 包裹，产出框只取 yaml 代码块，所以她的话不会污染条目。
//
// ⚠ 人设与台词由 Gemini（agy-gemini-3.8-flash-low）依据原版预设逐字原文重写，
//   产出留在 tools/gemini-tasks/out1-人设.md / out2-讲话.md / out3-收尾与技能模板.md。
//   重写的要点：把「傲娇」收窄到只影响用词温度，行动上一律照办——原版人设里
//   「有点小小的傲娇」「说话直接、不绕弯子」正是模型学了之后拿去顶嘴的来源。
// ============================================================================
var ATL_NOTE_OPEN = '<<<SX';
var ATL_NOTE_CLOSE = 'SX>>>';
// ⑧ 页的始弦人设：唯一真源是 10-base.js 的 SX_PERSONA_ORIGINAL（原版预设人设原文，一字不改）。
// 人设只出现在**最终提示词的最头部**（sxHead 的第 0 段）。
var ATL_SX_VOICE = SX_PERSONA_ORIGINAL;
// 插件自己的提示文案。⚠ 这些**不是始弦的台词**：它们是脚本根据状态挑出来的固定句子，
// 出现在状态行 / 交火提示条 / 空态占位里，一律不挂人物标签。
// 她的那一格（#opf-atl-sx）只放 AI 按人设写出来的那一段（<<<SX…SX>>>），没有就留空。
var ATL_TIPS = {
  atelierIntro: '这里是造物工坊，单件产出、攒入工作区后可互相校对。',
  bootEmpty: '工作区暂无条目，先在左侧输入需求并点「生成 YAML」。',
  bootReady: '书库已就绪，勾选的条目会作为参考上下文，未勾选的不送出。',
  noSpace: '尚未建立工作区，请点「＋ 新建工作区」或直接「存成条目」。',
  spaceEmpty: '当前工作区内暂无条目，点「存成条目」即可将上方产出归档至此。',
  gen: '换一件东西来造。要接着改上面那件，就去「③ 改进」写要求。',
  poorPick: '当前未输入任何需求，也未载入参考条目，请在左侧填入要求后重试。',
  needReq: '需求栏为空，请在左侧写明具体需求，或从下方载入现成条目。',
  needDir: '改进要求为空，请在此处写明改动点，例如「品质提到传说，补齐对应消耗」。',
  needDirChip: '尚未选择改动方向，请从上方标签挑选一条，或在下方输入框手写具体要求。',
  beforeCall: '翻检馆藏中…',
  waiting: '校对条目中…',
  crossShort: '交火分析至少需要勾选两项，请在工作区勾选第二条条目。',
  crossNone: '未勾选任何条目，请在工作区勾选至少两条条目后再点分析。',
  crossWaiting: '多方比对中…',
  crossDone: '交火分析完成，条目间的数值与设定比对结果已列在下方。',
  crossAbort: '交火分析已终止。',
  crossFail: '交火分析执行失败，未生成有效报告，请稍后重试。',
  noYaml: '本次返回未解析出有效 YAML，可点「📄 上次返回」查看模型原始输出。',
  tooShort: '产出篇幅明显残缺，可点「重新生成」或保留原稿不覆盖。',
  lintOk: '格式校验通过，数值与结构均符合当前档位规则。',
  lintBad: '格式校验通过，但有条目提醒，细节已标在下方列表中。',
  lintBlock: '产出包含格式硬错误，已拦截写入，具体冲突项见下方标红列表。'
};
// 生成/改进/建议/交火都要求她最后出来说一段评价（包裹在 ATL_NOTE_OPEN…CLOSE 里）。
// 顺序是硬的：先把东西按用户要求完整生出来，评价只能是产出之后的附加说明。
// 人设本身在头部（sxHead 里的原文），这里只说"怎么用"——次序与禁令。
function atlSxNoteAsk(what) {
  var w = what || '这件条目';
  return '[收尾] 必须先输出完整且闭合的 ' + fence() + 'yaml 代码块。产出完成后，再在代码块外紧接一段用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹的始弦收尾评价（1~2 句）。评价按人设来写：'
    + '就以她的身份说说' + w + '本身（数值落在哪一档、哪一项是推断、哪里和世界书口径不一致），'
    + '不得推迟、削减或替代前文产出。严禁反问、质疑、说教或建议用户修改需求，严禁要求用户确认。'
    + '整段放在代码块之外。';
}
function atlSxNote(raw) {
  var m = String(raw || '').match(/<<<SX([\s\S]*?)SX>>>/);
  return m ? String(m[1]).trim() : '';
}
// 页头那句流程说明：插件文案，不是她的话
function atlRenderHint() {
  var h = atlEl('opf-atl-hint'); if (!h) return;
  h.textContent = ATL_TIPS.atelierIntro;
}
function atlRand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function atlSxBootNote() {
  var A = atlInit();
  var b = atlCtxBundle();
  if (!A.items.length) return ATL_TIPS.bootEmpty;
  if (!b.count) return '工作区里有 ' + A.items.length + ' 条部件；勾选后才会一起发给 AI。';
  return '工作区里有 ' + A.items.length + ' 条部件，本次带上 ' + b.count + ' 条。';
}
// ---------------- 自检结论：脚本算出来的机械文本，不挂人物标签 ----------------
function atlLintVerdict(r) {
  if (!r) return '';
  if (r.ok && !r.issues.length) return ATL_TIPS.lintOk;
  if (r.ok) return ATL_TIPS.lintBad;
  var n1 = r.issues.filter(function (x) { return x.level === 'error'; })[0];
  return ATL_TIPS.lintBlock + '（' + (n1 ? n1.msg.split('：')[0] : '有硬错误') + '）';
}
// 她的那一格：只放 AI 按人设写的那段。空＝隐藏（绝不用脚本的固定句子顶上）
function atlSxSay(note) {
  var box = atlEl('opf-atl-sx'); if (!box) return;
  var t = String(note || '').trim();
  box.textContent = t ? '◇ 始弦：' + t : '';
  box.style.display = t ? 'block' : 'none';
  if (t) { atlCls(box, 'remove', 'open'); atlCls(box, 'add', 'open'); }
}
function atlSxQuiet() { var box = atlEl('opf-atl-sx'); if (box) { box.textContent = ''; box.style.display = 'none'; } }
// 任务块（人设与头部四段走 sxHead()，不在这里拼）。
// 这里只发格式模板与机械输出要求：世界规则、档位条款一律不发——
// 那些东西会被模型当成跟你平级的另一套权威，回头拿它来反驳你。
// 唯一的例外是全局文风设置——它只规定叙述文字怎么写，不涉及立场。
function atlSystem(kindId, genOrFix) {
  var kind = atlKind(kindId);
  var L = [];
  L.push('[格式模板 · ' + kind.label + ']\n' + kind.yaml);
  if (kind.yamlAlt) L.push('[格式模板 · ' + (kind.altLabel || kind.label) + ']\n' + kind.yamlAlt);
  if (kind.notes && kind.notes.length) {
    L.push('[字段怎么填]\n' + kind.notes.map(function (n) { return '· ' + n; }).join('\n'));
  }
  L.push(ATL_OUTPUT_RULES);
  L.push(GLOBAL_STYLE_RULES);
  L.push(genOrFix === 'fix' ? ATL_FIX_TASK : ATL_GEN_TASK);
  L.push(atlSxNoteAsk());
  return macroFill(L.join('\n\n'));
}
// 生成/改进各一句功能刚需。原来这两句挂在 user 段里，但"本轮输入"该是用户写的内容，
// 所以归到任务侧（插在 sx_hubian 之后、用户输入之前）。
var ATL_GEN_TASK = '请按{{user}}写下的需求制作这件条目，只输出一个包含完整字段的 yaml 代码块。';
var ATL_FIX_TASK = '请按{{user}}的要求修改，要求删除的内容直接从结果中剔除，只输出修改后的完整 yaml 代码块。';
// 本页统一走这个：头部（人设原文＋启用的世界书＋sx_kanshu＋sx_hubian）
// ＋ 联动部件（排在启用的世界书条目之后）＋ 任务 ＋ 本轮输入
function atlMessages(task, user) {
  var ctx = atlCtxBundle();
  return sxMessages(task, user, ctx.count ? ctx.text : '');
}
// 只剩机械要求：怎么让产出能被程序解析。价值观、规则、档位一律不在这里出现。
var ATL_OUTPUT_RULES = [
  '【输出的样子】',
  '1. 只输出一个 ' + fence() + 'yaml 代码块。',
  '2. 键值用半角冒号加一个空格写（`名称: 霜罗`），缩进只用空格、每次 2 格。',
  '3. 值里带冒号的加引号，例如 `- "范围:4"`。'
].join('\n');
// 本轮输入＝用户写下的需求（参考内容一并在内）
function atlGenPrompt() {
  var A = atlInit();
  var kind = atlKind(A.buf.kind);
  var L = [];
  L.push('[本次要造的' + kind.noun + ']\n' + (String(A.buf.req || '').trim() || '（需求为空：按上面的格式模板造一件' + kind.label + '）'));
  if (String(A.buf.ref || '').trim()) L.push('[参考内容]\n' + String(A.buf.ref).trim());
  return macroFill(L.join('\n\n'));
}
// 本轮输入＝用户这次的改进要求（当前 YAML 一并在内）
function atlFixPrompt(dir) {
  var A = atlInit();
  var cur = String(A.buf.yaml || '').trim();
  var L = [];
  L.push('[用户要求]\n' + String(dir || '').trim());
  L.push('[当前 YAML（' + cur.length + ' 字符）]\n' + cur);
  return macroFill(L.join('\n\n'));
}
function atlSugPrompt() {
  var A = atlInit();
  var cur = String(A.buf.yaml || '').trim();
  var L = [];
  L.push('下面是一件' + atlKind(A.buf.kind).label + '的 YAML（' + cur.length + ' 字符，节选如下）。请给出 3~5 条具体的改进方向，每条一行、不超过 40 字，直接写怎么做（例如"把品质降到优良并补一条反噬代价"）。不要输出 YAML 本体，不要解释。');
  L.push(cur.slice(0, 2500));
  // 收尾评价（Gemini out3 · SUG_TAIL）
  L.push('[收尾] 建议列表输出完毕后，在末尾用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹始弦的 1 句评价，直接指出当前条目最值得调整的一处，不反问、不说教。');
  return macroFill(L.join('\n\n'));
}
function atlCrossPrompt(useWb) {
  var b = atlCtxBundle();
  var L = [];
  L.push('[待对照的部件（共 ' + b.count + ' 条，' + b.chars + ' 字符）]\n' + b.text);
  if (b.dropped.length) L.push('（因上下文上限省略了 ' + b.dropped.length + ' 条：' + b.dropped.join('、') + '）');
  if (useWb && ST.worldInfo) L.push('[世界书参考（② 页勾选，共 ' + ST.worldInfo.length + ' 字符）]\n' + ST.worldInfo);
  L.push('[输出] 按四段写：【严重冲突】/【口径不一致】/【重复或功能重叠】/【可选优化】；'
    + '每段内每条格式为「涉及条目 → 问题 → 建议」；某段没有问题的就写「无」。不要重抄 YAML，不要输出代码块。');
  // 收尾评价（Gemini out3 · CROSS_TAIL）
  L.push('[收尾] 交火报告输出完毕后，在末尾用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹始弦的 1~2 句评价，直接指出多件部件间最冲突或最该先动的一处，不反问、不说教。');
  return macroFill(L.join('\n\n'));
}

// ---------- 通用小工具 ----------
// 判定"这条要求本身就是要删 / 要缩"：命中时缩水保护放宽——否则模型乖乖删了反而会被拦下，
// 用户看到的是"它又没删掉"。词表里必须包含"删掉/去掉/取消/不要"这类口语说法。
function atlWantsShort(dir) {
  return /精简|简化|缩短|短一点|更短|压缩|删|去掉|去除|移除|减少|瘦身|太长|删除|删掉|删去|取消|不要|别要|合并重复|去掉重复|清掉|砍掉/.test(String(dir || ''));
}
function atlShrinkSuspect(before, after, dir) {
  var b = Number(before) || 0;
  return b >= 200 && (Number(after) || 0) < b * (atlWantsShort(dir) ? 0.45 : 0.7);
}
function atlPushHist(label) {
  var A = atlInit();
  A.hist.push({ at: Date.now(), label: label || '改动', yaml: String(A.buf.yaml || '') });
  if (A.hist.length > ATL_HIST_MAX) A.hist.shift();
}
function atlUndo() {
  var A = atlInit();
  var last = A.hist.pop();
  if (!last) { toast('没有可撤回的改动', 'warning'); return false; }
  A.buf.yaml = last.yaml;
  var out = atlEl('opf-atl-out'); if (out) out.value = last.yaml;
  toast('已撤回「' + last.label + '」（' + new Date(last.at).toLocaleTimeString() + '）', 'success');
  atlLintRun();
  atlDraftSave();
  return true;
}
function atlCopyText(txt, emptyMsg) { destCopyText(String(txt || ''), emptyMsg); }
function atlDownload(name, text) {
  try {
    var blob = new Blob([String(text || '')], { type: 'text/yaml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 0);
    toast('已下载 ' + name, 'success');
  } catch (e) { toast('下载失败：' + (e && e.message ? e.message : e), 'error'); }
}
function atlStat(s) { var e = atlEl('opf-atl-status'); if (e) e.textContent = s; }
// 确认框：没有 window 的环境（离线验收/脚本里）不抛异常。
// 默认可撤销的操作在无 UI 时放行（fallback=true），不可撤销的删除类一律拦下（fallback=false）。
function atlConfirm(msg, fallback) {
  try {
    if (typeof window !== 'undefined' && window && typeof window.confirm === 'function') return !!window.confirm(msg);
  } catch (e) {}
  return !!fallback;
}
function atlSetRunning(on) {
  ['opf-atl-ping', 'opf-atl-kinds', 'opf-atl-check', 'opf-atl-copy', 'opf-atl-download', 'opf-atl-save',
    'opf-atl-fix', 'opf-atl-sug', 'opf-atl-newspace', 'opf-atl-regroup', 'opf-atl-all', 'opf-atl-none', 'opf-atl-export',
    'opf-atl-wipe', 'opf-atl-crosstodir', 'opf-atl-crosscopy', 'opf-atl-undo'].forEach(function (id) {
      var b = atlEl(id); if (b) b.disabled = !!on;
    });
  // 生成按钮跟着全局运行态走：运行时**不禁用**，改成「停止生成」，点了就立即中止（原来是 disabled，停不下来）
  // 交火按钮的文案由 atlProgress 自己写（运行中要显示已用时间），这里只负责它的禁用态与收尾复位。
  var g = atlEl('opf-atl-gen');
  if (g) {
    g.disabled = false;
    g.textContent = on ? (ST.stopReq ? '■ 停止中…' : '■ 停止生成') : '🎨 生成 YAML';
    g.title = on ? '点一下立即停止：中止在途请求' : '按需求造一件新的：这一下不会覆盖工作区里已有的条目';
  }
  if (!on) {
    var x = atlEl('opf-atl-cross');
    if (x) { x.textContent = '🔥 交火分析'; atlCls(x, 'remove', 'atl-danger'); }
  }
}
// 「点了没反应」的在途反馈：generateRaw 是非流式的（插件的流式只在 ⑤ 页自建传输里），
// 所以这里给不出逐字回显；至少要给秒表和一句"还在等"，别让界面看起来像死了。
function atlProgressStart(label) {
  atlProgressStop();
  var t0 = Date.now();
  atlStat(ATL_TIPS.waiting);
  atlInit()._atlTick = setInterval(function () {
    var s = Math.round((Date.now() - t0) / 1000);
    var el = atlEl('opf-atl-cross');
    if (el) { el.textContent = '■ 终止等待（已用 ' + s + 's）'; atlCls(el, 'add', 'atl-danger'); }
    atlStat(label + '：等待模型返回，已用 ' + s + 's（非流式，返回前看不到中间内容）');
  }, 1000);
}
function atlProgressStop() {
  var A = atlInit();
  if (A._atlTick) { clearInterval(A._atlTick); A._atlTick = null; }
  var el = atlEl('opf-atl-cross');
  if (el) { el.textContent = '🔥 交火分析'; atlCls(el, 'remove', 'atl-danger'); }
}
// 真正中止主 API 的等待：STscript 的 /abort（TavernHelper.triggerSlash 转斜杠命令）。
// 拿不到 TavernHelper 时不能假装成功——如实说明只能等它返回。
async function atlTerminateRun() {
  var th = (typeof TavernHelper !== 'undefined' && TavernHelper && typeof TavernHelper.triggerSlash === 'function') ? TavernHelper : null;
  if (!th) { toast('这个环境读不到 TavernHelper，无法中止：请等模型返回，或换用「直连 + 真流式」的页面', 'warning'); return; }
  try {
    await th.triggerSlash('/abort');
    toast('已发送中止：等待会立刻结束，改用短需求或减少勾选再试', 'success');
  } catch (e) {
    toast('中止失败：' + atlDiag(e), 'error');
  }
}
// DOM 桩 / 极简环境里没有 classList，操作一律走这条窄通道，别让 UI 反馈自己把流程炸掉
function atlCls(el, act, name) {
  try { if (el && el.classList && typeof el.classList[act] === 'function') el.classList[act](name); } catch (e) {}
}
// 交火分析的提示条：勾了几条、够不够、超出上限丢了谁，全写在 ⑤ 区里
function atlRenderCrossNote(state) {
  var b = atlCtxBundle();
  var box = atlEl('opf-atl-crossnote'); if (!box) return;
  var st = String(state || 'idle').replace(/^running\d*$/, 'running');
  atlCls(box, 'remove', 'ok'); atlCls(box, 'remove', 'warn');
  if (st === 'running') {
    box.textContent = '分析中：已带 ' + b.count + ' 条 / ' + b.chars + ' 字符，正在等模型返回。'
      + '交火分析是一次整体审查（条目多、更长，比生成单件慢很多）；这个按钮在这期间会显示已用时间，随时可以点它终止。';
    atlCls(box, 'add', 'ok');
    return;
  }
  if (b.count >= 2) {
    box.textContent = '交火分析：已勾选 ' + b.count + ' 条（' + b.chars + ' 字符），可以点了。'
      + '分析对象就是这些勾选项，没勾的一条都不会发出去。'
      + (b.dropped.length ? '｜注意：因上下文上限已省略 ' + b.dropped.length + ' 条（' + b.dropped.join('、') + '），它们不会参与分析。' : '');
    atlCls(box, 'add', 'ok');
    return;
  }
  box.textContent = b.count === 1
    ? '交火分析至少要比 2 条（拿一条跟谁对照？）：请到上面「④ 工作区」的条目前面再勾上至少一条——勾选框在工作区列表里，不在这一屏。'
      + '\n' + ATL_TIPS.crossShort
    : '交火分析需要先勾选条目：请到上面「④ 工作区」把要一起对照的条目勾上（至少 2 条），勾选框在每个条目的左端。'
      + (b.total ? '' : '（工作区还是空的：先在 ① 里生成一件，点「📥 存成条目」存进工作区）')
      + '\n' + (b.total ? ATL_TIPS.crossNone : ATL_TIPS.bootEmpty);
  atlCls(box, 'add', 'warn');
}
// 提示条 + 工作区整体闪一下，把视线拉回去（勾选框在页面别处，容易找不到）
function atlFlashWorkspace() {
  atlRenderCrossNote('idle');
  atlRenderSpaces();
  var box = atlEl('opf-atl-crossnote');
  if (box) {
    atlCls(box, 'remove', 'warn'); atlCls(box, 'add', 'warn');
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
  }
  var host = atlEl('opf-atl-spaces'); if (!host || typeof host.querySelectorAll !== 'function') return;
  var rows = host.querySelectorAll('.atl-item');
  [].slice.call(rows).slice(0, 6).forEach(function (r) {
    atlCls(r, 'remove', 'flash');
    atlCls(r, 'add', 'flash');
    setTimeout(function () { atlCls(r, 'remove', 'flash'); }, 2600);
  });
}
async function atlCall(msgs, label, opts) {
  var o = opts || {};
  atlStat(label + '：' + ATL_TIPS.beforeCall + '（' + label + '）');
  var t0 = Date.now();
  // 与分段写同一条通道：配了真流式就走流式（绕开 Cloudflare 524），接收进度打到状态行；
  // 传了 extra（如 responseLength 覆盖）时仍走原 callModel，避免选项被静默丢掉。
  var resp = o.extra
    ? await callModel(msgs, o.extra)
    : await callModelSeg(msgs, label, function (note) { atlStat('◇ ' + note); });
  var A = atlInit();
  A.meta.lastRaw = String(resp || '');
  atlStat(label + '：返回 ' + A.meta.lastRaw.length + ' 字符（' + Math.round((Date.now() - t0) / 1000) + 's）');
  return A.meta.lastRaw;
}
function atlDiag(err) {
  var m = (err && err.message) ? err.message : String(err || '');
  if (/524/.test(m) && /cloudflare|timeout|cf-error/i.test(m)) return '中转站超时（Cloudflare 524）：源站 100 秒内没回字节。这一页的输出很短，多半是上游在排队——稍后重试或换个时段。';
  var code = m.match(/\b(50[234])\b/);
  if (code) return '网关返回 ' + code[1] + '（可重试类），稍后再试。';
  if (/No message generated/i.test(m)) return '模型返回空（可能被中转截断或安全策略拦下），可重试。';
  if (/aborted|Cancelled|停止/i.test(m)) return '已中止。';
  return m.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// ============================================================================
// 动作
// ============================================================================
function atlLintRun() {
  var A = atlInit();
  var box = atlEl('opf-atl-lint'); if (!box) return null;
  var r = atlYamlLint(A.buf.yaml, A.buf.kind);
  if (!String(A.buf.yaml || '').trim()) { box.textContent = '尚未自检（产出为空）'; return r; }
  var L = [];
  var errN = r.issues.filter(function (x) { return x.level === 'error'; }).length;
  var warnN = r.issues.length - errN;
  L.push((errN ? '❌ ' : '✓ ') + '自检：' + r.stats.lines + ' 行 / ' + r.stats.chars + ' 字符 / 顶层字段 ' + r.stats.fields + ' 个（类型：' + r.stats.kind + '）'
    + (r.issues.length ? '｜错误 ' + errN + ' / 提醒 ' + warnN : '｜没有问题'));
  // 自检结论：脚本算出来的机械文本，不挂人物标签（她的话只来自 AI 那一段）
  var head = atlLintVerdict(r);
  if (head) L.push(head);
  if (r.stats.topKeys && r.stats.topKeys.length) L.push('顶层字段：' + r.stats.topKeys.join('、'));
  r.issues.forEach(function (x) { L.push((x.level === 'error' ? '❌ ' : '⚠ ') + x.msg); });
  box.textContent = L.join('\n');
  return r;
}
function atlSyncOut() { var A = atlInit(); var o = atlEl('opf-atl-out'); if (o) o.value = String(A.buf.yaml || ''); }
function atlSyncInputsFromBuf() {
  var A = atlInit();
  var k = atlEl('opf-atl-kind'); if (k) k.value = A.buf.kind;
  var n = atlEl('opf-atl-name'); if (n) n.value = A.buf.name || '';
  var r = atlEl('opf-atl-req'); if (r) r.value = A.buf.req || '';
  var f = atlEl('opf-atl-ref'); if (f) f.value = A.buf.ref || '';
  var d = atlEl('opf-atl-dir'); if (d) d.value = A.buf.dir || '';
  atlSyncOut();
}
function atlRenderKindSelect() {
  var sel = atlEl('opf-atl-kind'); if (!sel) return;
  var A = atlInit();
  if (!sel.options.length) {
    ATL_KINDS.forEach(function (k) {
      var o = document.createElement('option'); o.value = k.id; o.textContent = k.label; sel.appendChild(o);
    });
  }
  sel.value = A.buf.kind;
}
function atlRenderSpaceSelect() {
  var sel = atlEl('opf-atl-space'); if (!sel) return;
  var A = atlInit();
  var keep = sel.value;
  sel.textContent = '';
  A.spaces.forEach(function (sp) {
    var o = document.createElement('option'); o.value = sp.id; o.textContent = sp.name; sel.appendChild(o);
  });
  if (keep && atlSpace(keep)) sel.value = keep;
}
function atlRenderCtxNote() {
  var el = atlEl('opf-atl-ctxnote'); if (!el) return;
  var b = atlCtxBundle();
  if (!b.count) { el.textContent = '联动上下文：未勾选任何条目（只发当前这一件）'; return; }
  el.textContent = '联动上下文：已勾选 ' + b.count + ' 条（' + b.chars + ' 字符）会一起发给 AI'
    + (b.dropped.length ? '｜因上限省略 ' + b.dropped.length + ' 条：' + b.dropped.join('、') : '');
}
function atlRenderKindsBox() {
  var box = atlEl('opf-atl-kindsbox'); if (!box) return;
  box.textContent = '';
  var L = ['字段骨架速查（点「插入」把骨架填进产出框，再照着写或让 AI 改）'];
  box.appendChild(document.createTextNode(L.join('\n') + '\n\n'));
  ATL_KINDS.forEach(function (k) {
    var row = document.createElement('div'); row.className = 'opf-step-ref-row'; row.style.margin = '2px 0';
    var t = document.createElement('span'); t.className = 'opf-ref-tag'; t.textContent = k.label;
    var b = document.createElement('span'); b.className = 'opf-dim'; b.textContent = '字段：' + (k.fields || []).join(' / ');
    var ins = document.createElement('button'); ins.type = 'button'; ins.className = 'opf-step-act'; ins.textContent = '插入';
    ins.title = '把骨架填进产出框，值可以自己写，也可以让我按需求生成';
    ins.addEventListener('click', function () {
      var A = atlInit();
      atlPushHist('插入骨架');
      A.buf.kind = k.id; A.buf.yaml = k.yaml;
      atlRenderKindSelect(); atlSyncOut(); atlLintRun(); atlDraftSave();
      atlStat('已把骨架填进产出框：把值填上，或直接写需求生成。');
      toast('已插入「' + k.label + '」的字段骨架（把值填上，或直接让 AI 按需求生成）');
    });
    var pre = document.createElement('pre'); pre.className = 'opf-box opf-char-report'; pre.style.margin = '2px 0 8px';
    pre.textContent = k.yaml + (k.yamlAlt ? '\n\n' + k.yamlAlt : '')
      + (k.notes && k.notes.length ? '\n\n（字段怎么填）\n' + k.notes.join('\n') : '');
    row.appendChild(t); row.appendChild(b); row.appendChild(ins);
    box.appendChild(row); box.appendChild(pre);
  });
}
// 工作区渲染与页面接线已拆到 80b-atelier-ui.js（同一命名空间，函数声明全局可见）。
