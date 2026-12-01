// 正则工坊验收：ES 模块语义 + 接线 + 解析/生成/试跑 在 20 个真实核心 + 崩坏神样例上的表现
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadWorldbook } from './lib/card-fixtures.mjs';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rx-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxParseLangFormat, rxGenFindRegex, rxRunFixture, rxLint, rxBuildObject, RX_TIERS, RX_HTML, rxCoreNameFromText };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');
console.log('预算档位：' + m.RX_TIERS.map(t => t.label + (t.target ? '≈' + t.target : '(不设上限)')).join(' / '));

const HONKAI = [
  '### 崩坏神语言格式', '', '**规则**', '代表系统意志的【崩坏神】必须使用专属 XML 标签格式。', '',
  '**格式**', '```xml', '<honkai_will name="崩坏神" mood="{心情}"> 「{对白}」 </honkai_will>', '```', '',
  '**参数说明**', '- `name`：固定为“崩坏神”。',
  '- `mood`：必须从以下枚举中选择其一：', '  `[慵懒, 愉悦, 蛊惑, 狂热, 傲慢, 冰冷, 宠溺]`', '',
  '<honkai_will name="崩坏神" mood="宠溺"> 「这副躯壳越来越完美了，我的使徒。」 </honkai_will>',
  '<honkai_will name="崩坏神" mood="傲慢"> 「区区几只虫豸，也值得你停下脚步？」 </honkai_will>',
  '<honkai_will name="崩坏神" mood="冰冷"> 「连这点资粮都拿不出来？」 </honkai_will>',
  '<honkai_will name="崩坏神" mood="愉悦"> 「绝妙的共鸣。」 </honkai_will>',
  '<honkai_will name="崩坏神" mood="狂热"> 「对！就是这样！」 </honkai_will>'
].join('\n');

console.log('\n===== A. 崩坏神样例 =====');
const p = m.rxParseLangFormat(HONKAI);
console.log('核心名推断: ' + m.rxCoreNameFromText(HONKAI) + ' ｜ 格式 ' + p.formats.length + ' 套 ｜ 范例 ' + p.examples.length + ' 条');
p.formats.forEach(f => {
  const fx = m.rxRunFixture(f.regex, f.examples);
  console.log('  · ' + f.label + ' 参数=' + f.params.map(x => x.name + '[' + x.values.join('、') + ']').join(',') + ' 试跑 ' + fx.hit + '/' + fx.total + (fx.hit === fx.total ? ' ✓' : ' ✗'));
  // 元数据与 lint
  const item = { coreName: '崩坏神', purpose: '对话美化', formatKey: f.key, tier: 'fine', prefix: 'beng-hua-shen-box', findSource: '/' + f.regex.source + '/' + f.regex.flags, replaceHtml: '<div class="beng-hua-shen-box" data-mood="$2">' + 'x'.repeat(9500) + '</div>', testText: f.examples[0], examples: f.examples, hasMood: true };
  const obj = m.rxBuildObject(item);
  const issues = m.rxLint(item, p);
  console.log('    scriptName=' + obj.scriptName + ' | placement=' + JSON.stringify(obj.placement) + ' | mdOnly=' + obj.markdownOnly + '/' + obj.promptOnly + ' | maxDepth=' + obj.maxDepth);
  console.log('    lint: ' + (issues.length ? issues.map(i => i.side + ':' + i.key).join(', ') : '✓ 全部通过'));
});

console.log('\n===== B. 世界里 20 个真实核心 =====');
const wb = loadWorldbook();   // 直接从 _gh/Destined-Poem-Card 的现行世界书清单合成
let ok = 0, warn = [];
for (const k of Object.keys(wb.entries)) {
  const e = wb.entries[k];
  if (!e || !e.content || !/命定系统/.test(e.comment || '') || e.content.length < 1200) continue;
  const name = e.comment.replace('[本体][命定系统]', '');
  const q = m.rxParseLangFormat(e.content);
  const gen = q.formats.filter(f => f.regex);
  const bits = gen.map(f => { const fx = m.rxRunFixture(f.regex, f.examples); return f.label + ':' + fx.hit + '/' + fx.total; });
  const allHit = gen.every(f => { const fx = m.rxRunFixture(f.regex, f.examples); return fx.total === 0 || fx.hit === fx.total; });
  if (gen.length && allHit) { ok++; console.log('  ✓ ' + name.padEnd(24) + gen.length + ' 套  ' + bits.join('  ')); }
  else { warn.push(name); console.log('  ⚠ ' + name.padEnd(24) + (gen.length || 0) + ' 套  ' + (bits.join('  ') || (q.notes[0] || '无可用格式'))); }
}
console.log('\n小结：可生成且范例全中 ' + ok + ' 个 ｜ 需人工处理 ' + warn.length + ' 个' + (warn.length ? '（' + warn.join('、') + '）' : ''));

// RX_HTML 元素与脚本引用一致性
const html = m.RX_HTML;
const ids = [...html.matchAll(/id="(opf-rx-[a-z0-9]+)"/g)].map(x => x[1]);
const used = [...new Set([...src.matchAll(/getEl\('(opf-rx-[a-z0-9]+)'\)/g)].map(x => x[1]))];
const orphan = used.filter(u => ids.indexOf(u) < 0);
console.log('\nUI 接线：HTML 定义 ' + ids.length + ' 个 id ｜ 脚本引用 ' + used.length + ' 个 ｜ 孤儿 ' + (orphan.length ? orphan.join(',') : '无'));
fs.unlinkSync(tmp);
process.exit(0);
