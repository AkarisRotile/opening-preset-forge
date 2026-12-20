//@module 98-guide — 内置新手引导与分页面复习教程（可跳过 / 任意页可随时重开）
// ============================================================================
// 面向 The-poem-of-destiny/Destined-Poem-Card 的官方新手引导：
// - 首次打开面板自动弹出（可一键跳过，记入 localStorage opf_guide_done_v1）
// - 顶部 HUD 挂载「? 引导」按钮，自动识别当前页展示专属操作步骤与避坑提示
// - 弹窗内可自由切换全部 11 个页面教程随时复习；零外部依赖，安全 textContent 渲染
// ============================================================================
var OPF_GUIDE_KEY = "opf_guide_done_v1";
var OPF_GUIDE_UPSTREAM_URL = "https://github.com/The-poem-of-destiny/Destined-Poem-Card";

var OPF_GUIDE_PAGES = {
  preset: {
    title: "01 开局预设",
    sub: "六段式生成你的专属开局（技能 / 装备 / 道具 / 资产 / 背景 / JSON）",
    steps: [
      "先在左上角「开局需求」写清楚人物定位、起始地点、性格倾向与限制条件。",
      "去「故事基调」选三档基调与 16 种开局题材（如公会前台、远航商船、灰雾侦探、没落领主）。",
      "点「生成初稿」分六段稳妥产出，或用「极速模式」一次性快速出稿；不满意哪段就单独精修哪段。",
      "生成后留意合规自检提示，确认无误即可导出或复制预设 JSON。"
    ],
    tips: [
      "上游 V4.3.4 规范：品质只用中文七等（普通/优良/稀有/史诗/传说/神话/唯一），不要带「级」字。",
      "新开局资源上限尽量使用固定数值，不要写百分比。"
    ]
  },
  library: {
    title: "09 自备开局",
    sub: "管理个人可复用的技能、装备、道具、资产与伙伴库",
    steps: [
      "点「＋ 新建库」按流派建立自己的素材库，勾选锁定后在「开局预设」生成时会自动注入。",
      "支持导入/导出「捏物包（fated-opening-templates）」。",
      "点每行右侧「V4.3.4」按钮，可按上游 ContentPack（destiny-start-content）标准导出，并自动估算转生点与检查品质格式。"
    ],
    tips: [
      "上游 V4.3.4 固定计价参考：装备/物品/技能 20/50/80/160/330/790/666；资产 160/300/600/1120/1930/2760/666。",
      "导出 ContentPack 时会自动剔除派生 cost / isCustom 字段，符合上游契约。"
    ]
  },
  world: {
    title: "02 世界书",
    sub: "导入并勾选参考世界书，按优先级整条注入",
    steps: [
      "点「导入文件」载入官方角色卡世界书 JSON 或自制 DLC（支持多本叠加，重复导入同名书自动刷新并保留勾选）。",
      "分类自动识别 [本体] 与 [DLC] 标签，兼容上游新分类「世界与事件 / 玩法机制 / 美化与优化」。",
      "超字符预算时按「常驻优先 + order 从大到小」整条注入/整条省去，绝不半条截断。",
      "多本 DLC 并存时，点工具栏「冲突雷达」一键查出重名系统核心、重复包裹标签、重复注释名与常驻 order 撞车。"
    ],
    tips: [
      "第一次使用建议只勾选常驻条目，或打开「快速开局」按地点自动匹配相关地区条目。"
    ]
  },
  stw: {
    title: "10 酒馆世界书",
    sub: "直接管理 SillyTavern worlds 目录里的世界书文件",
    steps: [
      "可按关键字筛选世界书，并查看被角色卡/其他世界书引用的标签。",
      "删除前插件会强制整本备份至本地回收站，误删可随时单本一键恢复。"
    ],
    tips: [
      "整理前建议先核对引用标签，避免误删角色卡正在使用的主世界书。"
    ]
  },
  char: {
    title: "03 二创角色",
    sub: "六段式产出角色卡 YAML DLC 条目",
    steps: [
      "写清角色定位、性格、外貌、战斗风格与背景要求。",
      "不知怎么让角色自然登场？点顶栏「🪝 相遇钩子」，一键插入「偶遇场景 + 势力交集 + 好感三阶段态度」模板。",
      "按六段式生成后，可对单段做定点精修，出错随时点「↩ 撤销上次改动」。"
    ],
    tips: [
      "上游 V4.3.4 规范：神祇不要误写为「神祗」；非东方角色尽量少用修仙措辞。"
    ]
  },
  destiny: {
    title: "04.1 命定核心",
    sub: "7 段标准流水线 / 可选 10 段 EJS 重型核心",
    steps: [
      "先确定系统名、核心灵名与核心主题，再逐段生成（契约/FP/命定之灵/语言格式/变量槽）。",
      "重大修改前建议点顶栏「📌 打快照」存一个带名字的里程碑，改崩了随时「⏪ 回快照」。",
      "导出前必点「📋 投稿总检」：一次性检查十槽顺序、EJS 语法、<% %> 内宏污染、品质带“级”字与最新 DLC 命名模板。"
    ],
    tips: [
      "「去古风/修仙措辞体检」默认为关闭开关，东方/古风核心保持关闭即可。",
      "不确定 EJS 怎么工作时保持「EJS 重型核心」关闭，标准 7 段就已足够稳定。"
    ]
  },
  refine: {
    title: "04.2 核心精修",
    sub: "面向长文本的补丁式最小侵入改造",
    steps: [
      "贴入需要优化的原有长文本核心，先执行「分析 → 规划」，让模型只定位要改的部分。",
      "使用锚点定位补丁进行局部替换，原文永不被整段盲目覆盖。",
      "应用补丁后核对逐行 Diff 保真报告，确认没有误删既有设定。"
    ],
    tips: [
      "一次改太多容易翻车，建议拆成小步逐项执行。"
    ]
  },
  regex: {
    title: "04.3 正则工坊",
    sub: "自动解析语言格式 + 生成对话美化正则与实时沙箱预览",
    steps: [
      "从命定核心页一键带入核心文本，先「脚本解析（离线）」或「AI 解析」生成锁定匹配式。",
      "再生成美化 CSS 替换体，并通过「自检 / 自动修复」补齐 maxDepth: 999、prefers-reduced-motion 动效降级等规范。",
      "预览区上方支持一键切换「深色 / 浅色底预览」和「🎭 全情绪预览墙」，当场验清所有情绪配色与对比度。"
    ],
    tips: [
      "酒馆中 maxDepth: null 等同于仅最近 10 层；本工坊已默认设为 999 覆盖全楼层。",
      "避免使用 color-mix()，旧版 Safari/WebView 容易不兼容。"
    ]
  },
  shixian: {
    title: "06 与始弦聊天",
    sub: "与酒馆主聊天记录完全隔离的独立对谈空间",
    steps: [
      "适合用来头脑风暴角色灵感、讨论世界观设定、临时核对规则细节。",
      "拥有独立的短期对话窗口与长期记忆压缩，不会污染你的正式剧情存档。"
    ],
    tips: [
      "遇到超长设定讨论时，可以定期执行压缩以保持回复质量。"
    ]
  },
  atelier: {
    title: "08 造物工坊",
    sub: "单件造物 YAML 工作台（技能/装备/道具/资产/种族/地区）",
    steps: [
      "选择造物类别（区分主动/被动技能模板），输入概念概要生成结构化 YAML。",
      "支持分空间归档、世界规则交火分析与多步撤回。"
    ],
    tips: [
      "材料与半成品建议只写 DC 修正和材料特性，不要附加战斗增减伤词条。"
    ]
  },
  settings: {
    title: "11 设置",
    sub: "三档生成传输通道 + 四套视觉主题 + 全局字号",
    steps: [
      "选择顺手的生成通道：酒馆主 API、服务端转发（MakerSuite/VertexAI 流式），或浏览器直连（OpenAI/Gemini 协议）。",
      "顶部可随时切换四套主题：P3R 影时间、P5R 预告信、P4G 深夜电视、简约版（长文护眼首选）。",
      "字号支持 小 / 标准 / 大 / 特大 四档，并会自动记忆到当前浏览器。"
    ],
    tips: [
      "遇到 429/5xx 等临时网关报错时，插件会自动重试；长时间创作推荐开启流式通道。"
    ]
  }
};

