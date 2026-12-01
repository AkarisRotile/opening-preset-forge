// 验证「结构由代码 + 样式分段」的新架构：段数预算、骨架捕获组、截断检测、CSS 抽取
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rxfix-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxCssParts, rxRefs, rxSkeleton, rxBraceDelta, rxExtractCss, rxAssemble, RX_TIERS, rxTier, rxSlimSystemContent, RX_RULES, rxDiagError, RX_HTML };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');

const f = { family: 'xml', tag: 'honkai_will', nameValue: '崩坏神', quote: true, innerTag: '',
  params: [{ name: 'mood', placeholder: '{心情}', values: ['慵懒', '愉悦', '蛊惑', '狂热', '傲慢', '冰冷', '宠溺'] }] };
const fq = { family: 'quote', speaker: '梅林', params: [], quote: true };

console.log('\n===== 档位 → 段数与每段预算（段越小越不会触发 524/截断）=====');
m.RX_TIERS.forEach(t => {
  const ps = m.rxCssParts(f, t.target);
  console.log('  ' + t.label.padEnd(5) + ' 目标 ' + String(t.target || '不限').padStart(6) + ' → ' + ps.length + ' 段，每段 ≈' + ps[0].budget + ' 字符  [' + ps.map(p => p.label).join(' / ') + ']');
});

console.log('\n===== 骨架由代码生成（$n 引用保证正确）=====');
console.log(m.rxSkeleton({ prefix: 'honkai-will-box' }, f));
console.log('--- 引语式（只有 $1，无 data-mood）---');
console.log(m.rxSkeleton({ prefix: 'merlin-box' }, fq));
console.log('\n捕获组布局：');
console.log('  xml+mood : ' + JSON.stringify(m.rxRefs(f)));
console.log('  quote    : ' + JSON.stringify(m.rxRefs(fq)));

console.log('\n===== 截断检测（花括号净差）=====');
[['完整', '.a{color:red}'], ['截断', '.a{color:red'], ['多一个闭合', '.a{color:red}}'],
 ['字符串内括号', '.a{content:"{"}'], ['注释内括号', '.a{/* } */color:red}']].forEach(([l, c]) => {
  const d = m.rxBraceDelta(c);
  console.log('  ' + l.padEnd(12) + '净差=' + String(d).padStart(2) + '  ' + (d <= 0 ? '✓ 视为写完' : '→ 触发续写'));
});

console.log('\n===== CSS 抽取容错 =====');
const F = '`'.repeat(3);
[['裸 CSS', '.a{color:red}'], ['围栏', F + 'css\n.a{color:red}\n' + F],
 ['style 包裹', '<style>.a{color:red}</style>'], ['模型回"无"', '无']].forEach(([l, t]) => {
  console.log('  ' + l.padEnd(12) + '→ ' + JSON.stringify(m.rxExtractCss(t)));
});

console.log('\n===== 组装结果 =====');
console.log(m.rxAssemble({ prefix: 'honkai-will-box' }, f, '.honkai-will-box-box{color:#fff}').split('\n').slice(0, 8).join('\n'));

console.log('\n===== 524 诊断（把 Cloudflare 的 8KB HTML 变成一句人话）=====');
console.log('  真 524 报文 → ' + m.rxDiagError(new Error('Google AI Studio API returned error: 524 <none> <!DOCTYPE html><html><title>ggchan.dev | 524: A timeout occurred</title><body>cloudflare</body>')).slice(0, 150) + '…');
console.log('  502         → ' + m.rxDiagError(new Error('API returned error: 502 Bad Gateway')));
console.log('  空返回       → ' + m.rxDiagError(new Error('No message generated')));

console.log('\n===== 提示词体积（524 的主要负担）=====');
console.log('  精简系统提示 ' + m.rxSlimSystemContent('测试核心气质', 2500).length + ' 字符 — 不再注入整本世界书');
console.log('  旧版 RX_RULES  ' + m.RX_RULES.length + ' 字符（仅在一次成型的兜底路径里还用）');
fs.unlinkSync(tmp);
process.exit(0);
