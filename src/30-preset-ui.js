//@module 30-preset-ui — ① 开局预设：页面 UI + 分步管线 + 每步精修 + 重新汇总
// v2.0-B1：旧页内联样式已全部迁出（控件小件进 03b、兜底进 08-legacy-bridge），本文件不再注入任何 CSS。
var OPF_HTML = "<div id=\"opf-body\"><header class=\"opf-hero\"><div class=\"opf-hero-title-wrap\"><span class=\"opf-hero-num\">01</span><div><h1 class=\"opf-hero-title\">开局预设工坊</h1><div class=\"opf-hero-sub\" id=\"opf-hero-sub\">PHASE 01 / 06 · 创作技能</div><div id=\"opf-meta\"></div></div></div><div class=\"opf-hero-tools\"><button type=\"button\" class=\"opf-btn\" id=\"opf-btn-save\" title=\"导出 .preset.json\"><span>导出 .preset.json</span></button><button type=\"button\" class=\"opf-btn\" id=\"opf-btn-copy\" title=\"复制当前预设 JSON\"><span>复制预设 JSON</span></button></div></header><div class=\"opf-track\" id=\"opf-track\"><button type=\"button\" class=\"opf-node\" data-phase=\"skill\"><span class=\"opf-node-k\">01</span><span class=\"opf-node-v\">技能</span></button><button type=\"button\" class=\"opf-node\" data-phase=\"equip\"><span class=\"opf-node-k\">02</span><span class=\"opf-node-v\">装备</span></button><button type=\"button\" class=\"opf-node\" data-phase=\"item\"><span class=\"opf-node-k\">03</span><span class=\"opf-node-v\">道具</span></button><button type=\"button\" class=\"opf-node\" data-phase=\"asset\"><span class=\"opf-node-k\">04</span><span class=\"opf-node-v\">资产</span></button><button type=\"button\" class=\"opf-node\" data-phase=\"background\"><span class=\"opf-node-k\">05</span><span class=\"opf-node-v\">背景</span></button><button type=\"button\" class=\"opf-node\" data-phase=\"final\"><span class=\"opf-node-k\">06</span><span class=\"opf-node-v\">汇总</span></button></div><details class=\"opf-cassette\" id=\"opf-cassette\"><summary><span class=\"opf-cassette-title\"><span class=\"opf-cassette-arrow\">▶</span> 高阶设定与守卫规则</span><span class=\"opf-chips\" id=\"opf-cassette-chips\"></span></summary><div class=\"opf-cassette-body\" id=\"opf-cassette-body\"><section class=\"opf-card opf-card-qs\" id=\"opf-qs-card\"></section><section class=\"opf-card\" id=\"opf-story-card\"></section><section class=\"opf-card\" id=\"opf-import-card\"><div class=\"opf-card-hd\"><span class=\"opf-card-no\">01</span><span class=\"opf-card-t\">导入与注入</span><span class=\"opf-card-sub\">角色卡 · 世界书 · 注入上限 · 名称</span></div><div class=\"opf-opts\"><label class=\"opf-opt\"><input type=\"checkbox\" id=\"opf-ck-card\"> 带角色卡</label><label class=\"opf-opt\"><input type=\"checkbox\" id=\"opf-ck-world\"> 带世界书</label><label class=\"opf-opt\"><input type=\"checkbox\" id=\"opf-ck-const\"> 仅常驻</label><label class=\"opf-opt\">注入上限<input type=\"number\" id=\"opf-cap\" class=\"opf-num\" min=\"2000\" max=\"200000\" step=\"1000\"></label><label class=\"opf-opt\">名称<input id=\"opf-pname\" value=\"【自定义开局】\" title=\"开局预设名称（导出 name 字段与文件名）\"></label></div></section><section class=\"opf-card\" id=\"opf-option-card\"><div class=\"opf-card-hd\"><span class=\"opf-card-no\">02</span><span class=\"opf-card-t\">生成选项</span><span class=\"opf-card-sub\">快出 · 导出 · 世界书来源</span></div><div class=\"opf-opts\"><label class=\"opf-opt\"><input type=\"checkbox\" id=\"opf-ck-quick\"> 快出模式(单次)</label><label class=\"opf-opt\"><input type=\"checkbox\" id=\"opf-ck-meta\"> 导出含文件元数据</label><button class=\"opf-step-act\" id=\"opf-wload\" type=\"button\">导入世界书文件</button><button class=\"opf-step-act\" id=\"opf-wclear\" type=\"button\">清世界书</button></div></section><section class=\"opf-card\" id=\"opf-inject-card\"></section></div></details><div class=\"opf-asymmetric\"><div class=\"opf-sheet\" id=\"opf-worksheet\"><div class=\"opf-ribbon\" id=\"opf-step-ribbon\">STEP 01 // 技能</div><div class=\"opf-ribbon-meta\" id=\"opf-step-meta\">创作技能 · 单段精修</div><textarea id=\"opf-demand\" class=\"opf-textarea\" placeholder=\"例如：给一位从迷雾森林走出、想在瓦伦蒂亚城谋生的流浪剑士配齐开局（1级、偏好近战、带一只契约伙伴……）\"></textarea><div id=\"opf-actions\" class=\"opf-actions\"><button class=\"opf-cta\" id=\"opf-btn-run\" type=\"button\">▶ 生成初稿</button><button class=\"opf-btn\" id=\"opf-btn-quick\" type=\"button\"><span>⚡ 快速初稿</span></button></div><div id=\"opf-steps\" class=\"opf-steps\"></div></div><div class=\"opf-sheet is-secondary\" id=\"opf-json-sheet\"><div class=\"opf-ribbon\">LIVE // 预设 JSON</div><div class=\"opf-ribbon-meta\">READONLY · 实时同步</div><pre id=\"opf-json-out\" class=\"opf-code\">尚未生成</pre></div></div></div>";

// v2.0-B1：样式已全部迁到 src/styles/*.css（无层拼接），由 40-shell 的 opfInjectStyles() 统一注入。
// 注意：启动阶段（99-boot:17）就要调用它——✦ 悬浮入口挂在 #opf-shell 之外，如果等建壳才注入 CSS，
// 用户看到的是一个没有 position:fixed 的裸 ✦ 文本，等于「唤起按钮消失」。所以这里必须转调而不是空实现。
function injectStyle(){
  try {
    if (typeof opfInjectStyles === "function") opfInjectStyles();
    else opfErr("injectStyle", new Error("opfInjectStyles 未定义"));
  } catch (err) { opfErr("injectStyle", err); }
}
// ✦ 入口的「保命样式」：定位/尺寸/层级/显隐全部内联在元素上，不依赖 OPF_STYLES_CSS
// 是否注入成功。手机端出现过样式表缺失时入口退化成零尺寸裸文本的事故，内联后即使
// 外部 CSS 完全没挂上，入口依旧是个固定在右下角、44x44、点得开面板的徽章。
// 皮肤颜色只走 CSS 变量（带简约版默认值兜底），换肤仍由 08-legacy-bridge 的主题块接管。
var OPF_LAUNCHER_CSS = "position:fixed;z-index:2147483000;display:inline-flex;align-items:center;justify-content:center;" +
  "width:44px;height:44px;min-width:44px;max-width:44px;min-height:44px;max-height:44px;" +
  "padding:0;margin:0;box-sizing:border-box;line-height:1;font-size:19px;cursor:pointer;user-select:none;top:42vh;top:42dvh;right:8px;bottom:auto;left:auto;touch-action:none;" +
  "background:var(--opf-la-bg,linear-gradient(160deg,#2b2f38 0%,#191b21 100%));" +
  "color:var(--opf-la-fg,#e6d19e);border:var(--opf-la-border,1px solid rgba(208,184,130,0.55));" +
  "border-radius:var(--opf-la-radius,12px);box-shadow:var(--opf-la-shadow,inset 0 1px 0 rgba(255,246,222,0.16),inset 0 0 0 3px rgba(18,19,23,0.72),0 6px 18px rgba(0,0,0,0.48));" +
  "transition:transform 160ms cubic-bezier(0.18,0.92,0.24,1),box-shadow 160ms ease,background 160ms ease,color 160ms ease,border-color 160ms ease;";
