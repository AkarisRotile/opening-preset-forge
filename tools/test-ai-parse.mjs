// AI 解析路径验收：JSON 抽取容错 + 四道校验（范例逐字比对 / 标签黑名单 / 枚举去重 / 试跑）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-rxai-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxExtractJson, rxNormalizeAiFormats, rxParseLangFormat, rxGenFindRegex, rxRunFixture, RX_PARSE_SCHEMA, rxParseSystemContent };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
console.log('ES 模块语义校验：通过');
console.log('AI 解析系统提示词 ' + m.rxParseSystemContent().length + ' 字符（含 schema ' + m.RX_PARSE_SCHEMA.length + '）');

const CORE = [
  '<honkai_will_core>',
  '  崩坏神:',
  '    定义: 测试用核心',
  '    语言格式:',
  '      规则: 代表系统意志的【崩坏神】必须使用专属 XML 标签。',
  '      格式: <honkai_will name="崩坏神" mood="{心情}"> 「{对白}」 </honkai_will>',
  '      参数说明:',
  '        - mood: 必须从以下枚举中选择其一：[慵懒, 愉悦, 蛊惑, 狂热, 傲慢, 冰冷, 宠溺]',
  '      范例:',
  '        - <honkai_will name="崩坏神" mood="宠溺"> 「这副躯壳越来越完美了。」 </honkai_will>',
  '        - <honkai_will name="崩坏神" mood="傲慢"> 「区区几只虫豸。」 </honkai_will>',
  '</honkai_will_core>',
  '{{setvar::系统核心::崩坏神核心}}'
].join('\n');

// ---- 1. JSON 抽取容错 ----
console.log('\n===== 1. JSON 抽取容错 =====');
const cases = [
  ['```json 围栏', '前置说明\n```json\n{"核心名":"A","格式":[]}\n```\n后置'],
  ['裸 JSON + 前后废话', '好的，结果如下：\n{"核心名":"A","格式":[]}\n以上。'],
  ['无 JSON', '抱歉我无法完成'],
  ['坏 JSON', '```json\n{"核心名":"A",}\n```']
];
cases.forEach(([label, txt]) => {
  const r = m.rxExtractJson(txt);
  console.log('  ' + label.padEnd(16) + (r ? '✓ 取到 ' + JSON.stringify(r) : '✗ 返回 null（会触发脚本回退）'));
});

// ---- 2. 四道校验 ----
console.log('\n===== 2. 四道校验 =====');
const aiLike = {
  '核心名': '崩坏神',
  '格式': [{
    '标签': 'honkai_will', '族': 'xml', '说话人': null, 'name固定值': '崩坏神',
    '参数': [{ '名': 'mood', '枚举': ['慵懒', '愉悦', '蛊惑', '狂热', '傲慢', '冰冷', '宠溺', '愉悦'] }],
    '引号': true, '内嵌标签': null, '用途建议': '对话美化',
    '范例': [
      '<honkai_will name="崩坏神" mood="宠溺"> 「这副躯壳越来越完美了。」 </honkai_will>',
      '<honkai_will name="崩坏神" mood="傲慢"> 「区区几只虫豸。」 </honkai_will>',
      '<honkai_will name="崩坏神" mood="冰冷"> 「这句是 AI 自己编的，原文里没有。」 </honkai_will>'
    ]
  }, {
    '标签': 'h2', '族': 'xml', '说话人': null, 'name固定值': null, '参数': [],
    '引号': true, '内嵌标签': null, '用途建议': '对话美化', '范例': ['<h2 style="color:white">大字报</h2>']
  }],
  '疑点': ['范例里有一条无法确认语气归属']
};
const norm = m.rxNormalizeAiFormats(aiLike, CORE);
console.log('  保留格式 ' + norm.formats.length + ' 套（应为 1：h2 那条是正文 HTML 标签，应被拦下）');
norm.formats.forEach(f => {
  console.log('    · ' + f.label + ' 枚举=[' + f.params[0].values.join('、') + ']（应去重为 7 项）范例 ' + f.examples.length + ' 条（应为 2：编造的那条被丢弃）');
  const fx = m.rxRunFixture(f.regex, f.examples);
  console.log('      生成 /' + f.regex.source + '/g  试跑 ' + fx.hit + '/' + fx.total);
});
console.log('  提示：');
norm.notes.forEach(n => console.log('    ⚠ ' + n));

// ---- 3. AI 结果与脚本结果同构性 ----
console.log('\n===== 3. AI 结果与脚本结果同构（下游可共用）=====');
const scriptRes = m.rxParseLangFormat(CORE);
const need = ['family', 'tag', 'speaker', 'params', 'quote', 'examples', 'regex', 'label'];
const shapes = [norm.formats[0], scriptRes.formats[0]].map(f => need.map(k => (f[k] === undefined ? '缺' + k : 'ok')).join(','));
console.log('  AI  : ' + shapes[0]);
console.log('  脚本: ' + shapes[1]);

fs.unlinkSync(tmp);
process.exit(0);
