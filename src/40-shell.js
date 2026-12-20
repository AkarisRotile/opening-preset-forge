//@module 40-shell — 分页外壳（PAGE_DEFS/建壳/切页）+ HUD + 本地缓存
// ============================================================================
// v2.0-A 舞台外壳（与 tools/ui-preview/v2-persona-demo.html 同构）：
//   #opf-shell.opf-theme-<主题>
//     .opf-backdrop > .opf-motif + .opf-bg-word（切页更新英文大字）
//     .opf-hud > API 胶囊 + WB 预算胶囊 + 三主题按钮 + 字号调节 + 收起/关闭
//     .opf-stage > aside.opf-rail(.opf-emblem + nav.opf-menu + #opf-projlist)
//                 + main.opf-canvas(#opf-subbar + #opf-pages)
// 视觉规则全部由构建期常量 OPF_STYLES_CSS 提供（src/styles/*.css，注入 <style id=NS+"_css_v2">）；
// 本文件只负责 DOM / 切页 / HUD 数据，不再注入任何业务 CSS。
// ============================================================================
// 页 id → 显示名。**不带页码圆圈**（用户反馈圆圈数字不好看）。
var PAGE_DEFS = [
  { id: "preset", label: "开局预设" },
  { id: "library", label: "自备开局" },
  { id: "world",  label: "世界书" },
  { id: "stw",    label: "酒馆世界书" },
  { id: "char",   label: "二创角色" },
  { id: "destiny",label: "命定系统" },
  { id: "regex",  label: "正则工坊" },
  { id: "shixian",label: "与始弦聊天" },
  { id: "refine", label: "核心精修" },
  { id: "atelier",label: "造物工坊" },
  { id: "settings", label: "设置" }
];
// 切页时 .opf-bg-word 显示的英文大字（demo 同构）
var PAGE_WORDS = {
  preset: "PROLOGUE", library: "LIBRARY", world: "WORLD", stw: "WORLDBOOK", char: "CHARACTER",
  destiny: "DESTINY", regex: "REGEX", shixian: "SHIXIAN", refine: "REFINE", atelier: "ATELIER",
  settings: "SETTINGS"
};
// rail 命令编号（纯装饰，取 demo 的数字感觉）
var PAGE_NUMS = {
  preset: "01", library: "02", char: "03", destiny: "04",
  refine: "04.2", regex: "04.3", atelier: "05", shixian: "06",
  stw: "07", world: "08", settings: "09"
};
// 带工程草稿的三条创作流水线（工程列表按它判断"当前页能不能建草稿"）
var CREATE_TYPES = [
  { id: "preset",  label: "开局预设" },
  { id: "char",    label: "二创角色" },
  { id: "destiny", label: "命定系统" }
];
function isCreateType(id) { for (var i = 0; i < CREATE_TYPES.length; i++) if (CREATE_TYPES[i].id === id) return true; return false; }
// 导航「领域」：**只有命定系统**需要 rail 里的父子层级——
// 父项「04 命定系统」+ 子项「04.1/04.2/04.3」收进紧随父项的 .opf-submenu。
// collapseKey 记该领域 submenu 的折叠态（DEFAULT_SETTINGS 缺键时 getSettings 自动补 false）。
var DOMAINS = [
  { nav: "destinyhub", label: "命定系统", parentNum: "04", collapseKey: "destinyMenuCollapsed",
    remember: "destinyTab", pages: ["destiny", "refine", "regex"],
    tabs: [
      { id: "destiny", label: "命定核心", num: "04.1" },
      { id: "refine", label: "核心精修", num: "04.2" },
      { id: "regex", label: "正则工坊", num: "04.3" }
    ] }
];
function domainOfPage(id) { for (var i = 0; i < DOMAINS.length; i++) if (DOMAINS[i].pages.indexOf(id) >= 0) return DOMAINS[i]; return null; }
function domainByNav(id) { for (var i = 0; i < DOMAINS.length; i++) if (DOMAINS[i].nav === id) return DOMAINS[i]; return null; }
// 导航分组。rail 里另外把领域子页（destiny/refine/regex）作为二级命令展开，
// 所以 11 个页面 id 在 .opf-menu 里都有落点（#opf-tab-<id>）。
var NAV_GROUPS = [
  { title: "创作", items: ["preset", "library", "char", "destinyhub"] },
  { title: "造物", items: ["atelier"] },
  { title: "对话", items: ["shixian"] },
  { title: "管理", items: ["stw"] },
  { title: "全局", items: ["world", "settings"] }
];
var NAV_GROUP_EN = { "创作": "MAIN", "造物": "FORGE", "对话": "DIALOG", "管理": "SYSTEM", "全局": "GLOBAL" };
// 主题键向后兼容 frost / astral / clock（设置里的值不变，只是换了展示文案）
var OPF_THEMES = [
  { id: "frost", label: "P3R 影时间", title: "P3R 影时间（霜玻璃 · 默认）" },
  { id: "astral", label: "P5R 预告信", title: "P5R 预告信（神殿几何）" },
  { id: "clock", label: "P4G 深夜电视", title: "P4G 深夜电视（古典机械）" },
  { id: "minimal", label: "简约版", title: "简约版（典雅暗灰金属 · 香槟金护眼）" }
];
// 全局字号：#opf-shell.dataset.fs = sm|md|lg|xl（DEFAULT_SETTINGS.uiFontSize 持久化）
var OPF_FONT_SIZES = [
  { id: "sm", label: "小" },
  { id: "md", label: "标准" },
  { id: "lg", label: "大" },
  { id: "xl", label: "特大" }
];
function opfThemeKey() {
  var t = "frost";
  try { t = getSettings().uiTheme || "frost"; } catch (e) {}
  for (var i = 0; i < OPF_THEMES.length; i++) if (OPF_THEMES[i].id === t) return t;
  return "frost";
}
function opfThemeMeta(id) { for (var i = 0; i < OPF_THEMES.length; i++) if (OPF_THEMES[i].id === id) return OPF_THEMES[i]; return OPF_THEMES[0]; }
function opfFontSizeKey() {
  var v = "md";
  try { v = getSettings().uiFontSize || "md"; } catch (e) {}
  for (var i = 0; i < OPF_FONT_SIZES.length; i++) if (OPF_FONT_SIZES[i].id === v) return v;
  return "md";
}
function opfFontSizeMeta(id) { for (var i = 0; i < OPF_FONT_SIZES.length; i++) if (OPF_FONT_SIZES[i].id === id) return OPF_FONT_SIZES[i]; return OPF_FONT_SIZES[1]; }
function opfEl(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
// 统一注入外置 CSS（构建期由 src/styles/*.css 生成 OPF_STYLES_CSS；单测/旧包没有就跳过）
function opfInjectStyles() {
  var id = NS + "_css_v2";
  var css = "";
  try { if (typeof OPF_STYLES_CSS === "string") css = OPF_STYLES_CSS; } catch (e) { css = ""; }
  if (!css) return false;
  var old = getEl(id);
  if (old) {
    // 已有节点但是空壳（老构建/被宿主清过）→ 重新灌内容，不要直接 return
    if (!old.textContent) old.textContent = css;
    return true;
  }
  try {
    var st = document.createElement("style"); st.id = id; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
    return true;
  } catch (e) { opfErr("shell styles", e); return false; }
}
// 样式是否已就位（✦ 入口的可见性依赖它，99-boot 用它决定要不要重试）
function opfStylesReady() {
  try { var n = getEl(NS + "_css_v2"); return !!(n && n.textContent); } catch (e) { return false; }
}

// ---------------- 主题 / 字号 ----------------
// ✦ 入口在 #opf-shell 之外，拿不到 .opf-theme-* 类，皮肤只认它自己的 data-theme。
// 换肤有三条路径（opfSkinTheme / opfShellApplyTheme / 建壳时写属性），全部走这里，
// 否则总有一条路径漏掉，按钮就停在默认皮肤上不跟着变。
function opfSyncLauncherTheme(t) {
  try {
    var k = t || opfThemeKey();
    for (var i = 0; i < OPF_THEMES.length; i++) if (OPF_THEMES[i].id === k) { var lb = getEl("opf-launcher"); if (lb) lb.setAttribute("data-theme", k); return; }
    // 非法键一律落回默认主题，别把 opf-theme-xxx 这种前缀写进属性
    var lb2 = getEl("opf-launcher"); if (lb2) lb2.setAttribute("data-theme", "frost");
  } catch (e) {}
}
function opfShellApplyTheme() {
  var t = opfThemeKey();
  opfSyncLauncherTheme(t);
  var sh = getEl("opf-shell");
  if (!sh) return;
  OPF_THEMES.forEach(function (x) { sh.classList.toggle("opf-theme-" + x.id, x.id === t); });
  try { sh.setAttribute("data-theme", t); } catch (e) {}
  try { if (typeof opfHudSyncTheme === "function") opfHudSyncTheme(); } catch (e) {}
}
function opfShellApplyFontSize(save) {
  var sh = getEl("opf-shell");
  var id = opfFontSizeKey();
  if (sh) {
    try { sh.dataset.fs = id; } catch (e) { try { sh.setAttribute("data-fs", id); } catch (e2) {} }
  }
  if (save) { try { saveSettings(); } catch (e) {} }
  try { if (typeof opfHudSyncFont === "function") opfHudSyncFont(); } catch (e) {}
  try { if (typeof opfFontPickRender === "function") opfFontPickRender(); } catch (e) {}
}
function opfSetFontSize(id, save) {
  var ok = false;
  for (var i = 0; i < OPF_FONT_SIZES.length; i++) if (OPF_FONT_SIZES[i].id === id) ok = true;
  if (!ok) return;
  try { getSettings().uiFontSize = id; } catch (e) {}
  opfShellApplyFontSize(save !== false);
}
function opfStepFontSize(dir) {
  var cur = opfFontSizeKey();
  var i = 0;
  for (var k = 0; k < OPF_FONT_SIZES.length; k++) if (OPF_FONT_SIZES[k].id === cur) i = k;
  var nx = clamp(i + (dir > 0 ? 1 : -1), 0, OPF_FONT_SIZES.length - 1);
  opfSetFontSize(OPF_FONT_SIZES[nx].id, true);
}
function opfSetTheme(id, save) {
  var ok = false;
  for (var i = 0; i < OPF_THEMES.length; i++) if (OPF_THEMES[i].id === id) ok = true;
  if (!ok) return;
  try { getSettings().uiTheme = id; } catch (e) {}
  if (save !== false) { try { saveSettings(); } catch (e) {} }
  try { if (typeof opfSkinTheme === "function") opfSkinTheme(); else opfShellApplyTheme(); } catch (e) { opfShellApplyTheme(); }
}
// 设置页「界面字号」选择器（#opf-ui-fs；风格与 #opf-ui-theme 一致）
function opfFontPickRender() {
  var pick = getEl("opf-fs-pick");
  if (!pick) return;
  pick.textContent = "";
  var cur = opfFontSizeKey();
  OPF_FONT_SIZES.forEach(function (f) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "opf-theme-chip" + (cur === f.id ? " on" : "");
    b.textContent = f.label;
    b.title = "字号：" + f.label;
    b.setAttribute("aria-pressed", cur === f.id ? "true" : "false");
    b.addEventListener("click", function () { opfSetFontSize(f.id, true); });
    pick.appendChild(b);
  });
}
function opfInstallFontSizeUI() {
  var wrap = document.querySelector("#opf-page-settings .opf-char-wrap");
  if (!wrap) return;
  var box = getEl("opf-ui-fs");
  if (!box) {
    box = document.createElement("div");
    box.className = "opf-shx-cfg";
    box.id = "opf-ui-fs";
    box.appendChild(opfEl("div", "opf-sec-label", "界面字号"));
    var pick = opfEl("div", "opf-theme-pick");
    pick.id = "opf-fs-pick";
    box.appendChild(pick);
    var theme = getEl("opf-ui-theme");
    if (theme && theme.parentNode === wrap) wrap.insertBefore(box, theme.nextSibling || null);
    else wrap.insertBefore(box, wrap.firstChild);
  }
  opfFontPickRender();
}

