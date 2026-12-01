// 命定系统工坊接线验收：确认页面注册、绑定、缓存、渲染五处接线都在
const fs = require('fs');
const path = require('path');
const SRC = '开局预设生成器/index.js';
const s = fs.readFileSync(SRC, 'utf8');
// v1.18.3 更新：v1.18.1 起页名去掉了页码圆圈，⑤ 正则工坊 / ⑦ 核心精修 变成
// 「命定系统」页内子标签（不再作为独立导航项）。断言按**现在的**真实结构写，
// 并额外锁死"圆圈没了 + 正则工坊确实挂在命定系统域里"，而不是把旧标签放宽。
const checks = [
  ['PAGE_DEFS 注册 命定系统', /id:\s*"destiny",label:\s*"命定系统"/],
  ['PAGE_DEFS 注册 正则工坊（页）', /id:\s*"regex",\s*label:\s*"正则工坊"/],
  ['DOMAINS 把 正则工坊 挂在命定系统域内', /pages:\s*\["destiny",\s*"refine",\s*"regex"\]/],
  ['DOMAINS 子标签含 命定核心/核心精修/正则工坊', /tabs:\s*\[\{\s*id:\s*"destiny",\s*label:\s*"命定核心"\s*\},\s*\{\s*id:\s*"refine",\s*label:\s*"核心精修"\s*\},\s*\{\s*id:\s*"regex",\s*label:\s*"正则工坊"\s*\}\]/],
  ['页名不再带页码圆圈', null],
  ['buildShell 挂载 RX_HTML', /p\.id === "regex"\)\s*\{\s*\n\s*d\.innerHTML = RX_HTML;/],
  ['buildShell 调用 bindRxPage', /try \{ bindRxPage\(\); \}/],
  ['switchPage 正则页渲染', /if \(id === "regex"\) \{ try \{ rxRenderItems\(\); \}/],
  ['renderRunButtons 同步正则按钮', /rxSetButtons\(\);/],
  ['boot 恢复正则草稿', /try \{ rxCacheRestore\(\); \}/],
  ['正则独立缓存键', /var LS_RX_KEY = NS \+ "_regexdraft_v1";/],
  ['PAGE_DEFS 注册 与始弦聊天', /id:\s*"shixian",label:\s*"与始弦聊天"/],
  ['buildShell 挂载 SHX_HTML', /p\.id === "shixian"\)\s*\{\s*\n\s*d\.innerHTML = SHX_HTML;/],
  ['buildShell 调用 bindShxPage', /try \{ bindShxPage\(\); \}/],
  ['switchPage 聊天页渲染', /if \(id === "shixian"\) \{ try \{ renderShxWb\(\)/],
  ['renderRunButtons 同步聊天按钮', /var sb = getEl\('opf-shx-send'\);/],
  ['boot 初始化聊天配置', /try \{ shxInit\(\); shxLoadCfgToUi\(\); \}/],
  ['聊天独立设置键', /var LS_SHX_KEY = NS \+ '_shixiancfg_v1';/],
  ['聊天 IndexedDB 库', /var SHX_DB_NAME = NS \+ '_shixian';/],
  ['正则页状态行', /id="opf-rx-statusline"/],
  ['结构由代码生成', /function rxSkeleton\(item, f\)/],
  ['按档位分段', /function rxCssParts\(f, tierTarget\)/],
  ['截断检测', /function rxBraceDelta\(css\)/],
  ['超时重试与退避', /setTimeout\(r, 1200 \* attempt\)/],
  ['524 诊断', /function rxDiagError\(err\)/],
  ['经服务端转发+流式', /\/api\/backends\/chat-completions\/generate/],
  ['直连 Google 原生协议', /streamGenerateContent\?alt=sse/],
  ['SSE 双形状解析', /function rxSseText\(obj\)/],
  ['自适应缩段', /shrink = Math\.max\(0\.35, shrink \* 0\.5\)/],
  ['连通性自检', /async function rxPing\(\)/],
  ['零配置默认档', /酒馆主 API（零配置·推荐）/],
  ['自定义字段渐进披露', /id="opf-rx-cfg-server"/],
  ['传输切换同步 UI', /function rxSyncTransportUi\(\)/],
  ['主 API 按段限长', /responseLength: Number\(o\.maxTokens\)/],
  ['传输可用性判定', /function rxTransportUsable\(cfg\)/],
  ['不静默改写配置', /rxForceSt = !rxTransportUsable\(cfgNow\)/],
  ['一键读酒馆反代设置', /function rxPullFromTavern\(\)/],
  ['读酒馆 DOM 字段', /getEl\('openai_reverse_proxy'\)/],
  ['buildShell 挂载 DEST_HTML', /p\.id === "destiny"\)\s*\{\s*\n\s*d\.innerHTML = DEST_HTML;/],
  ['buildShell 调用 bindDestinyPage', /try \{ bindDestinyPage\(\); \}/],
  ['switchPage 切页渲染', /if \(id === "destiny"\) \{ try \{ renderDestinyPage\(\); \}/],
  ['renderRunButtons 同步按钮', /destSetAllButtons\(\);/],
  ['boot 恢复草稿', /try \{ destDraftRestore\(\); \}/],
  ['独立缓存键', /var LS_DEST_KEY = NS \+ "_destinydraft_v1";/],
  ['CSS 段', /#opf-dest-out\{max-height:56vh/],
  ['DEST_HTML id 齐全', null],
  ['DEST 函数定义齐全', null]
];
const ids = ['demand', 'ref', 'run', 'link', 'final', 'lint', 'std', 'ejsstd', 'ejs', 'new', 'copy', 'metacopy', 'steps', 'report', 'outnote', 'out', 'standard', 'ejsstandard'];
const fns = ['destInit', 'bindDestinyPage', 'destSystemContent', 'destUser0', 'destSetSeg', 'destSetSegUi', 'renderDestSegOut',
  'renderDestSteps', 'renderDestinyPage', 'destNoteText', 'toggleDestStandard', 'toggleDestEjsStandard', 'toggleDestEjs',
  'destSegs', 'destSegPrompt', 'destEjsOn', 'destEjsTags', 'destEjsBraceDelta', 'destCallArgs', 'destEjsLint',
  'destSetAllButtons', 'runDestDraft', 'runDestSeg', 'runDestFrom',
  'refineDestSeg', 'suggestDestDir', 'renderDestChips', 'runDestLinkage', 'destCoreNameGuess', 'finalizeDest',
  'extractDestEntry', 'destSlotValue', 'destTierPrices', 'destSectionLines', 'destLangSection', 'destLint', 'reLintDest', 'clearDest', 'destCopyText',
  'copyDestOut', 'copyDestMeta', 'destDraftCacheSave', 'destDraftRestore'];
let fail = 0;
for (const [name, re] of checks) {
  if (re === null) continue;
  const ok = re.test(s);
  if (!ok) fail++;
  console.log((ok ? '  OK   ' : '  FAIL ') + name);
}
// 反向断言：页名/子标签里不得再出现页码圆圈（v1.18.1 用户反馈"圆圈数字不好看"）
const noCircled = !/label:\s*"[①-⑩]/.test(s);
console.log((noCircled ? '  OK   ' : '  FAIL ') + '页名不再带页码圆圈');
if (!noCircled) fail++;
const html = (s.match(/var DEST_HTML = '([\s\S]*?)';\n/) || [])[1] || '';
const missIds = ids.filter(id => html.indexOf('id="opf-dest-' + id + '"') < 0);
console.log((missIds.length ? '  FAIL ' : '  OK   ') + 'DEST_HTML id 齐全' + (missIds.length ? '（缺 ' + missIds.join(', ') + '）' : '（' + ids.length + ' 个）'));
if (missIds.length) fail++;
const missFn = fns.filter(fn => !new RegExp('function ' + fn + '\\s*\\(').test(s));
console.log((missFn.length ? '  FAIL ' : '  OK   ') + 'DEST 函数定义齐全' + (missFn.length ? '（缺 ' + missFn.join(', ') + '）' : '（' + fns.length + ' 个）'));
if (missFn.length) fail++;

// 每个被引用的 id 都必须存在（防止 getEl(...) 拿到 null 后 addEventListener 抛错）
const usedIds = [...new Set([...s.matchAll(/getEl\('(opf-dest-[a-z]+)'\)/g)].map(m => m[1]))];
const orphan = usedIds.filter(id => html.indexOf('id="' + id + '"') < 0);
console.log((orphan.length ? '  FAIL ' : '  OK   ') + '脚本引用的 destiny id 均已在 HTML 中定义' + (orphan.length ? '（孤儿 ' + orphan.join(', ') + '）' : '（' + usedIds.length + ' 个）'));
if (orphan.length) fail++;

// 版本一致性
const readVer = f => JSON.parse(fs.readFileSync(f, 'utf8')).version;
const v1 = readVer('开局预设生成器/manifest.json');
// 分发副本只在工作区布局存在；仓库布局（无 opening-preset-forge）跳过镜像比对
const DIST_MF = '开局预设生成器/opening-preset-forge/manifest.json';
if (fs.existsSync(DIST_MF)) {
  const v2 = readVer(DIST_MF);
  console.log('  manifest 版本：' + v1 + ' / 镜像 ' + v2 + (v1 === v2 ? '' : '  ← 不一致'));
  if (v1 !== v2) fail++;

  // 镜像同步
  const a = fs.readFileSync(SRC), b = fs.readFileSync('开局预设生成器/opening-preset-forge/index.js');
  const same = a.equals(b);
  console.log((same ? '  OK   ' : '  WARN ') + 'opening-preset-forge/ 镜像与源文件' + (same ? '一致' : '不一致（zip 分发副本需同步）'));
} else {
  console.log('  manifest 版本：' + v1 + '（仓库布局无分发副本，跳过镜像比对）');
}

console.log(fail ? '\n验收失败：' + fail + ' 项' : '\n全部接线验收通过');
process.exit(fail ? 1 : 0);
