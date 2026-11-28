//@module 96-mobile — 布局模式引擎（自动/手机/桌面）+ 手机端外壳接线（v2.0-A）
// ============================================================================
// 手机版式的视觉规则已迁到 src/styles/07-mobile.css（含 #opf-shell.opf-layout-mobile /
// .opf-layout-desktop 强制规则，零 !important、全在 @layer opf-mobile 内）。
// 本文件不再注入任何 CSS，只保留行为：
//   · OPF_MOBILE_MEDIA / opfLayoutMode / opfLayoutIsMobile
//   · opfApplyLayoutMode：给 shell 挂布局类；递归钻进 <style id=NS+"_css_v2"> 的
//     @layer opf-mobile 块，把 @media 的 mediaText 改成 all / not all（强制模式）；
//   · opfLayoutPickRender / opfInstallLayoutUI：设置页「界面布局」选择器
//   · opfBindViewportBottom / opfInstallMobileToolbar / opfInstallMobileExport /
//     opfInstallBuildTag / injectMobileCSS（接线入口，保留旧名字给 99-boot）
// 锚点已适配 v2.0-A DOM（不再依赖 .opf-ph / 顶栏 / 导航抽屉）。
// ============================================================================
// 手机版式的判定真源：窄屏，或「粗指针 + 宽屏矮高」（横屏手机/小平板）。
// 与 src/styles/07-mobile.css 的 @media 断点保持一致（820px）。
var OPF_MOBILE_MEDIA = "(max-width:820px),(pointer:coarse) and (max-width:1024px) and (max-height:480px)";

