//@module 80b-atelier-ui — 造物工坊：工作区渲染、条目小动作与页面接线（逻辑在 80-atelier.js）
// ---------- 工作区渲染（全部用 DOM 构建，模型/用户文本一律 textContent）----------
function atlItemRow(it) {
  var row = document.createElement('div'); row.className = 'atl-item' + (it.sel ? ' sel' : '');
  var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!it.sel;
  cb.title = '勾上我就把这条带上，一起发给 AI；没勾的一个字都不发';
  cb.setAttribute('aria-label', '把「' + (it.name || '未命名') + '」一起发给 AI');
  cb.addEventListener('change', function () { atlToggleSel(it.id, cb.checked); });
  var tag = document.createElement('span'); tag.className = 'opf-ref-tag'; tag.textContent = atlKind(it.kind).label;
  var nm = document.createElement('input'); nm.className = 'atl-item-name'; nm.value = it.name || '';
  nm.title = '改名（失焦即保存）';
  nm.setAttribute('aria-label', '条目名');
  nm.addEventListener('change', function () { atlRenameItem(it.id, this.value); });
  var open = document.createElement('button'); open.type = 'button'; open.className = 'opf-step-act atl-open'; open.textContent = '打开';
  open.title = '载到上面接着改；「💾 更新」覆盖的就是它';
  open.addEventListener('click', function () { atlOpenItem(it.id); });
  var bits = [];
  bits.push(String(it.yaml || '').length + ' 字符');
  bits.push('改于 ' + new Date(it.updatedAt || it.createdAt || Date.now()).toLocaleString());
  var meta = document.createElement('span'); meta.className = 'atl-item-meta'; meta.textContent = bits.join(' · ');
  row.appendChild(cb); row.appendChild(tag); row.appendChild(nm); row.appendChild(meta); row.appendChild(open);
  if (it.id === atlInit().buf.itemId) {
    var cur = document.createElement('span'); cur.className = 'opf-ref-tag'; cur.textContent = '编辑中'; row.appendChild(cur);
  }
  if (it.prev) {
    var rv = document.createElement('button'); rv.type = 'button'; rv.className = 'opf-step-act'; rv.textContent = '↩ 回退';
    rv.title = '退回这次改动之前（' + new Date(it.prevAt || Date.now()).toLocaleString() + '）';
    rv.addEventListener('click', function () { atlRevertItem(it.id); });
    row.appendChild(rv);
  }
  var cp = document.createElement('button'); cp.type = 'button'; cp.className = 'opf-step-act'; cp.textContent = '⧉';
  cp.title = '复制这一条的 YAML';
  cp.addEventListener('click', function () { atlCopyText(it.yaml, '这一条还是空的'); });
  var del = document.createElement('button'); del.type = 'button'; del.className = 'opf-step-act'; del.textContent = '🗑';
  del.title = '删除这一条';
  del.addEventListener('click', function () { atlDeleteItem(it.id); });
  row.appendChild(cp); row.appendChild(del);
  return row;
}
function atlRenderSpaces() {
  var A = atlInit();
  var box = atlEl('opf-atl-spaces'); if (!box) return;
  box.textContent = '';
  if (!A.spaces.length) {
    var e0 = document.createElement('div'); e0.className = 'atl-empty'; e0.textContent = '（还没有工作区：点「＋ 新建工作区」，或直接把产出「📥 存成条目」）' + ATL_TIPS.noSpace;
    box.appendChild(e0); return;
  }
  A.spaces.forEach(function (sp) {
    var items = atlItemsOf(sp.id);
    var d = document.createElement('details'); d.className = 'atl-space'; d.open = sp.open !== false;
    var sum = document.createElement('summary');
    var nm = document.createElement('input'); nm.className = 'atl-space-name'; nm.value = sp.name || '未命名工作区';
    nm.title = '工作区名（可直接改）'; nm.setAttribute('aria-label', '工作区名');
    nm.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    nm.addEventListener('change', function (e) { e.stopPropagation(); atlRenameSpace(sp.id, this.value); });
    var cnt = document.createElement('span'); cnt.className = 'atl-item-meta';
    var selN = items.filter(function (x) { return x.sel; }).length;
    cnt.textContent = items.length + ' 条' + (selN ? ' · 勾选 ' + selN : '');
    var put = document.createElement('button'); put.type = 'button'; put.className = 'opf-step-act'; put.textContent = '＋ 存入本条';
    put.title = '把上方编辑区的产出存进这个工作区';
    put.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlSaveBufferInto(sp.id); });
    var all = document.createElement('button'); all.type = 'button'; all.className = 'opf-step-act'; all.textContent = selN ? '☐ 本区取消' : '☑ 本区全选';
    all.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlSelSpace(sp.id, !selN); });
    var del = document.createElement('button'); del.type = 'button'; del.className = 'opf-step-act'; del.textContent = '🗑 删除工作区';
    del.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlDeleteSpace(sp.id); });
    sum.appendChild(nm); sum.appendChild(cnt); sum.appendChild(put); sum.appendChild(all); sum.appendChild(del);
    d.appendChild(sum);
    var body = document.createElement('div');
    if (!items.length) {
      var e1 = document.createElement('div'); e1.className = 'atl-empty'; e1.textContent = '（这个工作区还没有条目）' + ATL_TIPS.spaceEmpty;
      body.appendChild(e1);
    }
    items.forEach(function (it) { body.appendChild(atlItemRow(it)); });
    d.appendChild(body);
    d.addEventListener('toggle', function () { atlSetSpaceOpen(sp.id, d.open); });
    box.appendChild(d);
  });
}
function atlRender() {
  atlInit();
  atlRenderKindSelect();
  atlRenderSpaceSelect();
  atlRenderSpaces();
  atlRenderCtxNote();
  atlRenderCrossNote('idle');
  atlSyncSaveButtons();
  atlLintRun();
}
// ---------- 条目/工作区的小动作 ----------
async function atlToggleSel(id, on) {
  var it = atlItem(id); if (!it) return;
  it.sel = !!on;
  await atlStorePut('items', it);
  atlRenderSpaces(); atlRenderCtxNote();
}
async function atlSelSpace(spaceId, on) {
  var items = atlItemsOf(spaceId);
  for (var i = 0; i < items.length; i++) { items[i].sel = !!on; await atlStorePut('items', items[i]); }
  atlRenderSpaces(); atlRenderCtxNote();
  toast(on ? ('已勾选「' + (atlSpace(spaceId) || {}).name + '」的 ' + items.length + ' 条') : '已取消勾选', 'success');
}
async function atlToggleAll(on) {
  var A = atlInit();
  for (var i = 0; i < A.items.length; i++) { A.items[i].sel = !!on; await atlStorePut('items', A.items[i]); }
  atlRenderSpaces(); atlRenderCtxNote();
  toast(on ? ('已勾选全部 ' + A.items.length + ' 条（它们会一起发给 AI）') : '已全部取消勾选', 'success');
}
async function atlRenameItem(id, name) {
  var it = atlItem(id); if (!it) return;
  it.name = String(name || '').trim() || it.name;
  if (atlInit().buf.itemId === id) { atlInit().buf.name = it.name; var n = atlEl('opf-atl-name'); if (n) n.value = it.name; }
  await atlPutItem(it);
  atlRenderSpaces();
}
async function atlRenameSpace(id, name) {
  var sp = atlSpace(id); if (!sp) return;
  sp.name = String(name || '').trim() || sp.name;
  await atlStorePut('spaces', sp);
  atlRenderSpaces(); atlRenderSpaceSelect();
}
async function atlSetSpaceOpen(id, open) {
  var sp = atlSpace(id); if (!sp) return;
  sp.open = !!open;
  await atlStorePut('spaces', sp);
}
async function atlDeleteItem(id) {
  var it = atlItem(id); if (!it) return;
  if (!atlConfirm('删除条目「' + (it.name || '未命名') + '」？删了就找不回来了（可先「⧉ 导出全部」备份）')) return;
  await atlDropItem(id);
  atlRender();
  toast('已删除');
}
async function atlDeleteSpace(id) {
  var sp = atlSpace(id); if (!sp) return;
  var items = atlItemsOf(id);
  if (!atlConfirm('删除工作区「' + sp.name + '」' + (items.length ? '及其中的 ' + items.length + ' 条条目' : '') + '？此操作不可撤销')) return;
  for (var i = 0; i < items.length; i++) await atlDropItem(items[i].id);
  var A = atlInit();
  A.spaces = A.spaces.filter(function (s) { return s.id !== id; });
  await atlStoreDel('spaces', id);
  if (!A.spaces.length) atlEnsureSpace(ATL_SPACE_DEFAULT);
  atlRender();
  toast('已删除工作区');
}
async function atlRevertItem(id) {
  var it = atlItem(id); if (!it || !it.prev) return;
  var back = it.prev;
  it.prev = it.yaml; it.prevAt = Date.now(); it.yaml = back;
  await atlPutItem(it);
  if (atlInit().buf.itemId === id) { atlInit().buf.yaml = back; atlSyncOut(); atlLintRun(); }
  atlRenderSpaces();
  toast('已回退到改动前的版本', 'success');
}
function atlOpenItem(id) {
  var it = atlItem(id); if (!it) return;
  var A = atlInit();
  A.buf.itemId = it.id; A.buf.kind = it.kind || A.buf.kind; A.buf.name = it.name || '';
  A.buf.req = it.req || ''; A.buf.ref = it.ref || ''; A.buf.yaml = it.yaml || '';
  A.meta.activeItemId = it.id;
  A.hist = [];
  atlSyncInputsFromBuf(); atlLintRun(); atlSyncSaveButtons(); atlRenderCtxNote(); atlRenderSpaces(); atlSaveMeta(); atlDraftSave();
  var sp = atlSpace(it.spaceId);
  toast('已打开「' + (it.name || '未命名') + '」' + (sp ? '（工作区：' + sp.name + '）' : '')
    + '——接下来「💾 更新」覆盖的就是这一条；要做下一件东西请点「🆕 开始下一个条目」', 'success');
}
// 「🆕 新条目」：解绑并清空编辑区（先入撤回栈，误点也能退回）
function atlDoNewBuffer() {
  var A = atlInit();
  var was = atlBoundItem();
  var dirty = String(A.buf.yaml || '').trim() || String(A.buf.req || '').trim();
  if (dirty && !atlConfirm('开始下一个条目会把编辑区的需求/参考/产出清空'
    + (was ? '（条目「' + (was.name || '未命名') + '」已存在工作区里，不会被删）' : '（当前产出还没存过，清掉后可以用「↩ 撤回上次改动」拿回来）')
    + '。继续？', true)) return;
  atlPushHist('新条目');
  A.buf.itemId = ''; A.buf.name = ''; A.buf.req = ''; A.buf.ref = ''; A.buf.yaml = ''; A.buf.dir = '';
  A.meta.activeItemId = '';
  atlSyncInputsFromBuf(); atlLintRun(); atlSyncSaveButtons(); atlRenderCtxNote(); atlRenderSpaces();
  atlSaveMeta(); atlDraftSave();
  toast(was ? '已开始新条目（「' + (was.name || '未命名') + '」仍在工作区里，没被动过）' : '已开始新条目', 'success');
}
async function atlSaveBufferInto(spaceId) {
  var A = atlInit();
  if (!String(A.buf.yaml || '').trim()) { toast('产出还是空的：先「🎨 生成 YAML」或手写一点内容', 'warning'); return; }
  var space = atlSpace(spaceId) || atlEnsureSpace(ATL_SPACE_DEFAULT);
  var sel = atlEl('opf-atl-space'); if (sel) sel.value = space.id;
  A.buf.itemId = '';                  // 强制新建（存入指定工作区）
  var it = await atlSaveAsItem(space.id);
  if (it) toast('已存进「' + space.name + '」：' + (it.name || '未命名'), 'success');
}
async function atlRegroup() {
  var A = atlInit();
  var un = A.spaces.filter(function (s) { return s.name === ATL_SPACE_DEFAULT; })[0];
  if (!un) { toast('没有「' + ATL_SPACE_DEFAULT + '」工作区：已经分好类了', 'warning'); return; }
  var loose = atlItemsOf(un.id);
  if (!loose.length) { toast('「' + ATL_SPACE_DEFAULT + '」里没有条目', 'warning'); return; }
  var moved = 0;
  for (var i = 0; i < loose.length; i++) {
    var sp = atlEnsureSpace(atlKind(loose[i].kind).label);
    loose[i].spaceId = sp.id;
    await atlPutItem(loose[i]);
    moved++;
  }
  atlRender();
  toast('已把 ' + moved + ' 条按类型归位到各自工作区', 'success');
}
async function atlClearAll() {
  if (!atlConfirm('清空全部工作区与条目？（编辑区里的当前产出不受影响；建议先「⧉ 导出全部」备份）')) return;
  await atlStoreClear('items');
  await atlStoreClear('spaces');
  var A = atlInit();
  A.items = []; A.spaces = [];
  atlEnsureSpace(ATL_SPACE_DEFAULT);
  atlRender();
  toast('工作区已清空', 'success');
}
function atlExportAll() {
  var A = atlInit();
  var doc = { type: 'openingPresetForge.atelier', version: 1, exportedAt: new Date().toISOString(), spaces: A.spaces, items: A.items };
  var txt = JSON.stringify(doc, null, 2);
  atlCopyText(txt, '还没有可导出的条目');
  atlDownload('造物工坊-' + tsName() + '.json', txt);
}
async function atlImportAll(file) {
  var txt = await new Promise(function (resolve, reject) {
    var fr = new FileReader();
    fr.onload = function () { resolve(String(fr.result || '')); };
    fr.onerror = function () { reject(new Error('读取文件失败')); };
    fr.readAsText(file, 'utf-8');
  });
  return atlMergeImport(txt);
}
// 纯数据侧：吃一段 JSON 文本合并进当前工作区（与文件读取分开，离线也能验收）
async function atlMergeImport(txt) {
  var j = null;
  try { j = JSON.parse(String(txt || '')); } catch (e) { toast('不是合法的 JSON 文件', 'error'); return { added: 0, error: 'bad-json' }; }
  var spIn = Array.isArray(j && j.spaces) ? j.spaces : [];
  var itIn = Array.isArray(j && j.items) ? j.items : (Array.isArray(j) ? j : []);
  if (!itIn.length) { toast('文件里没有条目', 'warning'); return { added: 0, error: 'empty' }; }
  var A = atlInit();
  var map = {}, added = 0, newSpaces = 0;
  for (var si = 0; si < spIn.length; si++) {
    var s = spIn[si];
    if (!s || !s.id) continue;
    var nm = String(s.name || '导入的工作区');
    var hit = A.spaces.filter(function (x) { return x.name === nm; })[0];
    if (!hit) {
      hit = { id: atlUuid(), name: nm, open: true, order: A.spaces.length, createdAt: Date.now() };
      A.spaces.push(hit); await atlStorePut('spaces', hit); newSpaces++;
    }
    map[s.id] = hit.id;
  }
  for (var i = 0; i < itIn.length; i++) {
    var it = itIn[i];
    if (!it || !it.yaml) continue;
    var sid = map[it.spaceId] || (atlSpacesByName()[String(it.space || '')] || {}).id || atlEnsureSpace(ATL_SPACE_DEFAULT).id;
    var rec = {
      id: atlUuid(), spaceId: sid, name: String(it.name || atlGuessName(it.yaml) || '导入条目'),
      kind: it.kind && atlKind(it.kind).id === it.kind ? it.kind : 'custom',
      req: String(it.req || ''), ref: String(it.ref || ''), yaml: String(it.yaml || ''),
      sel: false, createdAt: Date.now(), updatedAt: Date.now(), prev: ''
    };
    await atlPutItem(rec);
    added++;
  }
  atlRender();
  toast('已导入 ' + added + ' 条（默认不勾选，需要联动时再勾）', 'success');
  return { added: added, spaces: newSpaces };
}
function atlSpacesByName() {
  var A = atlInit(); var m = {};
  A.spaces.forEach(function (s) { m[s.name] = s; });
  return m;
}
async function atlDoGenerate() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  if (!String(A.buf.req || '').trim() && !String(A.buf.ref || '').trim()) { atlStat(ATL_TIPS.needReq); toast('先写一句需求（或粘一段参考），再生成', 'warning'); return; }
  var wasBound = atlBoundItem();          // 生成＝造新的一条：成功后解绑，避免保存时覆盖上一条
  var task = opfNewTask('atlDoGenerate'); atlSetRunning(true);
  try {
    var msgs = atlMessages(atlSystem(A.buf.kind, 'gen'), atlGenPrompt());
    var raw = await atlCall(msgs, '生成');
    var yaml = atlExtractYaml(raw);
    if (!yaml.trim()) {
      atlStat('生成：' + ATL_TIPS.noYaml);
      toast('模型没有返回可用的 YAML：点工具栏「📄 上次返回」看原文，或再试一次', 'warning');
      return;
    }
    atlPushHist('生成');
    atlStartNewBuffer('keep');            // 解绑 + 清名字（内容随后覆盖）
    A.buf.yaml = yaml;
    var g = atlGuessName(yaml);
    A.buf.name = g || '';
    var ni = atlEl('opf-atl-name'); if (ni) ni.value = A.buf.name;
    atlSyncOut();
    var r = atlLintRun();
    atlSyncSaveButtons();
    atlDraftSave();
    // 她那一格只放 AI 按人设写的那段（没有就留空）；自检结论是脚本算的，走状态行
    atlSxSay(atlSxNote(raw));
    atlStat(atlLintVerdict(r));
    atlStat('生成完成：' + yaml.length + ' 字符｜未绑定条目（点「📥 存成条目」新建）'
      + (r && r.issues.length ? '｜自检发现 ' + r.issues.length + ' 条，见下方' : '｜自检通过'));
    toast('已生成（' + yaml.length + ' 字符）'
      + (wasBound ? '；这是**新的一条**，上一条「' + (wasBound.name || '未命名') + '」没有被改动（要改它请在工作区点「打开」）' : '')
      + (r && r.issues.length ? '，自检有 ' + r.issues.length + ' 条提醒' : ''), 'success');
  } catch (e) {
    atlStat('生成失败：' + atlDiag(e));
    atlStat('生成失败：' + atlDiag(e));
    toast('生成失败：' + atlDiag(e), 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); }
}
async function atlDoFix() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  var dir = String(A.buf.dir || '').trim() || String((atlEl('opf-atl-dir') || {}).value || '').trim();
  if (!String(A.buf.yaml || '').trim()) { atlStat(ATL_TIPS.needReq); toast('还没有可改的产出：先生成一件，或把工作区里的条目「打开」进来', 'warning'); return; }
  if (!dir) { atlStat(ATL_TIPS.needDir); toast('先写一句改进要求，例如「品质降到优良、补一条反噬代价」', 'warning'); return; }
  var before = String(A.buf.yaml);
  var task = opfNewTask('atlDoFix'); atlSetRunning(true);
  try {
    var msgs = atlMessages(atlSystem(A.buf.kind, 'fix'), atlFixPrompt(dir));
    var raw = await atlCall(msgs, '改进');
    var yaml = atlExtractYaml(raw);
    if (!yaml.trim()) {
      atlStat('改进：' + ATL_TIPS.noYaml);
      toast('模型没有返回可用的 YAML，原样保留', 'warning');
      return;
    }
    if (atlShrinkSuspect(before.length, yaml.length, dir)) {
      var ask = (typeof window !== 'undefined' && window.confirm) ? window.confirm : function () { return false; };
      if (!ask('改后只有 ' + yaml.length + ' 字符，原来是 ' + before.length + ' 字符（-'
        + Math.round((1 - yaml.length / Math.max(1, before.length)) * 100) + '%），像是只回了片段。\n\n'
        + '要用这个偏短的结果替换吗？（取消＝保留原样）\n'
        + '· 若你的要求里本来就包含"删掉/去掉/精简"，那这次变短可能就是删对了 —— 确认即可；\n'
        + '· 取消的话，原内容会原样留着（被要求删掉的那些旧内容也会一起留下）。')) {
        atlStat('改进：' + ATL_TIPS.tooShort + '（结果偏短，已保留原样 ' + before.length + ' 字符）');
        return;
      }
    }
    atlPushHist('改进');
    A.buf.yaml = yaml;
    atlSyncOut();
    var r = atlLintRun();
    var synced = '';
    if (A.buf.itemId && atlItem(A.buf.itemId)) {
      var it = atlItem(A.buf.itemId);
      it.prev = before; it.prevAt = Date.now();
      it.yaml = yaml; it.name = String(A.buf.name || it.name || '').trim() || it.name;
      await atlPutItem(it);
      atlRenderSpaces();
      synced = '，已同步到条目「' + (it.name || '未命名') + '」（行内「↩ 回退」可退）';
    }
    atlDraftSave();
    atlSxSay(atlSxNote(raw));
    atlStat(atlLintVerdict(r));
    atlStat('改进完成：' + before.length + ' → ' + yaml.length + ' 字符' + synced);
    toast('已改进（' + before.length + ' → ' + yaml.length + ' 字符）' + synced, 'success');
  } catch (e) {
    atlStat('改进失败：' + atlDiag(e));
    atlStat('改进失败：' + atlDiag(e));
    toast('改进失败：' + atlDiag(e), 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); }
}
async function atlDoSug() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  if (!String(A.buf.yaml || '').trim()) { atlStat(ATL_TIPS.needReq); toast('先生成一件，或打开工作区里的条目，再要建议', 'warning'); return; }
  var box = atlEl('opf-atl-chips'); if (!box) return;
  var task = opfNewTask('atlDoSug'); atlSetRunning(true);
  try {
    var raw = await atlCall(atlMessages(null, atlSugPrompt()), '建议');
    var list = [];
    String(raw).split(/\r?\n/).forEach(function (ln) {
      // 司书的收尾段包在 <<<SX…SX>>> 里，别把它也当成建议胶囊
      if (ln.indexOf(ATL_NOTE_OPEN) >= 0 || ln.indexOf(ATL_NOTE_CLOSE) >= 0) return;
      var t = String(ln).replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim();
      if (t && t.length >= 4 && t.length <= 60 && list.indexOf(t) < 0) list.push(t);
    });
    if (!list.length) list = ['把品质降一档，补一条使用代价', '让效果与勾选的联动条目同一体系', '补一段能当引子的背景'];
    box.textContent = '';
    list.slice(0, 5).forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'opf-dir-chip';
      b.textContent = '▶ ' + t;
      b.addEventListener('click', function () {
        var d = atlEl('opf-atl-dir'); if (d) { d.value = t; A.buf.dir = t; atlDraftSave(); }
        toast('已填进改进框：再点「✨ 按这条要求改进」');
      });
      box.appendChild(b);
    });
    atlSxSay(atlSxNote(raw));
    atlStat('建议已列出，可在下方点选一条。');
  } catch (e) {
    atlStat('建议生成失败：' + atlDiag(e));
    toast('生成建议失败：' + atlDiag(e), 'error');
  }
  finally {
    opfFinishTask(task); atlSetRunning(false);
    atlRenderCrossNote('idle');
  }
}
// 交火分析：勾选数不够时把原因写在页面上（不只是飘一下就走的 toast），并闪一下工作区；
// 跑起来之后按钮变成「终止等待」+ 秒表，让"没反应"变成看得见的进度。
async function atlDoCross() {
  if (ST.running) { await atlTerminateRun(); return; }
  var b0 = atlCtxBundle();
  if (b0.count < 2) {
    atlFlashWorkspace();
    atlStat(b0.count === 1 ? ATL_TIPS.crossShort : ATL_TIPS.crossNone);
    toast(b0.count === 1
      ? '交火分析至少要比 2 条：到「④ 工作区」再勾上一条（勾选框在条目前面）'
      : '交火分析需要先在工作区勾选至少 2 条：勾选框在「④ 工作区」每个条目的左端', 'warning');
    return;
  }
  var useWb = !!(atlEl('opf-atl-usewb') && atlEl('opf-atl-usewb').checked);
  var A = atlInit();
  var task = opfNewTask('atlDoCross'); atlSetRunning(true);
  atlRenderCrossNote('running');
  atlProgressStart('交火分析');
  var box = atlEl('opf-atl-crossout');
  var t0 = Date.now();
  try {
    var msgs = atlMessages(atlCrossSystem(), atlCrossPrompt(useWb));
    var raw = await atlCall(msgs, '交火分析');
    var secs = Math.round((Date.now() - t0) / 1000);
    var say = atlSxNote(raw);
    var report = String(raw || '').replace(/<<<SX[\s\S]*?SX>>>/g, '').trim();
    A.meta.report = report;
    await atlSaveMeta();
    if (box) box.textContent = (say ? '◇ 始弦：' + say + '\n\n' : '') + (report || '（模型返回空）');
    atlSxSay(say);
    atlStat(ATL_TIPS.crossDone);
    atlStat('交火分析完成：' + report.length + ' 字符，用时 ' + secs + 's（可「📋 报告填进改进框」再逐条改）');
    atlRenderCrossNote('idle');
    toast('交火分析完成（' + secs + 's）', 'success');
  } catch (e) {
    var d = atlDiag(e);
    var aborted = /aborted|Cancelled|中止|取消/i.test(String(d) + String(e && e.message ? e.message : ''));
    if (box) box.textContent = (aborted ? '本轮已中止：' : '分析失败：') + d;
    atlStat(aborted ? ATL_TIPS.crossAbort + '报告若需保留，请先「⧉ 复制报告」。' : ATL_TIPS.crossFail + atlDiag(e));
    atlStat(aborted ? '交火分析已中止（未产生报告，上次的报告若要保留请先「⧉ 复制报告」）' : '交火分析失败：' + d);
    atlRenderCrossNote('idle');
    toast((aborted ? '已中止：' : '交火分析失败：') + d, aborted ? 'warning' : 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); atlProgressStop(); }
}
async function atlDoPing() {
  atlStat('连通性自检：调用模型中…');
  var t0 = Date.now();
  try {
    var out = await callModel([{ role: 'user', content: '回复两个字：正常' }]);
    atlStat('连通正常：' + (Date.now() - t0) + 'ms｜返回「' + String(out).trim().slice(0, 20) + '」');
    toast('连通性自检通过（' + (Date.now() - t0) + 'ms）', 'success');
  } catch (e) {
    atlStat('自检失败：' + atlDiag(e));
    toast('自检失败：' + atlDiag(e), 'error');
  }
}
// 交火分析用独立系统提示：只要报告，不要产出 YAML。
// 同样不发人设与规则条款——只留「任务 + 报告长什么样」。
function atlCrossSystem() {
  var L = [];
  L.push('[任务] 交火分析：把{{user}}勾选的部件放在一起对照，只出报告，不修改任何部件。');
  L.push('报告格式：分四段【严重冲突】/【口径不一致】/【重复或功能重叠】/【可选优化】；'
    + '每条写「涉及条目 → 问题 → 建议」；某段没有就写「无」。');
  return macroFill(L.join('\n\n'));
}