// ---------------- HUD：API 通道 / 世界书预算 / 主题 / 字号 / 收起关闭 ----------------
function opfFmtK(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "m";
  if (n >= 1000) return (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k";
  return String(Math.round(n));
}
function opfTransportShort() {
  var cfg = null;
  try { cfg = (typeof rxCfg === "function") ? rxCfg() : null; } catch (e) { cfg = null; }
  if (!cfg) return { label: "API 通道", model: "" };
  var label = cfg.transport === "server" ? "服务端转发" : (cfg.transport === "direct" ? "浏览器直连" : "酒馆主 API");
  var model = "";
  if (cfg.transport === "server") model = cfg.model || "";
  else if (cfg.transport === "direct") model = cfg.chatModel || cfg.model || "";
  if (!model) {
    // 酒馆主 API：跟随当前会话模型；拿不到就明确写出来源
    try {
      var c = getCtx();
      model = (c && (c.model || (c.chatCompletionSettings && (c.chatCompletionSettings.openai_model || c.chatCompletionSettings.claude_model)))) || "";
    } catch (e) { model = ""; }
    if (!model) model = "酒馆当前模型";
  }
  return { label: label, model: String(model) };
}
// 世界书上下文预算：已勾选条目正文总字数 vs settings.capChars（真实数据，不用定时器）
function opfWbBudget() {
  var cap = 30000;
  try { cap = Number(getSettings().capChars) || 30000; } catch (e) {}
  var chars = 0, n = 0, wb = null;
  try { wb = (typeof ST !== "undefined" && ST) ? ST.wb : null; } catch (e) { wb = null; }
  if (wb && wb.entries && wb.entries.length) {
    for (var i = 0; i < wb.entries.length; i++) {
      var e = wb.entries[i];
      if (!e || !e.sel) continue;
      chars += String(e.content || "").length;
      n++;
    }
  }
  var dropped = 0;
  try { dropped = Number(ST && ST.worldDropped) || 0; } catch (e2) { dropped = 0; }
  return { chars: chars, count: n, cap: cap, pct: cap > 0 ? Math.min(100, Math.round(chars / cap * 100)) : 0, over: chars > cap, dropped: dropped };
}
function opfHudRefresh() {
  var sh = getEl("opf-shell");
  if (!sh) return;
  // API 通道
  try {
    var api = getEl("opf-hud-api-text");
    if (api) {
      var tx = opfTransportShort();
      api.textContent = tx.label + (tx.model ? " · " + tx.model : "");
    }
  } catch (e) {}
  // 世界书预算
  try {
    var wb = opfWbBudget();
    var wt = getEl("opf-hud-wb-text");
    var bar = getEl("opf-hud-wb-bar");
    var card = getEl("opf-hud-wb");
    if (wt) wt.textContent = opfFmtK(wb.chars) + " / " + opfFmtK(wb.cap);
    if (bar) bar.style.width = wb.pct + "%";
    if (card) {
      var bad = wb.over || wb.dropped > 0;
      card.classList.toggle("is-over", bad);
      card.title = "世界书上下文预算：" + wb.count + " 条已勾选，" + wb.chars + " / " + wb.cap + " 字符"
        + (wb.over ? "（已超出上限）" : "")
        + (wb.dropped ? "；按优先级整条省去 " + wb.dropped + " 条" : "")
        + "；点击去世界书页";
    }
  } catch (e) {}
  opfHudSyncTheme();
  opfHudSyncFont();
}
function opfHudSyncTheme() {
  var sh = getEl("opf-shell");
  if (!sh) return;
  var t = opfThemeKey();
  var btns = document.querySelectorAll("#opf-hud-theme .opf-theme-btn");
  for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("is-active", btns[i].getAttribute("data-theme") === t);
}
function opfHudSyncFont() {
  var el = getEl("opf-hud-fs-show");
  if (!el) return;
  var m = opfFontSizeMeta(opfFontSizeKey());
  el.textContent = "字·" + m.label;
  el.title = "当前字号：" + m.label + "（点 A−/A+ 调整）";
}
function opfHudSetCollapsed(v) {
  var sh = getEl("opf-shell");
  if (!sh) return;
  var collapsed = !!v;
  sh.classList.toggle("opf-hud-collapsed", collapsed);
  var ids = ["opf-hud-api", "opf-hud-wb", "opf-hud-theme", "opf-hud-fs"];
  for (var i = 0; i < ids.length; i++) {
    var n = getEl(ids[i]);
    if (n) n.style.display = collapsed ? "none" : "";
  }
  var lab = getEl("opf-hud-toggle-label");
  if (lab) lab.textContent = collapsed ? "展开" : "收起";
  var tg = getEl("opf-hud-toggle");
  if (tg) tg.title = collapsed ? "展开 HUD" : "收起 HUD";
}
function opfHudToggle() {
  var sh = getEl("opf-shell");
  var collapsed = !!(sh && sh.classList && sh.classList.contains("opf-hud-collapsed"));
  opfHudSetCollapsed(!collapsed);
}
function opfHudCard(id, tag, title) {
  var card = opfEl("div", "opf-hud-card");
  card.id = id;
  if (title) card.title = title;
  var inner = opfEl("div", "opf-hud-inner");
  inner.appendChild(opfEl("span", "opf-hud-tag", tag));
  card.appendChild(inner);
  card.__opfInner = inner;
  return card;
}
function opfBuildHud() {
  var hud = opfEl("div", "opf-hud");
  hud.id = "opf-hud";
  // API 通道：显示实际传输 + 模型，点击去设置页
  var api = opfHudCard("opf-hud-api", "API", "生成传输 / 模型（点击去设置页）");
  var apiInner = api.__opfInner;
  var apiText = opfEl("span", "");
  apiText.id = "opf-hud-api-text";
  apiText.textContent = "读取中…";
  apiInner.appendChild(apiText);
  api.addEventListener("click", function () { try { switchPage("settings"); } catch (e) {} });
  hud.appendChild(api);
  // 世界书预算
  var wb = opfHudCard("opf-hud-wb", "WB", "世界书上下文预算");
  var wbInner = wb.__opfInner;
  var gauge = opfEl("span", "opf-gauge");
  var bar = document.createElement("i");
  bar.id = "opf-hud-wb-bar";
  bar.style.width = "0%";
  gauge.appendChild(bar);
  wbInner.appendChild(gauge);
  var wbText = opfEl("span", "");
  wbText.id = "opf-hud-wb-text";
  wbText.textContent = "0 / 30k";
  wbInner.appendChild(wbText);
  wb.addEventListener("click", function () { try { switchPage("world"); } catch (e) {} });
  hud.appendChild(wb);
  // 三主题
  var bar2 = opfEl("div", "opf-theme-bar");
  bar2.id = "opf-hud-theme";
  OPF_THEMES.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "opf-theme-btn";
    b.setAttribute("data-theme", t.id);
    b.title = t.title;
    var sp = opfEl("span", "", t.label);
    b.appendChild(sp);
    b.addEventListener("click", function () { opfSetTheme(t.id, true); });
    bar2.appendChild(b);
  });
  hud.appendChild(bar2);
  // 字号调节（A− / 当前档 / A+）
  var fsBar = opfEl("div", "opf-theme-bar");
  fsBar.id = "opf-hud-fs";
  var minus = document.createElement("button");
  minus.type = "button"; minus.className = "opf-theme-btn"; minus.id = "opf-hud-fs-minus"; minus.textContent = "A−"; minus.title = "调小全局字号";
  minus.addEventListener("click", function () { opfStepFontSize(-1); });
  var show = document.createElement("button");
  show.type = "button"; show.className = "opf-theme-btn"; show.id = "opf-hud-fs-show"; show.textContent = "字·标准";
  show.title = "点击循环切换字号";
  show.addEventListener("click", function () { opfStepFontSize(1); });
  var plus = document.createElement("button");
  plus.type = "button"; plus.className = "opf-theme-btn"; plus.id = "opf-hud-fs-plus"; plus.textContent = "A+"; plus.title = "调大全局字号";
  plus.addEventListener("click", function () { opfStepFontSize(1); });
  fsBar.appendChild(minus); fsBar.appendChild(show); fsBar.appendChild(plus);
  hud.appendChild(fsBar);
  // 收起
  var tgl = opfHudCard("opf-hud-toggle", "HUD", "收起 HUD");
  var tglInner = tgl.__opfInner;
  var tglLab = opfEl("span", "", "收起");
  tglLab.id = "opf-hud-toggle-label";
  tglInner.appendChild(tglLab);
  tgl.addEventListener("click", function () { opfHudToggle(); });
  hud.appendChild(tgl);
  // 关闭（收整个外壳）
  var close = opfHudCard("opf-shell-close", "×", "关闭");
  var closeInner = close.__opfInner;
  closeInner.appendChild(opfEl("span", "", "关闭"));
  close.addEventListener("click", function () { try { hidePanel(); } catch (e) {} });
  hud.appendChild(close);
  return hud;
}