// 真实可视视口尺寸：优先 visualViewport（手机上含动态工具栏收缩后的高度），回退 innerWidth/innerHeight。
// 定位一律基于它算正像素 top——宿主给 <html> 加 transform 后 fixed 的包含块高度会塌成 0，
// 此时任何 bottom/百分比定位都会被甩到屏外，只有绝对像素 top 安全。
function opfViewportSize() {
  var vv = typeof window !== "undefined" ? window.visualViewport : null;
  var w = (vv && vv.width) || (typeof window !== "undefined" && window.innerWidth) || 800;
  var h = (vv && vv.height) || (typeof window !== "undefined" && window.innerHeight) || 600;
  return { w: Math.round(w), h: Math.round(h) };
}
// 默认位：right 留窄边距，top 用视口实高算正像素（手机取 42% 高度，桌面取距底 26px）。
// 全程不写 bottom，避免 0 高度包含块把按钮倒扣成负 top。
function opfApplyDefaultPos(b) {
  if (!b) return;
  var vp = opfViewportSize();
  var mobile = false;
  try {
    var q = (typeof OPF_MOBILE_MEDIA === "string" && OPF_MOBILE_MEDIA) ? OPF_MOBILE_MEDIA : "(max-width:820px)";
    mobile = !!(window.matchMedia && window.matchMedia(q).matches);
  } catch (e) { mobile = vp.w <= 820; }
  var h = b.offsetHeight || 44;
  b.style.left = "auto";
  b.style.bottom = "auto";
  b.style.right = mobile ? "8px" : "22px";
  b.style.top = (mobile ? Math.round(vp.h * 0.42) : Math.max(8, vp.h - h - 26)) + "px";
}
function launcher(){
  if (!getEl("opf-launcher")) {
    var b = document.createElement("div");
    b.id = "opf-launcher";
    b.title = EXT_TITLE;
    b.style.cssText = OPF_LAUNCHER_CSS;
    b.addEventListener("click", function (e) {
      if (b._suppressClick) { b._suppressClick = false; return; }  // 拖动刚结束，吞掉这次误触
      togglePanel();
    });
    var dot = document.createElement("span");
    // 角标同样内联保命定位，颜色留给主题变量
    dot.style.cssText = "position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;margin:0;pointer-events:none;background:var(--opf-la-dot,#d0b882);box-shadow:0 0 0 1.5px rgba(10,12,16,0.75);";
    b.appendChild(document.createTextNode("✦"));
    b.appendChild(dot);
    // 皮肤跟着主题走。入口在 #opf-shell 之外，拿不到 shell 的 .opf-theme-* 类，
    // 只能把主题值写到自己的 data-theme 上（CSS 里有四套 [data-theme] 皮肤）。
    try { b.setAttribute("data-theme", (typeof opfThemeKey === "function") ? opfThemeKey() : "frost"); } catch (err) {}
    // 兜底：DOMContentLoaded 之前 body 可能还不存在，退到 documentElement，别让入口整颗丢掉
    (document.body || document.documentElement).appendChild(b);
    // 先给正像素默认位（不依赖外部 CSS 计算），拖拽存档随后由 makeLauncherDraggable 覆盖
    try { opfApplyDefaultPos(b); } catch (err) { opfErr("launcher default pos", err); }
    try { makeLauncherDraggable(b); } catch (err) { opfErr("launcher draggable", err); }
    try { opfLauncherGuard(); } catch (err) { opfErr("launcher guard", err); }
    opfLog("launcher mounted");
  }
  return getEl("opf-launcher");
}
// 把「上次拖到的位置」应用到入口上。单独成函数是因为入口现在可能在 ctx/store 就绪前就挂上，
// 那时 getSettings() 还是内存默认值，等真实设置可用后要再刷一次坐标。
// 越界只夹紧显示坐标、绝不删档：切窄屏后存档仍在，退回宽屏能恢复原坐标。返回是否命中存档。
function launcherApplySavedPos(b){
  if (!b) return false;
  var s = getSettings();
  if (typeof s.lx === "number" && typeof s.ly === "number" && isFinite(s.lx) && isFinite(s.ly)) {
    var vp = opfViewportSize();
    var w0 = b.offsetWidth || 44, h0 = b.offsetHeight || 44;
    b.style.right = "auto";
    b.style.bottom = "auto";
    b.style.left = clamp(Math.round(s.lx), 0, Math.max(0, vp.w - w0)) + "px";
    b.style.top = clamp(Math.round(s.ly), 0, Math.max(0, vp.h - h0)) + "px";
    return true;
  }
  return false;
}
// 让侧边 ✦ 悬浮入口可拖动（拖动后记住位置；纯点击仍用于开关面板）
function makeLauncherDraggable(b){
  if (!b) return;
  launcherApplySavedPos(b);
  var sx = 0, sy = 0, ox = 0, oy = 0, drag = false, moved = false;
  b.addEventListener("pointerdown", function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    drag = true; moved = false;
    sx = e.clientX; sy = e.clientY;
    var r = b.getBoundingClientRect();
    ox = r.left; oy = r.top;
    b.style.right = "auto";               // 从 right 定位切到 left 定位
    b.style.bottom = "auto";              // bottom 必须一起清，否则 top 与 bottom 同时对拉
    b.style.left = Math.round(r.left) + "px";
    b.style.top = Math.round(r.top) + "px";
    b.classList.add("dragging");
    if (b.setPointerCapture) { try { b.setPointerCapture(e.pointerId); } catch (err) {} }
  });
  b.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    var vp = opfViewportSize();
    var w = b.offsetWidth || 44, h = b.offsetHeight || 44;
    b.style.left = clamp(ox + dx, 0, Math.max(0, vp.w - w)) + "px";
    b.style.top = clamp(oy + dy, 0, Math.max(0, vp.h - h)) + "px";
  });
  function endDrag() {
    if (!drag) return;
    drag = false;
    b.classList.remove("dragging");
    var r = b.getBoundingClientRect();
    // 重新取一次：入口可能在 ctx 就绪前就挂上了，闭包里早先拿到的可能还是内存降级对象
    var s = getSettings();
    s.lx = Math.round(r.left);
    s.ly = Math.round(r.top);
    saveSettings();
    if (moved) {
      b._suppressClick = true;            // 拖动后紧随的 click 应被吞掉
      setTimeout(function () { b._suppressClick = false; }, 400);
    }
  }
  b.addEventListener("pointerup", endDrag);
  b.addEventListener("pointercancel", endDrag);
  // 视口变化（旋转/折叠/手机工具栏伸缩）：先尝试按存档夹紧（窄屏夹紧、宽屏自动恢复原坐标），
  // 没有存档才回默认位。visualViewport 比 window.resize 更贴近手机真实可视区域，一并监听。
  function clampLauncherOnResize() {
    var restored = false;
    try { restored = launcherApplySavedPos(b); } catch (e) { restored = false; }
    if (!restored) opfApplyDefaultPos(b);
  }
  window.addEventListener("resize", clampLauncherOnResize);
  try { if (window.visualViewport && window.visualViewport.addEventListener) window.visualViewport.addEventListener("resize", clampLauncherOnResize); } catch (e) {}
}
// ✦ 入口运行时自愈守卫。手机端（Termux + 移动浏览器）反复出现「入口整个不见」，
// 桌面无法复现，静态排查也排除了定位/CSS/语法问题。这里不再赌单一根因，
// 对四种已知失败形态统一兜底，任何一种触发都自行修复并留 [OPF] 日志：
//   1) 节点不在 DOM 里（挂载失败/被宿主清掉）        → 重新 launcher() 挂回 body
//   2) v2 样式表缺失或被清空（入口退化成裸文本/零尺寸）→ 重新 injectStyle()
//   3) 残留 display:none（showPanel 建壳失败后没人恢复）→ 面板确认没开就还原显示
//   4) 盒子整体跑出视口或零尺寸（小屏上的坐标残留）    → 连续两次确认后拉回 CSS 默认位
function opfLauncherGuardCheck(){
  if (typeof document === "undefined") return;
  // 1+2：样式与节点先行
  try { if (typeof opfStylesReady === "function" && !opfStylesReady()) { injectStyle(); } } catch (e) { opfErr("guard injectStyle", e); }
  var b = getEl("opf-launcher");
  if (!b || !b.parentNode) {
    try { launcher(); } catch (e) { opfErr("guard remount", e); }
    b = getEl("opf-launcher");
    if (b) opfLog("launcher guard: remounted");
  }
  if (!b) return;
  // 3：面板没开却被藏着——正常开壳时 settings.visible=true 且壳无 hidden 类
  var open = false;
  try { open = !!getSettings().visible; } catch (e) {}
  var shell = getEl("opf-shell");
  var shellOpen = !!(shell && shell.classList && shell.classList.contains("opf-shell-hidden") === false);
  if (b.style && b.style.display === "none" && !open && !shellOpen) {
    b.style.display = "";
    opfLog("launcher guard: cleared orphan display:none");
  }
  if (b.style && b.style.display === "none") { opfLauncherGuardCheck._badRect = 0; return; }
  // 4：越界/零尺寸。偶发布局抖动会给出一次零矩形，要求连续两次才动坐标。
  // 拉回只动显示坐标：先按存档夹紧，没存档才回默认位，绝不写 null 清掉用户拖拽坐标。
  var r = { width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
  try { r = b.getBoundingClientRect() || r; } catch (e) {}
  var vw = (typeof window !== "undefined" && window.innerWidth) || 0;
  var vh = (typeof window !== "undefined" && window.innerHeight) || 0;
  var bad = !!(vw && vh) && (r.width === 0 || r.height === 0 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh);
  if (bad) {
    opfLauncherGuardCheck._badRect = (opfLauncherGuardCheck._badRect || 0) + 1;
    if (opfLauncherGuardCheck._badRect >= 2) {
      var restored = false;
      try { restored = launcherApplySavedPos(b); } catch (e) { restored = false; }
      if (!restored) { try { opfApplyDefaultPos(b); } catch (e2) { opfErr("guard default pos", e2); } }
      opfLog("launcher guard: pulled back into viewport", JSON.stringify(r));
      opfLauncherGuardCheck._badRect = 0;
    }
  } else { opfLauncherGuardCheck._badRect = 0; }
}
function opfLauncherGuard(){
  if (typeof window === "undefined" || opfLauncherGuard._on) return;
  opfLauncherGuard._on = true;
  // 启动后 15 秒内密集巡五轮（覆盖 ctx/store/建壳链的异步失败），之后 30 秒一轮长保。
  // unref：常驻定时器不能拖住 Node 测例进程退出（浏览器无 unref 时忽略）。
  [300, 1200, 3000, 8000, 15000].forEach(function (t){
    var h = setTimeout(function(){ try { opfLauncherGuardCheck(); } catch (e) { opfErr("guard tick", e); } }, t);
    if (h && typeof h.unref === "function") h.unref();
  });
  var iv = setInterval(function (){ try { opfLauncherGuardCheck(); } catch (e) { opfErr("guard interval", e); } }, 30000);
  if (iv && typeof iv.unref === "function") iv.unref();
}
function showPanel(){
  // 惰性启动：壳还没建就先把重活跑掉（建壳/恢复草稿/手机样式），跑完再开
  if (!getEl("opf-shell")) {
    try {
      var p = opfHeavyBoot();
      if (p && typeof p.then === "function") p.then(function(){ try { showPanel(); } catch (e) { opfErr("showPanel retry", e); } }, function (e) { opfErr("opfHeavyBoot", e); });
    } catch (e) { opfErr("opfHeavyBoot", e); }
    return;
  }
  var shell = getEl("opf-shell"); var s = getSettings(); if (!shell) return; shell.classList.remove("opf-shell-hidden"); document.body.classList.add("opf-shell-open"); launcher().style.display = "none"; s.visible = true; saveSettings(); switchPage(s.activePage || "preset", true);
}
function hidePanel(){ var shell = getEl("opf-shell"); var s = getSettings(); if (!shell) return; shell.classList.add("opf-shell-hidden"); document.body.classList.remove("opf-shell-open"); launcher().style.display = "flex"; s.visible = false; saveSettings(); }
function togglePanel(){ var s = getSettings(); if (s.visible) hidePanel(); else showPanel(); }
function placePanelInView(){ /* 全屏壳：无需定位，保留空实现兼容旧调用 */ }
function keepPanelInView(){ /* 全屏壳：无需视口修正 */ }

function buildPanel(){ if (getEl("opf-shell")) return; buildShell(); }

function bindPanel(root){
  // ① 页 v2.0-B1：A 母版联动（track / hero tools / cassette chips）
  try { opfBindTrack(); opfRenderCassetteChips(); opfInstallCassetteSync(); } catch (e) { opfErr('preset A shell', e); }
  // ① 页不再有自己的标题栏/关闭按钮：标题与「✕」都由全屏壳提供（原本会看到两个关闭按钮）。
  root.querySelector("#opf-btn-run").addEventListener("click", function(){ runFlow(false); });
  root.querySelector("#opf-btn-quick").addEventListener("click", function(){ runFlow(true); });
  root.querySelector("#opf-btn-save").addEventListener("click", downloadPreset);
  root.querySelector("#opf-btn-copy").addEventListener("click", copyPreset);
  root.querySelector("#opf-ck-card").addEventListener("change", syncFromControl);
  root.querySelector("#opf-ck-world").addEventListener("change", syncFromControl);
  root.querySelector("#opf-ck-const").addEventListener("change", syncFromControl);
  root.querySelector("#opf-ck-quick").addEventListener("change", syncFromControl);
  root.querySelector("#opf-ck-meta").addEventListener("change", syncFromControl);
  root.querySelector("#opf-cap").addEventListener("change", syncFromControl);
  root.querySelector("#opf-pname").addEventListener("change", syncFromControl);
  var fi = document.createElement("input"); fi.type = "file"; fi.accept = ".json,application/json"; ST.fileInput = fi;
  fi.addEventListener("change", function(){ var f = fi.files && fi.files[0]; if (!f) return; loadWorldFromFile(f).then(function(res){ var ok = applyWorldResult(res); renderMetaStatus(); if (!ok) return; toast("世界书已从文件载入：" + (res.fileName || "")); try { switchPage("world"); } catch (e) {} }).catch(function(e){ toast("世界书文件解析失败：" + (e && e.message ? e.message : e), "error"); }); fi.value = ""; });
  root.querySelector("#opf-wload").addEventListener("click", function(){ fi.click(); });
  root.querySelector("#opf-wclear").addEventListener("click", function(){ clearWorldbook(); });
  window.addEventListener("resize", keepPanelInView);
}

function syncFromControl(){
  var s = getSettings();
  s.includeCard = getEl("opf-ck-card").checked;
  s.includeWorld = getEl("opf-ck-world").checked;
  s.worldConstantOnly = getEl("opf-ck-const").checked;
  s.quickMode = getEl("opf-ck-quick").checked;
  s.metaMode = getEl("opf-ck-meta").checked ? "full" : "core";
  var cap = parseInt(getEl("opf-cap").value, 10);
  s.capChars = isNaN(cap) ? 30000 : clamp(cap, 2000, 200000);
  s.lastName = getEl("opf-pname").value;
  saveSettings(); renderMetaStatus();
}
function syncFromSettings(){
  var s = getSettings();
  getEl("opf-ck-card").checked = !!s.includeCard;
  getEl("opf-ck-world").checked = !!s.includeWorld;
  getEl("opf-ck-const").checked = !!s.worldConstantOnly;
  getEl("opf-ck-quick").checked = !!s.quickMode;
  getEl("opf-ck-meta").checked = s.metaMode !== "core";
  getEl("opf-cap").value = s.capChars;
  if (s.lastName) getEl("opf-pname").value = s.lastName;
  renderMetaStatus();
  renderTxStatus();
}

function makeDraggable(handle, root){
  var s = getSettings();
  var sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
  handle.addEventListener("pointerdown", function(e){ if (e.target.closest && e.target.closest("button")) return; drag = true; sx = e.clientX; sy = e.clientY; var r = root.getBoundingClientRect(); ox = r.left; oy = r.top; if (handle.setPointerCapture) handle.setPointerCapture(e.pointerId); if (e.preventDefault) e.preventDefault(); });
  handle.addEventListener("pointermove", function(e){ if (!drag) return; var nx = clamp(ox + e.clientX - sx, 0, Math.max(0, window.innerWidth - 120)); var ny = clamp(oy + e.clientY - sy, 0, Math.max(0, window.innerHeight - 60)); root.style.left = nx + "px"; root.style.top = ny + "px"; });
  function endDrag(){ if (!drag) return; drag = false; var r = root.getBoundingClientRect(); s.x = Math.round(r.left); s.y = Math.round(r.top); saveSettings(); }
  handle.addEventListener("pointerup", endDrag); handle.addEventListener("pointercancel", endDrag);
}

function renderSteps(){
  var box = getEl("opf-steps"); if (!box) return; box.textContent = "";
  PHASES.forEach(function (p, i) {
    var row = document.createElement("div"); row.className = "opf-step"; row.setAttribute("data-st", "wait"); row.id = "opf-ph-" + p.id;
    var head = document.createElement("div"); head.className = "opf-step-head";
    var idx = document.createElement("span"); idx.className = "opf-idx"; idx.textContent = String(i + 1);
    var dot = document.createElement("span"); dot.className = "opf-dot"; dot.textContent = "·";
    var ttl = document.createElement("span"); ttl.className = "opf-step-title"; ttl.textContent = p.title;
    var sub = document.createElement("span"); sub.className = "opf-step-sub"; sub.textContent = p.short;
    var btn = document.createElement("button"); btn.className = "opf-step-act"; btn.type = "button";
    btn.textContent = p.key === "final" ? "重汇总" : "重跑该步及后续";
    btn.title = p.key === "final" ? "基于各步当前内容重新生成汇总 JSON" : "从本步重跑到最后（覆盖后续修改）";
    btn.addEventListener("click", function (ev) { ev.stopPropagation(); if (ST.running) { toast("请先停止当前流程"); return; } runFrom(p.id); });
    head.appendChild(idx); head.appendChild(dot); head.appendChild(ttl); head.appendChild(sub); head.appendChild(btn);
    head.addEventListener("click", function(){ row.classList.toggle("open"); });
    row.appendChild(head);
    var body = document.createElement("div"); body.className = "opf-step-body";
    var pre = document.createElement("pre"); pre.textContent = "（内容显示在这里，点击标题展开/收起）"; body.appendChild(pre);
    ST.elPre = ST.elPre || {}; ST.elPre[p.id] = pre;
    row.appendChild(body);
    if (p.key !== "final") {
      var ref = document.createElement("div"); ref.className = "opf-step-ref";
      var tag = document.createElement("span"); tag.className = "opf-ref-tag"; tag.id = "opf-ref-tag-" + p.id; tag.textContent = "先跑出本步后可精修";
      var chips = document.createElement("div"); chips.id = "opf-ref-chips-" + p.id;
      var r1 = document.createElement("div"); r1.className = "opf-step-ref-row";
      var inp = document.createElement("input"); inp.type = "text"; inp.className = "opf-ref-input"; inp.id = "opf-ref-input-" + p.id; inp.placeholder = "输入本步精修方向…"; inp.disabled = true;
      var doB = document.createElement("button"); doB.type = "button"; doB.className = "opf-step-act opf-ref-do"; doB.textContent = "按方向精修本步"; doB.disabled = true;
      var sug = document.createElement("button"); sug.type = "button"; sug.className = "opf-step-act opf-ref-sug"; sug.textContent = "该步建议"; sug.disabled = true;
      doB.addEventListener("click", function (ev) { ev.stopPropagation(); refinePhase(p.id, inp.value); });
      sug.addEventListener("click", function (ev) { ev.stopPropagation(); suggestPhaseDirections(p.id); });
      r1.appendChild(inp); r1.appendChild(doB); r1.appendChild(sug);
      ref.appendChild(tag); ref.appendChild(chips); ref.appendChild(r1);
      row.appendChild(ref);
    }
    box.appendChild(row);
    if (ST.results[p.id]) { pre.textContent = ST.results[p.id]; setPhase(p.id, "ok"); enablePhaseRefine(p.id); }
  });
  opfBindTrack();
  opfSyncTrack();
}// ============================================================================
// v2.0-B1 A 母版骨架：hero / 六段 track / cassette chips / 左纸面 ribbon 联动
// 只做界面同步，不动生成管线；renderSteps 末尾与 setPhase 包装一起调这里。
// ============================================================================
var OPF_TRACK_PHASE = 'skill';          // 轨道当前选中的段
function opfPhaseById(pid) {
  for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === pid) return PHASES[i];
  return PHASES[0];
}
function opfPhaseIndex(pid) {
  for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === pid) return i;
  return 0;
}
function opfPhaseNo(pid) {
  var n = opfPhaseIndex(pid) + 1;
  return (n < 10 ? '0' : '') + n;
}
function opfPhaseDone(pid) {
  try {
    if (pid === 'final') return !!(ST.finalJson || ST.results.final);
    return ST.status[pid] === 'ok' || !!ST.results[pid];
  } catch (e) { return false; }
}
function opfRunningPhase() {
  try {
    for (var i = 0; i < PHASES.length; i++) if (ST.status[PHASES[i].id] === 'run') return PHASES[i].id;
  } catch (e) {}
  return '';
}
function opfSetText(id, text) {
  var el = (typeof getEl === 'function') ? getEl(id) : null;
  if (el) el.textContent = text;
}
function opfSetBtnLabel(el, text) {
  if (!el) return;
  var sp = null;
  try { sp = (el.querySelector && el.querySelector('span')) || null; } catch (e) { sp = null; }
  if (sp) sp.textContent = text; else el.textContent = text;
}
function opfTrackButtons() {
  var box = (typeof getEl === 'function') ? getEl('opf-track') : null;
  if (!box || !box.children) return [];
  var out = [];
  for (var i = 0; i < box.children.length; i++) {
    var b = box.children[i];
    if (!b || !b.classList || !b.getAttribute) continue;
    var pid = b.getAttribute('data-phase');
    if (pid) out.push({ el: b, phase: pid });
  }
  return out;
}
function opfSyncPhaseHeader(pid) {
  var p = opfPhaseById(pid);
  opfSetText('opf-hero-sub', 'PHASE ' + opfPhaseNo(pid) + ' / 06 · ' + p.title);
  opfSetText('opf-step-ribbon', 'STEP ' + opfPhaseNo(pid) + ' // ' + p.short);
  opfSetText('opf-step-meta', pid === 'final' ? '汇总输出 · 重新汇总生成预设 JSON' : (p.title + ' · 单段精修'));
}
function opfSyncTrack() {
  var cur = opfRunningPhase() || OPF_TRACK_PHASE;
  var nodes = opfTrackButtons();
  for (var i = 0; i < nodes.length; i++) {
    var active = nodes[i].phase === cur;
    nodes[i].el.classList.toggle('is-active', active);
    nodes[i].el.classList.toggle('is-done', !active && opfPhaseDone(nodes[i].phase));
  }
  opfSyncPhaseHeader(cur);
}
function opfSelectPhase(pid, scroll) {
  OPF_TRACK_PHASE = pid;
  opfSyncTrack();
  var row = (typeof getEl === 'function') ? getEl('opf-ph-' + pid) : null;
  if (!row) return;
  try { if (row.classList) row.classList.add('open'); } catch (e) {}
  if (scroll && typeof row.scrollIntoView === 'function') {
    try { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { try { row.scrollIntoView(); } catch (e2) {} }
  }
}
function opfBindTrack() {
  var nodes = opfTrackButtons();
  for (var i = 0; i < nodes.length; i++) {
    (function (n) {
      if (n.el.__opfTrackBound) return;
      n.el.__opfTrackBound = 1;
      n.el.addEventListener('click', function () { opfSelectPhase(n.phase, true); });
    })(nodes[i]);
  }
}
function opfCassetteChip(label) {
  var c = document.createElement('span'); c.className = 'opf-chip';
  var s = document.createElement('span'); s.textContent = label; c.appendChild(s);
  return c;
}
// cassette summary 的实时 chips：基调 / 自备锁定 / 合规自检 / 快速开局 / 交火
function opfRenderCassetteChips() {
  var box = (typeof getEl === 'function') ? getEl('opf-cassette-chips') : null;
  if (!box) return;
  box.textContent = '';
  var s = getSettings();
  function add(label) { box.appendChild(opfCassetteChip(label)); }
  try {
    var tone = (typeof storyToneOf === 'function') ? storyToneOf(s.storyTone) : null;
    var type = (typeof storyTypeOf === 'function') ? storyTypeOf(s.storyType) : null;
    add('基调 ' + (tone ? tone.name : '默认') + (type ? ' · ' + type.name : ''));
  } catch (e) { add('基调 —'); }
  try {
    var total = 0;
    if (typeof LIB_GROUPS !== 'undefined' && typeof libInjectCount === 'function') {
      LIB_GROUPS.forEach(function (g) { total += libInjectCount(g.key); });
    }
    add('自备锁定 ' + total + ' 条');
  } catch (e) { add('自备锁定 —'); }
  add('合规自检 ' + (s.autoCompliance ? 'ON' : 'OFF'));
  add('快速开局 ' + (s.quickStart ? '已启用' : '关'));
  try { add(ST.lkReport ? '交火报告 已生成' : '交火未跑'); } catch (e) { add('交火未跑'); }
}
// 包装别人的渲染函数：跑完顺手刷新 chips（不用定时器）。只在 buildShell 的 bindPanel 里装。
// 用直接赋值而不是 globalThis[name]：构建产物在酒馆里可能按 ES module 加载，模块顶层声明不在 globalThis 上；
// 直接赋值对「整包一个模块」和「分块经典脚本」两种加载方式都成立。
function opfWrapAfter(fn, after) {
  var w = function () { try { return fn.apply(this, arguments); } finally { try { after(); } catch (e) {} } };
  w.__opfCassetteWrap = 1;
  return w;
}
function opfInstallCassetteSync() {
  try {
    if (typeof renderMetaStatus === 'function' && !renderMetaStatus.__opfCassetteWrap) renderMetaStatus = opfWrapAfter(renderMetaStatus, opfRenderCassetteChips);
    if (typeof libRenderInjectCard === 'function' && !libRenderInjectCard.__opfCassetteWrap) libRenderInjectCard = opfWrapAfter(libRenderInjectCard, opfRenderCassetteChips);
    if (typeof storyRender === 'function' && !storyRender.__opfCassetteWrap) storyRender = opfWrapAfter(storyRender, opfRenderCassetteChips);
    if (typeof qsRender === 'function' && !qsRender.__opfCassetteWrap) qsRender = opfWrapAfter(qsRender, opfRenderCassetteChips);
    if (typeof renderResum === 'function' && !renderResum.__opfCassetteWrap) renderResum = opfWrapAfter(renderResum, opfRenderCassetteChips);
  } catch (e) { opfErr('cassette sync', e); }
}
// setPhase 包装：状态变化后同步轨道/当前段标题（生成中 active 跟着正在跑的段）
(function opfInstallPhaseSync() {
  try {
    if (typeof setPhase !== 'function' || setPhase.__opfTrackSync) return;
    var raw = setPhase;
    var wrapped = function (pid, st) {
      var r = raw.apply(this, arguments);
      try {
        if (st === 'run') OPF_TRACK_PHASE = pid;
        opfSyncTrack();
      } catch (e) { opfErr('setPhase sync', e); }
      return r;
    };
    wrapped.__opfTrackSync = 1;
    setPhase = wrapped;
  } catch (e) { opfErr('setPhase wrap', e); }
})();

function renderMetaStatus(){
  var el = getEl("opf-meta"); if (!el) return;
  el.textContent = "";
  function add(label, cls){ var sp = document.createElement("span"); sp.className = "tag " + (cls || ""); sp.textContent = label; el.appendChild(sp); }
  var c = getCtx();
  var charName = "—";
  try { if (c && c.characters && c.characterId != null && c.characters[c.characterId]) charName = c.characters[c.characterId].name || "?"; } catch (e) {}
  add("角色: " + charName);
  var s = getSettings();
  add("角色卡: " + (s.includeCard ? "自动读取" : "关闭"));
  if (s.includeWorld) {
    var wlab = ""; var wcls = "";
    if (ST.worldSource === "st") { wlab = "世界书: 酒馆激活(" + ST.worldInfo.length + "字)"; wcls = "ok"; }
    else if (String(ST.worldSource).indexOf("file") === 0) { wlab = "世界书: 文件(" + ST.worldInfo.length + "字)"; wcls = "ok"; }
    else { wlab = "世界书: 未载入(可导入文件)"; }
    add(wlab, wcls);
  } else { add("世界书: 关闭"); }
  add("主API: " + (c && typeof c.generateRaw === "function" ? "就绪" : "未就绪(检查版本)"), c && typeof c.generateRaw === "function" ? "ok" : "err");
  try { opfRenderCassetteChips(); } catch (e) { opfErr('cassette chips', e); }
}

function renderRunButtons(){
  var run = getEl("opf-btn-run"); var qk = getEl("opf-btn-quick"); var la = getEl("opf-launcher");
  // 运行时「生成」按钮**不禁用**，而是变成「停止生成」——原来的停止分支因为按钮被 disabled 成了死代码
  if (run) {
    run.disabled = false;
    opfSetBtnLabel(run, ST.running ? (ST.stopReq ? "■ 停止中…" : "■ 停止生成") : "▶ 生成初稿");
    run.title = ST.running ? "点一下立即停止：中止在途请求，后面的分段不再继续" : "";
  }
  if (qk) { qk.disabled = !!ST.running; if (!ST.running) opfSetBtnLabel(qk, "⚡ 快速初稿"); }
  if (la) { if (ST.running) la.classList.add("running"); else la.classList.remove("running"); }
  var cRun = getEl("opf-char-run"); var cLink = getEl("opf-char-link"); var cFin = getEl("opf-char-final");
  if (cRun) {
    cRun.disabled = false;
    cRun.textContent = ST.running ? (ST.stopReq ? "■ 停止中…" : "■ 停止生成") : "▶ 分段初稿";
    cRun.title = ST.running ? "点一下立即停止：中止在途请求，后面的分段不再继续" : "";
  }
  if (cLink) cLink.disabled = !!ST.running;
  if (cFin) cFin.disabled = !!ST.running;
  CHAR_SEGS.forEach(function (s) { charSetSegUi(s.id, ST.char && ST.char.status[s.id] || "wait"); });
  destSetAllButtons();
  rxSetButtons();
}

function runFlow(quick){
  if (ST.running) { stopGeneration(); return; }   // 按钮这时显示「停止生成」，点它就是停
  var s = getSettings();
  var prev = s.quickMode;
  s.quickMode = !!quick;
  var p = runAll();
  if (p && typeof p.then === "function") { p.finally(function(){ s.quickMode = prev; saveSettings(); renderRunButtons(); }); }
  renderRunButtons();
}

async function runFrom(pid){
  if (ST.running) return;
  var start = -1;
  for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === pid) { start = i; break; }
  if (start < 0) return;
  if (start === 0) { renderSteps(); await runAll(); return; }
  var task = opfNewTask('runFrom');
  ST._freshDraft = (start === 0);
  ST.finalJson = null; ST.finalText = "";      // 从中间重跑后旧汇总已经过期，不能留在导出/复制里
  try { renderJsonOut(null, []); } catch (e) {}
  dirsReset();
  try {
    ST.userName = currentUserName();
    // 角色卡 / 世界书上下文：runFrom 以前完全不重建，刷新后重跑会按空世界观写
    var s = getSettings();
    try { ST.contextText = s.includeCard ? collectCardText() : (ST.contextText || ""); } catch (e) { opfErr('runFrom context', e); }
    if (s.includeWorld && ST.worldSource === 'none') {
      try { var wr = await loadWorldFromST(); applyWorldResult(wr); } catch (e) { opfErr('runFrom world', e); }
    }
    var msgs = sxPresetMessages();
    for (var k = 0; k < start; k++) {
      var ph = PHASES[k];
      var had = ST.results[ph.id];
      if (!had) { toast("前面步骤尚未完成，请先用「生成初稿」", "warning"); opfFinishTask(task); renderRunButtons(); return; }
      sxTurn(phasePrompt(ph), '按上面的阶段要求，完成「' + ph.title + '」这一栏。若该栏确实没有合适内容，回复“无”。').forEach(function (m) { msgs.push(m); });
      msgs.push({ role: "assistant", content: had });
    }
    ST.msgs = msgs;
    for (var j = start; j < PHASES.length; j++) {
      if (isStop()) break;
      await runOne(PHASES[j]);
      if (PHASES[j].id === "final") handleModelReply(ST.results.final);
      await waitTick();
    }
    if (isStop()) toast("已停止");
  } catch (e) { toast("生成出错：" + (e && e.message ? e.message : e), "error"); }
  finally { opfFinishTask(task); renderRunButtons(); }
}

