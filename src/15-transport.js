//@module 15-transport — 生成传输层：三档传输 + 独立配置键（P1-④）
// ============================================================================
// 本文件从 76-regex-main.js 抽出，是「生成传输」的唯一实现：
//   · 酒馆主 API（st）：走 callModel/generateRaw，非流式；
//   · 服务端转发（server）：POST 酒馆 /api/backends/chat-completions/generate，读 SSE；
//   · 浏览器直连（direct）：OpenAI 兼容或 Gemini 原生，读 SSE。
// 10-base 的 genCfg/genStreamCall 显式依赖本分块（见 10-base 的注释），不再跨分块
// 去借 76-regex-main 的函数声明；本文件也不引用任何 76 的专属符号。
//
// 配置持久化从 regexdraft_v1 剥离到独立键 openingPresetForge_transport_v1：
//   · 地址/密钥/协议/模型名属于全插件共用传输，和「正则草稿」生命周期无关；
//   · 首次读取时若新键为空而旧 regexdraft_v1 里仍有 cfg，自动迁入新键；
//   · 迁入成功后从旧键删掉 cfg —— 以后清空草稿不会连带清掉 API 配置，也不留双份明文密钥。
//
// 中止信号：rxStreamCall -> rxServerStream/rxDirectStream -> fetch 的 signal，以及
// rxReadSse 的 abort 监听，全部用调用方传入的 opts.signal（TaskContext 专属 controller），
// 不依赖任何全局中止变量。
// ============================================================================
var OPF_TX_KEY = NS + "_transport_v1";
var OPF_LEGACY_RX_KEY = NS + "_regexdraft_v1";   // 与 72-regex-parse 的 LS_RX_KEY 同值
var OPF_TX_FIELDS = ['transport', 'source', 'model', 'reverseProxy', 'proxyPassword',
  'directProtocol', 'baseUrl', 'apiKey', 'chatModel', 'customModels'];