// ---------------- 建壳 ----------------
function opfNavButton(id, label, word, num, isSub) {
  var b = document.createElement("button");
  b.type = "button";
  b.id = "opf-tab-" + id;
  b.className = "opf-cmd" + (isSub ? " is-sub" : "");
  b.setAttribute("data-view", id);
  if (word) b.setAttribute("data-word", word);
  b.title = label + (isSub ? "（命定子页）" : "");
  var n = opfEl("span", "opf-cmd-num", num || "");
  var l = opfEl("span", "opf-cmd-label", label);
  b.appendChild(n); b.appendChild(l);
  b.addEventListener("click", function () { switchPage(id); });
  return b;
}
// 领域父项（如「04 命定系统」）：本身不对应页面，点击展开 submenu 并落到默认/上次停留的子页；
// 右侧 caret 单独负责折叠/展开，stopPropagation 防止连带切页。
function opfNavParentButton(d) {
  var b = document.createElement("button");
  b.type = "button";
  b.id = "opf-tab-" + d.nav;
  b.className = "opf-cmd is-parent";
  b.setAttribute("data-view", d.nav);
  b.setAttribute("data-parent", d.nav);
  b.setAttribute("aria-expanded", "true");
  b.title = d.label;
  b.appendChild(opfEl("span", "opf-cmd-num", d.parentNum || ""));
  b.appendChild(opfEl("span", "opf-cmd-label", d.label));
  var caret = opfEl("span", "opf-cmd-caret", "\u25BE"); // ▾
  caret.setAttribute("aria-hidden", "true");
  b.appendChild(caret);
  // 点父项主体：展开 + 切到该领域默认/上次停留的子页（switchPage 内部会做 destinyhub 映射）
  b.addEventListener("click", function () { switchPage(d.nav); });
  caret.addEventListener("click", function (ev) {
    try { ev.stopPropagation(); } catch (e) {}
    opfToggleSubmenu(d.nav);
  });
  return b;
}
// 折叠/展开某领域的 .opf-submenu；折叠态写进 settings 的领域自定义键（不新增 10-base 默认项）。
function opfSetSubmenuCollapsed(navId, collapsed) {
  var d = domainByNav(navId);
  if (!d || !d.collapseKey) return;
  var box = getEl("opf-submenu-" + navId);
  var parent = getEl("opf-tab-" + navId);
  var s = getSettings();
  s[d.collapseKey] = !!collapsed;
  try { saveSettings(); } catch (e) {}
  if (box) box.classList.toggle("is-collapsed", !!collapsed);
  if (parent) {
    parent.classList.toggle("is-collapsed", !!collapsed);
    try { parent.setAttribute("aria-expanded", collapsed ? "false" : "true"); } catch (e) {}
  }
}
function opfToggleSubmenu(navId) {
  var d = domainByNav(navId);
  if (!d) return;
  var box = getEl("opf-submenu-" + navId);
  var nowCollapsed = box ? box.classList.contains("is-collapsed") : !!getSettings()[d.collapseKey];
  opfSetSubmenuCollapsed(navId, !nowCollapsed);
}
// 切页时的 rail 状态：子页只让对应 .is-sub 挂 is-active；父项只挂 is-branch-active，
// 且进入任一子页必须保证其 submenu 展开。
function opfSyncNavState(activeId) {
  var nav = getEl("opf-nav");
  if (!nav) return;
  [].forEach.call(nav.children, function (t) {
    if (!t.id || t.id.indexOf("opf-tab-") !== 0) return;
    var tid = String(t.id).replace(/^opf-tab-/, "");
    var dn = domainByNav(tid);
    if (dn) {
      var inBranch = dn.pages.indexOf(activeId) >= 0;
      t.classList.toggle("is-branch-active", inBranch);
      t.classList.toggle("is-active", false);
      t.classList.toggle("active", false);
      if (inBranch) opfSetSubmenuCollapsed(tid, false);
      return;
    }
    var on = t.id === "opf-tab-" + activeId;
    t.classList.toggle("is-active", on);
    t.classList.toggle("active", on);
    t.classList.toggle("is-branch-active", false);
  });
}
// 左侧 rail：桌面竖向滚轮 / 手机横排时把竖向滚轮映射成横向滑动。
// 只在确实能滚动时 preventDefault，避免把页面滚动锁死在 rail 上。
function opfBindRailWheel(rail) {
  if (!rail || rail.__opfWheel) return;
  rail.__opfWheel = 1;
  try {
    rail.addEventListener("wheel", function (ev) {
      var horizontal = rail.scrollWidth > rail.clientWidth + 1 && rail.scrollHeight <= rail.clientHeight + 1;
      if (horizontal) {
        var beforeX = rail.scrollLeft;
        rail.scrollLeft += (ev.deltaY || 0) + (ev.deltaX || 0);
        if (rail.scrollLeft !== beforeX) ev.preventDefault();
        return;
      }
      if (rail.scrollHeight <= rail.clientHeight + 1) return;
      var before = rail.scrollTop;
      rail.scrollTop += ev.deltaY || 0;
      if (rail.scrollTop !== before) ev.preventDefault();
    }, { passive: false });
  } catch (e) { opfErr("rail wheel", e); }
}

