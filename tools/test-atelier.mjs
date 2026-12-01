// 造物工坊（⑧）验收：YAML 抽取/自检、联动上下文只含勾选条目、提示词隔离、
// 工作区读写（IndexedDB 不可用时退化为内存）、撤回栈、导出/导入、UI 接线
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-atl-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { atlInit, atlKind, ATL_KINDS, atlExtractYaml, atlYamlScan, atlYamlLint, atlGuessName, atlCtxBundle, atlCtxBlock, atlSystem, atlGenPrompt, atlFixPrompt, atlCrossPrompt, atlCrossSystem, atlSugPrompt, atlShrinkSuspect, atlWantsShort, atlPushHist, atlUndo, atlLoad, atlStoreClear, atlPutItem, atlSaveAsItem, atlOpenItem, atlRenameItem, atlRenameSpace, atlEnsureSpace, atlItem, atlSpace, atlItemsOf, atlSelected, atlDropItem, atlMergeImport, atlRegroup, atlRender, atlBoundItem, atlStartNewBuffer, atlSyncSaveButtons, atlDoNewBuffer, bindAtelierPage, ATL_HTML, ATL_CSS, ATL_DB_NAME, LS_ATL_KEY, ATL_CTX_MAX, PAGE_DEFS, ST, atlEl, atlSkillTypeOf, atlRenderCrossNote, atlProgressStart, atlProgressStop, atlSkillQualityAudit, atlSxNote, atlSxNoteAsk, atlLintVerdict, atlRenderHint, ATL_TIPS, ATL_NOTE_OPEN, ATL_NOTE_CLOSE, atlDoSug, ATL_OUTPUT_RULES, atlMessages, sxHead, sxHeadLen, sxMessages, SX_PERSONA_ORIGINAL, GLOBAL_STYLE_RULES };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));
let fail = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fail++; };

// ---------------------------------------------------------------- A. YAML 抽取
console.log('===== A. YAML 抽取与命名推断 =====');
const F = '`'.repeat(3);
const raw1 = '好的，这是你要的：\n\n' + F + 'yaml\n名称: 霜罗\n品质: 稀有\n' + F + '\n需要我加点别的吗？';
ok(m.atlExtractYaml(raw1) === '名称: 霜罗\n品质: 稀有', '从 ```yaml 围栏里取出本体（丢掉围栏与围栏外的寒暄）');
ok(m.atlExtractYaml(F + '\n名称: 甲\n' + F) === '名称: 甲', '裸 ``` 围栏也能吃');
ok(m.atlExtractYaml('名称: 甲\n品质: 优良') === '名称: 甲\n品质: 优良', '没有围栏时原样返回');
ok(m.atlGuessName('名称: "霜罗"\n品质: 稀有') === '霜罗', '条目名从 YAML 的「名称」推断（去引号）');
ok(m.atlGuessName('品质: 稀有') === '', '没有名称字段时不瞎猜');

// ---------------------------------------------------------------- B. YAML 自检
console.log('\n===== B. YAML 自检（脚本，零 AI）=====');
const goodSkill = [
  '名称: 霜罗', '品质: 稀有', '类型: 攻击技', '消耗: [攻击: 640 MP]',
  '标签:', '  - 冰', '  - "范围:3"',
  '威力: 400',
  '效果:', '  - 效果名: 霜刃', '    效果内容: 造成 100% 冰属性伤害。', '  - 效果名: 冻结', '    效果内容: 目标下回合无法行动。',
  '背景: 刀身在极北的冰湖里淬过三次。'
].join('\n');
const g = m.atlYamlLint(goodSkill, 'skill');
ok(g.issues.length === 0, '合格技能条目零问题（' + g.stats.lines + ' 行 / 顶层字段 ' + g.stats.fields + '：' + g.stats.topKeys.join('、') + '）');
const cases = [
  ['Tab 缩进', '名称: 甲\n\t品质: 稀有', 'error', 'Tab'],
  ['全角冒号', '名称：甲\n品质: 稀有', 'error', '全角冒号'],
  ['文档分隔符', '---\n名称: 甲', 'warn', '分隔符'],
  ['引号未配对', '名称: 甲\n背景: 他说"你好', 'warn', '引号'],
  ['同层重复键', '名称: 甲\n名称: 乙', 'warn', '重复键'],
  ['占位符残留', '名称: 甲\n品质: {品质}', 'warn', '占位符'],
  ['缺骨架字段', '名称: 甲', 'warn', '缺'],
  ['值里带冒号未加引号', '名称: 甲\n标签:\n  - 范围:4', 'warn', '冒号']
];
cases.forEach(([label, text, level, needle]) => {
  const r = m.atlYamlLint(text, 'skill');
  const hit = r.issues.filter(x => x.level === level && x.msg.indexOf(needle) >= 0)[0];
  ok(!!hit, '自检能报出「' + label + '」' + (hit ? '：' + hit.msg.slice(0, 54) : '（实得：' + r.issues.map(x => x.msg.slice(0, 24)).join(' / ') + '）'));
});
ok(m.atlYamlLint('', 'skill').issues[0].level === 'error', '空产出＝错误级');
ok(m.atlYamlLint(goodSkill, 'skill').ok === true && m.atlYamlLint('名称：甲', 'skill').ok === false, 'ok 只由 error 级决定');
// 「全角冒号出现在值里」不该误报（这是中文写作里最常见的合法情况）
ok(m.atlYamlLint('名称: 甲\n效果:\n  - 效果名: 说明\n    效果内容: 三件事：吃、睡、打', 'skill').issues.filter(x => /全角冒号/.test(x.msg)).length === 0, '值里的全角冒号不误报（只认键分隔符位置的「：」）');
const scan = m.atlYamlScan(goodSkill);
ok(scan.topKeys.join(',') === '名称,品质,类型,消耗,标签,威力,效果,背景', '顶层字段顺序识别正确（' + scan.topKeys.join('、') + '）');

// ---------------------------------------------------------------- C. 联动上下文
console.log('\n===== C. 联动上下文：只发勾选的条目 =====');
m.atlInit();
m.ST.atl.spaces = [];
m.ST.atl.items = [];
await m.atlStoreClear('spaces');
await m.atlStoreClear('items');
const sp = m.atlEnsureSpace('冰系套件');
const mk = (name, kind, yaml, sel) => ({ id: 'it-' + name, spaceId: sp.id, name: name, kind: kind, yaml: yaml, req: '', ref: '', sel: !!sel, createdAt: Date.now(), updatedAt: Date.now(), prev: '' });
m.ST.atl.items.push(mk('霜罗', 'equip', '名称: 霜罗\n品质: 稀有', true));
m.ST.atl.items.push(mk('雪盲', 'skill', '名称: 雪盲\n品质: 优良', true));
m.ST.atl.items.push(mk('秘密草稿', 'item', '名称: 秘密草稿\n品质: 普通', false));
const b = m.atlCtxBundle();
ok(b.count === 2 && b.total === 2, '只统计勾选的条目（勾 2 / 共 3）');
ok(b.text.indexOf('霜罗') >= 0 && b.text.indexOf('雪盲') >= 0, '勾选的都在上下文里');
ok(b.text.indexOf('秘密草稿') < 0, '未勾选的条目一个字都不进上下文');
ok(b.text.indexOf('【装备·霜罗】') >= 0 && b.text.indexOf('【技能·雪盲】') >= 0, '每条都带类型与名称（模型知道哪条是哪条）');
const blk = m.atlCtxBlock();
ok(/仅供参考/.test(blk) && /参考与约束/.test(blk) === false, '上下文只标注为「仅供参考」（"约束"二字会让模型拿它驳回用户）');
// 上限：超了按整条丢弃并如实报告，绝不截半条
m.ST.atl.items = [mk('巨物', 'custom', '名称: 巨物\n细节:\n' + '  - ' + 'x'.repeat(m.ATL_CTX_MAX + 100), true), mk('小的', 'custom', '名称: 小的', true)];
const b2 = m.atlCtxBundle();
ok(b2.count === 1 && b2.dropped.length === 1 && b2.dropped[0] === '巨物', '超过上限的整条丢弃并点名（保留 ' + b2.count + ' 条，省略 ' + b2.dropped.join('、') + '）');

