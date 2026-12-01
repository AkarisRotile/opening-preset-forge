// 临时：用 Edge + CDP 在真实酒馆里跑一遍「酒馆世界书」独立页（批量勾选删除）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const APP = 'http://127.0.0.1:8000';
const PROFILE = path.join(WS, '.tmp-edge-profile');
const WORLDS = 'E:\\ST\\SillyTavern\\data\\default-user\\worlds';
const A = '_opf_stwtest_a';
const B = '_opf_stwtest_b';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function jget(url) { const r = await fetch(url); return r.json(); }

fs.rmSync(PROFILE, { recursive: true, force: true });
const proc = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--window-size=1440,900',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, APP
], { stdio: 'ignore' });

let version = null;
for (let i = 0; i < 60; i++) {
  try { version = await jget('http://127.0.0.1:' + PORT + '/json/version'); break; } catch (e) { await sleep(500); }
}
if (!version) { console.error('✗ Edge CDP 没起来'); proc.kill(); process.exit(1); }
console.log('Edge:', version.Browser);

let targets = await jget('http://127.0.0.1:' + PORT + '/json/list');
let page = targets.find(t => t.type === 'page' && t.url.indexOf('127.0.0.1:8000') >= 0) || targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let msgId = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) p.rej(new Error(JSON.stringify(msg.error)));
    else p.res(msg.result);
  } else if (msg.method) {
    events.push(msg);
    if (msg.method === 'Page.javascriptDialogOpening') {
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  }
};
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression, awaitPromise = true) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('page error: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function waitFor(expr, timeout = 90000, label = '') {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeout) {
    try { if (await evaluate(expr)) return true; } catch (e) { lastErr = e.message; }
    await sleep(400);
  }
  throw new Error('waitFor 超时：' + (label || expr) + (lastErr ? '｜' + lastErr : ''));
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(WS, '.oil-ui', 'stw-live-' + name + '.png'), Buffer.from(r.data, 'base64'));
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.reload', { ignoreCache: true });
  await waitFor("document.readyState === 'complete'", 60000, '页面加载');
  await waitFor("!!document.getElementById('opf-launcher')", 120000, '✦ 入口出现');
  console.log('✓ 酒馆页面 + 扩展入口就绪');

  await evaluate("document.getElementById('opf-launcher').click()");
  await waitFor("!!document.getElementById('opf-shell')", 10000, '全屏壳打开');
  await sleep(600);

  // 独立页：导航「管理」→ 酒馆世界书
  await waitFor("!!document.getElementById('opf-tab-stw')", 10000, '导航里出现「酒馆世界书」');
  await evaluate("document.getElementById('opf-tab-stw').click()");
  await waitFor("document.getElementById('opf-page-stw').classList.contains('active')", 10000, '独立页激活');
  await waitFor("document.getElementById('opf-stw-count') && /酒馆共 \\d+ 本/.test(document.getElementById('opf-stw-count').textContent)", 60000, '世界书列表加载');
  console.log('✓ 独立页打开：', await evaluate("document.getElementById('opf-stw-count').textContent"));
  console.log('✓ ② 世界书侧栏已没有这个页签：', await evaluate("!document.getElementById('opf-lside-tab-stw')"));
  await shot('02-page');

  // 刷新一次，确保刚放进去的两个测试文件在酒馆 world_names 里
  await evaluate("document.getElementById('opf-stw-refresh').click()");
  await sleep(2500);
  const allNames = await evaluate("[...document.querySelectorAll('#opf-stw-list .opf-stw-name')].map(e=>e.textContent)");
  console.log('  列表前 6 本：', allNames.slice(0, 6).join(' / '), '… 共', allNames.length);

  await evaluate(`(function(){
    const f = document.getElementById('opf-stw-filter');
    f.value = '_opf_stwtest';
    f.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(400);
  const rows = await evaluate("[...document.querySelectorAll('#opf-stw-list .opf-stw-row')].length");
  console.log('✓ 筛选后显示', rows, '本测试书');
  await shot('03-filtered');

  // 没有「全选」了：逐行点选
  await evaluate("[...document.querySelectorAll('#opf-stw-list .opf-stw-row input')].forEach(c => c.click())");
  await sleep(300);
  console.log('  勾选后删除键：', await evaluate("document.getElementById('opf-stw-del').textContent + ' disabled=' + document.getElementById('opf-stw-del').disabled"));
  console.log('✓ 没有全选键：', await evaluate("!document.getElementById('opf-stw-all')"));
  console.log('✓ 没勾「我确认」时删除键仍禁用：', await evaluate("document.getElementById('opf-stw-del').disabled === true"));
  await evaluate(`(function(){
    const a = document.getElementById('opf-stw-ack');
    a.checked = true;
    a.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(200);
  console.log('✓ 勾上「我确认」后删除键可用：', await evaluate("document.getElementById('opf-stw-del').disabled === false"));
  await shot('04-armed');

  // 先点取消：文件不能少
  await evaluate(`window.__opfConfirmMsg = '';
    window.confirm = function(m){ window.__opfConfirmMsg = String(m); return false; };`);
  await evaluate("document.getElementById('opf-stw-del').click()");
  await sleep(900);
  const stillThere = fs.existsSync(WORLDS + '\\' + A + '.json') && fs.existsSync(WORLDS + '\\' + B + '.json');
  console.log(stillThere ? '✓ 点取消没删文件' : '✗ 点取消却把文件删了');
  const msg = await evaluate('window.__opfConfirmMsg');
  console.log('✓ 确认框：\n' + msg.split('\n').map(l => '    ' + l).join('\n'));

  // 再点确认：等文件真的没了
  await evaluate("window.confirm = function(m){ window.__opfConfirmMsg = String(m); return true; }");
  console.log('  点删除前：ack=', await evaluate("document.getElementById('opf-stw-ack').checked"), ' disabled=', await evaluate("document.getElementById('opf-stw-del').disabled"));
  await evaluate("document.getElementById('opf-stw-del').click()");
  await sleep(2500);
  console.log('  点删除后：trash=', await evaluate("document.getElementById('opf-stw-trashcount').textContent"), ' count=', await evaluate("document.getElementById('opf-stw-count').textContent"));
  console.log('  控制台：', events.filter(e => e.method === 'Runtime.consoleAPICalled').map(e => (e.params.args || []).map(a => a.value).join(' ')).slice(-8).join(' || '));
  console.log('  页面报错：', events.filter(e => e.method === 'Runtime.exceptionThrown').map(e => e.params.exceptionDetails.text + ' ' + (e.params.exceptionDetails.exception && e.params.exceptionDetails.exception.description)).slice(-3).join(' || '));
  let gone = false;
  for (let i = 0; i < 60; i++) {
    if (!fs.existsSync(WORLDS + '\\' + A + '.json') && !fs.existsSync(WORLDS + '\\' + B + '.json')) { gone = true; break; }
    await sleep(500);
  }
  console.log(gone ? '✓ 两个测试世界书文件已从 worlds 删除' : '✗ 测试世界书文件还在');

  await waitFor("/酒馆共 \\d+ 本/.test(document.getElementById('opf-stw-count').textContent)", 40000, '删除后列表刷新');
  await sleep(500);
  await shot('05-after-delete');
  console.log('✓ 删除后列表：', await evaluate("document.getElementById('opf-stw-count').textContent"));
  const stillListed = await evaluate("[...document.querySelectorAll('#opf-stw-list .opf-stw-name')].map(e=>e.textContent).filter(n=>n.indexOf('_opf_stwtest')===0)");
  console.log(stillListed.length === 0 ? '✓ 列表里已没有测试书' : '✗ 列表里还有：' + stillListed.join(','));
  console.log('✓ 「我确认」已自动复位：', await evaluate("document.getElementById('opf-stw-ack').checked === false"));

  // 回收站：删之前备份 + 恢复
  await waitFor("document.querySelectorAll('#opf-stw-trash .opf-stw-trashrow').length >= 2", 20000, '回收站出现备份');
  const trashNames = await evaluate("[...document.querySelectorAll('#opf-stw-trash .opf-stw-trashname')].map(e=>e.textContent)");
  console.log('✓ 回收站里有', trashNames.length, '本：', trashNames.join(' / '));
  await shot('06-trash');
  await evaluate("document.querySelector('#opf-stw-trash .opf-stw-trashrow .opf-btn').click()");
  let restored = false;
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(WORLDS + '\\' + A + '.json') || fs.existsSync(WORLDS + '\\' + B + '.json')) { restored = true; break; }
    await sleep(500);
  }
  console.log(restored ? '✓ 从回收站恢复了一本（文件回来了）' : '✗ 恢复失败');
  await waitFor("/酒馆共 \\d+ 本/.test(document.getElementById('opf-stw-count').textContent)", 40000, '恢复后列表刷新');
  await sleep(400);
  console.log('✓ 恢复后列表：', await evaluate("document.getElementById('opf-stw-count').textContent"));
  await shot('07-restored');
  console.log('✓ 页面无报错捕获：', events.filter(e => e.method === 'Runtime.exceptionThrown').length, '条');
} catch (e) {
  console.error('✗ 实测失败：', e.message);
  try { await shot('99-error'); } catch (_) {}
  process.exitCode = 1;
} finally {
  try { await send('Browser.close'); } catch (e) {}
  try { ws.close(); } catch (e) {}
  try { proc.kill(); } catch (e) {}
  await sleep(500);
}