function buildShell(){
  if (getEl("opf-shell")) return;
  opfInjectStyles();
  var shell = document.createElement("div");
  shell.id = "opf-shell";
  shell.className = "opf-shell-hidden";
  shell.classList.add("opf-theme-" + opfThemeKey());
  try { shell.setAttribute("data-theme", opfThemeKey()); } catch (e) {}
  opfSyncLauncherTheme();   // 建壳时也补一次：入口可能早于主题应用就挂上了
  try { shell.dataset.fs = opfFontSizeKey(); } catch (e) { try { shell.setAttribute("data-fs", opfFontSizeKey()); } catch (e2) {} }

  // ---- 背景舞台：motif + 英文大字 ----
  var backdrop = opfEl("div", "opf-backdrop");
  backdrop.appendChild(opfEl("div", "opf-motif"));
  var bgWord = opfEl("div", "opf-bg-word", PAGE_WORDS[currentPage()] || "CODEX");
  bgWord.id = "opf-bg-word";
  backdrop.appendChild(bgWord);
  shell.appendChild(backdrop);

  // ---- HUD ----
  shell.appendChild(opfBuildHud());

  // ---- 舞台：左 rail + 右 canvas ----
  var stage = opfEl("div", "opf-stage");
  var rail = opfEl("aside", "opf-rail");
  var emblem = opfEl("div", "opf-emblem");
  emblem.appendChild(opfEl("span", "opf-emblem-en", "SHIXIAN CODEX // v2.0"));
  emblem.appendChild(opfEl("span", "opf-emblem-cn", "始弦的魔法大典"));
  rail.appendChild(emblem);

  var nav = document.createElement("nav");
  nav.id = "opf-nav";
  nav.className = "opf-menu";
  var byId = {}; PAGE_DEFS.forEach(function (p) { byId[p.id] = p; });
  NAV_GROUPS.forEach(function (g) {
    var en = NAV_GROUP_EN[g.title] || "";
    nav.appendChild(opfEl("div", "opf-menu-sep", (en ? en + " // " : "") + g.title));
    g.items.forEach(function (id) {
      var d = domainByNav(id);
      var p = byId[id];
      if (d) {
        // 领域：父项（04 命定系统）+ 紧随其后的 .opf-submenu 容器包住全部子项
        nav.appendChild(opfNavParentButton(d));
        var sub = document.createElement("div");
        sub.id = "opf-submenu-" + d.nav;
        sub.className = "opf-submenu";
        sub.setAttribute("data-parent", d.nav);
        if (getSettings()[d.collapseKey]) sub.classList.add("is-collapsed");
        d.tabs.forEach(function (t) {
          sub.appendChild(opfNavButton(t.id, t.label, PAGE_WORDS[t.id] || "", t.num || PAGE_NUMS[t.id], true));
        });
        nav.appendChild(sub);
        return;
      }
      var label = p ? p.label : id;
      nav.appendChild(opfNavButton(id, label, PAGE_WORDS[id] || "", PAGE_NUMS[id], false));
    });
  });
  rail.appendChild(nav);
  // 工程（草稿）列表仍挂在 rail 内（渲染逻辑在 36-projects）
  var proj = opfEl("div", "");
  proj.id = "opf-projlist";
  rail.appendChild(proj);
  opfBindRailWheel(rail);
  stage.appendChild(rail);

  var canvas = opfEl("main", "opf-canvas");
  // 命定系统页内横向子标签栏：桌面端由 CSS 隐藏（rail 已有父子 submenu），手机/窄屏保持显示。
  // 不再写内联 display，可见性全走 .is-visible 类，避免内联样式压过媒体查询。
  var subbar = opfEl("div", "");
  subbar.id = "opf-subbar";
  canvas.appendChild(subbar);
  var pages = document.createElement("div");
  pages.id = "opf-pages";
  PAGE_DEFS.forEach(function (p) {
    var d = document.createElement("div");
    d.id = "opf-page-" + p.id;
    d.className = "opf-page opf-view";
    if (p.id === "preset") {
      var root = document.createElement("div"); root.id = "opf-root"; root.className = ""; root.style.display = "flex"; root.innerHTML = OPF_HTML;
      d.appendChild(root);
    } else if (p.id === "library") {
      d.innerHTML = LIB_HTML;
    } else if (p.id === "char") {
      d.innerHTML = CHAR_HTML;
    } else if (p.id === "destiny") {
      d.innerHTML = DEST_HTML;
    } else if (p.id === "regex") {
      d.innerHTML = RX_HTML;
    } else if (p.id === "shixian") {
      d.innerHTML = SHX_HTML;
    } else if (p.id === "refine") {
      d.innerHTML = REFINE_HTML;
    } else if (p.id === "atelier") {
      d.innerHTML = ATL_HTML;
    } else if (p.id === "settings") {
      d.innerHTML = SETTINGS_HTML;
    } else if (p.id === "world") {
      /* 世界书侧栏由 buildWorldSide 挂载到本页 */
    } else if (p.id === "stw") {
      d.innerHTML = STW_HTML;
    } else {
      var hint = document.createElement("div"); hint.className = "opf-page-ph";
      hint.textContent = "（占位页）\n" + p.label + "\n\n此页留给后续功能，敬请期待。";
      d.appendChild(hint);
    }
    pages.appendChild(d);
  });
  canvas.appendChild(pages);
  stage.appendChild(canvas);
  shell.appendChild(stage);
  document.body.appendChild(shell);

  launcher();
  var root = getEl("opf-root");
  bindPanel(root);
  renderSteps(); syncFromSettings(); addWorkflowUI(root);
  try { addQuickStartUI(root); } catch (e) { opfErr("quickstart ui", e); }
  try { addStoryToneUI(root); } catch (e) { opfErr("story ui", e); }
  try { addPresetLinkageUI(root); } catch (e) { opfErr("preset linkage ui", e); }
  try { buildWorldSideButton(root); } catch (e) { opfErr("side button", e); }
  try { addComplianceToggle(root); } catch (e) { opfErr("compliance toggle", e); }
  try { libBindPage(); } catch (e) { opfErr("library page", e); }
  try { libRenderInjectCard(); } catch (e) { opfErr("inject card", e); }
  try { bindCharPage(); } catch (e) { opfErr("char page", e); }
  try { bindDestinyPage(); } catch (e) { opfErr("destiny page", e); }
  try { bindRxPage(); } catch (e) { opfErr("regex page", e); }
  try { bindSettingsExtra(); } catch (e) { opfErr("settings extra", e); }
  try { bindShxPage(); } catch (e) { opfErr("shixian page", e); }
  try { bindRefinePage(); } catch (e) { opfErr("refine page", e); }
  try { bindAtelierPage(); } catch (e) { opfErr("atelier page", e); }
  try { buildWorldSide(); } catch (e) { opfErr("buildWorldSide", e); }
  try { stwBindPage(); } catch (e) { opfErr("stw page", e); }
  try { opfSkinBoot(); } catch (e) { opfErr("skin boot", e); }
  // 设置页字号选择器（插在「界面风格」之后；布局选择器由 96 随后再插）
  try { opfInstallFontSizeUI(); } catch (e) { opfErr("font ui", e); }
  // HUD 数据接线：世界书勾选/勾选变更后刷新预算（不装定时器）
  try { opfHudHookWorldbook(); } catch (e) { opfErr("hud hooks", e); }
  try { opfShellApplyTheme(); } catch (e) { opfErr("theme", e); }
  try { opfShellApplyFontSize(false); } catch (e) { opfErr("font size", e); }
  try { opfHudRefresh(); } catch (e) { opfErr("hud refresh", e); }
  // 手机版式：HUD 默认收起（demo 的 .opf-hud 在窄屏会占两行以上，收起后先露「HUD/关闭」，
  // 点「展开」再调 API / 预算 / 主题 / 字号；不会遮挡 canvas 与底部 rail）
  try { if (isMobileShell()) opfHudSetCollapsed(true); } catch (e) {}
  if (getSettings().visible) showPanel();
}
// 世界书预算依赖 ST.wb / capChars：在渲染世界书侧栏、发送文本、meta 状态之后刷新 HUD。
// 用轻包装而不是改 32-world 的文件（那块归 legacy-forge），也不装高频定时器。
function opfHudHookWorldbook() {
  if (typeof renderWorldSide === "function" && !renderWorldSide.__opfHud) {
    var o1 = renderWorldSide;
    var w1 = function () { try { return o1.apply(this, arguments); } finally { try { opfHudRefresh(); } catch (e) {} } };
    w1.__opfHud = 1; renderWorldSide = w1;
  }
  if (typeof updateSendText === "function" && !updateSendText.__opfHud) {
    var o2 = updateSendText;
    var w2 = function () { try { return o2.apply(this, arguments); } finally { try { opfHudRefresh(); } catch (e) {} } };
    w2.__opfHud = 1; updateSendText = w2;
  }
  if (typeof renderMetaStatus === "function" && !renderMetaStatus.__opfHud) {
    var o3 = renderMetaStatus;
    var w3 = function () { try { return o3.apply(this, arguments); } finally { try { opfHudRefresh(); } catch (e) {} } };
    w3.__opfHud = 1; renderMetaStatus = w3;
  }
}
// 页内子标签栏：按当前页所属「领域」渲染；不在任何领域里的页就隐藏它。
function renderSubbar(activeId) {
  var sb = getEl("opf-subbar"); if (!sb) return;
  sb.textContent = "";
  var d = domainOfPage(activeId);
  // 可见性交给 CSS：默认（桌面宽屏）隐藏，07-mobile 的两通道强制显示
  if (!d) { sb.classList.remove("is-visible"); return; }
  sb.classList.add("is-visible");
  var slabel = document.createElement("span"); slabel.className = "opf-subbar-label"; slabel.textContent = d.label;
  sb.appendChild(slabel);
  d.tabs.forEach(function (t) {
    var b = document.createElement("button"); b.type = "button"; b.id = "opf-subtab-" + t.id;
    b.className = "opf-subtab" + (t.id === activeId ? " active is-active" : "");
    b.title = "切到" + t.label;
    b.appendChild(opfEl("span", "", t.label));
    b.addEventListener("click", function () { switchPage(t.id); });
    sb.appendChild(b);
  });
}
// 切页：更新背景大字 / 主题与字号 / rail 高亮 / HUD，再调各页渲染。保留领域入口语义。
function switchPage(id, force){
  var s = getSettings();
  // 领域入口（destinyhub）→ 落到该领域上次用的子页
  var dNav = domainByNav(id);
  if (dNav) {
    var remembered = s[dNav.remember];
    id = (dNav.pages.indexOf(remembered) >= 0) ? remembered : dNav.pages[0];
  }
  if (!force && s.activePage === id) return;
  s.activePage = id;
  var dPage = domainOfPage(id);
  if (dPage) s[dPage.remember] = id;   // 记住领域内的子页
  saveSettings();
  var shell = getEl("opf-shell");
  if (!shell) return;
  try { shell.setAttribute("data-page", id); } catch (e) {}
  var bgWord = getEl("opf-bg-word");
  if (bgWord) bgWord.textContent = PAGE_WORDS[id] || "CODEX";
  opfShellApplyFontSize(false);
  var pages = getEl("opf-pages"); if (!pages) return;
  [].forEach.call(pages.children, function (d) {
    var on = d.id === "opf-page-" + id;
    d.classList.toggle("active", on);
    d.classList.toggle("is-active", on);
  });
  // 左侧 rail 高亮：父项只挂 is-branch-active（绝不挂 is-active），子项各自挂 is-active；
  // 进入领域任一子页时对应 .opf-submenu 自动展开。
  opfSyncNavState(id);
  renderSubbar(id);
  try { opfHudRefresh(); } catch (e) { opfErr("hud refresh", e); }
  try { renderProjList(); } catch (e) { opfErr("renderProjList", e); }
  if (id === "world") { try { buildWorldSide(); renderWorldSide(); } catch (e) {} }
  if (id === "stw") { try { stwRenderPage(); } catch (e) {} }
  if (id === "library") { try { libRender(); } catch (e) {} }
  if (id === "char") { try { renderCharPage(); } catch (e) {} }
  if (id === "destiny") { try { renderDestinyPage(); } catch (e) {} }
  if (id === "regex") { try { rxRenderItems(); } catch (e) {} }
  if (id === "shixian") { try { renderShxWb(); renderShxMsgs(); shxRenderMem(); } catch (e) {} }
  if (id === "atelier") { try { atlRender(); } catch (e) {} }
}
function currentPage(){ return getSettings().activePage || "preset"; }