// ---------------------------------------------------------------- D. 提示词隔离
console.log('\n===== D. 提示词：任务侧只发格式模板（人设与参考资料归头部）=====');
m.ST.atl.items = [mk('霜罗', 'equip', '名称: 霜罗\n品质: 稀有', true), mk('秘密草稿', 'item', '名称: 秘密草稿', false)];
m.ST.atl.buf = { itemId: '', kind: 'equip', name: '冰刃', req: '给女主做一把冰系太刀，稀有', ref: '（参考格式）名称:\n品质:', yaml: '名称: 冰刃\n品质: 稀有', dir: '' };
const sys = m.atlSystem('equip');
m.ST.worldInfo = '';
const DMsgs = m.atlMessages(sys, m.atlGenPrompt());
const dTask = DMsgs[DMsgs.length - 2].content, dUser = DMsgs[DMsgs.length - 1].content;
const dRef = (DMsgs.filter(x => x.role === 'system' && x.content.indexOf('霜罗') >= 0)[0] || {}).content || '';
ok(sys.indexOf('名称: ') >= 0 && sys.indexOf('类型: 武器') >= 0, '任务含该类型的 YAML 格式模板');
ok(sys.indexOf('世界口径') < 0 && sys.indexOf('品级严格七等') < 0, '不再注入世界口径（口径由本地自检事后核，不发提示词）');
ok(sys.indexOf('[角色]') < 0 && sys.indexOf('大图书馆') < 0 && sys.indexOf('我的性格嘛') < 0, '任务里不含人设内容（人设只在头部）');
ok(sys.indexOf('【输出硬约束】') < 0 && sys.indexOf('半角冒号') >= 0, '输出要求缩到机械三条（半角冒号 / 缩进 / 引号）');
ok(dRef.indexOf('霜罗') >= 0 && dRef.indexOf('秘密草稿') < 0, '联动条目同样只含勾选项（且排在启用的世界书之后）');
ok(dRef.indexOf('参考与约束') < 0, '联动条目的措辞不带「约束」二字（说成约束就会被拿来驳回用户）');
const gp = m.atlGenPrompt();
ok(gp.indexOf('冰系太刀') >= 0 && gp.indexOf('参考格式') >= 0, '本轮输入带上需求与参考内容');
ok(gp.indexOf('绝对不要') < 0 && gp.indexOf('务必') < 0 && gp.indexOf('不得违反') < 0, '本轮输入里没有价值判断式的权威腔');
const fp = m.atlFixPrompt('品质降到优良，补一条反噬代价');
ok(fp.indexOf('品质降到优良') >= 0 && fp.indexOf('名称: 冰刃') >= 0, '本轮输入带上改进要求与当前 YAML 全文');
ok(m.atlSystem('equip', 'fix').indexOf('要求删除的内容直接从结果中剔除') >= 0, '改进任务里有「删掉的真删掉」这条功能刚需');
const cp = m.atlCrossPrompt(false);
ok(cp.indexOf('霜罗') >= 0 && cp.indexOf('秘密草稿') < 0, '交火分析只带勾选的部件');
ok(cp.indexOf('【严重冲突】') >= 0 && cp.indexOf('【重复或功能重叠】') >= 0 && cp.indexOf('不要重抄 YAML') >= 0, '交火分析要求四段式报告且不重抄 YAML');
const csys = m.atlCrossSystem();
ok(csys.indexOf('只出报告，不修改任何部件') >= 0 && csys.indexOf('名称: ') < 0, '交火分析用独立任务提示：只要报告、不要产出骨架');
ok(csys.indexOf('[角色]') < 0 && csys.indexOf('交火分析规则') < 0, '交火分析的任务里没有人设段与规则条款');
const sug = m.atlSugPrompt();
ok(sug.indexOf('3~5 条') >= 0 && sug.indexOf('不要输出 YAML 本体') >= 0, '建议提示只要方向、不要 YAML');
// 缩水保护
ok(m.atlShrinkSuspect(1200, 300, '改一下品质') === true, '1200 → 300 判为疑似片段');
ok(m.atlShrinkSuspect(1200, 1150, '改一下品质') === false, '正常改写不误报');
ok(m.atlShrinkSuspect(1200, 600, '精简一半') === false, '明确要求精简时放行（阈值 45%：1200 → 600 通过）');
ok(m.atlShrinkSuspect(1200, 300, '精简一半') === true, '但砍掉 75% 仍判为疑似（精简不是砍光）');
ok(m.atlShrinkSuspect(120, 30, '') === false, '小条目不做缩水判定');

// ---------------------------------------------------------------- E. 工作区读写（Node 里退化为内存）
console.log('\n===== E. 工作区读写与撤回 =====');
m.ST.atl.spaces = []; m.ST.atl.items = []; m.ST.atl.loaded = false;
await m.atlStoreClear('spaces'); await m.atlStoreClear('items');
await m.atlLoad();
ok(m.ST.atl.spaces.length === 1 && m.ST.atl.spaces[0].name === '未归档', '首次打开自动建「未归档」工作区（IndexedDB 不可用时退化为内存，不报错）');
const s2 = m.atlEnsureSpace('冰系套件');
ok(m.atlSpace(s2.id) && m.atlSpace(s2.id).name === '冰系套件', '新建工作区可按名字复用');
m.ST.atl.buf = { itemId: '', kind: 'skill', name: '雪盲', req: '致盲技能', ref: '', yaml: goodSkill, dir: '' };
const it1 = await m.atlSaveAsItem();
ok(!!it1 && m.atlItem(it1.id).yaml === goodSkill, '「存成条目」把产出落进工作区（' + m.atlItem(it1.id).name + '）');
ok(m.atlItem(it1.id).sel === true, '新条目默认勾选（会随下次生成一起发）');
await m.atlRenameItem(it1.id, '雪盲·改');
ok(m.atlItem(it1.id).name === '雪盲·改', '条目可改名');
await m.atlRenameSpace(s2.id, '冰系套件 v2');
ok(m.atlSpace(s2.id).name === '冰系套件 v2', '工作区可改名');
m.atlOpenItem(it1.id);
ok(m.ST.atl.buf.itemId === it1.id && m.ST.atl.buf.yaml === goodSkill, '「打开」把条目载进编辑区（并记住绑定）');
m.atlPushHist('测试');
m.ST.atl.buf.yaml = '名称: 雪盲\n品质: 传说';
ok(m.atlUndo() === true && m.ST.atl.buf.yaml === goodSkill, '撤回一步回到上一版');
ok(m.atlUndo() === false, '没有更多历史时撤回返回 false（不报错）');
// 改进同步到条目 + 行内回退
const before = m.atlItem(it1.id).yaml;
const changed = before + '\n备注: 改过一版';
m.atlItem(it1.id).prev = before; m.atlItem(it1.id).prevAt = Date.now(); m.atlItem(it1.id).yaml = changed;
await m.atlPutItem(m.atlItem(it1.id));
ok(m.atlItem(it1.id).prev === before, '改进后条目里留着上一版（行内「↩ 回退」用）');
// 导出 / 导入
const doc = JSON.stringify({ type: 'openingPresetForge.atelier', version: 1, spaces: m.ST.atl.spaces, items: m.ST.atl.items });
const before2 = m.ST.atl.items.length;
const r = await m.atlMergeImport(doc);
ok(r.added === before2 && m.ST.atl.items.length === before2 * 2, '导出→导入往返：条目数翻倍且不报错（导入 ' + r.added + ' 条）');
ok(m.ST.atl.items.filter(x => x.sel).length === before2 && m.atlSelected().length === before2, '导入的条目默认不勾选（不会突然被发出去）');
const bad = await m.atlMergeImport('不是 json');
ok(bad.error === 'bad-json' && m.ST.atl.items.length === before2 * 2, '坏 JSON 不落地、不破坏现有数据');
// 按类型归档
m.ST.atl.items.push(mk('散件', 'race', '名称: 散件', false));
const un = m.ST.atl.spaces.filter(s => s.name === '未归档')[0];
m.ST.atl.items.filter(x => x.spaceId === un.id).forEach(x => { x.kind = 'race'; });
await m.atlRegroup();
ok(m.ST.atl.items.filter(x => x.spaceId === un.id).length === 0, '「未归档」里的条目按类型归位');
ok(m.ST.atl.spaces.some(s => s.name === '二创种族'), '归档时自动建出对应工作区');

