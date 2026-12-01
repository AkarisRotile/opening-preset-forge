//@module 80-atelier — ⑧ 造物工坊：单件生成（YAML）+ 长期工作区 + 交火分析
// ============================================================================
// v1.16.0 造物工坊
// 用途：单独造一件东西——装备 / 技能 / 道具 / 资产 / 二创种族 / 二创地区 / 自定义，
//       产出统一为 YAML；也可以把一件东西当"部件"长期攒着，按工作区归档，
//       勾选若干条一起发给 AI（联动上下文），并做「交火分析」查互相冲突。
//
// 状态划分（刻意分开，别互相污染）：
//   data state   ST.atl.spaces / ST.atl.items —— 长期保存的条目，存 IndexedDB
//   draft state  ST.atl.buf                   —— 当前编辑区（需求/参考/产出），存 localStorage
//   ui state     ST.atl.meta                  —— 当前打开的条目、勾选、折叠、上次返回
// 隔离承诺：只发勾选的条目；未勾选的一条都不会进提示词。
//
// P1-⑤ Commit ③：安全废除 localStorage 冗余镜像 openingPresetForge_atelierdraft_v1_store。
// 旧版在 IndexedDB 不可用时，会把整个工作区（spaces/items/meta）整块塞进这个 LS 键当兜底，
// 能到 1MB 级，和白拿的大键抢同源配额。现在：
//   · 正常路径（IDB 可用）不再写这个镜像；启动/首次打开 ⑧ 页时结算旧镜像——
//     逐条比对镜像与数据库：缺的补写、同 id 但内容不同的保留备份不覆盖；
//     只有「镜像里每一条都能在数据库里找到完全一致的对应记录」时才删旧键释放配额。
//     数据库里「有数据」本身不算冗余凭证——旧版只在 IDB 不可用时写镜像，那些作品可能
//     从没进过库；而且 atlLoad 会顺手建「未归档」默认工作区，让库看起来永不为空。
//     迁移/校验/解析/冲突失败 → 旧键原样保留 + 显式提示，绝不静默清空老用户数据。
//   · 降级路径（浏览器禁用 IDB）不再静默塞回 1MB 到 localStorage：工作区只在内存里可用，
//     并显式提示用户「关掉页面就会丢，请点导出备份」；旧备份键保持只读，不被改写。
// ============================================================================
var ATL_DB_NAME = NS + '_atelier';
var LS_ATL_KEY = NS + '_atelierdraft_v1';
var LS_ATL_MIRROR_KEY = LS_ATL_KEY + '_store';  // 旧版兜底镜像（Commit ③ 起只读，见文件头）
var ATL_CTX_MAX = 30000;          // 联动上下文上限（字符）；超了按整条丢弃并如实报告
var ATL_HIST_MAX = 12;            // 编辑区撤回栈深度
var ATL_SPACE_DEFAULT = '未归档';

