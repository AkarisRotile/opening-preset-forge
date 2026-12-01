//@module 70b-refine-check — ⑦ 命定核心精修：本地结构体检、行级 diff(LCS)、保真校验与锚点定位（提示词与分析在 70-refine-core.js）
// ---------- 本地结构体检（零 AI）：先让脚本把事实摆出来 ----------
function refineScan(src){
  var t = String(src || '');
  var lines = t.split(/\r?\n/);
  var wrap = (t.match(/^<([^>\s{}]+)>/m) || [])[1] || '';
  var slots = destExtractSlots(t);
  var found = DEST_SLOT_ORDER.filter(function (n) { return slots.map[n]; });
  var top = [], sub = [], ejsDepth = 0;
  lines.forEach(function (l) {
    var opens = (l.match(/<%/g) || []).length, closes = (l.match(/%>/g) || []).length;
    if (ejsDepth > 0 || opens > 0) { ejsDepth += opens - closes; if (ejsDepth < 0) ejsDepth = 0; return; }   // EJS/JS 区里的"键"是代码，不是结构
    var m = l.match(/^( *)([^ \t#\-][^:：]{0,30})[:：]/);
    if (!m) return;
    var k = m[2].trim();
    if (!k || k.length > 18) return;
    if (/[\/\\<>\[\]{}"']|^\/\//.test(k)) return;
    if (/^(?:if|const|let|var|return|function)\b/.test(k)) return;
    if (m[1].length === 0) { if (top.indexOf(k) < 0) top.push(k); }
    else if (m[1].length <= 2) { if (sub.indexOf(k) < 0) sub.push(k); }
  });
  var ejsOpen = (t.match(/<%/g) || []).length, ejsClose = (t.match(/%>/g) || []).length;
  var braces = destEjsBraceDelta ? 0 : 0;
  var marks = [];
  if (wrap) {
    var o = (t.match(new RegExp('<' + wrap + '>', 'g')) || []).length;
    var c = (t.match(new RegExp('</' + wrap + '>', 'g')) || []).length;
    marks.push('包裹标签 <' + wrap + '> 开 ' + o + ' / 闭 ' + c + (o === c && o > 0 ? ' ✓' : ' ✗ 不配对'));
  } else marks.push('未找到包裹标签 <X>（这份文本可能不是条目正文）');
  marks.push('十槽 ' + found.length + '/10' + (found.length < 10 ? '（缺：' + DEST_SLOT_ORDER.filter(function (n) { return found.indexOf(n) < 0; }).join('、') + '）' : ' ✓'));
  if (ejsOpen > 0) marks.push('顶层键：这是 EJS 核心，正文由条件分支动态拼装（`<%_ if … { _%>` 跨行的块用数标签的办法切不准），脚本不做顶层键切分——交给「① 整体分析」去读');
  else marks.push('顶层键 ' + top.length + ' 个：' + top.slice(0, 8).join(' / ') + (top.length > 8 ? ' …（还有 ' + (top.length - 8) + ' 个）' : ''));
  marks.push('一级节 ' + sub.length + ' 个：' + sub.slice(0, 18).join(' / ') + (sub.length > 18 ? ' …（还有 ' + (sub.length - 18) + ' 个：' + sub.slice(18, 30).join(' / ') + '）' : ''));
  marks.push('EJS 标签 <% ' + ejsOpen + ' / %> ' + ejsClose + (ejsOpen === ejsClose ? ' ✓ 配对' : ' ⚠ 数量不等（可能是多行块，仍需人工确认）'));
  marks.push('篇幅 ' + t.length + ' 字符 / ' + lines.length + ' 行');
  return { text: marks.join('\n'), wrap: wrap, slots: found, sections: sub, top: top, chars: t.length, lines: lines.length, ejsOpen: ejsOpen, ejsClose: ejsClose };
}
function refineLoad(text, name){
  refineInit();
  var t = String(text || '');
  ST.refine.src = t;
  ST.refine.name = name || ST.refine.name || '未命名核心';
  ST.refine.analysis = ''; ST.refine.analysisObj = null; ST.refine.plan = ''; ST.refine.planObj = null;
  ST.refine.result = ''; ST.refine.diff = ''; ST.refine.fidelity = null; ST.refine.applied = [];
  ST.refine.working = t; ST.refine.steps = []; ST.refine.stepIndex = 0; ST.refine.sizeCap = 1200;
  var sc = refineScan(t);
  ST.refine.scan = sc.text;
  var ta = getEl('opf-rf-src'); if (ta) ta.value = t;
  refineEjsCheck(false);                                  // 载入即做一次 EJS 体检（零 AI）
  refineRender();
  refineSyncButtons();
  return sc;
}
// ⑦ 的 EJS 体检：直接复用 ④ 页的 destEjsLint（两层检查：通用 + 上游核实项）
function refineEjsCheck(showToast){
  refineInit();
  var t = String(ST.refine.src || '');
  var box = getEl('opf-rf-ejsout');
  if (t.indexOf('<%') < 0) {
    var msg = '这份文本里没有 EJS 标签（`<% … %>`），无需 EJS 体检。';
    if (box) box.textContent = msg;
    if (showToast) toast('文本里没有 EJS 标签', 'warning');
    ST.refine.ejsNote = '';
    return [];
  }
  var warns = destEjsLint(t);
  var tagsOpen = (t.match(/<%/g) || []).length, tagsClose = (t.match(/%>/g) || []).length;
  var decs = (t.match(/^[ \t]*@@[A-Za-z_][A-Za-z0-9_]*/gm) || []).length;
  var head = 'EJS 体检（' + tagsOpen + ' 个标签／装饰器 ' + decs + ' 行／花括号净差 ' + destEjsBraceDelta(t) + '）';
  var body = warns.length
    ? warns.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n')
    : '✓ 未发现规范问题（标签配对、花括号、作用域用法、await、装饰器拼写、渲染期字段、幂等保护等检查均通过）';
  if (box) box.textContent = head + '\n\n' + body;
  ST.refine.ejsNote = warns.length ? ('EJS 体检 ' + warns.length + ' 条提示') : 'EJS 体检通过';
  if (showToast) toast(warns.length ? ('EJS 体检发现 ' + warns.length + ' 条（见体检区）') : 'EJS 体检通过', warns.length ? 'warning' : 'success');
  return warns;
}
function refineNote(s){ var el = getEl('opf-rf-status'); if (el) el.textContent = s; }
// ---------- 行级 diff（LCS，纯脚本）----------
function refineLineDiff(a, b){
  var A = String(a).split(/\r?\n/), B = String(b).split(/\r?\n/);
  var n = A.length, m = B.length;
  if (n * m > 6000000) return null;
  var dp = new Int32Array((n + 1) * (m + 1));
  var W = m + 1;
  for (var i = n - 1; i >= 0; i--) {
    for (var j = m - 1; j >= 0; j--) {
      dp[i * W + j] = (A[i] === B[j]) ? dp[(i + 1) * W + (j + 1)] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + (j + 1)]);
    }
  }
  var ops = [], x = 0, y = 0;
  while (x < n && y < m) {
    if (A[x] === B[y]) { ops.push({ t: 'same', a: x, b: y }); x++; y++; }
    else if (dp[(x + 1) * W + y] >= dp[x * W + (y + 1)]) { ops.push({ t: 'del', a: x }); x++; }
    else { ops.push({ t: 'add', b: y }); y++; }
  }
  while (x < n) { ops.push({ t: 'del', a: x }); x++; }
  while (y < m) { ops.push({ t: 'add', b: y }); y++; }
  return ops;
}
// ---------- 保真校验：把"绝对保持"变成可核对的事实 ----------
// 抽出「口令类」短语：位于含"口令/必须包含/触发/关键词/四字/禁止"的行里，
// 这些短语消失 = 既有功能被悄悄改坏的最高信号，要单独点名
function refinePhrases(t){
  var all = {}, pass = {};
  var re = /「([^」\n]{2,40})」|【([^】\n]{2,40})】|\u201c([^\u201d\n]{2,40})\u201d|"([^"\n]{2,40})"/g;
  String(t).split(/\r?\n/).forEach(function (line) {
    var isPass = /口令|必须包含|触发|关键词|四字|禁止|专用/.test(line);
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(line)) !== null) {
      var v = (m[1] || m[2] || m[3] || m[4] || '').trim();
      if (!v) continue;
      all[v] = (all[v] || 0) + 1;
      if (isPass) pass[v] = (pass[v] || 0) + 1;
    }
  });
  return { all: all, pass: pass };
}
function refinePaths(t){
  var out = {}, re = /(?:stat_data\.[\w\u4e00-\u9fa5.\[\]]+|\/(?:主角|世界|事件|任务列表|关系列表|新闻)[\w\u4e00-\u9fa5\/.]*)/g, m;
  while ((m = re.exec(String(t))) !== null) { out[m[0]] = (out[m[0]] || 0) + 1; }
  return out;
}
function refineFidelity(before, after, wanted){
  var checks = [], diff = refineLineDiff(before, after), stats = { same: 0, add: 0, del: 0 };
  if (diff) diff.forEach(function (o) { stats[o.t === 'same' ? 'same' : (o.t === 'add' ? 'add' : 'del')]++; });
  var B = String(before), A = String(after);
  var want = String(wanted || '');
  var list = [];
  var bWrap = (B.match(/^<([^>\s{}]+)>/m) || [])[1] || '', aWrap = (A.match(/^<([^>\s{}]+)>/m) || [])[1] || '';
  var wOk = bWrap === aWrap && bWrap;
  list.push({ ok: !!wOk, k: '包裹标签', v: wOk ? ('<' + bWrap + '> 未变') : ('变了或丢失：' + bWrap + ' → ' + aWrap) });
  var bS = destExtractSlots(B), aS = destExtractSlots(A);
  var missSlot = DEST_SLOT_ORDER.filter(function (n) { return bS.map[n] && !aS.map[n]; });
  var chgSlot = DEST_SLOT_ORDER.filter(function (n) { return bS.map[n] && aS.map[n] && bS.map[n] !== aS.map[n]; });
  list.push({ ok: missSlot.length === 0, k: '十槽存在性', v: missSlot.length ? ('丢了：' + missSlot.join('、')) : '10 槽一个没少' });
  list.push({ ok: chgSlot.length === 0 || /槽|setvar|变量/.test(want), k: '槽位内容', v: chgSlot.length ? ('有变化的槽：' + chgSlot.join('、') + (/槽|setvar|变量/.test(want) ? '（本次意见涉及变量，视为预期）' : '（本次未要求改变量，请核对）')) : '全部原样' });
  var pB = refinePhrases(B), pA = refinePhrases(A);
  var lostPhrase = Object.keys(pB.all).filter(function (k) { return !pA.all[k]; });
  var lostPass = lostPhrase.filter(function (k) { return pB.pass[k]; });
  list.push({
    ok: lostPhrase.length === 0, k: '既有短语/口令',
    v: lostPhrase.length
      ? ('消失了 ' + lostPhrase.length + ' 个'
        + (lostPass.length ? '，其中**口令类 ' + lostPass.length + ' 个**：' + lostPass.slice(0, 6).map(function (x) { return '「' + x + '」'; }).join('、') : '')
        + '；其余：' + lostPhrase.filter(function (k) { return lostPass.indexOf(k) < 0; }).slice(0, 8).map(function (x) { return '「' + x + '」'; }).join('、')
        + (lostPhrase.length > 8 + lostPass.length ? ' …' : ''))
      : '一个没少（含口令类 ' + Object.keys(pB.pass).length + ' 个）'
  });
  var qB = refinePaths(B), qA = refinePaths(A);
  var lostPath = Object.keys(qB).filter(function (k) { return !qA[k]; });
  list.push({ ok: lostPath.length === 0, k: '变量/状态路径', v: lostPath.length ? ('消失了：' + lostPath.slice(0, 6).join('、')) : '一个没少' });
  // 改动前/后各自统计开标签 <% 与闭标签 %>，比较两侧的「开−闭」净差是否一致。
  // 旧实现变量名交叉（zA-zA 恒为 0），ok 实际只看原文自身平不平衡，改后失衡完全漏检——已修。
  var openB = (B.match(/<%/g) || []).length, closeB = (B.match(/%>/g) || []).length;
  var openA = (A.match(/<%/g) || []).length, closeA = (A.match(/%>/g) || []).length;
  var netB = openB - closeB, netA = openA - closeA, pairOk = netB === netA;
  list.push({ ok: pairOk, k: 'EJS 标签配对', v: '改动前 <% ' + openB + '/%> ' + closeB + '（差 ' + netB + '）→ 改动后 <% ' + openA + '/%> ' + closeA + '（差 ' + netA + '）' + (pairOk ? ' ✓' : ' ⚠ 标签开闭失衡') });
  var fB = (B.match(/^\s{6}([\u4e00-\u9fa5]{2,8})[:：]/gm) || []).length, fA = (A.match(/^\s{6}([\u4e00-\u9fa5]{2,8})[:：]/gm) || []).length;
  list.push({ ok: fA >= fB - (/(人设|性格|形象|愿望)/.test(want) ? 6 : 0), k: '人设字段数', v: '改动前 ' + fB + ' 个字段名 → 改动后 ' + fA + (/人设|性格|形象|愿望/.test(want) ? '（本次意见涉及人设，允许变化）' : '（未要求改人设，不应减少）') });
  var funcsB = (B.match(/【[^】\n]{2,20}】\s*[:：]/g) || []).length, funcsA = (A.match(/【[^】\n]{2,20}】\s*[:：]/g) || []).length;
  list.push({ ok: funcsA >= funcsB, k: '功能条目数', v: '【…】条目 ' + funcsB + ' → ' + funcsA + (funcsA < funcsB ? ' ⚠ 少了 ' + (funcsB - funcsA) + ' 条' : '') });
  // EJS 完整性（这类核心几乎都含 EJS，且 EJS 坏了是"整段失效"级别）
  if (B.indexOf('<%') >= 0) {
    var decB = (B.match(/^[ \t]*@@[A-Za-z_][A-Za-z0-9_]*/gm) || []).map(function (x) { return x.trim(); });
    var decA = (A.match(/^[ \t]*@@[A-Za-z_][A-Za-z0-9_]*/gm) || []).map(function (x) { return x.trim(); });
    var lostDec = decB.filter(function (x) { return decA.indexOf(x) < 0; });
    list.push({ ok: lostDec.length === 0, k: 'EJS 装饰器行', v: decB.length ? (lostDec.length ? ('消失/改名 ' + lostDec.length + ' 行：' + lostDec.join('、') + '（上游对拼错的 @@ 行会直接丢弃，务必核对）') : decB.length + ' 行原样保留') : '本条没有 @@ 装饰器' });
    var noBraceB = destEjsNoBrace(B).length, noBraceA = destEjsNoBrace(A).length;
    list.push({ ok: noBraceA <= noBraceB, k: 'EJS 花括号写法', v: '无花括号的 if/for：' + noBraceB + ' → ' + noBraceA + (noBraceA > noBraceB ? ' ⚠ 新增了' + (noBraceA - noBraceB) + ' 处（上游：行为未定义）' : '') });
    var braceB = destEjsBraceDelta(B), braceA = destEjsBraceDelta(A);
    list.push({ ok: braceB === braceA, k: 'EJS 代码花括号净差', v: braceB + ' → ' + braceA + (braceB === braceA ? ' ✓ 未变' : ' ⚠ 变了（可能是块没配平）') });
    var awB = (B.match(/(?<!await\s)(?<![\w.$])(?:getwi|activewi|execute|evalTemplate)\s*\(/g) || []).length;
    var awA = (A.match(/(?<!await\s)(?<![\w.$])(?:getwi|activewi|execute|evalTemplate)\s*\(/g) || []).length;
    if (awA !== awB) list.push({ ok: false, k: 'EJS 漏 await', v: '疑似漏 await 的异步调用：' + awB + ' → ' + awA + '（新增的记得补 await）' });
    // 空白控制标签漂移：<%_ / _%> 改成 <% / %> 会改变输出空白（正文塞满空行），属行为变化
    var wsB = (B.match(/<%_|_%>/g) || []).length, wsA = (A.match(/<%_|_%>/g) || []).length;
    if (wsB !== wsA) list.push({ ok: false, k: 'EJS 空白控制标签', v: '<%_ / _%> 数量 ' + wsB + ' → ' + wsA + '（改名会改变输出里的空白，正文可能突然多出大量空行）' });
    else list.push({ ok: true, k: 'EJS 空白控制标签', v: wsB + ' 个 <%_ / _%> 未变' });
  }
  return { checks: list, stats: stats, diff: diff, changedLines: stats.add + stats.del };
}
function refineRenderDiff(before, after, diff){
  if (!diff) return '（文本过大，跳过行级 diff）';
  var A = String(before).split(/\r?\n/), B = String(after).split(/\r?\n/);
  var out = [], i = 0, hunks = 0;
  while (i < diff.length && hunks < 20) {
    if (diff[i].t === 'same') { i++; continue; }
    var start = i, end = i;
    // 合并相邻的变更块
    while (end + 1 < diff.length && diff[end + 1].t !== 'same') end++;
    var sameRun = 0, k = end + 1;
    while (k < diff.length && diff[k].t === 'same' && sameRun < 4) { sameRun++; k++; }
    var pre = [], j = start - 1, cnt = 0;
    while (j >= 0 && diff[j].t === 'same' && cnt < 3) { pre.unshift(A[diff[j].a]); j--; cnt++; }
    hunks++;
    out.push('── 变更 ' + hunks + ' ──');
    pre.forEach(function (l) { out.push('   ' + l); });
    for (var q = start; q <= end; q++) {
      if (diff[q].t === 'del') out.push('-  ' + A[diff[q].a]);
      else out.push('+  ' + B[diff[q].b]);
    }
    i = end + 1;
  }
  if (!hunks) return '（没有差异）';
  if (hunks >= 20) out.push('…（变更块过多已截断显示）');
  return out.join('\n');
}
// ---------- 锚点定位：先逐字，再归一化空白，最后退化为按行定位 ----------
// 模型写锚点时最常见的问题是"凭记忆抄"：缩进差几格、行尾多了空格、把两行并成一行。
// 这里做三级匹配，并对"近似定位"如实标注，绝不假装是逐字命中。
// v1.16.5：第③级原来只给"插入类"用，导致替换/删除的锚点一写歪就整份失败——
// 表现就是用户说的"AI 改不动，只能往上叠"。现在替换与删除类也能退化，但加了护栏：
// 删除类只有在锚点是单行时才允许按最长行定位（多行锚点退化＝可能连带删掉邻行，宁可不做）。
function refineNormIndex(s) {
  var map = [], buf = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (/\s/.test(c)) {
      if (buf && buf.charAt(buf.length - 1) !== ' ') { buf += ' '; map.push(i); }
    } else { buf += c; map.push(i); }
  }
  return { norm: buf, map: map };
}
function refineFindAnchor(text, anchor, type) {
  var a = String(anchor == null ? '' : anchor);
  if (!a.trim()) return { ok: false, why: '锚点为空' };
  // ① 逐字
  var i1 = text.indexOf(a);
  if (i1 >= 0) {
    if (text.indexOf(a, i1 + 1) >= 0) return { ok: false, why: '锚点在原文里出现多次（≥2 处），无法唯一定位', dup: true };
    return { ok: true, start: i1, end: i1 + a.length, how: '逐字' };
  }
  // ② 归一化空白（缩进/行尾空格/多空格差异都能对上）
  var T = refineNormIndex(text);
  var B = refineNormIndex(a).norm.trim();
  if (B) {
    var p2 = T.norm.indexOf(B);
    if (p2 >= 0) {
      if (T.norm.indexOf(B, p2 + 1) >= 0) return { ok: false, why: '锚点按空白归一后仍出现多次，无法唯一定位', dup: true };
      var st2 = T.map[p2], en2 = T.map[p2 + B.length - 1] + 1;
      return { ok: true, start: st2, end: en2, how: '空白归一（缩进/空格差异）', degraded: true };
    }
  }
  // ③ 按锚点里最长的一行近似定位。插入类没有误删风险，替换类只改被点到的范围，
  //    删除类要求单行锚点（删错范围的风险最高，所以只给这一种情况放行）。
  var isDel = refineIsDeleteType(type) || /删除|移除|删掉/.test(String(type || ''));
  if (/前插|后插|insert/i.test(String(type)) || isDel) {
    if (isDel && a.indexOf('\n') >= 0) return { ok: false, why: '删除的锚点是多行：为避免连带删掉邻行，多行锚点必须逐字命中（请从原文复制粘贴整段）' };
    var lines = a.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 6; });
    lines.sort(function (x, y) { return y.length - x.length; });
    for (var k = 0; k < lines.length && k < 3; k++) {
      var probe = lines[k];
      var np = refineNormIndex(probe).norm;
      var p3 = T.norm.indexOf(np);
      if (p3 >= 0 && T.norm.indexOf(np, p3 + 1) < 0) {
        var st3 = T.map[p3], en3 = T.map[p3 + np.length - 1] + 1;
        return { ok: true, start: st3, end: en3, how: '按锚点最长行近似定位', degraded: true };
      }
    }
  }
  return { ok: false, why: '锚点在原文里找不到（模型多半是凭记忆改写了锚点：缩进/标点/换行与原文不一致）' };
}
// "你是不是想找这段" —— 在原文里找出与锚点最接近的片段，用于下一次重试时回灌给模型
function refineAnchorHint(text, anchor) {
  var a = String(anchor || '');
  var first = '';
  a.split(/\r?\n/).some(function (l) { if (l.trim().length >= 4) { first = l.trim(); return true; } return false; });
  if (!first) first = a.trim().slice(0, 20);
  if (!first) return '';
  var lines = String(text || '').split(/\r?\n/);
  var bigrams = function (s) {
    var out = [];
    for (var i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  };
  var bg = bigrams(first);
  if (!bg.length) return '';
  var best = -1, bestScore = 0;
  lines.forEach(function (l, i) {
    var t = l.trim();
    if (t.length < 4) return;
    var hit = 0;
    bg.forEach(function (x) { if (t.indexOf(x) >= 0) hit++; });
    var score = hit / bg.length;
    if (t.indexOf(first) >= 0) score += 1;                    // 包含整行 → 直接优先
    if (score > bestScore) { bestScore = score; best = i; }
  });
  if (best < 0 || bestScore < 0.5) return '';
  return lines.slice(best, best + 3).join('\n');
}
function refineSpanForDelete(text, start, end) {
  var s = String(text || '');
  var ls = s.lastIndexOf('\n', start - 1) + 1;
  var le = s.indexOf('\n', end);
  var lineEnd = le >= 0 ? le + 1 : s.length;
  var head = s.slice(ls, start);
  var tail = s.slice(end, le >= 0 ? le : s.length);
  if (head.trim() === '' && tail.trim() === '') return { start: ls, end: lineEnd };
  return { start: start, end: end };
}
function refineApplyOne(out, ch){
  var type = String(ch['类型'] || ch['type'] || '替换');
  var anchor = refineFromPrompt(String(ch['锚点'] || ch['anchor'] || ''));
  var next = refineFromPrompt(ch['新内容'] != null ? String(ch['新内容']) : (ch['content'] != null ? String(ch['content']) : ''));
  var why = String(ch['理由'] || '');
  var del = refineIsExplicitDelete(next, type);
  if (del) {
    next = next.replace(/<<<删除>>>|<<<DELETE>>>/g, '').trim();
    type = '删除';
  }
  if (!anchor) return { ok: false, why: '锚点为空' };
  if (!del && !next.trim()) return { ok: false, why: '新内容为空（要删除请把类型写成「删除」或在新内容里写 ' + REFINE_DEL_MARK + '）' };
  var hit = refineFindAnchor(out, anchor, type);
  if (!hit.ok) return { ok: false, why: hit.why, hint: refineAnchorHint(out, anchor) };
  var rep, delLines = 0, delText = '';
  if (del) {
    var span = refineSpanForDelete(out, hit.start, hit.end);
    delText = out.slice(span.start, span.end);
    delLines = delText.split(/\r?\n/).filter(function (x) { return x.trim(); }).length;
    rep = '';
    hit = { start: span.start, end: span.end, how: hit.how, degraded: hit.degraded };
  } else if (/前插/.test(type)) rep = next + '\n' + out.slice(hit.start, hit.end);
  else if (/后插/.test(type)) rep = out.slice(hit.start, hit.end) + '\n' + next;
  else rep = next;
  out = out.slice(0, hit.start) + rep + out.slice(hit.end);
  return { ok: true, out: out, rec: { type: type, why: why, anchor: anchor, next: next, how: hit.how, degraded: !!hit.degraded, delLines: delLines, delText: delText } };
}
// 应用顺序：先做插入，再做替换，最后做删除。
// 删除放最后的原因很实际——删除会让文本变短，先删可能让后面锚点的上下文一起没了；
// 而替换里若删掉了句子，也可能带走插入要用的锚点。
function refinePatchOrder(changes){
  var rank = function (x) {
    var t = String(x['类型'] || x['type'] || '替换');
    if (refineIsExplicitDelete(x['新内容'], t)) return 2;
    if (/前插|后插|insert/i.test(t)) return 0;
    return 1;
  };
  return (changes || []).map(function (ch, i) { return { ch: ch, i: i, r: rank(ch) }; })
    .sort(function (a, b) { return a.r - b.r || a.i - b.i; })
    .map(function (x) { return x; });
}
// 把补丁落到文本上；三级锚点匹配 + all-or-nothing
function refineApplyPatch(src, changes, opts){
  var out = String(src), applied = [], failed = [], delTotal = 0;
  var o = opts || {};
  refinePatchOrder(changes).forEach(function (w) {
    var i = w.i, ch = w.ch;
    var r = refineApplyOne(out, ch);
    if (!r.ok) { failed.push({ i: i, why: r.why, ch: ch, hint: r.hint }); return; }
    out = r.out;
    delTotal += r.rec.delLines || 0;
    applied.push({ i: i, type: r.rec.type, why: r.rec.why, anchor: r.rec.anchor, next: r.rec.next, how: r.rec.how, degraded: r.rec.degraded, delLines: r.rec.delLines, delText: r.rec.delText });
  });
  var deg = applied.filter(function (x) { return x.degraded; }).length;
  return { ok: failed.length === 0, text: out, applied: applied, failed: failed, degraded: deg, deleted: delTotal };
}