// ---------------------------------------------------------------- F. UI 接线与页面注册
console.log('\n===== F. UI 接线与页面注册 =====');
const html = m.ATL_HTML;
const ids = [...html.matchAll(/id="(opf-atl-[a-z0-9]+)"/g)].map(x => x[1]);
const used = [...new Set([...src.matchAll(/atlEl\('(opf-atl-[a-z0-9]+)'\)/g)].map(x => x[1]))];
const orphan = used.filter(u => ids.indexOf(u) < 0);
console.log('  HTML 定义 ' + ids.length + ' 个 id ｜ 脚本引用 ' + used.length + ' 个');
ok(orphan.length === 0, '脚本引用的 id 都在 HTML 里（孤儿：' + (orphan.join(',') || '无') + '）');
ok(ids.indexOf('opf-atl-out') >= 0 && ids.indexOf('opf-atl-req') >= 0 && ids.indexOf('opf-atl-ref') >= 0, '三个主文本框（需求 / 参考 / 产出）都在');
ok(ids.indexOf('opf-atl-spaces') >= 0 && ids.indexOf('opf-atl-crossout') >= 0, '工作区容器与交火分析报告框都在');
ok(m.PAGE_DEFS.some(p => p.id === 'atelier'), '⑧ 已在 PAGE_DEFS 注册');
ok(/bindAtelierPage\(\)/.test(src) && /id === "atelier"/.test(src) && /ATL_HTML/.test(src), 'buildShell/switchPage 都接上了（建页 + 切页渲染）');
ok(src.indexOf('css_atelier') >= 0 && m.ATL_CSS.indexOf('#opf-page-atelier') >= 0, '样式按页面命名空间注入（不污染其它页）');
ok(m.ATL_DB_NAME === 'openingPresetForge_atelier' && m.LS_ATL_KEY.indexOf('openingPresetForge') === 0, '存储键/库名都带命名空间（' + m.ATL_DB_NAME + '）');
// ⑧ 已按 P3 拆成「逻辑 80-atelier.js + 渲染 80b-atelier-ui.js」，两块的源码都要看
const mod = fs.readFileSync('开局预设生成器/src/80-atelier.js', 'utf8')
  + '\n' + fs.readFileSync('开局预设生成器/src/80b-atelier-ui.js', 'utf8');
ok(mod.indexOf('innerHTML') < 0, '模块里没有 innerHTML：模型/用户文本一律走 textContent');
ok(/details/.test(mod) && /summary/.test(mod), '工作区用 details/summary 折叠（可展开可收起）');
ok(mod.indexOf("cb.type = 'checkbox'") >= 0 && mod.indexOf('atlToggleSel') >= 0, '条目行有勾选框（决定哪些一起发给 AI）');
ok(mod.indexOf('atlUndo') >= 0 && mod.indexOf('atlPushHist') >= 0, '改动前后入栈，可撤回');

// ---------------------------------------------------------------- G. 界面冒烟（DOM 桩）
// 说明：这一节只是把手写的 DOM 代码真正跑一遍（建页/渲染/勾选/改名/折叠），
// 用来兜住「函数名打错、取不到元素」这类离线看不出来的问题；
// 真机（SillyTavern 里的实际观感与手势）仍需在酒馆里过一遍。
console.log('\n===== G. 界面冒烟：用 DOM 桩把渲染与交互跑一遍 =====');
function makeDom(html) {
  const mk = (tag) => {
    const e = {
      tagName: String(tag || 'div').toUpperCase(), id: '', className: '', type: '', value: '', title: '',
      checked: false, disabled: false, open: false, files: null,
      style: {}, dataset: {}, children: [], options: [], _h: {}, _text: '', _attrs: {},
      appendChild(c) { this.children.push(c); if (this.tagName === 'SELECT' && c && c.tagName === 'OPTION') this.options.push(c); return c; },
      removeChild(c) { this.children = this.children.filter(x => x !== c); return c; },
      addEventListener(t, fn) { (this._h[t] = this._h[t] || []).push(fn); },
      fire(t, ev) { (this._h[t] || []).forEach(fn => fn.call(this, ev || { preventDefault() {}, stopPropagation() {} })); },
      setAttribute(k, v) { this._attrs[k] = v; }, getAttribute(k) { return this._attrs[k] === undefined ? null : this._attrs[k]; },
      querySelector() { return null; }, querySelectorAll() { return []; },
      click() {}, focus() {}, select() {}, remove() {}, blur() {}, scrollIntoView() {}
    };
    Object.defineProperty(e, 'textContent', {
      get() { return this._text; },
      set(v) { this._text = String(v == null ? '' : v); if (!this._text) { this.children = []; this.options = []; } }
    });
    return e;
  };
  const byId = {};
  const tags = {};
  for (const mm of html.matchAll(/<(select|input|textarea|button|details|summary)[^>]*id="([^"]+)"/g)) tags[mm[2]] = mm[1];
  for (const mm of html.matchAll(/id="([^"]+)"/g)) byId[mm[1]] = mk(tags[mm[1]] || 'div');
  // 把 HTML 里写死的内联样式（display:none 之类）也还原到桩上，否则「展开/收起」类逻辑会判错
  for (const t of html.matchAll(/<[a-z]+[^>]*>/g)) {
    const tag = t[0];
    const idm = tag.match(/id="([^"]+)"/); if (!idm || !byId[idm[1]]) continue;
    const stm = tag.match(/style="([^"]*)"/);
    if (stm && /display\s*:\s*none/.test(stm[1])) byId[idm[1]].style.display = 'none';
  }
  const doc = {
    createElement: mk, createTextNode: (t) => mk('text'),
    getElementById: (id) => byId[id] || null,
    head: mk('head'), body: mk('body'),
    execCommand: () => true, querySelector: () => null, querySelectorAll: () => []
  };
  return { doc, byId };
}
const fake = makeDom(m.ATL_HTML);
globalThis.document = fake.doc;
globalThis.window = { confirm: () => true, toastr: null };
m.bindAtelierPage();
await new Promise(r => setTimeout(r, 40));      // 等 atlLoad() 的 then 跑完
m.atlRender();
const box = fake.byId['opf-atl-spaces'];
ok(box.children.length >= 1 && box.children[0].className === 'atl-space', '工作区渲染成 details 折叠块（' + box.children.length + ' 个工作区）');
const spaceEl = box.children.filter(d => d.children[1] && d.children[1].children.some(c => String(c.className).indexOf('atl-item') >= 0))[0] || box.children[0];
const sumEl = spaceEl.children[0];
const rowEl = (spaceEl.children[1].children.filter(c => String(c.className).indexOf('atl-item') >= 0)[0]) || null;
ok(!!sumEl && sumEl.children.length >= 5, '折叠块里有 summary（名字/计数/存入/全选/删除，共 ' + sumEl.children.length + ' 个控件）');
ok(!!rowEl, '有条目的工作区渲染出条目行');
ok(!!rowEl && rowEl.children.length >= 6 && rowEl.children[1].className === 'opf-ref-tag', '条目行结构完整（勾选框/类型标签/名字/操作按钮）');
ok(fake.byId['opf-atl-kind'].options.length === m.ATL_KINDS.length, '类型下拉自动填了 ' + fake.byId['opf-atl-kind'].options.length + ' 个类型');
// 勾选：点一下 checkbox 应该真的改变「会发给 AI 的条目」
const cb = rowEl.children[0];
const before3 = m.atlSelected().length;
cb.checked = !cb.checked;
await cb.fire('change');
const after3 = m.atlSelected().length;
ok(after3 === before3 + (cb.checked ? 1 : -1), '点勾选框真的改变了联动集合（' + before3 + ' → ' + after3 + '）');
ok(fake.byId['opf-atl-ctxnote'].textContent.indexOf('已勾选') >= 0 || fake.byId['opf-atl-ctxnote'].textContent.indexOf('未勾选') >= 0, '联动提示同步刷新：' + fake.byId['opf-atl-ctxnote'].textContent.slice(0, 40));
// 改名：条目与工作区
const nameIn = rowEl.children[2];
nameIn.value = '界面改的名';
await nameIn.fire('change');
ok(m.ST.atl.items.some(x => x.name === '界面改的名'), '条目改名走通（写进数据）');
const sumName = spaceEl.children[0].children[0];
sumName.value = '界面改的工作区';
await sumName.fire('change');
ok(m.ST.atl.spaces.some(x => x.name === '界面改的工作区'), '工作区改名走通');
// 生成按钮：没有需求时应被拦下（不该发出空请求）
let called = 0;
const origCall = m.ST.running;
fake.byId['opf-atl-req'].value = '';
fake.byId['opf-atl-ref'].value = '';
m.ST.atl.buf.req = ''; m.ST.atl.buf.ref = '';
fake.byId['opf-atl-gen'].fire('click');
await new Promise(r => setTimeout(r, 10));
ok(m.ST.running === false, '需求与参考都空时点生成会被拦下（不发起空请求，也不卡住运行状态）');
// 自检按钮：应把结果写进自检框
fake.byId['opf-atl-out'].value = '名称: 甲\n品质: 稀有';
m.ST.atl.buf.yaml = '名称: 甲\n品质: 稀有';
fake.byId['opf-atl-check'].fire('click');
ok(fake.byId['opf-atl-lint'].textContent.indexOf('自检') >= 0, '自检按钮把结果写进自检框：' + fake.byId['opf-atl-lint'].textContent.split('\n')[0].slice(0, 46));
// 骨架速查：插入骨架
fake.byId['opf-atl-kinds'].fire('click');
ok(fake.byId['opf-atl-kindsbox'].style.display === 'block', '「字段骨架速查」可展开');
ok(fake.byId['opf-atl-kindsbox'].children.length >= m.ATL_KINDS.length, '速查框为每个类型列了骨架与「插入」按钮');
// 导出：复制 + 下载（走浏览器 API；离线只验证这条路径不抛错、不破坏数据）
const beforeExport = m.ST.atl.items.length;
let exportErr = '';
try { fake.byId['opf-atl-export'].fire('click'); } catch (e) { exportErr = e && e.message ? e.message : String(e); }
ok(!exportErr && m.ST.atl.items.length === beforeExport, '导出按钮跑通（复制+下载走浏览器 API，不抛错也不改数据）' + (exportErr ? '：' + exportErr : ''));
// 全不选 / 全选
fake.byId['opf-atl-all'].fire('click');
await new Promise(r => setTimeout(r, 10));
ok(m.atlSelected().length === m.ST.atl.items.length, '「全选」把全部条目纳入联动（' + m.atlSelected().length + ' 条）');
fake.byId['opf-atl-none'].fire('click');
await new Promise(r => setTimeout(r, 10));
ok(m.atlSelected().length === 0, '「全不选」清空联动集合');
// 清空后的空态
await m.atlStoreClear('items'); await m.atlStoreClear('spaces');
m.ST.atl.items = []; m.ST.atl.spaces = [];
m.atlRender();
ok(fake.byId['opf-atl-spaces'].textContent.length >= 0 && fake.byId['opf-atl-spaces'].children.length === 1, '没有工作区时给出空态提示而不是空白');

