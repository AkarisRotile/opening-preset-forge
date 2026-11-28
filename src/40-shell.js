//@module 40-shell — 分页外壳（PAGE_DEFS/建壳/切页）+ 本地缓存
// ============================================================================
// v1.7.0 全屏分页壳 + 本地缓存 + 二创角色工坊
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
// 世界书是全局参考、设置是全局配置——它们属于顶部 chrome，不进左侧导航。
// world / settings 仍是 PAGE_DEFS 里的页（容器照建，函数照常工作）。
//
// 带工程草稿的三条创作流水线（工程列表按它判断"当前页能不能建草稿"）
var CREATE_TYPES = [
  { id: "preset",  label: "开局预设" },
  { id: "char",    label: "二创角色" },
  { id: "destiny", label: "命定系统" }
];
function isCreateType(id) { for (var i = 0; i < CREATE_TYPES.length; i++) if (CREATE_TYPES[i].id === id) return true; return false; }
// 导航「领域」：**只有命定系统**需要页内一层子标签——
// 它下面挂着两个服务它的工具（核心精修 = 改已有核心、正则工坊 = 美化核心对话样式），
// 这两个不进导航栏，点开命定系统页才看得到。
// 开局预设 / 二创角色 / 命定系统 是**三个并列的页面**（都在导航里，同级）。
var DOMAINS = [
  { nav: "destinyhub", label: "命定系统", remember: "destinyTab", pages: ["destiny", "refine", "regex"],
    tabs: [{ id: "destiny", label: "命定核心" }, { id: "refine", label: "核心精修" }, { id: "regex", label: "正则工坊" }] }
];
function domainOfPage(id) { for (var i = 0; i < DOMAINS.length; i++) if (DOMAINS[i].pages.indexOf(id) >= 0) return DOMAINS[i]; return null; }
function domainByNav(id) { for (var i = 0; i < DOMAINS.length; i++) if (DOMAINS[i].nav === id) return DOMAINS[i]; return null; }
// 导航：带 title 的是分组标题。三条创作流水线并列在「创作」组里。
var NAV_GROUPS = [
  { title: "创作", items: ["preset", "library", "char", "destinyhub"] },
  { title: "造物", items: ["atelier"] },
  { title: "对话", items: ["shixian"] },
  { title: "管理", items: ["stw"] }
];
// 外壳第二层样式（覆盖 SHELL_CSS 里那套横向标签）：左侧竖向分组导航 + 顶部 chrome。
// 单独一份并在 SHELL_CSS 之后注入，避免去动那条几千字符的老 CSS 字符串。
var SHELL_CSS2 = [
  "#opf-shell-body{flex:1;min-height:0;display:flex;align-items:stretch}",
  "#opf-nav{flex:none;width:200px;display:flex;flex-direction:column;gap:2px;padding:10px 8px 16px;overflow-y:auto;overflow-x:hidden;border-right:1px solid rgba(255,122,138,.18);background:rgba(20,3,8,.5);scrollbar-width:thin}",
  ".opf-nav-group{flex:none;font-size:11px;letter-spacing:2px;color:rgba(255,170,180,.5);padding:12px 10px 5px;text-transform:uppercase}",
  "#opf-nav .opf-tab{display:block;width:100%;flex:none;text-align:left;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;border:1px solid transparent;border-radius:8px;background:transparent;color:#ffc9cf;padding:9px 12px!important;cursor:pointer;min-height:0;transition:background .14s ease,color .14s ease}",
  "#opf-nav .opf-tab:hover{background:rgba(255,235,238,.08);color:#fff}",
  "#opf-nav .opf-tab.active{background:linear-gradient(90deg,rgba(255,77,94,.30),rgba(255,77,94,.05));color:#fff;border-color:rgba(255,150,165,.45);box-shadow:inset 3px 0 0 #ff4d5e}",
  ".opf-chrome-btn{flex:none;border:1px solid rgba(255,122,138,.3);background:rgba(255,235,238,.06);color:#ffc9cf;border-radius:8px;padding:7px 11px;font-size:12.5px;cursor:pointer;white-space:nowrap}",
  ".opf-chrome-btn:hover{background:rgba(255,77,94,.22);color:#fff}",
  // 「分段创作」的类型切换子栏（只在创作页显示）
  "#opf-subbar{flex:none;display:flex;align-items:center;gap:6px;padding:8px 14px;background:rgba(30,5,12,.55);border-bottom:1px solid rgba(255,122,138,.16);overflow-x:auto;scrollbar-width:thin}",
  ".opf-subbar-label{flex:none;font-size:11.5px;letter-spacing:2px;color:rgba(255,170,180,.55);text-transform:uppercase;margin-right:4px}",
  ".opf-subtab{flex:none;border:1px solid rgba(255,122,138,.26);background:rgba(255,235,238,.05);color:#ffc9cf;border-radius:999px;padding:6px 13px;font-size:12.5px;cursor:pointer;white-space:nowrap;transition:background .14s ease,color .14s ease}",
  ".opf-subtab:hover{background:rgba(255,77,94,.18);color:#fff}",
  ".opf-subtab.active{background:linear-gradient(180deg,rgba(255,77,94,.32),rgba(255,77,94,.12));color:#fff;border-color:rgba(255,150,165,.6)}",
  // ③ 二创角色的可选结构维度（复选框胶囊）
  ".opf-mod-wrap{display:flex;flex-wrap:wrap;gap:6px;padding:2px 0}",
  ".opf-mod{font-size:12.5px!important;padding:4px 10px!important;border:1px solid rgba(255,122,138,.28);border-radius:999px;background:rgba(255,235,238,.05);color:#ffc9cf;cursor:pointer}",
  ".opf-mod:hover{background:rgba(255,77,94,.16);color:#fff}",
  ".opf-mod.on{background:rgba(255,77,94,.2);border-color:rgba(255,150,165,.6);color:#fff}",
  // 侧栏工程（草稿）列表
  "#opf-projlist{flex:none;display:flex;flex-direction:column;gap:2px;padding:0 4px 8px 16px}",
  ".opf-proj-head{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;color:rgba(255,170,180,.5);padding:4px 4px 4px 0}",
  ".opf-proj-add{flex:none;border:1px solid rgba(255,122,138,.3);background:rgba(255,235,238,.06);color:#ffc9cf;border-radius:6px;padding:0 7px;font-size:12px;line-height:1.7;cursor:pointer}",
  ".opf-proj-add:hover{background:rgba(255,77,94,.25);color:#fff}",
  ".opf-proj-row{display:flex;align-items:center;gap:4px;border-radius:6px;padding:4px 6px;cursor:pointer;font-size:12.5px;color:rgba(255,226,230,.8)}",
  ".opf-proj-row:hover{background:rgba(255,235,238,.08)}",
  ".opf-proj-row.active{background:rgba(255,77,94,.18);color:#fff;box-shadow:inset 2px 0 0 #ff4d5e}",
  ".opf-proj-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".opf-proj-del{flex:none;border:none;background:transparent;color:rgba(255,160,170,.55);cursor:pointer;font-size:11px;padding:0 3px;border-radius:4px;line-height:1.6}",
  ".opf-proj-del:hover{color:#fff;background:rgba(255,77,94,.3)}",
  ".opf-proj-empty{font-size:11.5px;color:rgba(255,200,208,.45);padding:2px 0 2px 2px}",
  // 分段创作页（①③④）统一模板：左控制 / 右产出。用两类选择器压过 .opf-char-wrap 的单栏定义。
  ".opf-char-wrap.opf-2col{display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr);gap:14px 22px;max-width:1680px;align-items:start}",
  ".opf-char-wrap.opf-2col .opf-col{display:flex;flex-direction:column;gap:8px;min-width:0}",
  "@media (max-width:920px){.opf-char-wrap.opf-2col{grid-template-columns:minmax(0,1fr)}}",
  "@media (max-width:860px){#opf-nav{width:140px;padding:8px 6px 12px}.opf-nav-group{font-size:10px;padding:9px 6px 3px}#opf-nav .opf-tab{font-size:12.5px;padding:7px 8px!important}.opf-chrome-btn{padding:6px 8px;font-size:11.5px}}"
].join("");

