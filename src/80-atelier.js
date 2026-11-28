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

// ============================================================================
// YAML 工具：抽正文 + 脚本自检（不依赖任何 YAML 库）
// ============================================================================
function atlExtractYaml(text) {
  var t = String(text || '');
  var F = fence();
  var i = t.indexOf(F + 'yaml');
  if (i < 0) i = t.indexOf(F + 'yml');
  if (i < 0) i = t.indexOf(F);
  if (i >= 0) {
    var s = t.indexOf('\n', i);
    var e = t.indexOf(F, s + 1);
    t = s >= 0 ? (e > s ? t.slice(s + 1, e) : t.slice(s + 1)) : t;
  }
  return t.replace(/^\s*(?:yaml|yml)\s*\n/i, '').replace(/^\n+/, '').replace(/\s+$/, '');
}
// 逐行扫描：缩进栈 + 键值行统计
function atlYamlScan(text) {
  var lines = String(text || '').split(/\r?\n/);
  var rows = [], topKeys = [], stack = [];
  for (var i = 0; i < lines.length; i++) {
    var raw = lines[i];
    if (!raw.trim()) { rows.push({ n: i + 1, raw: raw, kind: 'blank' }); continue; }
    var ind = (raw.match(/^ */) || [''])[0].length;
    var body = raw.slice(ind);
    var kind = 'kv';
    if (/^#/.test(body)) kind = 'comment';
    else if (/^-\s/.test(body) || body === '-') kind = 'dash';
    else if (!/^[^:]+:(\s|$)/.test(body)) kind = 'plain';
    var key = '';
    if (kind === 'kv') key = body.slice(0, body.indexOf(':')).trim();
    else if (kind === 'dash' && /^-\s+[^:]+:(\s|$)/.test(body)) key = body.replace(/^-\s+/, '').split(':')[0].trim();
    rows.push({ n: i + 1, raw: raw, ind: ind, body: body, kind: kind, key: key });
    if (kind === 'comment' || kind === 'blank') continue;
    while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop();
    if (kind === 'kv' && key && ind === 0) topKeys.push(key);
    stack.push({ ind: ind, key: key, n: i + 1 });
  }
  return { rows: rows, topKeys: topKeys };
}
// 自检：返回 { stats, issues }，issues[].level = 'error' | 'warn'
function atlYamlLint(text, kindId) {
  var t = String(text || '');
  var kind = atlKind(kindId);
  var issues = [];
  var lines = t.split(/\r?\n/);
  var nonEmpty = lines.filter(function (l) { return l.trim() && !/^\s*#/.test(l); });
  var chars = t.length;
  if (!t.trim()) return { stats: { lines: 0, chars: 0, fields: 0 }, issues: [{ level: 'error', msg: '产出是空的：先点「🎨 生成 YAML」' }] };
  if (/\t/.test(t)) issues.push({ level: 'error', msg: '含 Tab 字符：YAML 不允许用 Tab 缩进（请全部改成空格）' });
  if (/^\s*---\s*$/m.test(t) || /^\s*\.\.\.\s*$/m.test(t)) issues.push({ level: 'warn', msg: '出现 YAML 文档分隔符（--- / ...）：单件条目不需要，部分解析器会把它当成第二份文档' });
  // 全角冒号当分隔符（中文输入法最常见的坑）
  lines.forEach(function (l, i) {
    if (/^\s*#/.test(l)) return;
    var body = l.replace(/^\s*-\s*/, '');
    if (body.indexOf(':') >= 0) return;
    if (/^[^\s:：][^:：]{0,30}：/.test(body)) issues.push({ level: 'error', msg: '第 ' + (i + 1) + ' 行用了全角冒号「：」当键分隔符：YAML 只认半角「: 」（值里用全角冒号没问题）' });
  });
  // 缩进与引号
  lines.forEach(function (l, i) {
    if (!l.trim()) return;
    var ind = (l.match(/^ */) || [''])[0].length;
    if (ind % 2 !== 0) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行缩进是 ' + ind + ' 个空格：建议保持 2 的倍数' });
    var q1 = (l.match(/"/g) || []).length, q2 = (l.match(/'/g) || []).length;
    if (q1 % 2 !== 0 || q2 % 2 !== 0) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行引号没有配对（" ' + q1 + ' 个 / \' ' + q2 + ' 个）' });
    var o1 = (l.match(/\[/g) || []).length, c1 = (l.match(/\]/g) || []).length;
    if (o1 !== c1) issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行方括号不配对（[ ' + o1 + ' / ] ' + c1 + '）' });
  });
  // 冒号后面没空格：YAML 要求 `键: 值`；`范围:4` 这种写法容易被解析成嵌套映射（值里带冒号请加引号）
  lines.forEach(function (l, i) {
    if (!l.trim() || /^\s*#/.test(l)) return;
    var mm = l.match(/^(\s*)(?:-\s*)?([\u4e00-\u9fa5\w][^:\s]*):(\S.*)$/);
    if (!mm) return;
    if (/^\/\//.test(mm[3])) return;                      // URL 之类：https://…
    if (mm[3].indexOf('"') === 0 || mm[3].indexOf("'") === 0) return;
    issues.push({ level: 'warn', msg: '第 ' + (i + 1) + ' 行冒号后面没有空格（' + mm[2] + ':' + mm[3].slice(0, 12) + '）：YAML 要写 `键: 值`；值里带冒号请加引号，如 `- "范围:4"`' });
  });
  // 重复键 / 空值 / 占位符
  // 注意作用域：列表项（`- 效果名: …`）各自是一次独立的映射，同名键在不同项里不算重复，
  // 所以只对普通键行去重，作用域取「最近一个祖先列表项的行号」。
  var scan = atlYamlScan(t);
  var seen = {}, dup = [], dashStack = [];
  scan.rows.forEach(function (r) {
    if (r.kind === 'comment' || r.kind === 'blank') return;
    while (dashStack.length && (r.ind || 0) <= dashStack[dashStack.length - 1].ind) dashStack.pop();
    var scope = dashStack.length ? dashStack[dashStack.length - 1].n : 0;
    if (r.kind === 'dash') { dashStack.push({ ind: r.ind || 0, n: r.n }); return; }
    if (r.kind !== 'kv' || !r.key) return;
    var k = scope + '|' + r.ind + '|' + r.key;
    if (seen[k]) dup.push(r.key + '（第 ' + seen[k] + ' 行与第 ' + r.n + ' 行）'); else seen[k] = r.n;
  });
  if (dup.length) issues.push({ level: 'warn', msg: '同一层级出现重复键：' + dup.slice(0, 4).join('、') + '（后者会覆盖前者）' });
  // 空值：只有「后面没有更深一层的内容」时才算没填（`标签:` 后跟列表是正常写法）
  var ph = [];
  scan.rows.forEach(function (r, idx) {
    if (r.kind === 'comment' || r.kind === 'blank') return;
    if (/\{[^}]*\}|<[^>]{1,20}>|\bTODO\b|\bXXX\b|待定|待填/.test(r.raw)) { ph.push(r.n); return; }
    var empty = /^[^:#]+:\s*$/.test(r.body) || /^-\s*$/.test(r.body) || /^-\s*[^:]+:\s*$/.test(r.body);
    if (!empty) return;
    var hasChild = false;
    for (var k2 = idx + 1; k2 < scan.rows.length; k2++) {
      var nx = scan.rows[k2];
      if (nx.kind === 'blank' || nx.kind === 'comment') continue;
      if ((nx.ind || 0) > (r.ind || 0)) hasChild = true;
      break;
    }
    if (!hasChild) ph.push(r.n);
  });
  if (ph.length) issues.push({ level: 'warn', msg: '有 ' + ph.length + ' 处空值或占位符没填（第 ' + ph.slice(0, 6).join('、') + ' 行）：确认不是漏写或忘替换' });
  // 骨架字段缺失（技能另判：只有主动技需要「消耗」，被动技本来就没有这一行）
  var needFields = (kind.fields || []).slice();
  if (kind.id === 'skill') {
    // 技能：类型必须真的填成 主动 / 被动 之一（写「主动/被动」等于占位没换掉）
    var tv = String((t.match(/类型[ \t]*[:：][ \t]*([^\n]*)/) || [])[1] || '').trim();
    if (!/主动|被动|攻击技|动作技/.test(tv) || /[\/／]/.test(tv)) {
      issues.push({ level: 'warn', msg: '「类型」这一行要填「主动」或「被动」（被动技不写消耗与威力）' });
    }
    if (atlSkillIsPassive(t)) needFields = needFields.filter(function (f) { return f !== '消耗'; });
  }
  var missing = needFields.filter(function (f) { return !new RegExp('^\\s*(?:-\\s*)?' + f + '\\s*:', 'm').test(t); });
  if (missing.length) issues.push({ level: 'warn', msg: '缺「' + kind.label + '」骨架字段：' + missing.join('、') + '（可以增补字段，但骨架字段不该少）' });
  // 技能专属：品质 ↔ 消耗 ↔ 威力 三挡核对。这一层是**本地脚本算的**，不发提示词——
  // 发给模型的规则会被它当成跟用户平级的另一套权威，转头拿来反驳用户。
  if (kind.id === 'skill') {
    atlSkillQualityAudit(t).forEach(function (x) { issues.push(x); });
  }
  var errN = issues.filter(function (x) { return x.level === 'error'; }).length;
  return {
    stats: { lines: nonEmpty.length, chars: chars, fields: scan.topKeys.length, kind: kind.label, topKeys: scan.topKeys },
    issues: issues, ok: errN === 0
  };
}

// ============================================================================
// 提示词：联动上下文只含勾选条目；每条都带类型与名称，超限按整条丢弃并报告
// ============================================================================
function atlCtxBundle() {
  var picked = atlSelected();
  var parts = [], used = 0, dropped = [];
  picked.forEach(function (it) {
    var block = '【' + atlKind(it.kind).label + '·' + (it.name || '未命名') + '】\n' + String(it.yaml || '').trim();
    if (used + block.length > ATL_CTX_MAX) { dropped.push(it.name || '未命名'); return; }
    used += block.length;
    parts.push(block);
  });
  return { text: parts.join('\n\n'), count: parts.length, chars: used, dropped: dropped, total: picked.length };
}
function atlCtxBlock() {
  var b = atlCtxBundle();
  if (!b.count) return '';
  // 只说"这是参考"，不说"这是约束"：说成约束，模型就会拿它当依据去驳回用户。
  var L = ['[已经攒下的部件（{{user}}勾选的 ' + b.count + ' 条，' + b.chars + ' 字符，仅供参考）]'];
  if (b.dropped.length) L.push('（因上下文上限省略了 ' + b.dropped.length + ' 条：' + b.dropped.join('、') + '——如需一起参考，请减少勾选数量）');
  L.push(b.text);
  return L.join('\n');
}
// ============================================================================
// 司书在台前：始弦的台词统一放这里，别再散落各处硬写
// ----------------------------------------------------------------------------
// 分工写死，不许越界：
//   · 写知识的是 AI，播报与点评是始弦——她的台词不得编造世界规则，只解释已有结论；
//   · 机械提示（档位、条数、文件路径）保持事实口吻，她的语气只加在措辞层；
//   · 她的台词只出现在「事后」与「空态」，流程按钮文案保持简洁，不抢戏。
// 她的话以 ATL_NOTE_OPEN/CLOSE 包裹，产出框只取 yaml 代码块，所以她的话不会污染条目。
//
// ⚠ 人设与台词由 Gemini（agy-gemini-3.8-flash-low）依据原版预设逐字原文重写，
//   产出留在 tools/gemini-tasks/out1-人设.md / out2-讲话.md / out3-收尾与技能模板.md。
//   重写的要点：把「傲娇」收窄到只影响用词温度，行动上一律照办——原版人设里
//   「有点小小的傲娇」「说话直接、不绕弯子」正是模型学了之后拿去顶嘴的来源。
// ============================================================================
var ATL_NOTE_OPEN = '<<<SX';
var ATL_NOTE_CLOSE = 'SX>>>';
// ⑧ 页的始弦人设：唯一真源是 10-base.js 的 SX_PERSONA_ORIGINAL（原版预设人设原文，一字不改）。
// 人设只出现在**最终提示词的最头部**（sxHead 的第 0 段）。
var ATL_SX_VOICE = SX_PERSONA_ORIGINAL;
// 插件自己的提示文案。⚠ 这些**不是始弦的台词**：它们是脚本根据状态挑出来的固定句子，
// 出现在状态行 / 交火提示条 / 空态占位里，一律不挂人物标签。
// 她的那一格（#opf-atl-sx）只放 AI 按人设写出来的那一段（<<<SX…SX>>>），没有就留空。
var ATL_TIPS = {
  atelierIntro: '这里是造物工坊，单件产出、攒入工作区后可互相校对。',
  bootEmpty: '工作区暂无条目，先在左侧输入需求并点「生成 YAML」。',
  bootReady: '书库已就绪，勾选的条目会作为参考上下文，未勾选的不送出。',
  noSpace: '尚未建立工作区，请点「＋ 新建工作区」或直接「存成条目」。',
  spaceEmpty: '当前工作区内暂无条目，点「存成条目」即可将上方产出归档至此。',
  gen: '换一件东西来造。要接着改上面那件，就去「③ 改进」写要求。',
  poorPick: '当前未输入任何需求，也未载入参考条目，请在左侧填入要求后重试。',
  needReq: '需求栏为空，请在左侧写明具体需求，或从下方载入现成条目。',
  needDir: '改进要求为空，请在此处写明改动点，例如「品质提到传说，补齐对应消耗」。',
  needDirChip: '尚未选择改动方向，请从上方标签挑选一条，或在下方输入框手写具体要求。',
  beforeCall: '翻检馆藏中…',
  waiting: '校对条目中…',
  crossShort: '交火分析至少需要勾选两项，请在工作区勾选第二条条目。',
  crossNone: '未勾选任何条目，请在工作区勾选至少两条条目后再点分析。',
  crossWaiting: '多方比对中…',
  crossDone: '交火分析完成，条目间的数值与设定比对结果已列在下方。',
  crossAbort: '交火分析已终止。',
  crossFail: '交火分析执行失败，未生成有效报告，请稍后重试。',
  noYaml: '本次返回未解析出有效 YAML，可点「📄 上次返回」查看模型原始输出。',
  tooShort: '产出篇幅明显残缺，可点「重新生成」或保留原稿不覆盖。',
  lintOk: '格式校验通过，数值与结构均符合当前档位规则。',
  lintBad: '格式校验通过，但有条目提醒，细节已标在下方列表中。',
  lintBlock: '产出包含格式硬错误，已拦截写入，具体冲突项见下方标红列表。'
};
// 生成/改进/建议/交火都要求她最后出来说一段评价（包裹在 ATL_NOTE_OPEN…CLOSE 里）。
// 顺序是硬的：先把东西按用户要求完整生出来，评价只能是产出之后的附加说明。
// 人设本身在头部（sxHead 里的原文），这里只说"怎么用"——次序与禁令。
function atlSxNoteAsk(what) {
  var w = what || '这件条目';
  return '[收尾] 必须先输出完整且闭合的 ' + fence() + 'yaml 代码块。产出完成后，再在代码块外紧接一段用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹的始弦收尾评价（1~2 句）。评价按人设来写：'
    + '就以她的身份说说' + w + '本身（数值落在哪一档、哪一项是推断、哪里和世界书口径不一致），'
    + '不得推迟、削减或替代前文产出。严禁反问、质疑、说教或建议用户修改需求，严禁要求用户确认。'
    + '整段放在代码块之外。';
}
function atlSxNote(raw) {
  var m = String(raw || '').match(/<<<SX([\s\S]*?)SX>>>/);
  return m ? String(m[1]).trim() : '';
}
// 页头那句流程说明：插件文案，不是她的话
function atlRenderHint() {
  var h = atlEl('opf-atl-hint'); if (!h) return;
  h.textContent = ATL_TIPS.atelierIntro;
}
function atlRand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function atlSxBootNote() {
  var A = atlInit();
  var b = atlCtxBundle();
  if (!A.items.length) return ATL_TIPS.bootEmpty;
  if (!b.count) return '工作区里有 ' + A.items.length + ' 条部件；勾选后才会一起发给 AI。';
  return '工作区里有 ' + A.items.length + ' 条部件，本次带上 ' + b.count + ' 条。';
}
// ---------------- 自检结论：脚本算出来的机械文本，不挂人物标签 ----------------
function atlLintVerdict(r) {
  if (!r) return '';
  if (r.ok && !r.issues.length) return ATL_TIPS.lintOk;
  if (r.ok) return ATL_TIPS.lintBad;
  var n1 = r.issues.filter(function (x) { return x.level === 'error'; })[0];
  return ATL_TIPS.lintBlock + '（' + (n1 ? n1.msg.split('：')[0] : '有硬错误') + '）';
}
// 她的那一格：只放 AI 按人设写的那段。空＝隐藏（绝不用脚本的固定句子顶上）
function atlSxSay(note) {
  var box = atlEl('opf-atl-sx'); if (!box) return;
  var t = String(note || '').trim();
  box.textContent = t ? '◇ 始弦：' + t : '';
  box.style.display = t ? 'block' : 'none';
  if (t) { atlCls(box, 'remove', 'open'); atlCls(box, 'add', 'open'); }
}
function atlSxQuiet() { var box = atlEl('opf-atl-sx'); if (box) { box.textContent = ''; box.style.display = 'none'; } }
// 任务块（人设与头部四段走 sxHead()，不在这里拼）。
// 这里只发格式模板与机械输出要求：世界规则、档位条款一律不发——
// 那些东西会被模型当成跟你平级的另一套权威，回头拿它来反驳你。
// 唯一的例外是全局文风设置——它只规定叙述文字怎么写，不涉及立场。
function atlSystem(kindId, genOrFix) {
  var kind = atlKind(kindId);
  var L = [];
  L.push('[格式模板 · ' + kind.label + ']\n' + kind.yaml);
  if (kind.yamlAlt) L.push('[格式模板 · ' + (kind.altLabel || kind.label) + ']\n' + kind.yamlAlt);
  if (kind.notes && kind.notes.length) {
    L.push('[字段怎么填]\n' + kind.notes.map(function (n) { return '· ' + n; }).join('\n'));
  }
  L.push(ATL_OUTPUT_RULES);
  L.push(GLOBAL_STYLE_RULES);
  L.push(genOrFix === 'fix' ? ATL_FIX_TASK : ATL_GEN_TASK);
  L.push(atlSxNoteAsk());
  return macroFill(L.join('\n\n'));
}
// 生成/改进各一句功能刚需。原来这两句挂在 user 段里，但"本轮输入"该是用户写的内容，
// 所以归到任务侧（插在 sx_hubian 之后、用户输入之前）。
var ATL_GEN_TASK = '请按{{user}}写下的需求制作这件条目，只输出一个包含完整字段的 yaml 代码块。';
var ATL_FIX_TASK = '请按{{user}}的要求修改，要求删除的内容直接从结果中剔除，只输出修改后的完整 yaml 代码块。';
// 本页统一走这个：头部（人设原文＋启用的世界书＋sx_kanshu＋sx_hubian）
// ＋ 联动部件（排在启用的世界书条目之后）＋ 任务 ＋ 本轮输入
function atlMessages(task, user) {
  var ctx = atlCtxBundle();
  return sxMessages(task, user, ctx.count ? ctx.text : '');
}
// 只剩机械要求：怎么让产出能被程序解析。价值观、规则、档位一律不在这里出现。
var ATL_OUTPUT_RULES = [
  '【输出的样子】',
  '1. 只输出一个 ' + fence() + 'yaml 代码块。',
  '2. 键值用半角冒号加一个空格写（`名称: 霜罗`），缩进只用空格、每次 2 格。',
  '3. 值里带冒号的加引号，例如 `- "范围:4"`。'
].join('\n');
// 本轮输入＝用户写下的需求（参考内容一并在内）
function atlGenPrompt() {
  var A = atlInit();
  var kind = atlKind(A.buf.kind);
  var L = [];
  L.push('[本次要造的' + kind.noun + ']\n' + (String(A.buf.req || '').trim() || '（需求为空：按上面的格式模板造一件' + kind.label + '）'));
  if (String(A.buf.ref || '').trim()) L.push('[参考内容]\n' + String(A.buf.ref).trim());
  return macroFill(L.join('\n\n'));
}
// 本轮输入＝用户这次的改进要求（当前 YAML 一并在内）
function atlFixPrompt(dir) {
  var A = atlInit();
  var cur = String(A.buf.yaml || '').trim();
  var L = [];
  L.push('[用户要求]\n' + String(dir || '').trim());
  L.push('[当前 YAML（' + cur.length + ' 字符）]\n' + cur);
  return macroFill(L.join('\n\n'));
}
function atlSugPrompt() {
  var A = atlInit();
  var cur = String(A.buf.yaml || '').trim();
  var L = [];
  L.push('下面是一件' + atlKind(A.buf.kind).label + '的 YAML（' + cur.length + ' 字符，节选如下）。请给出 3~5 条具体的改进方向，每条一行、不超过 40 字，直接写怎么做（例如"把品质降到优良并补一条反噬代价"）。不要输出 YAML 本体，不要解释。');
  L.push(cur.slice(0, 2500));
  // 收尾评价（Gemini out3 · SUG_TAIL）
  L.push('[收尾] 建议列表输出完毕后，在末尾用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹始弦的 1 句评价，直接指出当前条目最值得调整的一处，不反问、不说教。');
  return macroFill(L.join('\n\n'));
}
function atlCrossPrompt(useWb) {
  var b = atlCtxBundle();
  var L = [];
  L.push('[待对照的部件（共 ' + b.count + ' 条，' + b.chars + ' 字符）]\n' + b.text);
  if (b.dropped.length) L.push('（因上下文上限省略了 ' + b.dropped.length + ' 条：' + b.dropped.join('、') + '）');
  if (useWb && ST.worldInfo) L.push('[世界书参考（② 页勾选，共 ' + ST.worldInfo.length + ' 字符）]\n' + ST.worldInfo);
  L.push('[输出] 按四段写：【严重冲突】/【口径不一致】/【重复或功能重叠】/【可选优化】；'
    + '每段内每条格式为「涉及条目 → 问题 → 建议」；某段没有问题的就写「无」。不要重抄 YAML，不要输出代码块。');
  // 收尾评价（Gemini out3 · CROSS_TAIL）
  L.push('[收尾] 交火报告输出完毕后，在末尾用 '
    + ATL_NOTE_OPEN + ' 与 ' + ATL_NOTE_CLOSE + ' 包裹始弦的 1~2 句评价，直接指出多件部件间最冲突或最该先动的一处，不反问、不说教。');
  return macroFill(L.join('\n\n'));
}

// ---------- 通用小工具 ----------
// 判定"这条要求本身就是要删 / 要缩"：命中时缩水保护放宽——否则模型乖乖删了反而会被拦下，
// 用户看到的是"它又没删掉"。词表里必须包含"删掉/去掉/取消/不要"这类口语说法。
function atlWantsShort(dir) {
  return /精简|简化|缩短|短一点|更短|压缩|删|去掉|去除|移除|减少|瘦身|太长|删除|删掉|删去|取消|不要|别要|合并重复|去掉重复|清掉|砍掉/.test(String(dir || ''));
}
function atlShrinkSuspect(before, after, dir) {
  var b = Number(before) || 0;
  return b >= 200 && (Number(after) || 0) < b * (atlWantsShort(dir) ? 0.45 : 0.7);
}
function atlPushHist(label) {
  var A = atlInit();
  A.hist.push({ at: Date.now(), label: label || '改动', yaml: String(A.buf.yaml || '') });
  if (A.hist.length > ATL_HIST_MAX) A.hist.shift();
}
function atlUndo() {
  var A = atlInit();
  var last = A.hist.pop();
  if (!last) { toast('没有可撤回的改动', 'warning'); return false; }
  A.buf.yaml = last.yaml;
  var out = atlEl('opf-atl-out'); if (out) out.value = last.yaml;
  toast('已撤回「' + last.label + '」（' + new Date(last.at).toLocaleTimeString() + '）', 'success');
  atlLintRun();
  atlDraftSave();
  return true;
}
function atlCopyText(txt, emptyMsg) { destCopyText(String(txt || ''), emptyMsg); }
function atlDownload(name, text) {
  try {
    var blob = new Blob([String(text || '')], { type: 'text/yaml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 0);
    toast('已下载 ' + name, 'success');
  } catch (e) { toast('下载失败：' + (e && e.message ? e.message : e), 'error'); }
}
function atlStat(s) { var e = atlEl('opf-atl-status'); if (e) e.textContent = s; }
// 确认框：没有 window 的环境（离线验收/脚本里）不抛异常。
// 默认可撤销的操作在无 UI 时放行（fallback=true），不可撤销的删除类一律拦下（fallback=false）。
function atlConfirm(msg, fallback) {
  try {
    if (typeof window !== 'undefined' && window && typeof window.confirm === 'function') return !!window.confirm(msg);
  } catch (e) {}
  return !!fallback;
}
function atlSetRunning(on) {
  ['opf-atl-ping', 'opf-atl-kinds', 'opf-atl-check', 'opf-atl-copy', 'opf-atl-download', 'opf-atl-save',
    'opf-atl-fix', 'opf-atl-sug', 'opf-atl-newspace', 'opf-atl-regroup', 'opf-atl-all', 'opf-atl-none', 'opf-atl-export',
    'opf-atl-wipe', 'opf-atl-crosstodir', 'opf-atl-crosscopy', 'opf-atl-undo'].forEach(function (id) {
      var b = atlEl(id); if (b) b.disabled = !!on;
    });
  // 生成按钮跟着全局运行态走：运行时**不禁用**，改成「停止生成」，点了就立即中止（原来是 disabled，停不下来）
  // 交火按钮的文案由 atlProgress 自己写（运行中要显示已用时间），这里只负责它的禁用态与收尾复位。
  var g = atlEl('opf-atl-gen');
  if (g) {
    g.disabled = false;
    g.textContent = on ? (ST.stopReq ? '■ 停止中…' : '■ 停止生成') : '🎨 生成 YAML';
    g.title = on ? '点一下立即停止：中止在途请求' : '按需求造一件新的：这一下不会覆盖工作区里已有的条目';
  }
  if (!on) {
    var x = atlEl('opf-atl-cross');
    if (x) { x.textContent = '🔥 交火分析'; atlCls(x, 'remove', 'atl-danger'); }
  }
}
// 「点了没反应」的在途反馈：generateRaw 是非流式的（插件的流式只在 ⑤ 页自建传输里），
// 所以这里给不出逐字回显；至少要给秒表和一句"还在等"，别让界面看起来像死了。
function atlProgressStart(label) {
  atlProgressStop();
  var t0 = Date.now();
  atlStat(ATL_TIPS.waiting);
  atlInit()._atlTick = setInterval(function () {
    var s = Math.round((Date.now() - t0) / 1000);
    var el = atlEl('opf-atl-cross');
    if (el) { el.textContent = '■ 终止等待（已用 ' + s + 's）'; atlCls(el, 'add', 'atl-danger'); }
    atlStat(label + '：等待模型返回，已用 ' + s + 's（非流式，返回前看不到中间内容）');
  }, 1000);
}
function atlProgressStop() {
  var A = atlInit();
  if (A._atlTick) { clearInterval(A._atlTick); A._atlTick = null; }
  var el = atlEl('opf-atl-cross');
  if (el) { el.textContent = '🔥 交火分析'; atlCls(el, 'remove', 'atl-danger'); }
}
// 真正中止主 API 的等待：STscript 的 /abort（TavernHelper.triggerSlash 转斜杠命令）。
// 拿不到 TavernHelper 时不能假装成功——如实说明只能等它返回。
async function atlTerminateRun() {
  var th = (typeof TavernHelper !== 'undefined' && TavernHelper && typeof TavernHelper.triggerSlash === 'function') ? TavernHelper : null;
  if (!th) { toast('这个环境读不到 TavernHelper，无法中止：请等模型返回，或换用「直连 + 真流式」的页面', 'warning'); return; }
  try {
    await th.triggerSlash('/abort');
    toast('已发送中止：等待会立刻结束，改用短需求或减少勾选再试', 'success');
  } catch (e) {
    toast('中止失败：' + atlDiag(e), 'error');
  }
}
// DOM 桩 / 极简环境里没有 classList，操作一律走这条窄通道，别让 UI 反馈自己把流程炸掉
function atlCls(el, act, name) {
  try { if (el && el.classList && typeof el.classList[act] === 'function') el.classList[act](name); } catch (e) {}
}
// 交火分析的提示条：勾了几条、够不够、超出上限丢了谁，全写在 ⑤ 区里
function atlRenderCrossNote(state) {
  var b = atlCtxBundle();
  var box = atlEl('opf-atl-crossnote'); if (!box) return;
  var st = String(state || 'idle').replace(/^running\d*$/, 'running');
  atlCls(box, 'remove', 'ok'); atlCls(box, 'remove', 'warn');
  if (st === 'running') {
    box.textContent = '分析中：已带 ' + b.count + ' 条 / ' + b.chars + ' 字符，正在等模型返回。'
      + '交火分析是一次整体审查（条目多、更长，比生成单件慢很多）；这个按钮在这期间会显示已用时间，随时可以点它终止。';
    atlCls(box, 'add', 'ok');
    return;
  }
  if (b.count >= 2) {
    box.textContent = '交火分析：已勾选 ' + b.count + ' 条（' + b.chars + ' 字符），可以点了。'
      + '分析对象就是这些勾选项，没勾的一条都不会发出去。'
      + (b.dropped.length ? '｜注意：因上下文上限已省略 ' + b.dropped.length + ' 条（' + b.dropped.join('、') + '），它们不会参与分析。' : '');
    atlCls(box, 'add', 'ok');
    return;
  }
  box.textContent = b.count === 1
    ? '交火分析至少要比 2 条（拿一条跟谁对照？）：请到上面「④ 工作区」的条目前面再勾上至少一条——勾选框在工作区列表里，不在这一屏。'
      + '\n' + ATL_TIPS.crossShort
    : '交火分析需要先勾选条目：请到上面「④ 工作区」把要一起对照的条目勾上（至少 2 条），勾选框在每个条目的左端。'
      + (b.total ? '' : '（工作区还是空的：先在 ① 里生成一件，点「📥 存成条目」存进工作区）')
      + '\n' + (b.total ? ATL_TIPS.crossNone : ATL_TIPS.bootEmpty);
  atlCls(box, 'add', 'warn');
}
// 提示条 + 工作区整体闪一下，把视线拉回去（勾选框在页面别处，容易找不到）
function atlFlashWorkspace() {
  atlRenderCrossNote('idle');
  atlRenderSpaces();
  var box = atlEl('opf-atl-crossnote');
  if (box) {
    atlCls(box, 'remove', 'warn'); atlCls(box, 'add', 'warn');
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
  }
  var host = atlEl('opf-atl-spaces'); if (!host || typeof host.querySelectorAll !== 'function') return;
  var rows = host.querySelectorAll('.atl-item');
  [].slice.call(rows).slice(0, 6).forEach(function (r) {
    atlCls(r, 'remove', 'flash');
    atlCls(r, 'add', 'flash');
    setTimeout(function () { atlCls(r, 'remove', 'flash'); }, 2600);
  });
}
async function atlCall(msgs, label, opts) {
  var o = opts || {};
  atlStat(label + '：' + ATL_TIPS.beforeCall + '（' + label + '）');
  var t0 = Date.now();
  // 与分段写同一条通道：配了真流式就走流式（绕开 Cloudflare 524），接收进度打到状态行；
  // 传了 extra（如 responseLength 覆盖）时仍走原 callModel，避免选项被静默丢掉。
  var resp = o.extra
    ? await callModel(msgs, o.extra)
    : await callModelSeg(msgs, label, function (note) { atlStat('◇ ' + note); });
  var A = atlInit();
  A.meta.lastRaw = String(resp || '');
  atlStat(label + '：返回 ' + A.meta.lastRaw.length + ' 字符（' + Math.round((Date.now() - t0) / 1000) + 's）');
  return A.meta.lastRaw;
}
function atlDiag(err) {
  var m = (err && err.message) ? err.message : String(err || '');
  if (/524/.test(m) && /cloudflare|timeout|cf-error/i.test(m)) return '中转站超时（Cloudflare 524）：源站 100 秒内没回字节。这一页的输出很短，多半是上游在排队——稍后重试或换个时段。';
  var code = m.match(/\b(50[234])\b/);
  if (code) return '网关返回 ' + code[1] + '（可重试类），稍后再试。';
  if (/No message generated/i.test(m)) return '模型返回空（可能被中转截断或安全策略拦下），可重试。';
  if (/aborted|Cancelled|停止/i.test(m)) return '已中止。';
  return m.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// ============================================================================
// 动作
// ============================================================================
function atlLintRun() {
  var A = atlInit();
  var box = atlEl('opf-atl-lint'); if (!box) return null;
  var r = atlYamlLint(A.buf.yaml, A.buf.kind);
  if (!String(A.buf.yaml || '').trim()) { box.textContent = '尚未自检（产出为空）'; return r; }
  var L = [];
  var errN = r.issues.filter(function (x) { return x.level === 'error'; }).length;
  var warnN = r.issues.length - errN;
  L.push((errN ? '❌ ' : '✓ ') + '自检：' + r.stats.lines + ' 行 / ' + r.stats.chars + ' 字符 / 顶层字段 ' + r.stats.fields + ' 个（类型：' + r.stats.kind + '）'
    + (r.issues.length ? '｜错误 ' + errN + ' / 提醒 ' + warnN : '｜没有问题'));
  // 自检结论：脚本算出来的机械文本，不挂人物标签（她的话只来自 AI 那一段）
  var head = atlLintVerdict(r);
  if (head) L.push(head);
  if (r.stats.topKeys && r.stats.topKeys.length) L.push('顶层字段：' + r.stats.topKeys.join('、'));
  r.issues.forEach(function (x) { L.push((x.level === 'error' ? '❌ ' : '⚠ ') + x.msg); });
  box.textContent = L.join('\n');
  return r;
}
function atlSyncOut() { var A = atlInit(); var o = atlEl('opf-atl-out'); if (o) o.value = String(A.buf.yaml || ''); }
function atlSyncInputsFromBuf() {
  var A = atlInit();
  var k = atlEl('opf-atl-kind'); if (k) k.value = A.buf.kind;
  var n = atlEl('opf-atl-name'); if (n) n.value = A.buf.name || '';
  var r = atlEl('opf-atl-req'); if (r) r.value = A.buf.req || '';
  var f = atlEl('opf-atl-ref'); if (f) f.value = A.buf.ref || '';
  var d = atlEl('opf-atl-dir'); if (d) d.value = A.buf.dir || '';
  atlSyncOut();
}
function atlRenderKindSelect() {
  var sel = atlEl('opf-atl-kind'); if (!sel) return;
  var A = atlInit();
  if (!sel.options.length) {
    ATL_KINDS.forEach(function (k) {
      var o = document.createElement('option'); o.value = k.id; o.textContent = k.label; sel.appendChild(o);
    });
  }
  sel.value = A.buf.kind;
}
function atlRenderSpaceSelect() {
  var sel = atlEl('opf-atl-space'); if (!sel) return;
  var A = atlInit();
  var keep = sel.value;
  sel.textContent = '';
  A.spaces.forEach(function (sp) {
    var o = document.createElement('option'); o.value = sp.id; o.textContent = sp.name; sel.appendChild(o);
  });
  if (keep && atlSpace(keep)) sel.value = keep;
}
function atlRenderCtxNote() {
  var el = atlEl('opf-atl-ctxnote'); if (!el) return;
  var b = atlCtxBundle();
  if (!b.count) { el.textContent = '联动上下文：未勾选任何条目（只发当前这一件）'; return; }
  el.textContent = '联动上下文：已勾选 ' + b.count + ' 条（' + b.chars + ' 字符）会一起发给 AI'
    + (b.dropped.length ? '｜因上限省略 ' + b.dropped.length + ' 条：' + b.dropped.join('、') : '');
}
function atlRenderKindsBox() {
  var box = atlEl('opf-atl-kindsbox'); if (!box) return;
  box.textContent = '';
  var L = ['字段骨架速查（点「插入」把骨架填进产出框，再照着写或让 AI 改）'];
  box.appendChild(document.createTextNode(L.join('\n') + '\n\n'));
  ATL_KINDS.forEach(function (k) {
    var row = document.createElement('div'); row.className = 'opf-step-ref-row'; row.style.margin = '2px 0';
    var t = document.createElement('span'); t.className = 'opf-ref-tag'; t.textContent = k.label;
    var b = document.createElement('span'); b.className = 'opf-dim'; b.textContent = '字段：' + (k.fields || []).join(' / ');
    var ins = document.createElement('button'); ins.type = 'button'; ins.className = 'opf-step-act'; ins.textContent = '插入';
    ins.title = '把骨架填进产出框，值可以自己写，也可以让我按需求生成';
    ins.addEventListener('click', function () {
      var A = atlInit();
      atlPushHist('插入骨架');
      A.buf.kind = k.id; A.buf.yaml = k.yaml;
      atlRenderKindSelect(); atlSyncOut(); atlLintRun(); atlDraftSave();
      atlStat('已把骨架填进产出框：把值填上，或直接写需求生成。');
      toast('已插入「' + k.label + '」的字段骨架（把值填上，或直接让 AI 按需求生成）');
    });
    var pre = document.createElement('pre'); pre.className = 'opf-box opf-char-report'; pre.style.margin = '2px 0 8px';
    pre.textContent = k.yaml + (k.yamlAlt ? '\n\n' + k.yamlAlt : '')
      + (k.notes && k.notes.length ? '\n\n（字段怎么填）\n' + k.notes.join('\n') : '');
    row.appendChild(t); row.appendChild(b); row.appendChild(ins);
    box.appendChild(row); box.appendChild(pre);
  });
}
// ---------- 工作区渲染（全部用 DOM 构建，模型/用户文本一律 textContent）----------
function atlItemRow(it) {
  var row = document.createElement('div'); row.className = 'atl-item' + (it.sel ? ' sel' : '');
  var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!it.sel;
  cb.title = '勾上我就把这条带上，一起发给 AI；没勾的一个字都不发';
  cb.setAttribute('aria-label', '把「' + (it.name || '未命名') + '」一起发给 AI');
  cb.addEventListener('change', function () { atlToggleSel(it.id, cb.checked); });
  var tag = document.createElement('span'); tag.className = 'opf-ref-tag'; tag.textContent = atlKind(it.kind).label;
  var nm = document.createElement('input'); nm.className = 'atl-item-name'; nm.value = it.name || '';
  nm.title = '改名（失焦即保存）';
  nm.setAttribute('aria-label', '条目名');
  nm.addEventListener('change', function () { atlRenameItem(it.id, this.value); });
  var open = document.createElement('button'); open.type = 'button'; open.className = 'opf-step-act atl-open'; open.textContent = '打开';
  open.title = '载到上面接着改；「💾 更新」覆盖的就是它';
  open.addEventListener('click', function () { atlOpenItem(it.id); });
  var bits = [];
  bits.push(String(it.yaml || '').length + ' 字符');
  bits.push('改于 ' + new Date(it.updatedAt || it.createdAt || Date.now()).toLocaleString());
  var meta = document.createElement('span'); meta.className = 'atl-item-meta'; meta.textContent = bits.join(' · ');
  row.appendChild(cb); row.appendChild(tag); row.appendChild(nm); row.appendChild(meta); row.appendChild(open);
  if (it.id === atlInit().buf.itemId) {
    var cur = document.createElement('span'); cur.className = 'opf-ref-tag'; cur.textContent = '编辑中'; row.appendChild(cur);
  }
  if (it.prev) {
    var rv = document.createElement('button'); rv.type = 'button'; rv.className = 'opf-step-act'; rv.textContent = '↩ 回退';
    rv.title = '退回这次改动之前（' + new Date(it.prevAt || Date.now()).toLocaleString() + '）';
    rv.addEventListener('click', function () { atlRevertItem(it.id); });
    row.appendChild(rv);
  }
  var cp = document.createElement('button'); cp.type = 'button'; cp.className = 'opf-step-act'; cp.textContent = '⧉';
  cp.title = '复制这一条的 YAML';
  cp.addEventListener('click', function () { atlCopyText(it.yaml, '这一条还是空的'); });
  var del = document.createElement('button'); del.type = 'button'; del.className = 'opf-step-act'; del.textContent = '🗑';
  del.title = '删除这一条';
  del.addEventListener('click', function () { atlDeleteItem(it.id); });
  row.appendChild(cp); row.appendChild(del);
  return row;
}
function atlRenderSpaces() {
  var A = atlInit();
  var box = atlEl('opf-atl-spaces'); if (!box) return;
  box.textContent = '';
  if (!A.spaces.length) {
    var e0 = document.createElement('div'); e0.className = 'atl-empty'; e0.textContent = '（还没有工作区：点「＋ 新建工作区」，或直接把产出「📥 存成条目」）' + ATL_TIPS.noSpace;
    box.appendChild(e0); return;
  }
  A.spaces.forEach(function (sp) {
    var items = atlItemsOf(sp.id);
    var d = document.createElement('details'); d.className = 'atl-space'; d.open = sp.open !== false;
    var sum = document.createElement('summary');
    var nm = document.createElement('input'); nm.className = 'atl-space-name'; nm.value = sp.name || '未命名工作区';
    nm.title = '工作区名（可直接改）'; nm.setAttribute('aria-label', '工作区名');
    nm.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    nm.addEventListener('change', function (e) { e.stopPropagation(); atlRenameSpace(sp.id, this.value); });
    var cnt = document.createElement('span'); cnt.className = 'atl-item-meta';
    var selN = items.filter(function (x) { return x.sel; }).length;
    cnt.textContent = items.length + ' 条' + (selN ? ' · 勾选 ' + selN : '');
    var put = document.createElement('button'); put.type = 'button'; put.className = 'opf-step-act'; put.textContent = '＋ 存入本条';
    put.title = '把上方编辑区的产出存进这个工作区';
    put.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlSaveBufferInto(sp.id); });
    var all = document.createElement('button'); all.type = 'button'; all.className = 'opf-step-act'; all.textContent = selN ? '☐ 本区取消' : '☑ 本区全选';
    all.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlSelSpace(sp.id, !selN); });
    var del = document.createElement('button'); del.type = 'button'; del.className = 'opf-step-act'; del.textContent = '🗑 删除工作区';
    del.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); atlDeleteSpace(sp.id); });
    sum.appendChild(nm); sum.appendChild(cnt); sum.appendChild(put); sum.appendChild(all); sum.appendChild(del);
    d.appendChild(sum);
    var body = document.createElement('div');
    if (!items.length) {
      var e1 = document.createElement('div'); e1.className = 'atl-empty'; e1.textContent = '（这个工作区还没有条目）' + ATL_TIPS.spaceEmpty;
      body.appendChild(e1);
    }
    items.forEach(function (it) { body.appendChild(atlItemRow(it)); });
    d.appendChild(body);
    d.addEventListener('toggle', function () { atlSetSpaceOpen(sp.id, d.open); });
    box.appendChild(d);
  });
}
function atlRender() {
  atlInit();
  atlRenderKindSelect();
  atlRenderSpaceSelect();
  atlRenderSpaces();
  atlRenderCtxNote();
  atlRenderCrossNote('idle');
  atlSyncSaveButtons();
  atlLintRun();
}
// ---------- 条目/工作区的小动作 ----------
async function atlToggleSel(id, on) {
  var it = atlItem(id); if (!it) return;
  it.sel = !!on;
  await atlStorePut('items', it);
  atlRenderSpaces(); atlRenderCtxNote();
}
async function atlSelSpace(spaceId, on) {
  var items = atlItemsOf(spaceId);
  for (var i = 0; i < items.length; i++) { items[i].sel = !!on; await atlStorePut('items', items[i]); }
  atlRenderSpaces(); atlRenderCtxNote();
  toast(on ? ('已勾选「' + (atlSpace(spaceId) || {}).name + '」的 ' + items.length + ' 条') : '已取消勾选', 'success');
}
async function atlToggleAll(on) {
  var A = atlInit();
  for (var i = 0; i < A.items.length; i++) { A.items[i].sel = !!on; await atlStorePut('items', A.items[i]); }
  atlRenderSpaces(); atlRenderCtxNote();
  toast(on ? ('已勾选全部 ' + A.items.length + ' 条（它们会一起发给 AI）') : '已全部取消勾选', 'success');
}
async function atlRenameItem(id, name) {
  var it = atlItem(id); if (!it) return;
  it.name = String(name || '').trim() || it.name;
  if (atlInit().buf.itemId === id) { atlInit().buf.name = it.name; var n = atlEl('opf-atl-name'); if (n) n.value = it.name; }
  await atlPutItem(it);
  atlRenderSpaces();
}
async function atlRenameSpace(id, name) {
  var sp = atlSpace(id); if (!sp) return;
  sp.name = String(name || '').trim() || sp.name;
  await atlStorePut('spaces', sp);
  atlRenderSpaces(); atlRenderSpaceSelect();
}
async function atlSetSpaceOpen(id, open) {
  var sp = atlSpace(id); if (!sp) return;
  sp.open = !!open;
  await atlStorePut('spaces', sp);
}
async function atlDeleteItem(id) {
  var it = atlItem(id); if (!it) return;
  if (!atlConfirm('删除条目「' + (it.name || '未命名') + '」？删了就找不回来了（可先「⧉ 导出全部」备份）')) return;
  await atlDropItem(id);
  atlRender();
  toast('已删除');
}
async function atlDeleteSpace(id) {
  var sp = atlSpace(id); if (!sp) return;
  var items = atlItemsOf(id);
  if (!atlConfirm('删除工作区「' + sp.name + '」' + (items.length ? '及其中的 ' + items.length + ' 条条目' : '') + '？此操作不可撤销')) return;
  for (var i = 0; i < items.length; i++) await atlDropItem(items[i].id);
  var A = atlInit();
  A.spaces = A.spaces.filter(function (s) { return s.id !== id; });
  await atlStoreDel('spaces', id);
  if (!A.spaces.length) atlEnsureSpace(ATL_SPACE_DEFAULT);
  atlRender();
  toast('已删除工作区');
}
async function atlRevertItem(id) {
  var it = atlItem(id); if (!it || !it.prev) return;
  var back = it.prev;
  it.prev = it.yaml; it.prevAt = Date.now(); it.yaml = back;
  await atlPutItem(it);
  if (atlInit().buf.itemId === id) { atlInit().buf.yaml = back; atlSyncOut(); atlLintRun(); }
  atlRenderSpaces();
  toast('已回退到改动前的版本', 'success');
}
function atlOpenItem(id) {
  var it = atlItem(id); if (!it) return;
  var A = atlInit();
  A.buf.itemId = it.id; A.buf.kind = it.kind || A.buf.kind; A.buf.name = it.name || '';
  A.buf.req = it.req || ''; A.buf.ref = it.ref || ''; A.buf.yaml = it.yaml || '';
  A.meta.activeItemId = it.id;
  A.hist = [];
  atlSyncInputsFromBuf(); atlLintRun(); atlSyncSaveButtons(); atlRenderCtxNote(); atlRenderSpaces(); atlSaveMeta(); atlDraftSave();
  var sp = atlSpace(it.spaceId);
  toast('已打开「' + (it.name || '未命名') + '」' + (sp ? '（工作区：' + sp.name + '）' : '')
    + '——接下来「💾 更新」覆盖的就是这一条；要做下一件东西请点「🆕 开始下一个条目」', 'success');
}
// 「🆕 新条目」：解绑并清空编辑区（先入撤回栈，误点也能退回）
function atlDoNewBuffer() {
  var A = atlInit();
  var was = atlBoundItem();
  var dirty = String(A.buf.yaml || '').trim() || String(A.buf.req || '').trim();
  if (dirty && !atlConfirm('开始下一个条目会把编辑区的需求/参考/产出清空'
    + (was ? '（条目「' + (was.name || '未命名') + '」已存在工作区里，不会被删）' : '（当前产出还没存过，清掉后可以用「↩ 撤回上次改动」拿回来）')
    + '。继续？', true)) return;
  atlPushHist('新条目');
  A.buf.itemId = ''; A.buf.name = ''; A.buf.req = ''; A.buf.ref = ''; A.buf.yaml = ''; A.buf.dir = '';
  A.meta.activeItemId = '';
  atlSyncInputsFromBuf(); atlLintRun(); atlSyncSaveButtons(); atlRenderCtxNote(); atlRenderSpaces();
  atlSaveMeta(); atlDraftSave();
  toast(was ? '已开始新条目（「' + (was.name || '未命名') + '」仍在工作区里，没被动过）' : '已开始新条目', 'success');
}
async function atlSaveBufferInto(spaceId) {
  var A = atlInit();
  if (!String(A.buf.yaml || '').trim()) { toast('产出还是空的：先「🎨 生成 YAML」或手写一点内容', 'warning'); return; }
  var space = atlSpace(spaceId) || atlEnsureSpace(ATL_SPACE_DEFAULT);
  var sel = atlEl('opf-atl-space'); if (sel) sel.value = space.id;
  A.buf.itemId = '';                  // 强制新建（存入指定工作区）
  var it = await atlSaveAsItem(space.id);
  if (it) toast('已存进「' + space.name + '」：' + (it.name || '未命名'), 'success');
}
async function atlRegroup() {
  var A = atlInit();
  var un = A.spaces.filter(function (s) { return s.name === ATL_SPACE_DEFAULT; })[0];
  if (!un) { toast('没有「' + ATL_SPACE_DEFAULT + '」工作区：已经分好类了', 'warning'); return; }
  var loose = atlItemsOf(un.id);
  if (!loose.length) { toast('「' + ATL_SPACE_DEFAULT + '」里没有条目', 'warning'); return; }
  var moved = 0;
  for (var i = 0; i < loose.length; i++) {
    var sp = atlEnsureSpace(atlKind(loose[i].kind).label);
    loose[i].spaceId = sp.id;
    await atlPutItem(loose[i]);
    moved++;
  }
  atlRender();
  toast('已把 ' + moved + ' 条按类型归位到各自工作区', 'success');
}
async function atlClearAll() {
  if (!atlConfirm('清空全部工作区与条目？（编辑区里的当前产出不受影响；建议先「⧉ 导出全部」备份）')) return;
  await atlStoreClear('items');
  await atlStoreClear('spaces');
  var A = atlInit();
  A.items = []; A.spaces = [];
  atlEnsureSpace(ATL_SPACE_DEFAULT);
  atlRender();
  toast('工作区已清空', 'success');
}
function atlExportAll() {
  var A = atlInit();
  var doc = { type: 'openingPresetForge.atelier', version: 1, exportedAt: new Date().toISOString(), spaces: A.spaces, items: A.items };
  var txt = JSON.stringify(doc, null, 2);
  atlCopyText(txt, '还没有可导出的条目');
  atlDownload('造物工坊-' + tsName() + '.json', txt);
}
async function atlImportAll(file) {
  var txt = await new Promise(function (resolve, reject) {
    var fr = new FileReader();
    fr.onload = function () { resolve(String(fr.result || '')); };
    fr.onerror = function () { reject(new Error('读取文件失败')); };
    fr.readAsText(file, 'utf-8');
  });
  return atlMergeImport(txt);
}
// 纯数据侧：吃一段 JSON 文本合并进当前工作区（与文件读取分开，离线也能验收）
async function atlMergeImport(txt) {
  var j = null;
  try { j = JSON.parse(String(txt || '')); } catch (e) { toast('不是合法的 JSON 文件', 'error'); return { added: 0, error: 'bad-json' }; }
  var spIn = Array.isArray(j && j.spaces) ? j.spaces : [];
  var itIn = Array.isArray(j && j.items) ? j.items : (Array.isArray(j) ? j : []);
  if (!itIn.length) { toast('文件里没有条目', 'warning'); return { added: 0, error: 'empty' }; }
  var A = atlInit();
  var map = {}, added = 0, newSpaces = 0;
  for (var si = 0; si < spIn.length; si++) {
    var s = spIn[si];
    if (!s || !s.id) continue;
    var nm = String(s.name || '导入的工作区');
    var hit = A.spaces.filter(function (x) { return x.name === nm; })[0];
    if (!hit) {
      hit = { id: atlUuid(), name: nm, open: true, order: A.spaces.length, createdAt: Date.now() };
      A.spaces.push(hit); await atlStorePut('spaces', hit); newSpaces++;
    }
    map[s.id] = hit.id;
  }
  for (var i = 0; i < itIn.length; i++) {
    var it = itIn[i];
    if (!it || !it.yaml) continue;
    var sid = map[it.spaceId] || (atlSpacesByName()[String(it.space || '')] || {}).id || atlEnsureSpace(ATL_SPACE_DEFAULT).id;
    var rec = {
      id: atlUuid(), spaceId: sid, name: String(it.name || atlGuessName(it.yaml) || '导入条目'),
      kind: it.kind && atlKind(it.kind).id === it.kind ? it.kind : 'custom',
      req: String(it.req || ''), ref: String(it.ref || ''), yaml: String(it.yaml || ''),
      sel: false, createdAt: Date.now(), updatedAt: Date.now(), prev: ''
    };
    await atlPutItem(rec);
    added++;
  }
  atlRender();
  toast('已导入 ' + added + ' 条（默认不勾选，需要联动时再勾）', 'success');
  return { added: added, spaces: newSpaces };
}
function atlSpacesByName() {
  var A = atlInit(); var m = {};
  A.spaces.forEach(function (s) { m[s.name] = s; });
  return m;
}
async function atlDoGenerate() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  if (!String(A.buf.req || '').trim() && !String(A.buf.ref || '').trim()) { atlStat(ATL_TIPS.needReq); toast('先写一句需求（或粘一段参考），再生成', 'warning'); return; }
  var wasBound = atlBoundItem();          // 生成＝造新的一条：成功后解绑，避免保存时覆盖上一条
  var task = opfNewTask('atlDoGenerate'); atlSetRunning(true);
  try {
    var msgs = atlMessages(atlSystem(A.buf.kind, 'gen'), atlGenPrompt());
    var raw = await atlCall(msgs, '生成');
    var yaml = atlExtractYaml(raw);
    if (!yaml.trim()) {
      atlStat('生成：' + ATL_TIPS.noYaml);
      toast('模型没有返回可用的 YAML：点工具栏「📄 上次返回」看原文，或再试一次', 'warning');
      return;
    }
    atlPushHist('生成');
    atlStartNewBuffer('keep');            // 解绑 + 清名字（内容随后覆盖）
    A.buf.yaml = yaml;
    var g = atlGuessName(yaml);
    A.buf.name = g || '';
    var ni = atlEl('opf-atl-name'); if (ni) ni.value = A.buf.name;
    atlSyncOut();
    var r = atlLintRun();
    atlSyncSaveButtons();
    atlDraftSave();
    // 她那一格只放 AI 按人设写的那段（没有就留空）；自检结论是脚本算的，走状态行
    atlSxSay(atlSxNote(raw));
    atlStat(atlLintVerdict(r));
    atlStat('生成完成：' + yaml.length + ' 字符｜未绑定条目（点「📥 存成条目」新建）'
      + (r && r.issues.length ? '｜自检发现 ' + r.issues.length + ' 条，见下方' : '｜自检通过'));
    toast('已生成（' + yaml.length + ' 字符）'
      + (wasBound ? '；这是**新的一条**，上一条「' + (wasBound.name || '未命名') + '」没有被改动（要改它请在工作区点「打开」）' : '')
      + (r && r.issues.length ? '，自检有 ' + r.issues.length + ' 条提醒' : ''), 'success');
  } catch (e) {
    atlStat('生成失败：' + atlDiag(e));
    atlStat('生成失败：' + atlDiag(e));
    toast('生成失败：' + atlDiag(e), 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); }
}
async function atlDoFix() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  var dir = String(A.buf.dir || '').trim() || String((atlEl('opf-atl-dir') || {}).value || '').trim();
  if (!String(A.buf.yaml || '').trim()) { atlStat(ATL_TIPS.needReq); toast('还没有可改的产出：先生成一件，或把工作区里的条目「打开」进来', 'warning'); return; }
  if (!dir) { atlStat(ATL_TIPS.needDir); toast('先写一句改进要求，例如「品质降到优良、补一条反噬代价」', 'warning'); return; }
  var before = String(A.buf.yaml);
  var task = opfNewTask('atlDoFix'); atlSetRunning(true);
  try {
    var msgs = atlMessages(atlSystem(A.buf.kind, 'fix'), atlFixPrompt(dir));
    var raw = await atlCall(msgs, '改进');
    var yaml = atlExtractYaml(raw);
    if (!yaml.trim()) {
      atlStat('改进：' + ATL_TIPS.noYaml);
      toast('模型没有返回可用的 YAML，原样保留', 'warning');
      return;
    }
    if (atlShrinkSuspect(before.length, yaml.length, dir)) {
      var ask = (typeof window !== 'undefined' && window.confirm) ? window.confirm : function () { return false; };
      if (!ask('改后只有 ' + yaml.length + ' 字符，原来是 ' + before.length + ' 字符（-'
        + Math.round((1 - yaml.length / Math.max(1, before.length)) * 100) + '%），像是只回了片段。\n\n'
        + '要用这个偏短的结果替换吗？（取消＝保留原样）\n'
        + '· 若你的要求里本来就包含"删掉/去掉/精简"，那这次变短可能就是删对了 —— 确认即可；\n'
        + '· 取消的话，原内容会原样留着（被要求删掉的那些旧内容也会一起留下）。')) {
        atlStat('改进：' + ATL_TIPS.tooShort + '（结果偏短，已保留原样 ' + before.length + ' 字符）');
        return;
      }
    }
    atlPushHist('改进');
    A.buf.yaml = yaml;
    atlSyncOut();
    var r = atlLintRun();
    var synced = '';
    if (A.buf.itemId && atlItem(A.buf.itemId)) {
      var it = atlItem(A.buf.itemId);
      it.prev = before; it.prevAt = Date.now();
      it.yaml = yaml; it.name = String(A.buf.name || it.name || '').trim() || it.name;
      await atlPutItem(it);
      atlRenderSpaces();
      synced = '，已同步到条目「' + (it.name || '未命名') + '」（行内「↩ 回退」可退）';
    }
    atlDraftSave();
    atlSxSay(atlSxNote(raw));
    atlStat(atlLintVerdict(r));
    atlStat('改进完成：' + before.length + ' → ' + yaml.length + ' 字符' + synced);
    toast('已改进（' + before.length + ' → ' + yaml.length + ' 字符）' + synced, 'success');
  } catch (e) {
    atlStat('改进失败：' + atlDiag(e));
    atlStat('改进失败：' + atlDiag(e));
    toast('改进失败：' + atlDiag(e), 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); }
}
async function atlDoSug() {
  if (ST.running) { toast('已有任务进行中（单线程）', 'warning'); return; }
  var A = atlInit();
  if (!String(A.buf.yaml || '').trim()) { atlStat(ATL_TIPS.needReq); toast('先生成一件，或打开工作区里的条目，再要建议', 'warning'); return; }
  var box = atlEl('opf-atl-chips'); if (!box) return;
  var task = opfNewTask('atlDoSug'); atlSetRunning(true);
  try {
    var raw = await atlCall(atlMessages(null, atlSugPrompt()), '建议');
    var list = [];
    String(raw).split(/\r?\n/).forEach(function (ln) {
      // 司书的收尾段包在 <<<SX…SX>>> 里，别把它也当成建议胶囊
      if (ln.indexOf(ATL_NOTE_OPEN) >= 0 || ln.indexOf(ATL_NOTE_CLOSE) >= 0) return;
      var t = String(ln).replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim();
      if (t && t.length >= 4 && t.length <= 60 && list.indexOf(t) < 0) list.push(t);
    });
    if (!list.length) list = ['把品质降一档，补一条使用代价', '让效果与勾选的联动条目同一体系', '补一段能当引子的背景'];
    box.textContent = '';
    list.slice(0, 5).forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'opf-dir-chip';
      b.textContent = '▶ ' + t;
      b.addEventListener('click', function () {
        var d = atlEl('opf-atl-dir'); if (d) { d.value = t; A.buf.dir = t; atlDraftSave(); }
        toast('已填进改进框：再点「✨ 按这条要求改进」');
      });
      box.appendChild(b);
    });
    atlSxSay(atlSxNote(raw));
    atlStat('建议已列出，可在下方点选一条。');
  } catch (e) {
    atlStat('建议生成失败：' + atlDiag(e));
    toast('生成建议失败：' + atlDiag(e), 'error');
  }
  finally {
    opfFinishTask(task); atlSetRunning(false);
    atlRenderCrossNote('idle');
  }
}
// 交火分析：勾选数不够时把原因写在页面上（不只是飘一下就走的 toast），并闪一下工作区；
// 跑起来之后按钮变成「终止等待」+ 秒表，让"没反应"变成看得见的进度。
async function atlDoCross() {
  if (ST.running) { await atlTerminateRun(); return; }
  var b0 = atlCtxBundle();
  if (b0.count < 2) {
    atlFlashWorkspace();
    atlStat(b0.count === 1 ? ATL_TIPS.crossShort : ATL_TIPS.crossNone);
    toast(b0.count === 1
      ? '交火分析至少要比 2 条：到「④ 工作区」再勾上一条（勾选框在条目前面）'
      : '交火分析需要先在工作区勾选至少 2 条：勾选框在「④ 工作区」每个条目的左端', 'warning');
    return;
  }
  var useWb = !!(atlEl('opf-atl-usewb') && atlEl('opf-atl-usewb').checked);
  var A = atlInit();
  var task = opfNewTask('atlDoCross'); atlSetRunning(true);
  atlRenderCrossNote('running');
  atlProgressStart('交火分析');
  var box = atlEl('opf-atl-crossout');
  var t0 = Date.now();
  try {
    var msgs = atlMessages(atlCrossSystem(), atlCrossPrompt(useWb));
    var raw = await atlCall(msgs, '交火分析');
    var secs = Math.round((Date.now() - t0) / 1000);
    var say = atlSxNote(raw);
    var report = String(raw || '').replace(/<<<SX[\s\S]*?SX>>>/g, '').trim();
    A.meta.report = report;
    await atlSaveMeta();
    if (box) box.textContent = (say ? '◇ 始弦：' + say + '\n\n' : '') + (report || '（模型返回空）');
    atlSxSay(say);
    atlStat(ATL_TIPS.crossDone);
    atlStat('交火分析完成：' + report.length + ' 字符，用时 ' + secs + 's（可「📋 报告填进改进框」再逐条改）');
    atlRenderCrossNote('idle');
    toast('交火分析完成（' + secs + 's）', 'success');
  } catch (e) {
    var d = atlDiag(e);
    var aborted = /aborted|Cancelled|中止|取消/i.test(String(d) + String(e && e.message ? e.message : ''));
    if (box) box.textContent = (aborted ? '本轮已中止：' : '分析失败：') + d;
    atlStat(aborted ? ATL_TIPS.crossAbort + '报告若需保留，请先「⧉ 复制报告」。' : ATL_TIPS.crossFail + atlDiag(e));
    atlStat(aborted ? '交火分析已中止（未产生报告，上次的报告若要保留请先「⧉ 复制报告」）' : '交火分析失败：' + d);
    atlRenderCrossNote('idle');
    toast((aborted ? '已中止：' : '交火分析失败：') + d, aborted ? 'warning' : 'error');
  } finally { opfFinishTask(task); atlSetRunning(false); atlProgressStop(); }
}
async function atlDoPing() {
  atlStat('连通性自检：调用模型中…');
  var t0 = Date.now();
  try {
    var out = await callModel([{ role: 'user', content: '回复两个字：正常' }]);
    atlStat('连通正常：' + (Date.now() - t0) + 'ms｜返回「' + String(out).trim().slice(0, 20) + '」');
    toast('连通性自检通过（' + (Date.now() - t0) + 'ms）', 'success');
  } catch (e) {
    atlStat('自检失败：' + atlDiag(e));
    toast('自检失败：' + atlDiag(e), 'error');
  }
}
// 交火分析用独立系统提示：只要报告，不要产出 YAML。
// 同样不发人设与规则条款——只留「任务 + 报告长什么样」。
function atlCrossSystem() {
  var L = [];
  L.push('[任务] 交火分析：把{{user}}勾选的部件放在一起对照，只出报告，不修改任何部件。');
  L.push('报告格式：分四段【严重冲突】/【口径不一致】/【重复或功能重叠】/【可选优化】；'
    + '每条写「涉及条目 → 问题 → 建议」；某段没有就写「无」。');
  return macroFill(L.join('\n\n'));
}