function rxTransportDefaults() {
  return {
    transport: 'st', source: 'makersuite', model: '', reverseProxy: '', proxyPassword: '',
    directProtocol: 'openai', baseUrl: '', apiKey: '', chatModel: '', customModels: []
  };
}
// 只认白名单字段；缺省/脏数据一律回落到默认值（旧版本的 cfg 可能少字段）
function rxTransportNormalize(raw) {
  var d = rxTransportDefaults();
  if (!raw || typeof raw !== 'object') return d;
  for (var i = 0; i < OPF_TX_FIELDS.length; i++) {
    var k = OPF_TX_FIELDS[i];
    if (raw[k] !== undefined && raw[k] !== null) d[k] = raw[k];
  }
  if (!d.transport) d.transport = 'st';
  if (!d.source) d.source = 'makersuite';
  if (!d.directProtocol) d.directProtocol = 'openai';
  if (!Array.isArray(d.customModels)) d.customModels = [];
  return d;
}
// 独立键读：没有/形状不对都当「尚未迁移或尚未配置」
function rxTransportRead() {
  var raw = lsGet(OPF_TX_KEY);
  if (!raw || typeof raw !== 'object') return null;
  return rxTransportNormalize(raw);
}
function rxTransportShape(cfg) {
  var d = rxTransportDefaults();
  var out = {};
  for (var i = 0; i < OPF_TX_FIELDS.length; i++) {
    var k = OPF_TX_FIELDS[i];
    out[k] = (cfg && cfg[k] !== undefined && cfg[k] !== null) ? cfg[k] : d[k];
  }
  if (!Array.isArray(out.customModels)) out.customModels = [];
  return out;
}
// 把传输配置写进独立键（返回 lsSet 的布尔结果，调用方无需再管）
function rxTransportSave(cfg) {
  var c = cfg || (ST.rx && ST.rx.cfg) || rxTransportDefaults();
  return lsSet(OPF_TX_KEY, rxTransportShape(c));
}
// 从旧 regexdraft_v1 里搬 cfg：**先写新键，写成功才清理旧键**。
// 清理失败（比如配额满）时保留旧键里的 cfg，下次启动还能重试，绝不会两头都丢。
function rxTransportMigrateLegacy() {
  var legacy = lsGet(OPF_LEGACY_RX_KEY);
  if (!legacy || typeof legacy !== 'object' || !legacy.cfg || typeof legacy.cfg !== 'object') return null;
  var cfg = rxTransportNormalize(legacy.cfg);
  if (!rxTransportSave(cfg)) return null;
  rxTransportCleanLegacy(legacy);
  return cfg;
}
function rxTransportCleanLegacy(legacy) {
  if (!legacy || typeof legacy !== 'object' || !legacy.cfg) return;
  try {
    delete legacy.cfg;
    lsSet(OPF_LEGACY_RX_KEY, legacy);
  } catch (e) { opfErr('rxTransportCleanLegacy', e); }
}
// 首次读取：新键优先；新键空则尝试旧键迁移；都没有就用默认值。
// 注意：即使新键已有配置，也要顺手清掉旧键里残留的 cfg（防止双份明文密钥）。
function rxTransportRestore() {
  if (!ST.rx) ST.rx = { core: '', coreName: '', parsed: null, items: [], _inited: false };
  if (!ST.txLoaded || !ST.rx.cfg) {
    var cfg = rxTransportRead();
    if (cfg) {
      var stale = lsGet(OPF_LEGACY_RX_KEY);
      if (stale && typeof stale === 'object' && stale.cfg) rxTransportCleanLegacy(stale);
    } else {
      cfg = rxTransportMigrateLegacy();
    }
    ST.rx.cfg = cfg || rxTransportDefaults();
    ST.txLoaded = true;
  }
  return ST.rx.cfg;
}
function rxCfg() {
  if (!ST.rx) ST.rx = { core: '', coreName: '', parsed: null, items: [], _inited: false };
  var c = rxTransportRestore();
  if (!c.transport) c.transport = 'st';
  if (!c.source) c.source = 'makersuite';
  if (!c.directProtocol) c.directProtocol = 'openai';
  if (!Array.isArray(c.customModels)) c.customModels = [];
  if (!c.reverseProxy && !c.baseUrl) {
    try { if (typeof shxCfg === 'function') { var sh = shxCfg(); c.baseUrl = sh.baseUrl || ''; c.apiKey = sh.apiKey || ''; } } catch (e) {}
  }
  return c;
}
// 传输是否可用（不可用时生成会降级到主 API，但绝不静默改写用户配置）
function rxTransportUsable(cfg) {
  cfg = cfg || rxCfg();
  if (cfg.transport === 'st') return true;
  if (cfg.transport === 'server') return !!(cfg.reverseProxy && cfg.model);
  if (cfg.transport === 'direct') return !!(cfg.baseUrl && (cfg.chatModel || cfg.model));
  return true;
}
function rxTransportWhy(cfg) {
  cfg = cfg || rxCfg();
  if (cfg.transport === 'server') {
    if (!cfg.reverseProxy) return '还缺「中转/反代地址」';
    if (!cfg.model) return '还缺「模型名」——可点「🔌 获取模型列表」，或直接手填（填过会记住）';
  }
  if (cfg.transport === 'direct') {
    if (!cfg.baseUrl) return '还缺「直连地址」';
    if (!cfg.chatModel && !cfg.model) return '还缺「模型名」';
  }
  return '';
}
function rxHeaders() { var h = { 'Content-Type': 'application/json' }; var k = String(rxCfg().proxyPassword || '').trim(); if (k) h['Authorization'] = 'Bearer ' + k; return h; }
// ---------------- 上游（中转/反代）报错：整理成人话 + 判断值不值得自动重试 ----------------
// 背景（v1.27.1，用户实报）：交火梳理等到最后报
//   「酒馆服务端转发失败 HTTP 404 {"error":{"code":404,"message":"[,[5,\"Ambiguous request for service '' and
//    method '/GenerativeService.StreamGenerateContentPerUserQuota'\"]]","status":"NOT_FOUND"}}」
// 这是中转/它背后的 Google 网关把内部请求路由错了（服务名为空，认不出该调谁），不是模型拒绝内容、
// 不是密钥错（401/403 才对）、也不是模型不存在（那会回 Model not found）。免费中转常在多个上游账号/线路
// 之间轮询，某一次落到坏线路上就会这样，下一次请求常常就好了——所以这类错误要能自动再试。
function rxUpstreamError(status, txt) {
  var raw = String(txt == null ? '' : txt);
  var msg = '', code = '';
  try {
    var j = JSON.parse(raw);
    var er = j && j.error;
    if (er) {
      if (typeof er === 'string') msg = er;
      else { msg = String(er.message || ''); code = String(er.code || er.status || ''); }
    } else if (j && j.message) { msg = String(j.message); }
  } catch (e) { /* 不是 JSON：HTML 错误页或纯文本，下面兜底 */ }
  if (!msg) msg = raw.replace(/\s+/g, ' ').trim().slice(0, 240) || '（反代没有返回正文）';
  var err = new Error('反代返回 HTTP ' + status + '：' + msg + (code ? '（' + code + '）' : '') + ' —— 这是中转/反代那侧的错误，不是模型拒绝内容');
  err.opfGateway = true;
  err.opfStatus = Number(status) || 0;
  return err;
}
// 哪些反代错误值得重试：404/408/409/425/429/5xx（含 Cloudflare 5xx），以及常见的「路由/配额/过载」字样。
// 明确不重试：401/403（密钥或权限不对，重试只浪费额度）、400（参数错）。
function rxGatewayRetryable(err) {
  if (!err) return false;
  if (err.opfGateway) {
    var st = Number(err.opfStatus) || 0;
    return st === 404 || st === 408 || st === 409 || st === 425 || st === 429 || st >= 500;
  }
  var m = String(err.message || '');
  return /HTTP (?:404|408|409|425|429|5\d\d)\b/.test(m) || /Ambiguous request for service|NOT_FOUND|overloaded|rate limit|quota/i.test(m);
}
// 反代抖动自动重试（默认最多 3 次尝试，间隔 1.5s / 3s）。
// 注意：这和 callModelSeg 的超时重roll（SEG_RETRY_MAX，受「自动重roll」开关控制）是两回事——
// 这里只处理「反代立刻回了一个错误状态」这种便宜的重试，不碰长输出的停顿判定。
function rxGatewayRetry(fn, onNote, opts) {
  var o = opts || {};
  var maxTries = Math.max(1, Number(o.tries) || 3);
  var delay = Math.max(300, Number(o.delayMs) || 1500);
  var attempt = 0;
  function next() {
    attempt++;
    return fn().catch(function (e) {
      if (!rxGatewayRetryable(e) || attempt >= maxTries) throw e;
      if (o.signal && o.signal.aborted) throw e;
      try { opfLog('反代错误，自动再试 ' + attempt + '/' + (maxTries - 1), e && e.message); } catch (err) {}
      if (onNote) { try { onNote('反代返回错误，' + Math.round(delay / 1000) + 's 后自动再试（' + attempt + '/' + (maxTries - 1) + '）…'); } catch (err) {} }
      return new Promise(function (res) { setTimeout(res, delay); }).then(function () { delay *= 2; return next(); });
    });
  }
  return next();
}
// 通用 SSE 读取：同时兼容 OpenAI 形状与 Google 原生形状
// opts: { idleMs: 无新字节多久判定停顿, maxMs: 绝对上限, maxChars: 收满即停（硬顶防跑飞）}
function rxSseText(obj) {
  if (!obj) return '';
  var ch = obj.choices && obj.choices[0];
  if (ch) {
    var d = ch.delta || ch.message;
    if (d && typeof d.content === 'string') return d.content;
    if (ch.text) return ch.text;
  }
  var cand = obj.candidates && obj.candidates[0];
  if (cand && cand.content && Array.isArray(cand.content.parts)) {
    // 带 thought:true 的 part 是模型思维链，不是正文——以前会混进分段/报告里（v1.27.1 过滤）
    return cand.content.parts.map(function (p) { return (p && !p.thought && typeof p.text === 'string') ? p.text : ''; }).join('');
  }
  return '';
}
async function rxReadSse(resp, onDelta, opts) {
  var o = opts || {};
  var idleMs = Number(o.idleMs) || 20000;      // 20 秒没有新字节 → 判定停顿
  var maxMs = Number(o.maxMs) || 240000;       // 4 分钟绝对上限
  var maxChars = Number(o.maxChars) || 0;
  if (!resp.body || !resp.body.getReader) throw new Error('当前环境不支持流式读取（ReadableStream 不可用）');
  var reader = resp.body.getReader(), dec = new TextDecoder(), buf = '', full = '';
  var lastByte = Date.now(), stalled = false, aborted = false;
  var kill = function () { stalled = true; try { reader.cancel().catch(function () {}); } catch (e) {} };
  var tIdle = setTimeout(function () { if (Date.now() - lastByte >= idleMs) kill(); }, idleMs + 300);
  var tMax = setTimeout(kill, maxMs);
  // 手动停止：外部 abort 时立刻取消读取，不必等下一块数据或下一个 idle 周期
  var sig = o.signal;
  var onAbort = function () { aborted = true; kill(); };
  if (sig) {
    if (sig.aborted) onAbort();
    else if (typeof sig.addEventListener === 'function') sig.addEventListener('abort', onAbort);
  }
  try {
    while (true) {
      var chunk;
      try { chunk = await reader.read(); }
      catch (e) { stalled = true; break; }
      if (chunk.done) break;
      lastByte = Date.now();
      buf += dec.decode(chunk.value, { stream: true });
      var lines = buf.split('\n');
      buf = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line || line.indexOf('data:') !== 0) continue;
        var payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          var t = rxSseText(JSON.parse(payload));
          if (t) { full += t; if (onDelta) onDelta(t, full.length); }
        } catch (e) { /* 心跳或非 JSON 行 */ }
      }
      if (maxChars && full.length >= maxChars) { kill(); break; }   // 收够就停，防模型跑飞
      if (aborted) break;
    }
  } finally {
    clearTimeout(tIdle); clearTimeout(tMax);
    if (sig && typeof sig.removeEventListener === 'function') sig.removeEventListener('abort', onAbort);
  }
  // 尾缓冲（没有换行结尾的最后一段）也要处理
  if (buf.trim()) {
    var last = buf.trim();
    if (last.indexOf('data:') === 0 && last.slice(5).trim() !== '[DONE]') {
      try { var t2 = rxSseText(JSON.parse(last.slice(5).trim())); if (t2) { full += t2; if (onDelta) onDelta(t2, full.length); } } catch (e) {}
    }
  }
  return { text: full, stalled: stalled, aborted: aborted };
}
// ① 经酒馆服务端转发（推荐：兼容类反向代理、无 CORS 问题、Google 协议由 ST 转换）
async function rxServerStream(messages, onDelta, opts) {
  var o = opts || {};
  var cfg = rxCfg();
  if (!cfg.model) throw new Error('未填写模型名（可点「🔌 获取模型列表」自动拉取）');
  if (!cfg.reverseProxy) throw new Error('未填写中转/反代地址');
  var origin = (typeof window !== 'undefined' && window.location) ? window.location.origin : '';
  var h = { 'Content-Type': 'application/json' };
  try {
    var c = getCtx();
    if (c && typeof c.getRequestHeaders === 'function') { var rh = c.getRequestHeaders(); for (var k in rh) h[k] = rh[k]; }
  } catch (e) { /* 拿不到 CSRF 头时仍尝试 */ }
  var body = {
    chat_completion_source: cfg.source || 'makersuite',
    reverse_proxy: cfg.reverseProxy,
    proxy_password: cfg.proxyPassword || '',
    model: cfg.model,
    messages: messages.map(function (m) { return { role: m.role, content: m.content }; }),
    use_sysprompt: true,
    stream: true,
    max_tokens: Number(o.maxTokens) || GEN_MAX_OUTPUT_TOKENS,   // 调用方没给就用默认上限（六万）
    temperature: 0.85
  };
  var r = await fetch(origin + '/api/backends/chat-completions/generate', { method: 'POST', headers: h, body: JSON.stringify(body), signal: o.signal });
  if (!r.ok) {
    var txt = '';
    try { txt = (await r.text()).slice(0, 4000); } catch (e) {}
    var ue = rxUpstreamError(r.status, txt);
    // 带上当前模型与中转地址：反代按「模型 → 上游账号/线路」路由，报错时这是最该看的两样东西
    ue.message += '（当前模型：' + cfg.model + '；中转：' + String(cfg.reverseProxy || '').replace(/\/+$/, '') + '）';
    throw ue;
  }
  return rxReadSse(r, onDelta, { idleMs: o.idleMs, maxMs: o.maxMs, maxChars: o.maxChars, signal: o.signal });
}
// ② 浏览器直连（OpenAI 兼容 / Google 原生）
function rxGeminiBody(messages) {
  var sys = messages.filter(function (m) { return m.role === 'system'; }).map(function (m) { return m.content; }).join('\n\n');
  var contents = messages.filter(function (m) { return m.role !== 'system'; }).map(function (m) {
    return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
  });
  var body = { contents: contents, generationConfig: { maxOutputTokens: GEN_MAX_OUTPUT_TOKENS, temperature: 0.85 } };
  if (sys) body.systemInstruction = { parts: [{ text: sys }] };
  return body;
}
async function rxDirectStream(messages, onDelta, opts) {
  var o = opts || {};
  var cfg = rxCfg();
  var base = String(cfg.baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('未填写直连地址');
  var model = cfg.chatModel || cfg.model;
  if (!model) throw new Error('未填写直连聊天模型');
  var key = String(cfg.apiKey || '').trim();
  var url, body, headers = { 'Content-Type': 'application/json' };
  if (cfg.directProtocol === 'gemini') {
    url = base + '/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse' + (key ? '&key=' + encodeURIComponent(key) : '');
    body = rxGeminiBody(messages);
    if (o.maxTokens) body.generationConfig = body.generationConfig || {}; body.generationConfig.maxOutputTokens = Number(o.maxTokens);
    if (key) headers['x-goog-api-key'] = key;
  } else {
    url = base + '/chat/completions';
    body = { model: model, messages: messages, stream: true, temperature: 0.85 };
    if (o.maxTokens) body.max_tokens = Number(o.maxTokens);
    if (key) headers['Authorization'] = 'Bearer ' + key;
  }
  var r = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: o.signal });
  if (!r.ok) {
    var t = '';
    try { t = (await r.text()).slice(0, 4000); } catch (e) {}
    var de = rxUpstreamError(r.status, t);
    de.message += '（当前模型：' + model + '；直连：' + base + '）';
    throw de;
  }
  return rxReadSse(r, onDelta, { idleMs: o.idleMs, maxMs: o.maxMs, maxChars: o.maxChars, signal: o.signal });
}
// 本次生成强制走酒馆主 API（配置不完整时的降级，不影响用户设置）
var rxForceSt = false;
function rxStreamCall(messages, onNote, opts) {
  var cfg = rxCfg();
  var o = opts || {};
  if (rxForceSt || cfg.transport === 'st') {
    // 主 API：零配置，跟随酒馆当前模型与采样；用 responseLength 按段预算硬顶输出长度
    // EJS 预处理/后处理已由 callModel 统一承担，这条分支不要再转一次（否则会双重转义）
    var ro = o.maxTokens ? { responseLength: Number(o.maxTokens) } : null;
    return callModel(messages, ro).then(function (t) { return { text: String(t), stalled: false }; });
  }
  // 自建传输（经酒馆服务端转发 / 浏览器直连）不经过 callModel：EJS 要在这里自己护一遍，
  // 否则提示词里嵌的 <% %> 会被上游或宿主管线吃掉，模型拿到的是残缺稿子。
  var prep = opfEjsPrepareMessages(messages);
  var ejsCount = prep.count;
  messages = prep.msgs;
  var t0 = Date.now();
  var lastShown = 0;
  var onDelta = function (t, len) {
    var now = Date.now();
    if (onNote && (len - lastShown >= 700 || now - t0 - 5000 * (Math.floor((now - t0) / 5000)) >= 0 && len !== lastShown)) {
      // 每 700 字符或每 5 秒刷一次（含"持续生成中"），避免长时间看起来像卡死
      lastShown = len;
      onNote('流式接收中… ' + len + ' 字符（' + Math.round((now - t0) / 1000) + 's' + (o.phase ? '｜' + o.phase : '') + '）');
    }
  };
  // 定时兜底刷新：即使没有新字节也每 5 秒报一次时间
  var timer = setInterval(function () {
    if (onNote) onNote('流式接收中… ' + lastShown + ' 字符（' + Math.round((Date.now() - t0) / 1000) + 's' + (o.phase ? '｜' + o.phase : '') + '，仍在等待…）');
  }, 5000);
  // 中止信号只从 opts 进（TaskContext 的 controller），不读任何全局中止变量
  // 反代立刻回错误（404/429/5xx）时先自动再试一两次，再交给上层决定；见 rxGatewayRetry
  var p = rxGatewayRetry(function () {
    return (cfg.transport === 'server' ? rxServerStream(messages, onDelta, o) : rxDirectStream(messages, onDelta, o));
  }, onNote, { signal: o.signal, tries: 3, delayMs: 1500 });
  return p.then(function (res) {
    clearInterval(timer);
    if (res && typeof res.text === 'string') res.text = opfEjsRestore(res.text, { count: ejsCount, label: o.phase || '正则工坊' });
    return res;
  }, function (e) { clearInterval(timer); throw e; });
}