// ============================================================================
// 页面接线
// ============================================================================
function bindAtelierPage() {
  // 页面容器由外壳（buildShell）创建为 opf-page-atelier；离线冒烟时没有外壳，
  // 就退化为用页内第一个控件当锚点——两种情况下都只绑定一次
  var root = atlEl('opf-page-atelier') || atlEl('opf-atl-kind');
  if (!root || root._b) return;
  root._b = true;
  try {
    if (!atlEl(NS + '_css_atelier')) {
      var st = document.createElement('style'); st.id = NS + '_css_atelier'; st.textContent = ATL_CSS;
      document.head.appendChild(st);
    }
  } catch (e) { opfErr('atelier css', e); }
  var A = atlInit();
  atlDraftRestore();
  atlRenderKindSelect();
  atlSyncInputsFromBuf();
  var bindIn = function (id, key) {
    var e = atlEl(id); if (!e) return;
    e.addEventListener('input', function () { atlInit().buf[key] = this.value; atlDraftSave(); });
  };
  bindIn('opf-atl-req', 'req'); bindIn('opf-atl-ref', 'ref'); bindIn('opf-atl-dir', 'dir');
  var out = atlEl('opf-atl-out');
  if (out) out.addEventListener('input', function () { atlInit().buf.yaml = this.value; atlDraftSave(); });
  var nameIn = atlEl('opf-atl-name');
  if (nameIn) {
    // 打字只改缓冲区（不写数据）；失焦/回车才落到绑定的条目上，避免边打边改名
    nameIn.addEventListener('input', function () { atlInit().buf.name = this.value; atlDraftSave(); });
    nameIn.addEventListener('change', function () {
      var a = atlInit(); a.buf.name = this.value;
      if (atlBoundItem()) atlRenameItem(a.buf.itemId, this.value);
      atlSyncSaveButtons(); atlDraftSave();
    });
  }
  var kindSel = atlEl('opf-atl-kind');
  if (kindSel) kindSel.addEventListener('change', function () {
    atlInit().buf.kind = this.value;
    atlLintRun(); atlDraftSave();
    toast('类型已切到「' + atlKind(this.value).label + '」：自检会按这套骨架核对字段', 'success');
  });
  var on = function (id, fn) { var e = atlEl(id); if (e) e.addEventListener('click', fn); };
  on('opf-atl-gen', function () { if (ST.running) { stopGeneration(); return; } atlDoGenerate(); });
  on('opf-atl-ping', function () { atlDoPing(); });
  on('opf-atl-check', function () {
    var r = atlLintRun();
    if (r) toast(r.issues.length ? ('自检：' + r.issues.length + ' 条（错误 ' + r.issues.filter(function (x) { return x.level === 'error'; }).length + '）') : '自检通过：骨架字段齐全、没有明显 YAML 问题', r.issues.filter(function (x) { return x.level === 'error'; }).length ? 'warning' : 'success');
  });
  on('opf-atl-undo', function () { atlUndo(); });
  on('opf-atl-copy', function () { atlCopyText(atlInit().buf.yaml, '产出还是空的'); });
  on('opf-atl-download', function () {
    var a = atlInit();
    var nm = String(a.buf.name || atlGuessName(a.buf.yaml) || ('未命名' + atlKind(a.buf.kind).label)).replace(/[\\/:*?"<>|]/g, '');
    if (!String(a.buf.yaml || '').trim()) { toast('产出还是空的', 'warning'); return; }
    atlDownload(safeName(nm) + '.yaml', a.buf.yaml);
  });
  on('opf-atl-save', function () { atlSaveAsItem(); });
  on('opf-atl-savenew', function () {
    var A = atlInit();
    if (!String(A.buf.yaml || '').trim()) { toast('产出还是空的：先「🎨 生成 YAML」或手写一点内容', 'warning'); return; }
    A.buf.itemId = '';                  // 强制新建：先把绑定摘掉，再存
    atlSaveAsItem(null, true);
  });
  on('opf-atl-new', function () { atlDoNewBuffer(); });
  on('opf-atl-fix', function () { atlDoFix(); });
  on('opf-atl-sug', function () { atlDoSug(); });
  on('opf-atl-newspace', function () {
    var sp = atlEnsureSpace('新工作区 ' + (atlInit().spaces.length + 1));
    atlRenderSpaces(); atlRenderSpaceSelect();
    toast('已新建工作区「' + sp.name + '」（在标题上直接改名）', 'success');
  });
  on('opf-atl-regroup', function () { atlRegroup(); });
  on('opf-atl-all', function () { atlToggleAll(true); });
  on('opf-atl-none', function () { atlToggleAll(false); });
  on('opf-atl-export', function () { atlExportAll(); });
  on('opf-atl-wipe', function () { atlClearAll(); });
  on('opf-atl-cross', function () { atlDoCross(); });
  on('opf-atl-crosstodir', function () {
    var rep = String(atlInit().meta.report || '').trim();
    if (!rep) { toast('还没有分析报告：先点「🔥 交火分析」', 'warning'); return; }
    var d = atlEl('opf-atl-dir');
    if (d) { d.value = '按下面的交火分析报告，逐条修掉与本条有关的部分，其它内容逐字保留：\n' + rep.slice(0, 3000); }
    atlInit().buf.dir = d ? d.value : '';
    atlDraftSave();
    toast('报告已填进改进框：确认措辞后点「✨ 按这条要求改进」');
  });
  on('opf-atl-crosscopy', function () { atlCopyText(atlInit().meta.report, '还没有分析报告'); });
  on('opf-atl-last', function () {
    var box = atlEl('opf-atl-lastraw'); if (!box) return;
    var t = String(atlInit().meta.lastRaw || '');
    if (!t) { toast('还没有调用过模型', 'warning'); return; }
    var open = box.style.display !== 'none';
    box.textContent = open ? '尚未调用' : ('【模型原始返回 · ' + t.length + ' 字符】\n\n' + (t.length > 20000 ? t.slice(0, 20000) + '\n\n…（已截断显示，完整 ' + t.length + ' 字符）' : t));
    box.style.display = open ? 'none' : 'block';
  });
  on('opf-atl-kinds', function () {
    var box = atlEl('opf-atl-kindsbox'); if (!box) return;
    var open = box.style.display !== 'none';
    if (open) { box.style.display = 'none'; return; }
    atlRenderKindsBox();
    box.style.display = 'block';
  });
  var imp = atlEl('opf-atl-import');
  if (imp) imp.addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    atlImportAll(file).catch(function (e) { toast('导入失败：' + atlDiag(e), 'error'); });
  });
  var wb = atlEl('opf-atl-usewb');
  if (wb) {
    wb.checked = !!A.meta.usewb;
    wb.addEventListener('change', function () {
      atlInit().meta.usewb = this.checked;
      atlSaveMeta();
      var n = ST.worldInfo ? ST.worldInfo.length : 0;
      toast(this.checked ? ('交火分析会附上②页勾选的世界书参考（' + n + ' 字符）') : '已不再附加世界书参考');
    });
  }
  // 交火报告回填 + 数据载入
  var cross = atlEl('opf-atl-crossout');
  if (cross && String(A.meta.report || '').trim()) cross.textContent = A.meta.report;
  atlStat('读取工作区…');
  atlRenderHint();
  atlLoad().then(function () {
    atlRender();
    atlStat('就绪' + (atlStoreMode === 'mem' ? '（IndexedDB 不可用：工作区只在内存里，关页面会丢，改完请点「⧉ 导出全部」备份）' : ''));
    atlStat(atlSxBootNote());
  }).catch(function (e) {
    atlStat('工作区读取失败：' + atlDiag(e));
    atlRender();
    atlStat('工作区读取失败：' + atlDiag(e) + '（此时不要保存，以免覆盖既有工作区）');
  });
}
