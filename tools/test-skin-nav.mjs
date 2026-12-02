// v2.0-A 外观层：主题入口（95）+ 布局模式引擎（96）+ 占位（97）
// 旧思路是「95 注入 10 万字符皮肤 + 60ms 观察器全量改按钮文案」，已整体删除；
// 现在视觉规则在 src/styles/*.css（构建期常量 OPF_STYLES_CSS），JS 只留主题/布局/字号行为。
// 布局模式的强制生效靠 #opf-shell#opf-shell.opf-layout-mobile 双 ID 类规则（去 @layer 后不再改写 mediaText）。
import fs from 'node:fs';
import path from 'node:path';

const src95 = fs.readFileSync('开局预设生成器/src/95-ui-skin.js', 'utf8');
const src96 = fs.readFileSync('开局预设生成器/src/96-mobile.js', 'utf8');
const src97 = fs.readFileSync('开局预设生成器/src/97-mobile-pages.js', 'utf8');
const built = fs.readFileSync('开局预设生成器/index.js', 'utf8');

let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('===== 1. 95：主题应用 + 设置页选择器，不再有 CSS/观察器 =====');
ok(src95.split('\n').length < 120, '95-ui-skin.js < 120 行', src95.split('\n').length + ' 行');
ok(!/var OPF_SKIN_CSS/.test(src95) && !/var OPF_LAYOUT_FIX_CSS/.test(src95), '巨型皮肤与布局修补 CSS 字符串已删除（无 var 声明）');
ok(!/createElement\('style'\)|createElement\("style"\)/.test(src95), '95 不再注入 <style>');
ok(!/new MutationObserver/.test(src95), '95 不再有 MutationObserver（含 60ms 全量按钮重写器）');
ok(!/opfSkinButtons|opfSkinPages|opfSkinHeader|opfSkinSplit|opfSkinBar|opfSkinDrawer|opfSkinSheen|opfSkinRecent|opfSkinNav\(|opfSkinBrand|opfSkinWatch/.test(src95), '旧 DOM 改字/分栏/抽屉/高光函数全部删除');
const themeFn = src95.slice(src95.indexOf('function opfSkinTheme()'), src95.indexOf('function opfSkinThemeUI()'));
ok(themeFn.length > 0, 'opfSkinTheme 保留');
ok(/OPF_SKIN_THEME_IDS = \["frost", "astral", "clock", "minimal"\]/.test(src95), 'OPF_SKIN_THEME_IDS 含四主题且 minimal 在列');
ok(/opf-theme-" \+ OPF_SKIN_THEMES\[i\]\.id/.test(themeFn), '主题类仍按 frost/astral/clock/minimal 四键切换');
ok(/data-theme/.test(themeFn), '主题同时写 #opf-shell[data-theme]（HUD 按钮联动）');
ok(/opfHudSyncTheme/.test(themeFn), '换主题同步 HUD 高亮');
ok(/function opfSkinThemeUI\(\)/.test(src95) && /opf-ui-theme/.test(src95), '设置页主题选择器保留（#opf-ui-theme）');
ok(/function opfSkinBoot\(\)/.test(src95) && /opfSkinTheme\(\)/.test(src95) && /opfSkinThemeUI\(\)/.test(src95), 'opfSkinBoot 只应用主题 + 设置页选择器');
ok(/function opfSkinSubbar\(\) \{\}/.test(src95) && /function opfSkinNavSync\(\) \{\}/.test(src95), 'opfSkinSubbar / opfSkinNavSync 保留空实现兼容旧调用');

console.log('\n===== 2. 96：布局模式引擎（无 CSS 注入） =====');
ok(!/MOBILE_CSS\b/.test(src96) && !/MOBILE_PAGES_CSS/.test(src96), '96 不再有 MOBILE_CSS / MOBILE_PAGES_CSS');
ok(!/createElement\("style"\)/.test(src96), '96 不再注入 <style>');
['opfLayoutMode', 'opfLayoutIsMobile', 'opfApplyLayoutMode', 'opfLayoutPickRender', 'opfInstallLayoutUI',
 'opfBindViewportBottom', 'opfInstallMobileToolbar', 'opfInstallBuildTag', 'opfInstallMobileExport', 'injectMobileCSS'
].forEach(n => ok(new RegExp('function ' + n + '\\(').test(src96) || new RegExp('function ' + n + '\\b').test(src96), '96 保留 ' + n));
ok(/function opfWalkCssRules\(/.test(src96), '有递归样式规则遍历 opfWalkCssRules（能进 @layer）');
ok(/layer !== "opf-mobile"/.test(src96), '只改写 @layer opf-mobile 里的 @media');
ok(/rule\.media\.mediaText = "all"/.test(src96) && /rule\.media\.mediaText = "not all"/.test(src96), '强制 mobile→all / desktop→not all');
ok(/rule\.__opfOrig/.test(src96), 'auto 模式恢复原始 mediaText');
ok(/text\.indexOf\("380px"\) >= 0/.test(src96), '380px 窄机细调块不受强制模式影响');
ok(/classList\.toggle\("opf-layout-mobile", mobile\)/.test(src96) && /classList\.toggle\("opf-layout-desktop", !mobile\)/.test(src96), 'shell 挂 opf-layout-mobile / opf-layout-desktop（07-mobile.css 类规则兼容）');
ok(/"\(max-width:820px\)/.test(src96) || /OPF_MOBILE_MEDIA = "\(max-width:820px\)/.test(src96), 'OPF_MOBILE_MEDIA 与 07-mobile.css 的 820px 断点一致');
ok(/querySelector\("#opf-root"\) \|\| page\.firstElementChild/.test(src96), '手机操作条锚点适配新 DOM（不再依赖 .opf-ph）');
ok(/opfBuildTagSync/.test(src96), '版本标记跟随布局模式刷新');

console.log('\n===== 3. 97：只留占位注释 =====');
ok(src97.indexOf('//@module') === 0, '首行仍是 //@module（模块地图依赖）');
ok(!/<style|createElement|var .*=|MOBILE_PAGES_CSS =/.test(src97), '97 无 CSS / 无变量 / 无 DOM 操作');

console.log('\n===== 4. 构建产物里旧皮肤确实消失 =====');
ok(!built.includes('var OPF_SKIN_CSS'), '产物无 OPF_SKIN_CSS');
ok(!built.includes('var OPF_LAYOUT_FIX_CSS'), '产物无 OPF_LAYOUT_FIX_CSS');
ok(!built.includes('var MOBILE_CSS'), '产物无 MOBILE_CSS');
ok(!built.includes('var MOBILE_PAGES_CSS'), '产物无 MOBILE_PAGES_CSS');
ok(!/setTimeout\(function \(\) \{ try \{ opfSkinButtons/.test(built), '产物无 60ms 全量按钮重写器');
ok(built.includes('opf-hud-theme') && built.includes('opf-bg-word'), '产物已包含新舞台外壳（HUD / 背景大字）');
ok(!built.includes('opf-nav-mask') && !built.includes('opf-nav-toggle'), '产物已无旧抽屉导航');

console.log('\n===== 5. 父子导航样式契约（第 2 步：submenu / is-parent / is-sub / caret） =====');
const cssDir = path.join('开局预设生成器', 'src', 'styles');
const readCss = (name) => fs.readFileSync(path.join(cssDir, name), 'utf8');
const c03 = readCss('03-components.css');
const c04 = readCss('04-theme-frost.css');
const c05 = readCss('05-theme-astral.css');
const c06 = readCss('06-theme-clock.css');
const c06b = readCss('06b-theme-minimal.css');
const c07 = readCss('07-mobile.css');
ok(/#opf-shell \.opf-submenu \{[^}]*border-left: 1\.5px solid var\(--opf-border\)/.test(c03), '03 定义 .opf-submenu 引导线容器（1.5px border-left）');
ok(/\.opf-submenu\.is-collapsed \{ display: none; \}/.test(c03), '03 定义折叠态 .opf-submenu.is-collapsed');
ok(/#opf-shell \.opf-cmd\.is-sub \{[^}]*padding: 7px 14px 7px 12px/.test(c03) && /is-sub \.opf-cmd-label \{[^}]*font-size: 14px/.test(c03), '03 定义 .is-sub 紧凑 padding 与 14px 标签');
ok(/\.opf-cmd-caret \{[^}]*transition:[^}]*transform/.test(c03), '03 定义 .opf-cmd-caret 旋转过渡');
ok(/#opf-shell #opf-subbar(?:\.is-visible)? \{ display: none; \}/.test(c03), '桌面端横向 #opf-subbar 默认隐藏（DOM 保留）');
ok(/rgba\(0, 229, 255, 0\.35\)/.test(c04) && /is-parent\.is-branch-active/.test(c04) && /is-sub\.is-active/.test(c04), 'frost：青引导线 + 父项 branch 态 + 子项选中双层刀锋');
ok(/rgba\(255, 255, 255, 0\.55\)/.test(c05) && /is-parent\.is-branch-active[\s\S]{0,260}?#ffffff/.test(c05) && /is-sub\.is-active[\s\S]{0,400}?★/.test(c05), 'astral：白引导线 + 父项保持白字剪纸 + 仅子项选中翻白挂红星');
ok(/#f5cc00/.test(c06) && /is-sub\.is-active[\s\S]{0,260}?var\(--opf-tv-bars-v\)/.test(c06), 'clock：父项明黄竖条 + 子项选中左侧六色彩条');
ok(/rgba\(208, 184, 130, 0\.32\)/.test(c06b) && /#f3ead4/.test(c06b) && /is-sub\.is-active[\s\S]{0,200}?inset 3px 0 0 var\(--opf-accent\)/.test(c06b), 'minimal：金引导线 + 父项仅提亮 #f3ead4 + 子项选中左 3px 金竖条');
ok(/#opf-shell#opf-shell \.opf-submenu \{ display: none; \}/.test(c07) && /#opf-shell#opf-shell \.opf-cmd-caret \{ display: none; \}/.test(c07), '07 媒体通道：底栏隐藏 submenu 与 caret');
ok(/#opf-shell#opf-shell\.opf-layout-mobile \.opf-submenu \{ display: none; \}/.test(c07) && /#opf-shell#opf-shell\.opf-layout-mobile \.opf-cmd-caret \{ display: none; \}/.test(c07), '07 强制手机通道同样隐藏 submenu 与 caret');
ok(/#opf-shell#opf-shell \.opf-cmd\.is-branch-active \{[^}]*background: var\(--opf-accent\)/.test(c07) && /#opf-shell#opf-shell\.opf-layout-mobile \.opf-cmd\.is-branch-active \{[^}]*background: var\(--opf-accent\)/.test(c07), '两通道父项 branch 态套 is-active 同款 accent 高亮');
ok(/#opf-shell#opf-shell #opf-subbar,\s*\n?\s*#opf-shell#opf-shell #opf-subbar\.is-visible \{\s*display: flex;/.test(c07) && /opf-layout-mobile #opf-subbar/.test(c07), '两通道命定页顶部横向子标签栏强制可见');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const newCss = stripComments(c03 + c04 + c05 + c06 + c06b + c07);
ok(!/!important/.test(newCss), '全部新样式零 !important（剥注释后）');
ok(!/@layer/.test(newCss), 'v2.0 样式继续不包 @layer（剥注释后）');
ok(built.includes('opf-submenu') && built.includes('is-branch-active') && built.includes('opf-cmd-caret'), '构建产物含父子导航结构与状态类');

console.log('\n' + (bad ? ('✗ 失败 ' + bad + ' 项') : '✓ 全部通过'));
process.exit(bad ? 1 : 0);