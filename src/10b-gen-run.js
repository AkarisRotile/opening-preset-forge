//@module 10b-gen-run — 基础层：分段重roll、真流式传输、手动停止、点数规范化、JSON 解析与结构校验、导出（常量与提示词拼装在 10-base.js）
// ---------------- 分段写超时自动重roll ----------------
// generateRaw 是非流式（sendOpenAIRequest('quiet', …)），模型返回前整段阻塞、拿不到
// 逐字回显；超时只能靠「发起后 N 秒内未返回」判断。超时后先真正中止底层请求
// （STscript 的 /abort，经 TavernHelper.triggerSlash 转发），再对同一分段重试，
// 每段最多重 roll RETRY_MAX 次，避免无限空转烧钱。
var SEG_RETRY_MAX = 3;

// 单次生成的最大输出 token 数（＝最大回复长度）。默认六万。
// 这是**默认值**：调用方若显式传 maxTokens 就以它为准（⑤ 页的 CSS 分段有自己更小的预算）。
// 注意：改大只影响"最多允许吐多少"，不代表一定会吐这么多；但允许得越大，
// 单次请求在途时间越久，撞中转超时（524）的风险也越高——分段写建议配合真流式使用。
var GEN_MAX_OUTPUT_TOKENS = 60000;

// 真正中止当前主 API 等待：拿不到 TavernHelper 就如实返回失败（否则残留并发请求）。
async function abortRawWait() {
  var th = (typeof TavernHelper !== 'undefined' && TavernHelper && typeof TavernHelper.triggerSlash === 'function') ? TavernHelper : null;
  if (!th) return false;
  try { await th.triggerSlash('/abort'); return true; } catch (e) { opfErr('abortRawWait', e); return false; }
}

// 带超时的分段调用：同时赛跑「主 API」「墙钟超时」「手动停止」三者，谁先到算谁。
// 之前只赛跑前两者——手动停止若 /abort 没真打断 generateRaw，就只能傻等到超时时间。
async function callModelWithTimeout(msgs, timeoutMs) {
  var timer = null;
  var waiter = { reject: null };
  var stopP = new Promise(function (_, reject) { waiter.reject = reject; });
  ST.stopWaiters = ST.stopWaiters || [];
  ST.stopWaiters.push(waiter);
  var callP = callModel(msgs);
  callP.catch(function () {});                 // 主请求若晚于停止才失败，别抛未处理拒绝
  var settle = function () {
    if (timer) { clearTimeout(timer); timer = null; }
    var i = (ST.stopWaiters || []).indexOf(waiter);
    if (i >= 0) ST.stopWaiters.splice(i, 1);
  };
  try {
    var result = await Promise.race([
      callP,
      new Promise(function (_, reject) {
        timer = setTimeout(function () {
          timer = null;
          reject(new Error('OPF_SEG_TIMEOUT:' + timeoutMs));
        }, timeoutMs);
      }),
      stopP
    ]);
    settle();
    return result;
  } catch (e) {
    settle();
    throw e;
  }
}
// 手动停止时：把在途非流式请求的等待全部立刻 reject（不等墙钟）
function releaseStopWaiters() {
  var list = ST.stopWaiters || [];
  ST.stopWaiters = [];
  list.forEach(function (w) { try { w.reject(new Error('已停止')); } catch (e) {} });
}

