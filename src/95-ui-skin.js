//@module 95-ui-skin — 主题应用 + 设置页外观入口（v2.0-A：CSS 已迁 src/styles）
// ============================================================================
// 本文件不再注入任何 CSS（原 OPF_SKIN_CSS 10 万字符 / OPF_LAYOUT_FIX_CSS /
// 页头与按钮改字的 MutationObserver / 60ms 全量按钮重写 已全部删除）。
// 只保留必要逻辑：
//   · opfSkinTheme()   把 settings.uiTheme（frost/astral/clock/minimal）写成 #opf-shell 的 .opf-theme-* 类
//   · opfSkinThemeUI() 设置页「界面风格」选择器（#opf-ui-theme）
//   · opfSkinBoot()    建壳后的入口（兼容旧调用；不再注入 CSS / 不再改 DOM 文案）
// 四套视觉规则见 src/styles/04-theme-frost.css、05-theme-astral.css、06-theme-clock.css、06b-theme-minimal.css。
// 新代码请优先调 40-shell 的 opfSetTheme() / opfShellApplyTheme()。
// ============================================================================
var OPF_SKIN_THEMES = [
  { id: "frost", label: "P3R 影时间（霜玻璃）" },
  { id: "astral", label: "P5R 预告信（神殿几何）" },
  { id: "clock", label: "P4G 深夜电视（古典机械）" },
  { id: "minimal", label: "简约版（暗灰金属护眼）" }
];
var OPF_SKIN_THEME_IDS = ["frost", "astral", "clock", "minimal"];

function opfSkinEl(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

// 主题应用：设置里的键保持 frost / astral / clock 向后兼容
function opfSkinTheme() {
  var t = "frost";
  try { t = getSettings().uiTheme || "frost"; } catch (e) {}
  if (OPF_SKIN_THEME_IDS.indexOf(t) < 0) t = "frost";
  // ✦ 入口在壳外，换肤必须先把纯键名写进它的 data-theme；
  // 而且要在 sh 判空之前做——入口比壳先挂出来，早退会让它停在默认皮肤。
  try { if (typeof opfSyncLauncherTheme === "function") opfSyncLauncherTheme(t); } catch (e) {}
  var sh = getEl("opf-shell");
  if (!sh) return;
  for (var i = 0; i < OPF_SKIN_THEMES.length; i++) {
    sh.classList.toggle("opf-theme-" + OPF_SKIN_THEMES[i].id, OPF_SKIN_THEMES[i].id === t);
  }
  try { sh.setAttribute("data-theme", t); } catch (e) {}
  try { if (typeof opfHudSyncTheme === "function") opfHudSyncTheme(); } catch (e) {}
}

// 设置页「界面风格」选择器；外观与注入位置和 v1.x 一致（.opf-shx-cfg + .opf-theme-pick）
function opfSkinThemeUI() {
  var wrap = document.querySelector("#opf-page-settings .opf-char-wrap");
  if (!wrap) return;
  var box = getEl("opf-ui-theme");
  if (!box) {
    box = document.createElement("div");
    box.className = "opf-shx-cfg"; box.id = "opf-ui-theme";
    box.appendChild(opfSkinEl("div", "opf-sec-label", "界面风格"));
    var pick = opfSkinEl("div", "opf-theme-pick"); pick.id = "opf-theme-pick";
    box.appendChild(pick);
    wrap.insertBefore(box, wrap.firstChild);
  }
  var pickEl = getEl("opf-theme-pick");
  if (!pickEl) return;
  pickEl.textContent = "";
  var cur = "frost";
  try { cur = getSettings().uiTheme || "frost"; } catch (e) {}
  OPF_SKIN_THEMES.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "opf-theme-chip" + (cur === t.id ? " on" : "");
    b.textContent = t.label;
    b.title = "切换到" + t.label;
    b.setAttribute("aria-pressed", cur === t.id ? "true" : "false");
    b.addEventListener("click", function () {
      try { if (typeof opfSetTheme === "function") { opfSetTheme(t.id, true); } else { var s = getSettings(); s.uiTheme = t.id; saveSettings(); } } catch (e) { opfErr("theme save", e); }
      opfSkinTheme();
      opfSkinThemeUI();
    });
    pickEl.appendChild(b);
  });
}

// 建壳后的外观入口：只应用主题 + 设置页选择器。样式已在 buildShell 里由 OPF_STYLES_CSS 注入。
function opfSkinBoot() {
  try { opfSkinTheme(); } catch (e) { opfErr("skin theme", e); }
  try { opfSkinThemeUI(); } catch (e) { opfErr("skin theme ui", e); }
}

// 兼容旧调用点（40-shell 的切页曾调用）：子标签定位 / 导航高亮现由 src/styles 与 switchPage 维护。
function opfSkinSubbar() {}
function opfSkinNavSync() {}
