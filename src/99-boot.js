//@module 99-boot — 启动（必须最后）
// ============ boot ============
// P1-⑤：boot 改 async —— 先 await opfStore.init()（打开 IDB + 异步迁移大键），再准备界面。
// 防重入锁必须在任何 await 之前同步置位：等 IDB 的那几毫秒里 tryBoot 可能被二次触发，
// 没锁就会重复 injectStyle / buildPanel。init 自己也有单一 initPromise，这层锁管的是准备流程。
// P2（惰性启动）：启动只挂 ✦ 入口，整壳（11 个页面容器 + 各页草稿恢复 + 手机覆盖层）
// 推迟到第一次真的要看面板时再建。上次退出时面板是开着的话，启动就直接补建，视觉上不变。
var __opfBootStarted = false;
var __opfHeavyStarted = false;
var __opfHeavyPromise = null;
function boot(){
  if (__opfBootStarted) return null;
  __opfBootStarted = true;
  return bootAsync();
}
async function bootAsync(){
  // 样式必须先于 ✦ 入口：入口在 #opf-shell 之外，靠 #opf-launcher 的 position:fixed 才看得见。
  // 注入失败（<head> 还没就绪等）就延后重试，绝不能让入口变成裸文本。
  try { injectStyle(); } catch (e) { opfErr("injectStyle", e); }
  if (!opfStylesReady()) setTimeout(function () { try { injectStyle(); } catch (e) { opfErr("injectStyle retry", e); } }, 800);
  try { await opfStoreInit(); } catch (e) { opfErr("opfStoreInit", e); }
  // P1-⑤ Commit ③：启动即结算旧版 atelierdraft_v1_store——逐条比对，缺的补进数据库、
  // 只有镜像每条都能在库里找到且一致才删旧键；冲突/失败都保留旧键。不阻塞建壳。
  try { atlMirrorSettle(); } catch (e) { opfErr("atlMirrorSettle", e); }
  // ✦ 入口很轻（一个悬浮按钮 + 一点拖拽样式），先挂上，用户才有点开的地方
  try { launcher(); } catch (e) { opfErr("launcher", e); }
  // 上次是开着面板关的页面 → 这次启动就把壳补回来（否则等首次点 ✦）
  var wantOpen = false;
  try { wantOpen = !!getSettings().visible; } catch (e) { wantOpen = false; }
  if (wantOpen) { try { await opfHeavyBoot(); } catch (e) { opfErr("heavy boot", e); } }
  opfLog("loaded. context ready:", !!getCtx(), "| shell:", !!getEl("opf-shell"));
}
// 重活：建壳 + 各页恢复 + 手机覆盖层。只跑一次，重复调用拿同一个 promise。
function opfHeavyBoot(){
  if (__opfHeavyPromise) return __opfHeavyPromise;
  __opfHeavyStarted = true;
  __opfHeavyPromise = (async function () {
    try { buildPanel(); } catch (e) { opfErr("buildPanel", e); }
    try { renderRunButtons(); } catch (e) { opfErr("renderRunButtons", e); }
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
    opfLog("heavy boot done.");
    return true;
  })();
  return __opfHeavyPromise;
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