// ---------------- 生成传输：分段写可走「真流式」，从根上绕开 Cloudflare 100 秒墙 ----------------
// 背景：generateRaw 固定 sendOpenAIRequest('quiet', …)，请求体 stream=false——非流式意味着
// 中转必须等整段回包，长输出必然撞 Cloudflare 的 100 秒源站超时（524，报错来自中转站）。
// ⑤ 页已实现两档真流式（经酒馆服务端转发 / 浏览器直连），实测能绕开：字节持续在流，
// Cloudflare 就不会判定源站失联。本层让 ①③⑧ 的分段写也能用上同一套传输。
//
// 配置口径：**全插件共用一套**（ST.rx.cfg），持久化在独立键 openingPresetForge_transport_v1。
// 依赖方向：10-base 只做「读取 + 委派」，实现全部在 15-transport.js（本分块不再跨到 76 去
// 借函数声明）。rxCfg/rxStreamCall/rxTransportUsable/rxTransportWhy 都不在本文件定义。
function genCfg() {
  // rxCfg 由 15-transport.js 提供（含独立键恢复/旧键迁移）
  try { return rxCfg(); } catch (e) { opfErr('genCfg', e); }
  return { transport: 'st' };
}
// 流式档是否「已配置且可用」：transport 仍是 st（或配置不全）时返回 false，行为与从前完全一致。
function genStreamReady(cfg) {
  cfg = cfg || genCfg();
  if (!cfg || !cfg.transport || cfg.transport === 'st') return false;
  // 可用性判定同样在 15-transport.js（rxTransportUsable）
  try { return !!rxTransportUsable(cfg); } catch (e) { opfErr('genStreamReady', e); }
  return false;
}
// 委派到 ⑤ 的流式调度器；⑤ 模块缺失时退化为主 API（绝不静默失败）
function genStreamCall(msgs, onNote, opts) {
  // 实现在 15-transport.js（显式依赖）。⑤ 页在「配置不完整」时会把 rxForceSt 置 true 做本次降级，
  // 走到这里说明配置已经可用；若不清掉，一次失败的 ⑤ 生成会让后续 ①③⑧ 的分段写静默退回非流式。
  try { if (typeof rxForceSt !== 'undefined') rxForceSt = false; } catch (e) {}
  return rxStreamCall(msgs, onNote, opts);
}
function genTransportLabel() {
  var cfg = genCfg();
  if (!genStreamReady(cfg)) return '酒馆主 API（非流式）';
  return cfg.transport === 'server' ? '酒馆服务端转发（真流式）' : '浏览器直连（真流式）';
}
// 全插件唯一的「传输状态」指示：显示在 shell 顶栏，所有页面都看得到。
// 配置只有一个入口（⑤ 正则工坊页），这里**只读显示**，不再提供第二份可改控件——
// 之前 ① 页也放了个选择器、③④⑥⑧ 又什么都没有，才会让人问「传输到底谁决定」。
function renderTxStatus() {
  // v2.0-A：舞台外壳的 HUD「API」胶囊接管传输/模型显示（旧顶栏 chip 已移除）
  try { if (typeof opfHudRefresh === 'function') opfHudRefresh(); } catch (e) {}
  var el = getEl('opf-tx-status'); if (!el) return;
  var cfg = genCfg();
  var t = cfg.transport || 'st';
  var label = genTransportLabel();
  var why = '';
  if (t !== 'st') { try { why = rxTransportWhy(cfg); } catch (e) {} }
  el.textContent = '传输：' + label + (why ? '（⚠ ' + why + '）' : '');
  el.className = 'opf-tx-status' + (t === 'st' ? ' opf-tx-st' : ' opf-tx-stream');
  el.title = '全插件共用同一套生成传输，配置入口在 ⚙ 设置页。点此前往配置。';
}

