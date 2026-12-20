//@module 38b-opening-library-ui — ①页自备开局库：库页面渲染、捏物收藏导入、导入导出与事件绑定（数据层与 AI 生成在 38-opening-library.js）
// ---------------- 库页面 ----------------
// 只写盘，不重绘页面：给「编辑中不想被刷掉」的行内操作（🎲/复制/改名/概要）用。
function libPersist() {
  var lib = libInit();
  var ok = false;
  try {
    var txt = JSON.stringify({ v: 1, kits: lib.kits, activeId: lib.activeId });
    if (txt.length > 3.5 * 1024 * 1024) toast('自备开局库较大（约 ' + Math.round(txt.length / 1024) + 'KB），浏览器本地存储可能吃紧；建议导出备份', 'warning');
    ok = lsSet(LIB_KEY, { v: 1, kits: lib.kits, activeId: lib.activeId });
  } catch (e) { opfErr('libPersist', e); }
  try { libRenderInjectCard(); } catch (e) { opfErr('libPersist inject', e); }
  return ok;
}
function libSave() {
  var ok = libPersist();
  try { libRender(); } catch (e) { opfErr('libSave render', e); }
  return ok;
}
function libRender() {
  libEnsureCss();
  var page = libEl('opf-page-library');
  if (!page) return;
  libInit();
  try { libRenderKitList(); } catch (e) { opfErr('lib kitlist', e); }
  try { libRenderKitCard(); } catch (e) { opfErr('lib kitcard', e); }
  try { libRenderEntries(); } catch (e) { opfErr('lib entries', e); }
  try { libRenderEditor(); } catch (e) { opfErr('lib editor', e); }
  try { var st = libEl('opf-lib-status'); if (st && !libText(st.textContent)) libStatus('就绪。'); } catch (e) {}
}
function libRenderKitList() {
  var box = libEl('opf-lib-kitlist'); if (!box) return;
  box.textContent = '';
  var lib = libInit();
  if (!lib.kits.length) { box.appendChild(libCreate('div', 'lib-empty', '还没有开局库。点「＋ 新建库」写第一份；也可以先「📥 导入」之前导出的 JSON。')); return; }
  lib.kits.forEach(function (kit) {
    var row = libCreate('div', 'lib-kitrow' + (kit.id === lib.activeId ? ' active' : ''));
    var nm = libCreate('span', 'lib-kitname', kit.name);
    nm.title = kit.name;
    var n = 0; LIB_GROUPS.forEach(function (g) { n += libEntryArray(kit, g.key).length; });
    var meta = libCreate('span', 'lib-kitmeta', n + ' 条');
    var exp = libCreate('button', 'lib-mini', '导出');
    exp.type = 'button'; exp.title = '把这个库单独导出为 .json';
    exp.addEventListener('click', function (ev) { ev.stopPropagation(); libExportKit(kit.id); });
    var expPack = libCreate('button', 'lib-mini', '捏物包');
    expPack.type = 'button'; expPack.title = '把这个库导出成捏物收藏扩展可导入的捏物包';
    expPack.addEventListener('click', function (ev) { ev.stopPropagation(); libExportAsPack(kit.id); });
    var expCp = libCreate('button', 'lib-mini', 'V4.3.4');
    expCp.type = 'button'; expCp.title = '按上游 V4.3.4 ContentPack 格式导出并估算转生点';
    expCp.addEventListener('click', function (ev) { ev.stopPropagation(); libExportAsContentPack(kit.id); });
    var del = libCreate('button', 'lib-kitdel', '✕');
    del.type = 'button'; del.title = '删除这个库（不影响已经注入到开局预设里的快照）';
    del.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (!libConfirm('删除开局库「' + kit.name + '」？不可撤销。', false)) return;
      libDeleteKit(kit.id); libRender();
    });
    row.appendChild(nm); row.appendChild(meta); row.appendChild(exp); row.appendChild(expPack); row.appendChild(expCp); row.appendChild(del);
    row.addEventListener('click', function () { libSetActive(kit.id); libSave(); });
    box.appendChild(row);
  });
}
function libRenderKitCard() {
  var lib = libInit();
  var kit = libActiveKit();
  var nameEl = libEl('opf-lib-name');
  var sumEl = libEl('opf-lib-summary');
  if (nameEl) nameEl.value = kit ? kit.name : '';
  if (sumEl) sumEl.value = kit ? libText(kit.summary) : '';
  var card = libEl('opf-lib-kitcard');
  if (card) card.style.display = kit ? '' : 'none';
  var stat = libEl('opf-lib-kitstat');
  if (stat) {
    stat.textContent = kit
      ? ('条数：' + libEntryArray(kit, 'skills').length + ' 技能 / ' + libEntryArray(kit, 'equipments').length + ' 装备 / ' + libEntryArray(kit, 'items').length + ' 道具 / ' + libEntryArray(kit, 'assets').length + ' 资产 / ' + libEntryArray(kit, 'partners').length + ' 伙伴' + (kit.entries.background ? ' / 1 背景' : ''))
      : '（先新建或选中一个库）';
  }
}
function libGroupRow(g, kit) {
  var head = libCreate('div', 'lib-cat');
  head.appendChild(libCreate('span', 'lib-cat-t', g.label));
  head.appendChild(libCreate('span', 'lib-cat-n', libEntryArray(kit, g.key).length + ' 条'));
  var add = libCreate('button', 'lib-mini', '＋ 新增');
  add.type = 'button';
  add.addEventListener('click', function () {
    if (g.single && kit.entries[g.key] && !libConfirm('背景已经有一条了，要覆盖成新的空背景吗？', false)) return;
    var e = libAddEntry(kit, g.key);
    libPersist(); libRenderEntries(); libEditOpen(g.key, e && e._lid);
  });
  head.appendChild(add);
  if (g.key !== 'background') {
    var ai = libCreate('button', 'lib-mini', 'AI 补此栏');
    ai.type = 'button';
    ai.title = '按概要只生成这一分类';
    ai.addEventListener('click', function () { libAiGenerate(g.key); });
    head.appendChild(ai);
  }
  return head;
}
function libRenderEntries() {
  var box = libEl('opf-lib-entries'); if (!box) return;
  box.textContent = '';
  var kit = libActiveKit();
  if (!kit) { box.appendChild(libCreate('div', 'lib-empty', '先在上面新建/选中一个库。')); return; }
  LIB_GROUPS.forEach(function (g) {
    box.appendChild(libGroupRow(g, kit));
    var list = libEntryArray(kit, g.key);
    if (!list.length) { box.appendChild(libCreate('div', 'lib-empty', '（这一栏还没条目：点「＋ 新增」手写，或「AI 补此栏」按概要生成）')); return; }
    list.forEach(function (e) {
      var row = libCreate('div', 'lib-entry');
      var nm = libCreate('span', 'lib-entry-name', libEntryName(e));
      nm.title = libEntryName(e);
      row.appendChild(nm);
      row.appendChild(libCreate('span', 'lib-entry-meta', libEntryMeta(e)));
      var bEdit = libCreate('button', 'lib-mini', '编辑');
      bEdit.type = 'button'; bEdit.addEventListener('click', function () { libEditOpen(g.key, e._lid); });
      row.appendChild(bEdit);
      var bRoll = libCreate('button', 'lib-mini', '🎲 点数');
      bRoll.type = 'button'; bRoll.title = '按品质区间重新随机点数';
      bRoll.addEventListener('click', function () { libNewCost(g.key, e); libSyncInjectEntry(g.key, e); libPersist(); libRenderEntries(); });
      row.appendChild(bRoll);
      var bCopy = libCreate('button', 'lib-mini', '复制');
      bCopy.type = 'button';
      bCopy.addEventListener('click', function () {
        if (g.single) { toast('背景只有一条，不能复制自己', 'warning'); return; }
        var c = libDeep(e) || {}; c._lid = libNewId('e');
        kit.entries[g.key].push(c); libTouch(kit);
        libPersist(); libRenderEntries();
      });
      row.appendChild(bCopy);
      var bInj = libCreate('button', 'lib-mini', '→注入');
      bInj.type = 'button'; bInj.title = '加入当前开局预设的锁定注入（会跟着草稿存档）';
      bInj.addEventListener('click', function () { libInjectAdd(g.key, e); libRenderInjectCard(); toast('已加入锁定注入：' + libEntryName(e)); });
      row.appendChild(bInj);
      var bDel = libCreate('button', 'lib-mini danger', '删除');
      bDel.type = 'button';
      bDel.addEventListener('click', function () {
        if (!libConfirm('删除条目「' + libEntryName(e) + '」？', false)) return;
        libRemoveEntry(kit, g.key, e._lid);
        if (LIB.ui && LIB.ui.key === g.key && LIB.ui.lid === e._lid) libEditClose();
        libPersist(); libRenderEntries();
      });
      row.appendChild(bDel);
      box.appendChild(row);
    });
  });
}
function libEditOpen(key, lid) {
  var kit = libActiveKit(); if (!kit) return;
  var e = libFindEntry(kit, key, lid);
  if (!e) return;
  LIB.ui = { key: key, lid: lid, mode: key === 'partners' ? 'raw' : 'form' };
  libRenderEditor();
  var ed = libEl('opf-lib-editor'); if (ed) ed.style.display = '';
  try { if (ed && ed.scrollIntoView) ed.scrollIntoView({ block: 'nearest' }); } catch (err) {}
}
function libEditClose() { LIB.ui = null; var ed = libEl('opf-lib-editor'); if (ed) ed.style.display = 'none'; }
function libEditorField(label, id, value, hint) {
  var wrap = libCreate('div', 'lib-field');
  wrap.appendChild(libCreate('label', '', label));
  var inp = document.createElement('input');
  inp.type = 'text'; inp.id = id; inp.value = libText(value);
  if (hint) inp.placeholder = hint;
  wrap.appendChild(inp);
  return wrap;
}
function libEditorTextarea(label, id, value, hint, minH) {
  var wrap = libCreate('div', 'lib-field');
  wrap.appendChild(libCreate('label', '', label));
  var ta = document.createElement('textarea');
  ta.id = id; ta.value = libText(value);
  if (hint) ta.placeholder = hint;
  if (minH) ta.style.minHeight = minH;
  wrap.appendChild(ta);
  return wrap;
}
function libEffectsText(e) {
  var out = [];
  if (e && e.effect && typeof e.effect === 'object') Object.keys(e.effect).forEach(function (k) { out.push(k + ': ' + libText(e.effect[k])); });
  return out.join('\n');
}
function libParseEffects(text) {
  var out = {};
  libText(text).split(/\r?\n/).forEach(function (ln) {
    var s = ln.trim(); if (!s) return;
    var m = /^([^:：]+)[:：]\s*(.*)$/.exec(s);
    if (m) out[m[1].trim()] = m[2].trim();
    else out[s] = '';
  });
  return out;
}
function libTagsText(e) {
  var arr = (e && (e.tag || e.标签)) || [];
  return Array.isArray(arr) ? arr.join('\n') : '';
}
function libParseTags(text) {
  return libText(text).split(/[\n,，、;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
}
function libRenderEditor() {
  var ed = libEl('opf-lib-editor'); if (!ed) return;
  var body = libEl('opf-lib-editor-body'); if (!body) return;
  var kit = libActiveKit();
  var ui = LIB.ui;
  var e = (kit && ui) ? libFindEntry(kit, ui.key, ui.lid) : null;
  if (!e || !ui) { ed.style.display = 'none'; return; }
  ed.style.display = '';
  var g = libGroup(ui.key);
  var title = libEl('opf-lib-editor-title'); if (title) title.textContent = '编辑' + (g ? g.label : '条目') + ' · ' + libEntryName(e);
  var mode = libEl('opf-lib-editor-mode'); if (mode) mode.textContent = '手写内容；点数可随机';
  var rawBtn = libEl('opf-lib-editor-raw');
  if (rawBtn) rawBtn.textContent = ui.mode === 'raw' ? '表单' : '原始 JSON';
  body.textContent = '';
  var key = ui.key;
  if (ui.mode === 'raw') {
    // 原始 JSON：字段多/要写模板没有的字段时最稳；保存时照样会补点数、规范化品质。
    if (mode) mode.textContent = '整条 JSON；保存时自动补点数、规范化品质';
    body.appendChild(libEditorTextarea('条目 JSON（整条）', 'lib-f-raw', JSON.stringify(libStripMeta(e), null, 2), '', '320px'));
    var rw = libEl('opf-lib-editor-warn'); if (rw) rw.textContent = libEntryWarn(key, e).join('\n');
    return;
  }
  if (key === 'background') {
    body.appendChild(libEditorField('名称', 'lib-f-name', e.name || '【自定义开局】'));
    body.appendChild(libEditorTextarea('描述', 'lib-f-desc', e.description, '开局剧情', '180px'));
  } else if (key === 'partners') {
    body.appendChild(libEditorField('名称', 'lib-f-name', e.name));
    var costWrap = libCreate('div', 'lib-field');
    costWrap.appendChild(libCreate('label', '', '点数（按生命层级随机）'));
    var row = libCreate('div', 'lib-row');
    var costInp = document.createElement('input'); costInp.type = 'number'; costInp.id = 'lib-f-cost'; costInp.value = Number(e.cost) || 0; costInp.style.flex = '1 1 auto';
    var roll = libCreate('button', 'lib-mini', '🎲'); roll.type = 'button';
    roll.title = '按生命层级取标准点数';
    roll.addEventListener('click', function () { costInp.value = libPartnerCost(e); });
    row.appendChild(costInp); row.appendChild(roll);
    costWrap.appendChild(row); body.appendChild(costWrap);
    body.appendChild(libEditorTextarea('伙伴 JSON（整条，可直接改任意字段）', 'lib-f-json', JSON.stringify(libStripMeta(e), null, 2), '', '260px'));
  } else {
    body.appendChild(libEditorField('名称', 'lib-f-name', e.name));
    var rWrap = libCreate('div', 'lib-field');
    rWrap.appendChild(libCreate('label', '', '品质'));
    var sel = document.createElement('select'); sel.id = 'lib-f-rarity';
    LIB_RARITY.forEach(function (pair) { var op = document.createElement('option'); op.value = pair[0]; op.textContent = pair[1] + '（' + pair[0] + '）'; sel.appendChild(op); });
    sel.value = libRarity(e.rarity) || 'common';
    rWrap.appendChild(sel);
    body.appendChild(rWrap);
    var cWrap = libCreate('div', 'lib-field');
    cWrap.appendChild(libCreate('label', '', '点数（按品质区间随机）'));
    var crow = libCreate('div', 'lib-row');
    var cinp = document.createElement('input'); cinp.type = 'number'; cinp.id = 'lib-f-cost'; cinp.value = Number(e.cost) || 0; cinp.style.flex = '1 1 auto';
    var cbtn = libCreate('button', 'lib-mini', '🎲 随机'); cbtn.type = 'button';
    cbtn.addEventListener('click', function () { cinp.value = libRandCost(key, sel.value); });
    // 品质改了只在当前点数越出新区间时才重随机，并说明原因；否则保留用户手填的数。
    sel.addEventListener('change', function () {
      var cur = parseInt(cinp.value, 10);
      var rr = libCostRange(key, sel.value);
      if (!isFinite(cur) || cur < rr[0] || cur > rr[1]) {
        cinp.value = libRandCost(key, sel.value);
        toast('点数越出「' + sel.value + '」区间 ' + rr[0] + '-' + rr[1] + '，已重随机');
      }
    });
    crow.appendChild(cinp); crow.appendChild(cbtn);
    cWrap.appendChild(crow); body.appendChild(cWrap);
    if (key !== 'assets') body.appendChild(libEditorField('类型', 'lib-f-type', e.type, '如 武器 / 消耗品 / 主动'));
    if (key === 'skills') {
      var tWrap = libCreate('div', 'lib-field');
      tWrap.appendChild(libCreate('label', '', '技能类型'));
      var tsel = document.createElement('select'); tsel.id = 'lib-f-skilltype';
      ['主动', '被动'].forEach(function (t) { var op = document.createElement('option'); op.value = t; op.textContent = t; tsel.appendChild(op); });
      tsel.value = e.type === '被动' ? '被动' : '主动';
      tWrap.appendChild(tsel); body.appendChild(tWrap);
      var cons = libEditorField('消耗（主动技必填，如 攻击: 20MP；被动留空）', 'lib-f-consume', e.consume || '', '攻击: 20MP');
      body.appendChild(cons);
      tsel.addEventListener('change', function () {
        var inp = libEl('lib-f-consume');
        if (inp) { inp.disabled = tsel.value === '被动'; if (tsel.value === '被动') inp.value = ''; }
      });
      if (tsel.value === '被动') { var ci = libEl('lib-f-consume'); if (ci) ci.disabled = true; }
    }
    if (key === 'items') {
      var qWrap = libCreate('div', 'lib-field');
      qWrap.appendChild(libCreate('label', '', '数量'));
      var qinp = document.createElement('input'); qinp.type = 'number'; qinp.id = 'lib-f-quantity'; qinp.value = Number(e.quantity) > 0 ? Number(e.quantity) : 1;
      qWrap.appendChild(qinp); body.appendChild(qWrap);
    }
    if (key === 'assets') {
      body.appendChild(libEditorField('类型', 'lib-f-type', e['类型'], '住宅 / 店铺 / 载具 / 工坊 …'));
      body.appendChild(libEditorTextarea('标签（每行一个）', 'lib-f-tags', libTagsText(e), '', '60px'));
      body.appendChild(libEditorField('总空间', 'lib-f-space', e['总空间'], '层/分区: 房间列表;面积:XXm²'));
      body.appendChild(libEditorField('结算', 'lib-f-settle', e['结算'], '资产估价: X Z;总租金: Y Z/天;上次结算日: 尚未结算'));
      body.appendChild(libEditorField('位置', 'lib-f-loc', e['位置'], '所在城市/地区'));
      body.appendChild(libEditorTextarea('描述', 'lib-f-desc', e['描述'], '外观、环境与背景', '70px'));
      body.appendChild(libEditorTextarea('内部资产（JSON，可为 {}）', 'lib-f-inner', JSON.stringify(e['内部资产'] || {}, null, 2), '', '110px'));
      var hWrap = libCreate('div', 'lib-field');
      hWrap.appendChild(libCreate('label', '', '在开局预设里显示'));
      var hsel = document.createElement('select'); hsel.id = 'lib-f-hide';
      [['false', '显示（_隐藏: false）'], ['true', '隐藏（_隐藏: true）']].forEach(function (pair) {
        var op = document.createElement('option'); op.value = pair[0]; op.textContent = pair[1]; hsel.appendChild(op);
      });
      hsel.value = e._隐藏 === true ? 'true' : 'false';
      hWrap.appendChild(hsel); body.appendChild(hWrap);
    } else {
      body.appendChild(libEditorTextarea('标签（每行一个）', 'lib-f-tags', libTagsText(e), '力量 / 单体 / 伤害 …', '60px'));
      body.appendChild(libEditorTextarea('效果（每行「效果名: 效果内容」）', 'lib-f-effect', libEffectsText(e), '能量伤害: 造成100%能量伤害', '70px'));
      body.appendChild(libEditorTextarea('描述', 'lib-f-desc', e.description, '叙事性描述', '70px'));
    }
  }
  var warn = libEl('opf-lib-editor-warn'); if (warn) warn.textContent = libEntryWarn(key, e).join('\n');
}
// 编辑器保存的唯一出口：把条目写回库、同步已锁定的快照、刷新注入卡。
function libCommitEditorEntry(kit, key, old, e) {
  e._lid = old._lid;
  if (key === 'background') {
    e.name = libText(e.name).trim() || '【自定义开局】';
    e.description = libText(e.description);
    e.isCustom = true;
    delete e.cost; delete e.rarity;
    kit.entries.background = e;
  } else {
    var arr = kit.entries[key] || (kit.entries[key] = []);
    for (var i = 0; i < arr.length; i++) if (arr[i]._lid === old._lid) { arr[i] = e; break; }
  }
  libTouch(kit);
  libSyncInjectEntry(key, e);
  return e;
}
function libEditorRead() {
  var kit = libActiveKit(); var ui = LIB.ui;
  if (!kit || !ui) return null;
  var old = libFindEntry(kit, ui.key, ui.lid); if (!old) return null;
  var key = ui.key;
  function val(id) { var el = libEl(id); return el ? libText(el.value) : ''; }
  // 原始 JSON 模式：整条解析后交给 libCleanEntry 补点数、规范化品质
  if (ui.mode === 'raw') {
    var raw = val('lib-f-raw');
    var obj = null;
    try { obj = JSON.parse(raw); } catch (err) { toast('条目 JSON 解析失败：' + (err && err.message ? err.message : err), 'error'); return null; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { toast('条目 JSON 必须是一个对象', 'error'); return null; }
    obj._lid = old._lid;
    var cleaned = libCleanEntry(key, obj);
    if (!cleaned) { toast('条目 JSON 无法规范化', 'error'); return null; }
    if (!libText(cleaned.name).trim()) cleaned.name = libText(old.name) || '未命名条目';
    if (key === 'assets') cleaned._隐藏 = cleaned._隐藏 === true;
    if (key === 'skills' && cleaned.type === '被动') delete cleaned.consume;
    return libCommitEditorEntry(kit, key, old, cleaned);
  }
  var e = libDeep(old) || {};
  if (val('lib-f-name')) e.name = val('lib-f-name').trim();
  if (key === 'partners') {
    var praw = val('lib-f-json');
    var pobj = null;
    try { pobj = JSON.parse(praw); } catch (err) { toast('伙伴 JSON 解析失败：' + (err && err.message ? err.message : err), 'error'); return null; }
    if (!pobj || typeof pobj !== 'object' || Array.isArray(pobj)) { toast('伙伴 JSON 必须是一个对象', 'error'); return null; }
    e = libCleanEntry('partners', pobj) || pobj;
    if (val('lib-f-name')) e.name = val('lib-f-name').trim();
    var ci = libEl('lib-f-cost'); if (ci) e.cost = parseInt(ci.value, 10) || libPartnerCost(e);
    delete e.rarity;
  } else if (key === 'background') {
    e.name = val('lib-f-name').trim() || '【自定义开局】';
    e.description = val('lib-f-desc');
    delete e.cost; delete e.rarity;
    e.isCustom = true;
  } else {
    var rar = val('lib-f-rarity'); if (rar) e.rarity = rar;
    var cost = parseInt(val('lib-f-cost'), 10); if (isFinite(cost)) e.cost = cost;
    if (key !== 'assets') { if (val('lib-f-type')) e.type = val('lib-f-type').trim(); }
    if (key === 'skills') {
      var st = val('lib-f-skilltype'); if (st) e.type = st;
      e.consume = val('lib-f-consume').trim();
      if (e.type === '被动') delete e.consume;
    }
    if (key === 'items') { var q = parseInt(val('lib-f-quantity'), 10); e.quantity = isFinite(q) && q > 0 ? q : 1; }
    e.tag = libParseTags(val('lib-f-tags'));
    if (key === 'assets') {
      e['标签'] = e.tag.slice(); delete e.tag;
      e['类型'] = val('lib-f-type').trim();
      e['总空间'] = val('lib-f-space');
      e['结算'] = val('lib-f-settle');
      e['位置'] = val('lib-f-loc');
      e['描述'] = val('lib-f-desc');
      var inner = val('lib-f-inner');
      try { e['内部资产'] = inner.trim() ? JSON.parse(inner) : {}; } catch (err2) { toast('内部资产 JSON 解析失败：' + (err2 && err2.message ? err2.message : err2), 'error'); return null; }
      e._隐藏 = val('lib-f-hide') === 'true';
      delete e.effect;
    } else {
      e.effect = libParseEffects(val('lib-f-effect'));
      e.description = val('lib-f-desc');
    }
    e.isCustom = true;
  }
  return libCommitEditorEntry(kit, key, old, e);
}

// ---------------- 捏物收藏扩展（fated-opening-templates）导入 ----------------
// 这里只按对方公开的导出格式做互操作（读 JSON、字段映射），不复制它的代码、样式或文案；
// 「捏物收藏扩展」由 @whity 制作，格式与版权归原作者。
// 该扩展导出的 JSON 长这样：
//   { format:"fated-opening-templates", schemaVersion:1, templates:[
//       { id, name, updatedAt, library:{ equipment:[{id,payload}], item:[…], asset:[…],
//                                         skill:[…], partner:[…], background:[…] } } ] }
// payload 就是开局预设同目录的条目对象；我们按分类搬进自备库，点数原样保留。
var LIB_PACK_FORMAT = 'fated-opening-templates';
var LIB_PACK_TYPES = [
  { from: 'equipment', to: 'equipments' },
  { from: 'item', to: 'items' },
  { from: 'asset', to: 'assets' },
  { from: 'skill', to: 'skills' },
  { from: 'partner', to: 'partners' },
  { from: 'background', to: 'background' }
];
function libLooksLikePackLibrary(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (var i = 0; i < LIB_PACK_TYPES.length; i++) if (Array.isArray(obj[LIB_PACK_TYPES[i].from])) return true;
  return false;
}
// 纯函数：认三种形态（扩展导出的捏物包 / 扩展本地存储 / 裸 library），统一成 [{name, library}]。
function libParseCollectionPack(obj, fileName) {
  if (!obj || typeof obj !== 'object') return null;
  var templates = null;
  if (obj.format === LIB_PACK_FORMAT && Array.isArray(obj.templates)) templates = obj.templates;
  else if (obj.schemaVersion === 1 && obj.library && typeof obj.library === 'object' && Array.isArray(obj.templates)) templates = obj.templates;
  else if (libLooksLikePackLibrary(obj)) templates = [{ name: fileName ? String(fileName).replace(/\.json$/i, '') : '导入的捏物包', library: obj }];
  if (!templates) return null;
  var out = [];
  templates.forEach(function (t) {
    if (!t || typeof t !== 'object') return;
    var libData = t.library && typeof t.library === 'object' ? t.library : null;
    if (!libData || !libLooksLikePackLibrary(libData)) return;
    out.push({ name: libText(t.name).trim() || '导入的捏物包', updatedAt: t.updatedAt || '', library: libData });
  });
  // 扩展本地存储：templates 为空但 library 有内容时，整份 library 当一个包
  if (!out.length && obj.library && libLooksLikePackLibrary(obj.library)) {
    out.push({ name: '导入的捏物包', library: obj.library });
  }
  return out.length ? out : null;
}
function libUniqueKitName(base) {
  var name = libText(base).trim() || '导入的捏物包';
  var used = {};
  libKits().forEach(function (k) { used[k.name] = 1; });
  if (!used[name]) return name;
  var i = 2;
  while (used[name + ' ' + i]) i++;
  return name + ' ' + i;
}
function libImportCollectionPacks(packs) {
  var lib = libInit();
  var addedKits = 0, addedEntries = 0, skipped = 0, warnings = [];
  packs.forEach(function (pack) {
    var entries = { skills: [], equipments: [], items: [], assets: [], partners: [], background: null };
    var count = 0;
    LIB_PACK_TYPES.forEach(function (t) {
      var list = pack.library[t.from];
      if (!Array.isArray(list)) return;
      list.forEach(function (raw) {
        var payload = raw && raw.payload && typeof raw.payload === 'object' ? raw.payload : null;
        if (!payload || !libText(payload.name).trim()) { skipped++; return; }
        if (t.from === 'background') {
          if (entries.background) { skipped++; warnings.push('「' + pack.name + '」含多个开局剧情，只保留第一条'); return; }
          var bg = libCleanEntry('background', payload);
          if (!bg) { skipped++; return; }
          bg._lid = libNewId('e');
          bg.isCustom = true;
          entries.background = bg; count++;
          return;
        }
        var e = libCleanEntry(t.to, payload);
        if (!e) { skipped++; return; }
        e._lid = libNewId('e');
        e.isCustom = true;
        entries[t.to].push(e); count++;
      });
    });
    if (!count) { skipped++; return; }
    var kit = libCleanKit({ name: libUniqueKitName(pack.name), summary: '', entries: entries });
    kit.id = libNewId('k');
    kit.createdAt = Date.now(); kit.updatedAt = Date.now();
    lib.kits.unshift(kit);
    addedKits++; addedEntries += count;
  });
  if (addedKits) lib.activeId = lib.kits[0].id;
  return { kits: addedKits, entries: addedEntries, skipped: skipped, warnings: warnings };
}

// 反向导出：把自备库转成「捏物收藏扩展」能导入的捏物包（fated-opening-templates）。
// 只是把同目录的条目塞进对方的公开格式里，不涉及它的实现。
var LIB_PACK_CATS = { equipments: 'equipment', items: 'item', assets: 'asset', skills: 'skill', partners: 'partner', background: 'background' };
function libToPackLibrary(kit) {
  var out = { equipment: [], item: [], asset: [], skill: [], partner: [], background: [] };
  if (!kit) return out;
  LIB_GROUPS.forEach(function (g) {
    var cat = LIB_PACK_CATS[g.key];
    if (!cat) return;
    var list = libEntryArray(kit, g.key);
    list.forEach(function (entry) {
      var payload = libToPresetEntry(g.key, entry);
      if (!payload || typeof payload !== 'object') return;
      if (g.key !== 'background') {
        var c = Number(payload.cost);
        if (!isFinite(c) || c < 0) payload.cost = 0;
      }
      out[cat].push({ id: libText(entry._lid) || libNewId('e'), payload: payload });
    });
  });
  return out;
}
function libBuildPackDoc(kit) {
  if (!kit) return null;
  return {
    format: 'fated-opening-templates',
    schemaVersion: 1,
    templates: [{
      id: libNewId('p'),
      name: kit.name,
      updatedAt: new Date().toISOString(),
      library: libToPackLibrary(kit)
    }]
  };
}
// 对方导入时会逐条校验：背景要有非空描述；其余要有 name / rarity / cost；伙伴还要核心字段。
function libPackPayloadWarn(kit) {
  var bad = [];
  if (!kit) return bad;
  LIB_GROUPS.forEach(function (g) {
    libEntryArray(kit, g.key).forEach(function (entry) {
      var e = libToPresetEntry(g.key, entry);
      var name = libText(e && e.name).trim();
      if (!name) { bad.push((g.label) + '：缺名称'); return; }
      if (g.key === 'background') {
        if (!libText(e.description).trim()) bad.push('背景「' + name + '」：描述为空');
        return;
      }
      var c = Number(e.cost);
      if (!isFinite(c) || c < 0) bad.push(g.label + '「' + name + '」：点数不是非负数字');
      if (!libText(e.rarity).trim()) bad.push(g.label + '「' + name + '」：缺品质');
      if (g.key === 'partners') {
        if (!libText(e.race).trim()) bad.push('伙伴「' + name + '」：缺 race');
        if (!libText(e.lifeLevel).trim()) bad.push('伙伴「' + name + '」：缺 lifeLevel');
      }
      if (g.key === 'assets' && !libText(e['类型']).trim()) bad.push('资产「' + name + '」：缺类型');
    });
  });
  return bad;
}
function libExportAsPack(kitId) {
  var kit = kitId ? libKit(kitId) : libActiveKit();
  if (!kit) { toast('没有可导出的库', 'warning'); return; }
  var total = 0; LIB_GROUPS.forEach(function (g) { total += libEntryArray(kit, g.key).length; });
  if (!total) { toast('这个库还没有条目', 'warning'); return; }
  var bad = libPackPayloadWarn(kit);
  if (bad.length && !libConfirm('这个库有 ' + bad.length + ' 处不符合捏物包格式（' + bad.slice(0, 3).join('；') + (bad.length > 3 ? '…' : '') + '），对方扩展可能拒绝导入。仍要导出吗？', true)) return;
  var doc = libBuildPackDoc(kit);
  if (libDownload('捏物包-' + libSafeName(kit.name) + '.json', JSON.stringify(doc, null, 2))) {
    toast('已导出为捏物包：' + kit.name + (bad.length ? '（有 ' + bad.length + ' 处格式提示）' : ''));
    libStatus('已导出「' + kit.name + '」为捏物包 JSON，可直接给捏物收藏扩展导入。');
  }
}
// ---- 上游 V4.3.4 ContentPack (destiny-start-content) 计价与导出（只读适配，不动原捏物包格式）----
var OPF_V434_COST_ITEM = { '普通': 20, '优良': 50, '稀有': 80, '史诗': 160, '传说': 330, '神话': 790, '唯一': 666 };
var OPF_V434_COST_ASSET = { '普通': 160, '优良': 300, '稀有': 600, '史诗': 1120, '传说': 1930, '神话': 2760, '唯一': 666 };
var OPF_V434_COST_PARTNER = [100, 213, 456, 2678, 4642, 8318, 9999];
function libCalcV434Cost(groupKey, entry) {
  if (!entry || typeof entry !== 'object') return 0;
  if (groupKey === 'partners') {
    var lv = Math.max(1, Math.min(25, Number(entry['等级']) || 1));
    return OPF_V434_COST_PARTNER[Math.min(6, Math.floor((lv - 1) / 4))] || 0;
  }
  var q = String(entry['品质'] || '').trim().replace(/级$/, '');
  if (groupKey === 'assets') return OPF_V434_COST_ASSET[q] || 0;
  return OPF_V434_COST_ITEM[q] || 0;
}
function libCleanV434Entry(e) {
  var c = {};
  Object.keys(e || {}).forEach(function (k) {
    if (k === '_lid' || k === 'cost' || k === 'isCustom') return;
    c[k] = e[k];
  });
  return c;
}
function libExportAsContentPack(kitId) {
  var kit = kitId ? libKit(kitId) : libActiveKit();
  if (!kit) { toast('没有可导出的库', 'warning'); return; }
  var totalCost = 0, totalCount = 0, warns = [];
  var items = { skills: [], equipment: [], items: [], assets: [], partners: [] };
  ['skills', 'equipment', 'items', 'assets', 'partners'].forEach(function (gk) {
    var arr = libEntryArray(kit, gk);
    arr.forEach(function (e) {
      totalCount++;
      totalCost += libCalcV434Cost(gk, e);
      var nm = String((e && (e['名称'] || e.name)) || '未命名');
      var rawQ = String((e && e['品质']) || '').trim();
      if (/级$/.test(rawQ)) warns.push(nm + '：品质「' + rawQ + '」带“级”字（V4.3.4 Zod 会拦截）');
      if (gk !== 'partners' && /(?:生命|法力|体力|血量|上限)[^。；\n]{0,10}\d+\s*%/.test(JSON.stringify(e || {}))) {
        warns.push(nm + '：疑似使用百分比修改资源上限（V4.3.4 建议改固定数值）');
      }
      items[gk].push(libCleanV434Entry(e));
    });
  });
  if (!totalCount) { toast('这个库还没有条目', 'warning'); return; }
  var doc = {
    format: 'destiny-start-content',
    schemaVersion: 1,
    id: 'opf_' + libSafeName(kit.name),
    name: kit.name,
    description: kit.summary || '',
    source: 'opening-preset-forge',
    content: items
  };
  if (libDownload('ContentPack-' + libSafeName(kit.name) + '.json', JSON.stringify(doc, null, 2))) {
    var wTip = warns.length ? '（另有 ' + warns.length + ' 项 V4.3.4 提示：' + warns.slice(0, 2).join('；') + '）' : '';
    toast('已导出 V4.3.4 ContentPack：' + kit.name + '（共 ' + totalCount + ' 条，估算 ' + totalCost + ' 转生点）' + (warns.length ? '｜' + warns.length + ' 项提示' : ''));
    libStatus('已按上游 V4.3.4 计价导出「' + kit.name + '」：共 ' + totalCount + ' 条，估算总计 ' + totalCost + ' 转生点（不含派生 cost/isCustom）。' + wTip);
  }
}

// ---------------- 导入 / 导出 ----------------
function libExportKit(kitId) {
  var kit = kitId ? libKit(kitId) : libActiveKit();
  if (!kit) { toast('没有可导出的库', 'warning'); return; }
  var entries = libCleanExportEntries(kit);
  var doc = { _opfLibKit: 1, name: kit.name, summary: kit.summary, entries: entries };
  if (libDownload('opf_kit_' + libSafeName(kit.name) + '_' + libStamp() + '.json', JSON.stringify(doc, null, 2))) toast('已导出库「' + kit.name + '」');
}
// 导出用的 copies：去掉 _lid 这类内部字段，文件可以拿去别的浏览器重新导入。
function libCleanExportEntries(kit) {
  var entries = {};
  LIB_GROUPS.forEach(function (g) {
    if (g.single) entries[g.key] = kit.entries[g.key] ? libStripMeta(kit.entries[g.key]) : null;
    else entries[g.key] = (kit.entries[g.key] || []).map(libStripMeta);
  });
  return entries;
}
function libExportAll() {
  var lib = libInit();
  if (!lib.kits.length) { toast('还没有可导出的库', 'warning'); return; }
  var kits = lib.kits.map(function (kit) {
    return { name: kit.name, summary: kit.summary, entries: libCleanExportEntries(kit) };
  });
  var doc = { _opfLib: 1, kits: kits };
  if (libDownload('opf_opening_library_' + libStamp() + '.json', JSON.stringify(doc, null, 2))) toast('已导出 ' + lib.kits.length + ' 个库');
}
// 统一入口：先认捏物收藏扩展的捏物包，再认本工具导出的库 JSON。
function libApplyImportObject(obj, fileName) {
  var packs = libParseCollectionPack(obj, fileName);
  if (packs) {
    var r = libImportCollectionPacks(packs);
    if (!r.kits) { toast('捏物包里没有可用条目（缺少 name/payload 或分类为空）', 'warning'); return true; }
    libSave(); libRender();
    libStatus('已导入 ' + r.kits + ' 个捏物包、' + r.entries + ' 条条目' + (r.skipped ? '（跳过 ' + r.skipped + ' 条无效内容）' : '') + '。');
    toast('已导入捏物包：' + r.kits + ' 个库 / ' + r.entries + ' 条条目' + (r.warnings.length ? '（' + r.warnings[0] + '）' : ''));
    return true;
  }
  var list = [];
  if (obj && Array.isArray(obj.kits)) list = obj.kits;
  else if (obj && obj.entries && typeof obj.entries === 'object') list = [obj];
  else if (obj && obj.kit && obj.kit.entries) list = [obj.kit];
  if (!list.length) return false;
  var lib = libInit();
  var n = 0;
  list.forEach(function (raw) {
    var kit = libCleanKit(raw);
    kit.id = libNewId('k');
    LIB_GROUPS.forEach(function (g) {
      if (g.single) { if (kit.entries[g.key]) kit.entries[g.key]._lid = libNewId('e'); }
      else kit.entries[g.key].forEach(function (e) { e._lid = libNewId('e'); });
    });
    lib.kits.unshift(kit); n++;
  });
  lib.activeId = lib.kits[0] ? lib.kits[0].id : null;
  libSave(); libRender();
  libStatus('已导入 ' + n + ' 个库。');
  toast('已导入 ' + n + ' 个开局库');
  return true;
}
function libImportKit(file) {
  if (!file) return;
  var finish = function (text) {
    var obj = null;
    try { obj = JSON.parse(text); } catch (e) { toast('导入失败：不是合法 JSON', 'error'); return; }
    if (!libApplyImportObject(obj, file && file.name)) {
      toast('导入失败：既不是本工具导出的库，也不像捏物收藏扩展导出的捏物包', 'warning');
    }
  };
  try {
    if (file && typeof file.text === 'function') file.text().then(finish).catch(function (e) { toast('读取文件失败：' + (e && e.message ? e.message : e), 'error'); });
    else {
      var rd = new FileReader();
      rd.onload = function () { finish(String(rd.result)); };
      rd.onerror = function () { toast('读取文件失败', 'error'); };
      rd.readAsText(file);
    }
  } catch (e) { toast('读取文件失败：' + (e && e.message ? e.message : e), 'error'); }
}

// ---------------- 事件绑定（只绑一次） ----------------
function libBindPage() {
  libEnsureCss();
  if (LIB.bound) return;
  // 页面 DOM 还没建好时不要置 bound，否则之后永远绑不上（评审发现过）。
  if (!libEl('opf-page-library') || !libEl('opf-lib-new')) return;
  var newB = libEl('opf-lib-new');
  if (newB) newB.addEventListener('click', function () {
    var name = null;
    try { name = window.prompt('给新库起个名字', '新开局库'); } catch (e) {}
    libNewKit(name); libRender();
  });
  var imp = libEl('opf-lib-import');
  if (imp) imp.addEventListener('change', function () { var f = imp.files && imp.files[0]; if (f) libImportKit(f); imp.value = ''; });
  var impPack = libEl('opf-lib-importpack');
  if (impPack) impPack.addEventListener('change', function () { var f = impPack.files && impPack.files[0]; if (f) libImportKit(f); impPack.value = ''; });
  var expAll = libEl('opf-lib-export');
  if (expAll) expAll.addEventListener('click', libExportAll);
  var saveB = libEl('opf-lib-save');
  if (saveB) saveB.addEventListener('click', function () {
    var kit = libActiveKit(); if (!kit) { toast('先新建一个库', 'warning'); return; }
    // 编辑器开着时，先把条目表单也落一下，别让「保存库」把没保存的修改冲掉。
    if (LIB.ui && libEl('opf-lib-editor') && libEl('opf-lib-editor').style.display !== 'none') {
      try { libEditorRead(); } catch (e) { opfErr('lib save editor', e); }
    }
    var nameEl = libEl('opf-lib-name'); var sumEl = libEl('opf-lib-summary');
    if (nameEl && libText(nameEl.value).trim()) kit.name = libText(nameEl.value).trim();
    if (sumEl) kit.summary = libText(sumEl.value);
    libTouch(kit); libSave();
    toast('已保存库「' + kit.name + '」');
  });
  var aiAll = libEl('opf-lib-aiall');
  if (aiAll) aiAll.addEventListener('click', function () { libAiGenerate(''); });
  var expKit = libEl('opf-lib-expkit');
  if (expKit) expKit.addEventListener('click', function () { libExportKit(); });
  var expPack = libEl('opf-lib-exppack');
  if (expPack) expPack.addEventListener('click', function () { libExportAsPack(); });
  var delKit = libEl('opf-lib-delkit');
  if (delKit) delKit.addEventListener('click', function () {
    var kit = libActiveKit(); if (!kit) return;
    if (!libConfirm('删除开局库「' + kit.name + '」？不可撤销。', false)) return;
    libDeleteKit(kit.id); libEditClose(); libRender();
  });
  var edSave = libEl('opf-lib-editor-save');
  if (edSave) edSave.addEventListener('click', function () {
    var key = LIB.ui ? LIB.ui.key : 'skills';
    var e = libEditorRead(); if (!e) return;
    libPersist(); libRenderEntries(); libRenderEditor();
    var warn = libEntryWarn(key, e);
    if (warn.length) toast('已保存条目（有 ' + warn.length + ' 条提示）', 'warning'); else toast('已保存条目');
  });
  var edCancel = libEl('opf-lib-editor-cancel');
  if (edCancel) edCancel.addEventListener('click', function () { libEditClose(); });
  var rawBtn = libEl('opf-lib-editor-raw');
  if (rawBtn) rawBtn.addEventListener('click', function () {
    if (!LIB.ui) return;
    LIB.ui.mode = LIB.ui.mode === 'raw' ? 'form' : 'raw';
    libRenderEditor();
  });
  var nameEl = libEl('opf-lib-name');
  if (nameEl) nameEl.addEventListener('change', function () { var kit = libActiveKit(); if (kit && libText(nameEl.value).trim()) { kit.name = libText(nameEl.value).trim(); libTouch(kit); libPersist(); libRenderKitList(); } });
  var sumEl = libEl('opf-lib-summary');
  if (sumEl) sumEl.addEventListener('change', function () { var kit = libActiveKit(); if (kit) { kit.summary = libText(sumEl.value); libTouch(kit); libPersist(); } });
  LIB.bound = true;
}

// LIB 运行态：只放当前正在编辑哪一条，不持久化。
var LIB = { bound: false, ui: null };
