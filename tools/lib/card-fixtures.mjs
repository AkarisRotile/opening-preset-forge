// 测试素材：直接从角色卡源码仓库（_gh/Destined-Poem-Card）读现行世界书与命定核心。
// 旧的 命定之诗与黄昏之歌v4.3 (6).json / 命定系统-千爻核心2.0.yaml 已经删了，
// 这里按 tavern_sync 的清单（worldbook/命定之诗.yaml）+ 条目正文文件现场合成
// SillyTavern 导出格式的世界书对象，测试不再依赖任何过期快照。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 默认从本文件位置推工作区根，不依赖测试进程的 cwd。
const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT = process.env.OPF_CARD_ROOT || path.join(WORKSPACE, '_gh', 'Destined-Poem-Card');

export function cardRoot() { return ROOT; }

// 角色卡是独立仓库（github.com/The-poem-of-destiny/Destined-Poem-Card，250MB），
// 不随插件仓库分发。没有外部仓库时让 run-tests 跳过相关测例，而不是报错。
export function cardFixturesAvailable() {
  try { return fs.existsSync(path.join(ROOT, 'worldbook', '命定之诗.yaml')); } catch (e) { return false; }
}

function unquote(s) {
  let t = String(s == null ? '' : s).trim();
  if (!t) return '';
  if ((t[0] === "'" && t[t.length - 1] === "'") || (t[0] === '"' && t[t.length - 1] === '"')) t = t.slice(1, -1);
  return t.replace(/''/g, "'").replace(/\\"/g, '"');
}

// 只解析清单里用得到的那几层，不引 YAML 库（tavern_sync 的清单格式固定）。
function parseManifest(text) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let cur = null, section = '';
  for (const line of lines) {
    const m = /^\s{2}-\s*名称:\s*(.+)$/.exec(line);
    if (m) {
      if (cur) out.push(cur);
      cur = { name: unquote(m[1]), enabled: true, strategy: '', order: 100, file: '' };
      section = '';
      continue;
    }
    if (!cur) continue;
    let mm = /^\s{4}(激活策略|插入位置|递归|过滤|扫描深度):\s*$/.exec(line);
    if (mm) { section = mm[1]; continue; }
    mm = /^\s{4}启用:\s*(true|false)\b/.exec(line);
    if (mm) { cur.enabled = mm[1] === 'true'; continue; }
    mm = /^\s{4}文件:\s*(.+)$/.exec(line);
    if (mm) { cur.file = unquote(mm[1]); continue; }
    mm = /^\s{4}激活概率:\s*(\d+)/.exec(line);
    if (mm) { cur.probability = Number(mm[1]); continue; }
    mm = /^\s{6}类型:\s*(.+)$/.exec(line);
    if (mm && section === '激活策略') { cur.strategy = unquote(mm[1]); continue; }
    mm = /^\s{6}顺序:\s*(\d+)/.exec(line);
    if (mm) { cur.order = Number(mm[1]); continue; }
  }
  if (cur) out.push(cur);
  return out;
}

const EXT = ['.yaml', '.yml', '.txt', '.ejs', '.md'];

function resolveBody(file) {
  if (!file) return { text: '', found: false };
  const rel = file.replace(/\\/g, '/');
  const baseDir = path.join(ROOT, 'worldbook');
  const direct = path.join(baseDir, rel);
  const candidates = [];
  if (/\.(yaml|yml|txt|ejs|md)$/i.test(rel)) candidates.push(direct);
  else for (const ext of EXT) candidates.push(direct + ext);
  candidates.push(direct);
  for (const p of candidates) {
    try { if (fs.existsSync(p) && fs.statSync(p).isFile()) return { text: fs.readFileSync(p, 'utf8'), found: true, path: p }; } catch (e) {}
  }
  return { text: '', found: false };
}

// 返回 SillyTavern 导出世界书的等价结构：{ entries: { uid: { comment, content, ... } } }
export function loadWorldbook() {
  const manifestPath = path.join(ROOT, 'worldbook', '命定之诗.yaml');
  if (!fs.existsSync(manifestPath)) throw new Error('找不到角色卡世界书清单：' + manifestPath);
  const items = parseManifest(fs.readFileSync(manifestPath, 'utf8'));
  const entries = {};
  let uid = 0, missing = 0;
  for (const it of items) {
    const body = resolveBody(it.file);
    if (!body.found) missing++;
    entries[uid] = {
      uid: uid,
      comment: it.name,
      key: [it.name],
      keysecondary: [],
      content: body.text,
      constant: /常驻/.test(it.strategy),
      disable: !it.enabled,
      probability: it.probability || 100,
      useProbability: true,
      order: it.order,
      position: 4,
      depth: 4,
      sourceFile: it.file,
    };
    uid++;
  }
  if (missing) console.log('[card-fixtures] 有 ' + missing + ' 条清单条目没找到正文文件（跳过内容，保留条目）');
  return { entries };
}

export function listCores() {
  const dir = path.join(ROOT, 'worldbook', '命定之诗', '系统');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => /\.(ejs|txt|yaml|yml)$/i.test(f) && !/系统开始|系统结束/.test(f))
    .map(f => ({ name: f.replace(/\.(ejs|txt|yaml|yml)$/i, ''), file: f, path: path.join(dir, f) }));
}

// 取一个真实的 EJS 重型核心；优先阿米娅（结构规整、EJS 密度高）。
export function loadEjsCore(preferred) {
  const cores = listCores();
  const pick = cores.find(c => preferred && c.name.includes(preferred))
    || cores.find(c => c.file.endsWith('.ejs') && /阿米娅/.test(c.name))
    || cores.find(c => c.file.endsWith('.ejs'));
  if (!pick) throw new Error('角色卡仓库里没找到 EJS 核心（' + path.join(ROOT, 'worldbook/命定之诗/系统') + '）');
  return { name: pick.name, path: pick.path, text: fs.readFileSync(pick.path, 'utf8') };
}