function opfGuideCssInject() {
  if (getEl("opf-guide-style")) return;
  var st = document.createElement("style");
  st.id = "opf-guide-style";
  st.textContent = [
    "#opf-guide-btn{margin-left:6px;flex:none;cursor:pointer;border:1px solid rgba(255,255,255,.28);background:rgba(0,0,0,.28);color:inherit;border-radius:8px;padding:4px 9px;font-size:12px;line-height:1.2}",
    "#opf-guide-btn:hover{background:rgba(255,255,255,.14)}",
    "#opf-guide-mask{position:fixed;inset:0;z-index:2147483000;background:rgba(6,8,14,.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px}",
    "#opf-guide-card{width:min(760px,96vw);max-height:86vh;display:flex;flex-direction:column;border-radius:14px;border:1px solid rgba(255,255,255,.18);background:#151822;color:#f3f4f8;box-shadow:0 22px 60px rgba(0,0,0,.6);overflow:hidden;font-family:'Microsoft YaHei','PingFang SC',system-ui,sans-serif}",
    "#opf-guide-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.12)}",
    "#opf-guide-head h3{margin:0;font-size:16px}",
    "#opf-guide-tabs{display:flex;flex-wrap:wrap;gap:6px;padding:10px 18px;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(0,0,0,.18)}",
    ".opf-guide-tab{border:1px solid rgba(255,255,255,.18);background:transparent;color:#c9cfdc;border-radius:999px;padding:3px 10px;font-size:11.5px;cursor:pointer}",
    ".opf-guide-tab.active,.opf-guide-tab:hover{background:#d0b882;color:#171612;border-color:#d0b882;font-weight:700}",
    "#opf-guide-body{padding:16px 18px;overflow-y:auto;line-height:1.7;font-size:13.5px}",
    "#opf-guide-body h4{margin:0 0 4px;font-size:15px;color:#f2dfad}",
    "#opf-guide-body .sub{color:#aeb6c8;font-size:12.5px;margin-bottom:12px}",
    "#opf-guide-body ol{margin:0 0 12px;padding-left:20px}",
    "#opf-guide-body li{margin-bottom:6px}",
    ".opf-guide-tips{padding:10px 12px;border-radius:10px;background:rgba(208,184,130,.1);border:1px solid rgba(208,184,130,.32);font-size:12.5px;color:#f4e6c2}",
    ".opf-guide-tips div{margin-bottom:4px}",
    ".opf-guide-tips div:last-child{margin-bottom:0}",
    "#opf-guide-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 18px;border-top:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.16)}",
    "#opf-guide-foot a{color:#9cc9ff;font-size:12px;text-decoration:none}",
    "#opf-guide-foot a:hover{text-decoration:underline}",
    ".opf-guide-act{border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:6px 13px;font-size:12.5px;cursor:pointer}",
    ".opf-guide-act.primary{background:#d0b882;color:#171612;border-color:#d0b882;font-weight:700}"
  ].join("");
  document.head.appendChild(st);
}

