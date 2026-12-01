//@module 76b-regex-parse — ⑤正则工坊：AI 解析 schema、解析提示词、JSON 修复与结果规范化（页面与替换体渲染在 76-regex-main.js）
// ---------- AI 解析：AI 负责理解，脚本负责精确与校验 ----------
var RX_PARSE_SCHEMA = [
  '{',
  '  "核心名": "从核心里读出的核心名（优先 setvar 系统核心，其次语言格式里 name 的固定值）",',
  '  "格式": [',
  '    {',
  '      "标签": "XML 标签名，没有则 null",',
  '      "族": "xml | 引语 | 裸引号",',
  '      "说话人": "引语式的说话人，没有则 null",',
  '      "name固定值": "name 属性固定值，没有则 null",',
  '      "参数": [ { "名": "mood", "枚举": ["慵懒", "愉悦"] } ],',
  '      "引号": true,',
  '      "内嵌标签": "格式里内嵌的 HTML 标签名（如大字报模式用 h2），没有则 null",',
  '      "用途建议": "对话美化 | 登场/开场白 | 缔结契约成功 | 命运抽卡 | 咏唱/专属块",',
  '      "范例": ["逐字摘自原文的整条范例"]',
  '    }',
  '  ],',
  '  "疑点": ["写法含糊、无法确定的地方，逐条列出，不要猜"]',
  '}'
].join('\n');
var RX_PARSE_PAGE_VOICE = '你是始弦，大图书馆的司书，正在把一份角色卡文本里的「语言格式」节解析成结构化数据。';
function rxParseSystemContent() {
  var lines = [];
  lines.push('[任务] 这是一次纯粹的抽取工作：只把原文已有的结构读出来，不做任何创作、改写、补全或翻译。');
  lines.push([
    '【抽取规则】',
    '1. 只输出一个 ' + fence() + 'json 代码块，块内只有 JSON，块外不写任何解释。',
    '2. 「范例」必须逐字摘自原文（含标签与引号），不得润色、不得截断、不得补全；只收「完整到能被正则匹配」的整条范例。找不到范例就写空数组。',
    '3. 参数枚举必须逐字摘自原文；原文没写明枚举就写空数组 []。',
    '4. 族判定：格式里有 <标签 name="..."> 的算 xml；形如 「> 名字:「…」」的算 引语；只有「…」既无说话人又无标签的算 裸引号。',
    '5. 一个核心可能有多套格式（不同模式、不同说话人），逐套列出，不要合并。',
    '6. 原文里出现的正文 HTML 标签（h1~h6、div、span、p、style、svg 等）不是对话标签，不得当成「标签」。',
    '7. 任何写法含糊、你无法确定的地方，写进「疑点」数组，绝对不要猜。',
    '8. 「核心名」优先取 setvar 系统核心 的值，其次取语言格式里 name 的固定值。'
  ].join('\n'));
  lines.push('[输出 schema]\n' + RX_PARSE_SCHEMA);
  return macroFill(lines.join('\n\n'));
}
// 长 CSS 塞进 JSON 字符串时模型常写裸换行/裸制表符（非法 JSON），
// 这里把字符串内部的裸控制字符转义回来；字符串没闭合 = 被截断，直接判死（绝不能当片段用）
function rxRepairJson(txt) {
  var s = String(txt || '');
  var out = '', inStr = false, esc = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (inStr) {
      if (esc) { esc = false; out += ch; continue; }
      if (ch === '\\') { esc = true; out += ch; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { out += '\\r'; continue; }
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch; continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    out += ch;
  }
  if (inStr) return null;
  return out.replace(/,\s*([}\]])/g, '$1');
}
function rxExtractJson(text) {
  var t = String(text || '');
  var F = fence();
  var i = t.indexOf(F + 'json');
  if (i >= 0) {
    var s = t.indexOf('\n', i), e = t.indexOf(F, s + 1);
    if (s > 0) t = e > s ? t.slice(s + 1, e) : t.slice(s + 1);
  }
  var a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  var body = t.slice(a, b + 1);
  try { return JSON.parse(body); } catch (err) {}
  var rp = rxRepairJson(body);
  if (rp) { try { return JSON.parse(rp); } catch (err2) {} }
  return null;
}
function rxNormText(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}
// 把 AI 结果规范化成下游统一使用的 formats[]，并做四道校验
function rxNormalizeAiFormats(ai, coreText) {
  var out = { coreName: '', formats: [], notes: [], dropped: 0 };
  if (!ai || typeof ai !== 'object') { out.notes.push('AI 未返回可解析的 JSON'); return out; }
  out.coreName = String(ai['核心名'] || '').trim();
  var list = Array.isArray(ai['格式']) ? ai['格式'] : [];
  var coreNorm = rxNormText(coreText);
  list.forEach(function (raw, i) {
    if (!raw || typeof raw !== 'object') return;
    var tag = raw['标签'] ? String(raw['标签']).trim() : '';
    var speaker = raw['说话人'] ? String(raw['说话人']).trim() : '';
    var fam = String(raw['族'] || '').trim();
    if (tag && (!/^[A-Za-z_]\w*$/.test(tag) || RX_HTML_TAGS.indexOf(tag.toLowerCase()) >= 0)) tag = '';   // 校验 2
    var family = fam === 'xml' ? 'xml' : fam === '引语' ? 'quote' : fam === '裸引号' ? 'bare' : (tag ? 'xml' : speaker ? 'quote' : 'bare');
    if (family === 'xml' && !tag) { out.notes.push('第 ' + (i + 1) + ' 套格式声明为 xml 但标签名非法，已跳过'); return; }
    if (family === 'quote' && !speaker) { out.notes.push('第 ' + (i + 1) + ' 套格式声明为引语但没有说话人，已跳过'); return; }
    var params = [];
    (Array.isArray(raw['参数']) ? raw['参数'] : []).forEach(function (p) {                                  // 校验 3
      if (!p || typeof p !== 'object') return;
      var nm = String(p['名'] || '').trim();
      if (!/^[A-Za-z_]\w*$/.test(nm) || nm === 'name') return;
      var vals = (Array.isArray(p['枚举']) ? p['枚举'] : []).map(function (v) { return String(v == null ? '' : v).trim(); }).filter(Boolean);
      vals = vals.filter(function (v, k) { return vals.indexOf(v) === k; });
      params.push({ name: nm, placeholder: '{' + nm + '}', values: vals });
    });
    var examples = [];
    (Array.isArray(raw['范例']) ? raw['范例'] : []).forEach(function (ex) {                                 // 校验 1：范例必须逐字存在于原文
      var e = rxNormText(ex);
      if (!e) return;
      if (coreNorm.indexOf(e) < 0) { out.dropped++; return; }
      if (examples.indexOf(e) < 0) examples.push(e);
    });
    out.formats.push({
      family: family, tag: tag, speaker: speaker,
      nameValue: raw['name固定值'] ? String(raw['name固定值']).trim() : '',
      params: params, quote: raw['引号'] !== false,
      innerTag: raw['内嵌标签'] && RX_HTML_TAGS.indexOf(String(raw['内嵌标签']).toLowerCase()) >= 0 ? String(raw['内嵌标签']) : '',
      purposeHint: String(raw['用途建议'] || '').trim(),
      examples: examples,
      key: family === 'xml' ? ('xml:' + tag) : family === 'quote' ? ('q:' + speaker + '|') : 'bare:ai',
      label: family === 'xml' ? tag : family === 'quote' ? speaker : '裸引号'
    });
  });
  if (out.dropped) out.notes.push('AI 抽出的 ' + out.dropped + ' 条范例在原文中找不到，已丢弃（防改写/编造）');
  var doubt = Array.isArray(ai['疑点']) ? ai['疑点'].filter(Boolean) : [];
  doubt.forEach(function (d) { out.notes.push('AI 疑点：' + String(d).slice(0, 120)); });
  // 校验 4：生成正则并当场用 AI 抽出的范例试跑
  out.formats.forEach(function (f) {
    if (f.family === 'quote') {
      var sib = out.formats.filter(function (x) { return x.family === 'quote' && x.speaker === f.speaker && x.innerTag; })[0];
      if (sib && !f.innerTag) f.siblingInnerTag = sib.innerTag;
    }
    f.regex = rxGenFindRegex(f);
    if (!f.regex) return;
    var keep = f.examples.filter(function (e) { return new RegExp(f.regex.source, f.regex.flags).test(e); });
    if (f.examples.length && keep.length < f.examples.length) {
      out.notes.push('格式「' + f.label + '」有 ' + (f.examples.length - keep.length) + ' 条范例匹配不上生成的正则（AI 解析可能不准）');
    }
    f.examples = keep;
  });
  out.examples = out.formats.reduce(function (acc, f) { f.examples.forEach(function (e) { if (acc.indexOf(e) < 0) acc.push(e); }); return acc; }, []);
  return out;
}
async function rxParseByAi(txt) {
  var sec = rxLangSection(txt);
  var payload = sec ? sec : String(txt).slice(0, 6000);
  var ctxIdx = sec ? txt.indexOf(sec) : 0;
  var head = txt.slice(Math.max(0, ctxIdx - 400), ctxIdx);
  var msg = '[核心条目文本]\n' + head + '\n' + payload + '\n\n请按 schema 输出 JSON。';
  var msgs = sxMessages(rxParseSystemContent(), msg, null, RX_PARSE_PAGE_VOICE);
  var resp = await callModel(msgs);
  var ai = rxExtractJson(resp);
  if (!ai) return null;
  return rxNormalizeAiFormats(ai, txt);
}