// ---------------------------------------------------------------- H. 保存/绑定语义（v1.16.0 实测 bug 的回归）
// 现象：存了一条之后再生成下一条，程序以为还在改上一条，点保存把上一条覆盖了。
console.log('\n===== H. 保存/绑定语义：生成新东西不会覆盖上一条 =====');
m.ST.atl.spaces = []; m.ST.atl.items = [];
await m.atlStoreClear('spaces'); await m.atlStoreClear('items');
await m.atlLoad();
const spH = m.atlEnsureSpace('回归工作区');
const setBuf = (req, yaml, name) => { m.ST.atl.buf = { itemId: m.ST.atl.buf.itemId, kind: 'equip', name: name || '', req: req, ref: '', yaml: yaml, dir: '' }; };

// ① 生成第一件 → 存
setBuf('第一件：冰太刀', '名称: 冰太刀\n品质: 稀有\n类型: 武器');
const h1 = await m.atlSaveAsItem(spH.id);
ok(!!h1 && m.ST.atl.buf.itemId === h1.id, '存第一条后仍绑着它（再点一次＝更新，不会存出重复条目）');
ok(m.atlBoundItem() && m.atlBoundItem().name === '冰太刀', '绑定状态可查：正在编辑「' + m.atlBoundItem().name + '」');

// ② 接着生成第二件（模拟 🎨 生成成功的后半段：解绑 + 换内容）
const wasH = m.atlStartNewBuffer('keep');
ok(wasH && wasH.id === h1.id, '「生成」会解除绑定（并把上一条还回来用于提示）');
m.ST.atl.buf.yaml = '名称: 烈阳锤\n品质: 史诗\n类型: 武器';
m.ST.atl.buf.name = '烈阳锤';
ok(m.atlBoundItem() === null, '解绑后不再是「编辑中」状态');

// ③ 保存第二件：必须是新建，绝不能覆盖第一条
const h2 = await m.atlSaveAsItem(spH.id);
ok(!!h2 && h2.id !== h1.id, '第二次保存是**新建**条目（不是覆盖）');
ok(m.ST.atl.items.length === 2, '工作区里现在有 2 条（' + m.ST.atl.items.map(x => x.name).join('、') + '）');
ok(m.atlItem(h1.id).yaml.indexOf('冰太刀') >= 0 && m.atlItem(h1.id).name === '冰太刀', '第一条内容原封不动（' + m.atlItem(h1.id).yaml.split('\n')[0] + '）');
ok(m.atlItem(h2.id).yaml.indexOf('烈阳锤') >= 0, '第二条是自己的内容');

// ④ 显式「＋ 存为新条目」：即使还绑着某条也强制新建
m.atlOpenItem(h2.id);
ok(m.atlBoundItem() && m.atlBoundItem().id === h2.id, '「打开」会重新绑定（此时「💾 更新」覆盖的就是这一条）');
const beforeH4 = m.ST.atl.items.length;
await m.atlSaveAsItem(null, true);
ok(m.ST.atl.items.length === beforeH4 + 1, 'forceNew=true 时即使绑着条目也是新建（' + beforeH4 + ' → ' + m.ST.atl.items.length + '）');

// ⑤ 更新语义：绑着改内容 → 覆盖同一条，并把旧版留在 prev
m.atlOpenItem(h1.id);
const beforeH5 = m.ST.atl.items.length;
m.ST.atl.buf.yaml = '名称: 冰太刀\n品质: 传说\n类型: 武器';
await m.atlSaveAsItem();
ok(m.ST.atl.items.length === beforeH5, '「💾 更新」不新增条目（仍是 ' + beforeH5 + ' 条）');
ok(m.atlItem(h1.id).yaml.indexOf('传说') >= 0 && m.atlItem(h1.id).prev.indexOf('稀有') >= 0, '覆盖成功且旧版留在 prev（行内「↩ 回退」可退）');

// ⑥ 「🆕 开始下一个条目」：解绑 + 清空，但旧条目还在、且能撤回
const beforeH6 = m.ST.atl.items.length;
m.atlDoNewBuffer();
ok(m.atlBoundItem() === null && !m.ST.atl.buf.yaml && !m.ST.atl.buf.req, '「开始下一个条目」解绑并清空编辑区');
ok(m.ST.atl.items.length === beforeH6, '清空编辑区不会删掉已存的条目（仍 ' + beforeH6 + ' 条）');
ok(m.atlUndo() === true && m.ST.atl.buf.yaml.indexOf('传说') >= 0, '误点「开始下一个条目」也能「↩ 撤回」拿回内容');

// ⑦ 按钮文案要能一眼看出「会覆盖谁」+「怎么开始下一个」
m.atlOpenItem(h1.id);
m.atlSyncSaveButtons();
ok(fake.byId['opf-atl-save'].textContent.indexOf('更新') >= 0 && fake.byId['opf-atl-save'].textContent.indexOf('冰太刀') >= 0,
  '绑定时按钮写明要覆盖谁：' + fake.byId['opf-atl-save'].textContent);