function opfGuideMarkDone() {
  try { localStorage.setItem(OPF_GUIDE_KEY, "1"); } catch (e) {}
}
function opfGuideIsDone() {
  try { return localStorage.getItem(OPF_GUIDE_KEY) === "1"; } catch (e) { return false; }
}
function opfGuideActivePage() {
  try {
    var p = (getSettings && getSettings().activePage) || "preset";
    return OPF_GUIDE_PAGES[p] ? p : "preset";
  } catch (e) { return "preset"; }
}
function opfGuideClose() {
  var m = getEl("opf-guide-mask");
  if (m && m.parentNode) m.parentNode.removeChild(m);
}
function opfGuideOpen(pageId, isWelcome) {
  opfGuideCssInject();
  opfGuideClose();
  var curId = (pageId && OPF_GUIDE_PAGES[pageId]) ? pageId : opfGuideActivePage();

  var mask = document.createElement("div"); mask.id = "opf-guide-mask";
  var card = document.createElement("div"); card.id = "opf-guide-card";
  var head = document.createElement("div"); head.id = "opf-guide-head";
  var h3 = document.createElement("h3");
  h3.textContent = isWelcome ? "✦ 欢迎使用《始弦的魔法大典》· 新手引导" : "✦ 页面教程与复习 · 始弦的魔法大典";
  var xBtn = document.createElement("button"); xBtn.type = "button"; xBtn.className = "opf-guide-act"; xBtn.textContent = "关闭";
  xBtn.addEventListener("click", opfGuideClose);
  head.appendChild(h3); head.appendChild(xBtn);

  var tabs = document.createElement("div"); tabs.id = "opf-guide-tabs";
  var body = document.createElement("div"); body.id = "opf-guide-body";

  function renderBody(pid, welcomeMode) {
    body.textContent = "";
    tabs.querySelectorAll(".opf-guide-tab").forEach(function (b) {
      b.classList.toggle("active", !welcomeMode && b.getAttribute("data-gid") === pid);
    });
    if (welcomeMode) {
      var wt = document.createElement("h4"); wt.textContent = "三步快速上手（面向官方 Destined-Poem-Card）";
      var ws = document.createElement("div"); ws.className = "sub";
      ws.textContent = "你可以随时跳过本引导；之后在任意页面点顶部「? 引导」即可单独打开该页教程复习。";
      var ol0 = document.createElement("ol");
      [
        "前往「11 设置」选择生成通道（推荐服务端转发或直连流式），并可切换四套皮肤与字号。",
        "前往「02 世界书」导入/勾选参考世界书（多本 DLC 可点「冲突雷达」防撞车）。",
        "前往「01 开局预设 / 03 二创角色 / 04 命定系统 / 08 造物工坊」开始创作，导出前可点「投稿总检」。"
      ].forEach(function (txt) {
        var li = document.createElement("li"); li.textContent = txt; ol0.appendChild(li);
      });
      var tip0 = document.createElement("div"); tip0.className = "opf-guide-tips";
      var td0 = document.createElement("div");
      td0.textContent = "提示：点击上方任意页签可立刻查看该页的详细操作步骤与 V4.3.4 避坑要点。";
      tip0.appendChild(td0);
      body.appendChild(wt); body.appendChild(ws); body.appendChild(ol0); body.appendChild(tip0);
      return;
    }
    var g = OPF_GUIDE_PAGES[pid] || OPF_GUIDE_PAGES.preset;
    var t = document.createElement("h4"); t.textContent = g.title;
    var s = document.createElement("div"); s.className = "sub"; s.textContent = g.sub;
    var ol = document.createElement("ol");
    g.steps.forEach(function (stText) { var li = document.createElement("li"); li.textContent = stText; ol.appendChild(li); });
    body.appendChild(t); body.appendChild(s); body.appendChild(ol);
    if (g.tips && g.tips.length) {
      var tips = document.createElement("div"); tips.className = "opf-guide-tips";
      g.tips.forEach(function (tt) { var dv = document.createElement("div"); dv.textContent = "• " + tt; tips.appendChild(dv); });
      body.appendChild(tips);
    }
  }

  Object.keys(OPF_GUIDE_PAGES).forEach(function (pid) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "opf-guide-tab";
    b.setAttribute("data-gid", pid);
    b.textContent = OPF_GUIDE_PAGES[pid].title;
    b.addEventListener("click", function () { renderBody(pid, false); });
    tabs.appendChild(b);
  });

  var foot = document.createElement("div"); foot.id = "opf-guide-foot";
  var link = document.createElement("a");
  link.href = OPF_GUIDE_UPSTREAM_URL; link.target = "_blank"; link.rel = "noopener noreferrer";
  link.textContent = "↗ 官方角色卡仓库（Destined-Poem-Card）";
  var btnBox = document.createElement("div"); btnBox.style.display = "flex"; btnBox.style.gap = "8px";
  var skipBtn = document.createElement("button"); skipBtn.type = "button"; skipBtn.className = "opf-guide-act";
  skipBtn.textContent = isWelcome ? "跳过引导（不再自动弹出）" : "不再自动弹出";
  skipBtn.addEventListener("click", function () { opfGuideMarkDone(); opfGuideClose(); });
  var curBtn = document.createElement("button"); curBtn.type = "button"; curBtn.className = "opf-guide-act primary";
  curBtn.textContent = isWelcome ? "查看当前页教程" : "知道了";
  curBtn.addEventListener("click", function () {
    opfGuideMarkDone();
    if (isWelcome) { isWelcome = false; renderBody(curId, false); curBtn.textContent = "知道了"; }
    else { opfGuideClose(); }
  });
  btnBox.appendChild(skipBtn); btnBox.appendChild(curBtn);
  foot.appendChild(link); foot.appendChild(btnBox);

  card.appendChild(head); card.appendChild(tabs); card.appendChild(body); card.appendChild(foot);
  mask.appendChild(card);
  mask.addEventListener("click", function (ev) { if (ev.target === mask) opfGuideClose(); });
  document.body.appendChild(mask);
  renderBody(curId, !!isWelcome);
}

function opfGuideMountButton() {
  if (getEl("opf-guide-btn")) return;
  opfGuideCssInject();
  var hud = document.querySelector("#opf-shell .opf-hud") || document.querySelector(".opf-hud");
  if (!hud) return;
  var btn = document.createElement("button");
  btn.type = "button"; btn.id = "opf-guide-btn";
  btn.textContent = "? 引导";
  btn.title = "打开当前页面的教程与避坑复习";
  btn.addEventListener("click", function () { opfGuideOpen(opfGuideActivePage(), false); });
  hud.appendChild(btn);
}

function opfGuideInit() {
  try { opfGuideMountButton(); } catch (e) {}
  if (!opfGuideIsDone()) {
    setTimeout(function () { try { if (!getEl("opf-guide-mask")) opfGuideOpen(opfGuideActivePage(), true); } catch (e) {} }, 400);
  }
}