// ---------- 类型目录：字段骨架照着世界里「之书」的格式来 ----------
var ATL_KINDS = [
  {
    id: 'skill', label: '技能', noun: '技能', book: '《技能之书》',
    // 这一页只发格式模板，不发人设、不发规则条款（见文件末尾「提示词为什么这么短」）。
    // 被动技能原来造不出来，根因就在这份骨架：它把「类型」钉死成「攻击技」，
    // 而世界书《技能装备道具生成规则》写的口径是「类型: 主动/被动」，消耗也只是主动技必填。
    // 所以这里给两份模板：主动技一份、被动技一份，模型按用户要的挑一份填即可。
    yaml: [
      '名称: ',
      '品质: ',
      '类型: 主动',
      '消耗: [攻击: 640 MP]',
      '标签:',
      '  - ',
      '  - ',
      '威力: 400',
      '效果:',
      '  - 效果名: ',
      '    效果内容: ',
      '背景: '
    ].join('\n'),
    altLabel: '技能 · 被动技',
    yamlAlt: [
      '名称: ',
      '品质: ',
      '类型: 被动',
      '标签:',
      '  - ',
      '  - ',
      '效果:',
      '  - 效果名: ',
      '    效果内容: ',
      '背景: '
    ].join('\n'),
    // 字段注解：写在模板旁边，模型照着填。措辞由 Gemini 写（tools/gemini-tasks/out3-收尾与技能模板.md）。
    notes: [
      '名称|技能名称',
      '品质|唯一/普通/优良/稀有/史诗/传说/神话',
      '类型|二选一：主动（有消耗）或 被动（无消耗）',
      '消耗|主动技写格式如[攻击: 15 MP]或[动作: 15 MP]；被动技直接删掉本行',
      '标签|[关联属性][目标类型][核心功能][特性]，攻击技带[威力: XXX]',
      '威力|数值参照总表；仅主动攻击技填写，动作技与被动技删掉本行',
      '效果|每行一条“效果名: 效果内容”，标明伤害类型或机制',
      '背景|技能来源或原理叙述'
    ],
    // 主动技必填「消耗」，被动技没有这一行——所以「消耗」不进必需字段表，另行判定
    fields: ['名称', '品质', '类型', '标签', '效果', '背景'],
    costRequired: 'active'
  },
  {
    id: 'equip', label: '装备', noun: '装备', book: '《装备之书》',
    hint: '装备分武器 / 防具 / 饰品；世界口径：装备不增减持有者属性，效果只写机制（触发条件、次数、特殊判定）。',
    yaml: [
      '名称: ',
      '品质: ',
      '类型: 武器',
      '标签:',
      '  - ',
      '效果:',
      '  - 效果名: ',
      '    效果内容: ',
      '背景: '
    ].join('\n'),
    fields: ['名称', '品质', '类型', '标签', '效果', '背景']
  },
  {
    id: 'item', label: '道具', noun: '道具', book: '《道具之书》',
    hint: '道具分消耗品 / 高级材料 / 施法媒介 / 其他；消耗品要写清使用条件与持续时间。',
    yaml: [
      '名称: ',
      '品质: ',
      '类型: 消耗品',
      '标签:',
      '  - ',
      '效果:',
      '  - 效果名: ',
      '    效果内容: ',
      '背景: '
    ].join('\n'),
    fields: ['名称', '品质', '类型', '标签', '效果', '背景']
  },
  {
    id: 'asset', label: '资产', noun: '资产', book: '《资产之书》',
    hint: '资产要写全：类型 / 标签 / 总空间 / 结算 / 描述 / 位置 / 内部资产（名称·品质·标签·数量·总占用空间·效果·描述）；数量与空间必须自洽；金额统一用 Z 计价（如「资产估价: 数值Z 当地货币名」）。',
    yaml: [
      '名称: ',
      '品质: ',
      '类型: 住宅',
      '标签:',
      '  - ',
      '总空间: ',
      '结算: ',
      '位置: ',
      '描述: ',
      '内部资产:',
      '  - 名称: ',
      '    品质: ',
      '    标签:',
      '      - ',
      '    数量: 1',
      '    总占用空间: ',
      '    效果:',
      '      - 效果名: ',
      '        效果内容: ',
      '    描述: '
    ].join('\n'),
    fields: ['名称', '品质', '类型', '标签', '总空间', '结算', '位置', '描述', '内部资产']
  },
  {
    id: 'race', label: '二创种族', noun: '种族', book: '（二创种族，不受之书格式限制）',
    hint: '二创种族要能立刻被人用起来：外观与体质写具体，天赋能力写成可玩的机制，文化与社会写它怎么过日子，与其他种族的关系写冲突与偏见。',
    yaml: [
      '名称: ',
      '别称: ',
      '概述: ',
      '外观: ',
      '体质与寿命: ',
      '天赋能力:',
      '  - 能力名: ',
      '    说明: ',
      '文化与社会: ',
      '聚居与分布: ',
      '与其他种族的关系: ',
      '传闻: '
    ].join('\n'),
    fields: ['名称', '概述', '外观', '天赋能力', '文化与社会']
  },
  {
    id: 'region', label: '二创地区', noun: '地区', book: '（二创地区，不受之书格式限制）',
    hint: '二创地区要写得出画面与用得上：地理气候、主要势力、可去的城镇地标、风土物产、以及一条能当引子的传闻。',
    yaml: [
      '名称: ',
      '别称: ',
      '概述: ',
      '地理与气候: ',
      '主要势力:',
      '  - 名称: ',
      '    性质: ',
      '    说明: ',
      '城镇与地标:',
      '  - 名称: ',
      '    说明: ',
      '风土与物产:',
      '  - ',
      '传闻: '
    ].join('\n'),
    fields: ['名称', '概述', '地理与气候', '主要势力', '城镇与地标', '传闻']
  },
  {
    id: 'custom', label: '自定义', noun: '条目', book: '（自定义，字段由需求决定）',
    hint: '自定义条目：先按需求确定字段，再逐字段写值；字段名用简短中文，层级不要超过三层。',
    yaml: [
      '名称: ',
      '概述: ',
      '细节:',
      '  - '
    ].join('\n'),
    fields: ['名称', '概述']
  }
];
function atlKind(id) {
  return ATL_KINDS.filter(function (k) { return k.id === id; })[0] || ATL_KINDS[0];
}
// 技能类型判定。世界书《技能装备道具生成规则》的口径是「类型: 主动/被动」，
// 主动再分攻击技与动作技（由消耗里写 [攻击: …] 还是 [动作: …] 区分）。
// 老写法把「类型」直接写成 攻击技/动作技，这里一并认，免得旧条目被误判。
function atlSkillTypeOf(body) {
  var t = String(body || '');
  var m = t.match(/类型[ \t]*[:：][ \t]*([^\n]*)/);
  var v = m ? String(m[1]) : '';
  if (/被动/.test(v)) return 'passive';
  if (/动作技/.test(v)) return 'action';
  if (/攻击技/.test(v)) return 'attack';
  var c = t.match(/消耗[ \t]*[:：][ \t]*([^\n]*)/);
  if (c && /动作/.test(String(c[1]))) return 'action';
  return 'active';                       // 「类型: 主动」或读不出类型：按主动处理
}
function atlSkillIsPassive(body) { return atlSkillTypeOf(body) === 'passive'; }
// 品质档位表：逐字来自《核心数值总表》。tier 为生命层级对照，用于把「品质」译成人话。
var ATL_BAND = {
  '普通': { cost: [10, 100], power: [50, 100], entries: 1, tier: '一层' },
  '优良': { cost: [50, 500], power: [120, 200], entries: 2, tier: '二层' },
  '稀有': { cost: [200, 1000], power: [250, 600], entries: 2, tier: '三层' },
  '史诗': { cost: [800, 4000], power: [800, 1500], entries: 3, tier: '四层', need: '微弱要素' },
  '传说': { cost: [2400, 10000], power: [2000, 4000], entries: 3, tier: '五层', need: '微弱权能' },
  '神话': { cost: [7200, 25000], power: [5000, 8000], entries: 3, tier: '六层', need: '微弱法则' }
};
function atlBandOf(q) { return ATL_BAND[String(q || '').trim()] || null; }
function atlNumbersNear(text, headRe) {
  var lines = String(text || '').split(/\r?\n/);
  var out = [];
  lines.forEach(function (l) {
    if (!headRe.test(l)) return;
    var nums = l.match(/\d{1,6}/g) || [];
    nums.forEach(function (n) { out.push(Number(n)); });
  });
  return out;
}
// 效果词条：只数「效果:」块下的 `- 效果名:`（`- 效果内容:` 属于上一条）。返回 { count, names }
function atlEffectEntries(t) {
  var lines = String(t || '').split(/\r?\n/);
  var inBlock = false, names = [];
  lines.forEach(function (l) {
    var top = l.match(/^([^\s#].*?)[ \t]*[:：]/);
    if (top) { inBlock = /^效果$/.test(String(top[1]).trim()); return; }
    if (!inBlock) return;
    var nm = l.match(/^\s*-\s*效果名[ \t]*[:：][ \t]*(.*)$/);
    if (nm) names.push(String(nm[1]).trim());
  });
  return { count: names.length, names: names };
}
// 只报"证据确凿"的不一致：既有明确品质、又读得到对应数值。
// 读不到就什么都不说（宁可不报，也不要为猜错的东西报警）。
// 措辞一律中性陈述（"与档位不一致"），不训人——训人的话由模型说出口就是顶嘴。
function atlSkillQualityAudit(t) {
  var body = String(t || '');
  // 注意 [ \t]* 而不是 \s*：\s 会跨行吃掉换行，把下一行的值当成品质读进来
  var qm = body.match(/品质[ \t]*[:：][ \t]*([\u4e00-\u9fa5]{2})/);
  if (!qm) return [];
  var q = qm[1];
  var band = atlBandOf(q);
  if (!band) return [];                       // 「唯一」按专规，不参与档位核对
  var issues = [];
  var type = atlSkillTypeOf(body);            // passive / action / attack / active
  // 被动技不写消耗（世界书：消耗为主动技必填），主动技必须有
  var hasCostLine = /^\s*消耗[ \t]*[:：]/m.test(body);
  if (type !== 'passive' && !hasCostLine) {
    issues.push({ level: 'warn', msg: '类型是「主动」但没有「消耗」这一行（《技能装备道具生成规则》：消耗为主动技必填）' });
  }
  // 消耗：MP/SP 同时写入按合计核（世界书给的是"MP/SP"这个合并档位）
  var mpMax = Math.max.apply(null, [0].concat(atlNumbersNear(body, /MP/i)));
  var spMax = Math.max.apply(null, [0].concat(atlNumbersNear(body, /SP/i)));
  var cost = (mpMax && spMax) ? (mpMax + spMax) : Math.max(mpMax, spMax);
  if (cost && cost < band.cost[0]) {
    issues.push({
      level: 'warn',
      msg: '消耗 ' + cost + ' 与品质「' + q + '」的档位不一致（《核心数值总表》本档 ' + band.cost[0] + '~' + band.cost[1]
        + '，当前值在本档下沿以下）'
    });
  } else if (cost && cost > band.cost[1]) {
    issues.push({ level: 'warn', msg: '消耗 ' + cost + ' 与品质「' + q + '」的档位不一致（本档 ' + band.cost[0] + '~' + band.cost[1] + '，当前值在本档上限以上）' });
  }
  // 威力：动作技禁用（世界书原话），被动技不写；其余按本档核
  var powers = atlNumbersNear(body, /威力/);
  if (type === 'action') {
    if (powers.length) issues.push({ level: 'warn', msg: '动作技写了威力（世界书口径：威力仅攻击技必填、动作技禁用）' });
  } else if (powers.length) {
    var maxPower = Math.max.apply(null, powers);
    if (maxPower > 0 && maxPower < band.power[0]) {
      issues.push({
        level: 'warn',
        msg: '威力 ' + maxPower + ' 与品质「' + q + '」的档位不一致（《核心数值总表》本档 ' + band.power[0] + '~' + band.power[1]
          + '，当前值在本档下沿以下）'
      });
    } else if (maxPower > band.power[1]) {
      issues.push({ level: 'warn', msg: '威力 ' + maxPower + ' 与品质「' + q + '」的档位不一致（本档 ' + band.power[0] + '~' + band.power[1] + '，当前值在本档上限以上）' });
    }
  }
  // 词条上限与品质特殊要求（《品质效果限定规则》）
  var eff = atlEffectEntries(body);
  if (eff.count > band.entries) {
    issues.push({ level: 'warn', msg: '效果写了 ' + eff.count + ' 条，品质「' + q + '」的档位是 ' + band.entries + ' 条（品质效果限定规则：普1/优2/稀2/史3/传3/神3）' });
  }
  if (band.need && eff.count && eff.names.join('、').indexOf(band.need) < 0) {
    issues.push({ level: 'warn', msg: '品质「' + q + '」（' + band.tier + '）按《品质效果限定规则》要求词条里有一条「' + band.need + '[名称]: 效果」，当前一条都没有' });
  }
  return issues;
}

// v2.0-A 过渡：旧页样式退入 opf-legacy（原规则与顺序不动）
var ATL_CSS = '@layer opf-legacy{' + '#opf-page-atelier{font-size:13px}'
  + '#opf-page-atelier .atl-space{border:1px solid rgba(255,122,138,.22);border-radius:10px;margin:7px 0;background:rgba(255,235,238,.03);overflow:hidden}'
  + '#opf-page-atelier .atl-space>summary{display:flex;flex-wrap:wrap;align-items:center;gap:7px;padding:7px 9px;cursor:pointer;list-style:none;background:rgba(255,77,94,.06)}'
  + '#opf-page-atelier .atl-space>summary::-webkit-details-marker{display:none}'
  + '#opf-page-atelier .atl-space>summary::before{content:"▸";color:#ff8a95}'
  + '#opf-page-atelier .atl-space[open]>summary::before{content:"▾"}'
  + '#opf-page-atelier .atl-space-name{flex:1 1 140px;min-width:0;border:0;background:transparent;color:#ffeef1;font-size:12.5px;font-weight:600;padding:2px 4px;border-bottom:1px dashed rgba(255,122,138,.25)}'
  + '#opf-page-atelier .atl-space-name:focus{outline:none;border-bottom-color:rgba(255,150,165,.75)}'
  + '#opf-page-atelier .atl-item{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:5px 9px;border-top:1px solid rgba(255,122,138,.14)}'
  + '#opf-page-atelier .atl-item.sel{background:rgba(255,77,94,.10)}'
  + '#opf-page-atelier .atl-item input[type=checkbox]{width:18px;height:18px;min-width:18px;accent-color:#ff4d5e;cursor:pointer}'
  + '#opf-page-atelier .atl-item-name{flex:1 1 130px;min-width:0;border:0;background:transparent;color:#ffeef1;font-size:12px;padding:2px 4px;border-bottom:1px dashed rgba(255,122,138,.2)}'
  + '#opf-page-atelier .atl-item-name:focus{outline:none;border-bottom-color:rgba(255,150,165,.7)}'
  + '#opf-page-atelier .atl-open{font-size:11px;padding:3px 7px;min-height:30px}'
  + '#opf-page-atelier .atl-item-meta{font-size:10.5px;color:rgba(255,200,208,.5)}'
  + '#opf-page-atelier .atl-empty{font-size:11.5px;color:rgba(255,200,208,.45);padding:6px 9px}'
  + '#opf-page-atelier textarea.opf-char-input{width:100%}'
  + '#opf-page-atelier .opf-box{white-space:pre-wrap;word-break:break-word}'
  // 交火分析提示条：点按钮没反应时，原因要写在页面上、看得见（不只是飘一下就走的 toast）
  + '#opf-page-atelier .atl-cross-note{font-size:11.5px;line-height:1.6;padding:6px 9px;border-radius:8px;border:1px solid transparent;color:rgba(255,205,212,.72);background:rgba(255,235,238,.04)}'
  + '#opf-page-atelier .atl-cross-note.ok{color:#cdf2d4;border-color:rgba(90,200,130,.34);background:rgba(70,190,120,.08)}'
  + '#opf-page-atelier .atl-cross-note.warn{color:#ffd0d6;border-color:rgba(255,122,138,.42);background:rgba(255,77,94,.10)}'
  + '@keyframes atlBlink{0%,100%{outline-color:rgba(255,150,165,0)}50%{outline-color:rgba(255,150,165,.95)}}'
  + '#opf-page-atelier .atl-item.flash{outline:2px solid rgba(255,150,165,0);outline-offset:-2px;animation:atlBlink 1.1s ease-out 2}'
  + '#opf-page-atelier .opf-btn.atl-danger{background:rgba(255,77,94,.22);border-color:rgba(255,122,138,.6);color:#ffe3e7}'
  // 司书插话：始弦的台词，视觉上比机械提示更"有人味"，出现时机只限事后与空态
  + '#opf-page-atelier #opf-atl-sx{border:1px solid rgba(255,180,120,.3);border-left:3px solid rgba(255,170,110,.75);'
  + 'background:rgba(255,196,140,.07);color:#ffe6cf;font-size:12px;line-height:1.65;padding:7px 10px;border-radius:8px;margin:7px 0;white-space:pre-wrap;word-break:break-word}'
  + '@keyframes atlSay{0%{opacity:0;transform:translateY(-3px)}100%{opacity:1;transform:none}}'
  + '#opf-page-atelier #opf-atl-sx.open{animation:atlSay .25s ease-out}'
  + '#opf-page-atelier .atl-cross-note .atl-sx-line{display:block;margin-top:3px;color:#ffe6cf}' + '}';
var ATL_HTML = '<div class="opf-char-wrap">'
  + '<div class="opf-sec-label">✦ 造物工坊 · 单件生成 + 长期工作区</div>'
  + '<div class="opf-dim" id="opf-atl-hint">写需求选类型 → 生成 YAML → 自检 → 改进 → 存条目。</div>'

  + '<div class="opf-sec"><div class="opf-sec-label">① 需求与参考</div></div>'
  + '<div class="opf-step-ref-row">'
  + '<label class="opf-opt">类型<select id="opf-atl-kind" class="opf-ref-input"></select></label>'
  + '<label class="opf-opt">条目名<input id="opf-atl-name" class="opf-ref-input" placeholder="可留空，生成后自动填"></label>'
  + '</div>'
  + '<textarea id="opf-atl-req" class="opf-char-input" style="min-height:80px" placeholder="需求与想法（越具体越好）：例「给女主做一把冰系太刀，稀有品质，出手时能冻住对方一回合，代价是自身也吃一点寒意」"></textarea>'
  + '<textarea id="opf-atl-ref" class="opf-char-input" style="min-height:60px" placeholder="参考内容（可不填）：粘一段别处的格式/样例，模型只当格式参考，不会照抄内容"></textarea>'
  + '<div class="opf-char-tools">'
  + '<button type="button" class="opf-btn primary" id="opf-atl-gen" title="按需求造一件新的：这一下不会覆盖工作区里已有的条目">🎨 生成 YAML</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-new" title="清空编辑区、解除绑定，开始造下一件">🆕 开始下一个条目</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-ping" title="先确认酒馆的主 API 通不通，再去翻书">🩺 连通性自检</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-last" title="模型上一次原样返回的全文">📄 上次返回</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-kinds" title="各类的字段骨架与世界书档位速查">📐 字段骨架速查</button>'
  + '</div>'
  + '<div class="opf-dim" id="opf-atl-status">就绪</div>'
  + '<div id="opf-atl-sx" style="display:none">◇ 始弦：</div>'
  + '<pre id="opf-atl-lastraw" class="opf-box opf-char-report" style="display:none">尚未调用</pre>'
  + '<pre id="opf-atl-kindsbox" class="opf-box opf-char-report" style="display:none">尚未展开</pre>'

  + '<div class="opf-sec"><div class="opf-sec-label">② 本次产出（YAML 本体，可直接手改）</div></div>'
  + '<textarea id="opf-atl-out" class="opf-char-input" style="min-height:240px" placeholder="生成结果会出现在这里（只有 YAML 本体，不含代码块围栏）"></textarea>'
  + '<div class="opf-char-tools">'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-check">🔎 自检</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-undo">↩ 撤回上次改动</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-copy">⧉ 复制</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-download">💾 下载 .yaml</button>'
  + '<button type="button" class="opf-btn primary" id="opf-atl-save">📥 存成条目</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-savenew" style="display:none">＋ 存为新条目</button>'
  + '</div>'
  + '<div class="opf-dim" id="opf-atl-bind">（未绑定条目：当前产出还没存进工作区）</div>'
  + '<pre id="opf-atl-lint" class="opf-box opf-char-report">尚未自检</pre>'

  + '<div class="opf-sec"><div class="opf-sec-label">③ 改进（提要求 → AI 改 → 可撤回）</div></div>'
  + '<textarea id="opf-atl-dir" class="opf-char-input" style="min-height:60px" placeholder="例：品质降到优良；补一条反噬代价；标签加上「冰」；把它改成像勾选的那两件同一体系"></textarea>'
  + '<div class="opf-char-tools">'
  + '<button type="button" class="opf-btn primary" id="opf-atl-fix" title="只改你写到的部分，其余的逐字保留">✨ 按这条要求改进</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-sug" title="让始弦先给你几条可点的改进方向">💡 建议</button>'
  + '</div>'
  + '<div class="opf-step-ref" id="opf-atl-chips"></div>'

  + '<div class="opf-sec"><div class="opf-sec-label">④ 工作区（长期保存 · 勾选的条目会一起发给 AI）</div></div>'
  + '<div class="opf-step-ref-row">'
  + '<label class="opf-opt">存放工作区<select id="opf-atl-space" class="opf-ref-input"></select></label>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-newspace">＋ 新建工作区</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-regroup">⇅ 按类型归档</button>'
  + '</div>'
  + '<div class="opf-char-tools">'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-all">☑ 全选</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-none">☐ 全不选</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-export">⧉ 导出全部</button>'
  + '<label class="opf-btn ghost" style="margin:0">📥 导入<input type="file" id="opf-atl-import" accept=".json,.txt" style="display:none"></label>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-wipe">🗑 清空工作区</button>'
  + '</div>'
  + '<div class="opf-dim" id="opf-atl-ctxnote">联动上下文：未勾选任何条目（只发当前这一件）</div>'
  + '<div id="opf-atl-spaces"></div>'

  + '<div class="opf-sec"><div class="opf-sec-label">⑤ 交火分析（把勾选的条目放在一起查冲突）</div></div>'
  + '<div class="opf-step-ref-row">'
  + '<label class="opf-opt"><input type="checkbox" id="opf-atl-usewb"> 附世界书参考（② 页勾选）</label>'
  + '<button type="button" class="opf-btn primary" id="opf-atl-cross" title="至少勾 2 条才能对照；跑起来后这个按钮变成「终止等待」">🔥 交火分析</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-crosstodir">📋 报告填进改进框</button>'
  + '<button type="button" class="opf-btn ghost" id="opf-atl-crosscopy">⧉ 复制报告</button>'
  + '</div>'
  + '<div id="opf-atl-crossnote" class="atl-cross-note">交火分析：先在工作区里勾上要对照的条目（至少 2 条），再点上面的按钮。过程中会显示已用时间，模型返回前页面看起来是静止的。</div>'
  + '<pre id="opf-atl-crossout" class="opf-box opf-char-report">尚未分析</pre>'
  + '</div>';

// ============================================================================
// 存储层：IndexedDB（首选）→ localStorage（退化）→ 内存（再退化）
// 三条路径共用同一组函数，页面代码不需要知道当前用的是哪条。
// ============================================================================
var ATL_STORES = ['spaces', 'items', 'meta'];
var ATL_MEM = { spaces: {}, items: {}, meta: {} };
var atlStoreMode = '';           // '' 未探测 | 'idb' | 'mem'
function atlDb() {
  return new Promise(function (resolve, reject) {
    try {
      if (typeof indexedDB === 'undefined') { reject(new Error('当前环境不支持 IndexedDB')); return; }
      var req = indexedDB.open(ATL_DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        ATL_STORES.forEach(function (s) { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' }); });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB 打开失败')); };
    } catch (e) { reject(e); }
  });
}
function atlTx(store, mode, fn) {
  return atlDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(store, mode);
      var os = tx.objectStore(store);
      var out = fn(os);
      tx.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error); };
    });
  });
}
// 旧兜底镜像只读加载：浏览器禁用 IDB 时，它是老用户唯一还能看到的作品来源。
function atlMemLoad() {
  var c = lsGet(LS_ATL_MIRROR_KEY);
  if (c && typeof c === 'object') {
    ATL_STORES.forEach(function (s) { ATL_MEM[s] = (c[s] && typeof c === 'object') ? c[s] : {}; });
  }
}
// P1-⑤ Commit ③：降级路径不再静默写 localStorage 镜像（旧版这里会把 1MB 级工作区塞回 LS，
// 和白拿的大键抢配额，还让用户以为「已经存好了」）。内存态照常可用，但必须显式告知会丢。
var __atlMemWarned = false;
function atlMemSave() {
  if (__atlMemWarned) return;
  __atlMemWarned = true;
  opfLog('[atelier] IndexedDB 不可用，工作区只保存在内存中（不再改写 localStorage 镜像）');
  toast('造物工坊：浏览器用不了 IndexedDB，这次的工作区只保存在本页内存里，关掉页面就会丢。改完请点「⧉ 导出全部」备份（旧版本地备份键不会被改写，里面的内容也还在）。', 'error');
}