var SHELL_CSS = "#opf-shell{position:fixed;inset:0;height:100vh;height:100dvh;z-index:2147480002;display:flex;flex-direction:column;color:#fdeef0;font-family:'Noto Sans SC','Microsoft YaHei',sans-serif;letter-spacing:.3px;background:linear-gradient(180deg,#18040b 0%,#0d0206 55%,#0a0105 100%);border:none;transition:opacity .16s ease,transform .16s ease}#opf-shell.opf-shell-hidden{opacity:0;pointer-events:none;transform:translateY(12px)}#opf-shell *{box-sizing:border-box}#opf-shell-head{position:relative;display:flex;align-items:center;gap:10px;padding:8px 12px;flex:none;background:rgba(46,6,14,.6);border-bottom:1px solid rgba(255,122,138,.28)}#opf-shell-head::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,#ff4d5e 18%,#ffd9a8 50%,#c8102e 82%,transparent);box-shadow:0 0 12px rgba(255,90,100,.8)}#opf-shell-title{font-size:15px;font-weight:600;color:#ffd9de;text-shadow:0 0 10px rgba(255,77,94,.35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#opf-shell-close{margin-left:auto;flex:none;border:1px solid rgba(255,122,138,.35);background:rgba(255,77,94,.14);color:#ff8a95;width:40px;height:40px;min-width:40px;border-radius:10px;font-size:16px;cursor:pointer}#opf-shell-close:hover{background:rgba(255,77,94,.3);color:#fff}#opf-nav{display:flex;gap:5px;padding:8px 10px 0;overflow-x:auto;overflow-y:hidden;flex:none;scrollbar-width:thin;scrollbar-color:rgba(255,122,138,.4) transparent}.opf-tab{flex:none;border:1px solid rgba(255,122,138,.26);background:rgba(255,235,238,.05);color:#ffc9cf;border-radius:10px 10px 0 0;padding:9px 13px;font-size:12.5px;line-height:1.2;cursor:pointer;white-space:nowrap;min-height:40px}.opf-tab.active{background:linear-gradient(180deg,rgba(255,77,94,.26),rgba(255,77,94,.07));color:#fff;border-color:rgba(255,150,165,.65);box-shadow:inset 0 2px 0 #ff4d5e}.opf-tab.placeholder{opacity:.6;border-style:dashed}#opf-pages{flex:1;min-height:0;position:relative}.opf-page{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;padding:10px 12px 14px;display:none;scrollbar-width:thin}.opf-page.active{display:block}.opf-page-ph{padding:32px 16px;text-align:center;color:rgba(255,200,208,.55);font-size:13.5px;line-height:2.2;white-space:pre-line}#opf-shell #opf-root{position:static;width:100%;max-width:100%;height:auto;min-height:100%;max-height:none;margin:0;border:none;border-radius:0;box-shadow:none;background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none}#opf-shell #opf-root.opf-hidden{opacity:1;pointer-events:auto;transform:none}#opf-shell #opf-root::before{display:none}#opf-shell #opf-lside{position:static;transform:none;width:100%;max-width:none;height:100%;top:auto;bottom:auto;left:auto;border:none;border-radius:0;box-shadow:none;background:transparent}#opf-shell #opf-lside.open{transform:none}.opf-char-wrap{display:flex;flex-direction:column;gap:8px;max-width:860px;margin:0 auto}.opf-char-input{width:100%;border-radius:8px;padding:8px 10px;font-size:12.5px;color:#ffeef1;background:rgba(10,2,5,.55);border:1px solid rgba(255,122,138,.25);outline:none;resize:vertical}.opf-char-input:focus{border-color:rgba(255,110,125,.6);box-shadow:0 0 6px rgba(255,77,94,.25)}#opf-char-demand{min-height:56px}#opf-char-ref{min-height:48px;font-size:12px}.opf-char-tools{display:flex;gap:6px;flex-wrap:wrap}.opf-char-tools .opf-btn{flex:1 1 130px;min-height:44px;font-size:13px}.opf-box{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;margin:6px 0 0;padding:10px 12px;border:1px solid rgba(255,122,138,.32);border-radius:10px;background:rgba(10,2,5,.62);box-shadow:inset 0 0 14px rgba(255,60,80,.05);color:#ffeef1;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;overflow:auto}.opf-char-report{max-height:300px;min-height:64px}#opf-char-out{max-height:56vh;min-height:140px;font-size:12.5px;scrollbar-width:thin}.opf-char-copyrow{margin-top:6px}#opf-dest-demand{min-height:56px}#opf-dest-ref{min-height:48px;font-size:12px}#opf-dest-out{max-height:56vh;min-height:140px;font-size:12.5px;scrollbar-width:thin}#opf-dest-ejswrap{display:flex;align-items:flex-start;gap:7px;font-size:11.5px;line-height:1.5;color:#ffc9cf;background:rgba(60,140,200,.10);border:1px dashed rgba(120,190,255,.35);border-radius:8px;padding:7px 9px;cursor:pointer}#opf-dest-ejswrap input{width:16px;height:16px;margin:1px 0 0;flex:none;accent-color:#3c8cc8}.opf-rx-preview{display:block;width:100%;max-width:100%;height:150px;min-height:90px;box-sizing:border-box;resize:vertical;overflow:auto;border:1px dashed rgba(255,122,138,.3);border-radius:8px;padding:0;margin:4px 0;background:rgba(10,2,5,.5);font-size:12px}.opf-rx-preview>iframe{display:block;width:100%;height:calc(100% - 12px);border:0;background:transparent}#opf-rx-items select.opf-ref-input{flex:0 0 auto;min-width:120px}#opf-rx-core{min-height:90px}.opf-shx-cfg{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:4px 0}.opf-shx-cfg .opf-opt{display:flex;align-items:center;gap:5px;font-size:11.5px;color:#ffc9cf}.opf-shx-cfg .opf-ref-input{min-width:130px}.opf-shx-log{max-height:46vh;min-height:160px;overflow:auto;border:1px solid rgba(255,122,138,.28);border-radius:10px;background:rgba(10,2,5,.55);padding:8px 10px;display:flex;flex-direction:column;gap:8px}.opf-shx-msg{padding:7px 9px;border-radius:9px;font-size:12.5px;line-height:1.7}.opf-shx-msg.me{background:rgba(255,77,94,.10);border:1px solid rgba(255,122,138,.22);align-self:flex-end;max-width:86%}.opf-shx-msg.her{background:rgba(120,190,255,.08);border:1px solid rgba(120,190,255,.25);align-self:flex-start;max-width:92%}.opf-shx-who{font-size:10px;letter-spacing:1px;opacity:.65;margin-bottom:3px}.opf-shx-text{white-space:pre-wrap;word-break:break-word}#opf-shx-input{min-height:56px}.opf-shx-wblist{max-height:220px;overflow:auto;border:1px solid rgba(255,122,138,.2);border-radius:8px;padding:5px 7px;margin-top:5px}@media (max-width:760px){#opf-shell-head{padding:6px 8px}#opf-shell-title{font-size:13px}#opf-shell-close{width:40px;height:40px}.opf-tab{padding:8px 10px;font-size:11.5px;min-height:40px}.opf-page{padding:8px 8px 12px}#opf-shell #opf-root{font-size:13px}.opf-page .opf-btn{min-height:44px}.opf-char-tools .opf-btn{min-height:46px}.opf-wi-row{min-height:40px}.opf-wi-row input{width:18px;height:18px}#opf-lside-tools{gap:6px}#opf-lside-tools .opf-step-act{min-height:40px;font-size:12px}}";