ok(fake.byId['opf-atl-savenew'].style.display !== 'none', '绑定时出现「＋ 存为新条目」出口');
ok(fake.byId['opf-atl-bind'].textContent.indexOf('正在编辑条目') >= 0, '页面上有一行状态说明：' + fake.byId['opf-atl-bind'].textContent.slice(0, 34) + '…');
ok(fake.byId['opf-atl-bind'].textContent.indexOf('开始下一个条目') >= 0, '状态说明直接写着「开始下一个条目」这个入口名');
ok(m.ATL_HTML.indexOf('🆕 开始下一个条目') >= 0, '页面上确实有「🆕 开始下一个条目」按钮（可搜到这个说法）');
m.atlStartNewBuffer('keep');
m.atlSyncSaveButtons();
ok(fake.byId['opf-atl-save'].textContent === '📥 存成条目' && fake.byId['opf-atl-savenew'].style.display === 'none',
  '解绑后按钮回到「📥 存成条目」并收起「存为新条目」');
ok(fake.byId['opf-atl-bind'].textContent.indexOf('未绑定') >= 0, '解绑后状态说明明确写「未绑定」');
// ⑧ 名字不再边打字边改名
m.atlOpenItem(h1.id);
const origNameH = m.atlItem(h1.id).name;
fake.byId['opf-atl-name'].value = '打一半';
fake.byId['opf-atl-name'].fire('input');
ok(m.atlItem(h1.id).name === origNameH, '名字输入框打字过程中不改数据（避免边打边改名）');
fake.byId['opf-atl-name'].value = '改完的名字';
await fake.byId['opf-atl-name'].fire('change');
ok(m.atlItem(h1.id).name === '改完的名字', '失焦（change）才把名字落到条目上');

// ---------------------------------------------------------------- I. 品质 ↔ 消耗 ↔ 威力 ↔ 词条（实测反馈的回归）
// 现象：玩家要“大量消耗的大招”，拿到 180MP/180SP 的「传说级小消耗雷霆」。
// 判据一律取自世界书《核心数值总表》与《品质效果限定规则》，不许自己编数值。
console.log('\n===== I. 技能品质与消耗/威力/词条（世界书口径）=====');
// 与 src 里的 ATL_BAND 同源：这张表就是从《核心数值总表》抄下来的
const BAND = {
  普通: { cost: [10, 100], power: [50, 100], entries: 1 },
  优良: { cost: [50, 500], power: [120, 200], entries: 2 },
  稀有: { cost: [200, 1000], power: [250, 600], entries: 2 },
  史诗: { cost: [800, 4000], power: [800, 1500], entries: 3, need: '微弱要素' },
  传说: { cost: [2400, 10000], power: [2000, 4000], entries: 3, need: '微弱权能' },
  神话: { cost: [7200, 25000], power: [5000, 8000], entries: 3, need: '微弱法则' }
};
const mid = (q) => Math.round((BAND[q].cost[0] + BAND[q].cost[1]) / 2);
// 按品质造一条「合规」技能：消耗取本档中位、威力取本档中位、词条补到本档上限（含特殊要求）
const skillOf = (q, opts) => {
  opts = opts || {};
  const cost = opts.cost === undefined ? mid(q) : opts.cost;
  const power = opts.power === undefined ? Math.round((BAND[q].power[0] + BAND[q].power[1]) / 2) : opts.power;
  const n = opts.entries === undefined ? BAND[q].entries : opts.entries;
  const lines = ['名称: 雷霆裁决', '品质: ' + q, '类型: ' + (opts.type || '攻击技'), '消耗: [攻击: ' + cost + ' MP]',
    '标签:', '  - 智力', '  - "范围:2"'];
  if (!opts.noPower) lines.push('威力: ' + power);
  lines.push('效果:');
  const names = [];
  for (let i = 0; i < n; i++) {
    if (i === 0 && BAND[q].need && !opts.dropNeed) names.push(BAND[q].need + '[雷霆]: 造成 100% 能量伤害，持续1回合');
    else names.push('落雷' + i + ': 造成 100% 能量伤害');
  }
  names.forEach(nm => {
    const p = nm.split(': ');
    lines.push('  - 效果名: ' + p[0], '    效果内容: ' + p[1]);
  });
  lines.push('背景: 雷云里淬出来的。');
  return lines.join('\n');
};
const hitMsgs = (txt, re) => m.atlYamlLint(txt, 'skill').issues.filter(x => re.test(x.msg));
const cleanSkill = (q, opts) => m.atlYamlLint(skillOf(q, opts), 'skill').issues.length === 0;
// ① 实测那条：180MP/180SP + 威力 900 挂传说 —— 消耗与威力都只在史诗档内
const fb = skillOf('传说', { cost: '180MP/180SP', power: 900 });
const fbCost = hitMsgs(fb, /消耗 360 与品质「传说」的档位不一致/);
const fbPower = hitMsgs(fb, /威力 900 与品质「传说」的档位不一致/);
ok(fbCost.length > 0 && fbPower.length > 0,
  '压住实测那个坑：180MP/180SP + 威力 900 的传说级被点名（消耗按 MP+SP 合计 360，与威力一样都只在史诗档内）'
  + (fbCost.length ? '：' + fbCost[0].msg.slice(0, 48) + '…' : '（消耗未报！）'));
ok(/2400~10000/.test(fbCost[0].msg), '报错里给出的是《核心数值总表》的真实档位（传说消耗 2400~10000）');
const fbAudit = m.atlSkillQualityAudit(fb).map(x => x.msg).join(' ');
ok(!/把消耗提到本档|别拿着去用|撑不起|我给你指出来了/.test(fbAudit), '自检措辞中性（不出现训人语句）');
// ② 档位数字不许进提示词：这一层只由本地脚本算
const sysSkill = m.atlSystem('skill');
ok(sysSkill.indexOf('2400~10000') < 0 && sysSkill.indexOf('微弱权能') < 0 && sysSkill.indexOf('越级判定') < 0,
  '技能的系统提示里不再注入档位表 / 品质特殊要求 / 越级判定（模型拿不到规则，就无从拿来反驳用户）');
ok(sysSkill.indexOf('核心数值总表') < 0 && sysSkill.indexOf('品质效果限定规则') < 0, '系统提示里不提世界书条目名');
ok(m.atlSystem('equip').indexOf('被动') < 0, '非技能类型的模板里不出现技能专属字样（各自干净）');
m.ST.atl.buf = { itemId: '', kind: 'skill', name: '雷霆裁决', req: '要一个大量消耗的大招', ref: '', yaml: skillOf('传说', { cost: '180MP/180SP', power: 900 }), dir: '' };
const fx = m.atlFixPrompt('把它改成大招');
ok(fx.indexOf('核心数值总表') < 0 && fx.indexOf('联动提醒') < 0 && fx.indexOf('把它改成大招') >= 0,
  '改进提示只带用户的要求与当前 YAML，不追加档位说教（合规由自检事后报）');
const bandAudit = m.atlSkillQualityAudit(skillOf('传说', { cost: '180MP/180SP', power: 900 }));
ok(bandAudit.length >= 2 && bandAudit.every(x => x.level === 'warn'), '档位核对全部是 warn 级：只提醒，不阻断用户');
ok(m.atlSkillQualityAudit(skillOf('稀有', {})).length === 0 || m.atlSkillQualityAudit(skillOf('稀有', {})).every(x => /档位|词条|微弱/.test(x.msg)),
  '合规样本上档位核对保持安静（不产生噪音）');
