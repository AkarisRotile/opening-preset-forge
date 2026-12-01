// 故事基调验收：三档基调 / 十一种题材 / 子项 / 提示词注入 / UI 接线
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEN_DIR, IS_WORKSPACE_LAYOUT } from './lib/harness.mjs';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const GEN = GEN_DIR;
// v2.0-A：构建产物开头多一行 var OPF_STYLES_CSS = "...";（外置样式常量），比对 JS 分块时先剥掉
const stripStyles = (s) => String(s || '').replace(/^var OPF_STYLES_CSS = .*;\n/, '');
const built = fs.readFileSync(GEN + '/index.js', 'utf8');

let pass = 0;
const fails = [];
function ok(label, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fails.push(label + (detail ? '｜' + detail : '')); console.log('  ✗ ' + label + (detail ? '｜' + detail : '')); }
}
function section(t) { console.log('\n===== ' + t + ' ====='); }

// ---- 极简假 DOM ----
function makeEl(tag) {
  const attrs = {};
  const el = {
    tagName: String(tag || 'div').toUpperCase(), children: [], parentNode: null, style: {},
    className: '', id: '', value: '', type: '', checked: false, disabled: false, title: '', _html: '', _text: '',
    addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); return c; },
    querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const cls = sel.charAt(0) === '.' ? sel.slice(1) : null;
      (function walk(n) {
        n.children.forEach(c => {
          if (cls && String(c.className || '').split(/\s+/).indexOf(cls) >= 0) out.push(c);
          walk(c);
        });
      })(el);
      return out;
    },
  };
  var classes = new Set();
  Object.defineProperty(el, 'className', {
    get() { return Array.from(classes).join(' '); },
    set(v) { classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); },
  });
  el.classList = {
    add(c) { classes.add(c); },
    remove(c) { classes.delete(c); },
    contains(c) { return classes.has(c); },
    toggle(c) { classes.has(c) ? classes.delete(c) : classes.add(c); },
  };
  Object.defineProperty(el, 'textContent', { get() { return el._text; }, set(v) { el._text = String(v); el.children.length = 0; } });
  Object.defineProperty(el, 'innerHTML', { get() { return el._html; }, set(v) { el._html = String(v); } });
  return el;
}
const domIds = {};
['opf-story-tone', 'opf-story-list', 'opf-story-now', 'opf-story-card'].forEach(id => { domIds[id] = makeEl('div'); domIds[id].id = id; });
const cardEl = makeEl('section');
const fakeDoc = {
  createElement: makeEl, head: makeEl('head'), body: makeEl('body'), readyState: 'complete',
  createTextNode: t => { const n = makeEl('text'); n._text = String(t); return n; },
  getElementById: id => domIds[id] || null, addEventListener() {},
};

// ---- 装载 ----
const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {} };
vm.createContext(ctx);
let loadErr = null;
try { new vm.Script(built, { filename: 'index.js' }).runInContext(ctx); } catch (e) { loadErr = e; }
ctx.document = fakeDoc;
ctx.getSettings();   // 初始化内存设置
ok('index.js 可装载', !loadErr, loadErr && loadErr.message);

// ---- 1. 常量 ----
section('1. 三档基调 + 十一种题材');
const TONES = ctx.STORY_TONES, TYPES = ctx.STORY_TYPES;
ok('基调恰好 3 个', Array.isArray(TONES) && TONES.length === 3, String(TONES && TONES.length));
ok('基调名称与顺序', TONES.map(t => t.name).join(',') === '阳光向上,默认,阴沉压抑', TONES.map(t => t.name).join(','));
ok('基调 id 唯一', new Set(TONES.map(t => t.id)).size === 3);
ok('每个基调都有要求文案', TONES.every(t => String(t.hint || '').length >= 10));
const wantNames = ['平凡即是喜乐', '店铺经营', '田园生活', '日系轻冒险', '日系王道冒险', '离群索居 / 隐居', '崭新的校园生活', '命运-冠位指定', '你成了奴隶', '血族真祖守护家族', '家族的千金小姐', '魔法朋克'];
ok('题材恰好 12 个', TYPES.length === 12, String(TYPES.length));
ok('题材名称与顺序一致', TYPES.map(t => t.name).join('|') === wantNames.join('|'), TYPES.map(t => t.name).join('|'));
ok('题材 id 唯一', new Set(TYPES.map(t => t.id)).size === 12);
ok('每个题材都有正文（≥40 字）', TYPES.every(t => String(t.text || '').length >= 40));
ok('只有校园与真祖带子项', TYPES.filter(t => t.sub).map(t => t.id).join(',') === 'school,vampire', TYPES.filter(t => t.sub).map(t => t.id).join(','));
ok('校园子项两种', ctx.STORY_SCHOOLS.map(s => s.name).join(',') === '普通学校,魔法学校');
ok('真祖子项含按人设判断', ctx.STORY_ROLES.map(r => r.name).join(',').indexOf('按人设判断') === 0);