// ---------------- 旧镜像结算（P1-⑤ Commit ③） ----------------
// 结果：none（没有旧键）｜dropped-empty｜dropped-redundant｜rescued｜
//       dropped-empty｜dropped-redundant｜rescued｜merged｜
//       kept-no-idb｜kept-corrupt｜kept-conflict｜kept-failed（后四种都是「保留旧键」）
// 铁律：只有「镜像里的每一条都能在数据库里找到完全一致的对应记录」时才允许删旧键。
// 数据库里有数据本身不能证明镜像冗余——旧版只在 IDB 不可用时写镜像，那些作品可能从没进过库；
// 而且 atlLoad 会顺手建「未归档」默认工作区，让数据库看起来「永不为空」。
var __atlMirrorTask = null;
var __atlMirrorSettled = '';
function atlMirrorRaw() {
  try { return (typeof localStorage !== 'undefined') ? localStorage.getItem(LS_ATL_MIRROR_KEY) : null; }
  catch (e) { opfErr('atlMirrorRaw', e); return null; }
}
function atlMirrorDrop() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(LS_ATL_MIRROR_KEY); return true; }
  catch (e) { opfErr('atlMirrorDrop', e); return false; }
}
function atlMirrorRecs(container, store) {
  var o = container && container[store];
  if (!o || typeof o !== 'object') return [];
  return Object.keys(o).filter(function (k) { return o[k] && typeof o[k] === 'object'; }).map(function (k) { return o[k]; });
}
var ATL_MIRROR_SP_FIELDS = ['name', 'order', 'open', 'createdAt'];
var ATL_MIRROR_IT_FIELDS = ['name', 'yaml', 'spaceId', 'kind', 'sel', 'createdAt', 'updatedAt'];
function atlMirrorById(rows) {
  var m = {};
  (rows || []).forEach(function (r) { if (r && r.id) m[r.id] = r; });
  return m;
}
function atlMirrorEqual(a, b, fields) {
  if (!a || !b) return false;
  return fields.every(function (f) { return a[f] === b[f]; });
}
// 逐条比对镜像与数据库：
//   addSp/addIt —— 镜像里有、数据库里没有的记录（要补写；与数据库已有多少数据无关）
//   conflict    —— 同 id 但内容不同（不覆盖数据库、也不删备份，交给用户自己处理）
function atlMirrorDiff(mSp, mIt, idbSp, idbIt) {
  var spById = atlMirrorById(idbSp), itById = atlMirrorById(idbIt);
  var out = { addSp: [], addIt: [], conflict: 0 };
  mSp.forEach(function (r) {
    var b = spById[r.id];
    if (!b) out.addSp.push(r);
    else if (!atlMirrorEqual(r, b, ATL_MIRROR_SP_FIELDS)) out.conflict++;
  });
  mIt.forEach(function (r) {
    var b = itById[r.id];
    if (!b) out.addIt.push(r);
    else if (!atlMirrorEqual(r, b, ATL_MIRROR_IT_FIELDS)) out.conflict++;
  });
  return out;
}
async function atlMirrorSettleRun() {
  var raw = atlMirrorRaw();
  if (!raw) { __atlMirrorSettled = 'none'; return 'none'; }
  var mirror = null;
  try { mirror = JSON.parse(raw); } catch (e) { mirror = null; }
  if (!mirror || typeof mirror !== 'object') {
    // 旧数据本身读不出来：保留，不猜、不删
    __atlMirrorSettled = 'kept-corrupt';
    opfLog('[atelier] 旧本地备份键无法解析，已原样保留');
    toast('造物工坊：发现一份读不出来的旧本地备份（' + LS_ATL_MIRROR_KEY + '），已原样保留、不会删除。', 'warning');
    return 'kept-corrupt';
  }
  var mSp = atlMirrorRecs(mirror, 'spaces');
  var mIt = atlMirrorRecs(mirror, 'items');
  if (!mSp.length && !mIt.length) {
    atlMirrorDrop();
    __atlMirrorSettled = 'dropped-empty';
    opfLog('[atelier] 旧本地备份是空的，已移除释放空间');
    return 'dropped-empty';
  }
  var idbSp = [], idbIt = [];
  try { idbSp = await atlStoreAll('spaces'); idbIt = await atlStoreAll('items'); }
  catch (e) { idbSp = []; idbIt = []; }
  if (atlStoreMode !== 'idb') {
    // 降级：没法迁，也不能删——留给 atlMemLoad 当只读来源，页面会提示导出
    __atlMirrorSettled = 'kept-no-idb';
    opfLog('[atelier] IndexedDB 不可用，旧本地备份保留（只读，不再改写）');
    return 'kept-no-idb';
  }
  // 数据库里已有数据也**不能**直接当冗余删：旧版只在 IDB 不可用时写镜像，那些作品可能从没
  // 进过库；而 atlLoad 会顺手建「未归档」默认工作区，让数据库看起来「永不为空」。
  // 所以一律逐条比对（atlMirrorDiff），只补缺、不覆盖、冲突就留备份。
  var diff = atlMirrorDiff(mSp, mIt, idbSp, idbIt);
  if (diff.conflict) {
    __atlMirrorSettled = 'kept-conflict';
    opfLog('[atelier] 旧本地备份与数据库有 ' + diff.conflict + ' 条同 id 但内容不同，备份已保留');
    toast('造物工坊：旧版本地备份里有和当前工作区对不上的条目（可能来自不同时期），备份已原样保留在浏览器本地（openingPresetForge_atelierdraft_v1_store）、不覆盖也不删除。要核对的话先「⧉ 导出全部」导出当前工作区再对照。', 'warning');
    return 'kept-conflict';
  }
  var hadData = idbIt.length > 0 || idbSp.some(function (s) { return s && s.name && s.name !== ATL_SPACE_DEFAULT; });
  if (!diff.addSp.length && !diff.addIt.length) {
    // 镜像里的每一条数据库都有且一致 → 真·冗余，删掉释放配额
    if (!atlMirrorDrop()) {
      __atlMirrorSettled = 'kept-failed';
      toast('造物工坊：旧版备份确认是冗余副本，但清理旧键失败（不影响数据，下次启动会再试）。', 'warning');
      return 'kept-failed';
    }
    __atlMirrorSettled = 'dropped-redundant';
    opfLog('[atelier] 旧本地备份已冗余（每条都在数据库里且一致），已移除释放约 ' + Math.round(raw.length / 1024) + 'KB');
    return 'dropped-redundant';
  }
  // 有缺的：先把缺的补进数据库（同 id 写入是幂等的），全部读回校验一致后才删旧键。
  // 中途失败就保留旧键——下次启动会用同一套比对继续补，绝不会因为「数据库里已经写进去一半」
  // 就把剩下没迁的那些判成冗余删掉。
  try {
    var i;
    for (i = 0; i < diff.addSp.length; i++) await atlStorePut('spaces', diff.addSp[i]);
    for (i = 0; i < diff.addIt.length; i++) await atlStorePut('items', diff.addIt[i]);
    if (atlStoreMode !== 'idb') throw new Error('写入过程中退化为内存态，无法确认落库');
    var backSp = atlMirrorById(await atlStoreAll('spaces'));
    var backIt = atlMirrorById(await atlStoreAll('items'));
    // 读回也必须真的读自数据库：atlStoreAll 读失败会退化 mem 并拿镜像自己兜底，
    // 那样「校验通过」只是自证——这里再复检一次 mode，退化就保留旧键。
    if (atlStoreMode !== 'idb') throw new Error('读回时退化为内存态，无法确认落库');
    var missing = 0;
    mSp.forEach(function (r) { if (!atlMirrorEqual(r, backSp[r.id], ATL_MIRROR_SP_FIELDS)) missing++; });
    mIt.forEach(function (r) { if (!atlMirrorEqual(r, backIt[r.id], ATL_MIRROR_IT_FIELDS)) missing++; });
    if (missing) throw new Error('读回校验：还有 ' + missing + ' 条没写稳');
    if (!atlMirrorDrop()) {
      __atlMirrorSettled = 'kept-failed';
      opfLog('[atelier] 旧本地备份内容已全部迁入，但旧键删除失败（下次会重试）');
      toast('造物工坊：旧版备份内容已全部并入工作区，但清理旧备份键失败（不影响数据，下次启动会再试）。', 'warning');
      return 'kept-failed';
    }
    __atlMirrorSettled = hadData ? 'merged' : 'rescued';
    opfLog('[atelier] 旧本地备份已并入数据库：补 ' + diff.addSp.length + ' 个工作区 / ' + diff.addIt.length + ' 个条目，旧键已删除');
    toast('造物工坊：已把旧版存在本地备份里的 ' + diff.addIt.length + ' 个条目'
      + (hadData ? '并入' : '迁回') + '工作区（已读回校验确认写入成功）。', 'success');
    return __atlMirrorSettled;
  } catch (e) {
    opfErr('[atelier] 旧本地备份迁移失败，保留旧键', e);
    __atlMirrorSettled = 'kept-failed';
    toast('造物工坊：发现旧版本地备份，但这次没能全部写进数据库，旧备份已原样保留（不会丢）。可以稍后重开页面再试，或先点「⧉ 导出全部」备份现有内容。', 'error');
    return 'kept-failed';
  }
}
// 结算只做一次；boot 与首次打开 ⑧ 页共用同一个 promise（谁先到谁跑）
async function atlMirrorSettle() {
  if (__atlMirrorTask) return __atlMirrorTask;
  __atlMirrorTask = atlMirrorSettleRun().catch(function (e) {
    opfErr('atlMirrorSettle', e);
    __atlMirrorSettled = 'kept-failed';
    return 'kept-failed';
  });
  return __atlMirrorTask;
}
// 首次调用时探测一次：IndexedDB 用不了就整体退化为内存（仍会尽力写 localStorage）
async function atlStoreAll(store) {
  if (atlStoreMode !== 'mem') {
    try {
      var rows = await atlTx(store, 'readonly', function (os) { return os.getAll(); });
      atlStoreMode = 'idb';
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      atlStoreMode = 'mem';
      atlMemLoad();
      opfLog('[atelier] IndexedDB 不可用，已退化为本地缓存：' + (e && e.message ? e.message : e));
    }
  }
  return Object.keys(ATL_MEM[store] || {}).map(function (k) { return ATL_MEM[store][k]; });
}
async function atlStorePut(store, rec) {
  if (atlStoreMode !== 'mem') {
    try { await atlTx(store, 'readwrite', function (os) { os.put(rec); return { result: rec }; }); atlStoreMode = 'idb'; return true; }
    catch (e) { atlStoreMode = 'mem'; atlMemLoad(); opfLog('[atelier] 写入退化为本地缓存：' + (e && e.message ? e.message : e)); }
  }
  ATL_MEM[store][rec.id] = rec; atlMemSave(); return true;
}
async function atlStoreDel(store, id) {
  if (atlStoreMode !== 'mem') {
    try { await atlTx(store, 'readwrite', function (os) { os.delete(id); return { result: true }; }); return true; }
    catch (e) { atlStoreMode = 'mem'; atlMemLoad(); }
  }
  delete ATL_MEM[store][id]; atlMemSave(); return true;
}
async function atlStoreClear(store) {
  if (atlStoreMode !== 'mem') {
    try { await atlTx(store, 'readwrite', function (os) { os.clear(); return { result: true }; }); return true; }
    catch (e) { atlStoreMode = 'mem'; atlMemLoad(); }
  }
  ATL_MEM[store] = {}; atlMemSave(); return true;
}

