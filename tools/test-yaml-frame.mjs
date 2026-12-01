// YAML 框架 + 去装饰 + 往返 单元测试（带最小 DOM 桩）
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// 注意：import 之前不能定义 document，否则会触发插件的 tryBoot 轮询（模块底部有 typeof document 守卫）
const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-yaml-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { DEST_SPEC, DEST_FORMAT_RULES, DEST_RULES, DEST_STANDARD, destBuildFrame, destExtractYamlBody, destCleanMarkdown, destLint, destYamlQuote, destMaskSetvars };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
// import 之后再装最小 DOM 桩，供 destBuildFrame 读署名输入框
globalThis.document = { getElementById: () => null };

console.log('ES 模块语义校验：通过');
console.log('注入体积：RULES ' + m.DEST_RULES.length + ' + STANDARD ' + m.DEST_STANDARD.length + ' + FORMAT ' + m.DEST_FORMAT_RULES.length + ' + SPEC ' + m.DEST_SPEC.length);

const body = [
  '<命定之诗>',
  '  命定之诗:',
  '    定义: 测试用核心',
  '    核心机制:',
  '      【测试】: 说明',
  '    隐蔽原则:',
  '      - 除<user>与命定之灵外无人能察觉',
  '  命运点数(FP):',
  '    获取: 日常 +50',
  '    消耗: 一层级200 | 二500 | 三2500 | 四10000 | 五50000 | 六150000',
  '  命定之灵:',
  '    开场白: 你好',
  '    人设:',
  '      形象: 测试形象',
  '      性格: 测试性格',
  '      定位: 测试定位',
  '      说话风格: 测试风格',
  '      爱好: 测试爱好',
  '      愿望: 测试愿望',
  '    功能(以下功能不进行任何检定):',
  '      - 技能瞬发学习: 瞬间掌握',
  '      - 命运感知: 提供情报',
  '      - 意识交流: 意识空间聊天',
  '      - 虚空之匣: 储物',
  '      - 技能融合/升级(消耗FP): 融合',
  '      - 登神长阶辅助(消耗FP): 辅助',
  '      - 命运抽卡: 抽卡',
  '      - 新闻资讯: 更新新闻',
  '    规则:',
  '      - 非万能原则: 拒绝越界要求',
  '  命定之灵语言格式:',
  "    格式: '> 命定之灵:「 {对白} 」'",
  '    范例:',
  "      - '> 命定之灵:「 日常闲聊」'",
  "      - '> 命定之灵:「 战斗中」'",
  "      - '> 命定之灵:「 FP不足」'",
  "      - '> 命定之灵:「 缔结成功」'",
  "      - '> 命定之灵:「 拒绝越界」'",
  "      - '> 命定之灵:「 情绪特殊」'",
  '</命定之诗>',
  '{{setvar::系统名::命定之诗}}',
  '{{setvar::系统核心名::命定之灵}}',
  '{{setvar::系统核心::测试核心}}',
  '{{setvar::fp定义::驱动命定之诗的核心资源}}',
  '{{setvar::爆料风格::由命定之灵独家爆料}}',
  '{{setvar::登神长阶系统优势::命定之诗的加护: 辅助<user>更高效地获取与融合此路径所需的力量}}',
  '{{setvar::生命层级成长系统优势::}}',
  '{{setvar::技能获取系统优势::',
  '# 命定之诗的加护',
  '  - 通过书本/传授，<user>可消耗fp瞬间学会',
  '}}',
  '{{setvar::经验值获取系统优势::}}',
  '{{setvar::复活机制::',
  '<复活机制>',
  '核心: 在命定之灵的帮助下复活，<user>死亡并不能终止叙事，禁止为<user>在战斗中改变设定/创造有利条件/机械降神',
  '复活消耗: 仅消耗时间',
  '</复活机制>',
  '}}'
].join('\n');

const frame = m.destBuildFrame(body);
console.log('\n===== 生成的 YAML 框架（元数据部分）=====');
console.log(frame.split('\n').slice(0, 15).join('\n'));
console.log('    …（正文块标量 ' + body.split('\n').length + ' 行）');

const back = m.destExtractYamlBody(frame);
console.log('\n往返一致：' + (back === body) + '  取出长度 ' + (back ? back.length : 'null') + ' / 原始 ' + body.length);

console.log('\n===== 去装饰（setvar 槽内的 # 必须保留）=====');
const messy = '# 核心机制\n**重要**：这是设定\n* 列表项 A\n+ 列表项 B\n---\n正常行\n' + body;
const cl = m.destCleanMarkdown(messy);
console.log('清理计数：' + JSON.stringify(cl.stats));
console.log('  槽内 `# 命定之诗的加护` 保留：' + (cl.text.indexOf('# 命定之诗的加护') >= 0));
console.log('  槽外 `# 核心机制` 已清：' + (cl.text.indexOf('# 核心机制') < 0));
console.log('  `**重要**` 已清：' + (cl.text.indexOf('**') < 0));
console.log('  `*`/`+` 列表已转 `-`：' + (!/^\s*[*+]\s/m.test(cl.text)));
console.log('  `---` 已删：' + (!/^---$/m.test(cl.text)));

console.log('\n===== lint 对装饰的检出 =====');
const w = m.destLint(messy);
w.filter(x => /标题|加粗|列表|分隔线|表格/.test(x)).forEach(x => console.log('  · ' + x));
console.log('未清理时 lint 装饰告警 ' + w.filter(x => /标题|加粗|列表|分隔线|表格/.test(x)).length + ' 条；清理后 ' + m.destLint(cl.text).filter(x => /标题|加粗|列表|分隔线|表格/.test(x)).length + ' 条');

fs.unlinkSync(tmp);
process.exit(0);