// ---- 2. 用户描述被保留 ----
section('2. 题材正文保留用户给的设定要点');
const byId = id => TYPES.find(t => t.id === id);
ok('店铺经营提到货源/客流/账本', /货源/.test(byId('shop').text) && /账本/.test(byId('shop').text));
ok('轻冒险写明勇者顶着、魔族非同设定', /勇者/.test(byId('light').text) && /魔族/.test(byId('light').text) && /血海深仇/.test(byId('light').text));
ok('王道冒险是勇者视角', /你就是那位勇者/.test(byId('hero').text));
ok('FGO 写明七个异闻带与人理', /七个人类史上的异闻带/.test(byId('fgo').text) && /人理/.test(byId('fgo').text) && /迦勒底/.test(byId('fgo').text));
ok('真祖写明落败/不杀/阴谋/守护', ['交战落败', '没有夺走你的性命', '阴谋', '守护好他的家族'].every(k => byId('vampire').text.indexOf(k) >= 0));
ok('真祖写明成人礼与中流家风', /成人礼/.test(byId('vampire').text) && /中流/.test(byId('vampire').text));
ok('千金小姐写明成人礼与守护者', /成人礼/.test(byId('heiress').text) && /守护/.test(byId('heiress').text));
ok('奴隶题材不美化也不写死局', /不美化/.test(byId('slave').text) && /必死局/.test(byId('slave').text));
// v1.20.1：真祖换面目 + 家族无人知情
ok('真祖写明每二三十年换面目换名字', /每二三十年/.test(byId('vampire').text) && /换一副面目/.test(byId('vampire').text) && /换一个名字/.test(byId('vampire').text));
ok('真祖写明家族中没人知道', /家族中没有人知道这个秘密/.test(byId('vampire').text));
ok('真祖仍保留旧约与临终托付', /交战落败/.test(byId('vampire').text) && /没有夺走你的性命/.test(byId('vampire').text) && /守护好他的家族/.test(byId('vampire').text));
// v1.20.1：千金小姐单开即包含真祖设定，不再引用「同时选」
ok('千金小姐单开自带真祖守护者', /血族真祖/.test(byId('heiress').text) && /托付/.test(byId('heiress').text));
ok('千金小姐写明换面目与无人知情', /每二三十年/.test(byId('heiress').text) && /没有人知道这个秘密/.test(byId('heiress').text));
ok('千金小姐不再出现「同时选」的说法', byId('heiress').text.indexOf('同时选') < 0);
// v1.20.1：第 12 个题材
ok('魔法朋克写明魔法学革命', /魔法学革命/.test(byId('magipunk').text));
ok('魔法朋克写明技术井喷与廉价民用', /井喷/.test(byId('magipunk').text) && /极低的成本/.test(byId('magipunk').text));
ok('魔法朋克列全魔导汽车/家用品/互联网/个人终端', ['魔导汽车', '魔导家用器具', '魔法互联网', '魔法个人终端'].every(k => byId('magipunk').text.indexOf(k) >= 0));
ok('魔法朋克可与生活形态叠加', /基础设施/.test(byId('magipunk').text));

// ---- 3. 提示词 ----
section('3. 提示词注入（storyPromptBlock / buildSystemContent）');
const s = ctx.getSettings();
ctx.storySetTone('default');
s.storyType = '';
ok('默认基调 + 未选题材 → 不注入', ctx.storyPromptBlock() === '', JSON.stringify(ctx.storyPromptBlock()));
ctx.storySetTone('sunny');
let blk = ctx.storyPromptBlock();
ok('只选基调也有内容', /\[故事基调\]/.test(blk) && /基调：阳光向上/.test(blk) && /基调要求：/.test(blk));
ok('未选题材时不写题材段', blk.indexOf('开局题材') < 0);
ctx.storySetTone('gloomy');
ctx.storySetType('daily');
blk = ctx.storyPromptBlock();
ok('选了题材就有题材段', /基调：阴沉压抑/.test(blk) && /开局题材：平凡即是喜乐/.test(blk) && /题材设定：/.test(blk));
ok('带统一要求与《背景》约束', /统一要求：/.test(blk) && /《背景》/.test(blk));
ctx.storySetType('school');
ctx.storySetSub('storySchool', 'magic');
ok('校园子项：魔法学校', /魔法学校/.test(ctx.storyPromptBlock()) && /校种：魔法学校/.test(ctx.storyPromptBlock()));
ctx.storySetSub('storySchool', 'normal');
ok('校园子项：普通学校', /校种：普通学校/.test(ctx.storyPromptBlock()));
ctx.storySetType('vampire');
ctx.storySetSub('storyRole', '');
let vblk = ctx.storyPromptBlock();
ok('真祖默认：身份写进句子而不是塞长解释', /于是你以管家或女仆的身份留在了这座宅邸/.test(vblk), (vblk.match(/于是你以[^。]*。/) || [''])[0]);
ok('真祖默认：性别说明单独成句', /身份说明：\{\{user\}\} 为男性时是管家，为女性时是女仆/.test(vblk));
ctx.storySetSub('storyRole', 'butler');
ok('真祖子项：管家', /于是你以管家的身份留在了这座宅邸/.test(ctx.storyPromptBlock()), ctx.storyPromptBlock().slice(0, 80));
ok('真祖子项：管家时不再写女仆条件', ctx.storyPromptBlock().indexOf('女仆') < 0);
ctx.storySetSub('storyRole', 'maid');
ok('真祖子项：女仆', /于是你以女仆的身份留在了这座宅邸/.test(ctx.storyPromptBlock()));