// 兼容旧调用：抽屉导航已移除，统一由 src/styles/07-mobile.css 的布局类接管。
var OPF_MOBILE_MQ = null;
var OPF_MOBILE_MQ_KEY = "";
function opfMobileMQString() {
  try { if (typeof OPF_MOBILE_MEDIA !== "undefined" && OPF_MOBILE_MEDIA) return String(OPF_MOBILE_MEDIA); } catch (e) {}
  return "(max-width:820px)";
}
function opfMobileMQ() {
  var q = opfMobileMQString();
  if (!OPF_MOBILE_MQ || OPF_MOBILE_MQ_KEY !== q) {
    try { if (typeof window !== "undefined" && window.matchMedia) { OPF_MOBILE_MQ = window.matchMedia(q); OPF_MOBILE_MQ_KEY = q; } } catch (e) { OPF_MOBILE_MQ = null; }
  }
  return OPF_MOBILE_MQ;
}
function isMobileShell() {
  try { if (typeof opfLayoutIsMobile === "function") return !!opfLayoutIsMobile(); } catch (e) {}
  var mq = opfMobileMQ();
  return !!(mq && mq.matches);
}

// ---------------- 本地缓存（localStorage，跨会话保留） ----------------
var LS_WORLD_KEY = OPF_KEY_WORLDCACHE;   // 受管键：真源在 12-storage 的 OPF_STORE.managedKeys
var LS_CHAR_KEY = OPF_KEY_CHARDRAFT;      // 受管键（P1-⑤ Commit ②）：真源在 12-storage
var WORLD_CACHE_MAX = 4.5 * 1024 * 1024; // 降级 ls 模式下的缓存 JSON 序列化上限（字节）
var WORLD_CACHE_MAX_IDB = 32 * 1024 * 1024; // idb 模式放宽到内存保护阈值（P1-⑤）
function worldCacheLimit() { return OPF_STORE.mode === 'idb' ? WORLD_CACHE_MAX_IDB : WORLD_CACHE_MAX; }
function lsRawGet(k){ try { if (typeof localStorage !== "undefined") { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } } catch (e) {} return null; }
// 本地存储写入失败：不再静默（P1-②）。除自备库外的 12 个调用点都走这里。
// 配额满/被禁用时改动其实没保存，必须让用户看见；高频保存（400~600ms 防抖一次）不能弹窗刷屏，
// 所以按 20s 窗口节流：窗口外立即提示，窗口内攒到窗口结束合并提示一次，恢复后取消待提示。
var LS_WARN_GAP = 20000;
var __lsWarn = { lastAt: 0, pending: 0, timer: null, quota: false };
function lsQuotaLike(e) {
  if (!e) return false;
  var name = String(e.name || '');
  var code = Number(e.code);
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  if (code === 22 || code === 1014) return true;
  return /quota|storage.*(full|exceeded)|存储.*(满|不足)/i.test(String(e.message || e));
}
function lsWarnFlush() {
  __lsWarn.timer = null;
  var n = __lsWarn.pending;
  if (!n) return;
  __lsWarn.pending = 0;
  __lsWarn.lastAt = Date.now();
  var why = __lsWarn.quota ? '浏览器本地存储可能已满' : '本地存储不可用（可能被浏览器禁用）';
  toast('本地存储写入失败：' + why + '，当前改动未保存' + (n > 1 ? '（近 20 秒内共失败 ' + n + ' 次）' : '') + '。请先导出备份，或清理站点/其它扩展的本地数据后重试；否则关掉页面后这份改动会丢失。', 'error');
}
function lsSetFailed(k, e) {
  __lsWarn.pending++;
  __lsWarn.quota = lsQuotaLike(e);
  opfErr('lsSet failed', k, e);
  var wait = LS_WARN_GAP - (Date.now() - __lsWarn.lastAt);
  if (wait <= 0) lsWarnFlush();                       // 窗口外：立刻提示
  else if (!__lsWarn.timer) __lsWarn.timer = setTimeout(lsWarnFlush, wait); // 窗口内：窗口结束合并提示
}
function lsRawSet(k, v){
  try {
    if (typeof localStorage === "undefined") { lsSetFailed(k, new Error('localStorage 不可用')); return false; }
    localStorage.setItem(k, JSON.stringify(v));
    if (__lsWarn.pending) {                             // 又写成功了：撤销攒着的失败提示
      if (__lsWarn.timer) { clearTimeout(__lsWarn.timer); __lsWarn.timer = null; }
      __lsWarn.pending = 0;
    }
    return true;
  } catch (e) { lsSetFailed(k, e); return false; }
}
// P1-⑤：受管大键走统一存储层（同步镜像 + 异步 IDB），其余键保持原 localStorage 行为
function lsGet(k){ return opfStoreIsManaged(k) ? opfStoreGet(k) : lsRawGet(k); }
function lsSet(k, v){ return opfStoreIsManaged(k) ? opfStoreSet(k, v) : lsRawSet(k, v); }
function lsDel(k){ return opfStoreIsManaged(k) ? opfStoreDel(k) : (function () { try { if (typeof localStorage !== "undefined") localStorage.removeItem(k); } catch (e) {} return true; })(); }
function worldCacheGet(){ var c = lsGet(LS_WORLD_KEY); if (!c || typeof c !== "object") c = { books: {} }; if (!c.books || typeof c.books !== "object") c.books = {}; return c; }
function worldCacheGetSel(fileName, srcKey){
  var c = worldCacheGet(); var b = null;
  if (fileName && c.books[fileName]) b = c.books[fileName];
  if (!b) { for (var k in c.books) { if (c.books[k] && c.books[k].srcKey === srcKey) { b = c.books[k]; break; } } }
  if (!b || !Array.isArray(b.sel)) return null;
  var m = {}; b.sel.forEach(function (cm) { m[cm] = true; });
  return m;
}
function worldCacheSave(fileName, srcKey, fresh){
  if (!fileName && srcKey.indexOf("file:") !== 0) return; // 只缓存文件导入的书（酒馆激活书随会话变化）
  var bKey = fileName || srcKey.replace(/^file:/, "");
  var c = worldCacheGet();
  var entries = fresh.map(function (e) { return { uid: e.uid, comment: e.comment, key: e.key, constant: e.constant, content: e.content }; });
  var sel = fresh.filter(function (e) { return e.sel; }).map(function (e) { return e.comment; });
  c.books[bKey] = { srcKey: srcKey, name: fileName || bKey, entries: entries, sel: sel, savedAt: Date.now() };
  var txt = JSON.stringify(c);
  var cap = worldCacheLimit();
  if (txt.length > cap) {
    for (var k in c.books) {
      var b = c.books[k];
      b.entries.forEach(function (en) { if (b.sel.indexOf(en.comment) < 0) { en.content = ""; en.trimmed = true; } });
    }
    txt = JSON.stringify(c);
    if (txt.length > cap) {
      var keys = Object.keys(c.books).sort(function (x, y) { return (c.books[x].savedAt || 0) - (c.books[y].savedAt || 0); });
      while (keys.length && JSON.stringify(c).length > cap) { delete c.books[keys.shift()]; }
    }
    toast("世界书缓存过大：已精简未勾选条目内容（勾选条目完整保留，可重新导入文件刷新）", "warning");
  }
  lsSet(LS_WORLD_KEY, c);
}
function worldCachePersistSel(){
  // P1-⑤ 未就绪闸门：IDB 恢复完成前不落盘，否则会把空/旧状态写回去
  if (!opfStoreReady()) return;
  if (worldCachePersistSel._t) clearTimeout(worldCachePersistSel._t);
  worldCachePersistSel._t = setTimeout(function () {
    var c = worldCacheGet(); var wb = ST.wb || { entries: [] };
    var touched = {};
    wb.entries.forEach(function (e) {
      var bKey = e.srcKey && e.srcKey.indexOf("file:") === 0 ? e.srcKey.replace(/^file:/, "") : null;
      if (!bKey || !c.books[bKey] || touched[bKey]) return;
      touched[bKey] = true;
      c.books[bKey].sel = wb.entries.filter(function (x) { return x.srcKey === e.srcKey && x.sel; }).map(function (x) { return x.comment; });
    });
    lsSet(LS_WORLD_KEY, c);
  }, 400);
}
function worldCacheClearSel(){
  var c = worldCacheGet();
  for (var k in c.books) c.books[k].sel = [];
  lsSet(LS_WORLD_KEY, c);
}
function worldCacheRestore(){
  var c = lsGet(LS_WORLD_KEY); if (!c || !c.books) return;
  var keys = Object.keys(c.books);
  if (!keys.length) return;
  var restored = 0;
  keys.forEach(function (k) {
    var b = c.books[k];
    if (!b || !Array.isArray(b.entries) || !b.entries.length) return;
    var srcKey = b.srcKey || ("file:" + b.name);
    var selMap = {}; (b.sel || []).forEach(function (cm) { selMap[cm] = true; });
    var raw = b.entries.map(function (en) { return { uid: en.uid, comment: en.comment, key: en.key, constant: en.constant, content: en.content || "" }; });
    var fresh = raw.map(function (en, i) {
      var keyStr = Array.isArray(en.key) ? en.key.join(" / ") : (typeof en.key === "string" ? en.key : "");
      var cv = wpkCategory({ comment: en.comment, key: en.key });
      return { id: srcKey + ":" + (en.uid != null ? "u" + en.uid : "i" + i), srcKey: srcKey, comment: en.comment || "", key: keyStr, content: en.content || "", constant: !!en.constant, sel: !!selMap[en.comment], cat: cv, region: (cv === "地区·地理" ? wpkRegion(en.comment || "") : ""), trimmed: !!en.trimmed };
    });
    var selN = 0; fresh.forEach(function (e) { if (e.sel && e.content) selN++; });
    ST.wb = ST.wb || { entries: [], books: [], loaded: {}, bookOf: {} };
    var old = ST.wb.entries || [];
    ST.wb.entries = old.filter(function (o) { return o.srcKey !== srcKey; }).concat(fresh);
    ST.wb.books = ST.wb.books || [];
    ST.wb.bookOf = ST.wb.bookOf || {}; ST.wb.bookOf[srcKey] = b.name ? String(b.name).replace(/\.json$/i, "") : k;
    var label = ST.wb.bookOf[srcKey];
    if (ST.wb.books.indexOf(label) < 0) ST.wb.books.push(label);
    restored++;
  });
  if (restored) {
    var deduped = (typeof wpkDedupeEntries === "function") ? wpkDedupeEntries() : 0;
    if (deduped) opfLog("世界书缓存里有重复条目，已去重", deduped, "条");
    var wkeys = Object.keys(ST.wb.bookOf || {});
    ST.worldSource = ST.wb.books.length > 1 ? "multi" : (wkeys.length ? "file:" + wkeys[0] : "file");
    ST.catOpen = null; ST.regionOpen = null;
    updateSendText();
    try { renderWorldSide(); } catch (e) {}
    renderMetaStatus();
    opfLog("世界书缓存已恢复", restored, "本", deduped ? "（去重 " + deduped + " 条）" : "");
    toast("已从本地缓存恢复 " + restored + " 本世界书及上次勾选（重新导入同名文件会刷新内容并保留勾选）");
  }
}

