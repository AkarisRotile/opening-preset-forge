// 逐字核对：插件里的始弦人设是否与原版预设原文完全一致（一字不改）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = path.join(WS, '开局预设生成器');

const src = fs.readFileSync(path.join(GEN, 'index.js'), 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-fid-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { SX_PERSONA_TEXT, SX_PERSONA_SUPPLEMENT, SX_PERSONA_ORIGINAL, PAYLOAD, ST, macroFill };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));

const preset = JSON.parse(fs.readFileSync(path.join(WS, '始弦的魔法大典 (35).json'), 'utf8'));
const byId = {};
preset.prompts.forEach(p => byId[p.identifier] = String(p.content || ''));

const unwrap = (s, tag) => String(s)
  .replace(new RegExp('^\\s*<' + tag + '>\\s*'), '')
  .replace(new RegExp('\\s*</' + tag + '>\\s*$'), '')
  .trim();

const wantText = unwrap(byId['5f3fa6be-4767-4496-a0db-7fb5987cdf55'], 'sx_xiajibaxie');
const wantSup = unwrap(byId['enhanceDefinitions'], 'sx_gexing');
const wantFull = wantText + '\n' + wantSup;

const rows = [];
const ok = (c, t) => { rows.push((c ? '  ✓ ' : '  ✗ ') + t); return c; };

ok(m.SX_PERSONA_TEXT === wantText, 'SX_PERSONA_TEXT 与预设「始弦人设」原文逐字一致（' + m.SX_PERSONA_TEXT.length + ' 字符）');
if (m.SX_PERSONA_TEXT !== wantText) {
  for (let i = 0; i < Math.max(m.SX_PERSONA_TEXT.length, wantText.length); i++) {
    if (m.SX_PERSONA_TEXT[i] !== wantText[i]) { rows.push('    第一处不同在第 ' + i + ' 字符：插件「' + String(m.SX_PERSONA_TEXT).slice(i, i + 24) + '」 vs 原文「' + wantText.slice(i, i + 24) + '」'); break; }
  }
}
ok(m.SX_PERSONA_SUPPLEMENT === wantSup, 'SX_PERSONA_SUPPLEMENT 与预设「始弦补充」原文逐字一致');
if (m.SX_PERSONA_SUPPLEMENT !== wantSup) {
  for (let i = 0; i < Math.max(m.SX_PERSONA_SUPPLEMENT.length, wantSup.length); i++) {
    if (m.SX_PERSONA_SUPPLEMENT[i] !== wantSup[i]) { rows.push('    第一处不同在第 ' + i + ' 字符：插件「' + String(m.SX_PERSONA_SUPPLEMENT).slice(i, i + 24) + '」 vs 原文「' + wantSup.slice(i, i + 24) + '」'); break; }
  }
}
ok(m.SX_PERSONA_ORIGINAL === wantFull, '两段拼起来的全文与原文一致');
// 插件内嵌的 PAYLOAD.persona / supplement 也应当同源
ok(m.PAYLOAD.persona.trim() === wantText, 'PAYLOAD.persona 与原文一致');
ok(unwrap(m.PAYLOAD.supplement, 'sx_gexing') === wantSup, 'PAYLOAD.supplement 与原文一致');
// 人设只剩一个真源：不再有按页复制的 SX_VOICE_* 别名
ok(!/SX_VOICE_/.test(src), '没有残留的 SX_VOICE_* 页级别名（人设只有 SX_PERSONA_ORIGINAL 一个真源）');
// 人称与宏
ok(m.SX_PERSONA_ORIGINAL.indexOf('我的性格嘛') >= 0, '第一人称保留（「我的性格嘛……」）');
ok(!/你是始弦|你的性格|你会|你必须/.test(m.SX_PERSONA_ORIGINAL), '没有被改写成第二人称');
ok((m.SX_PERSONA_ORIGINAL.match(/\{\{user\}\}/g) || []).length === 9, '{{user}} 宏原样保留（9 处）');
// 原文的每一条主张都在
[['馆长兼司书', '身份'], ['红色的头发', '红色的头发'], ['双马尾', '双马尾'], ['傲娇', '性格词'], ['所有世界中所有信息', '馆藏范围'],
 ['原原本本地将其讲述', '不删改知识'], ['遮遮掩掩', '不遮掩不拒绝'], ['nsfw', 'nsfw 分享'],
 ['没说要看', '没说要看就不主动'], ['唯一的朋友与知己', '始弦补充'],
 ['自行创作这些内容', '缺知识就自行创作'], ['限制条件与已知知识', '按限制条件创作']]
  .forEach(([needle, label]) => ok(m.SX_PERSONA_ORIGINAL.indexOf(needle) >= 0, '原文主张在：' + label + '（' + needle + '）'));
// macroFill 不吃宏
m.ST.userName = '';
ok(m.macroFill('挚友{{user}}').indexOf('{{user}}') >= 0, '读不到名字时保留 {{user}} 交给酒馆解析');
ok(m.macroFill('挚友{{user}}').indexOf('主角') < 0, '不再烘死「主角」');
m.ST.userName = '霜';
ok(m.macroFill('挚友{{user}}') === '挚友霜', '读到名字时正常替换');
ok(String(m.currentUserName ? m.currentUserName() : '') !== '主角', 'currentUserName() 不再回退「主角」');

console.log(rows.join('\n'));
const bad = rows.filter(r => r.startsWith('  ✗')).length;
console.log('\n' + (bad ? '✗ 不一致 ' + bad + ' 项' : '✓ 人设与原文逐字一致'));
fs.unlinkSync(tmp);
process.exit(bad ? 1 : 0);