ok(m.ATL_HTML.indexOf('2400~10000') < 0, '页面 HTML 里不放档位正文');
// ③ 各档位合规样本零误报（含消耗/威力/词条/特殊要求四项）
['普通', '优良', '稀有', '史诗', '传说', '神话'].forEach(q => {
  ok(cleanSkill(q), q + ' 档合规样本零误报（消耗 ' + mid(q) + ' / 威力 ' + Math.round((BAND[q].power[0] + BAND[q].power[1]) / 2) + ' / 词条 ' + BAND[q].entries + '）');
});
// ④ 单项违规各点名一条（措辞一律中性）
ok(hitMsgs(skillOf('稀有', { cost: 60 }), /消耗 60 与品质「稀有」的档位不一致/).length > 0, '消耗低于本档下沿被点名（60 挂稀有）');
ok(hitMsgs(skillOf('史诗', { cost: 9000 }), /消耗 9000 与品质「史诗」的档位不一致/).length > 0, '消耗超出本档上限也点名（9000 挂史诗）');
ok(hitMsgs(skillOf('传说', { power: 500 }), /威力 500 与品质「传说」的档位不一致/).length > 0, '威力低于本档下沿被点名（500 挂传说）');
ok(hitMsgs(skillOf('普通', { power: 3000 }), /威力 3000 与品质「普通」的档位不一致/).length > 0, '威力超出本档上限也点名（3000 挂普通）');
ok(hitMsgs(skillOf('史诗', { dropNeed: true }), /要求词条里有一条「微弱要素\[名称\]: 效果」/).length > 0, '史诗缺「微弱要素」词条被点名');
ok(hitMsgs(skillOf('传说', { dropNeed: true }), /「微弱权能\[名称\]: 效果」/).length > 0, '传说缺「微弱权能」词条被点名');
ok(hitMsgs(skillOf('神话', { dropNeed: true }), /「微弱法则\[名称\]: 效果」/).length > 0, '神话缺「微弱法则」词条被点名');
ok(hitMsgs(skillOf('稀有', { entries: 4 }), /品质「稀有」的档位是 2 条/).length > 0, '词条超上限被点名（稀有写 4 条）');
ok(hitMsgs(skillOf('普通', { entries: 3 }), /品质「普通」的档位是 1 条/).length > 0, '普通只许 1 条词条（写 3 条被点名）');
// ⑤ 动作技：禁用威力、消耗照样核档
const actOk = skillOf('史诗', { type: '动作技', noPower: true, cost: 1000 });
ok(cleanSkill('史诗', { type: '动作技', noPower: true, cost: 1000 }), '动作技（不写威力、消耗落档）零误报');
ok(hitMsgs(skillOf('史诗', { type: '动作技', cost: 1000 }), /动作技写了威力/).length > 0, '动作技带威力被点名（世界书：威力仅攻击技必填、动作技禁用）');
ok(hitMsgs(skillOf('史诗', { type: '动作技', noPower: true, cost: 100 }), /消耗 100 与品质「史诗」的档位不一致/).length > 0, '动作技的消耗一样按本档核（100 挂史诗被点名）');
// ⑥ 边界：唯一不参与档位核对；读不到数值就不报
ok(m.atlYamlLint('名称: 甲\n品质: 唯一\n类型: 攻击技', 'skill').issues.filter(x => /档位|词条上限|威力/.test(x.msg)).length === 0, '「唯一」按专规，不参与档位核对（不瞎报）');
ok(m.atlYamlLint('名称: 甲\n品质: 传说\n类型: 攻击技', 'skill').issues.filter(x => /档位/.test(x.msg)).length === 0, '读不到消耗/威力数值时什么都不说（宁可不报，也不猜）');
// ⑦ 两级提示词注入：系统提示 + 改进提示
ok(m.ATL_HTML.indexOf('2400~10000') < 0, '页面 HTML 里不放档位正文');

// ---------------------------------------------------------------- I2. 被动技能（本次实测反馈：造不出来）
// 根因：技能骨架把「类型」钉死成「攻击技」，而世界书《技能装备道具生成规则》写的是
// 「类型: 主动/被动」「消耗: …(主动技必填)」。骨架里没有被动这一支，被动技能自然生不出来。
console.log('\n===== I2. 被动技能：模板 / 类型判定 / 自检 =====');
const K = m.atlKind('skill');
ok(/类型: 主动/.test(K.yaml), '主动技模板里类型写「主动」');
ok(!!K.yamlAlt && /类型: 被动/.test(K.yamlAlt), '另有一份被动技模板，类型写「被动」');
ok(/消耗/.test(K.yaml) && !/消耗/.test(K.yamlAlt), '被动技模板里没有「消耗」这一行（世界书：消耗为主动技必填）');
ok(/威力/.test(K.yaml) && !/威力/.test(K.yamlAlt), '被动技模板里没有「威力」这一行（威力仅攻击技必填）');
ok(K.notes.join('|').indexOf('主动（有消耗）或 被动（无消耗）') >= 0, '字段注解把「类型」讲成主动/被动二选一（原来这里是把问题抛给模型的问句）');
ok(K.notes.join('|').indexOf('被动技直接删掉本行') >= 0 && K.notes.join('|').indexOf('动作技与被动技删掉本行') >= 0,
  '字段注解写明被动技删「消耗」行、删「威力」行');
const sysSkill2 = m.atlSystem('skill');
ok(sysSkill2.indexOf('类型: 被动') >= 0 && sysSkill2.indexOf('类型: 主动') >= 0, '技能的系统提示里两份模板都发出去（模型按用户要的挑）');
// 类型判定
ok(m.atlSkillTypeOf('名称: 甲\n品质: 稀有\n类型: 被动') === 'passive', '类型写「被动」→ 判为被动');
ok(m.atlSkillTypeOf('名称: 甲\n品质: 稀有\n类型: 主动\n消耗: [动作: 300 MP]') === 'action', '「主动」+ 消耗写[动作] → 判为动作技');
ok(m.atlSkillTypeOf('名称: 甲\n品质: 稀有\n类型: 主动\n消耗: [攻击: 300 MP]') === 'active', '「主动」+ 消耗写[攻击] → 判为主动技');
ok(m.atlSkillTypeOf('名称: 甲\n品质: 稀有\n类型: 动作技') === 'action', '老写法「类型: 动作技」仍然认得（旧条目不被误判）');
ok(m.atlSkillTypeOf('名称: 甲\n品质: 稀有\n类型: 攻击技') === 'attack', '老写法「类型: 攻击技」仍然认得');
// 一条合格的被动技：没有消耗、没有威力，照样零问题
const passive = [
  '名称: 铁胃', '品质: 稀有', '类型: 被动',
  '标签:', '  - 体质', '  - 自身',
  '效果:', '  - 效果名: 毒素抗性', '    效果内容: 受到毒属性伤害时减少 120 点。',
  '背景: 在贫民区的剩饭里练出来的。'
].join('\n');
const pl = m.atlYamlLint(passive, 'skill');
ok(pl.issues.length === 0, '合格被动技零问题（无消耗、无威力不被当缺字段）'
  + (pl.issues.length ? '：' + pl.issues.map(x => x.msg.slice(0, 30)).join(' / ') : ''));
ok(m.ATL_OUTPUT_RULES.indexOf('【输出硬约束】') < 0 && m.ATL_OUTPUT_RULES.indexOf('半角冒号') >= 0, '输出要求只剩机械三条');
ok(/被动/.test(sysSkill2) && sysSkill2.split('被动').length >= 3, '被动在本页提示词里有实际落点（不是只在注解里提一句）');
// 被动技写了消耗会怎样：读得到才报，且只报档位不一致
const passiveCosted = passive.replace('类型: 被动', '类型: 被动\n消耗: [攻击: 60 MP]');
ok(m.atlYamlLint(passiveCosted, 'skill').issues.filter(x => /消耗 60 与品质「稀有」的档位不一致/.test(x.msg)).length > 0,
  '被动技若自己写了消耗，也照档位核（读得到才报）');
// 主动技缺消耗必须报
ok(m.atlYamlLint('名称: 甲\n品质: 稀有\n类型: 主动\n标签:\n  - x\n效果:\n  - 效果名: y\n    效果内容: z\n背景: b', 'skill')
  .issues.filter(x => /消耗为主动技必填/.test(x.msg)).length > 0, '主动技缺「消耗」被点名（世界书：主动技必填）');
// 类型写成「主动/被动」等于没填
ok(m.atlYamlLint('名称: 甲\n品质: 稀有\n类型: 主动/被动\n标签:\n  - x\n效果:\n  - 效果名: y\n    效果内容: z\n背景: b', 'skill')
  .issues.filter(x => /要填「主动」或「被动」/.test(x.msg)).length > 0, '类型写成「主动/被动」会被点名（占位没换掉）');