// 分段写专用调用：优先走已配置的真流式传输，否则走主 API。
// 两条路共用同一套自动重roll（受 segAutoRetry 开关控制，每段最多 SEG_RETRY_MAX 次）：
//   · 非流式：墙钟超时（N 秒内整段没回）；
//   · 真流式：停顿检测（idleMs 内没有新字节）——比墙钟更准，不必等满 N 秒。
// onProgress(displayText)：流式档下把「已收到多少字 / 已用多少秒」实时报给界面。
async function callModelSeg(msgs, label, onProgress) {
  var task = ST.task;
  if (task && !opfTaskAlive(task)) throw new Error('已停止');
  // 流式增量回显加一道任务闸：旧任务的回调迟到时不得覆盖新任务的界面
  var note = opfTaskNote(task, onProgress);
  var s = getSettings();
  var useStream = genStreamReady();
  // 开关关闭且走非流式档：完全等价于从前的 callModel（不引入任何新超时，零回归）
  if (!s.segAutoRetry && !useStream) {
    var quickOut = await callModel(msgs);
    if (task && !opfTaskAlive(task)) throw new Error('已停止');
    return quickOut;
  }
  var timeoutMs = Math.max(15000, (parseInt(s.retryTimeoutSec, 10) || 180) * 1000);
  // 流式的停顿窗口：开了重roll就按用户阈值判停顿；没开则给足 5 分钟，只当防真死的兜底
  var idleMs = s.segAutoRetry ? timeoutMs : Math.max(timeoutMs, 300000);
  var maxTries = s.segAutoRetry ? SEG_RETRY_MAX : 1;
  var lastErr = null;
  for (var attempt = 1; attempt <= maxTries; attempt++) {
    if (isStop(task)) throw new Error('已停止');
    if (task && !opfTaskAlive(task)) throw new Error('已停止');
    try {
      if (useStream) {
        // 每次尝试一个独立的 controller：手动停止时 abort 它，就能立刻掐断在途的流式请求
        var ctl = newAbortCtl();
        if (task) task.ctl = ctl;
        ST.abortCtl = ctl;
        // 流式：字节在流动就不会 524；idleMs 内没有新字节 → 判定停顿，交给下面的重roll
        var res = await genStreamCall(msgs, note, { phase: label, idleMs: idleMs, maxMs: 600000, maxTokens: GEN_MAX_OUTPUT_TOKENS, signal: ctl.signal });
        if (ST.abortCtl === ctl) ST.abortCtl = null;
        // 用户按了停止：哪怕收到了半截内容也算停，不把残稿当成功写进结果
        if (isStop(task) || (res && res.aborted)) throw new Error('已停止');
        // 最终落盘前再校验一次：旧任务（已被新任务顶替）收到的内容一律丢弃
        if (task && !opfTaskAlive(task)) throw new Error('已停止');
        var text = (res && typeof res.text === 'string') ? res.text : '';
        if (res && res.stalled && !String(text).trim()) throw new Error('OPF_SEG_TIMEOUT:' + idleMs);
        if (!String(text).trim()) throw new Error('模型返回空（可能被中转截断或安全策略拦下），可重试。');
        if (attempt > 1) { toast('【' + (label || '本段') + '】第 ' + attempt + ' 次重roll成功'); }
        return text;
      }
      var out = await callModelWithTimeout(msgs, timeoutMs);
      if (isStop(task)) throw new Error('已停止');
      if (task && !opfTaskAlive(task)) throw new Error('已停止');
      if (attempt > 1) { toast('【' + (label || '本段') + '】第 ' + attempt + ' 次重roll成功'); }
      return out;
    } catch (e) {
      if (typeof ctl !== 'undefined' && ST.abortCtl === ctl) ST.abortCtl = null;
      lastErr = e;
      // 手动停止优先：绝不因为"停止"触发重roll，也绝不装作成功
      if (isStop(task) || (e && e.name === 'AbortError')) throw new Error('已停止');
      if (task && !opfTaskAlive(task)) throw new Error('已停止');
      if (!isSegRetryable(e)) throw e;                 // 真实报错（如鉴权/参数）不重roll，直接抛
      if (attempt >= maxTries) break;                  // 达到上限（或开关关闭）退出重试
      opfLog('seg retryable failure, auto-retry', label, attempt, '/', maxTries, e && e.message);
      toast('【' + (label || '分段') + '】' + segRetryReason(e, idleMs) + '，自动重roll（' + attempt + '/' + maxTries + '）', 'warning');
      if (!useStream) {                                 // 流式档已自行断开；非流式档要真正中止残留请求
        var aborted = await abortRawWait();
        if (!aborted) opfLog('（该环境无 TavernHelper，无法 /abort，可能残留并发请求）');
      }
      await waitTick();
    }
  }
  var err = new Error('【' + (label || '分段') + '】连续 ' + maxTries + ' 次失败，已停止该段（可手动「重跑」或稍后重试）。');
  err.isSegTimeout = true;
  err.cause = lastErr;
  throw err;
}
// 建一个 AbortController；环境没有就返回一个永远不 abort 的替身（功能降级，但不炸）
function newAbortCtl() {
  try {
    if (typeof AbortController === 'function') return new AbortController();
  } catch (e) {}
  return { signal: null, abort: function () {} };
}
// ---------------- 手动停止 ----------------
// 一键停下正在跑的整条流程。做三件事，缺一不可：
//   ① 置 stopReq —— 所有分段循环的下一步之前都会看到它并退出（不会"停完这一步又接着跑"）；
//   ② abort 在途的流式请求 —— 掐断 reader，立刻结束，不必等模型吐完；
//   ③ /abort 在途的非流式请求 —— generateRaw 没有 signal 可用，只能走 STscript 的 /abort。
// 说明：以前「再点一次生成按钮」其实是**死代码**——运行时按钮被设成 disabled，根本点不到；
// stopReq 也只能在两个阶段之间生效，在途那次请求完全停不下来。
function stopGeneration() {
  var task = ST.task;
  if (!ST.running && !task) { toast('当前没有正在跑的生成'); return false; }
  if (ST.stopReq || (task && task.aborted)) return true;
  // 停止信号记在任务自己身上：新任务开始后会复位全局 stopReq，旧任务仍知道"我被停了"
  if (task) task.aborted = true;
  ST.stopReq = true;
  var cut = [];
  releaseStopWaiters();                             // 立刻结束在途非流式请求的等待（不等墙钟）
  try { if (ST.abortCtl && typeof ST.abortCtl.abort === 'function') { ST.abortCtl.abort(); cut.push('流式'); } } catch (e) { opfErr('stop: abort stream', e); }
  try {
    if (task && task.ctl && task.ctl !== ST.abortCtl && typeof task.ctl.abort === 'function') { task.ctl.abort(); cut.push('流式(任务)'); }
  } catch (e) { opfErr('stop: abort task stream', e); }
  try { abortRawWait().then(function (ok) { if (ok) opfLog('已发送 /abort'); }); cut.push('主 API'); } catch (e) { opfErr('stop: /abort', e); }
  // 立刻把按钮/状态切到"停止中"，让界面马上有反应（真正的收尾在各自 finally 里）
  renderRunButtons();
  toast('已请求停止：正在中止当前请求…', 'warning');
  opfLog('stopGeneration：已请求停止', cut, task ? ('runId=' + task.runId) : '');
  return true;
}
// 值得重roll的失败：超时/停顿、以及网关类与空返回——与 ⑤ 页 rxDiagError 的口径一致
// （76-regex-main.js：/524|502|503|504|timeout|timed out|超时|empty|为空|network|fetch|No message/i）。
// 这条很关键：524 是「返回了一个错误」而不是「没响应」，只判超时会漏掉它。
function isSegRetryable(err) {
  var m = (err && err.message) ? String(err.message) : String(err || '');
  if (m.indexOf('OPF_SEG_TIMEOUT:') === 0) return true;
  if (m.indexOf('已停止') === 0) return false;
  // 中转/反代立刻回的错误（404 路由错、429 配额、5xx）：传输层已先自动再试几次，
  // 仍失败时交给这里再补一轮——免费反代按线路轮询，多一次常常就落到健康线路上了。
  try { if (typeof rxGatewayRetryable === 'function' && rxGatewayRetryable(err)) return true; } catch (e) {}
  return /524|502|503|504|timeout|timed out|超时|停顿|empty|为空|network|fetch|No message|返回空/i.test(m);
}
function segRetryReason(err, timeoutMs) {
  var m = (err && err.message) ? String(err.message) : String(err || '');
  if (m.indexOf('OPF_SEG_TIMEOUT:') === 0) {
    return genStreamReady() ? ('停顿超 ' + Math.round(timeoutMs / 1000) + 's 无新内容') : ('无响应超 ' + Math.round(timeoutMs / 1000) + 's');
  }
  try {
    if (err && err.opfGateway) return '反代返回 ' + (err.opfStatus || '错误');
    if (typeof rxGatewayRetryable === 'function' && rxGatewayRetryable(err)) return '反代/网关错误';
  } catch (e) {}
  if (/524/.test(m)) return '中转站 524（源站 100 秒没回字节）';
  if (/\b(50[234])\b/.test(m)) return '网关返回 ' + /(\b(?:50[234])\b)/.exec(m)[1];
  if (/No message|返回空|为空/.test(m)) return '模型返回空';
  return '可重试类失败';
}