function renderJsonOut(obj, warns){
  var pre = getEl("opf-json-out"); if (!pre) return;
  warns = warns || [];
  if (!obj) { pre.textContent = "（暂无可用 JSON）" + (warns.length ? "\n" + warns.map(function(w){ return "⚠ " + w.msg; }).join("\n") : ""); pre.className = "opf-code warn"; return; }
  // 面板上显示「导出后会得到的 JSON」：克隆一份，去掉上一轮注入标记、并进当前勾选，
  // 但不改 ST.finalJson 本身（标记要留着，下次合并才知道清掉哪些）。
  var disp = obj;
  try {
    if (typeof libDeep === 'function') disp = libDeep(obj) || obj;
    if (typeof libStripInjected === 'function') libStripInjected(disp);
    if (typeof libMergeIntoPreset === 'function') libMergeIntoPreset(disp);
    if (typeof libStripPresetMarkers === 'function') libStripPresetMarkers(disp);
  } catch (e) { opfErr('renderJsonOut locked', e); disp = obj; }
  var txt = JSON.stringify(disp, null, 2);
  if (warns.length) txt += "\n\n—— 校验提示 ——\n" + warns.map(function(w){ return "⚠ " + w.msg; }).join("\n");
  pre.textContent = txt;
  pre.className = "opf-code" + (warns.length ? " warn" : "");
}

