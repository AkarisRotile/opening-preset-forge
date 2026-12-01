// 验证「修改」时到底给模型发了什么（回答"是不是只发了修改要求"）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadWorldbook } from './lib/card-fixtures.mjs';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rxprompt-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxParseLangFormat, rxRepairPrompt, rxPatchPrompt, rxItemCss, rxSetItemCss, rxIsSkeletonItem, rxInit, rxSkeleton, rxItemFormat, ST };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));

const wb = loadWorldbook();   // 直接从 _gh/Destined-Poem-Card 的现行世界书清单合成
let coreText = '';
for (const k of Object.keys(wb.entries)) {
  const e = wb.entries[k];
  if (e && e.content && /命定系统/.test(e.comment || '') && e.content.length > 1200) {
    const q = m.rxParseLangFormat(e.content);
    if (q.formats.some(f => f.regex)) { coreText = e.content; break; }
  }
}
const parsed = m.rxParseLangFormat(coreText);
m.rxInit();
m.ST.rx.parsed = parsed;
const f = parsed.formats.filter(x => x.regex)[0];

// 造一个 6000+ 字符的已生成条目（骨架 + CSS）
const css = Array.from({ length: 130 }, (_, i) =>
  '.demo-box .line' + i + ' {\n  color: var(--rx-fg);\n  border-left: 2px solid rgba(255,90,110,.35);\n  padding: 2px 6px;\n}').join('\n');
const item = { coreName: '演示', purpose: '对话美化', formatKey: f.key, tier: 'fine', prefix: 'demo-box', findSource: '/' + f.regex.source + '/' + f.regex.flags, replaceHtml: '', css: '', testText: '', examples: f.examples || [] };
m.rxSetItemCss(item, css);
console.log('条目：replaceHtml ' + item.replaceHtml.length + ' 字符 ｜ css ' + m.rxItemCss(item).length + ' 字符 ｜ 判定为骨架条目 = ' + m.rxIsSkeletonItem(item));

const P = m.rxRepairPrompt(item, m.rxItemFormat(item), null, '边框改成暗金色', 'patch', 'css')[0];
console.log('\n===== 实际发给模型的提示词（整段重写档）=====');
console.log('总长度：' + P.length + ' 字符');
const hasCss = P.indexOf(css) >= 0;
console.log('是否逐字包含当前完整 CSS：' + (hasCss ? '是（' + css.length + ' 字符全在里面）' : '否 ✗'));
console.log('是否包含匹配式：' + (P.indexOf(item.findSource) >= 0 ? '是' : '否 ✗'));
console.log('是否包含用户要求：' + (P.indexOf('边框改成暗金色') >= 0 ? '是' : '否 ✗'));
console.log('是否包含骨架：' + (P.indexOf('-box"') >= 0 ? '是' : '否 ✗'));
console.log('\n各段字数：');
P.split('\n\n').forEach(seg => {
  const head = seg.split('\n')[0].slice(0, 40);
  if (/^\[/.test(seg)) console.log('  ' + String(seg.length).padStart(6) + '  ' + head);
});

const PP = m.rxPatchPrompt(item, m.rxItemFormat(item), '边框改成暗金色');
console.log('\n===== 补丁档提示词（默认档）=====');
console.log('总长度：' + PP.length + ' 字符');
console.log('是否逐字包含当前完整 CSS：' + (PP.indexOf(css) >= 0 ? '是（输入侧没省）' : '否 ✗'));
console.log('输出侧约束：' + (/只输出需要新增或替换的 CSS 规则/.test(PP) ? '已限制为「只输出要改的规则」' : '✗ 未限制'));
fs.unlinkSync(tmp);
process.exit(0);
