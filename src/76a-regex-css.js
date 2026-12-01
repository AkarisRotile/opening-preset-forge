//@module 76a-regex-css — ⑤正则工坊：单项 CSS 的读写、CSS 解析与补丁合并、自动修复、撤销快照（页面与替换体在 76-regex-main.js，AI 解析在 76b-regex-parse.js）
// ---------- 取/设某一项的 CSS（样式唯一真源，改完重新组装骨架）----------
function rxItemCss(item) {
  if (item && typeof item.css === 'string' && item.css) return item.css;
  var m = String((item && item.replaceHtml) || '').match(/<style>([\s\S]*?)<\/style>/i);
  return m ? String(m[1]).trim() : '';
}
function rxItemFormat(item) {
  return (ST.rx.parsed && ST.rx.parsed.formats || []).filter(function (x) { return x.key === item.formatKey; })[0] || { family: 'quote', params: [] };
}
function rxSetItemCss(item, css) {
  item.css = String(css || '');
  item.replaceHtml = rxAssemble(item, rxItemFormat(item), item.css);
}
// ---------- CSS 解析与补丁合并：只让模型输出「要改的规则」，合并由插件做 ----------
// 按花括号配对切出顶层规则（跳过字符串与注释），@ 块整体算一条
function rxCssRules(css) {
  var s = String(css || ''), out = [], i = 0, n = s.length;
  var skipWsAndComments = function (p) {
    for (;;) {
      while (p < n && /\s/.test(s.charAt(p))) p++;
      if (s.slice(p, p + 2) === '/*') { var e = s.indexOf('*/', p + 2); p = e < 0 ? n : e + 2; continue; }
      return p;
    }
  };
  while (i < n) {
    var j = skipWsAndComments(i);
    if (j >= n) break;
    var k = j;
    while (k < n && s.charAt(k) !== '{' && s.charAt(k) !== ';') {
      if (s.slice(k, k + 2) === '/*') { var e1 = s.indexOf('*/', k + 2); k = e1 < 0 ? n : e1 + 2; continue; }
      var q = s.charAt(k);
      if (q === '"' || q === "'") { k++; while (k < n && s.charAt(k) !== q) { if (s.charAt(k) === '\\') k++; k++; } }
      k++;
    }
    if (k >= n) break;
    if (s.charAt(k) === ';') { i = k + 1; continue; }              // @import / @charset 之类
    var d = 0, m = k;
    for (; m < n; m++) {
      var c = s.charAt(m);
      if (s.slice(m, m + 2) === '/*') { var e2 = s.indexOf('*/', m + 2); m = e2 < 0 ? n : e2 + 1; continue; }
      if (c === '"' || c === "'") { m++; while (m < n && s.charAt(m) !== c) { if (s.charAt(m) === '\\') m++; m++; } continue; }
      if (c === '{') d++;
      else if (c === '}') { d--; if (d === 0) break; }
    }
    var pre = s.slice(j, k).trim();
    out.push({ prelude: pre, at: pre.charAt(0) === '@', raw: s.slice(i, m + 1), start: i, end: m + 1 });
    i = m + 1;
  }
  return out;
}
function rxCssNormSel(p) {
  return String(p || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
// 把补丁里同选择器的规则覆盖进原 CSS，新选择器追加到末尾；未提到的部分逐字不动。
// v1.16.5：补上删除——用户实测"AI 改完只会叠加"。规则体写成空块或含 /* 删除 */ 时，
// 把同选择器的现有规则整条删掉（这是补丁层唯一能表达删除的语法，必须显式，避免误删）。
var RX_DEL_RE = /\/\*\s*(?:删除|delete|remove)\s*\*\//i;
function rxCssMerge(orig, patch) {
  var base = String(orig || '');
  var rules = rxCssRules(base), adds = rxCssRules(patch);
  var replaced = [], added = [], skipped = [], deleted = [], append = [];
  adds.forEach(function (r) {
    if (r.at) { skipped.push(r.prelude); return; }
    if (!r.prelude) return;
    var key = rxCssNormSel(r.prelude);
    var hit = null;
    for (var t = 0; t < rules.length; t++) { if (!rules[t].at && rxCssNormSel(rules[t].prelude) === key) { hit = rules[t]; break; } }
    if (!hit) { added.push(r.prelude); append.push(r.raw); return; }
    var bodyOnly = String(r.raw).replace(/^[^{]*\{/, '').replace(/\}\s*$/, '').trim();
    if (RX_DEL_RE.test(r.raw) || bodyOnly === '') { hit.deleted = true; deleted.push(r.prelude); }
    else { hit.newRaw = r.raw; replaced.push(r.prelude); }
  });
  var out = '', cursor = 0;
  rules.forEach(function (x) {
    out += base.slice(cursor, x.start);
    if (!x.deleted) out += (x.newRaw != null) ? x.newRaw : x.raw;
    cursor = x.end;
  });
  out += base.slice(cursor);
  if (append.length) out = out.replace(/\s*$/, '') + '\n\n/* 修改追加 */\n' + append.join('\n') + '\n';
  return { css: out, replaced: replaced, added: added, skipped: skipped, deleted: deleted };
}
// 模型没听劝、整段回了一套 CSS 时：按整段处理（走缩水保护），别再当补丁合并
function rxLooksLikeFullCss(patchCss, curCss) {
  var a = rxCssRules(patchCss).filter(function (r) { return !r.at; }).length;
  var b = rxCssRules(curCss).filter(function (r) { return !r.at; }).length;
  return a > 0 && b > 0 && a >= Math.max(4, Math.ceil(b * 0.6));
}
// ---------- 自动修复：先本地（纯字符串、立即），剩下交给 AI ----------
var RX_AI_FIXABLE = ['ref', 'moodbranch', 'external', 'fixedwidth', 'undefvar', 'clipdecor', 'hiddenbody', 'nomatch', 'toosmall', 'toobig', 'exmatch', 'empty'];
// 条目是否「就是插件生成的骨架 + CSS」——只有这种才能安全地只换 CSS 层。
// 判据是逐字重建比对：把现有 CSS 塞回骨架，能与条文一字不差，才认定结构没被动过；
// 用户手改过（哪怕只改了标签）就一律走「整段替换」模式，绝不拿骨架覆盖他的手写内容。
function rxIsSkeletonItem(item) {
  var rep = String((item && item.replaceHtml) || '');
  if (rep.indexOf('<style') < 0 || rep.indexOf(RX_STYLE_SLOT) >= 0) return false;
  try {
    var f = rxItemFormat(item);
    return rxAssemble(item, f, rxItemCss(item)) === rep;
  } catch (e) { return false; }
}
function rxAutoFixLocal(item) {
  var done = [];
  var issues = rxLint(item, ST.rx.parsed);
  issues.forEach(function (is) {
    if (is.side !== 'regex' || !is.fix || is.fix === 'none') return;
    done.push(rxApplyFix(item, is));
  });
  if (done.length) item.issues = rxLint(item, ST.rx.parsed);
  return done;
}
var RX_REFINE_RULES = [
  '【修改规则】',
  '1. 只改用户要求/问题清单点到的部分，未提到的保持原样；不要顺手重构、不要换配色体系、不要改 class 名与骨架结构。',
  '2. 颜色继续使用已有的 CSS 变量；确实需要新颜色就新增变量并在最外层定义。',
  '3. 禁止：<script>、外部字体/图片资源、把最外层容器写成固定像素宽、依赖 :hover 才显示文字、@import。装饰层（法阵/粒子/角标）用固定 px 和破框显示是允许的。',
  '4. 必须保留骨架里出现的所有 $n 捕获组引用，不得新增或删除引用。'
].join('\n');
var RX_REFINE_RULES_FULL = RX_REFINE_RULES + '\n5. 这条替换体是用户手写的整段内容：直接输出改好的整段替换体全文（含 <style> 与标签），不要套用任何别的骨架。';
// 把 AI 返回的 JSON 落到条目上；mode=full 时整段替换，mode=css 时只换样式层
function rxApplyAiResult(item, j, rawText, scope) {
  var mode = rxIsSkeletonItem(item) ? 'css' : 'full';
  var changed = [];
  if (j && typeof j.css === 'string' && j.css.trim() && mode === 'css') { rxSetItemCss(item, j.css); changed.push('样式'); }
  if (j && typeof j.replaceString === 'string' && j.replaceString.trim()) { item.replaceHtml = j.replaceString.trim(); item.css = ''; changed.push('替换体'); }
  if (j && typeof j.findRegex === 'string' && j.findRegex.trim() && scope !== 'css') { item.findSource = j.findRegex.trim(); changed.push('匹配式'); }
  if (!changed.length && mode === 'css') {
    var c = rxExtractCss(rawText);                            // 容错：整段回复就是 CSS
    if (c) { rxSetItemCss(item, c); changed.push('样式（按纯 CSS 解析）'); }
  }
  item.issues = rxLint(item, ST.rx.parsed);
  return changed;
}
// ---------- 撤销快照：任何 AI 改写前先存一份，改坏了能一键退回 ----------
function rxSnapshot(item) {
  item._undo = { css: (typeof item.css === 'string' ? item.css : ''), replaceHtml: String(item.replaceHtml || ''), findSource: String(item.findSource || ''), at: Date.now() };
}
function rxUndo(item) {
  var u = item._undo; if (!u) return false;
  item.css = u.css; item.replaceHtml = u.replaceHtml; item.findSource = u.findSource; item._undo = null;
  item.issues = rxLint(item, ST.rx.parsed);
  return true;
}
// 用户是不是明确要求「变短/删东西」——是的话缩水保护放宽
function rxWantsShort(dir) {
  return /精简|简化|缩短|短一点|更短|压缩|删|去掉|去除|移除|减少|减掉|瘦身|太长|简略/.test(String(dir || ''));
}
function rxShrinkThreshold(dir) { return rxWantsShort(dir) ? 0.45 : 0.75; }
// 结果明显偏短 = 疑似只回传了改动片段（600 字符以下的小样式不做判定，免得误伤）
function rxIsShrinkSuspect(beforeLen, afterLen, dir) {
  var b = Number(beforeLen) || 0;
  return b >= 600 && (Number(afterLen) || 0) < b * rxShrinkThreshold(dir);
}
// 从模型回复里取正文本体：优先 css（骨架条目）/ replaceString（手写条目），再兜底整段 CSS
function rxAiPayload(j, rawText, mode) {
  if (j && typeof j.css === 'string' && j.css.trim() && mode === 'css') return { kind: 'css', text: j.css };
  if (j && typeof j.replaceString === 'string' && j.replaceString.trim()) return { kind: 'replaceString', text: j.replaceString };
  if (mode === 'css') { var c = rxExtractCss(rawText); if (c) return { kind: 'css', text: c, loose: true }; }
  return null;
}
function rxAiPromptOf(item, f, issues, dir, scope, mode) { return rxRepairPrompt(item, f, issues, dir, scope, mode)[0]; }
async function rxCallRepair(prompt, phase) {
  var resp = await rxStreamCall(sxMessages(rxSlimSystemContent(ST.rx.parsed && ST.rx.parsed.section || '', 6000), prompt, null, RX_PAGE_VOICE_CSS), null, { phase: phase, idleMs: 20000, maxMs: 220000, maxTokens: 16000 });
  ST.rx.lastRaw = String(resp.text || '');
  ST.rx.lastStalled = !!resp.stalled;
  return resp.text || '';
}
// AI 改写唯一入口：改写 → 缩水保护（自动重试一次）→ 落地。
// 返回 { changed:[], mode, before, after, blocked:bool }
async function rxAiRewrite(item, f, issues, dir, scope, phase) {
  var mode = rxIsSkeletonItem(item) ? 'css' : 'full';
  var beforeText = mode === 'css' ? rxItemCss(item) : String(item.replaceHtml || '');
  var out = { changed: [], mode: mode, before: beforeText.length, after: beforeText.length, blocked: false, note: '' };
  var prompt = rxAiPromptOf(item, f, issues, dir, scope, mode);
  var raw = await rxCallRepair(prompt, phase);
  var j = rxExtractJson(raw);
  var payload = rxAiPayload(j, raw, mode);
  var tooShort = function (len) { return rxIsShrinkSuspect(beforeText.length, len, dir); };
  if (payload && tooShort(payload.text.length)) {
    // 模型多半只回了「改动片段」。明确要求它把未改动的部分逐字补全，再给一次机会。
    var p2 = prompt
      + '\n\n[上一次的输出不合格：疑似省略了未改动部分]\n上一次只给了 ' + payload.text.length + ' 字符，而原内容有 ' + beforeText.length + ' 字符。请重新输出**完整**的' + (mode === 'css' ? 'CSS' : '替换体') + '：未被要求改动的规则必须逐字保留，禁止 "/* 其余不变 */"「以下省略」这类占位，也不要用中文说明代替代码。\n\n[上一次的输出]\n' + String(payload.text).slice(0, 4000);
    var raw2 = await rxCallRepair(p2, phase + '（补全重试）');
    var j2 = rxExtractJson(raw2);
    var p2r = rxAiPayload(j2, raw2, mode);
    if (p2r && p2r.text.length > payload.text.length) { payload = p2r; j = j2; }
  }
  if (!payload) { out.note = '模型没有返回可用的' + (mode === 'css' ? 'CSS' : '替换体') + (ST.rx.lastStalled ? '（传输中途停顿，疑似被截断，可直接重试）' : '') + '（工具栏「📄 上次返回」可看原文）'; return out; }
  out.after = payload.text.length;
  if (tooShort(payload.text.length)) {
    // 连重试都还是明显偏短：不静默落地，交用户裁决（默认保留原样）
    out.blocked = true;
    out.note = '改后只有 ' + payload.text.length + ' 字符，原为 ' + beforeText.length + ' 字符（-' + Math.round((1 - payload.text.length / Math.max(1, beforeText.length)) * 100) + '%），疑似只回传了改动片段（已自动重试一次仍未补全）' + (ST.rx.lastStalled ? '；传输中途停顿过，也可能被截断' : '');
    var ask = (typeof window !== 'undefined' && window.confirm) ? window.confirm : function () { return false; };
    if (!ask(out.note + '。\n\n要用这个偏短的结果替换吗？\n（点「取消」= 保留原样，点「确定」= 替换，之后还能用「↩ 撤销」退回）')) return out;
    out.blocked = false;
    out.note += '（你选择保留这个偏短结果）';
  }
  rxSnapshot(item);
  var jj = {};
  if (j && typeof j.findRegex === 'string') jj.findRegex = j.findRegex;
  if (payload.kind === 'css') jj.css = payload.text; else jj.replaceString = payload.text;
  out.changed = rxApplyAiResult(item, jj, payload.loose ? raw : '', scope);
  return out;
}