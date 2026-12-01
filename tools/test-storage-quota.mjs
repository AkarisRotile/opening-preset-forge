// P1-② 回归：localStorage 写满（QuotaExceededError）时必须显式提示，不能静默丢稿；且要节流防刷屏。
// 背景：除自备库外的 12 个 lsSet 调用点都忽略返回值，写失败只有 console——用户会以为存上了。
import { installBrowserStubs, loadExtension, cleanupTemp } from './lib/harness.mjs';

installBrowserStubs();
const toasts = [];
globalThis.toastr = { info() {}, success() {}, warning(m) { toasts.push({ type: 'warning', msg: m }); }, error(m) { toasts.push({ type: 'error', msg: m }); } };
globalThis.window.toastr = globalThis.toastr;

const m = await loadExtension(['lsSet', 'lsGet', '__lsWarn']);
let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('===== 1. 正常写入：返回 true 且不打扰用户 =====');
ok(m.lsSet('opf_test_a', { a: 1 }) === true, '正常写入返回 true');
ok(toasts.length === 0, '正常写入不弹提示');

console.log('\n===== 2. 配额满：返回 false + 立刻弹可见提示 =====');
const realSet = globalThis.localStorage.setItem.bind(globalThis.localStorage);
globalThis.localStorage.setItem = function () {
  const e = new Error('The quota has been exceeded.');
  e.name = 'QuotaExceededError';
  e.code = 22;
  throw e;
};
ok(m.lsSet('opf_test_b', { b: 2 }) === false, '配额满时返回 false');
ok(toasts.length === 1, '配额满时立刻弹 1 条提示');
const msg = toasts[0] ? String(toasts[0].msg) : '';
ok(/本地存储写入失败/.test(msg), '提示开头是「本地存储写入失败」', msg.slice(0, 60));
ok(/已满/.test(msg), '提示说明「浏览器本地存储可能已满」');
ok(/未保存/.test(msg), '提示说明「当前改动未保存」');
ok(/导出备份/.test(msg), '提示给出可执行建议（导出备份）');

console.log('\n===== 3. 高频保存：20 秒窗口内只弹一次（防刷屏）=====');
for (let i = 0; i < 6; i++) m.lsSet('opf_test_c' + i, { i: i });
ok(toasts.length === 1, '连续 6 次失败仍只弹 1 条', 'toasts=' + toasts.length);
ok(!!m.__lsWarn.timer, '窗口内的失败被攒着（计划窗口结束合并提示）');

console.log('\n===== 4. 恢复写入：成功即撤销攒着的提示 =====');
globalThis.localStorage.setItem = realSet;
ok(m.lsSet('opf_test_d', { d: 1 }) === true, '恢复后写入成功');
ok(!m.__lsWarn.timer && m.__lsWarn.pending === 0, '恢复后取消待提示、清空失败计数');

console.log('\n===== 5. 非配额类失败（被禁用）：措辞不能只说"满了" =====');
m.__lsWarn.lastAt = 0;   // 跳过节流窗口，强制立刻提示
globalThis.localStorage.setItem = function () { const e = new Error('localStorage is disabled'); e.name = 'SecurityError'; throw e; };
ok(m.lsSet('opf_test_e', { e: 1 }) === false, '被禁用时返回 false');
const msg2 = toasts.length > 1 ? String(toasts[toasts.length - 1].msg) : '';
ok(toasts.length === 2, '被禁用时也会提示');
ok(/不可用|已被禁用/.test(msg2), '提示说明「本地存储不可用（可能被禁用）」', msg2.slice(0, 50));

cleanupTemp();
console.log('\n' + (bad ? '✗ 存储失败提示回归失败 ' + bad + ' 项' : '✓ 存储失败提示回归全部通过'));
process.exit(bad ? 1 : 0);