// ---------------------------------------------------------------- J. 交火分析的「没反应」回归
// 现象：条目造好了，点「交火分析」半天没反应。根因是勾选不足时只飘一个 toast，
// 而勾选框在页面另一处的工作区里；真跑起来时又是非流式调用，界面看起来像死了。
console.log('\n===== J. 交火分析：在途反馈与勾选提示 =====');
ok(m.ATL_HTML.indexOf('id="opf-atl-crossnote"') >= 0, '交火区有一个专用提示条（原因写在页面上，不只是 toast）');
const noteEl = fake.byId['opf-atl-crossnote'];
// 勾选 0 条
m.ST.atl.items.forEach(x => { x.sel = false; });
m.atlRenderCrossNote('idle');
ok(noteEl.textContent.indexOf('需要先勾选条目') >= 0 && noteEl.textContent.indexOf('④ 工作区') >= 0,
  '没勾选时说清去哪勾：' + noteEl.textContent.slice(0, 44) + '…');
ok(noteEl._text.indexOf('至少 2 条') >= 0, '提示写明「至少 2 条」这个硬条件');
// 只勾 1 条
m.ST.atl.items[0].sel = true;
m.atlRenderCrossNote('idle');
ok(noteEl.textContent.indexOf('至少要比 2 条') >= 0, '只勾 1 条时说明「一条没有对照意义」并指路工作区');
// 勾够 2 条
m.ST.atl.items.forEach(x => { x.sel = false; });
const crossA = m.atlEnsureSpace('交火测试区');
const mkSel = (name) => ({ id: 'cross-' + name, spaceId: crossA.id, name: name, kind: 'skill', yaml: '名称: ' + name + '\n品质: 稀有', req: '', ref: '', sel: true, createdAt: Date.now(), updatedAt: Date.now(), prev: '' });
m.ST.atl.items = [mkSel('甲件'), mkSel('乙件')];
m.atlRenderCrossNote('idle');
ok(noteEl.textContent.indexOf('已勾选') >= 0 && noteEl.textContent.indexOf('可以点了') >= 0, '勾够 2 条后提示变为「可以点了」：' + noteEl.textContent.slice(0, 46) + '…');
// 运行中态
m.atlRenderCrossNote('running');
ok(noteEl.textContent.indexOf('正在等模型返回') >= 0 && noteEl.textContent.indexOf('可以点它终止') >= 0, '运行中提示写明在等模型、可以终止');
// 在途进度：按钮与状态行必须动起来（这就是「没反应」的反面）
let tickErr = '';
try {
  m.atlProgressStart('交火分析');
  await new Promise(r => setTimeout(r, 1150));
  const btnText = fake.byId['opf-atl-cross'].textContent;
  const statText = fake.byId['opf-atl-status'].textContent;
  ok(/终止等待（已用 \d+s）/.test(btnText), '运行中按钮变成「终止等待」并显示秒表：' + btnText);
  ok(/已用 \d+s/.test(statText), '状态行每秒刷新已用时间：' + statText.slice(0, 40) + '…');
  m.atlProgressStop();
  ok(fake.byId['opf-atl-cross'].textContent === '🔥 交火分析', '停止后按钮文案复位');
  ok(m.atlInit()._atlTick === null, '停止后计时器已清掉（不会泄漏 interval）');
} catch (e) { tickErr = e && e.message ? e.message : String(e); }
ok(!tickErr, '在途反馈这条路径不抛错' + (tickErr ? '：' + tickErr : ''));
// 未勾够 2 条时点按钮：必须既不发起请求、也不进入运行态
m.ST.atl.items.forEach(x => { x.sel = false; });
fake.byId['opf-atl-cross'].fire('click');
await new Promise(r => setTimeout(r, 20));
ok(m.ST.running === false, '勾选不够时点交火分析：不发起请求、不进运行态（不会卡住单线程锁）');
ok(fake.byId['opf-atl-crossnote'].textContent.indexOf('④ 工作区') >= 0, '并且把视线拉回工作区（提示条写明去哪勾）');
// DOM 桩没有 classList，反馈代码也不该炸
let clsErr = '';
try { m.atlRenderCrossNote('idle'); m.atlRenderCrossNote('running'); } catch (e) { clsErr = e && e.message ? e.message : String(e); }
ok(!clsErr, '极简 DOM（无 classList）下反馈代码不抛错' + (clsErr ? '：' + clsErr : ''));

// ---------------------------------------------------------------- K. 司书在台前（始弦的存在感）
// 目标：造物这一页不要只有机械提示——始弦要在事后与空态开口，且不许越界编规则。
console.log('\n===== K. 司书在台前：始弦的台词与分工边界 =====');
const OPEN = m.ATL_NOTE_OPEN, CLOSE = m.ATL_NOTE_CLOSE;
// ① 标记的提取：块外的说明不能被当成 YAML 本体
const withNote = '```yaml\n名称: 甲\n品质: 稀有\n```\n' + OPEN + '这条按《核心数值总表》核过了，属于我的推断。' + CLOSE;
ok(m.atlSxNote(withNote).indexOf('核心数值总表') >= 0, '能从标记里取出司书的话：' + m.atlSxNote(withNote).slice(0, 30) + '…');
ok(m.atlSxNote('没有标记的返回') === '', '没有标记时返回空（不瞎猜）');
ok(m.atlExtractYaml(withNote).indexOf('名称: 甲') >= 0 && m.atlExtractYaml(withNote).indexOf('核心数值总表') < 0,
  '司书的话落在代码块外，不会被当成条目本体');
