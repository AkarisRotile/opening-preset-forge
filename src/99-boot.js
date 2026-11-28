//@module 99-boot — 启动（必须最后）
// ============ boot ============
// P1-⑤：boot 改 async —— 先 await opfStore.init()（打开 IDB + 异步迁移大键），再建壳。
// 防重入锁必须在任何 await 之前同步置位：等 IDB 的那几毫秒里 tryBoot 可能被二次触发，
// 没锁就会重复 injectStyle / buildPanel。init 自己也有单一 initPromise，这层锁管的是建壳。
var __opfBootStarted = false;
function boot(){
  if (__opfBootStarted) return null;
  __opfBootStarted = true;
  return bootAsync();
}
async function bootAsync(){
  injectStyle();
  try { await opfStoreInit(); } catch (e) { opfErr("opfStoreInit", e); }
  // P1-⑤ Commit ③：启动即结算旧版 atelierdraft_v1_store——逐条比对，缺的补进数据库、
  // 只有镜像每条都能在库里找到且一致才删旧键；冲突/失败都保留旧键。不阻塞建壳。
  try { atlMirrorSettle(); } catch (e) { opfErr("atlMirrorSettle", e); }
  buildPanel();
  renderRunButtons();
  try { worldCacheRestore(); } catch (e) { opfErr("worldCacheRestore", e); }
  try { charDraftRestore(); } catch (e) { opfErr("charDraftRestore", e); }
  try { destDraftRestore(); } catch (e) { opfErr("destDraftRestore", e); }
  try { rxCacheRestore(); } catch (e) { opfErr("rxCacheRestore", e); }
  try { shxInit(); shxLoadCfgToUi(); } catch (e) { opfErr("shxInit", e); }
  // 工程列表：必须在三条流水线的草稿恢复之后引导，否则会把空状态当成"现有草稿"
  try { projBootstrap(); } catch (e) { opfErr("projBootstrap", e); }
  // 有活跃工程就把它的内容恢复回来（否则新会话里 2.5 秒后的空快照会把草稿写空）
  try { projRestoreActive(); } catch (e) { opfErr("projRestoreActive", e); }
  try { renderProjList(); } catch (e) { opfErr("renderProjList", e); }
  try { projAutosaveStart(); } catch (e) { opfErr("projAutosaveStart", e); }
  // 手机端覆盖层：必须在所有样式（含 95 皮肤）注入之后
  try { injectMobileCSS(); } catch (e) { opfErr("injectMobileCSS", e); }
  opfLog("loaded. context ready:", !!getCtx());
}
function tryBoot(tryCount){
  var ok = false;
  try { ok = typeof SillyTavern !== "undefined" && !!SillyTavern.getContext && !!getCtx(); } catch (e) {}
  if (ok) {
    try {
      var p = boot();
      if (p && typeof p.catch === "function") p.catch(function (e) { opfErr("boot error", e); });
    } catch (e) { opfErr("boot error", e); }
    return;
  }
  if ((tryCount || 0) > 60) { opfLog("SillyTavern context not ready after wait"); return; }
  setTimeout(function(){ tryBoot((tryCount || 0) + 1); }, 500);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", function(){ tryBoot(0); }); }
  else { tryBoot(0); }
}