async function runOne(phase) {
  var task = ST.task;
  setPhase(phase.id, 'run');
  var msgs = ST.msgs;
  // 一轮 = 任务（system，阶段规范那一整块） + 本轮输入（user）
  var turn = sxTurn(phasePrompt(phase), '按上面的阶段要求，完成「' + phase.title + '」这一栏。若该栏确实没有合适内容，回复“无”。');
  turn.forEach(function (m) { msgs.push(m); });
  try {
    // 流式档下把「已收 N 字 / 已用 Ns」实时写进本步的结果区——
    // 非流式时这条回调不会触发，界面行为与从前一致。
    var resp = await callModelSeg(msgs, phase.title, function (note) {
      if (task && !opfTaskAlive(task)) return;   // 旧任务的流式进度不得写进新界面
      var pre = ST.elPre && ST.elPre[phase.id];
      if (pre && note) pre.textContent = '◇ ' + note;
    });
    if (task && !opfTaskAlive(task)) throw new Error('已停止');
    ST.results[phase.id] = resp;
    msgs.push({ role: 'assistant', content: resp });
    // 过长时丢弃最早若干条 assistant 结果，防止超上下文。
    // 注意索引：头部现在是固定四段（人设/世界书/sx_kanshu/sx_hubian），
    // 第一条对话消息在 sxHeadLen() 之后，不能再写死 msgs[2]。
    var headLen = sxHeadLen();
    while (ST.msgs.length > headLen + 1 && !systemCtxBudgetOk(ST.msgs)) {
      var a = ST.msgs[headLen];
      if (a && a.role === 'system') { ST.msgs.splice(headLen, 1); }
      else if (a && a.role === 'assistant') { ST.msgs.splice(headLen, 2); }
      else break;
    }
    setPhase(phase.id, 'ok');
    if (ST.elPre && ST.elPre[phase.id]) ST.elPre[phase.id].textContent = (resp || '').slice(0, 4000) + (resp && resp.length > 4000 ? '\n……(截断显示，完整内容已记录)' : '');
    enablePhaseRefine(phase.id);
    return resp;
  } catch (e) {
    setPhase(phase.id, 'err');
    opfErr('runOne failed @' + phase.id, e);
    throw e;
  }
}