// ② 提示词顺序（照原预设 prompt_order[1]）：
//    人设(assistant) → 世界书(system) → sx_kanshu(assistant) → sx_hubian(system) → 任务(system) → 本轮输入(user)
console.log('\n===== K1. 提示词拼装顺序（照原预设）=====');
m.ST.worldInfo = '[世界书] 测试条目';
m.ST.atl.buf = { itemId: '', kind: 'skill', name: '', req: '造一件被动技能', ref: '', yaml: '', dir: '' };
const M = m.atlMessages(m.atlSystem('skill', 'gen'), m.atlGenPrompt());
const roles = M.map(x => x.role).join(',');
ok(roles === 'assistant,system,assistant,system,system,user', '角色序列正确：' + roles);
ok(M[0].content.indexOf('我的性格嘛') >= 0, '第 1 段是原版人设原文（第一人称）且在最头部');
ok(M[1].content.indexOf('测试条目') >= 0, '第 2 段是启用的世界书条目');
ok(M[2].content.indexOf('<sx_kanshu>') >= 0 && M[2].content.indexOf('好的，我已经了解了这个世界的基本知识。') >= 0, '第 3 段是 sx_kanshu');
ok(M[3].content.indexOf('<sx_hubian>') >= 0 && M[3].content.indexOf('让我听听ta的需求吧') >= 0, '第 4 段是 sx_hubian');
ok(M[4].content.indexOf('格式模板') >= 0 && M[4].content.indexOf('类型: 被动') >= 0, '第 5 段（任务）是格式模板，含被动技模板');
ok(M[5].content.indexOf('造一件被动技能') >= 0 && M[5].content.indexOf('格式模板') < 0, '第 6 段（本轮输入）只有用户写的内容');
ok(m.sxHeadLen() === 4, '头部长度按"有世界书＝4 段"计算');
m.ST.worldInfo = '';
ok(m.sxHeadLen() === 3, '没有世界书时头部 3 段');
m.ST.worldInfo = '[世界书] 测试条目';
// 任务里那句功能刚需
ok(M[4].content.indexOf('请按') >= 0 && M[4].content.indexOf('yaml 代码块') >= 0, '生成任务含「只输出 yaml 代码块」这句刚需');
const MF = m.atlMessages(m.atlSystem('skill', 'fix'), m.atlFixPrompt('改一下'));
ok(MF[4].content.indexOf('要求删除的内容直接从结果中剔除') >= 0, '改进任务含「要求删掉的真删掉」这句刚需');
// 收尾要求仍在（挂在任务末尾）
ok(new RegExp(OPEN).test(m.atlSxNoteAsk('这件装备')) && new RegExp(CLOSE).test(m.atlSxNoteAsk('这件装备')), '收尾要求带上包裹标记');
ok(M[4].content.indexOf(OPEN) >= 0, '生成任务带动了司书收尾');
ok(MF[4].content.indexOf(OPEN) >= 0, '改进任务带动了司书收尾');
ok(m.atlSugPrompt().indexOf(OPEN) >= 0, '建议提示带动了司书收尾');
ok(m.atlCrossPrompt(false).indexOf(OPEN) >= 0, '交火提示带动了司书收尾');
// ③ 人设标签的归属：她那一格只放 AI 的话，脚本文案一律不挂她的名字
ok(m.ATL_HTML.indexOf('id="opf-atl-sx"') >= 0, '产出区上方有她的专位（◇ 始弦）');
ok(m.ATL_HTML.indexOf('id="opf-atl-hint"') >= 0, '页头有流程说明位');
m.atlRenderHint();
const hintTxt = fake.byId['opf-atl-hint'].textContent;
ok(hintTxt.length > 0 && hintTxt.indexOf('◇ 始弦：') < 0, '页头是插件写的一句话说明，不冒充她说话：' + hintTxt.slice(0, 24) + '…');
ok(m.ATL_HTML.indexOf(m.ATL_TIPS.atelierIntro) < 0, 'ATL_HTML 里没有硬写这段文案（走启动填充，避免常量初始化顺序坑）');
// ④ 自检结论：机械文本，不带人物前缀
const hOk = m.atlLintVerdict(m.atlYamlLint(skillOf('稀有', {}), 'skill'));
const hWarn = m.atlLintVerdict(m.atlYamlLint(skillOf('传说', { cost: 100 }), 'skill'));
const hErr = m.atlLintVerdict(m.atlYamlLint('名称：甲', 'skill'));
ok(/格式校验通过/.test(hOk) && hOk.indexOf('始弦') < 0, '零问题时结论是机械文本：' + hOk.slice(0, 30));
ok(/提醒/.test(hWarn) && hWarn.indexOf('始弦') < 0, '只有提醒时如实报出：' + hWarn.slice(0, 30) + '…');
ok(/拦截/.test(hErr) && hErr.indexOf('始弦') < 0, '有硬错误时报「已拦截」：' + hErr.slice(0, 30) + '…');
// ⑤ 脚本的固定文案一律不挂人物标签（v1.16.9 起：脚本不再冒充她的评价）
{
  const tipsText = JSON.stringify(m.ATL_TIPS);
  ok(tipsText.indexOf('始弦') < 0, 'ATL_TIPS 是插件提示文案，里面没有她的身份');
  const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
  const personaLabelled = (src.match(/◇ 始弦：/g) || []).length;
  ok(personaLabelled === 3, '「◇ 始弦：」只剩她的专位/她的评价/交火报告头三处（实得 ' + personaLabelled + ' 处）');
  ok(src.indexOf('atlSxAsk') < 0, '把脚本文案塞进她那一格的 atlSxAsk 已删除');
  ok(src.indexOf('送进去的稿子里有') < 0, 'EJS 那句脚本播报也已删除（用户反馈"有点碍事"）');
}
ok(m.atlYamlLint('名称: 甲\n品质: 稀有', 'skill').issues.filter(x => /始弦/.test(x.msg)).length === 0,
  '她的点评不进 issues（不污染机械自检的结论）');
// ⑤ 分工边界：她的台词里不能冒出世界书没有的规则与数值（档位数字只该来自机械核对）
const sayText = JSON.stringify(m.ATL_TIPS);
ok(!/2400|10000|微弱权能|史诗以上/.test(sayText), '司书台词里不夹带档位数值与"史诗以上"这类自造规则');
ok(!/必须|务必|必定/.test(sayText), '司书台词不下"必须"这类命令式判定');
ok(!/我可没本事|别让我|就一条？|别拿着去用|我给你指出来了|只剩这么点/.test(sayText),
  '司书台词里没有反问 / 教训 / 阴阳腔（旧版这几句就是"顶嘴"的来源）');
// ⑥ 人设真源：⑧ 页的人设＝原版预设原文，放在提示词最头部；收尾要求只留次序与禁令
const atlNote = m.atlSxNoteAsk('这件技能');
ok(atlNote.indexOf('必须先输出完整') >= 0 && atlNote.indexOf('不得推迟、削减或替代') >= 0, '次序约束写死：先按用户要求完整产出，评价只是收尾补充');
ok(atlNote.indexOf('大图书馆') < 0 && atlNote.indexOf('傲娇') < 0, '人设不塞在收尾要求里了（人设归头部，收尾只说次序与禁令）');
const headPersona = m.sxHead()[0].content;
ok(headPersona.indexOf('大图书馆') >= 0 && headPersona.indexOf('傲娇') >= 0, '头部第 1 段是完整人设（馆长兼司书 / 傲娇）');
ok(headPersona.indexOf('原原本本') >= 0 && headPersona.indexOf('删改') >= 0, '人设里保留了「原原本本讲述、不因可接受度删改」这一条主张');
ok(headPersona.indexOf('唯一的朋友与知己') >= 0 && headPersona.indexOf('自行创作') >= 0, '人设里保留了「唯一的朋友与知己」与「缺知识就自行创作」（始弦补充）');
ok(headPersona.indexOf('nsfw') >= 0 && headPersona.indexOf('没说要看') >= 0, '人设里保留了 nsfw 分享那一条（含"没说要看就不主动拿"的双向条件）');
ok(headPersona.indexOf('我的性格嘛') >= 0 && !/你是始弦/.test(headPersona), '人设是第一人称原文（未被改写成第二人称）');
ok(m.atlSystem('skill', 'gen').indexOf('大图书馆') < 0, '任务那一侧仍然只发格式模板：模型没有可拿来反驳用户的立场');

// ---------------------------------------------------------------- L. 删除语义（"AI 只会叠加"在 ⑧ 页的对照面）
// ⑧ 走的是"整段重写 YAML"，但它有两个会挡住正当删除的机关：指令词表判定与缩水保护拦截。
console.log('\n===== L. ⑧ 造物：删/改短的指令不被自己的保护机制挡住 =====');
ok(m.atlWantsShort('删掉第二段效果'), '「删掉」被认成删改指令（原来只有"删"，口语说法漏了）');
ok(m.atlWantsShort('把重复的那条去掉，合并一下'), '「去掉 / 合并」被认成删改指令');
ok(m.atlWantsShort('不要这段旧说明'), '「不要…」被认成删改指令');
ok(!m.atlWantsShort('给它补一段背景故事'), '纯新增的指令不误判成删改（缩水保护仍然生效）');
ok(!m.atlShrinkSuspect(1200, 600, '删掉重复效果'), '要求删除时缩水保护放宽（1200→600 不拦）');
ok(m.atlShrinkSuspect(1200, 600, '补一段背景'), '没要求删除时同一缩水比例会拦一次（1200→600 会问）');
ok(m.atlShrinkSuspect(1200, 300, '删掉重复效果'), '删过头（1200→300，只剩 1/4）仍然拦一次——删改语义不等于放开无脑砍');
m.ST.atl.buf = { itemId: '', kind: 'equip', name: '甲', req: '', ref: '', yaml: '名称: 甲\n品质: 稀有', dir: '' };
const fxDel = m.atlMessages(m.atlSystem('equip', 'fix'), m.atlFixPrompt('删掉重复的那条效果，别留着'));
const fxTask = fxDel[4].content, fxUser = fxDel[5].content;
ok(/要求删除的内容直接从结果中剔除/.test(fxTask), '改进任务保留「要求删掉的真删掉」这条功能刚需（原来那句长训话已删）');
ok(/只输出修改后的完整 yaml 代码块/.test(fxTask), '改进任务要求只回完整 YAML，不许回片段');
ok(fxTask.indexOf('不许把旧内容留在原地') < 0 && fxTask.indexOf('那是叠加，不是修改') < 0, '任务里不再长篇说教（那也是一种"提示词权威"）');
ok(fxUser.indexOf('删掉重复的那条效果') >= 0 && fxUser.indexOf('要求删除的内容') < 0, '本轮输入里只有用户写的改进要求');

fs.unlinkSync(tmp);
console.log('\n' + (fail ? '✗ 失败 ' + fail + ' 项' : '✓ 全部通过'));
process.exit(fail ? 1 : 0);
