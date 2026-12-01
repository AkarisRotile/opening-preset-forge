// tools/run-tests.mjs — 统一测试入口
// 用法：
//   node tools/run-tests.mjs            先跑 build --check，再跑全部离线 test-*.mjs
//   node tools/run-tests.mjs --verify   额外跑 verify-*.mjs / verify-*.js 验收脚本
//   node tools/run-tests.mjs --live     额外跑需要本机酒馆/Edge 的真机测试（test-stw-live）
// 说明：每个测例独立子进程跑，单个超时 300s；失败会打印末尾输出。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cardFixturesAvailable } from './lib/card-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TOOLS = path.join(ROOT, 'tools');

// 布局适配：测例里大量硬编码了「开局预设生成器/…」相对路径（子进程 cwd=ROOT）。
// 本地工作区里这个目录真实存在；GitHub 仓库布局下源码直接在根，
// 建一个同名 junction 指回根目录即可让全部旧路径生效，进程退出时清理。
const GEN_LINK = path.join(ROOT, '开局预设生成器');
let shimCreated = false;
if (!fs.existsSync(GEN_LINK) && fs.existsSync(path.join(ROOT, 'manifest.json'))) {
  try {
    fs.symlinkSync(ROOT, GEN_LINK, 'junction');
    shimCreated = true;
    console.log('（仓库布局：已创建临时目录联接 开局预设生成器 → 仓库根，退出时清理）');
  } catch (e) {
    console.log('✗ 仓库布局下无法创建目录联接：' + e.message);
    process.exit(1);
  }
}
function cleanupShim() {
  if (!shimCreated) return;
  try {
    // Windows junction 必须用 rmdirSync 只删链接本身：fs.rmSync 在 Node 24/Windows 上
    // 对 junction 会触发原生崩溃（0xC0000409），且递归选项有跟进目标目录的风险。
    if (fs.existsSync(GEN_LINK) && fs.lstatSync(GEN_LINK).isSymbolicLink()) {
      fs.rmdirSync(GEN_LINK);
    }
  } catch (e) {
    console.log('⚠ 清理临时目录联接失败（可手动删除 ' + GEN_LINK + '）：' + e.message);
  }
}
process.on('exit', cleanupShim);
process.on('SIGINT', () => { cleanupShim(); process.exit(130); });
const args = process.argv.slice(2);
const withLive = args.includes('--live');
const withVerify = args.includes('--verify');
const LIVE = new Set(['test-stw-live.mjs']);
// 这 7 个测例依赖独立的私有角色卡仓库（见 lib/card-fixtures.mjs 的 OPF_CARD_ROOT）。
// 仓库克隆/CI 环境没有该仓库时跳过，而不是失败。
const CARD_TESTS = new Set([
  'test-dest-assemble.mjs',
  'test-destiny.mjs',
  'test-ejs-spec.mjs',
  'test-refine-flow.mjs',
  'test-regex-workshop.mjs',
  'test-rx-autofix.mjs',
  'test-rx-prompt-audit.mjs',
]);
const cardOk = cardFixturesAvailable();
const TIMEOUT = 300000;

function runNode(label, file, extraArgs) {
  const started = Date.now();
  const r = spawnSync(process.execPath, [file].concat(extraArgs || []), { cwd: ROOT, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 32 * 1024 * 1024 });
  const ms = Date.now() - started;
  const ok = r.status === 0;
  const tail = (s) => String(s || '').trim().split('\n').slice(-14).join('\n');
  if (!ok) {
    console.log('  ✗ ' + label + '（' + (r.signal || r.status) + '，' + (ms / 1000).toFixed(1) + 's）');
    const out = tail(r.stdout); const err = tail(r.stderr);
    if (out) console.log('    stdout:\n' + out.split('\n').map(l => '      ' + l).join('\n'));
    if (err) console.log('    stderr:\n' + err.split('\n').map(l => '      ' + l).join('\n'));
  } else {
    console.log('  ✓ ' + label + '（' + (ms / 1000).toFixed(1) + 's）');
  }
  return ok;
}

let failed = 0, total = 0;
const t0 = Date.now();

console.log('===== 0. 产物与源码/副本/文档同步检查 =====');
total++;
if (!runNode('build --check', path.join(TOOLS, 'build.mjs'), ['--check'])) failed++;

const tests = fs.readdirSync(TOOLS).filter(f => /^test-.*\.mjs$/.test(f)).sort();
console.log('\n===== 1. 离线测例（' + tests.length + ' 个）=====');
for (const f of tests) {
  if (LIVE.has(f) && !withLive) { console.log('  - ' + f + '（真机测试，默认跳过；加 --live 才跑）'); continue; }
  if (CARD_TESTS.has(f) && !cardOk) {
    console.log('  - ' + f + '（缺角色卡 fixture，跳过；设置 OPF_CARD_ROOT 指向 Destined-Poem-Card 后可跑）');
    continue;
  }
  total++;
  if (!runNode(f, path.join(TOOLS, f))) failed++;
}

if (withVerify) {
  const verifies = fs.readdirSync(TOOLS).filter(f => /^verify-.*\.(mjs|js)$/.test(f)).sort();
  console.log('\n===== 2. 验收脚本（' + verifies.length + ' 个）=====');
  for (const f of verifies) {
    total++;
    if (!runNode(f, path.join(TOOLS, f))) failed++;
  }
}

const sec = ((Date.now() - t0) / 1000).toFixed(1);
console.log('\n' + (failed ? '✗ ' + failed + '/' + total + ' 项失败' : '✓ 全部通过（' + total + ' 项）') + '，用时 ' + sec + 's');
// 主流程末尾先显式清理一次（此时事件循环正常，rmdirSync 最稳），再设退出码自然结束；
// exit 钩子里那次是兜底。崩溃根因是旧代码用 fs.rmSync 删 junction（Node 24/Windows 原生崩溃
// 0xC0000409），已改用 rmdirSync，见 cleanupShim。
cleanupShim();
shimCreated = false; // 退出钩子已无事可做，避免重复清理
process.exitCode = failed ? 1 : 0;
