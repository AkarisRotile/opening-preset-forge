// 舞台外壳（v2.0-A）：与 tools/ui-preview/v2-persona-demo.html 同构
// 重点：HUD（API/WB 预算/四主题/字号）+ rail 菜单 + canvas 页面区；11 个页面钩子全在；
// 主题键 frost/astral/clock/minimal（前三键向后兼容）；全局字号写 #opf-shell.dataset.fs。
// 旧巨型皮肤（OPF_SKIN_CSS）与 60ms 全量按钮重写观察器必须消失。
import fs from 'node:fs';
import { installBrowserStubs, loadExtension, readExtensionSource, cleanupTemp } from './lib/harness.mjs';

const src = readExtensionSource();
const src40 = fs.readFileSync('开局预设生成器/src/40-shell.js', 'utf8');
const src95 = fs.readFileSync('开局预设生成器/src/95-ui-skin.js', 'utf8');
const src96 = fs.readFileSync('开局预设生成器/src/96-mobile.js', 'utf8');
const src97 = fs.readFileSync('开局预设生成器/src/97-mobile-pages.js', 'utf8');
installBrowserStubs();
const m = await loadExtension([
  'PAGE_DEFS', 'PAGE_WORDS', 'NAV_GROUPS', 'NAV_GROUP_EN', 'CREATE_TYPES', 'DOMAINS',
  'domainOfPage', 'domainByNav', 'isCreateType', 'OPF_THEMES', 'OPF_FONT_SIZES',
  'DEFAULT_SETTINGS', 'opfThemeKey', 'opfFontSizeKey', 'opfSetFontSize', 'opfWbBudget',
  'buildShell', 'switchPage', 'renderSubbar'
]);
console.log('ES 模块语义校验：通过');

let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('\n===== 1. 页面与导航：11 个页面 id 都有落点 =====');
const pageIds = m.PAGE_DEFS.map(p => p.id);
ok(pageIds.join() === 'preset,library,world,stw,char,destiny,regex,shixian,refine,atelier,settings', 'PAGE_DEFS 仍是 11 页', pageIds.join(','));
const navIds = m.NAV_GROUPS.reduce((a, g) => a.concat(g.items), []);
const domainIds = m.DOMAINS.reduce((a, d) => a.concat(d.pages), []);
const reachable = {};
navIds.concat(domainIds).forEach(id => { reachable[id] = 1; });
ok(pageIds.every(id => reachable[id]), 'NAV_GROUPS + 领域子页覆盖全部 11 个页面 id', Object.keys(reachable).join(','));
const createGroup = m.NAV_GROUPS.filter(g => g.title === '创作')[0];
ok(!!createGroup && createGroup.items.join() === 'preset,library,char,destinyhub', '创作组仍是 4 个并列入口', createGroup ? createGroup.items.join(',') : '（无）');
ok(m.NAV_GROUPS.some(g => g.items.indexOf('atelier') >= 0), '造物工坊在导航里');
ok(m.NAV_GROUPS.some(g => g.items.indexOf('shixian') >= 0), '与始弦聊天在导航里');
ok(m.NAV_GROUPS.some(g => g.items.indexOf('world') >= 0) && m.NAV_GROUPS.some(g => g.items.indexOf('settings') >= 0), '世界书 / 设置在导航里（v2.0-A 明确覆盖 11 页）');
ok(m.DOMAINS.length === 1 && m.DOMAINS[0].nav === 'destinyhub', '命定系统仍用领域（页内子标签）');
ok(m.DOMAINS[0].pages.join() === 'destiny,refine,regex', '领域覆盖 destiny / refine / regex');
ok(m.CREATE_TYPES.map(t => t.id).join() === 'preset,char,destiny', '带工程草稿的流水线仍是三条');
ok(/g\.items\.forEach/.test(src40) && /d\.tabs\.forEach/.test(src40), 'buildShell 渲染分组 + 领域子页命令（#opf-tab-<id>）');
ok(/id = "opf-tab-" \+ id/.test(src40), '导航按钮 id 是 opf-tab-<id>');
ok(/opfNavParentButton\(d\)/.test(src40) && /className = "opf-cmd is-parent"/.test(src40), '领域父项走 opfNavParentButton，挂 is-parent');
ok(/id = "opf-submenu-" \+ d\.nav/.test(src40) && /className = "opf-submenu"/.test(src40) && /setAttribute\("data-parent", d\.nav\)/.test(src40), '子项收进 #opf-submenu-<nav>.opf-submenu[data-parent]');
ok(/opfEl\("span", "opf-cmd-caret", "\\u25BE"\)/.test(src40), '父项带 .opf-cmd-caret（▾）');
ok(/t\.num \|\| PAGE_NUMS\[t\.id\]/.test(src40), '子项编号优先取 tabs[].num（04.1/04.2/04.3）');
ok(m.DOMAINS[0].tabs.map(t => t.num).join() === '04.1,04.2,04.3', '命定三子项编号为 04.1 / 04.2 / 04.3', m.DOMAINS[0].tabs.map(t => t.num).join(','));
ok(m.DOMAINS[0].parentNum === '04' && m.DOMAINS[0].collapseKey === 'destinyMenuCollapsed', '父项编号 04，折叠态键 destinyMenuCollapsed');
ok(/id = "opf-page-" \+ p\.id/.test(src40), '页面容器 id 是 opf-page-<id>');
ok(/id = "opf-projlist"/.test(src40) && /rail\.appendChild\(proj\)/.test(src40), '工程草稿 #opf-projlist 仍挂在 rail 内');