// 停止判定：传 task 就只认这次任务自己的停止（旧任务在 ST.stopReq 被新任务复位后仍能退出）；
// 不传时退回全局标志，兼容旧调用与没有 TaskContext 的测试/外部脚本。
function isStop(task) {
  if (task) return !!task.aborted || (ST.task === task && !!ST.stopReq);
  return !!ST.stopReq;
}
function waitTick() { return new Promise(function (r) { setTimeout(r, 0); }); }

async function runAll() {
  if (ST.running) { toast('已经在运行中'); return; }
  var s = getSettings();
  var task = opfNewTask('开局预设（全流程）');
  ST.finalJson = null; ST.finalText = '';
  ST._freshDraft = true;
  dirsReset();
  ST.userName = currentUserName();
  ST.contextText = s.includeCard ? collectCardText() : '';
  // 世界书：内存已有则复用；没有则尝试从酒馆拉一次
  if (s.includeWorld && ST.worldSource === 'none') {
    try {
      var wr = await loadWorldFromST();
      applyWorldResult(wr);
    } catch (e) { opfErr('world from ST failed', e); }
  }
  renderMetaStatus();
  try {
    if (s.quickMode) {
      await runQuick();
    } else {
      ST.quickDraft = false;
      var msgs = sxPresetMessages();
      ST.msgs = msgs;
      for (var i = 0; i < PHASES.length; i++) {
        if (isStop()) break;
        await runOne(PHASES[i]);
        await waitTick();
      }
      if (ST.results.final) handleModelReply(ST.results.final);
    }
    if (isStop()) { toast('已停止'); }
  } catch (e) {
    toast('生成出错：' + (e && e.message ? e.message : e), 'error');
  } finally {
    opfFinishTask(task);
    renderRunButtons();
  }
}

async function runQuick() {
  var lines = [];
  for (var i = 0; i < PHASES.length; i++) {
    if (PHASES[i].key === 'final') continue;
    lines.push('【阶段：' + PHASES[i].title + '】\n' + macroFill(PAYLOAD[PHASES[i].key]));
  }
  lines.push('【最终汇总】\n下面是最终“开局预设 JSON”的完整格式模板与填写规则：\n' + macroFill(PAYLOAD.final));
  lines.push('请一次性完成全部栏目创作并输出最终 JSON，放在 ' + fence() + 'text 代码块里。');
  var quickInject = presetInjectBlock('final');
  if (quickInject) lines.push(quickInject);
  var msgs = sxMessages(buildSystemContent() + '\n\n' + buildWorkNote() + '\n\n' + lines.join('\n\n'), buildUser0());
  ST.msgs = msgs;
  setPhase('final', 'run');
  try {
    var resp = await callModel(msgs);
    ST.results.final = resp;
    ST.quickDraft = true;               // 快出模式只产出 final，渲染「重新汇总」时据此置灰
    setPhase('final', 'ok');
    if (ST.elPre && ST.elPre.final) ST.elPre.final.textContent = (resp || '').slice(0, 6000);
    handleModelReply(resp);
  } catch (e) {
    setPhase('final', 'err');
    throw e;
  }
}

