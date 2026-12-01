//@module 60b-destiny-check — ④命定系统：AI 检查（只报告不改写）的请求组装、结果归一化与复核卡片渲染
// ---------- AI 检查（只报告，不改写；修改一律回到分段，再由脚本重新拼装）----------
var DEST_REVIEW_SEG_BY_NAME = [
  { id: 'pact', re: /契约|核心机制|定义|隐蔽|缔结/ },
  { id: 'fp', re: /命运点数|FP|消耗|获取|档位|情感修正/ },
  { id: 'spirit', re: /命定之灵|人设|开场白|功能|规则|灵/ },
  { id: 'voice', re: /语言格式|标签|参数|范例|口吻/ },
  { id: 'slots', re: /setvar|变量槽|槽位|复活机制|系统名|系统核心/ },
  { id: 'frame', re: /命名|骨架|系统名|核心名|撞名|重名/ },
  { id: 'hooks', re: /抽卡|扩展|钩子/ }
];
function destReviewSegId(s){
  var t = String(s || '');
  for (var i = 0; i < DEST_REVIEW_SEG_BY_NAME.length; i++) { if (DEST_REVIEW_SEG_BY_NAME[i].re.test(t)) return DEST_REVIEW_SEG_BY_NAME[i].id; }
  return 'pact';
}
async function destAiReview(){
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  if (!ST.dest || !ST.dest.body) { toast('请先点「🎁 脚本封装」（拼出正文后再检查）', 'warning'); return; }
  var task = opfNewTask('destAiReview'); renderRunButtons();
  var box = getEl('opf-dest-review'), rb = getEl('opf-dest-reviewbox');
  if (box) box.textContent = '';
  if (rb) rb.textContent = '检查中…（只审校、不改写）';
  try {
    var L = [];
    L.push('[任务] 审校一份已经拼装好的「命定系统」核心条目正文。你只做审校与报告，**禁止改写正文**（修正由插件回到对应分段去做）。');
    L.push('[标准]\n' + DEST_STANDARD);
    L.push('[联动链条]\n' + DEST_LINK_CHAIN);
    L.push('[各分段标题（用于定位"改哪一段"）]\n' + destSegs().map(function (s) { return s.id + ' = ' + s.title; }).join('\n'));
    L.push('[正在审校的成品正文（脚本拼装）]\n' + String(ST.dest.body || '').slice(0, 24000));
    L.push('[输出] 只输出一个 ' + fence() + 'json 代码块，结构如下，不要任何其它文字：\n{"总评":"一两句","问题":[{"级别":"高|中|低","段":"pact","位置":"问题出现在正文的哪一句/哪个字段","问题":"具体是什么问题","建议":"怎么改"}]}\n最多 12 条，按严重程度排序；没有问题时 "问题":[]。');
    var resp = await callModel(destMessages(destSystemContent(), L.join('\n\n')));
    var j = rxExtractJson(resp);
    var issues = (j && Array.isArray(j['问题'])) ? j['问题'] : null;
    if (!issues) {
      if (rb) rb.textContent = '模型没有返回可解析的 JSON（原文见下）\n\n' + String(resp || '').slice(0, 4000);
      ST.dest.reviewRaw = String(resp || '');
      toast('AI 检查没返回可解析的结果，可重试（原文已显示在检查区）', 'warning');
      return;
    }
    ST.dest.review = String((j && j['总评']) || '');
    ST.dest.reviewIssues = issues.map(function (x, i) {
      return {
        i: i, level: String(x['级别'] || '中'), segId: destReviewSegId(x['段'] + ' ' + x['位置'] + ' ' + x['问题']),
        where: String(x['位置'] || ''), issue: String(x['问题'] || ''), fix: String(x['建议'] || ''),
        done: false
      };
    });
    destRenderReview();
    toast(issues.length ? ('AI 检查完成：' + issues.length + ' 条问题（每条都能一键回到对应分段修，改完自动重新拼装）') : 'AI 检查完成：没有发现问题', issues.length ? 'warning' : 'success');
  } catch (e) { toast('AI 检查出错：' + (e && e.message ? e.message : e), 'error'); }
  finally { opfFinishTask(task); renderRunButtons(); destDraftCacheSave(); }
}
function destRenderReview(){
  var box = getEl('opf-dest-review'), rb = getEl('opf-dest-reviewbox');
  if (!box) return;
  box.textContent = '';
  var list = ST.dest.reviewIssues || [];
  if (rb) rb.textContent = ST.dest.review ? ('总评：' + ST.dest.review) : (list.length ? '' : '尚未检查');
  if (!list.length) return;
  var doneN = list.filter(function (x) { return x.done; }).length;
  var head = document.createElement('div'); head.className = 'opf-step-ref-row';
  var info = document.createElement('span'); info.className = 'opf-dim';
  info.textContent = '共 ' + list.length + ' 条（已处理 ' + doneN + '）｜点「✨ 修这一段」只改对应分段，改完插件自动重新拼装并复检';
  head.appendChild(info);
  box.appendChild(head);
  list.forEach(function (x) {
    var row = document.createElement('div'); row.className = 'opf-step-ref-row';
    var tag = document.createElement('span'); tag.className = 'opf-ref-tag' + (x.level === '高' ? ' dirty' : '');
    tag.textContent = x.level + '｜' + destSegOf(x.segId).title;
    var msg = document.createElement('span'); msg.className = 'opf-dim';
    msg.textContent = (x.where ? '[' + x.where + '] ' : '') + x.issue + (x.fix ? ' → ' + x.fix : '');
    if (x.done) msg.style.textDecoration = 'line-through';
    row.appendChild(tag); row.appendChild(msg);
    var b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'opf-step-act'; b1.textContent = '✨ 修这一段';
    b1.addEventListener('click', async function () {
      if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
      await refineDestSeg(x.segId, '按审校意见修正本段（只改本段，不新增设定、不改动其它段的内容）：\n问题：' + x.issue + (x.fix ? '\n建议改法：' + x.fix : '') + (x.where ? '\n出现位置：' + x.where : ''));
      if (ST.dest.segs[x.segId]) {
        destFinalizeScript(true);
        x.done = true;
        destRenderReview();
        toast('已修「' + destSegOf(x.segId).title + '」并重新拼装（正文 ' + String(ST.dest.body || '').length + ' 字符）', 'success');
      }
    });
    row.appendChild(b1);
    var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'opf-step-act'; b2.textContent = '我自己看';
    b2.title = '展开并滚动到该分段';
    b2.addEventListener('click', function () {
      var ph = getEl('opf-dph-' + x.segId);
      if (ph) { ph.classList.add('open'); ph.scrollIntoView({ block: 'center' }); }
    });
    row.appendChild(b2);
    var b3 = document.createElement('button'); b3.type = 'button'; b3.className = 'opf-step-act'; b3.textContent = '忽略';
    b3.addEventListener('click', function () { x.done = true; destRenderReview(); destDraftCacheSave(); });
    row.appendChild(b3);
    box.appendChild(row);
  });
}
async function finalizeDest(){
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var done = destSegs().filter(function (s) { return ST.dest.segs[s.id]; });
  if (!done.length) { toast('还没有任何分段内容，请先「分段初稿」', 'warning'); return; }
  var task = opfNewTask('finalizeDest'); renderRunButtons();
  var outEl = getEl('opf-dest-out'); if (outEl) outEl.textContent = '封装中…';
  var noteEl = getEl('opf-dest-outnote'); if (noteEl) noteEl.textContent = '';
  try {
    var all = destSegs().map(function (s) { return '【' + s.title + '】\n' + (ST.dest.segs[s.id] || '（无）'); }).join('\n\n');
    var msg = '【最终封装（世界书条目正文）】\n请以“始弦的魔法大典”的身份，把下面的分段内容整理成一份可直接粘进世界书「命定系统」条目的正文。\n\n[全部分段]\n' + all + '\n\n' + DEST_SPEC + (destEjsOn()
      ? '\n\n[EJS 保留要求·最高优先级]\n本核心是 EJS 重型核心，各分段里的 `<%_ … _%>`、`<% … %>`、`<%- … %>` 标签、if/for 的 `{ _%>` 与 `} _%>` 配对、以及全部变量名必须「原样保留」：不得为了排版整洁而改写、合并、重排或删除任何 EJS 标签；只在标签之间做正文的整合与去重。整合后必须复核：块开始与块结束数量相等、每个分支里 `<{{getvar::系统名}}>` 都完整闭合。'
      : '') + '\n\n系统核心名以「骨架与命名」段为准；没写清楚就按内容拟一个。';
    var msgs = destMessages(destSystemContent(), msg);
    var resp = await callModel(msgs);
    var ex = extractDestEntry(resp);
    if (!ex.ok) toast('未能从回复中提取 ' + fence() + 'text 代码块（已用原文兜底，可重试一次）', 'warning');
    var body = destExtractYamlBody(resp);
    if (body == null) body = ex.body;
    ST.dest.body = body;
    ST.dest.out = destBuildFrame(body);
    ST.dest.meta = ex.meta;
    ST.dest.outNote = destLint(body).concat(destEjsLint(body));
    if (outEl) outEl.textContent = ST.dest.out;
    if (noteEl) noteEl.textContent = destNoteText();
    if (ex.ok && !ST.dest.outNote.length) toast('已封装完成：YAML 框架 + 条目正文（正文可单独复制后粘进世界书）', 'success');
    else toast('已封装' + (ST.dest.outNote.length ? '（' + ST.dest.outNote.length + ' 条自检提示，见输出区上方）' : ''), 'warning');
  } catch (e) { toast('最终封装出错：' + (e && e.message ? e.message : e), 'error'); }
  finally { opfFinishTask(task); renderRunButtons(); destDraftCacheSave(); }
}
function extractDestEntry(text){
  var F = fence();
  var t = String(text || '');
  var idx = t.indexOf(F + 'text');
  if (idx < 0) idx = t.indexOf(F);
  if (idx < 0) return { ok: false, body: t.trim(), meta: '' };
  var start = t.indexOf('\n', idx);
  if (start < 0) return { ok: false, body: t.trim(), meta: '' };
  var end = t.indexOf(F, start + 1);
  var body = end > start ? t.slice(start + 1, end) : t.slice(start + 1);
  body = body.replace(/^\n+/, '').replace(/\s+$/, '');
  var meta = end > start ? t.slice(end + F.length).trim() : '';
  return { ok: !!body, body: body, meta: meta };
}
function destSlotValue(t, name){
  var re = new RegExp('\\{\\{setvar::' + name + '::');
  var i = String(t).search(re);
  if (i < 0) return '';
  var m = String(t).slice(i).match(/^\{\{setvar::[^:]+::([\s\S]*?)\}\}/);
  return m ? m[1].trim() : '';
}
// 把 {{setvar::…}} 区段遮成空格（保留换行），用于「只检查槽位之外」的装饰检查
function destMaskSetvars(t){
  return String(t || '').replace(/\{\{setvar::[\s\S]*?\}\}/g, function (m) { return m.replace(/[^\n]/g, ' '); });
}
// 从模型回复里剥离 YAML 框架，取回「正文」块标量（找不到框架则返回 null）
function destExtractYamlBody(text){
  var t = String(text || '');
  var m = t.match(/```ya?ml\s*\n([\s\S]*?)```/) || t.match(/```\s*\n([\s\S]*?)```/);
  var doc = m ? m[1] : t;
  var lines = doc.split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var mm = lines[i].match(/^(\s*)正文\s*:\s*\|[-+]?\s*$/);
    if (!mm) continue;
    var base = mm[1].length + 2, out = [];
    for (var j = i + 1; j < lines.length; j++) {
      var l = lines[j];
      if (l.trim() === '') { out.push(''); continue; }
      if ((l.match(/^ */) || [''])[0].length < base) break;
      out.push(l.slice(base));
    }
    var body = out.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
    return body || null;
  }
  return null;
}
function destYamlQuote(v){
  var s = String(v == null ? '' : v);
  return /^[\s>|&*!%@`{}\[\],#?:-]|[:#]\s|\s$/.test(s) ? '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' : s;
}
// 条目元数据 + 正文 → 完整 YAML 文档（框架由插件确定生成，模型只负责正文）
function destBuildFrame(body){
  var b = String(body || '');
  var g = function (n) { return destSlotValue(b, n); };
  var authorEl = getEl('opf-dest-author');
  var author = ((authorEl && authorEl.value) || '').trim() || '未署名';
  var core = g('系统核心') || '未命名核心';
  var L = [];
  L.push('命定系统条目:');
  L.push('  注释名: ' + destYamlQuote('[本体][命定系统]' + core + '(' + author + ')'));
  L.push('  constant: true');
  L.push('  position: 4');
  L.push('  depth: 1');
  L.push('  order: 1100');
  L.push('  disable: true');
  L.push('  selective: false');
  L.push('  probability: 100');
  L.push('  key: []');
  L.push('  系统名: ' + destYamlQuote(g('系统名')));
  L.push('  系统核心名: ' + destYamlQuote(g('系统核心名')));
  L.push('  系统核心: ' + destYamlQuote(core));
  L.push('  fp定义: ' + destYamlQuote(g('fp定义')));
  L.push('  篇幅: ' + b.length);
  L.push('  正文: |-');
  b.split('\n').forEach(function (l) { L.push('    ' + l); });
  return L.join('\n');
}
// 去装饰：清掉 markdown 标记，但跳过 {{setvar::…}} 槽位（其中 `# 体系名的加护` 是既有惯例）
// 以及 EJS/JS 代码区（<% … %> 内外的反引号、# 、--- 都是代码，动了就把核心改坏）
function destCleanMarkdown(body){
  var stats = { bold: 0, head: 0, star: 0, rule: 0, tick: 0, ejs: 0 };
  var t = String(body || '');
  var spans = [], re = /\{\{setvar::[\s\S]*?\}\}/g, m;
  while ((m = re.exec(t)) !== null) spans.push([m.index, m.index + m[0].length]);
  var inSlot = function (a, b) { return spans.some(function (s) { return a < s[1] && b > s[0]; }); };
  var pos = 0, res = [], ejsDepth = 0;
  t.split('\n').forEach(function (line) {
    var lineStart = pos; pos += line.length + 1;
    if (inSlot(lineStart, lineStart + line.length)) { res.push(line); return; }
    var opens = (line.match(/<%/g) || []).length, closes = (line.match(/%>/g) || []).length;
    var inEjs = ejsDepth > 0 || opens > 0;
    if (inEjs) { res.push(line); stats.ejs++; ejsDepth += opens - closes; if (ejsDepth < 0) ejsDepth = 0; return; }
    var l = line;
    if (/^\s*#{1,6}\s+/.test(l)) { l = l.replace(/^(\s*)#{1,6}\s+/, '$1'); stats.head++; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { if (res.join('').trim() !== '') { stats.rule++; return; } }
    if (/^\s*[*+]\s+/.test(l)) { l = l.replace(/^(\s*)[*+]\s+/, '$1- '); stats.star++; }
    if (/\*\*/.test(l)) { var b1 = l; l = l.replace(/\*\*(.+?)\*\*/g, '$1'); if (l !== b1) stats.bold++; }
    if (/`/.test(l) && !/\{\{/.test(l)) { var b2 = l; l = l.replace(/`([^`]*)`/g, '$1'); if (l !== b2) stats.tick++; }
    res.push(l);
  });
  return { text: res.join('\n'), stats: stats };
}