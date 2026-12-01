// P1-① 回归：正则工坊的「替换效果预览」必须隔离在 sandbox="" iframe 的 srcdoc 里，
// 且 srcdoc 自带 CSP；不得再把模型产出的任意 HTML innerHTML 进插件主文档。
// 背景：预览内容来自 AI 生成的替换体，原来只剥 script/on*，仍是 XSS 面。
import fs from 'node:fs';
import { installBrowserStubs, loadExtension, readExtensionSource, cleanupTemp } from './lib/harness.mjs';

let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

const built = readExtensionSource();
const src76 = fs.readFileSync('开局预设生成器/src/76-regex-main.js', 'utf8');
// v2.0-A：外壳 CSS 已移到 src/styles/03-components.css（原来在 40-shell.js 的 SHELL_CSS）
const componentsCss = fs.readFileSync('开局预设生成器/src/styles/03-components.css', 'utf8');

console.log('===== 1. 预览容器：sandbox="" iframe（无 allow-same-origin）=====');
ok(/createElement\('iframe'\)/.test(src76), '预览用 iframe 创建');
ok(/setAttribute\('sandbox',\s*''\)/.test(src76), 'iframe 带空 sandbox（全限制）');
ok(!/setAttribute\('sandbox',\s*'[^']*allow-/.test(src76) && !/sandbox="[^"]*allow-/.test(src76), 'sandbox 没放开 allow-same-origin / scripts / forms');
ok(!/\bpv\.innerHTML\b/.test(src76) && !/\bpv\.innerHTML\b/.test(built), '预览不再写主文档 innerHTML');
ok(/frame\.srcdoc\s*=/.test(src76), '内容走 iframe.srcdoc');

console.log('\n===== 2. srcdoc 自带严格 CSP =====');
// 源码里引号被 JS 转义成 \'，构建产物是原文拼接，所以两种写法都认
const CSP = /default-src \\?'none\\?'; style-src \\?'unsafe-inline\\?'; img-src data:/;
ok(CSP.test(src76), '源码里有 default-src none + 仅内联样式 + data 图');
ok(CSP.test(built), '构建产物里同样存在（没被拼包弄丢）');

console.log('\n===== 3. 预览文档行为 =====');
installBrowserStubs();
const m = await loadExtension(['rxPreviewDoc']);
const doc = m.rxPreviewDoc('<div class="beng-hua-shen-box">x</div>');
ok(/Content-Security-Policy/.test(doc) && CSP.test(doc), 'HTML 模式文档含严格 CSP');
ok(doc.indexOf('<div class="beng-hua-shen-box">x</div>') >= 0, 'HTML 模式原样保留替换体（样式仍能生效）');
ok(doc.indexOf('style-src') >= 0, 'CSP 允许内联样式（生成的重换体自带 <style>）');
const textDoc = m.rxPreviewDoc('<script>alert(1)</script>', true);
ok(textDoc.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;') >= 0 && textDoc.indexOf('<script>alert(1)</script>') < 0, '纯文本模式做 HTML 转义（不解析成标签）');
ok(m.rxPreviewDoc('', true).indexOf('<!doctype html>') === 0, '空内容也返回完整文档（清屏不会留旧内容）');

console.log('\n===== 4. 容器样式：固定高 + 可纵向拖拽 =====');
ok(/\.opf-rx-preview\{[^}]*height:170px/.test(componentsCss), '预览容器固定高度 170px（v2.0 基准，不低于旧值）');
ok(/\.opf-rx-preview\{[^}]*min-height:90px/.test(componentsCss), '最小高度 90px');
ok(/\.opf-rx-preview\{[^}]*max-height:70vh/.test(componentsCss), '最大高度 70vh（长内容不吞掉整屏）');
ok(/\.opf-rx-preview\{[^}]*resize:vertical/.test(componentsCss), 'resize: vertical（不靠 postMessage 自适应）');
ok(/\.opf-rx-preview>iframe\{[^}]*height:calc\(100% - 12px\)/.test(componentsCss), 'iframe 留出右下角的拖拽热区');

cleanupTemp();
console.log('\n' + (bad ? '✗ 预览沙箱回归失败 ' + bad + ' 项' : '✓ 预览沙箱回归全部通过'));
process.exit(bad ? 1 : 0);