// ---- 点数（cost）规范化：缺省或非法时按品质中值补，避免卡里显示成光秃秃的「点」 ----
var COST_RANGES_ITEM = { common: [5, 30], uncommon: [20, 60], rare: [35, 100], epic: [80, 200], legendary: [150, 400], mythic: [300, 1000], only: [666, 666] };
var COST_RANGES_ASSET = { common: [100, 180], uncommon: [180, 350], rare: [350, 700], epic: [700, 1300], legendary: [1300, 2200], mythic: [2200, 3000], only: [666, 666] };
var COST_BY_PARTNER_TIER = { 1: 100, 2: 213, 3: 456, 4: 2678, 5: 4642, 6: 8318, 7: 9999 };
function costMid(range) { return Math.round((range[0] + range[1]) / 2); }
/** 给缺 cost / cost 非法的条目补一个该品质的中值；返回修补说明 */
function normalizeCostTree(obj, fixed) {
  fixed = fixed || [];
  if (!obj || typeof obj !== "object") return fixed;
  [["equipments", COST_RANGES_ITEM], ["items", COST_RANGES_ITEM], ["skills", COST_RANGES_ITEM], ["assets", COST_RANGES_ASSET]].forEach(function (pair) {
    var list = obj[pair[0]];
    if (!Array.isArray(list)) return;
    list.forEach(function (e, i) {
      if (!e || typeof e !== "object") return;
      var v = Number(e.cost);
      if (isFinite(v) && v > 0) return;
      var range = pair[1][e.rarity] || pair[1].common;
      e.cost = costMid(range);
      fixed.push(pair[0] + "[" + i + "] " + (e.name || "") + " → " + e.cost);
    });
  });
  if (Array.isArray(obj.partners)) obj.partners.forEach(function (p, i) {
    if (!p || typeof p !== "object") return;
    var v = Number(p.cost);
    if (isFinite(v) && v > 0) return;
    var m = /第([一二三四五六七1-7])层级/.exec(String(p.lifeLevel || ""));
    var tier = 1;
    if (m) { var map = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7 }; tier = map[m[1]] || parseInt(m[1], 10) || 1; }
    p.cost = COST_BY_PARTNER_TIER[tier] || 100;
    fixed.push("partners[" + i + "] " + (p.name || "") + " → " + p.cost);
  });
  return fixed;
}
// ---- 转生点数兜底：不设上限，但至少够付（条目点数合计 ×2，且不低于 20000）----
var POINTS_FLOOR = 20000;
function normalizePoints(obj, fixed) {
  fixed = fixed || [];
  if (!obj || typeof obj !== "object" || !obj.character || typeof obj.character !== "object") return fixed;
  var sum = 0;
  ["equipments", "items", "assets", "skills", "partners"].forEach(function (k) {
    if (!Array.isArray(obj[k])) return;
    obj[k].forEach(function (e) { var v = Number(e && e.cost); if (isFinite(v) && v > 0) sum += v; });
  });
  var need = Math.max(POINTS_FLOOR, Math.ceil((sum * 2) / 1000) * 1000);
  var cur = Number(obj.character.reincarnationPoints);
  if (!isFinite(cur) || cur < need) {
    obj.character.reincarnationPoints = need;
    fixed.push("reincarnationPoints → " + need + "（条目点数合计 " + sum + "）");
  }
  return fixed;
}
function handleModelReply(text) {
  if (!text) return;
  ST.finalText = text;
  var ex = extractJson(text);
  if (ex.ok) {
    ST.finalJson = ex.obj;
    // 自备条目在落盘前强制并进去：模型输出里同名的条目被原样替换，其余追加。
    // 后面的补点数、自检、导出都基于合并后的 JSON，所以模型没机会改动锁定内容。
    try { if (typeof libMergeIntoPreset === 'function') libMergeIntoPreset(ex.obj); } catch (e) { opfErr('merge locked', e); }
    var fixedCost = normalizeCostTree(ex.obj, []);
    normalizePoints(ex.obj, fixedCost);
    var warns = validatePreset(ex.obj);
    if (fixedCost.length) warns = [{ msg: "已按品质中值补点数 " + fixedCost.length + " 条：" + fixedCost.join("；") }].concat(warns);
    renderJsonOut(ex.obj, warns);
    markSummarized();
    toast('已解析出开局预设 JSON' + (warns.length ? '（' + warns.length + ' 条提示）' : ''));
    draftReadyHint();
    maybeAutoCompliance();
  } else {
    renderJsonOut(null, [{ msg: '未能从回复中解析出合法 JSON（可能被截断或格式跑偏），可重试“汇总输出”一步。' }]);
    toast('未能解析 JSON，请检查输出或重试', 'warning');
  }
}

// ---- JSON 解析（容错）----
function balancedJson(text, i0) {
  var depth = 0, inStr = false, esc = false, i = i0;
  for (; i < text.length; i++) {
    var ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(i0, i + 1); }
  }
  return null;
}
function extractJson(text) {
  var F = fence();
  var seg = null;
  var idx = 0;
  while (idx >= 0) {
    var f1 = text.indexOf(F, idx);
    if (f1 < 0) break;
    var f2 = text.indexOf(F, f1 + 3);
    if (f2 < 0) break;
    var cand = text.slice(f1 + 3, f2).replace(/^json\s*/i, '').replace(/^text\s*/i, '');
    if (cand && cand.trim()) seg = cand.trim();
    idx = f2 + 3;
  }
  if (!seg) {
    var i0 = text.indexOf('{');
    if (i0 >= 0) seg = balancedJson(text, i0);
  }
  if (!seg) return { ok: false };
  try {
    var obj = JSON.parse(seg);
    return { ok: true, obj: obj, seg: seg };
  } catch (e) {
    return { ok: false, seg: seg };
  }
}