ctx.storySetTone('gloomy');
ctx.storySetType('shop');
const sys = ctx.buildSystemContent();
ok('buildSystemContent 带上了故事基调', sys.indexOf('[故事基调]') >= 0 && sys.indexOf('店铺经营') >= 0);
ok('故事基调排在规则之前', sys.indexOf('[故事基调]') < sys.indexOf('[世界规则·创作限制]'));
ctx.storySetTone('default');
s.storyType = '';
ok('全默认时 system 不含故事基调段', ctx.buildSystemContent().indexOf('[故事基调]') < 0);

// ---- 4. UI ----
section('4. UI 与接线');
ok('① 页有故事基调卡', built.indexOf('opf-story-card') >= 0 && built.indexOf('opf-story-tone') >= 0);
ok('buildShell 挂载 addStoryToneUI', built.indexOf('addStoryToneUI(root)') >= 0);
ok('设置项已注册', /storyTone:\s*'default'/.test(built) && /storyType:\s*''/.test(built) && /storySchool:\s*'normal'/.test(built));
const rootStub = { querySelector: sel => (sel === '#opf-story-card' ? cardEl : null) };
ctx.addStoryToneUI(rootStub);
const toneBtns = domIds['opf-story-tone'].querySelectorAll('.opf-tone-btn');
ok('渲染出 3 个基调按钮', toneBtns.length === 3, String(toneBtns.length));
ok('按钮带 data-tone 标记', toneBtns.map(b => b.getAttribute('data-tone')).join(',') === 'sunny,default,gloomy');
ok('题材列表 = 不指定 + 12 项', domIds['opf-story-list'].querySelectorAll('.opf-story-item').length === 13, String(domIds['opf-story-list'].querySelectorAll('.opf-story-item').length));
ctx.storySetTone('sunny');
ok('切换基调会高亮', toneBtns[0].classList.contains('active') && !toneBtns[2].classList.contains('active'));
ctx.storySetType('vampire');
ok('选中项标 on', domIds['opf-story-list'].querySelectorAll('.opf-story-item').filter(r => r.classList.contains('on')).length === 1);
ok('选中真祖时出现子项', domIds['opf-story-list'].querySelectorAll('.opf-story-sub').length === 1);
ctx.storySetSub('storyRole', 'butler');
ctx.storySetType('heiress');
ok('切到千金小姐后子项消失', domIds['opf-story-list'].querySelectorAll('.opf-story-sub').length === 0);
ok('摘要行写了基调与题材', /基调：阳光向上/.test(domIds['opf-story-now'].textContent) && /题材：家族的千金小姐/.test(domIds['opf-story-now'].textContent), domIds['opf-story-now'].textContent);
const st = ctx.getSettings();
ok('设置真的落到 settings 上', st.storyTone === 'sunny' && st.storyType === 'heiress' && st.storyRole === 'butler');

// ---- 5. 构建与版本 ----
section('5. 构建同步');
const srcFiles = fs.readdirSync(GEN + '/src').filter(f => f.endsWith('.js')).sort();
const concat = srcFiles.map(f => fs.readFileSync(GEN + '/src/' + f, 'utf8')).join('\n');
ok('index.js 与 src/ 同步（' + srcFiles.length + ' 分块）', stripStyles(built) === concat);
ok('35-story-tone.js 排在 40-shell 之前', srcFiles.indexOf('35-story-tone.js') < srcFiles.indexOf('40-shell.js'));
// 分发副本只在工作区布局存在；仓库布局下跳过
if (IS_WORKSPACE_LAYOUT) {
  ok('分发镜像同步', stripStyles(fs.readFileSync(GEN + '/opening-preset-forge/index.js', 'utf8')) === concat);
}

console.log('\n----------------------------------------');
console.log('通过 ' + pass + ' 项' + (fails.length ? '，失败 ' + fails.length + ' 项：\n - ' + fails.join('\n - ') : '，全部通过'));
process.exit(fails.length ? 1 : 0);