// ---------------- 手机端导航抽屉（MOBILE-SPEC §4/§5） ----------------
// 只负责 DOM / 行为 / class 切换；抽屉与遮罩的视觉全部在 96-mobile.js 的 @media (max-width:720px) 里。
var OPF_WORLD_LABEL_FULL = "▤ 世界书";
var OPF_WORLD_LABEL_MOBILE = "▤";
var OPF_MOBILE_MQ = null;
var OPF_MOBILE_MQ_KEY = "";
// 统一判定条件由 96 的 OPF_MOBILE_MEDIA 提供；96 尚未加载时退回纯宽度断点。
function opfMobileMQString() {
  try { if (typeof OPF_MOBILE_MEDIA !== "undefined" && OPF_MOBILE_MEDIA) return String(OPF_MOBILE_MEDIA); } catch (e) {}
  return "(max-width:720px)";
}
function opfMobileMQ() {
  var q = opfMobileMQString();
  if (!OPF_MOBILE_MQ || OPF_MOBILE_MQ_KEY !== q) {
    try { if (typeof window !== "undefined" && window.matchMedia) { OPF_MOBILE_MQ = window.matchMedia(q); OPF_MOBILE_MQ_KEY = q; } } catch (e) { OPF_MOBILE_MQ = null; }
  }
  return OPF_MOBILE_MQ;
}
// 判定优先走 96 的模式引擎（settings.uiLayout: auto|mobile|desktop），没有引擎时退回媒体查询。
function isMobileShell() {
  try { if (typeof opfLayoutIsMobile === "function") return !!opfLayoutIsMobile(); } catch (e) {}
  var mq = opfMobileMQ();
  return !!(mq && mq.matches);
}
function isMobileNavOpen() { var sh = getEl("opf-shell"); return !!(sh && sh.classList && sh.classList.contains("opf-nav-open")); }
function openMobileNav() {
  if (!isMobileShell()) return;
  var sh = getEl("opf-shell"); if (!sh) return;
  sh.classList.add("opf-nav-open");
  var btn = getEl("opf-nav-toggle");
  if (btn) { btn.textContent = "✕"; btn.title = "关闭菜单"; btn.setAttribute("aria-expanded", "true"); }
}
function closeMobileNav() {
  var sh = getEl("opf-shell"); if (sh && sh.classList) sh.classList.remove("opf-nav-open");
  var btn = getEl("opf-nav-toggle");
  if (btn) { btn.textContent = "☰"; btn.title = "菜单"; btn.setAttribute("aria-expanded", "false"); }
}
function toggleMobileNav() { if (isMobileNavOpen()) closeMobileNav(); else openMobileNav(); }
// 顶栏精简 + 断点同步。桌面把新控件内联 display:none，即使 96 的样式还没注入也不会占位/露出来。
function syncMobileChrome() {
  var mob = isMobileShell();
  var wbtn = getEl("opf-chrome-world");
  if (wbtn) {
    var label = mob ? OPF_WORLD_LABEL_MOBILE : OPF_WORLD_LABEL_FULL;
    if (wbtn.textContent !== label) wbtn.textContent = label;
    if (wbtn.getAttribute("aria-label") !== "世界书") wbtn.setAttribute("aria-label", "世界书");
  }
  var tx = getEl("opf-tx-status");
  if (tx && tx.getAttribute("aria-label") !== "传输状态") tx.setAttribute("aria-label", "传输状态");
  var tgl = getEl("opf-nav-toggle");
  if (tgl) tgl.style.display = mob ? "" : "none";
  var mask = getEl("opf-nav-mask");
  if (mask) mask.style.display = mob ? "" : "none";
  if (!mob) closeMobileNav();
}
var OPF_MOBILE_BOUND = false;
function bindMobileShell() {
  if (OPF_MOBILE_BOUND) return;
  OPF_MOBILE_BOUND = true;
  var mq = opfMobileMQ();
  if (mq) {
    var onChange = function () { syncMobileChrome(); };
    try { if (mq.addEventListener) mq.addEventListener("change", onChange); else if (mq.addListener) mq.addListener(onChange); } catch (e) {}
  }
  // Esc 收起抽屉（只在手机且抽屉确实打开时）
  try {
    document.addEventListener("keydown", function (ev) {
      if (!isMobileShell() || !isMobileNavOpen()) return;
      if (ev.key === "Escape" || ev.key === "Esc" || ev.keyCode === 27) closeMobileNav();
    });
  } catch (e) {}
}

