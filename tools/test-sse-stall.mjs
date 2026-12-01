// 流停顿与尾缓冲专项测试：挂起的流必须能被 idle 超时止损，且已收到的内容不丢
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const src = fs.readFileSync('开局预设生成器/index.js', 'utf8');
const tmp = path.join(os.tmpdir(), 'opf-sse-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src + '\nexport { rxReadSse, rxSseText };\n', 'utf8');
const m = await import('file://' + tmp.replace(/\\/g, '/'));

function makeStream(chunks, hang) {
  return {
    body: {
      getReader() {
        let i = 0, closed = false, pendingReject = null;
        return {
          read() {
            if (closed) return Promise.resolve({ done: true });
            if (i < chunks.length) return Promise.resolve({ done: false, value: new TextEncoder().encode(chunks[i++]) });
            if (hang) return new Promise((resolve, reject) => { pendingReject = reject; });   // 永不结束（模拟中转卡死）
            return Promise.resolve({ done: true });
          },
          cancel() {
            closed = true;
            if (pendingReject) pendingReject(new TypeError('reader released'));   // 按 Streams 规范：cancel 使挂起的 read() 抛错
            return Promise.resolve();
          }
        };
      }
    }
  };
}
const g = o => JSON.stringify(o);
const ENC = 'data: ' + g({ choices: [{ delta: { content: '你好' } }] }) + '\n\n';
const ENC2 = 'data: ' + g({ candidates: [{ content: { parts: [{ text: '世界' }] } }] }) + '\n\n';

console.log('ES 模块语义校验：通过');
console.log('\n===== 1. 正常结束（OpenAI + Google 混合分片）=====');
const r1 = await m.rxReadSse(makeStream([ENC, ENC2, 'data: [DONE]\n\n']), null, { idleMs: 800 });
console.log('  text=' + JSON.stringify(r1.text) + ' stalled=' + r1.stalled + '（应为 你好世界 / false）');

console.log('\n===== 2. 挂起的流：idle 超时必须止损并保留已收内容 =====');
const t0 = Date.now();
const r2 = await m.rxReadSse(makeStream([ENC, ENC2], true), null, { idleMs: 800, maxMs: 5000 });
console.log('  text=' + JSON.stringify(r2.text) + ' stalled=' + r2.stalled + ' 耗时=' + (Date.now() - t0) + 'ms（应 ≈0.8~1.2s，绝不能拖满 5s）');

console.log('\n===== 3. 尾缓冲无换行（最后一段 data: 没有 \\n）=====');
const TAIL = 'data: ' + g({ choices: [{ delta: { content: '尾' } }] });
const r3 = await m.rxReadSse(makeStream([ENC, TAIL]), null, { idleMs: 800 });
console.log('  text=' + JSON.stringify(r3.text) + ' stalled=' + r3.stalled + '（应含 尾 / false）');

console.log('\n===== 4. maxChars 硬顶（收够就停，防模型跑飞）=====');
const LONG = 'data: ' + g({ choices: [{ delta: { content: 'x'.repeat(400) } }] }) + '\n\n';
const r4 = await m.rxReadSse(makeStream([LONG, LONG, LONG, LONG], true), null, { idleMs: 800, maxChars: 800 });
console.log('  text 长度=' + r4.text.length + ' stalled=' + r4.stalled + '（应 =800 / true，立即停而不是继续收）');

fs.unlinkSync(tmp);
process.exit(0);