// 天赋档位对应的基础点总数（与卡片 base-info.ts 的 TALENT_LEVELS 一致）
var TALENT_POINTS = { '平庸': 20, '普通': 22, '出众': 25, '卓越': 28, '天纵奇才': 30 };
// 资产独立的点数区间（与卡片 cost-calculator.ts 的 ASSET_COST_RANGES 一致）
var ASSET_COST_RANGES = { common: [100, 180], uncommon: [180, 350], rare: [350, 700], epic: [700, 1300], legendary: [1300, 2200], mythic: [2200, 3000], only: [666, 666] };
// ---- 结构校验（对照新版本开局预设格式）----
function validatePreset(obj) {
  var warns = [];
  var rIss = [];
  normalizeRarityTree(obj, rIss);
  for (var ri = 0; ri < rIss.length; ri++) { warns.push({ msg: "品级无法识别：" + rIss[ri] + "（应为 common/uncommon/rare/epic/legendary/mythic/only）" }); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { warns.push({ msg: '顶层不是 JSON 对象' }); return warns; }
  var needCore = ['character', 'equipments', 'items', 'assets', 'skills', 'partners', 'background', 'customInjectionSettings'];
  var s = getSettings();
  if (s.metaMode === 'full') needCore.unshift('name', 'createdAt', 'updatedAt');
  for (var i = 0; i < needCore.length; i++) {
    if (!(needCore[i] in obj)) warns.push({ msg: '缺少顶层字段：' + needCore[i] });
  }
  if (obj.character && typeof obj.character === 'object') {
    var chNeed = ['gender', 'customGender', 'age', 'race', 'customRace', 'identity', 'customIdentity', 'startLocation', 'customStartLocation', 'level', 'talentLevel', 'basePoints', 'attributePoints', 'reincarnationPoints', 'destinyPoints', 'money'];
    for (var j = 0; j < chNeed.length; j++) {
      if (!(chNeed[j] in obj.character)) warns.push({ msg: 'character 缺少字段：' + chNeed[j] });
    }
    if (!obj.character.basePoints || !obj.character.attributePoints) warns.push({ msg: 'character.basePoints/attributePoints 需为对象（五维）' });
    if ('name' in obj.character) warns.push({ msg: 'character.name 已不生效（姓名取酒馆人设名），可以从格式里删掉' });
    var tl = obj.character.talentLevel;
    if (!tl) { warns.push({ msg: 'character 缺少 talentLevel（天赋档位）' }); }
    else if (!(tl in TALENT_POINTS)) { warns.push({ msg: 'character.talentLevel 无法识别：' + tl + '（应为 平庸/普通/出众/卓越/天纵奇才）' }); }
    else {
      var bp = obj.character.basePoints || {};
      var bpSum = 0, bpOver = [];
      ['力量', '敏捷', '体质', '智力', '精神'].forEach(function (k) {
        var v = Number(bp[k]) || 0; bpSum += v;
        if (v > 6) bpOver.push(k + '=' + v);
      });
      if (bpSum !== TALENT_POINTS[tl]) warns.push({ msg: 'basePoints 五维和 ' + bpSum + ' 与天赋「' + tl + '」的 ' + TALENT_POINTS[tl] + ' 点不一致' });
      if (bpOver.length) warns.push({ msg: 'basePoints 单项超过 6 点：' + bpOver.join('、') });
    }
  }
  if (obj.background && typeof obj.background === 'object' && typeof obj.background.description === 'string' && obj.background.description.replace(/[（）\[\]（）]/g, '').trim().length < 60) {
    warns.push({ msg: 'background.description 过短（应为不少于500字的开局剧情）' });
  }
  [['equipments', '装备'], ['items', '道具'], ['skills', '技能'], ['assets', '资产']].forEach(function (pair) {
    var list = obj[pair[0]];
    if (!Array.isArray(list)) return;
    var ranges = pair[0] === "assets" ? COST_RANGES_ASSET : COST_RANGES_ITEM;
    list.forEach(function (e, i) {
      if (!e || typeof e !== "object") return;
      var v = Number(e.cost);
      var r = ranges[e.rarity];
      if (!isFinite(v) || v <= 0) { warns.push({ msg: pair[1] + "[" + i + "] " + (e.name || "") + " 没有点数 cost" }); return; }
      if (r && (v < r[0] || v > r[1])) warns.push({ msg: pair[1] + "[" + i + "] " + (e.name || "") + " 的点数 " + v + " 不在 " + e.rarity + " 区间 " + r[0] + "-" + r[1] });
    });
  });
  if (obj.assets && Array.isArray(obj.assets)) {
    obj.assets.forEach(function (a, ai) {
      if (!a || typeof a !== 'object') return;
      var range = ASSET_COST_RANGES[a.rarity];
      var cost = Number(a.cost);
      if (range && (cost < range[0] || cost > range[1])) warns.push({ msg: 'assets[' + ai + '] ' + (a.name || '') + ' 的 cost ' + a.cost + ' 不在 ' + a.rarity + ' 资产区间 ' + range[0] + '-' + range[1] });
      if (!('_隐藏' in a)) warns.push({ msg: 'assets[' + ai + '] ' + (a.name || '') + ' 缺少 _隐藏（写 false）' });
    });
  }
  if (obj.skills && Array.isArray(obj.skills)) {
    obj.skills.forEach(function (s, si) {
      if (!s || typeof s !== 'object') return;
      var passive = s.type === '被动';
      if (passive && s.consume) warns.push({ msg: 'skills[' + si + '] ' + (s.name || '') + ' 是被动技，不该有 consume' });
      if (!passive && !s.consume) warns.push({ msg: 'skills[' + si + '] ' + (s.name || '') + ' 是主动技，消耗 consume 必填' });
    });
  }
  if (obj.partners && Array.isArray(obj.partners)) {
    obj.partners.forEach(function (p, pi) {
      if (!p || typeof p !== 'object') return;
      var pk = ['name', 'lifeLevel', 'attributes', 'stairway', 'affinity', 'comment', 'backgroundInfo'];
      pk.forEach(function (k) { if (!(k in p)) warns.push({ msg: 'partners[' + pi + '] 缺少字段：' + k }); });
    });
  }
  return warns;
}

// ---- 导出 / 复制 ----
function presetNameValue() {
  var el = getEl('opf-pname');
  if (el && el.value && el.value.trim()) return el.value.trim();
  return '【自定义开局】';
}
function buildExportDoc() {
  var s = getSettings();
  var obj = ST.finalJson;
  if (!obj) return null;
  // 导出用克隆：先清掉上一轮注入、再并进当前勾选，最后剥掉内部标记。
  // 这样「生成完 JSON 之后才去选/取消条目」也能立刻反映到导出，不用重跑整条管线；
  // ST.finalJson 里的标记仍然留着，供下次合并识别该清掉哪些条目。
  try {
    if (typeof libDeep === 'function') obj = libDeep(obj) || obj;
    if (typeof libStripInjected === 'function') libStripInjected(obj);
    if (typeof libMergeIntoPreset === 'function') libMergeIntoPreset(obj);
    if (typeof libStripPresetMarkers === 'function') libStripPresetMarkers(obj);
  } catch (e) { opfErr('export merge locked', e); }
  if (s.metaMode === 'full') {
    var now = Date.now();
    return {
      name: presetNameFor(obj),
      createdAt: now,
      updatedAt: now,
      character: obj.character,
      equipments: obj.equipments || [],
      items: obj.items || [],
      assets: obj.assets || [],
      skills: obj.skills || [],
      partners: obj.partners || [],
      background: obj.background,
      customInjectionSettings: obj.customInjectionSettings || { equipment: true, item: true, asset: true, skill: true, partner: true }
    };
  }
  // core 模式：只留 character 起，把模板里的元数据（name/createdAt/updatedAt）剥掉
  var out = {};
  Object.keys(obj).forEach(function (k) {
    if (k === 'name' || k === 'createdAt' || k === 'updatedAt') return;
    out[k] = obj[k];
  });
  return out;
}
// 导出名：用户改过「名称」就以输入框为准，否则用模型给的 name，再退回默认
function presetNameFor(obj) {
  var v = '';
  try { var el = getEl('opf-pname'); v = el && el.value ? String(el.value).trim() : ''; } catch (e) {}
  var def = '【自定义开局】';
  if (v && v !== def) return v;
  if (obj && obj.name) return obj.name;
  return v || def;
}
function safeName(n) {
  return String(n || 'preset').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'preset';
}
function tsName() {
  var d = new Date();
  function p(v) { return (v < 10 ? '0' : '') + v; }
  return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function downloadPreset() {
  var doc = buildExportDoc();
  if (!doc) { toast('还没有可导出的 JSON：请先生成', 'warning'); return; }
  var blob = new Blob([JSON.stringify(doc, null, 4)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'destiny_' + safeName(presetNameValue()) + '_' + tsName() + '.preset.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  toast('已导出 ' + a.download);
}
function copyPreset() {
  var doc = buildExportDoc();
  if (!doc) { toast('还没有可导出的 JSON：请先生成', 'warning'); return; }
  var txt = JSON.stringify(doc, null, 2);
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('已复制到剪贴板'); } catch (e) { toast('复制失败，请手动复制'); }
    ta.remove();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('已复制到剪贴板'); }, fallback);
  } else fallback();
}
// ============ UI wiring & boot ============
function getEl(id){return document.getElementById(id);}
