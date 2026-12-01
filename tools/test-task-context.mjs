// P1-③ 回归：停止后立刻重跑时，旧流程的 finally 不得清掉新任务的锁；旧任务的迟到回调不得覆盖新内容。
// 背景：ST.running / ST.stopReq 是全局单任务锁；旧 finally 晚到时会把新任务刚拿到的锁清成 false。
import { installBrowserStubs, loadExtension, cleanupTemp } from './lib/harness.mjs';

installBrowserStubs();
globalThis.toastr = { info() {}, success() {}, warning() {}, error() {} };
globalThis.window.toastr = globalThis.toastr;

const m = await loadExtension(['ST', 'opfNewTask', 'opfTaskAlive', 'opfFinishTask', 'opfTaskNote', 'stopGeneration', 'isStop', 'callModelSeg']);
let bad = 0;
const ok = (cond, label, extra) => { if (!cond) bad++; console.log('  ' + (cond ? '✓' : '✗') + ' ' + label + (extra ? '：' + extra : '')); };

console.log('===== 1. 每次任务拿到独立 TaskContext（runId 单调递增）=====');
const t1 = m.opfNewTask('旧任务');
ok(m.ST.running === true && m.ST.activeRunId === t1.runId, '任务 1 拿到锁', 'runId=' + t1.runId);
ok(m.opfTaskAlive(t1) === true, '任务 1 存活');
const t2 = null;
ok(m.opfFinishTask(t1) === true, '任务 1 正常结束并释放锁');
const t1b = m.opfNewTask('新任务');
ok(t1b.runId > t1.runId, 'runId 单调递增');
ok(m.ST.activeRunId === t1b.runId, '新任务持锁');

console.log('\n===== 2. 旧 finally 晚到：不得清掉新任务的锁（核心修复）=====');
ok(m.opfFinishTask(t1) === false, '旧任务重复 finally 返回 false（不是持锁者）');
ok(m.ST.running === true && m.ST.activeRunId === t1b.runId, '旧 finally 没把新锁清掉');
ok(m.ST.task === t1b, '新任务上下文仍在');

console.log('\n===== 3. 停止信号记在任务上：新任务不被上一次停止污染 =====');
m.stopGeneration();
ok(t1b.aborted === true, 'stopGeneration 把 aborted 记在任务 2 上');
ok(m.ST.stopReq === true, '全局停止标志同时置位（兼容旧路径）');
m.opfFinishTask(t1b);
const t3 = m.opfNewTask('任务 3');
ok(m.ST.stopReq === false && t3.aborted === false, '新任务开始即复位全局停止标志');
ok(m.isStop(t3) === false, '新任务不被上一次停止污染');
ok(m.isStop(t1b) === true, '旧任务仍知道"我被停止过"（任务级停止信号）');
m.opfFinishTask(t3);

console.log('\n===== 4. 流式回调：旧任务的迟到回显不得覆盖新任务 =====');
const t4 = m.opfNewTask('旧任务 2');
const seen = [];
const cbOld = m.opfTaskNote(t4, (s) => seen.push(s));
cbOld('旧进度1');
m.stopGeneration();
m.opfFinishTask(t4);
const t5 = m.opfNewTask('新任务 2');
const cbNew = m.opfTaskNote(t5, (s) => seen.push(s));
cbOld('旧进度2');
ok(seen.join(',') === '旧进度1', '旧任务停止后的迟到回调被丢弃', seen.join(','));
cbNew('新进度');
ok(seen.join(',') === '旧进度1,新进度', '新任务回调正常写入');

console.log('\n===== 5. 落盘校验：已结束任务再取结果会被拒绝 =====');
m.opfFinishTask(t5);
const t6 = m.opfNewTask('已结束任务');
m.opfFinishTask(t6);
m.ST.task = t6;   // 模拟旧代码仍持有已结束任务的引用
let rejected = null;
try { await m.callModelSeg([{ role: 'user', content: 'x' }], '测试'); } catch (e) { rejected = e; }
ok(rejected && rejected.message === '已停止', '已结束任务再取结果被拒绝（内容不会落盘）');
m.ST.task = null;

console.log('\n===== 6. 收尾断言 =====');
ok(m.opfTaskAlive(t6) === false, '结束的任务不再存活');
ok(m.opfFinishTask(null) === false, '空任务 finally 安全返回 false');
ok(m.ST.running === false && m.ST.activeRunId === 0, '全部结束后锁与 activeRunId 归零');

cleanupTemp();
console.log('\n' + (bad ? '✗ TaskContext 回归失败 ' + bad + ' 项' : '✓ TaskContext 回归全部通过'));
process.exit(bad ? 1 : 0);