// ---------- 状态与初始化 ----------
// 取元素统一走这里：在没有 DOM 的环境（离线验收/脚本复用）里返回 null，不抛异常
function atlEl(id) { return (typeof document !== 'undefined' && document) ? document.getElementById(id) : null; }
function atlUuid() {
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'axxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
function atlInit() {
  if (!ST.atl) {
    ST.atl = {
      spaces: [], items: [], meta: { activeItemId: '', usewb: false, lastRaw: '', report: '' },
      buf: { itemId: '', kind: 'skill', name: '', req: '', ref: '', yaml: '', dir: '' },
      hist: [], loaded: false, loading: false, storeMode: ''
    };
  }
  return ST.atl;
}
async function atlLoad() {
  var A = atlInit();
  if (A.loading) return A;
  A.loading = true;
  try {
    // P1-⑤ Commit ③：先结算旧版 localStorage 镜像（抢救 / 清冗余），再读工作区本体。
    // 失败只会保留旧键，不阻塞页面加载。
    try { await atlMirrorSettle(); } catch (e) { opfErr('atlLoad mirrorSettle', e); }
    var sp = await atlStoreAll('spaces');
    var it = await atlStoreAll('items');
    var mt = await atlStoreAll('meta');
    A.spaces = sp.filter(function (x) { return x && x.id; }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    A.items = it.filter(function (x) { return x && x.id; }).sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    var m = mt.filter(function (x) { return x && x.id === 'ui'; })[0];
    if (m) A.meta = Object.assign({}, A.meta, { activeItemId: m.activeItemId || '', usewb: !!m.usewb, lastRaw: m.lastRaw || '', report: m.report || '' });
    if (!A.spaces.length) {
      var s0 = { id: atlUuid(), name: ATL_SPACE_DEFAULT, open: true, order: 0, createdAt: Date.now() };
      A.spaces.push(s0);
      await atlStorePut('spaces', s0);
    }
    A.loaded = true;
    A.storeMode = atlStoreMode;
  } catch (e) {
    opfErr('atlLoad', e);
    toast('工作区读取失败：' + (e && e.message ? e.message : e), 'error');
  } finally {
    A.loading = false;
  }
  return A;
}
function atlDraftSave() {
  var A = atlInit();
  if (atlDraftSave._t) clearTimeout(atlDraftSave._t);
  atlDraftSave._t = setTimeout(function () {
    lsSet(LS_ATL_KEY, { buf: A.buf, meta: { activeItemId: A.meta.activeItemId, usewb: A.meta.usewb } });
  }, 400);
}
function atlDraftRestore() {
  var A = atlInit();
  var c = lsGet(LS_ATL_KEY);
  if (c && c.buf && typeof c.buf === 'object') {
    ['itemId', 'kind', 'name', 'req', 'ref', 'yaml', 'dir'].forEach(function (k) { if (typeof c.buf[k] === 'string') A.buf[k] = c.buf[k]; });
  }
  if (c && c.meta && typeof c.meta === 'object') {
    if (c.meta.activeItemId) A.meta.activeItemId = c.meta.activeItemId;
    if (c.meta.usewb) A.meta.usewb = true;
  }
}
async function atlSaveMeta() {
  var A = atlInit();
  await atlStorePut('meta', { id: 'ui', activeItemId: A.meta.activeItemId || '', usewb: !!A.meta.usewb, lastRaw: String(A.meta.lastRaw || '').slice(0, 20000), report: String(A.meta.report || '').slice(0, 20000) });
}

// ---------- 条目 / 工作区 CRUD ----------
function atlSpace(id) { var A = atlInit(); return A.spaces.filter(function (s) { return s.id === id; })[0] || null; }
function atlItem(id) { var A = atlInit(); return A.items.filter(function (x) { return x.id === id; })[0] || null; }
function atlItemsOf(spaceId) { var A = atlInit(); return A.items.filter(function (x) { return x.spaceId === spaceId; }); }
function atlSelected() { return atlInit().items.filter(function (x) { return x.sel; }); }
function atlEnsureSpace(name) {
  var A = atlInit();
  var nm = String(name || ATL_SPACE_DEFAULT).trim() || ATL_SPACE_DEFAULT;
  var hit = A.spaces.filter(function (s) { return s.name === nm; })[0];
  if (hit) return hit;
  var s = { id: atlUuid(), name: nm, open: true, order: A.spaces.length, createdAt: Date.now() };
  A.spaces.push(s);
  atlStorePut('spaces', s);
  return s;
}
async function atlPutItem(it) {
  var A = atlInit();
  it.updatedAt = Date.now();
  var i = A.items.map(function (x) { return x.id; }).indexOf(it.id);
  if (i >= 0) A.items[i] = it; else A.items.push(it);
  await atlStorePut('items', it);
  atlDraftSave();
  return it;
}
async function atlDropItem(id) {
  var A = atlInit();
  A.items = A.items.filter(function (x) { return x.id !== id; });
  if (A.buf.itemId === id) { A.buf.itemId = ''; A.meta.activeItemId = ''; }
  await atlStoreDel('items', id);
  await atlSaveMeta();
}
// ---------- 绑定语义（这一条最容易出事，单独讲清楚）----------
// buf.itemId 非空 = 编辑区绑着工作区里某一条，此时「💾 更新」会覆盖它。
// 规则：只有「打开条目」与「刚存成条目」会建立绑定；「🎨 生成」「🆕 开始下一个条目」一律解除绑定——
// 否则接着造下一件时点保存，会把上一件静默覆盖（v1.16.0 实测问题）。
function atlBoundItem() {
  var A = atlInit();
  return A.buf.itemId ? atlItem(A.buf.itemId) : null;
}
// mode='keep' 保留编辑区内容（生成用）；'reset' 清空需求/参考/产出（新条目用，调用方先入撤回栈）
function atlStartNewBuffer(mode) {
  var A = atlInit();
  var was = atlBoundItem();
  A.buf.itemId = '';
  A.meta.activeItemId = '';
  A.buf.name = '';
  A.buf.dir = '';
  if (mode === 'reset') { A.buf.req = ''; A.buf.ref = ''; A.buf.yaml = ''; }
  atlSaveMeta();
  return was;
}
function atlSyncSaveButtons() {
  var it = atlBoundItem();
  var save = atlEl('opf-atl-save');
  if (save) {
    save.textContent = it ? ('💾 更新「' + (it.name || '未命名') + '」') : '📥 存成条目';
    save.title = it ? '覆盖工作区里的这一条（旧版会留在行内「↩ 回退」里）' : '把当前产出存成工作区里的新条目';
  }
  var sn = atlEl('opf-atl-savenew');
  if (sn) sn.style.display = it ? '' : 'none';
  var hint = atlEl('opf-atl-bind');
  if (hint) {
    if (it) {
      var sp = atlSpace(it.spaceId);
      hint.textContent = '✎ 正在编辑条目「' + (it.name || '未命名') + '」' + (sp ? '（工作区：' + sp.name + '）' : '')
        + '——「💾 更新」会覆盖它，要另存一份请点「＋ 存为新条目」。'
        + '要做下一件东西：点上面的「🆕 开始下一个条目」，或直接改需求再点「🎨 生成 YAML」（生成会自动另起一条）';
    } else {
      hint.textContent = '（未绑定条目：当前产出还没存进工作区，点「📥 存成条目」会新建一条；刚存过的那条不会被改动）';
    }
  }
}
// 存成条目：绑着某条就更新它，否则新建（forceNew=true 或没绑定＝新建）
async function atlSaveAsItem(spaceId, forceNew) {
  var A = atlInit();
  var yaml = String(A.buf.yaml || '').trim();
  if (!yaml) { toast('产出还是空的：先点「🎨 生成 YAML」或手写一点内容', 'warning'); return null; }
  var kind = atlKind(A.buf.kind);
  var name = String(A.buf.name || '').trim() || atlGuessName(yaml) || ('未命名' + kind.label);
  var target = (!forceNew && A.buf.itemId) ? atlItem(A.buf.itemId) : null;
  if (target) {
    var upd = Object.assign({}, target, { name: name, kind: A.buf.kind, req: A.buf.req, ref: A.buf.ref, yaml: yaml, prev: target.yaml || '', prevAt: Date.now() });
    await atlPutItem(upd);
    A.buf.name = name;
    var ni0 = atlEl('opf-atl-name'); if (ni0) ni0.value = name;
    toast('已更新条目「' + name + '」（旧版留在行内「↩ 回退」里）', 'success');
    atlRender();
    return upd;
  }
  var sel = atlEl('opf-atl-space');
  var space = (spaceId && atlSpace(spaceId)) || atlSpace(sel && sel.value) || atlEnsureSpace(ATL_SPACE_DEFAULT);
  var it = {
    id: atlUuid(), spaceId: space.id, name: name, kind: A.buf.kind, req: A.buf.req, ref: A.buf.ref, yaml: yaml,
    sel: true, createdAt: Date.now(), updatedAt: Date.now(), prev: ''
  };
  await atlPutItem(it);
  A.buf.itemId = it.id;                 // 刚存完仍绑着它：再点一次＝更新，不会存出重复条目
  A.buf.name = name;
  A.meta.activeItemId = it.id;
  var ni = atlEl('opf-atl-name'); if (ni) ni.value = name;
  await atlSaveMeta();
  toast('已新建条目「' + name + '」到工作区「' + space.name + '」（默认勾选）。接着点「🎨 生成 YAML」会自动开始新的一条，不会覆盖它', 'success');
  atlRender();
  return it;
}
function atlGuessName(yaml) {
  var m = String(yaml || '').match(/^\s*名称\s*:\s*(.+)$/m);
  if (!m) return '';
  return m[1].replace(/^["']|["']$/g, '').trim().slice(0, 40);
}

// ============================================================================// YAML 工具、脚本自检、提示词组装与「动作」已拆到 80a-atelier-gen.js。