// ---------------- 布局模式（自动 / 手机 / 桌面） ----------------
var OPF_LAYOUT_MODES = [
  { id: "auto", label: "自动（跟随屏幕）", hint: "窄屏或横屏粗指针设备自动用手机版式" },
  { id: "mobile", label: "手机", hint: "任何屏幕都强制手机版式（单列 + 底部 rail）" },
  { id: "desktop", label: "桌面", hint: "任何屏幕都强制桌面版式" }
];
function opfLayoutMode() {
  try {
    var s = getSettings();
    var m = s && s.uiLayout;
    return (m === "mobile" || m === "desktop") ? m : "auto";
  } catch (e) { return "auto"; }
}
function opfLayoutIsMobile() {
  var m = opfLayoutMode();
  if (m === "mobile") return true;
  if (m === "desktop") return false;
  try { return !!(typeof window !== "undefined" && window.matchMedia && window.matchMedia(OPF_MOBILE_MEDIA).matches); }
  catch (e) { return false; }
}
// 递归遍历样式表规则，进入 @layer 块；fn(rule, layerName)
function opfWalkCssRules(list, layer, fn) {
  if (!list) return;
  for (var i = 0; i < list.length; i++) {
    var rule = list[i];
    if (!rule) continue;
    var next = layer;
    try {
      // CSSLayerBlockRule：有 name（层名）+ cssRules
      if (rule.cssRules && typeof rule.name === "string" && /^opf-/.test(rule.name)) next = rule.name;
    } catch (e) {}
    try { if (rule.media && typeof rule.media.mediaText === "string") fn(rule, next); } catch (e) {}
    try { if (rule.cssRules && rule.cssRules.length) opfWalkCssRules(rule.cssRules, next, fn); } catch (e) {}
  }
}
function opfLayoutStyleEl() {
  try { return getEl(NS + "_css_v2"); } catch (e) { return null; }
}
function opfApplyLayoutMode() {
  var mode = opfLayoutMode();
  var sh = getEl("opf-shell");
  var mobile = opfLayoutIsMobile();
  if (sh && sh.classList) {
    sh.classList.toggle("opf-force-mobile", mode === "mobile");
    sh.classList.toggle("opf-force-desktop", mode === "desktop");
    // 新样式（07-mobile.css）用这两个类承载强制模式
    sh.classList.toggle("opf-layout-mobile", mobile);
    sh.classList.toggle("opf-layout-desktop", !mobile);
  }
  // 只改 @layer opf-mobile 里的 @media（380px 窄机细调那块保持纯宽度，不受模式影响）
  // 注：手机版 .opf-canvas 的 height:auto/min-height:0 由 src/styles/07-mobile.css 提供，这里不再内联兜底。
  var rules = [];
  try {
    var st = opfLayoutStyleEl();
    if (st && st.sheet) rules = st.sheet.cssRules || [];
  } catch (e) { rules = []; }
  opfWalkCssRules(rules, "", function (rule, layer) {
    if (layer !== "opf-mobile") return;
    var text = "";
    try { text = rule.media && rule.media.mediaText || ""; } catch (e) { return; }
    if (!text) return;
    if (!rule.__opfOrig) {
      if (text.indexOf("380px") >= 0) return;
      if (text.indexOf("820px") < 0 && text.indexOf("720px") < 0 && text.indexOf("pointer:coarse") < 0) return;
      try { rule.__opfOrig = text; } catch (e) { return; }
    }
    try {
      if (mode === "mobile") rule.media.mediaText = "all";
      else if (mode === "desktop") rule.media.mediaText = "not all";
      else rule.media.mediaText = rule.__opfOrig;
    } catch (e) { opfErr("layout media", e); }
  });
  try { opfBuildTagSync(); } catch (e) {}
  try { if (typeof opfInstallMobileToolbar === "function") opfInstallMobileToolbar(); } catch (e) {}
}
function opfLayoutPickRender() {
  var box = getEl("opf-layout-pick");
  if (!box) return;
  box.textContent = "";
  var cur = opfLayoutMode();
  for (var i = 0; i < OPF_LAYOUT_MODES.length; i++) {
    (function (m) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "opf-theme-chip" + (cur === m.id ? " on" : "");
      b.textContent = m.label;
      b.title = m.hint;
      b.setAttribute("aria-pressed", cur === m.id ? "true" : "false");
      b.addEventListener("click", function () {
        try { var s = getSettings(); s.uiLayout = m.id; saveSettings(); } catch (e) { opfErr("layout save", e); }
        opfApplyLayoutMode();
        opfLayoutPickRender();
      });
      box.appendChild(b);
    })(OPF_LAYOUT_MODES[i]);
  }
}
function opfInstallLayoutUI() {
  var wrap = document.querySelector("#opf-page-settings .opf-char-wrap");
  if (!wrap) return;
  var box = getEl("opf-ui-layout");
  if (!box) {
    box = document.createElement("div");
    box.className = "opf-shx-cfg";
    box.id = "opf-ui-layout";
    var lbl = document.createElement("div");
    lbl.className = "opf-sec-label";
    lbl.textContent = "界面布局";
    box.appendChild(lbl);
    var pick = document.createElement("div");
    pick.className = "opf-theme-pick";
    pick.id = "opf-layout-pick";
    box.appendChild(pick);
    // 插在「界面风格」块之后；字号块（40-shell 注入）此时也挂在 style 块后面，保持风格→布局→字号
    var theme = getEl("opf-ui-theme");
    if (theme && theme.parentNode === wrap) {
      if (theme.nextSibling) wrap.insertBefore(box, theme.nextSibling);
      else wrap.appendChild(box);
    } else {
      wrap.insertBefore(box, wrap.firstChild);
    }
  }
  opfLayoutPickRender();
}

// ---------------- 手机端：可视区底部变量 ----------------
function opfBindViewportBottom() {
  if (typeof window === "undefined") return;
  var root = document.documentElement;
  function apply() {
    var gap = 0;
    try {
      var vv = window.visualViewport;
      if (vv) gap = Math.round(window.innerHeight - (vv.height + vv.offsetTop));
    } catch (e) { gap = 0; }
    if (!isFinite(gap) || gap < 0) gap = 0;
    if (gap > 240) gap = 240;
    try { root.style.setProperty("--opf-vv-bottom", gap + "px"); } catch (e) {}
  }
  apply();
  try {
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", apply);
      window.visualViewport.addEventListener("scroll", apply);
    }
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", function () { setTimeout(apply, 120); });
  } catch (e) { opfErr("viewport bottom", e); }
}