console.log('\n===== 2. 舞台骨架：backdrop + HUD + stage(rail/canvas) =====');
ok(/"opf-backdrop"/.test(src40) && /"opf-motif"/.test(src40) && /"opf-bg-word"/.test(src40), '背景：.opf-backdrop > .opf-motif + .opf-bg-word');
ok(/var PAGE_WORDS = \{/.test(src40), '切页英文大字表 PAGE_WORDS 存在');
['PROLOGUE', 'DESTINY', 'SHIXIAN', 'ATELIER', 'WORLD'].forEach(w => ok(m.PAGE_WORDS && Object.keys(m.PAGE_WORDS).some(k => m.PAGE_WORDS[k] === w), '英文大字含 ' + w));
ok(/id = "opf-bg-word"/.test(src40) && /bgWord\.textContent = PAGE_WORDS\[id\]/.test(src40), '切页更新 .opf-bg-word 文案');
ok(/"opf-hud"/.test(src40) && /id = "opf-hud"/.test(src40), 'HUD 容器 .opf-hud 存在');
ok(/"opf-hud-api"/.test(src40) && /opfTransportShort/.test(src40) && /opf-hud-api-text/.test(src40), 'HUD API 胶囊显示实际传输/模型');
ok(/switchPage\("settings"\)/.test(src40), 'API 胶囊点击去设置页');
ok(/"opf-hud-wb"/.test(src40) && /"opf-gauge"/.test(src40) && /opf-hud-wb-bar/.test(src40), 'HUD WB 胶囊带 .opf-gauge 进度条');
ok(/function opfWbBudget/.test(src40) && /ST\.wb/.test(src40) && /capChars/.test(src40), 'WB 预算按已勾选世界书字符数 vs settings.capChars 真实计算');
ok(/switchPage\("world"\)/.test(src40), 'WB 胶囊点击去世界书页');
ok(/id = "opf-hud-theme"/.test(src40) && /data-theme/.test(src40) && /opf-theme-btn/.test(src40), 'HUD 四主题按钮 .opf-theme-btn[data-theme]');
ok(/id = "opf-hud-fs"/.test(src40) && /opf-hud-fs-minus/.test(src40) && /opf-hud-fs-plus/.test(src40), 'HUD 字号 A− / A+ 调节');
ok(/"opf-hud-toggle"/.test(src40) && /opfHudSetCollapsed/.test(src40) && /opf-hud-collapsed/.test(src40), 'HUD 收起按钮 + 收起态类');
ok(/"opf-shell-close"/.test(src40) && /hidePanel\(\)/.test(src40), 'HUD 关闭按钮');
ok(/"opf-stage"/.test(src40) && /"opf-rail"/.test(src40) && /"opf-canvas"/.test(src40), '舞台：.opf-stage > .opf-rail + .opf-canvas');
ok(/"opf-emblem"/.test(src40) && /"opf-emblem-en"/.test(src40) && /"opf-emblem-cn"/.test(src40), 'rail 顶部有 .opf-emblem 品牌块');
ok(/nav\.className = "opf-menu"/.test(src40), '导航容器是 nav.opf-menu');
ok(/id = "opf-pages"/.test(src40) && /id = "opf-subbar"/.test(src40), 'canvas 含 #opf-pages 与过渡期 #opf-subbar');
ok(/canvas\.appendChild\(subbar\)/.test(src40) && /canvas\.appendChild\(pages\)/.test(src40), '两者都挂在 .opf-canvas 里');

console.log('\n===== 3. 主题 / 字号（向后兼容 + 持久化） =====');
ok(m.OPF_THEMES.map(t => t.id).join() === 'frost,astral,clock,minimal', '主题键为 frost / astral / clock / minimal（前三键向后兼容）', m.OPF_THEMES.map(t => t.id).join(','));
ok(/P3R/.test(src40) && /P5R/.test(src40) && /P4G/.test(src40) && /简约版/.test(src40), '四主题文案：P3R 影时间 / P5R 预告信 / P4G 深夜电视 / 简约版');
ok(m.opfThemeKey() === 'frost', '默认主题 frost（无效值回落）');
ok(m.OPF_FONT_SIZES.map(f => f.id).join() === 'sm,md,lg,xl', '字号档 sm / md / lg / xl');
ok(m.DEFAULT_SETTINGS.uiFontSize === 'md', 'DEFAULT_SETTINGS.uiFontSize 默认 md');
ok(/\.dataset\.fs = id/.test(src40), '字号写到 #opf-shell.dataset.fs');
ok(/function opfShellApplyFontSize[\s\S]{0,420}?saveSettings/.test(src40), '字号变更 saveSettings 持久化');
ok(/"opf-ui-fs"/.test(src40) && /"opf-fs-pick"/.test(src40), '设置页有 #opf-ui-fs 字号选择器');
ok(/opfSkinTheme\(\)/.test(src95) && /opfSkinThemeUI\(\)/.test(src95) && /opfSkinBoot\(\)/.test(src95), '95 保留主题应用 / 设置页主题选择 / 启动入口');
ok(!/var OPF_SKIN_CSS/.test(src95) && !/var OPF_LAYOUT_FIX_CSS/.test(src95), '95 已删除巨型皮肤字符串（无 var 声明）');
ok(src95.split('\n').length < 120, '95-ui-skin.js < 120 行', src95.split('\n').length + ' 行');

m.opfSetFontSize('lg', false);
ok(m.opfFontSizeKey() === 'lg', 'opfSetFontSize 生效（内存设置）');
m.opfSetFontSize('md', false);

console.log('\n===== 4. HUD 数据 / 预算 =====');
const b0 = m.opfWbBudget();
ok(b0 && b0.cap === 30000 && b0.chars === 0 && b0.pct === 0, '无世界书时预算 0 / 30000', JSON.stringify(b0));
ok(/renderWorldSide|updateSendText|renderMetaStatus/.test(src40) && /opfHudHookWorldbook/.test(src40), '世界书勾选/渲染后刷新 HUD（wrapper，非定时器）');
ok(!/setInterval\([^)]*opfHudRefresh/.test(src40), 'HUD 刷新不用高频定时器');

console.log('\n===== 5. 业务绑定不得删减 =====');
['bindPanel(root)', 'renderSteps()', 'syncFromSettings()', 'addWorkflowUI(root)',
 'addQuickStartUI(root)', 'addStoryToneUI(root)', 'addPresetLinkageUI(root)',
 'buildWorldSideButton(root)', 'addComplianceToggle(root)', 'libBindPage()',
 'libRenderInjectCard()', 'bindCharPage()', 'bindDestinyPage()', 'bindRxPage()',
 'bindSettingsExtra()', 'bindShxPage()', 'bindRefinePage()', 'bindAtelierPage()',
 'buildWorldSide()', 'stwBindPage()', 'opfSkinBoot()'].forEach(k =>
  ok(src40.indexOf(k) >= 0, 'buildShell 保留 ' + k));
ok(/p\.id === "atelier"/.test(src40) && /ATL_HTML/.test(src40), 'atelier 页面创建分支保留（id === "atelier" / ATL_HTML）');
ok(/opfSkinSubbar\(\)/.test(src95) && /opfSkinNavSync\(\)/.test(src95), '95 保留空实现兼容旧调用点');

console.log('\n===== 6. 切页 =====');
ok(/function switchPage\(id, force\)/.test(src40), 'switchPage 保留');
ok(/var dNav = domainByNav\(id\)/.test(src40), 'switchPage 支持领域入口 destinyhub');
ok(/classList\.toggle\("active", on\)/.test(src40) && /classList\.toggle\("is-active", on\)/.test(src40), '页面容器同时切 active 与 is-active（真机测例兼容）');
ok(/s\[dPage\.remember\] = id/.test(src40), '各领域记住自己的子页');
ok(/function opfSyncNavState\(activeId\)/.test(src40) && /opfSyncNavState\(id\)/.test(src40), '切页走 opfSyncNavState 统一刷 rail 状态');
ok(/t\.classList\.toggle\("is-branch-active", inBranch\)/.test(src40) && /t\.classList\.toggle\("is-active", false\)/.test(src40), '父项只挂 is-branch-active，绝不挂 is-active');
ok(/if \(inBranch\) opfSetSubmenuCollapsed\(tid, false\)/.test(src40), '进入任一子页时其父 submenu 自动展开');
ok(/function opfToggleSubmenu\(navId\)/.test(src40) && /function opfSetSubmenuCollapsed\(navId, collapsed\)/.test(src40), 'caret 折叠/展开有独立函数，不触发切页');
ok(/ev\.stopPropagation\(\)/.test(src40), 'caret 点击 stopPropagation，与父项切页行为隔离');
ok(/box\.classList\.toggle\("is-collapsed"/.test(src40) && /aria-expanded/.test(src40), '折叠态挂 is-collapsed 并同步 aria-expanded');
ok(/function renderSubbar\(activeId\)/.test(src40) && /opf-subtab-/.test(src40), 'renderSubbar 按当前领域动态渲染子标签');
ok(/sb\.classList\.add\("is-visible"\)/.test(src40) && !/sb\.style\.display/.test(src40), 'subbar 可见性走 is-visible 类，不再写内联 display');

console.log('\n===== 7. 旧外壳 / 旧皮肤彻底移除 =====');
ok(!/var SHELL_CSS\b/.test(src40) && !/var SHELL_CSS2\b/.test(src40), '40-shell 不再内置 SHELL_CSS / SHELL_CSS2 大段 CSS');
ok(!/opf-nav-toggle/.test(src40) && !/opf-nav-mask/.test(src40), '旧抽屉导航（☰ / 遮罩）已移除');
ok(!/new MutationObserver/.test(src95), '95 不再有 MutationObserver');
ok(!/function opfSkinButtons|function opfSkinPages|function opfSkinHeader|function opfSkinSplit|function opfSkinBar|function opfSkinDrawer|function opfSkinSheen|function opfSkinRecent|function opfSkinNav\(|function opfSkinBrand|function opfSkinWatch/.test(src95), '95 已删除全部 DOM 改字/分栏/抽屉/高光观察器');
ok(!/var MOBILE_CSS|MOBILE_CSS =/.test(src96) && !/MOBILE_PAGES_CSS =/.test(src96) && !/MOBILE_PAGES_CSS =/.test(src97), '96/97 不再有 MOBILE_CSS / MOBILE_PAGES_CSS（无变量声明）');
ok(!/<style/.test(src97) && !/\{/.test(src97.replace(/^\/\/.*$/gm, '')), '97 只剩注释占位（无 CSS 注入）');
ok(/OPF_STYLES_CSS/.test(src40) && /NS \+ "_css_v2"/.test(src40), '40-shell 注入构建期 OPF_STYLES_CSS 到 <style id=NS+"_css_v2">');

console.log('\n===== 8. 惰性启动（P2：首次点 ✦ 才建壳） =====');
const src99 = fs.readFileSync('开局预设生成器/src/99-boot.js', 'utf8');
const src30 = fs.readFileSync('开局预设生成器/src/30-preset-ui.js', 'utf8');
const bootBody = (src99.match(/async function bootAsync\(\)[\s\S]*?\n}/) || [''])[0];
const heavyBody = (src99.match(/function opfHeavyBoot\(\)[\s\S]*?\n}/) || [''])[0];
ok(!!bootBody && bootBody.indexOf('buildPanel()') < 0, '启动链不再直接建壳（bootAsync 里没有 buildPanel()）');
ok(!!bootBody && /launcher\(\)/.test(bootBody), '启动只挂 ✦ 入口');
ok(!!bootBody && /await opfStoreInit\(\)/.test(bootBody), '启动仍先初始化统一存储');
ok(!!bootBody && /getSettings\(\)\.visible/.test(bootBody) && /opfHeavyBoot\(\)/.test(bootBody), '上次开着面板就启动补建（视觉不变）');
ok(!!heavyBody && heavyBody.indexOf('buildPanel()') >= 0, 'opfHeavyBoot 负责建壳');
['worldCacheRestore()', 'charDraftRestore()', 'destDraftRestore()', 'rxCacheRestore()', 'shxInit()', 'projBootstrap()', 'projRestoreActive()', 'renderProjList()', 'projAutosaveStart()', 'injectMobileCSS()'].forEach(k =>
  ok(heavyBody.indexOf(k) >= 0, 'opfHeavyBoot 里保留 ' + k));
ok(heavyBody.indexOf('buildPanel()') < heavyBody.indexOf('worldCacheRestore()'), '先建壳再恢复草稿');
ok(heavyBody.indexOf('projBootstrap()') > heavyBody.indexOf('charDraftRestore()') && heavyBody.indexOf('projBootstrap()') > heavyBody.indexOf('destDraftRestore()'), '工程引导仍在三条草稿恢复之后');
ok(heavyBody.indexOf('injectMobileCSS()') > heavyBody.indexOf('projAutosaveStart()'), '手机覆盖层最后注入');
ok(/opfHeavyPromise/.test(src99) && /if \(__opfHeavyPromise\) return __opfHeavyPromise/.test(src99), 'opfHeavyBoot 只跑一次（单一 promise）');
ok(/if \(!getEl\("opf-shell"\)\)/.test(src30) && /opfHeavyBoot\(\)/.test(src30), 'showPanel 在没壳时先跑重活');
ok(!/if \(!shell\) return;/.test(src30) || /opfHeavyBoot/.test(src30), 'showPanel 不再静默丢弃打开请求');

console.log('\n' + (bad ? ('✗ 失败 ' + bad + ' 项') : '✓ 全部通过'));
cleanupTemp();
process.exit(bad ? 1 : 0);