// ============================================================================
// 页面接线
// ============================================================================
function bindAtelierPage() {
  // 页面容器由外壳（buildShell）创建为 opf-page-atelier；离线冒烟时没有外壳，
  // 就退化为用页内第一个控件当锚点——两种情况下都只绑定一次
  var root = atlEl('opf-page-atelier') || atlEl('opf-atl-kind');
  if (!root || root._b) return;
  root._b = true;
  try {
    if (!atlEl(NS + '_css_atelier')) {
      var st = document.createElement('style'); st.id = NS + '_css_atelier'; st.textContent = ATL_CSS;
      document.head.appendChild(st);
    }
  } catch (e) { opfErr('atelier css', e); }
  var A = atlInit();
  atlDraftRestore();
  atlRenderKindSelect();
  atlSyncInputsFromBuf();
  var bindIn = function (id, key) {
    var e = atlEl(id); if (!e) return;
    e.addEventListener('input', function () { atlInit().buf[key] = this.value; atlDraftSave(); });
  };
  bindIn('opf-atl-req', 'req'); bindIn('opf-atl-ref', 'ref'); bindIn('opf-atl-dir', 'dir');
  var out = atlEl('opf-atl-out');
  if (out) out.addEventListener('input', function () { atlInit().buf.yaml = this.value; atlDraftSave(); });
  var nameIn = atlEl('opf-atl-name');
  if (nameIn) {
    // 打字只改缓冲区（不写数据）；失焦/回车才落到绑定的条目上，避免边打边改名
    nameIn.addEventListener('input', function () { atlInit().buf.name = this.value; atlDraftSave(); });
    nameIn.addEventListener('change', function () {
      var a = atlInit(); a.buf.name = this.value;
      if (atlBoundItem()) atlRenameItem(a.buf.itemId, this.value);
      atlSyncSaveButtons(); atlDraftSave();
    });
  }
  var kindSel = atlEl('opf-atl-kind');
  if (kindSel) kindSel.addEventListener('change', function () {
    atlInit().buf.kind = this.value;
    atlLintRun(); atlDraftSave();
    toast('类型已切到「' + atlKind(this.value).label + '」：自检会按这套骨架核对字段', 'success');
  });
  var on = function (id, fn) { var e = atlEl(id); if (e) e.addEventListener('click', fn); };
  on('opf-atl-gen', function () { if (ST.running) { stopGeneration(); return; } atlDoGenerate(); });
  on('opf-atl-ping', function () { atlDoPing(); });
  on('opf-atl-check', function () {
    var r = atlLintRun();
    if (r) toast(r.issues.length ? ('自检：' + r.issues.length + ' 条（错误 ' + r.issues.filter(function (x) { return x.level === 'error'; }).length + '）') : '自检通过：骨架字段齐全、没有明显 YAML 问题', r.issues.filter(function (x) { return x.level === 'error'; }).length ? 'warning' : 'success');
  });
  on('opf-atl-undo', function () { atlUndo(); });
  on('opf-atl-copy', function () { atlCopyText(atlInit().buf.yaml, '产出还是空的'); });
  on('opf-atl-download', function () {
    var a = atlInit();
    var nm = String(a.buf.name || atlGuessName(a.buf.yaml) || ('未命名' + atlKind(a.buf.kind).label)).replace(/[\\/:*?"<>|]/g, '');
    if (!String(a.buf.yaml || '').trim()) { toast('产出还是空的', 'warning'); return; }
    atlDownload(safeName(nm) + '.yaml', a.buf.yaml);
  });
  on('opf-atl-save', function () { atlSaveAsItem(); });
  on('opf-atl-savenew', function () {
    var A = atlInit();
    if (!String(A.buf.yaml || '').trim()) { toast('产出还是空的：先「🎨 生成 YAML」或手写一点内容', 'warning'); return; }
    A.buf.itemId = '';                  // 强制新建：先把绑定摘掉，再存
    atlSaveAsItem(null, true);
  });
  on('opf-atl-new', function () { atlDoNewBuffer(); });
  on('opf-atl-fix', function () { atlDoFix(); });
  on('opf-atl-sug', function () { atlDoSug(); });
  on('opf-atl-newspace', function () {
    var sp = atlEnsureSpace('新工作区 ' + (atlInit().spaces.length + 1));
    atlRenderSpaces(); atlRenderSpaceSelect();
    toast('已新建工作区「' + sp.name + '」（在标题上直接改名）', 'success');
  });
  on('opf-atl-regroup', function () { atlRegroup(); });
  on('opf-atl-all', function () { atlToggleAll(true); });
  on('opf-atl-none', function () { atlToggleAll(false); });
  on('opf-atl-export', function () { atlExportAll(); });
  on('opf-atl-wipe', function () { atlClearAll(); });
  on('opf-atl-cross', function () { atlDoCross(); });
  on('opf-atl-crosstodir', function () {
    var rep = String(atlInit().meta.report || '').trim();
    if (!rep) { toast('还没有分析报告：先点「🔥 交火分析」', 'warning'); return; }
    var d = atlEl('opf-atl-dir');
    if (d) { d.value = '按下面的交火分析报告，逐条修掉与本条有关的部分，其它内容逐字保留：\n' + rep.slice(0, 3000); }
    atlInit().buf.dir = d ? d.value : '';
    atlDraftSave();
    toast('报告已填进改进框：确认措辞后点「✨ 按这条要求改进」');
  });
  on('opf-atl-crosscopy', function () { atlCopyText(atlInit().meta.report, '还没有分析报告'); });
  on('opf-atl-last', function () {
    var box = atlEl('opf-atl-lastraw'); if (!box) return;
    var t = String(atlInit().meta.lastRaw || '');
    if (!t) { toast('还没有调用过模型', 'warning'); return; }
    var open = box.style.display !== 'none';
    box.textContent = open ? '尚未调用' : ('【模型原始返回 · ' + t.length + ' 字符】\n\n' + (t.length > 20000 ? t.slice(0, 20000) + '\n\n…（已截断显示，完整 ' + t.length + ' 字符）' : t));
    box.style.display = open ? 'none' : 'block';
  });
  on('opf-atl-kinds', function () {
    var box = atlEl('opf-atl-kindsbox'); if (!box) return;
    var open = box.style.display !== 'none';
    if (open) { box.style.display = 'none'; return; }
    atlRenderKindsBox();
    box.style.display = 'block';
  });
  var imp = atlEl('opf-atl-import');
  if (imp) imp.addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    atlImportAll(file).catch(function (e) { toast('导入失败：' + atlDiag(e), 'error'); });
  });
  var wb = atlEl('opf-atl-usewb');
  if (wb) {
    wb.checked = !!A.meta.usewb;
    wb.addEventListener('change', function () {
      atlInit().meta.usewb = this.checked;
      atlSaveMeta();
      var n = ST.worldInfo ? ST.worldInfo.length : 0;
      toast(this.checked ? ('交火分析会附上②页勾选的世界书参考（' + n + ' 字符）') : '已不再附加世界书参考');
    });
  }
  // 交火报告回填 + 数据载入
  var cross = atlEl('opf-atl-crossout');
  if (cross && String(A.meta.report || '').trim()) cross.textContent = A.meta.report;
  atlStat('读取工作区…');
  atlRenderHint();
  atlLoad().then(function () {
    atlRender();
    atlStat('就绪' + (atlStoreMode === 'mem' ? '（IndexedDB 不可用：工作区只在内存里，关页面会丢，改完请点「⧉ 导出全部」备份）' : ''));
    atlStat(atlSxBootNote());
  }).catch(function (e) {
    atlStat('工作区读取失败：' + atlDiag(e));
    atlRender();
    atlStat('工作区读取失败：' + atlDiag(e) + '（此时不要保存，以免覆盖既有工作区）');
  });
}