// ---------------- 手机端：操作条搬进内容流顶部（不再依赖 .opf-ph） ----------------
// v2.0-A DOM：.opf-canvas 是滚动容器，#opf-page-preset > #opf-root > (#opf-body, #opf-actions)。
// 手机版式把 #opf-actions 提到页面最前（canvas 滚动时跟随内容），桌面版式放回 #opf-root 末尾。
function opfInstallMobileToolbar() {
  var actions = getEl("opf-actions");
  var page = getEl("opf-page-preset");
  if (!actions || !page) return;
  // v2.0-B1：① 页已改成 A 母版，主操作条常驻左纸面，不再搬到页首
  try { if (page.querySelector && page.querySelector(".opf-track")) return; } catch (e) {}
  var mobile = opfLayoutIsMobile();
  if (!opfInstallMobileToolbar._bound && typeof window !== "undefined") {
    opfInstallMobileToolbar._bound = true;
    var reflow = function () { try { opfInstallMobileToolbar(); } catch (e) {} };
    window.addEventListener("resize", reflow);
    window.addEventListener("orientationchange", function () { setTimeout(reflow, 150); });
  }
  if (!actions.__opfHome) {
    actions.__opfHome = { parent: actions.parentNode, next: actions.nextSibling };
  }
  if (mobile) {
    // 新外壳没有 .opf-ph：锚到 #opf-root / 页面第一个子节点，放到页面顶部
    var anchor = page.querySelector("#opf-root") || page.firstElementChild;
    if (anchor && anchor.parentNode === page) {
      if (anchor.previousSibling !== actions) page.insertBefore(actions, anchor);
    } else if (actions.parentNode !== page) {
      page.insertBefore(actions, page.firstChild);
    }
  } else if (actions.__opfHome && actions.__opfHome.parent) {
    if (actions.parentNode !== actions.__opfHome.parent || actions.nextSibling !== actions.__opfHome.next) {
      actions.__opfHome.parent.insertBefore(actions, actions.__opfHome.next);
    }
  }
}

// 手机端顶部兜底导出：底栏被浏览器工具栏/刘海挡住时也点得到
function opfInstallMobileExport() {
  try {
    var out = document.querySelector("#opf-page-preset #opf-json-out");
    var outBox = out && out.parentNode;
    if (outBox && !getEl("opf-m-export2")) {
      var b2 = document.createElement("button");
      b2.type = "button";
      b2.id = "opf-m-export2";
      b2.className = "opf-m-export";
      b2.textContent = "⬇ 导出 .preset.json";
      b2.addEventListener("click", function () {
        try { if (typeof downloadPreset === "function") { downloadPreset(); return; } } catch (e) {}
        var save = getEl("opf-btn-save");
        if (save) save.click();
      });
      outBox.appendChild(b2);
    }
  } catch (e) { opfErr("mobile export", e); }
}
// 设置页版本标记：一眼确认加载的是哪一版、哪种版式
function opfBuildTagSync() {
  var d = getEl("opf-build-tag");
  if (!d) return;
  var mode = opfLayoutMode();
  var layout = opfLayoutIsMobile() ? "手机版式" : "桌面版式";
  var modeTxt = mode === "auto" ? "自动" : (mode === "mobile" ? "强制手机" : "强制桌面");
  d.textContent = "版本 v" + (typeof OPF_VERSION !== "undefined" ? OPF_VERSION : "?") + " · " + layout + " · " + modeTxt;
}
function opfInstallBuildTag() {
  var wrap = document.querySelector("#opf-page-settings .opf-char-wrap");
  if (!wrap || getEl("opf-build-tag")) return;
  var d = document.createElement("div");
  d.id = "opf-build-tag";
  d.className = "opf-build-tag";
  wrap.appendChild(d);
  opfBuildTagSync();
}

// ---------------- 接线入口（99-boot 在 buildShell 之后调用；不再注入 CSS） ----------------
function injectMobileCSS() {
  try { opfApplyLayoutMode(); } catch (e) { opfErr("layout mode", e); }
  try { opfBindViewportBottom(); } catch (e) { opfErr("viewport bottom", e); }
  try { opfInstallMobileToolbar(); } catch (e) { opfErr("mobile toolbar", e); }
  try { opfInstallMobileExport(); } catch (e) { opfErr("mobile export", e); }
  try { opfInstallBuildTag(); } catch (e) { opfErr("build tag", e); }
  try { opfInstallLayoutUI(); } catch (e) { opfErr("layout ui", e); }
  // 自动模式下跟随视口变化重算布局类（防抖，不做高频轮询）
  if (!injectMobileCSS._bound && typeof window !== "undefined") {
    injectMobileCSS._bound = true;
    var t = null;
    window.addEventListener("resize", function () {
      clearTimeout(t);
      t = setTimeout(function () { try { opfApplyLayoutMode(); } catch (e) {} }, 160);
    });
  }
}