function buildShell(){
  if (getEl("opf-shell")) return;
  try { if (!getEl(NS + "_css_shell")) { var st = document.createElement("style"); st.id = NS + "_css_shell"; st.textContent = SHELL_CSS; document.head.appendChild(st); } } catch (e) { opfErr("shell css", e); }
  try { if (!getEl(NS + "_css_shell2")) { var st2 = document.createElement("style"); st2.id = NS + "_css_shell2"; st2.textContent = SHELL_CSS2; document.head.appendChild(st2); } } catch (e) { opfErr("shell css2", e); }
  var shell = document.createElement("div"); shell.id = "opf-shell"; shell.className = "opf-shell-hidden";

  // ---- 顶部全局 chrome：标题 ·（右）传输状态 · 世界书 · 设置 · 关闭 ----
  var head = document.createElement("div"); head.id = "opf-shell-head";
  // 手机端 ☰：顶栏首位；桌面由 CSS/内联样式隐藏，不占位（MOBILE-SPEC §4）
  var navToggle = document.createElement("button"); navToggle.type = "button"; navToggle.id = "opf-nav-toggle";
  navToggle.className = "opf-chrome-btn"; navToggle.title = "菜单"; navToggle.textContent = "☰";
  navToggle.setAttribute("aria-expanded", "false"); navToggle.setAttribute("aria-controls", "opf-nav");
  navToggle.addEventListener("click", function () { toggleMobileNav(); });
  head.appendChild(navToggle);
  var title = document.createElement("div"); title.id = "opf-shell-title"; title.textContent = "✦ 始弦的魔法大典";
  var tx = document.createElement("button"); tx.type = "button"; tx.id = "opf-tx-status"; tx.className = "opf-tx-status opf-tx-st"; tx.textContent = "传输：—";
  tx.addEventListener("click", function () { closeMobileNav(); switchPage("settings"); });
  var wbtn = document.createElement("button"); wbtn.type = "button"; wbtn.id = "opf-chrome-world"; wbtn.className = "opf-chrome-btn"; wbtn.textContent = "▤ 世界书";
  wbtn.title = "打开世界书条目勾选（决定哪些条目发送给 AI；勾选与导入自动缓存）";
  wbtn.addEventListener("click", function () { closeMobileNav(); toggleWorldSide(); });
  var gear = document.createElement("button"); gear.type = "button"; gear.id = "opf-chrome-settings"; gear.className = "opf-chrome-btn"; gear.textContent = "⚙";
  gear.title = "设置：生成传输 / API / 模型";
  gear.addEventListener("click", function () { closeMobileNav(); switchPage("settings"); });
  var close = document.createElement("button"); close.type = "button"; close.id = "opf-shell-close"; close.title = "关闭"; close.textContent = "✕";
  close.addEventListener("click", function () { closeMobileNav(); hidePanel(); });
  head.appendChild(title); head.appendChild(tx); head.appendChild(wbtn); head.appendChild(gear); head.appendChild(close);
  shell.appendChild(head);

  // ---- 页内子标签栏：内容按当前「领域」动态渲染（见 renderSubbar），不进导航栏 ----
  var subbar = document.createElement("div"); subbar.id = "opf-subbar"; subbar.style.display = "none";
  shell.appendChild(subbar);

  // ---- 主体：左侧分组导航 + 右侧内容区 ----
  var bodyWrap = document.createElement("div"); bodyWrap.id = "opf-shell-body";
  var nav = document.createElement("nav"); nav.id = "opf-nav";
  var byId = {}; PAGE_DEFS.forEach(function (p) { byId[p.id] = p; });
  NAV_GROUPS.forEach(function (g) {
    // 带 title 的渲染分组标题；不带 title 的就是顶层单项（命定系统自成一项）
    if (g.title) { var gt = document.createElement("div"); gt.className = "opf-nav-group"; gt.textContent = g.title; nav.appendChild(gt); }
    g.items.forEach(function (id) {
      var d = domainByNav(id);           // 领域入口（destinyhub）
      var p = byId[id];
      var label = d ? d.label : (p ? p.label : id);
      var t = document.createElement("button"); t.type = "button"; t.id = "opf-tab-" + id; t.className = "opf-tab";
      t.textContent = label;
      t.title = d ? (label + "（页内有子标签）") : label;
      t.addEventListener("click", function () { switchPage(id); });
      nav.appendChild(t);
    });
    // 工程（草稿）列表挂在「创作」组末尾：按当前创作页显示对应类型的草稿
    if (g.title === "创作") { var pl = document.createElement("div"); pl.id = "opf-projlist"; nav.appendChild(pl); }
  });
  bodyWrap.appendChild(nav);

  // 手机端：点任意 .opf-tab 后收起抽屉（MOBILE-SPEC §4）
  nav.addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== nav) { if (t.classList && t.classList.contains("opf-tab")) { closeMobileNav(); return; } t = t.parentNode; }
  });
  var pages = document.createElement("div"); pages.id = "opf-pages";
  PAGE_DEFS.forEach(function (p) {
    var d = document.createElement("div"); d.id = "opf-page-" + p.id; d.className = "opf-page";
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
  bodyWrap.appendChild(pages);
  shell.appendChild(bodyWrap);

  // 手机抽屉遮罩：挂手机 class 由 CSS 控制显隐，点它收起抽屉（MOBILE-SPEC §4）
  var navMask = document.createElement("div"); navMask.id = "opf-nav-mask";
  navMask.addEventListener("click", closeMobileNav);
  shell.appendChild(navMask);

  document.body.appendChild(shell);
  try { bindMobileShell(); syncMobileChrome(); } catch (e) { opfErr("mobile shell", e); }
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
  if (getSettings().visible) showPanel();
}
// 页内子标签栏：按当前页所属「领域」渲染；不在任何领域里的页就隐藏它。
// 用重建的方式（而不是预先建好再显隐），因为两个领域的标签集不同。
function renderSubbar(activeId) {
  var sb = getEl("opf-subbar"); if (!sb) return;
  sb.textContent = "";
  var d = domainOfPage(activeId);
  if (!d) { sb.style.display = "none"; return; }
  sb.style.display = "";
  var slabel = document.createElement("span"); slabel.className = "opf-subbar-label"; slabel.textContent = d.label;
  sb.appendChild(slabel);
  d.tabs.forEach(function (t) {
    var b = document.createElement("button"); b.type = "button"; b.id = "opf-subtab-" + t.id;
    b.className = "opf-subtab" + (t.id === activeId ? " active" : "");
    b.textContent = t.label; b.title = "切到" + t.label;
    b.addEventListener("click", function () { switchPage(t.id); });
    sb.appendChild(b);
  });
}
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
  var pages = getEl("opf-pages"); if (!pages) return;
  [].forEach.call(pages.children, function (d) { d.classList.toggle("active", d.id === "opf-page-" + id); });
  // 左侧导航高亮：领域入口在其任一子页都保持高亮
  var nav = getEl("opf-nav");
  if (nav) [].forEach.call(nav.children, function (t) {
    var tid = String(t.id || "").replace(/^opf-tab-/, "");
    var dn = domainByNav(tid);
    t.classList.toggle("active", (t.id === "opf-tab-" + id) || !!(dn && dn.pages.indexOf(id) >= 0));
  });
  renderSubbar(id);
  try { opfSkinSubbar(); } catch (e) { opfErr("skin subbar", e); }
  try { opfSkinNavSync(); } catch (e) { opfErr("skin nav", e); }
  try { renderProjList(); } catch (e) { opfErr("renderProjList", e); }
  if (id === "world") { try { buildWorldSide(); renderWorldSide(); } catch (e) {} }
  if (id === "stw") { try { stwRenderPage(); } catch (e) {} }
  if (id === "library") { try { libRender(); } catch (e) {} }
  if (id === "char") { try { renderCharPage(); } catch (e) {} }
  if (id === "destiny") { try { renderDestinyPage(); } catch (e) {} }
  if (id === "regex") { try { rxRenderItems(); } catch (e) {} }
  if (id === "shixian") { try { renderShxWb(); renderShxMsgs(); shxRenderMem(); } catch (e) {} }
  if (id === "atelier") { try { atlRender(); } catch (e) {} }
  // 手机端：切页完成后收起导航抽屉（MOBILE-SPEC §4）
  if (isMobileShell()) closeMobileNav();
}
function currentPage(){ return getSettings().activePage || "preset"; }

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

