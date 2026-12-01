// v2.0-A 外观层：主题入口（95）+ 布局模式引擎（96）+ 占位（97）
// 旧思路是「95 注入 10 万字符皮肤 + 60ms 观察器全量改按钮文案」，已整体删除；
// 现在视觉规则在 src/styles/*.css（构建期常量 OPF_STYLES_CSS），JS 只留主题/布局/字号行为。
// 布局模式的强制生效必须能钻进 <style id=NS+"_css_v2"> 的 @layer opf-mobile 改 @media。
import fs from 'node:fs';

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

console.log('\n' + (bad ? ('✗ 失败 ' + bad + ' 项') : '✓ 全部通过'));
process.exit(bad ? 1 : 0);