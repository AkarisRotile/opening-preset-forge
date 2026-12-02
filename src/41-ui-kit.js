//@module 41-ui-kit — 业务页 DOM 积木工厂（零依赖 / 经典脚本 / 只产结构不产样式）
// v2.0 起业务页只许拼积木、不许自己写 CSS：结构从这里出，皮肤全在
// src/styles/03-components.css 与 03b-components-extra.css 的 @layer 里。
// 约定：不 innerHTML；不设配色/圆角/阴影内联样式；根节点挂 data-opf 钩子；文本走 textContent。
function opfUiEl(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}
function opfUiAppend(box, children) {
  if (!box || children == null || children === false) return box;
  var list = Object.prototype.toString.call(children) === '[object Array]' ? children : [children];
  for (var i = 0; i < list.length; i++) {
    var c = list[i]; if (c == null || c === false) continue;
    if (c.nodeType || c.tagName) box.appendChild(c);
    else if (typeof c === 'string' || typeof c === 'number') box.appendChild(document.createTextNode(String(c)));
    else if (c.label != null || c.onClick) box.appendChild(opfUiBtn(c.label, c));
  }
  return box;
}
function opfUiAction(a) {
  if (!a) return null;
  if (a.nodeType || a.tagName) return a;
  return typeof a === 'string' ? opfUiBtn(a) : opfUiBtn(a.label, a);
}
function opfUiOn(node, ev, fn) { if (node && fn) node.addEventListener(ev, fn); return node; }
// 页眉：编号 + 标题 + 副标题 + 右侧工具（tools 项 cta=true 用主操作 .opf-cta）
function opfUiHero(opts) {
  var o = opts || {};
  var hero = opfUiEl('header', 'opf-hero'); hero.setAttribute('data-opf', 'hero');
  var wrap = opfUiEl('div', 'opf-hero-title-wrap');
  if (o.num != null) wrap.appendChild(opfUiEl('span', 'opf-hero-num', o.num));
  var box = opfUiEl('div'); box.appendChild(opfUiEl('h1', 'opf-hero-title', o.title || ''));
  if (o.sub) box.appendChild(opfUiEl('div', 'opf-hero-sub', o.sub));
  wrap.appendChild(box); hero.appendChild(wrap);
  if (o.tools && o.tools.length) {
    var tools = opfUiEl('div', 'opf-hero-tools');
    for (var i = 0; i < o.tools.length; i++) {
      var t = o.tools[i]; if (!t) continue;
      if (t.nodeType || t.tagName) { tools.appendChild(t); continue; }
      if (!t.cta) { tools.appendChild(opfUiBtn(t.label, t)); continue; }
      var c = opfUiEl('button', 'opf-cta', t.label); c.type = 'button';
      c.setAttribute('data-opf', 'cta'); tools.appendChild(opfUiOn(c, 'click', t.onClick));
    }
    hero.appendChild(tools);
  }
  return hero;
}
// 六段管线：nodes 项为 {k,v,done,active,onClick}，也可直接给节点
function opfUiTrack(nodes) {
  var box = opfUiEl('div', 'opf-track'); box.setAttribute('data-opf', 'track');
  var list = nodes || [];
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (!n) continue;
    if (n.nodeType || n.tagName) { box.appendChild(n); continue; }
    var b = opfUiEl('button', 'opf-node' + (n.done ? ' is-done' : '') + (n.active ? ' is-active' : ''));
    b.type = 'button'; b.setAttribute('data-opf', 'node');
    var k = n.k != null ? n.k : (i + 1 < 10 ? '0' + (i + 1) : String(i + 1));
    b.appendChild(opfUiEl('span', 'opf-node-k', k)); b.appendChild(opfUiEl('span', 'opf-node-v', n.v != null ? n.v : (n.label != null ? n.label : '')));
    box.appendChild(opfUiOn(b, 'click', n.onClick));
  }
  return box;
}
// 高阶折页条：<details> + 标题 + 右侧 chips + 展开后的 body
function opfUiCassette(opts) {
  var o = opts || {};
  var d = opfUiEl('details', 'opf-cassette'); d.setAttribute('data-opf', 'cassette');
  var sum = opfUiEl('summary'), title = opfUiEl('span', 'opf-cassette-title');
  title.appendChild(opfUiEl('span', 'opf-cassette-arrow', '▶')); title.appendChild(document.createTextNode(' ' + (o.title || '')));
  sum.appendChild(title);
  if (o.chips && o.chips.length) {
    var chips = opfUiEl('span', 'opf-chips');
    for (var i = 0; i < o.chips.length; i++) {
      var c = o.chips[i];
      if (!c) continue;
      var chip = opfUiEl('span', 'opf-chip' + (c.tone ? ' is-' + c.tone : ''));
      chip.appendChild(opfUiEl('span', '', c.label != null ? c.label : c));
      chips.appendChild(chip);
    }
    sum.appendChild(chips);
  }
  d.appendChild(sum);
  var body = opfUiEl('div', 'opf-cassette-body');
  opfUiAppend(body, o.body); d.appendChild(body);
  if (o.open) d.open = true;
  return d;
}
// 工作纸面：ribbon（左上）+ meta（右上）+ children
function opfUiSheet(opts) {
  var o = opts || {};
  var s = opfUiEl('div', 'opf-sheet' + (o.secondary ? ' is-secondary' : ''));
  s.setAttribute('data-opf', 'sheet');
  if (o.ribbon) s.appendChild(opfUiEl('div', 'opf-ribbon', o.ribbon));
  if (o.meta) s.appendChild(opfUiEl('div', 'opf-ribbon-meta', o.meta));
  return opfUiAppend(s, o.children);
}
// 普通按钮：文字必须包 <span>（主题里的斜切补偿靠 .opf-btn > span）
function opfUiBtn(label, opts) {
  var o = opts || {};
  var b = opfUiEl('button', 'opf-btn' + (o.danger ? ' is-danger' : ''));
  b.type = 'button'; b.setAttribute('data-opf', 'btn'); b.appendChild(opfUiEl('span', '', label == null ? '' : label));
  if (o.title) b.title = String(o.title);
  return opfUiOn(b, 'click', o.onClick);
}
// 页内子标签：tabs 项为 {id,label}，active 为当前 id，onPick(id) 回调
function opfUiSubtabs(tabs, active, onPick) {
  var box = opfUiEl('div', 'opf-subtabs'); box.setAttribute('data-opf', 'subtabs');
  (tabs || []).forEach(function (t, i) {
    if (!t) return;
    var id = t.id != null ? t.id : String(i);
    var b = opfUiEl('button', 'opf-subtab' + (id === active ? ' is-active' : ''));
    b.type = 'button'; b.setAttribute('data-id', String(id)); b.appendChild(opfUiEl('span', '', t.label || ''));
    opfUiOn(b, 'click', function () { if (onPick) onPick(id); });
    box.appendChild(b);
  });
  return box;
}
// 工具条：search 为占位文案（给了才出输入框），actions 支持节点或 {label,danger,onClick}
function opfUiToolbar(opts) {
  var o = opts || {};
  var box = opfUiEl('div', 'opf-toolbar'); box.setAttribute('data-opf', 'toolbar');
  if (o.search != null) {
    var inp = opfUiEl('input', 'opf-search');
    inp.type = 'search'; inp.placeholder = String(o.search); inp.setAttribute('aria-label', String(o.search) || '搜索');
    opfUiOn(inp, 'input', function () { if (o.onSearch) o.onSearch(inp.value); });
    box.appendChild(inp);
  }
  var acts = o.actions || [];
  for (var i = 0; i < acts.length; i++) { var a = opfUiAction(acts[i]); if (a) box.appendChild(a); }
  return box;
}
// 左列表条目：title / sub / tags / selected / overCap / onClick
function opfUiListItem(opts) {
  var o = opts || {};
  var it = opfUiEl('div', 'opf-list-item' + (o.selected ? ' is-selected' : '') + (o.overCap ? ' is-over-cap' : ''));
  it.setAttribute('data-opf', 'list-item');
  var main = opfUiEl('div', 'opf-list-main'); main.appendChild(opfUiEl('div', 'opf-list-title', o.title || ''));
  if (o.sub) main.appendChild(opfUiEl('div', 'opf-list-sub', o.sub));
  it.appendChild(main);
  (o.tags || []).forEach(function (t) {
    if (t == null) return;
    var tag = opfUiEl('span', 'opf-tag' + (t.tone ? ' is-' + t.tone : '')); tag.textContent = String(t.label != null ? t.label : t);
    it.appendChild(tag);
  });
  return opfUiOn(it, 'click', o.onClick);
}
// 开关：.opf-switch 内原生 input[type=checkbox]（03b 的滑轨 ::after 靠它）
function opfUiSwitch(opts) {
  var o = opts || {};
  var lab = opfUiEl('label', 'opf-switch'); lab.setAttribute('data-opf', 'switch');
  var inp = opfUiEl('input'); inp.type = 'checkbox'; inp.checked = !!o.checked;
  opfUiOn(inp, 'change', function () { if (o.onChange) o.onChange(!!inp.checked); });
  lab.appendChild(inp); lab.appendChild(document.createTextNode(' ' + (o.label || '')));
  return lab;
}
// 分段手风琴：<details class="opf-seg">，summary 里放序号/段名/说明/状态，右侧一个操作按钮
// opts: { id, idx, title, hint, tag, tagTone, filled, open, action:{label,title,onClick}, body, onToggle }
function opfUiSegment(opts) {
  var o = opts || {};
  var d = opfUiEl('details', 'opf-seg' + (o.filled ? ' is-filled' : ''));
  d.setAttribute('data-opf', 'segment');
  if (o.id) d.id = o.id;
  var sum = opfUiEl('summary');
  var head = opfUiEl('span', 'opf-seg-head');
  if (o.idx != null) head.appendChild(opfUiEl('span', 'opf-seg-idx', o.idx));
  head.appendChild(opfUiEl('span', 'opf-seg-title', o.title || ''));
  if (o.hint) head.appendChild(opfUiEl('span', 'opf-seg-hint', o.hint));
  sum.appendChild(head);
  var ctrl = opfUiEl('span', 'opf-seg-ctrl');
  if (o.tag) ctrl.appendChild(opfUiEl('span', 'opf-tag' + (o.tagTone ? ' is-' + o.tagTone : ''), o.tag));
  if (o.action && o.action.label != null) {
    var b = opfUiEl('button', 'opf-btn'); b.type = 'button'; b.setAttribute('data-opf', 'btn');
    b.appendChild(opfUiEl('span', '', o.action.label));
    if (o.action.title) b.title = String(o.action.title);
    // 顶栏按钮不许连带折叠：吞掉冒泡与默认行为
    opfUiOn(b, 'click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      if (ev && ev.preventDefault) ev.preventDefault();
      if (o.action.onClick) o.action.onClick(ev);
    });
    ctrl.appendChild(b);
  }
  sum.appendChild(ctrl);
  d.appendChild(sum);
  var body = opfUiEl('div', 'opf-seg-body');
  opfUiAppend(body, o.body);
  d.appendChild(body);
  if (o.open) d.open = true;
  if (o.onToggle) opfUiOn(d, 'toggle', function () { o.onToggle(!!d.open); });
  return d;
}
// 空状态：标题 + 说明 + 可选操作
function opfUiEmpty(opts) {
  var o = opts || {};
  var box = opfUiEl('div', 'opf-empty'); box.setAttribute('data-opf', 'empty'); box.appendChild(opfUiEl('div', 'opf-empty-title', o.title || ''));
  if (o.desc) { var desc = opfUiEl('div', '', o.desc); desc.setAttribute('data-opf', 'empty-desc'); box.appendChild(desc); }
  var act = opfUiAction(o.action);
  if (act) box.appendChild(act);
  return box;
}
// 聊天立牌：speaker / text / foot / user（用户侧靠 .is-user 右对齐）
function opfUiDialogue(opts) {
  var o = opts || {};
  var d = opfUiEl('div', 'opf-dialogue' + (o.user ? ' is-user' : ''));
  d.setAttribute('data-opf', 'dialogue');
  if (o.speaker) d.appendChild(opfUiEl('div', 'opf-speaker', o.speaker)); d.appendChild(opfUiEl('div', 'opf-dialogue-text', o.text == null ? '' : o.text));
  if (o.foot != null) {
    var f = opfUiEl('div', 'opf-dialogue-foot'); var items = typeof o.foot === 'string' ? [o.foot] : (o.foot || []);
    for (var i = 0; i < items.length; i++) f.appendChild(opfUiEl('span', '', items[i]));
    d.appendChild(f);
  }
  return d;
}