// ============ 工作流 v2：分步精修（每步自己的精修框）+ 最后重新汇总 ============
var WORLD_RULES = "依据世界书《角色生成》《角色辅助指导》与 装备/道具/技能/资产 之书等条目提炼，生成与精修一律遵守：\n1) 属性 = 天赋基础 + 层级固定 + 等级额外。天赋档位 talentLevel 五选一、中文名一字不差：平庸(20点/耗1转生点)、普通(22/100)、出众(25/200)、卓越(28/300)、天纵奇才(30/114514，正常抽点付不起)；basePoints 每项0-6，五维总和必须=该档点数（20/22/25/28/30）；等级额外 = Lv-1 点（attributePoints）；层级点 = 生命层级(一~七)-1，只结算面板不写表。\n2) 玩家开局最高等级固定10级，只会处于 第一层级_普通(Lv.1-4)/第二层级_中坚(Lv.5-8)/第三层级_精英(Lv.9-12)，层级点 +0/+1/+2；五维单值不得超过所在层级极值（一≤8、二≤10、三≤12），单项逻辑上限20（仅第七层级可达），禁止极端加点。\n3) 开局等级由需求与背景决定（1-10），要符合人设，不要为堆属性乱定级；实力获取/成长经历须在背景中说得通。\n4) 品级严格七等：普通/优良/稀有/史诗/传说/神话 + 唯一（唯一仅表唯一性/出处特殊/不可量产，不代表强度更高）；词条上限按品质：普通1/优良2/稀有2/史诗3/传说3/神话3；自定义条目按品级消耗点数（普通5-30、优良20-60、稀有35-100、史诗80-200、传说150-400、神话300-1000、唯一666），资产另有一套区间：普通100-180、优良180-350、稀有350-700、史诗700-1300、传说1300-2200、神话2200-3000、唯一666；FP 即 reincarnationPoints（不设上限，够付甚至宽裕即可：至少 20000，条目多/资产贵就几万；天赋与全部条目都从它扣）。\n5) 技能分攻击技(消耗[攻击]，造成即时伤害)与动作技(消耗[动作]，禁止即时伤害与威力，用于治疗/控制/增益/减益/功能，可含DoT)；威力仅攻击技必填、动作技禁用；核心功能“伤害”仅攻击技可用；技能标签必须齐三样——关联属性(力量/敏捷/体质/智力/精神)、目标类型(单体/范围:X/自身/环境)、核心功能(伤害/治疗/控制/增益/减益/功能)；消耗字段只给主动技，被动技不写 consume；装备不增减持有者属性，标签写「攻击: N」「防御: N」「防御(部位): N」；装备/道具/技能/资产条目须符合对应“之书”的格式与世界观惯例。\n6) 资产写全：类型/标签/总空间/结算/描述/位置/内部资产（名称/品质/标签/数量/效果/描述/总占用空间），数量与空间必须自洽；金额统一用 Z 计价（如“资产估价: 数值Z 当地货币名”），收益率参考《经济价格指南》资产结算基准。\n7) 伙伴(契约)字段写全：lifeLevel/race/identity/career/personality/like/app/cloth/equip/attributes(strength…mind)/stairway/isContract/affinity/comment/backgroundInfo(≥200字)/skills；没有契约伙伴则 partners=[]。\n8) background.description 为开局剧情（≥500字），须与角色等级、身份、资产、伙伴互相咬合。\n9) 品级英文唯一命名（导出字段用英文）：普通=common、优良=uncommon、稀有=rare、史诗=epic、传说=legendary、神话=mythic、唯一=only；JSON 的 rarity / 资产内部资产的 品质 字段只能出现这七个英文之一。\n10) 写法约束：资源上限不按百分比写，改成固定值（如「HP 上限 +500」）；概率写 d20 阈值；史诗/传说/神话/唯一至少一条「微弱要素/微弱权能/微弱法则」词条且有实际效果；金额统一用 Z 计价（不要写 G）；自定义条目带 isCustom: true、资产带 _隐藏: false；character 不再写 name（姓名取酒馆人设名）。";

