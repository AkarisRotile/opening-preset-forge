//@module 70-refine-core — ⑦ 命定核心精修：分析/补丁/锚点/保真校验（逻辑层）
// ============================================================================
// 脚本封装（v1.11.3）：正文结构一律由代码拼装，模型不生产成品
// 版式依据世界书 22 个命定系统条目的真实结构：<系统名> 包裹 + 与标签同名的一级键
// + 2 空格缩进的一级节（定义/核心机制/隐蔽原则/命运点数(FP)/{灵名}/{灵名}语言格式）
// + 闭合标签之后逐条十槽。模型只写分段，拼装、缩进、槽位排序、包裹标签全由代码完成，
// 从根上消掉「漏槽/错序/标签不闭合/段落丢失/夹 markdown」这一整类 bug。
// ============================================================================
var DEST_ASSEMBLE_MAP = [
  { seg: 'pact',   header: null,               indent: 2, aliases: ['契约与核心机制', '定义与核心机制', '核心机制与契约', '核心机制', '契约', '定义'] },
  { seg: 'fp',     header: '命运点数(FP)',     indent: 4, aliases: ['命运点数(FP)', '命运点数（FP）', '命运点数规则', '命运点数', 'FP'] },
  { seg: 'spirit', header: '{核心名}',         indent: 4, aliases: ['命定之灵', '灵', '灵格'] },
  { seg: 'voice',  header: '{核心名}语言格式', indent: 4, aliases: ['语言格式', '命定之灵语言格式', '{核心名}语言格式'] }
];
function destSegOf(id) {
  var hit = null;
  try { destSegs().forEach(function (s) { if (s.id === id) hit = s; }); } catch (e) {}
  return hit || { id: id, title: id, short: '' };
}
function destAsmRule(id) { return DEST_ASSEMBLE_MAP.filter(function (x) { return x.seg === id; })[0] || { seg: id, header: null, indent: 2, aliases: [] }; }
function destNormLabel(s) { return String(s || '').replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/^【|】$/g, '').replace(/[:：]\s*$/, '').replace(/\s+/g, '').trim(); }
// 去掉模型抄回来的分段名标签与整段代码块包裹；markdown 装饰另由 destCleanMarkdown 处理
function destSegCleanup(text, seg) {
  var t = String(text || '');
  var F = fence();
  var fenced = t.match(new RegExp('^\\s*' + F + '[a-zA-Z]*\\s*\\n([\\s\\S]*?)\\n?' + F + '\\s*$'));
  if (fenced) t = fenced[1];
  var rule = destAsmRule(seg.id);
  var aliases = [seg.title, String(seg.title || '').replace(/\(.*?\)/g, ''), seg.short].concat(rule.aliases)
    .filter(Boolean).map(destNormLabel);
  var lines = t.split(/\r?\n/);
  for (var pass = 0; pass < 3; pass++) {
    var i0 = -1;
    for (var i = 0; i < lines.length && i < 6; i++) { if (lines[i].trim()) { i0 = i; break; } }
    if (i0 < 0) break;
    if (aliases.indexOf(destNormLabel(lines[i0])) < 0) break;
    lines.splice(i0, 1);
  }
  return lines.join('\n').replace(/^\n+/, '').replace(/[ \t]+$/, '').replace(/\s+$/, '');
}
// 把一段内容整体平移缩进：先去掉公共最小缩进，再统一加上 base 个空格（相对结构不变，块标量安全）
function destShiftIndent(text, base) {
  var lines = String(text || '').split(/\r?\n/);
  var min = -1;
  lines.forEach(function (l) { if (!l.trim()) return; var n = (l.match(/^ */) || [''])[0].length; if (min < 0 || n < min) min = n; });
  if (min < 0) return '';
  var pad = new Array(Math.max(0, base) + 1).join(' ');
  var res = lines.map(function (l) { return l.trim() ? pad + l.slice(min).replace(/[ \t]+$/, '') : ''; }).join('\n');
  return res.replace(/^\n+/, '').replace(/\n+$/, '');
}
// 按花括号配对抽出 {{setvar::名::值}} 整块（值里可能还有 {{…}} 与换行）
function destExtractSlots(text) {
  var s = String(text || ''), map = {}, order = [], idx = 0;
  for (;;) {
    var start = s.indexOf('{{setvar::', idx);
    if (start < 0) break;
    var depth = 0, i = start, end = -1;
    while (i < s.length) {
      if (s.slice(i, i + 2) === '{{') { depth++; i += 2; continue; }
      if (s.slice(i, i + 2) === '}}') { depth--; i += 2; if (depth === 0) { end = i; break; } continue; }
      i++;
    }
    if (end < 0) break;
    var block = s.slice(start, end);
    var nm = (block.match(/^\{\{setvar::([^:]+)::/) || [])[1];
    if (nm) { nm = nm.trim(); if (!map[nm]) { map[nm] = block; order.push(nm); } }
    idx = end;
  }
  return { map: map, order: order };
}
// 槽位区扫描：按出现顺序返回 slot / raw 两类条目。
// raw = 夹在十槽之间的 {{…}} 标记行（如 {{//自定义配置}}）——必须原样保留，不能因为
// "只认 {{setvar::}}" 就把它吃掉（这正是"内容静默丢失"的一类）。
function destScanSlotRegion(text) {
  var s = String(text || ''), items = [], idx = 0, guard = 0;
  for (;;) {
    if (guard++ > 500) break;
    var start = s.indexOf('{{setvar::', idx);
    var pre = start < 0 ? s.slice(idx) : s.slice(idx, start);
    pre.split(/\r?\n/).forEach(function (l) {
      var t = l.trim();
      if (/^\{\{[\s\S]*\}\}$/.test(t) && !/^\{\{setvar::/.test(t)) items.push({ kind: 'raw', text: t });
    });
    if (start < 0) break;
    var depth = 0, i = start, end = -1;
    while (i < s.length) {
      if (s.slice(i, i + 2) === '{{') { depth++; i += 2; continue; }
      if (s.slice(i, i + 2) === '}}') { depth--; i += 2; if (depth === 0) { end = i; break; } continue; }
      i++;
    }
    if (end < 0) break;
    var block = s.slice(start, end);
    var nm = (block.match(/^\{\{setvar::([^:]+)::/) || [])[1];
    if (nm) items.push({ kind: 'slot', name: nm.trim(), block: block });
    idx = end;
  }
  return items;
}
// 十槽允许写在任何分段里（模型有时把它们塞进 slots 段之外），全分段收集
function destHarvestSlots() {
  var map = {}, from = {}, pre = {}, order = [], extras = [], tail = [];
  destSegs().forEach(function (s) {
    var t = (ST.dest && ST.dest.segs) ? ST.dest.segs[s.id] : null;
    if (!t) return;
    var pending = [];
    destScanSlotRegion(t).forEach(function (it) {
      if (it.kind === 'raw') { pending.push(it.text); return; }
      if (DEST_SLOT_ORDER.indexOf(it.name) < 0) {
        if (!extras.some(function (x) { return x.name === it.name; })) extras.push({ name: it.name, block: it.block, pre: pending.slice() });
        pending = [];
        return;
      }
      if (map[it.name]) { pending = []; return; }
      map[it.name] = it.block; from[it.name] = s.title; pre[it.name] = pending.slice();
      order.push(it.name);
      pending = [];
    });
    tail = tail.concat(pending);
  });
  return { map: map, from: from, pre: pre, order: order, extras: extras, tail: tail };
}
function destSlotInner(block) {
  var m = String(block || '').match(/^\{\{setvar::[^:]+::([\s\S]*)\}\}$/);
  return m ? m[1].trim() : '';
}
// 从「骨架与命名」段的列表/键值里取值
function destFrameValue(t, names) {
  var lines = String(t || '').split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i].replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').replace(/\*\*/g, '').replace(/^#+\s*/, '').trim();
    for (var k = 0; k < names.length; k++) {
      var m = l.match(new RegExp('^' + names[k] + '\\s*[:：]\\s*(.+)$'));
      if (m) {
        var v = m[1].trim().replace(/^["'「『]/, '').replace(/["'」』]$/, '').trim();
        if (v && !/^(?:待定|未知|无|none)$/i.test(v)) return v;
      }
    }
  }
  return '';
}
// 兜底：从任何分段里找第一个像包裹标签的 <中文/英文名>（排除 <user> 与 HTML 标签）
function destGuessSystemName() {
  var skip = ['user', 'br', 'p', 'div', 'span', 'style', 'state_bar', '复活机制', '物品', '名称', '品质', '类型', '物品简介', '吐槽', '对白'];
  var hit = '';
  ['frame', 'pact', 'voice'].forEach(function (id) {
    if (hit) return;
    var t = (ST.dest.segs && ST.dest.segs[id]) || '';
    var re = /<([A-Za-z\u4e00-\u9fa5_]{2,12})>/g, m;
    while ((m = re.exec(t)) !== null) {
      var n = m[1];
      if (skip.indexOf(n) >= 0 || skip.indexOf(n.toLowerCase()) >= 0) continue;
      hit = n; break;
    }
  });
  return hit;
}
function destAssemble() {
  var notes = [], info = { sections: [], slots: [], missing: [], wrapper: '', chars: 0, hooks: '', ejs: 0 };
  var segs = {};
  destSegs().forEach(function (s) { if (ST.dest && ST.dest.segs && ST.dest.segs[s.id]) segs[s.id] = ST.dest.segs[s.id]; });
  if (!segs.pact && !segs.fp && !segs.spirit && !segs.voice) return { body: '', notes: ['还没有任何正文分段内容，请先「▶ 分段初稿」'], info: info };
  var slots = destHarvestSlots();
  var sysFromMeta = destFrameValue(segs.frame, ['系统名', '系统名称', '包裹标签名', '标签名'])
    || (slots.map['系统名'] ? destSlotInner(slots.map['系统名']) : '');
  var sysName = sysFromMeta || destGuessSystemName() || '';
  var coreName = destFrameValue(segs.frame, ['系统核心名', '核心名', '灵名', '系统灵名'])
    || (slots.map['系统核心名'] ? destSlotInner(slots.map['系统核心名']) : '') || '';
  var coreId = destFrameValue(segs.frame, ['系统核心'])
    || (slots.map['系统核心'] ? destSlotInner(slots.map['系统核心']) : '') || '';
  if (!sysName) { sysName = '未命名系统'; notes.push('没能从「骨架与命名」段读出「系统名」，包裹标签暂用「未命名系统」——请在分段里补上系统名后重新拼装'); }
  else if (!sysFromMeta) notes.push('「系统名」是由脚本从分段正文里猜出的（' + sysName + '），请核对');
  if (!coreName) { coreName = '命定之灵'; notes.push('没能读出「系统核心名」，一级节暂用通用名「命定之灵」'); }
  info.wrapper = sysName;
  var clean = function (id) {
    var t = destSegCleanup(segs[id], destSegOf(id));
    // 分段里模型可能把包裹标签/一级键也抄了回来 → 一律剥掉（包裹结构由拼装负责）
    var keep = [];
    t.split(/\r?\n/).forEach(function (l) {
      var s2 = l.trim();
      if (s2 === '<' + sysName + '>' || s2 === '</' + sysName + '>' || s2 === sysName + ':') return;
      keep.push(l);
    });
    t = keep.join('\n');
    var c = destCleanMarkdown(t);
    if (c.stats.bold + c.stats.head + c.stats.star + c.stats.rule + c.stats.tick > 0) {
      notes.push('「' + destSegOf(id).title + '」里清掉了 ' + (c.stats.bold + c.stats.head + c.stats.star + c.stats.rule + c.stats.tick) + ' 处 markdown 装饰（硬约束禁止）');
    }
    return c.text;
  };
  var out = ['<' + sysName + '>', sysName + ':'];
  var pushBlock = function (text, indent) { var t = destShiftIndent(text, indent); if (t.trim()) out.push(t); };
  var pushHead = function (h, indent) { if (h) out.push(new Array(indent + 1).join(' ') + h + ':'); };
  if (segs.pact) { pushBlock(clean('pact'), 2); info.sections.push('契约与核心机制'); }
  if (segs.fp) { out.push(''); pushHead('命运点数(FP)', 2); pushBlock(clean('fp'), 4); info.sections.push('命运点数(FP)'); }
  if (segs.spirit) { out.push(''); pushHead(coreName, 2); pushBlock(clean('spirit'), 4); info.sections.push(coreName); }
  if (segs.voice) { out.push(''); pushHead(coreName + '语言格式', 2); pushBlock(clean('voice'), 4); info.sections.push(coreName + '语言格式'); }
  out.push('</' + sysName + '>');
  var slotLines = [], carry = [];
  var emitRaw = function (arr) { (arr || []).forEach(function (m) { if (m) slotLines.push(String(m).trim()); }); };
  var normBlock = function (b) { return String(b).split(/\r?\n/).map(function (l) { return l.replace(/[ \t]+$/, ''); }).join('\n').trim(); };
  DEST_SLOT_ORDER.forEach(function (n) {
    var b = slots.map[n];
    if (!b) {
      if (n === '系统名') b = '{{setvar::系统名::' + sysName + '}}';
      else if (n === '系统核心名') b = '{{setvar::系统核心名::' + coreName + '}}';
      else if (n === '系统核心' && coreId) b = '{{setvar::系统核心::' + coreId + '}}';
      else { info.missing.push(n); carry = carry.concat(slots.pre[n] || []); return; }
      notes.push('槽位「' + n + '」在原分段里缺失，已由脚本按命名段补上（值请核对）');
    }
    emitRaw(carry); carry = [];
    emitRaw(slots.pre[n]);
    slotLines.push(normBlock(b));
    info.slots.push(n);
  });
  emitRaw(carry); emitRaw(slots.tail);
  (slots.extras || []).forEach(function (x) {
    emitRaw(x.pre);
    slotLines.push(normBlock(x.block));
    info.extraSlots = (info.extraSlots || []).concat([x.name]);
  });
  if (info.extraSlots && info.extraSlots.length) notes.push('检测到 ' + info.extraSlots.length + ' 个非标准槽位（' + info.extraSlots.join('、') + '），已原样附在十槽之后（额外变量钩子属于这种）');
  if (info.missing.length) notes.push('十槽缺 ' + info.missing.length + ' 条：' + info.missing.join('、') + '——可点「🔎 AI 检查」定位，或回到「十个变量槽」段重跑');
  var body = out.filter(function (l, i) { return !(l === '' && out[i - 1] === ''); }).join('\n');
  if (slotLines.length) body += '\n' + slotLines.join('\n');
  if (segs.hooks && !/^\s*无[。．.]?\s*$/.test(segs.hooks)) {
    info.hooks = destSegCleanup(segs.hooks, destSegOf('hooks'));
    notes.push('「可选扩展」段未并入正文（命运抽卡等属于独立条目，order 1103）——内容单独放在下方「附：可选扩展」里');
  }
  var ejsIds = ['ejs1', 'ejs2', 'ejs3'].filter(function (id) { return segs[id]; });
  if (ejsIds.length) {
    info.ejs = ejsIds.length;
    ejsIds.forEach(function (id) { body += '\n\n' + String(segs[id]).trim(); });
    notes.push('EJS 重型核心：' + ejsIds.length + ' 段 EJS 已按顺序附在正文末尾。EJS 块的实际插入位置需要人工确认（或改用「🧠 AI 整合」）');
  }
  info.chars = body.length;
  return { body: body, notes: notes, info: info };
}
function destAssembleNote(){
  var i = ST.dest && ST.dest.asmInfo;
  if (!i) return '';
  return '脚本拼装：包裹标签 <' + i.wrapper + '>｜一级节 ' + i.sections.length + ' 个（' + i.sections.join(' / ') + '）｜十槽 ' + i.slots.length + '/10'
    + (i.ejs ? '｜EJS ' + i.ejs + ' 段' : '');
}
function destFinalizeScript(silent){
  var asm = destAssemble();
  if (!asm.body) { if (!silent) toast(asm.notes[0] || '还没有可拼装的分段内容', 'warning'); return false; }
  ST.dest.body = asm.body;
  ST.dest.out = destBuildFrame(asm.body);
  ST.dest.outNote = destLint(asm.body).concat(destEjsLint(asm.body)).concat(asm.notes);
  ST.dest.asmInfo = asm.info;
  var outEl = getEl('opf-dest-out'); if (outEl) outEl.textContent = ST.dest.out;
  var noteEl = getEl('opf-dest-outnote'); if (noteEl) noteEl.textContent = destNoteText();
  var exEl = getEl('opf-dest-extras');
  if (exEl) {
    exEl.textContent = asm.info.hooks ? asm.info.hooks : '（本次「可选扩展」段为空或写了「无」）';
    exEl.style.display = asm.info.hooks ? 'block' : 'none';
  }
  destDraftCacheSave();
  if (!silent) {
    var bad = ST.dest.outNote.filter(function (x) { return !/未并入正文|markdown 装饰/.test(x); });
    toast('脚本封装完成（零 AI）：' + destAssembleNote() + (bad.length ? '｜' + bad.length + ' 条自检提示见输出区上方' : '｜自检通过'), bad.length ? 'warning' : 'success');
  }
  return true;
}
function destTierPrices(t){  // 兼容「一层级200 | 二500 | 三2500 …」「第一层级: 500 FP」等写法
  var map = {};
  String(t || '').split(/\r?\n/).forEach(function (ln) {
    var re = /([一二三四五六])(?:层级)?[^0-9\n]{0,8}(\d{2,7})/g, m;
    while ((m = re.exec(ln)) !== null) {
      var v = Number(m[2]);
      if (v < 100) continue;
      if (map[m[1]] == null) map[m[1]] = v;
    }
  });
  return map;
}
function destSectionLines(t, headerRe, itemRe, indent){
  var lines = String(t).split(/\r?\n/), out = [], on = false, depth = 0;
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (!on) {
      if (headerRe.test(l)) { on = true; depth = (l.match(/^ */) || [''])[0].length; }
      continue;
    }
    var ind = (l.match(/^ */) || [''])[0].length;
    if (l.trim() && ind <= depth) break;
    if (itemRe.test(l)) out.push(l.trim());
  }
  return out;
}
function destLangSection(t){
  return destSectionLines(t, /语言格式/, /[\s\S]/, 0).join('\n');
}
function destLint(text){
  var warns = [];
  var t = String(text || '');
  if (!t.trim()) return ['条目正文为空'];
  var m;
  var found = [];
  var re = /\{\{setvar::([^:]+)::/g;
  while ((m = re.exec(t)) !== null) { var nm = m[1].trim(); if (DEST_SLOT_ORDER.indexOf(nm) >= 0 && found.indexOf(nm) < 0) found.push(nm); }
  var missing = DEST_SLOT_ORDER.filter(function (n) { return found.indexOf(n) < 0; });
  if (missing.length) warns.push('缺少 setvar：' + missing.join('、') + '（若你的核心用 EJS/setLocalVar 动态写入这些变量，本条可忽略）');
  var minIdx = -1, outOfOrder = false;
  found.forEach(function (n) { var i = DEST_SLOT_ORDER.indexOf(n); if (i < minIdx) outOfOrder = true; if (i > minIdx) minIdx = i; });
  if (outOfOrder) warns.push('setvar 顺序不符合规定（应为 系统名→系统核心名→系统核心→fp定义→爆料风格→登神长阶→生命层级→技能获取→经验值获取→复活机制）');
  var opens = (t.match(/\{\{setvar::/g) || []).length;
  var closes = (t.match(/\}\}/g) || []).length;
  if (opens > closes) warns.push('有 setvar 未闭合（{{setvar:: 与 }} 数量不符）');
  var sn = destSlotValue(t, '系统名');
  if (!sn) warns.push('无法解析「系统名」的值');
  else if (t.indexOf('<' + sn + '>') < 0 || t.indexOf('</' + sn + '>') < 0) warns.push('正文块包裹标签名与「系统名」(' + sn + ') 不一致或有开无闭——《战斗&生产规则》会读不到核心机制');
  if (DEST_KNOWN_SYSNAMES.indexOf(sn) >= 0 && sn !== '命定之诗') warns.push('「系统名」与现有核心相同：' + sn + '（二者不会同时启用时影响不大，但建议自创一个包裹标签名）');
  var tierOrder = ['一', '二', '三', '四', '五', '六'];
  var prices = destTierPrices(t);
  var got = tierOrder.filter(function (c) { return prices[c] != null; });
  if (got.length < 6) {
    warns.push('缔结契约消耗档位不全（识别到 ' + got.length + '/6 档：' + tierOrder.map(function (c) { return c + (prices[c] != null ? prices[c] : '?'); }).join(' ') + '）——应给出第一~第六层级，第七层级不标价');
  } else {
    var nums = tierOrder.map(function (c) { return prices[c]; });
    for (var i = 1; i < nums.length; i++) {
      if (nums[i] <= nums[i - 1]) { warns.push('缔结契约消耗未随层级递增：' + tierOrder.map(function (c, j) { return c + '层级' + nums[j]; }).join(' / ')); break; }
    }
    if (nums[0] !== 200 || nums[1] !== 500 || nums[2] !== 2500 || nums[3] !== 10000 || nums[4] !== 50000 || nums[5] !== 150000) {
      warns.push('使用的是自定义消耗档位（' + nums.join(' / ') + '，主流默认档为 200/500/2500/10000/50000/150000）——确认是有意为之即可');
    }
  }
  if (/\b(common|uncommon|rare|epic|legendary|mythic)\b/i.test(t)) warns.push('出现英文品级，规范要求中文七等');
  var core = destSlotValue(t, '系统核心');
  if (core && DEST_KNOWN_CORES.indexOf(core) >= 0) warns.push('「系统核心」与现有核心重名：' + core);
  var tags = [];
  var tre = /<([A-Za-z_][A-Za-z0-9_]*)[\s>/]/g;
  while ((m = tre.exec(t)) !== null) { if (tags.indexOf(m[1]) < 0) tags.push(m[1]); }
  var clash = tags.filter(function (x) { return DEST_KNOWN_TAGS.indexOf(x) >= 0; });
  if (clash.length) warns.push('语言格式标签与现有核心冲突：' + clash.join('、'));
  var rev = destSlotValue(t, '复活机制');
  if (!rev) warns.push('复活机制为空（《复活机制》条目会变成空条目；若该核心刻意不给复活机制，本条可忽略）');
  else if (!/机械降神/.test(rev)) warns.push('复活机制缺少“禁止为<user>在战斗中改变设定/创造有利条件/机械降神”约束句');
  if (!/隐蔽原则/.test(t)) warns.push('缺少「隐蔽原则」');
  if (!/非万能原则/.test(t)) warns.push('缺少「非万能原则」（命定之灵必须拒绝功能表之外的要求；null 型无灵核心可忽略）');
  // ---- 标准骨架校验（依据 22 个核心普查）----
  var personaMiss = [['形象', /形象|形态|外貌/], ['性格', /性格/], ['定位', /定位/], ['说话风格', /说话风格|对话风格/], ['爱好', /爱好|喜好/], ['愿望', /愿望/]]
    .filter(function (x) { return !x[1].test(t); }).map(function (x) { return x[0]; });
  if (personaMiss.length) warns.push('「人设」缺标准字段：' + personaMiss.join('、') + '（标准六字段：形象/性格/定位/说话风格/爱好/愿望）');
  var fnItems = destSectionLines(t, /^\s{0,6}(功能|能力)/, /^\s*[-•]\s+\S/);
  if (fnItems.length) {
    if (fnItems.length < 6 || fnItems.length > 12) warns.push('功能表 ' + fnItems.length + ' 条（标准 8 条，实测区间 7~11）');
    var fnText = fnItems.join('\n');
    var famMiss = [];
    if (!/瞬发|速成|顿悟|瞬间(掌握|学会|领悟)|智慧源泉|祈愿传承/.test(fnText)) famMiss.push('技能瞬发学习');
    if (!/背包|行囊|口袋|匣|肚肚|收纳|储物|侧袋|提灯|空间装备/.test(fnText)) famMiss.push('储物/背包');
    if (!/感知|洞察|搜寻|扫描|千里眼|情报/.test(fnText)) famMiss.push('感知/情报');
    if (!/意识|心灵连线/.test(fnText)) famMiss.push('意识交流');
    if (!/融合|熔铸|缝合/.test(fnText)) famMiss.push('技能融合/升级');
    if (!/登神/.test(fnText)) famMiss.push('登神长阶辅助');
    if (!/抽卡|抽取|宝库/.test(fnText)) famMiss.push('命运抽卡');
    if (famMiss.length) warns.push('功能表未覆盖标准功能族：' + famMiss.join('、'));
    if (/\(消耗fp\)/.test(fnText)) warns.push('功能表消耗标注建议统一为 (消耗FP)（现为小写 fp）');
  } else warns.push('未识别到「功能(以下功能不进行任何检定)」功能表');
  var langBlk = destLangSection(t);
  if (langBlk) {
    var exN = (langBlk.match(/^\s*-\s+/gm) || []).length
      + (langBlk.match(/^\s*>[^\n]*「/gm) || []).length
      + (langBlk.match(/^\s*<[A-Za-z_][A-Za-z0-9_]*[\s>]/gm) || []).length;
    if (exN < 6) warns.push('语言格式范例偏少（识别到 ' + exN + ' 条；建议 ≥6 条并覆盖 日常/战斗危机/FP不足/缔结成功/拒绝越界/特殊情绪，梅林核心 8 条为范本）');
    if (/<[A-Za-z_][A-Za-z0-9_]*\s+name=/.test(langBlk) && !/参数说明/.test(langBlk)) warns.push('XML 标签式语言格式缺少「参数说明」节（mood 枚举需固定取值、从中选一）');
  } else warns.push('缺少「{灵名}语言格式」节');
  if (!/核心机制|权柄|关键能力/.test(t)) warns.push('缺少核心机制节（标准名「核心机制」）');
  if (!/命运点数|命定点数/.test(t)) warns.push('缺少命运点数(FP)节（标准名「命运点数(FP)」）');
  if (/\t/.test(t)) warns.push('含制表符(Tab)，标准为两空格缩进');
  // ---- 输出格式·装饰检查（跳过 setvar 槽位：其中 `# 体系名的加护` 是既有惯例）----
  var masked = destMaskSetvars(t);
  var nHead = (masked.match(/^\s*#{1,6}\s+\S/gm) || []).length;
  if (nHead) warns.push('出现 markdown 标题 ' + nHead + ' 处（# / ##…）：结构请用「中文键名: 值 + 两空格缩进」，不要用标题分级');
  var nBold = (masked.match(/\*\*[^*\n]+\*\*/g) || []).length;
  if (nBold) warns.push('出现 **加粗** ' + nBold + ' 处：命定系统条目不用 markdown 强调，要强调就把话说清楚');
  var nStar = (masked.match(/^\s*[*+]\s+\S/gm) || []).length;
  if (nStar) warns.push('列表用了 * 或 + 共 ' + nStar + ' 处：统一改成「- 」（YAML 列表符）');
  var nRule = (masked.match(/^\s*([-*_])\1{2,}\s*$/gm) || []).length;
  if (nRule) warns.push('出现 --- 分隔线 ' + nRule + ' 处：删除（YAML 里会被当成文档分隔符）');
  var nTable = (masked.match(/^\s*\|.*\|\s*$/gm) || []).length;
  if (nTable) warns.push('出现 markdown 表格 ' + nTable + ' 行：改为键值或列表');
  if (t.length < 4000) warns.push('正文偏短（' + t.length + ' 字符，建议 4000~8000）');
  if (t.length > 12000) warns.push('正文偏长（' + t.length + ' 字符，建议 4000~8000，上限 12000）');
  if (/生命层级[：:]\s*第|^\s*属性[：:]/m.test(t) || /reincarnationPoints|开局预设|开局剧情/.test(t)) warns.push('出现角色卡或开局预设字段（本条目只写系统本身）');
  // ---- V4.3.4 错别字检查 + 可选去古风/修仙措辞体检（默认关闭，需手动开启开关）----
  if (/神祗/.test(t)) warns.push('错别字提示：检测到「神祗」，上游 V4.3.4 已统一改为「神祇」');
  if (typeof ST !== 'undefined' && ST.dest && ST.dest.checkArchaic === true) {
    var archaicHits = (t.match(/凡俗|证道|剑气|灵力导引|斗气|血气|以太|官道/g) || []).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (archaicHits.length) warns.push('V4.3.4 措辞提示：非东方设定建议替换「' + archaicHits.join('、') + '」（超凡力量可统一称「源能」，道路用「主干道」）');
  }
  return warns;
}
function reLintDest(){
  if (!ST.dest.body) { toast('还没有条目正文，请先「最终封装」', 'warning'); return; }
  ST.dest.outNote = destLint(ST.dest.body).concat(destEjsLint(ST.dest.body));
  ST.dest.out = destBuildFrame(ST.dest.body);
  var outEl = getEl('opf-dest-out'); if (outEl) outEl.textContent = ST.dest.out;
  var note = getEl('opf-dest-outnote'); if (note) note.textContent = destNoteText();
  toast(ST.dest.outNote.length ? ('自检发现 ' + ST.dest.outNote.length + ' 条提示') : '自检通过：结构、命名与数值档位均合规', ST.dest.outNote.length ? 'warning' : 'success');
  destDraftCacheSave();
}
function clearDest(){
  if (!window.confirm('清空当前命定系统草稿（分段/报告/最终稿件）？此操作不可撤销。')) return;
  ST.dest = { demand: '', ref: '', author: '', segs: {}, status: {}, report: '', out: '', body: '', meta: '', outNote: [], ejs: false, _inited: false };
  ST.destEls = {};
  var d = getEl('opf-dest-demand'); if (d) d.value = '';
  var r = getEl('opf-dest-ref'); if (r) r.value = '';
  var a = getEl('opf-dest-author'); if (a) a.value = '';
  destDraftCacheSave();
  renderDestSteps(); renderDestinyPage();
  toast('已清空，可以开始新核心');
}
function destCopyText(txt, emptyMsg){
  if (!txt) { toast(emptyMsg, 'warning'); return; }
  function fallback(){ var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('已复制到剪贴板'); } catch (e) { toast('复制失败，请手动复制'); } ta.remove(); }
  if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(function () { toast('已复制到剪贴板'); }, fallback); } else fallback();
}
function copyDestOut(){ destCopyText(ST.dest.body || '', '还没有条目正文，请先「最终封装」'); }
function copyDestMeta(){ destCopyText(ST.dest.out || '', '还没有 YAML 框架，请先「最终封装」'); }
function cleanDestOut(){
  if (!ST.dest.body) { toast('还没有条目正文，请先「最终封装」', 'warning'); return; }
  var r = destCleanMarkdown(ST.dest.body);
  var s = r.stats;
  var n = s.head + s.bold + s.star + s.rule + s.tick;
  if (!n) { toast('正文里没有需要清理的 markdown 装饰', 'success'); return; }
  ST.dest.body = r.text;
  ST.dest.out = destBuildFrame(r.text);
  ST.dest.outNote = destLint(r.text).concat(destEjsLint(r.text));
  var outEl = getEl('opf-dest-out'); if (outEl) outEl.textContent = ST.dest.out;
  var noteEl = getEl('opf-dest-outnote'); if (noteEl) noteEl.textContent = destNoteText();
  destDraftCacheSave();
  toast('已清理装饰：标题 ' + s.head + ' / 加粗 ' + s.bold + ' / 星号列表 ' + s.star + ' / 分隔线 ' + s.rule + ' / 行内代码 ' + s.tick + '（setvar 槽位内的既有写法未动）', 'success');
}
function destDraftCacheSave(){
  if (destDraftCacheSave._t) clearTimeout(destDraftCacheSave._t);
  destDraftCacheSave._t = setTimeout(function () {
    if (!ST.dest) return;
    // P1-⑤ Commit ②：草稿已进受管键，IDB 恢复完成前不落盘（空状态不能覆写旧草稿）
    if (!opfStoreReady()) return;
    lsSet(LS_DEST_KEY, { demand: ST.dest.demand, ref: ST.dest.ref, author: ST.dest.author, segs: ST.dest.segs, status: ST.dest.status, report: ST.dest.report, out: ST.dest.out, body: ST.dest.body, meta: ST.dest.meta, outNote: ST.dest.outNote, ejs: !!ST.dest.ejs, asmInfo: ST.dest.asmInfo, review: ST.dest.review, reviewIssues: ST.dest.reviewIssues });
  }, 500);
}
function destDraftRestore(){
  destInit();
  var c = lsGet(LS_DEST_KEY); if (!c || typeof c !== 'object') return;
  ST.dest.demand = c.demand || ''; ST.dest.ref = c.ref || '';
  ST.dest.segs = c.segs || {}; ST.dest.status = c.status || {};
  ST.dest.report = c.report || ''; ST.dest.out = c.out || ''; ST.dest.body = c.body || ''; ST.dest.meta = c.meta || ''; ST.dest.outNote = c.outNote || [];
  ST.dest.author = c.author || '';
  ST.dest.ejs = !!c.ejs;
  ST.dest.asmInfo = c.asmInfo || null; ST.dest.review = c.review || ''; ST.dest.reviewIssues = c.reviewIssues || [];
  // 旧缓存里的成品是「AI 重抄」时代的，重启后与分段可能不一致 → 用脚本重拼一次（零成本、无 AI）
  try { if (ST.dest.segs && Object.keys(ST.dest.segs).length) { var changed = destFinalizeScript(true); if (changed) ST.dest.outNote = (ST.dest.outNote || []).concat(['已用「脚本拼装」按当前分段重建成品（v1.11.3 起成品由代码拼装）']); } } catch (e) { opfErr('destDraftRestore reassemble', e); }
  try { renderDestSteps(); renderDestinyPage(); } catch (e) { opfErr('destDraftRestore render', e); }
}

// 补丁三类型 + 删除标记。用户实测问题（v1.16.5 修）：
// "防破坏性更新"让模型只会叠加——它想删掉写错的那段，但补丁里根本没有"删除"这个动作，
// 于是只能把新内容接在旧内容后面。这里把删除变成一等操作，并要求显式标记。
// 注意：这几个常量必须定义在 REFINE_PATCH_SPEC / REFINE_GEN_SPEC 之前——
// var 初始化按顺序执行，写在后面会让提示词拼进 undefined（第一次就是这么踩的）。
var REFINE_DEL_MARK = '<<<删除>>>';
var REFINE_DEL_MARK_ALT = '<<<DELETE>>>';
function refineIsDeleteType(type) { return /删除|移除|删掉|去掉|remove|delete/i.test(String(type || '')); }
function refineIsExplicitDelete(next, type) {
  var t = String(next == null ? '' : next);
  return refineIsDeleteType(type) || t.indexOf(REFINE_DEL_MARK) >= 0 || t.indexOf(REFINE_DEL_MARK_ALT) >= 0;
}

// ============================================================================
// v1.12.0 ⑦ 命定核心精修：改动既有核心（外科手术式）
// 四步闸门：① 整体分析 → ② 用户提意见 → ③ 模型分析并给出改法 → ④ 确认后置入
// 绝对保持的铁律靠**机制**而不是靠模型自觉：
//   · 模型不许重写全文，只许给出「锚点 + 新内容」的补丁；
//   · 补丁由插件按"逐字唯一命中"应用到原文，任何一处锚点不唯一/找不到 → 整体放弃；
//   · 应用后跑脚本保真校验（行级 diff、包裹标签、十槽、人设字段、EJS 配对、
//     既有口令短语与变量路径是否消失），未变动部分逐字不动是"物理事实"而非承诺。
//   · v1.16.5 补：删除是一等操作（类型＝删除 / 新内容写删除标记），
//     否则模型想删也删不掉，只能叠加——这正是用户实测到的"改完变成叠起来"。
// ============================================================================
var REFINE_RULES = [
  '【绝对保持·铁律】',
  '1. 除「变更」清单明确列出的部分外，原文必须逐字不变：字符、空格、缩进、标点、换行、注释、变量路径、EJS 标签、口令词，一个都不许动。'
    + '反过来同样成立：**被点名要改或要删的部分必须真的改掉、真的删掉**——旧内容一旦被新写法取代，就必须从原文里消失，不许让它和新内容并存（叠加＝违规）。',
  '2. 禁止输出整份文件、禁止重排、禁止顺手润色、禁止统一格式。你只输出锚点与新内容。',
  '3. 锚点必须是原文里**逐字存在且唯一**的片段：长度 20~80 字符，带足够上下文以保证唯一；'
    + '不要用行号、不要用省略号、不要凭记忆改写锚点、不要跨越你打算修改的范围。',
  '4. 新内容只包含"替换掉锚点的那一段"或"要插入的那一段"，不要把周边原文抄进新内容里。',
  '5. 不得改变既有功能、数值、触发条件、口令、人设、语气、变量名，除非本次意见明确要求改它。',
  '6. 若某条意见无法在"不动其它内容"的前提下实现，就把它从「变更」里去掉，并在「冲突」里说明原因与最小侵入的替代方案。',
  '7. 保持原有的缩进风格与行尾形态（YAML 正文以 2 空格为一层）。',
  '【EJS 铁律（这类核心几乎都含 EJS；下面的规则来自上游文档核实，不是习惯）】',
  'E1. 不要改动任何 `<% … %>` / `<%_ … _%>` / `<%- … %>` / `<%= … %>` 代码块内部的代码，除非本次意见明确要求；不要合并、拆分、重排、重新缩进这些块。',
  'E2. `if/for/while` 必须保留花括号（`<%_ if (…) { _%>` … `<%_ } _%>`）：省略花括号在上游文档里是"行为未定义"。',
  'E3. 标签必须成对、数量不变：改完 `<%` 与 `%>` 的数量要相等，`<%_ { _%>` 与 `<%_ } _%>` 数量要相等。',
  'E4. 装饰器（正文第一行的 `@@activate` / `@@if …` / `@@render_after` / `@@private` 等）必须仍在第一行、每个独占一行、中间不留空行；'
    + '**名字拼错的 @@ 行会被上游直接丢弃**，不确定就不要写、也不要去改它们。',
  'E5. 变量作用域语义不要想当然：`getvar` 默认读 cache（消息+聊天+全局的合并结果），`setvar` 默认写 message；'
    + '写了立刻读要 `noCache: true`。要改就显式写 scope/type，不要"顺手规范化"。',
  'E6. 不要混用两个技术面：EJS 的 `getChatMessage(idx, role)`（单数、返回字符串）与酒馆助手的 '
    + '`getChatMessages(range, {role, hide_state, include_swipes})`（复数、返回对象数组）参数与返回值都不同。',
  'E7. `getwi` / `activewi` / `execute` / `TavernHelper.triggerSlash` 等都是异步函数，`await` 一个都不许漏。',
  'E8. 渲染期专属字段（`message_id` / `swipe_id` / `is_user` / `is_system` / `is_last`）只能在 `runType === \'render\'` 的分支里用，不要搬到生成期。'
].join('\n');
var REFINE_ANALYZE_SPEC = [
  '【分析任务】读懂这份命定系统核心，输出结构化认知（只读，不改动任何内容）。',
  '输出一个 json 代码块，键如下（全部用中文键名）：',
  '{',
  '  "条目名": "含 (署名) 的注释名或文件名",',
  '  "系统名": "包裹标签名", "系统核心名": "灵的自有名", "系统核心": "条目标识",',
  '  "包裹标签": "<X>",',
  '  "一级节": ["定义/关键能力/命运点数(FP)/…"],',
  '  "十槽": {"齐全": true, "缺": ["…"]},',
  '  "功能清单": ["每条：功能名 = 一句话作用（保留原文口径）"],',
  '  "机制要点": ["可结算的规则、数值、触发、消耗"],',
  '  "人设要点": {"形象":"","性格":"","定位":"","说话风格":"","爱好":"","最重要的愿望":""},',
  '  "语言格式": {"族":"xml|引语|裸引号", "标签":"", "参数":["mood/tag/num…"], "范例条数": 0},',
  '  "硬约束": ["隐蔽原则/非万能原则/复活约束句/禁令等一旦删除就会坏掉的句子"],',
  '  "状态与变量": ["用到的 stat_data 路径、setMessageVar/getMessageVar、MVU 写入点、局部变量名"],',
  '  "口令与关键词": ["触发用的固定词，如‘可要起卦’‘拾枚玉简’"],',
  '  "EJS结构": {"块数":0, "用途":["身份守卫/数据读取/条件渲染/静默降级…"]},',
  '  "脆弱点": ["改动时最容易连带弄坏的地方"],',
  '  "可优化方向": ["3~6 条，只提方向，不要写新内容"]',
  '}',
  '要求：只描述"它现在是什么"，不要提改进建议（改进方向写在"可优化方向"里）；不要输出原文片段的长引用，不要输出正文。'
].join('\n');
var REFINE_PLAN_SPEC = [
  '【意见分析任务】用户会对这份核心提出修改意见。你要先分析、后动手，本步**不许输出任何正文改动**。',
  '输出一个 json 代码块：',
  '{',
  '  "可否": "可以|部分可以|不建议",',
  '  "理解": "用一两句话复述用户到底想要什么",',
  '  "影响评估": [{"点":"会碰到哪一处","影响":"会连带影响什么（数值/口令/联动/存档兼容）","是否触及既有功能":"否|是"}],',
  '  "拟定改法": [{"位置":"原文里的哪一节","做法":"最小侵入的实现方式"}],',
  '  "锚点预告": ["预计要动的原文片段（逐字引用，供用户核对）"],',
  '  "冲突": ["无法在‘不动其它内容’前提下实现的部分，及最小侵入替代方案"],',
  '  "保真承诺": "改完后哪些东西保证一个字符都不变（逐项列出）",',
  '  "改动量": "小|中|大",',
  '  "执行步骤": [{"步骤":1,"标题":"这一步做什么（≤20字）","做什么":"具体改动内容与位置","预计新内容字符数":300}],',
  '  "确认提示": "给用户看的一句话：确认后我会分 N 步这样改"',
  '}',
  '【分步要求·重要】',
  'A. 先判断这个改法需要几步，再写「执行步骤」。判断标准是**单次输出的正文量**：每步的新内容必须控制在 ' + '1200' + ' 字符以内（含 EJS 代码），预计超过就必须继续拆——例如"插入一段大段 EJS"应拆成：插骨架与守卫 → 往骨架里插数据读取 → 插分支与收尾。',
  'B. 每步只做一件事，且每步都要能独立成立：做完第 N 步后，原文仍是一个能跑的核心（不能留下半截代码或未闭合的标签）。',
  'C. 若某一步无论如何都无法在 1200 字符内完成（例如必须一次性替换一大段现有内容），就在「做什么」里注明"本步输出较大"，并把它拆成"先替换前半、再替换后半"两步，锚点分别取原文里不同的唯一片段。',
  'D. 步骤数一般 1~5 步：小改动 1 步，中等改动 2~3 步，大改动 4~6 步。不要为了少写而硬塞。',
  'E. 如果改动量其实很小（一句话、一个数值），就老老实实给 1 步，不要硬拆。',
  '要求：宁可少改也不要动到无关内容；若用户意见与既有设计冲突（例如要削弱已有约束、要改口令词），必须显式指出并给出影响面。'
].join('\n');
var REFINE_PATCH_SPEC = [
  '【置入任务】用户已确认改法。现在**只做当前这一步**，输出**补丁**（不是全文，不是新版本文件）。',
  '输出格式（优先用这个分块格式，它对"输出被截断"最友好；不要用 json 包裹整份补丁）：',
  '###变更1',
  '类型: 替换|后插|前插|删除',
  '锚点:',
  '<<<',
  '（原文里逐字存在且唯一的片段，原样抄写，不要改一个字）',
  '>>>',
  '新内容:',
  '<<<',
  '（要替换/插入的内容；可以是纯文本，也可以是 EJS 代码。要删除时本行写 ' + REFINE_DEL_MARK + '）',
  '>>>',
  '理由: 一句话',
  '',
  '###变更2 …（需要多处改动就重复这个块）',
  '',
  '类型语义：替换=用新内容替换锚点整段（新内容可以比锚点短，也可以只留一部分）；后插=在锚点之后另起一行插入新内容；前插=在锚点之前另起一行插入新内容；删除=把锚点整段移除。',
  '【删掉旧内容怎么表达】要取消/删掉某一段（例如上一轮叠加出来的重复说明、写错的规则），用「删除」类型并在新内容里写 ' + REFINE_DEL_MARK + '。'
    + '**禁止**把新内容接在旧内容后面凑成一段——那是在叠加，不是修改；也禁止用注释掉旧内容代替删除。',
  '【本步的输出上限】新内容合计**不要超过 1200 字符**。如果这一步的内容更多，就只输出前半部分，把剩下的写进「后续」一行（例如 `后续: 还需插入 else 分支与收尾`），下一轮会继续做。宁可多分几轮，也不要一口气输出到被截断。',
  '【自检（输出前逐条核对）】① 每个锚点都能在原文里精确找到且只有一处；② 新内容里没有误抄进来的周边原文；③ 除变更清单外没有别的差异；④ 没有动到 setvar 槽位、EJS 标签、变量路径与既有口令；⑤ 每处改动单独看都是完整的（不留半截代码、不留未闭合标签）。',
  '若某条改动实在无法用唯一锚点表达，就不要放进变更块，写进末尾的「冲突:」一行并说明。'
].join('\n');

// ============================================================================
// 两阶段：先「生成内容」再「定位锚点」（v1.14.0）
// 起因：让模型在同一次输出里既写内容又写锚点，锚点一写错（凭记忆抄原文）整轮就报废，
// 用户看到的是"AI 直接不继续生成"。改成：
//   阶段 A（生成）：只写"要加/要改成什么"，**不许写锚点**，也不许读世界参考；
//   阶段 B（定位）：**只**拿「核心当前稿 + 本次改动清单」决定每处改动插到哪里，不改写内容。
// 这样内容一定会产出，定位失败也只是"位置待定"，可以只重跑定位（便宜）。
// ============================================================================
var REFINE_GEN_SPEC = [
  '【本步只做一件事：把要写的内容写出来】',
  '你现在**不要**去原文里找位置、**不要**写锚点、**不要**输出任何定位信息——那是下一步的事。你只负责写内容。',
  '按下面的分块格式输出（对"输出被截断"最友好；不要用 json 包裹）：',
  '',
  '###改动1',
  '类型: 前插|后插|替换|删除',
  '意图: 一句话说清"这处改动是干什么的、大概想放在哪一节"（例如：在「初始觉醒」列表之后加入状态机判定）',
  '内容:',
  '<<<',
  '（要插入或替换的完整内容；可以是纯文本，也可以是 EJS 代码。删除类这里留空，或只写 ' + REFINE_DEL_MARK + '）',
  '>>>',
  '',
  '###改动2 …（需要多处改动就重复这个块）',
  '',
  '类型语义：前插=把内容放在某处之前；后插=放在某处之后；替换=用内容替换掉某一段；删除=把某一段整段移除（删除类的「内容」留空，或只写 ' + REFINE_DEL_MARK + '，由下一步在原文里定位要删的那段）。类型只表达"相对位置关系"，具体锚点由下一步决定，所以这里写错不影响正确性。',
  '【要删掉旧内容时必须出「删除」单元】用户说"删掉/去掉/换成/不要了"某段（尤其是上一轮叠加出来的重复说明、写错的旧规则、废弃的 EJS 块），就单独给一个「类型: 删除」的改动，**不许**只写新内容而把旧内容留在原地——新内容接在旧内容后面凑成一段是叠加，不是修改；也不许用注释掉旧内容代替删除。删一段、再加一段，就给两个单元（一个删除、一个插入/替换），编号各自独立。',
  '【输出上限】本步内容合计**不要超过 ' + '1200' + ' 字符**；超了就只写前半部分，并在末尾写 `后续: 还需要……`，下一轮继续。',
  '【内容要求】① 只写为了满足用户意见而需要的内容，不要顺手重构；② 不新增用户没要求的设定；③ 保留既有写法（缩进风格、变量命名、口令）；④ EJS 代码要自洽（花括号配对、标签闭合）；⑤ **不要**把世界设定参考里的内容抄进来（那些是世界规则，不属于这个核心）。',
  '【不要做的事】不要在内容里附带"这是插在某某之后"的说明文字；不要输出原文片段；不要输出锚点。'
].join('\n');
var REFINE_LOCATE_SPEC = [
  '【本步只做一件事：定位】',
  '你手上只有两样东西：① 用户之前提供的**核心当前稿**；② 本次已经写好的**改动清单**。',
  '你的任务：为清单里的每一处改动，在核心当前稿里找出**一个逐字存在且唯一**的锚点片段，说明它应该插到哪里。',
  '**不要改写、不要补充、不要润色任何内容**；不要输出核心正文；不要引用任何世界设定或参考资料。',
  '按下面的分块格式输出，编号必须与改动清单一一对应：',
  '',
  '###定位1',
  '锚点:',
  '<<<',
  '（核心当前稿里逐字存在、且只出现一次的片段：20~80 字符，最好从你要定位的那一行开头开始，往后多带一两行）',
  '>>>',
  '说明: 一句话（例如：放在「初始觉醒」整段末尾之后）',
  '',
  '###定位2 …',
  '',
  '【找不到时怎么办】如果某一处确实无法定位，就照常输出 `###定位N`，把锚点写成 `（找不到）`，并在说明里写清你判断的原因（例如"当前稿里没有与之对应的章节"）。**不要**编一个原文里不存在的锚点。',
  '【删除类怎么定位】清单里「类型: 删除」的单元同样要给锚点：把**要被删掉的那一段原文**逐字复制进锚点（从那一行开头开始，必要时多带一两行保证唯一）。删除没有新内容，定位的唯一职责就是精确圈出"删哪段"；锚点圈错会删错地方，宁可写「（找不到）」也不要凭记忆手打。',
  '【锚点纪律】锚点请从核心当前稿里**复制粘贴**，不要凭记忆手打；若一行不够唯一，就多带相邻的一两行。'
].join('\n');
// 阶段 A 解析：###改动N / 类型 / 意图 / 内容 <<< … >>>
function refineParseGenBlocks(raw){
  var t = String(raw || '');
  var F = fence();
  t = t.replace(new RegExp(F + '[a-zA-Z]*\\s*\\n', 'g'), '').replace(new RegExp('\\n?' + F, 'g'), '');
  var marks = t.split(/^[ \t]*#{2,4}[ \t]*改动[ \t]*\d*[ \t]*$/m);
  if (marks.length < 2) return { ok: false, why: '没有找到 `###改动` 分块', units: [], truncated: 0, tail: '' };
  var units = [], truncated = 0, tail = '';
  for (var i = 1; i < marks.length; i++) {
    var body = marks[i];
    var type = (body.match(/^[ \t]*类型[ \t]*[:：][ \t]*(.+)$/m) || [])[1] || '后插';
    var intent = (body.match(/^[ \t]*意图[ \t]*[:：][ \t]*(.+)$/m) || [])[1] || '';
    var nKey = body.search(/^[ \t]*内容[ \t]*[:：]/m);
    var content = '';
    if (nKey >= 0) {
      var n1 = body.indexOf('<<<', nKey), n2 = n1 >= 0 ? body.indexOf('>>>', n1 + 3) : -1;
      if (n1 >= 0 && n2 >= 0) content = body.slice(n1 + 3, n2).replace(/^\n/, '').replace(/\n$/, '');
      else if (n1 >= 0) { truncated++; continue; }
    }
    // 删除类允许内容为空（要删掉一段时本来就没什么可写的）；其它类型空内容仍算失败
    if (!content.trim() && !refineIsDeleteType(type)) { truncated++; continue; }
    units.push({ '类型': String(type).trim(), '意图': String(intent).trim(), '内容': refineFromPrompt(content) });   // 还原 &lt;% → <%
  }
  var tailM = t.match(/^[ \t]*(后续|冲突)[ \t]*[:：][ \t]*(.+)$/gm);
  if (tailM) tail = tailM.join('\n');
  var lastBlk = marks[marks.length - 1];
  if (lastBlk.indexOf('<<<') >= 0 && lastBlk.indexOf('>>>', lastBlk.lastIndexOf('<<<')) < 0 && !truncated) truncated = 1;
  return { ok: units.length > 0, why: units.length ? '' : '分块里没有解析出可用的"内容"', units: units, truncated: truncated, tail: tail };
}
// 阶段 B 解析：###定位N / 锚点 <<< … >>> / 说明
function refineParseLocate(raw){
  var t = String(raw || '');
  var marks = t.split(/^[ \t]*#{2,4}[ \t]*定位[ \t]*\d*[ \t]*$/m);
  if (marks.length < 2) return { ok: false, why: '没有找到 `###定位` 分块', anchors: [], truncated: 0 };
  var anchors = [], truncated = 0;
  for (var i = 0; i < marks.length - 1; i++) {
    var body = marks[i + 1];
    var note = (body.match(/^[ \t]*说明[ \t]*[:：][ \t]*(.+)$/m) || [])[1] || '';
    var a1 = body.indexOf('<<<');
    var a2 = a1 >= 0 ? body.indexOf('>>>', a1 + 3) : -1;
    var anchor = '';
    if (a1 >= 0 && a2 >= 0) anchor = body.slice(a1 + 3, a2).replace(/^\n/, '').replace(/\n$/, '').trim();
    else if (a1 >= 0) { truncated++; anchors.push({ i: i, '锚点': '', '说明': String(note).trim() }); continue; }
    if (/^[（(]\s*找不到\s*[)）]$/.test(anchor)) anchor = '';
    anchors.push({ i: i, '锚点': refineFromPrompt(anchor), '说明': String(note).trim() });   // 还原 &lt;% → <%（锚点要跟真实文本对得上）
  }
  return { ok: anchors.length > 0, why: anchors.length ? '' : '没有解析出定位', anchors: anchors, truncated: truncated };
}
// 脚本兜底定位：用"意图"里提到的节名/标签名在当前稿里找唯一的一行
function refineLocateByIntent(work, intent){
  var t = String(work || ''), s = String(intent || '');
  if (!t.trim() || !s.trim()) return '';
  var cands = [];
  var re = /[「『【\["']([^」』】\]"'\n]{2,24})[」』】\]"']/g, m;
  while ((m = re.exec(s)) !== null) cands.push(m[1].trim());
  s.split(/[\s，,、：:；;（）()]+/).forEach(function (w) { if (w.length >= 3 && w.length <= 16) cands.push(w); });
  for (var i = 0; i < cands.length; i++) {
    var name = cands[i];
    if (!name) continue;
    var lines = t.split(/\r?\n/);
    var hits = [];
    for (var k = 0; k < lines.length; k++) {
      var l = lines[k].trim();
      if (!l) continue;
      if (l === name || l === name + ':' || l === name + '：' || l.indexOf(name + ':') === 0 || l.indexOf(name + '：') === 0) hits.push(k);
    }
    if (hits.length === 1) return lines.slice(hits[0], hits[0] + 2).join('\n').trim();
  }
  return '';
}

// ============================================================================
// 材料隔离（v1.14.0）：② 页勾选的世界书是「只读参考资料」，⑦ 页载入的文本才是
// 「要修改的二创核心」。两者混在同一上下文里，模型会把世界规则（变量更新规则、
// 好感度规则等）当成"我这个核心的一部分"，导致逻辑混乱。
// 两层隔离：① 提示词里把两种材料的角色写死（模板在 74 号分块）；
//          ② 代码按"整行只在参考里出现"做机械核对，抓真实搬运。
// ============================================================================
var REFINE_TAINT_MIN = 24;            // 判定"搬运"的最短片段
function refineRefText(){
  try { return String(ST.worldInfo || ''); } catch (e) { return ''; }
}
// 取"明显属于参考材料"的整行（够长，且不在目标文本里出现）
function refineTaintPool(target, ref){
  var t = String(target || ''), r = String(ref || '');
  if (!r.trim()) return [];
  var pool = [], seen = {};
  r.split(/\r?\n/).forEach(function (l) {
    var s = l.trim();
    if (s.length < REFINE_TAINT_MIN) return;
    if (t.indexOf(s) >= 0) return;                      // 目标里也有 → 不算参考独有
    if (seen[s]) return;
    seen[s] = 1; pool.push(s);
  });
  return pool;
}
// 二元组相似度：b 的二元组有多大比例出现在 a 里（对"换句话重述"也敏感）
function refineSim(a, b){
  var A = String(a || ''), B = String(b || '');
  if (B.length < REFINE_TAINT_MIN) return 0;
  var bg = [];
  for (var i = 0; i < B.length - 1; i++) bg.push(B.slice(i, i + 2));
  if (!bg.length) return 0;
  var hit = 0;
  for (var k = 0; k < bg.length; k++) if (A.indexOf(bg[k]) >= 0) hit++;
  return hit / bg.length;
}
// 参考独有的"结构性名字"：小节名、规则名、键名（如「变量更新规则」「好感度」）。
// 这些短名字是串台最典型的痕迹——核心原文里根本没有它们，模型只能是从参考里看到的。
function refineNamePool(target, ref){
  var t = String(target || ''), r = String(ref || '');
  if (!r.trim()) return [];
  var out = [], seen = {};
  r.split(/\r?\n/).forEach(function (l) {
    var s = l.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim();
    if (!s) return;
    var isKeyLine = /[:：]\s*$/.test(s);
    var name = s.replace(/[:：]\s*$/, '').trim();
    if (!isKeyLine) {
      // 非标题行：只看"像名字"的整行（无句读、够短）
      if (/[。；！？]/.test(s) || name.length < 2 || name.length > 24) return;
    }
    if (!/^[\w\u4e00-\u9fa5.\[\]（）()&·\-\s]{2,30}$/.test(name)) return;
    if (name.length < 2 || name.length > 24) return;
    if (t.indexOf(name) >= 0) return;                       // 目标里也有 → 不算参考独有
    if (seen[name]) return;
    seen[name] = 1; out.push(name);
  });
  return out.slice(0, 400);
}
function refineFindNames(text, names){
  var t = String(text || ''), hits = [];
  (names || []).forEach(function (n) {
    if (hits.length >= 6 || hits.indexOf(n) >= 0) return;
    if (n && t.indexOf(n) >= 0) hits.push(n);
  });
  return hits;
}
// 在一段模型输出里找"只可能来自参考材料"的片段：先查逐字，再查高度相似（≥65%）
function refineFindTaint(text, pool){
  var t = String(text || ''), hits = [];
  if (!t.trim()) return hits;
  var lines = t.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= REFINE_TAINT_MIN; });
  (pool || []).forEach(function (s) {
    if (hits.length >= 6 || hits.indexOf(s) >= 0) return;
    var probe = s.slice(0, Math.min(40, s.length));                 // 逐字探针
    if (probe.length >= REFINE_TAINT_MIN && t.indexOf(probe) >= 0) { hits.push(s); return; }
    for (var i = 0; i < lines.length && i < 200; i++) {             // 相似：任何一行与它对得上
      if (refineSim(lines[i], s) >= 0.65) { hits.push(s); return; }
    }
  });
  return hits;
}
// ① 分析结果核对：模型报的字段里，是否混进了只存在于参考材料的内容
function refineAnalysisTaint(j, pool, names){
  var out = [];
  var hasP = pool && pool.length, hasN = names && names.length;
  if (!j || (!hasP && !hasN)) return out;
  var fields = ['条目名', '系统名', '系统核心名', '系统核心', '包裹标签', '一级节', '功能清单', '机制要点', '硬约束', '状态与变量', '口令与关键词'];
  var bag = [];
  fields.forEach(function (k) {
    var v = j[k];
    if (v == null) return;
    if (Array.isArray(v)) { v.forEach(function (x) { bag.push(String(x)); }); }
    else if (typeof v === 'object') { Object.keys(v).forEach(function (kk) { bag.push(String(v[kk] == null ? '' : v[kk])); }); }
    else bag.push(String(v));
  });
  if (j['人设要点'] && typeof j['人设要点'] === 'object') {
    Object.keys(j['人设要点']).forEach(function (k2) { bag.push(String(j['人设要点'][k2] || '')); });
  }
  bag.forEach(function (s) {
    refineFindTaint(s, pool).forEach(function (h) { if (out.indexOf(h) < 0 && out.length < 6) out.push(h); });
    refineFindNames(s, names).forEach(function (n) { if (out.indexOf('（名字）' + n) < 0 && out.length < 6) out.push('（名字）' + n); });
  });
  return out;
}
// ③ 补丁核对：新内容里是否整段搬了参考材料（把它搬进核心＝最典型的串台）
function refinePatchTaint(changes, pool, names){
  var out = [];
  (changes || []).forEach(function (ch) {
    var next = String(ch['新内容'] != null ? ch['新内容'] : (ch['content'] || ''));
    refineFindTaint(next, pool).forEach(function (h) {
      if (out.length < 6 && out.indexOf(h) < 0) out.push(h);
    });
    refineFindNames(next, names).forEach(function (n) {
      if (out.length < 6 && out.indexOf('（名字）' + n) < 0) out.push('（名字）' + n);
    });
  });
  return out;
}

// ============================================================================
// 读取待改文本：唯一入口（v1.14.1）
// 起因：用户粘贴了正文，但发出去的请求里 src 只有换行 —— 读到的内容为空。
// 现在两边兜底：框里有就用框里的；框里空的但状态里有（粘贴被清掉/页面重渲染）就用状态里的，
// 并把它写回框里（让你看得见插件到底拿到了什么）。同时给出体检，供"一键诊断"。
// ============================================================================
function refineReadSrc(syncBack){
  var el = getEl('opf-rf-src');
  var dom = (el && typeof el.value === 'string') ? el.value : '';
  var st = String((ST.refine && ST.refine.src) || '');
  var use;
  if (dom.trim()) use = dom;
  else if (st.trim()) use = st;
  else use = dom || st;
  if (ST.refine) ST.refine.src = use;
  if (syncBack !== false && el && use && el.value !== use) el.value = use;   // 状态里有、框里没有 → 补回框里
  return String(use || '');
}
// 待改文本的体检（长度/行数/首尾行/包裹标签/十槽），用于随时核对"插件到底读到了什么"
function refineSrcHealth(src){
  var t = String(src || '');
  var lines = t.split(/\r?\n/);
  var first = '', last = '';
  for (var i = 0; i < lines.length; i++) { if (lines[i].trim()) { first = lines[i].trim(); break; } }
  for (var j = lines.length - 1; j >= 0; j--) { if (lines[j].trim()) { last = lines[j].trim(); break; } }
  var wrap = (t.match(/^<([^>\s{}]+)>/m) || [])[1] || '';
  var slots = 0;
  try { slots = destExtractSlots(t).order.length; } catch (e) {}
  return { chars: t.length, lines: lines.length, first: first, last: last, wrapper: wrap, slots: slots,
    ok: t.trim().length >= 100 };
}
function refineSrcDiag(){
  var el = getEl('opf-rf-src');
  var dom = (el && typeof el.value === 'string') ? el.value : '(找不到输入框)';
  var st = String((ST.refine && ST.refine.src) || '');
  var use = refineReadSrc(false);
  var h = refineSrcHealth(use);
  var L = [];
  L.push('【文本框里的内容】' + (el ? (dom.length + ' 字符') : '找不到 #opf-rf-src'));
  L.push('【插件状态里的内容】' + st.length + ' 字符');
  L.push('【本次会真正发给 AI 的】' + use.length + ' 字符' + (use === dom && dom ? '（取文本框）' : (use === st && st ? '（取状态；已回填到文本框）' : '（都为空）')));
  L.push('');
  L.push('字符 ' + h.chars + ' ｜ 行数 ' + h.lines + ' ｜ 包裹标签 ' + (h.wrapper ? '<' + h.wrapper + '>' : '未识别') + ' ｜ 十槽 ' + h.slots + '/10');
  L.push('第一行：' + JSON.stringify(h.first.slice(0, 80)));
  L.push('最后一行：' + JSON.stringify(h.last.slice(0, 80)));
  if (!h.ok) L.push('\n⚠ 内容过短或不含正文：如果你明明粘了东西，请把上面这两行数字发我（文本框 X 字符 / 状态 Y 字符）。');
  return L.join('\n');
}

// ============================================================================
// EJS 转义（v1.14.1）：命定核心里几乎全是 `<%_ … _%>`，而提示词在发送前要经过酒馆的
// 提示词管线 —— 若装了 ST-Prompt-Template，它会把这些标签**当 EJS 执行掉**：
// 代码被吃、输出只剩空白，模型看到的就是"你发来的是空的"（本地结构体检却一切正常，
// 因为那是直接读文本框算的）。所以：嵌入提示词时统一转义，拿回结果再还原。
//   `<%` → `&lt;%`    `%>` → `%&gt;`
// 只做这两条窄映射，避免误伤正文里本来就有的 &lt; 之类。
// ============================================================================
function refineForPrompt(t){
  // 已并入统一的 EJS 安全层（10-base）：所有出站提示词都在 callModel / rxStreamCall 里过一遍。
  // 这里保留同名函数是为了兼容既有调用点与离线测试；opfEjsPre 是幂等的，不会被二次转义。
  return (typeof opfEjsPre === 'function') ? opfEjsPre(t) : String(t == null ? '' : t).replace(/<%!/g, '&lt;%!').replace(/<%/g, '&lt;%').replace(/%>/g, '%&gt;');
}
function refineFromPrompt(t){
  return (typeof opfEjsPost === 'function') ? opfEjsPost(t) : String(t == null ? '' : t).replace(/&lt;%/g, '<%').replace(/%&gt;/g, '%>');
}
function refineEjsEscNote(t){
  var n = (String(t || '').match(/<%/g) || []).length;
  return n ? ('（本文含 ' + n + ' 处 EJS 标签，已转义为 &lt;% … %&gt; 以免被宿主引擎执行；'
    + '你输出新内容时请沿用同样的转义写法，插件会自动还原成 <% %>）') : '';
}

function refineInit(){
  ST.refine = ST.refine || { src: '', name: '', scan: '', analysis: '', analysisObj: null, request: '', plan: '', planObj: null, result: '', diff: '', fidelity: null, applied: [], status: 'idle', _inited: false, working: '', steps: [], stepIndex: 0, sizeCap: 1200, ejsNote: '', lastFailed: null, pendingGen: null, pendingTail: '' };
}// 本地结构体检 / 行级 diff / 保真校验 / 锚点定位已拆到 70b-refine-check.js。