function dirsReset(){
  ST.dirsSuggested = false; ST.refineCount = 0; ST.dirty = false; ST.modified = {};
  renderDirsStatus("生成初稿后：可在每一步下方单独输入/生成该步的精修方向，只改自己那一步；都改完后再点“⟳ 重新汇总”生成新版 JSON。");
  renderResum();
}
function renderDirsStatus(msg){
  var el = getEl("opf-dir-status"); if (!el) return; el.textContent = msg || "";
}
function draftReadyHint(){
  if (!ST._freshDraft) return;
  renderDirsStatus("✓ 初稿完成。各步下方已出现精修框：可输入方向或点“该步建议”生成方向，只改对应一步；全部改完后点“⟳ 重新汇总”。");
  renderResum();
}
function markDirty(pid){
  ST.modified[pid] = true; ST.dirty = true;
  var tag = getEl("opf-ref-tag-" + pid);
  if (tag) { tag.textContent = "✦ 本步已修改"; tag.className = "opf-ref-tag dirty"; }
  renderDirsStatus("分步修改完成：点下方“⟳ 重新汇总”基于最新各步内容重建 P6 汇总 JSON。");
  renderResum();
}
function markSummarized(){
  if (!ST.dirty) { renderResum(); return; }
  ST.dirty = false; ST.modified = {};
  renderDirsStatus("✓ 已重新汇总。如再改某一步，记得再次点“⟳ 重新汇总”。");
  renderResum();
}
function renderResum(){
  var b = getEl("opf-resum");
  if (!b) return;
  // 快出模式只产出 final 一栏，没有分步结果可汇总：按钮置灰并说明原因，别让人点了只得到一句死路提示
  var quickOnly = !!ST.quickDraft && !ST.results.skill && !ST.results.equip;
  var can = !quickOnly && (!!ST.finalJson || (ST.msgs && ST.msgs.length > 0));
  b.disabled = !can;
  b.title = quickOnly ? "快出模式没有分步内容，无法重新汇总；请取消「快出模式(单次)」后重新生成" : "";
  opfSetBtnLabel(b, quickOnly ? "⟳ 重新汇总（快出模式不可用）" : (ST.dirty ? "⟳ 重新汇总（有分步修改）" : "⟳ 重新汇总"));
}
function phaseRow(pid){ return getEl("opf-ph-" + pid); }
function enablePhaseRefine(pid){
  var row = phaseRow(pid); if (!row) return;
  var has = !!ST.results[pid];
  var inp = row.querySelector(".opf-ref-input");
  var b1 = row.querySelector(".opf-ref-do");
  var b2 = row.querySelector(".opf-ref-sug");
  if (inp) inp.disabled = !has;
  if (b1) b1.disabled = !has;
  if (b2) b2.disabled = !has;
  var tag = row.querySelector(".opf-ref-tag");
  if (tag && !ST.modified[pid]) tag.textContent = has ? "可精修本步" : "先跑出本步后可精修";
}
async function refinePhase(pid, direction){
  if (ST.running) { toast("已有任务进行中（单线程），请稍候"); return; }
  var phase = null, idx = -1;
  for (var i = 0; i < PHASES.length; i++) { if (PHASES[i].id === pid) { phase = PHASES[i]; idx = i; break; } }
  if (!phase || phase.key === "final") return;
  if (!ST.results[pid]) { toast("该步还没有可精修的内容，请先“生成初稿”", "warning"); return; }
  var dir = (direction || "").trim();
  if (!dir) dir = "整体打磨：修正设定漏洞、提升与角色/背景的契合度与文笔，条目数量与格式保持不变。";
  var task = opfNewTask('refinePhase'); setPhase(pid, "run"); renderRunButtons();
  try {
    var s = getSettings();
    try { ST.contextText = s.includeCard ? collectCardText() : (ST.contextText || ""); } catch (e) { opfErr('refine context', e); }
    if (s.includeWorld && ST.worldSource === 'none') {
      try { var wr = await loadWorldFromST(); applyWorldResult(wr); } catch (e) { opfErr('refine world', e); }
    }
    var msgs = sxPresetMessages();
    for (var k = 0; k < idx; k++) {
      var pp = PHASES[k];
      if (ST.results[pp.id]) {
        msgs.push({ role: "assistant", content: ST.results[pp.id] });
      }
    }
    var nl = String.fromCharCode(10);
    var refineTask = phasePrompt(phase) + nl + nl + "【本步精修指令】" + nl + "方向：" + dir + nl + nl + "[世界规则·创作限制]" + nl + WORLD_RULES + nl + nl + "要求：只输出【" + phase.title + "】这一栏的修订内容（沿用本步的书条目格式与数量，可增删但要有理由），不要改动其它栏目，也不要输出整份 JSON。**方向里点名要改或要删的条目/字段必须真的改掉、删掉**——不许把旧条目留在原位而把新条目接在后面（叠加＝没改）；除本次方向点名的部分外，其余保持原样。若确实无需修改，原样输出“无”。";
    sxTurn(refineTask, '按上面的任务与方向，只修订「' + phase.title + '」这一栏。').forEach(function (m) { msgs.push(m); });
    var resp = await callModel(msgs);
    // 落地守门：模型回「无」或明显不是正文时，绝不覆盖原有栏目
    var g = opfSegApplyGuard(ST.results[pid], resp, phase.title, function () { return false; });
    if (g.action !== "write") {
      setPhase(pid, "ok");
      toast(g.reason === "blocked" ? ("本步精修被拦下：" + (g.note || "内容偏短或丢结构") + "（原文已保留）") : "模型认为无需修改，本栏保持原样", g.reason === "blocked" ? "warning" : "info");
      return;
    }
    resp = g.text;
    ST.results[pid] = resp;
    if (ST.elPre && ST.elPre[pid]) ST.elPre[pid].textContent = (resp || "").slice(0, 4000) + ((resp && resp.length > 4000) ? " ……(截断显示)" : "");
    setPhase(pid, "ok"); enablePhaseRefine(pid);
    markDirty(pid);
    toast("已按方向修改【" + phase.title + "】，记得重新汇总");
  } catch (e) {
    setPhase(pid, "err");
    toast("精修本步出错：" + (e && e.message ? e.message : e), "error");
  } finally { opfFinishTask(task); renderRunButtons(); }
}
async function suggestPhaseDirections(pid){
  if (ST.running) { toast("已有任务进行中（单线程），请稍候"); return; }
  var phase = null;
  for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === pid) { phase = PHASES[i]; break; }
  if (!phase || !ST.results[pid]) { toast("该步还没有可参考的内容，请先“生成初稿”", "warning"); return; }
  var chipBox = getEl("opf-ref-chips-" + pid); if (!chipBox) return;
  var cur = String(ST.results[pid]).slice(0, 3500);
  var demand = (getEl("opf-demand") && getEl("opf-demand").value.trim()) || "(未填写)";
  var nl = String.fromCharCode(10);
  var askTask = "请针对【" + phase.title + "】这一栏的现有内容，结合开局需求给出 2-3 条只针对本栏的修改方向。每条一行、≤50字、去掉编号外多余的话、直接可点；必须符合世界规则限制。\n[世界规则·创作限制]\n" + WORLD_RULES;
  var askUser = "[开局需求]\n" + demand + "\n[本栏现有内容]\n" + cur;
  var msgs = sxMessages(buildSystemContent() + '\n\n' + buildWorkNote() + '\n\n' + askTask, askUser);
  var task = opfNewTask('suggestPhaseDirections'); renderRunButtons();
  try {
    var resp = await callModel(msgs);
    var list = [];
    String(resp).split(/\r?\n/).forEach(function (ln) {
      var t = String(ln).replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, "").trim();
      if (t && t.length >= 4 && t.length <= 70 && list.indexOf(t) < 0) list.push(t);
    });
    if (!list.length) list = ["调整条目数量/品级分布", "让效果与标签更贴人设", "补足背景与描述文笔"];
    renderPhaseChips(pid, list.slice(0, 3));
  } catch (e) {
    toast("该步建议生成失败：" + (e && e.message ? e.message : e), "error");
  } finally { opfFinishTask(task); renderRunButtons(); }
}
function renderPhaseChips(pid, list){
  var box = getEl("opf-ref-chips-" + pid); if (!box) return;
  box.textContent = "";
  list.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "opf-dir-chip";
    b.textContent = "▶ " + t;
    b.addEventListener("click", function(){ refinePhase(pid, t); });
    box.appendChild(b);
  });
}
function addWorkflowUI(root){
  if (!root || getEl("opf-resum")) return;
  var stepsSec = root.querySelector("#opf-steps");
  var sec = document.createElement("div"); sec.className = "opf-sec";
  var lab = document.createElement("div"); lab.className = "opf-sec-label"; lab.textContent = "分步精修 → 重新汇总";
  var dim = document.createElement("div"); dim.id = "opf-dir-status"; dim.className = "opf-dim";
  var row = document.createElement("div"); row.id = "opf-resum-row";
  var go = document.createElement("button"); go.type = "button"; go.className = "opf-btn ghost"; go.id = "opf-resum"; go.disabled = true;
  var goSp = document.createElement("span"); goSp.textContent = "⟳ 重新汇总"; go.appendChild(goSp);
  row.appendChild(go);
  sec.appendChild(lab); sec.appendChild(dim); sec.appendChild(row);
  // v2.0-B1：精修区留在左纸面里（steps 之后、actions 之前），不要挂到 .opf-asymmetric 外层
  if (stepsSec && stepsSec.parentNode) stepsSec.parentNode.insertBefore(sec, stepsSec.nextSibling);
  else if (root) root.appendChild(sec);
  go.addEventListener("click", function(){ runFrom("final"); });
  dirsReset();
}
