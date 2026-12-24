

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const LS_STATE = 'nyathumb.v2';
const LS_PRESETS = 'nyathumb.presets';
const LS_COLORS = 'nyathumb.colors';

const PALETTE = ['#F5F23C', '#3CF028', '#A8F270', '#32F0C2', '#40EAEE', '#D96EF8', '#FA3840', '#F07C48', '#FFFFFF', '#111111'];
const BOX_COLORS = ['#E05AA0', '#111111', '#FFFFFF', '#F5F23C', '#7B5CFF', '#32F0C2'];
const MAX_LAYERS = 6;

const KINDS = {
  text:   { text: '문구', color: '#F5F23C', size: 125, stroke: 6 },
  kicker: { text: '머리말', color: '#FFFFFF', size: 70, stroke: 5 },
  box:    { text: '상자 띠 문구', color: '#FFFFFF', size: 68, stroke: 0, box: true },
  tilt:   { text: '기울인 문구', color: '#111111', size: 62, stroke: 4, rot: -15 },
};

function newLayer(kind, over = {}) {
  const k = KINDS[kind];
  return { text: k.text, styles: [], color: k.color, size: k.size, stroke: k.stroke, weight: 'B',
           align: 'center', lead: false, leadColor: '#32F0C2',
           box: !!k.box, boxColor: '#E05AA0', rot: k.rot || 0, x: W / 2, y: H * ANCHOR.middle, ...over };
}

const titleStyle = (mode) => ({ title: true, size: TEMPLATES[mode].size, stroke: 6, weight: 'B', rot: 0,
                                box: false, align: 'left', lead: true });

const fresh = () => ({
  mode: 'bottom',
  bg: { x: 0, y: 0, z: 1 },
  dim: { ...TEMPLATES.bottom.dim, follow: true },
  texts: [newLayer('text', { text: '제목을 써 주세요', ...titleStyle('bottom') })],
  active: 0,
});

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch { return fallback; }
}
function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }

const state = fresh();
const saved = load(LS_STATE, null);
if (saved) {
  state.mode = TEMPLATES[saved.mode] ? saved.mode : 'free';
  Object.assign(state.dim, saved.dim);
  if (Array.isArray(saved.texts)) state.texts = saved.texts.map((t) => ({ align: 'center', lead: false, leadColor: '#32F0C2', ...t }));
  state.active = Math.max(0, Math.min(saved.active || 0, state.texts.length - 1));
}
state.texts.forEach(syncStyles);

const assets = { bg: null, dim: null };
const cv = $('#cv'), ctx = cv.getContext('2d');
const octx = $('#ov').getContext('2d');
let hits = [];
let ready = false;
let tab = 'bg';

const cur = () => state.texts[state.active];
const locked = (l) => !!(l && l.title && TEMPLATES[state.mode]);

function getP(p) {
  if (p.startsWith('L.')) { const l = cur(); return l ? l[p.slice(2)] : 0; }
  return p.split('.').reduce((o, k) => o[k], state);
}
function setP(p, v) {
  if (p.startsWith('L.')) { const l = cur(); if (l) l[p.slice(2)] = v; return; }
  const ks = p.split('.'), last = ks.pop();
  ks.reduce((o, k) => o[k], state)[last] = v;
  if (p === 'dim.pos') state.dim.follow = false;
}

let raf = 0, saveT = 0;
function draw() {
  if (!ready || raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    hits = render(ctx, state, assets);
    drawSelection(octx, tab === 'text' ? hits[state.active] : null);
    const h = hits[state.active];
    $('#shrink-hint').hidden = !(h && h.k < 0.97);
  });
}
function changed() {
  draw();
  syncUI();
  clearTimeout(saveT);
  saveT = setTimeout(() => store(LS_STATE, { mode: state.mode, dim: state.dim, texts: state.texts, active: state.active }), 300);
}

const plain = (t) => !t.box && Math.abs(t.rot || 0) < 10;
function titleIndex() {
  const i = state.texts.findIndex((t) => t.title);
  const other = state.texts.some((t) => !t.title && plain(t) && t.text.trim());
  if (i >= 0 && (state.texts[i].text.trim() || !other)) return i;
  let best = -1;
  state.texts.forEach((t, j) => { if (plain(t) && t.text.trim() && (best < 0 || t.size > state.texts[best].size)) best = j; });
  return best;
}
function setMode(m) {
  drag = pinch = null;
  if (m === 'free' && TEMPLATES[state.mode]) {
    hits = render(ctx, state, assets);
    hits.forEach((h) => { const t = h && state.texts[h.idx]; if (t && t.title) t.size *= h.k; });
  }
  state.mode = m;
  const tpl = TEMPLATES[m];
  if (tpl) {
    let i = titleIndex();
    if (i < 0) {
      state.texts.unshift(newLayer('text', { text: '제목을 써 주세요' }));
      syncStyles(state.texts[0]);
      i = 0;
    }
    const title = state.texts[i];
    if (!title.title) {
      state.texts = state.texts.filter((t) => !t.title);
      i = state.texts.indexOf(title);
    }
    const y0 = title.y;
    Object.assign(title, titleStyle(m));
    state.texts[i].styles.forEach((st) => delete st.s);
    Object.assign(state.dim, tpl.dim, { follow: true });
    hits = render(ctx, state, assets);
    const dy = title.y - y0;
    state.texts.forEach((t) => { if (t !== title && plain(t)) t.y = clamp(t.y + dy, 80, H - 80); });
    state.active = i;
    sel = null;
    ta.value = cur().text;
  }
  changed();
}
$('#modes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });

function fit() {
  const st = $('#stage');
  const cs = getComputedStyle(st);
  const aw = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let h = ah, w = h * 9 / 16;
  if (w > aw) { w = aw; h = w * 16 / 9; }
  $('#frame').style.width = `${Math.floor(w)}px`;
  $('#frame').style.height = `${Math.floor(h)}px`;
}
new ResizeObserver(fit).observe($('#stage'));

function showTab(t) {
  if (!$(`.pane[data-pane="${t}"]`)) t = 'bg';
  tab = t;
  $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $$('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === t));
  store('nyathumb.tab', t);
  requestAnimationFrame(fit);
  draw();
}
$('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); });

$$('.seg[data-bind]').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (seg.dataset.bind === 'dim.pos' && TEMPLATES[state.mode]) {
      if (b.dataset.v === state.mode) return;
      const { layers, scaleY, opacity } = state.dim;
      setMode(b.dataset.v);
      Object.assign(state.dim, { layers, scaleY, opacity });
      changed();
      return;
    }
    setP(seg.dataset.bind, 'num' in seg.dataset ? Number(b.dataset.v) : b.dataset.v);
    changed();
  });
});
$$('input[type="checkbox"][data-bind]').forEach((el) => {
  el.addEventListener('change', () => { setP(el.dataset.bind, el.checked); changed(); });
});
$$('input[type="range"][data-bind]').forEach((el) => {
  el.addEventListener('input', () => { setP(el.dataset.bind, Number(el.value)); changed(); });
});

const fmt = { 'bg.z': (v) => `${v.toFixed(2)}×`, 'dim.scaleY': (v) => `${v.toFixed(2)}×`,
              'dim.opacity': (v) => `${Math.round(v * 100)}%`,
              'L.size': (v) => `${Math.round(v)}px`, 'L.stroke': (v) => `${v}px`, 'L.rot': (v) => `${Math.round(v)}°` };

function syncUI() {
  $$('.seg[data-bind]').forEach((seg) => {
    const v = getP(seg.dataset.bind);
    $$('button', seg).forEach((b) => b.classList.toggle('on', String(v) === b.dataset.v));
  });
  $$('input[type="checkbox"][data-bind]').forEach((el) => { el.checked = !!getP(el.dataset.bind); });
  $$('input[type="range"][data-bind]').forEach((el) => {
    if (document.activeElement !== el) el.value = getP(el.dataset.bind);
  });
  $$('[data-out]').forEach((el) => { const p = el.dataset.out; el.textContent = (fmt[p] || String)(getP(p)); });
  $$('#modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
  const l = cur(), lock = locked(l);
  $$('[data-free]').forEach((el) => { el.hidden = lock; });
  $('#lock-hint').hidden = !lock;
  $('[data-add="kicker"]').hidden = state.mode !== 'free';
  const two = !!l && l.text.trim().includes('\n');
  $('#lead-switch').hidden = !two;
  $('#lead-field').hidden = !two || !l.lead;
  $('#layer-edit').hidden = !l;
  $('#no-layer').hidden = !!l;
  $('#box-field').hidden = !l || !l.box || lock;
  $$('[data-add]').forEach((b) => { b.disabled = state.texts.length >= MAX_LAYERS; });
  renderLayers();
  renderSwatches();
  renderSelection();
}

function renderLayers() {
  $('#layers').replaceChildren(...state.texts.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `layer${i === state.active ? ' on' : ''}`;
    b.dataset.i = i;
    const dot = document.createElement('i');
    dot.style.background = t.box ? t.boxColor : t.color;
    b.append(dot, t.text.replace('\n', ' ') || '(빈 글자)');
    return b;
  }));
}
$('#layers').addEventListener('click', (e) => {
  const b = e.target.closest('.layer'); if (!b) return;
  select(Number(b.dataset.i));
});

function select(i) {
  if (state.active === i) return;
  state.active = i;
  sel = null;
  ta.value = cur() ? cur().text : '';
  changed();
}

$$('[data-add]').forEach((b) => b.addEventListener('click', () => {
  if (state.texts.length >= MAX_LAYERS) return;
  const kind = b.dataset.add;
  const over = {};
  hits = render(ctx, state, assets);
  const h = hits[state.active];
  if (kind === 'kicker' && h) { over.x = h.cx; over.y = h.y - 30; }
  else if (kind === 'tilt') { over.x = W * 0.72; over.y = H * 0.3; }
  state.texts.push(newLayer(kind, over));
  state.active = -1;
  select(state.texts.length - 1);
}));

$('#btn-dup').addEventListener('click', () => {
  const l = cur(); if (!l || state.texts.length >= MAX_LAYERS) return;
  state.texts.push({ ...JSON.parse(JSON.stringify(l)), title: false, x: l.x + 40, y: l.y + 60 });
  state.active = -1;
  select(state.texts.length - 1);
});
$('#btn-front').addEventListener('click', () => {
  const l = cur(); if (!l) return;
  state.texts.splice(state.active, 1);
  state.texts.push(l);
  state.active = -1;
  select(state.texts.length - 1);
});
$('#btn-del').addEventListener('click', () => {
  if (!cur() || locked(cur())) return;
  state.texts.splice(state.active, 1);
  const next = Math.max(0, state.active - 1);
  state.active = -1;
  if (state.texts.length) select(next);
  else { state.active = 0; ta.value = ''; changed(); }
});

$('#snap').addEventListener('click', (e) => {
  const b = e.target.closest('button'); const l = cur(); if (!b || !l) return;
  const v = b.dataset.v;
  if (v === 'center') { l.x = W / 2; changed(); return; }
  l.y = H * ANCHOR[v];
  l.x = W / 2;
  if (state.dim.follow) {
    if (v === 'middle') state.dim.on = false;
    else { state.dim.on = true; state.dim.pos = v; }
  }
  changed();
});

const ta = $('#main-text');
ta.value = cur() ? cur().text : '';

function syncStyles(l) {
  const n = Array.from(l.text).length;
  const st = l.styles || [];
  l.styles = Array.from({ length: n }, (_, i) => st[i] || {});
}

ta.addEventListener('input', () => {
  const l = cur(); if (!l) return;
  let v = ta.value;
  const ls = v.split('\n');
  if (ls.length > 2) { v = `${ls[0]}\n${ls.slice(1).join(' ')}`; ta.value = v; }
  const a = Array.from(l.text), b = Array.from(v);
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const inherit = { ...(l.styles[p - 1] || {}) };
  const ins = Array.from({ length: b.length - p - q }, () => ({ ...inherit }));
  l.styles = [...l.styles.slice(0, p), ...ins, ...l.styles.slice(a.length - q)];
  l.text = v;
  sel = null;
  changed();
});

let sel = null;
const cp = (u16) => Array.from(ta.value.slice(0, u16)).length;
document.addEventListener('selectionchange', () => {
  if (document.activeElement !== ta) return;
  const s = ta.selectionStart, e = ta.selectionEnd;
  sel = s !== e ? [cp(s), cp(e)] : null;
  renderSelection();
  renderSwatches();
});
$('#sel-clear').addEventListener('click', () => { sel = null; ta.setSelectionRange(0, 0); ta.blur(); changed(); });

function renderSelection() {
  const l = cur();
  if (!l) sel = null;
  $('#sel-chip').hidden = !sel;
  $('#color-scope').textContent = sel ? '선택한 글자만' : '전체';
  $$('#sel-scale button').forEach((b) => { b.disabled = !sel; b.classList.remove('on'); });
  if (sel) {
    $('#sel-text').textContent = `"${Array.from(l.text).slice(sel[0], sel[1]).join('').replace('\n', ' ')}"`;
    const s0 = l.styles[sel[0]] || {};
    $$('#sel-scale button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === (s0.s || 1)));
  }
}

function applyToSel(fn) {
  const l = cur();
  for (let i = sel[0]; i < sel[1]; i++) l.styles[i] = fn({ ...l.styles[i] });
}

$('#sel-scale').addEventListener('pointerdown', (e) => e.preventDefault());
$('#sel-scale').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !sel) return;
  const s = Number(b.dataset.v);
  applyToSel((st) => { if (s === 1) delete st.s; else st.s = s; return st; });
  changed();
});

const myColors = () => load(LS_COLORS, []);

function swatch(c, on, mine) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `sw${on ? ' on' : ''}${mine ? ' mine' : ''}`;
  b.style.background = c;
  b.dataset.c = c;
  b.setAttribute('aria-label', c);
  return b;
}

function renderSwatches() {
  const l = cur(); if (!l) return;
  const all = [...PALETTE, ...myColors()];
  const now = sel ? (l.styles[sel[0]] || {}).c || l.color : l.color;
  $('#main-swatches').replaceChildren(...all.map((c, i) => swatch(c, c.toUpperCase() === now.toUpperCase(), i >= PALETTE.length)));
  $('#lead-swatches').replaceChildren(...all.map((c, i) => swatch(c, c.toUpperCase() === (l.leadColor || l.color).toUpperCase(), i >= PALETTE.length)));
  const boxes = [...BOX_COLORS, ...myColors()];
  $('#box-swatches').replaceChildren(...boxes.map((c, i) => swatch(c, c.toUpperCase() === l.boxColor.toUpperCase(), i >= BOX_COLORS.length)));
  syncPick('main', now, all);
  syncPick('lead', l.leadColor || l.color, all);
  syncPick('box', l.boxColor, boxes);
}

function syncPick(id, now, list) {
  const el = $(`#${id}-pick`);
  if (document.activeElement !== el) el.value = now.toLowerCase();
  el.parentElement.style.setProperty('--now', now);
  el.parentElement.classList.toggle('on', !list.some((c) => c.toUpperCase() === now.toUpperCase()));
}

$('#main-swatches').addEventListener('pointerdown', (e) => e.preventDefault());
$('#main-swatches').addEventListener('click', (e) => {
  const b = e.target.closest('.sw'); if (b) setMain(b.dataset.c);
});
function setMain(c) {
  const l = cur(); if (!l) return;
  if (sel) applyToSel((st) => { if (c === l.color) delete st.c; else st.c = c; return st; });
  else { l.color = c; l.styles.forEach((st) => delete st.c); }
  changed();
}
$('#lead-swatches').addEventListener('click', (e) => {
  const b = e.target.closest('.sw'); if (b) setLead(b.dataset.c);
});
function setLead(c) {
  const l = cur(); if (!l) return;
  l.leadColor = c;
  const n = Array.from(l.text.split('\n')[0]).length;
  l.styles.slice(0, n).forEach((st) => delete st.c);
  changed();
}
$('#box-swatches').addEventListener('click', (e) => {
  const b = e.target.closest('.sw'); if (b) setBox(b.dataset.c);
});
function setBox(c) { const l = cur(); if (l) { l.boxColor = c; changed(); } }
[['main', setMain], ['lead', setLead], ['box', setBox]].forEach(([id, set]) => {
  $(`#${id}-pick`).addEventListener('input', (e) => set(e.target.value.toUpperCase()));
});

$('#btn-mycolor').addEventListener('click', () => {
  const c = $('#mycolor').value.toUpperCase();
  const list = myColors().filter((x) => x !== c);
  list.push(c);
  store(LS_COLORS, list.slice(-4));
  changed();
});

$('#file').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image();
  img.onload = () => {
    if (assets.bg) URL.revokeObjectURL(assets.bg.src);
    assets.bg = img;
    state.bg = { x: 0, y: 0, z: 1 };
    changed();
  };
  img.src = URL.createObjectURL(f);
  e.target.value = '';
});
$('#btn-fit').addEventListener('click', () => { state.bg = { x: 0, y: 0, z: 1 }; changed(); });

const ptrs = new Map();
let drag = null, pinch = null;

function toCanvas(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const grab = (p) => (tab === 'bg' ? null : hitTest(hits, p));

function startDrag(p) {
  const h = grab(p);
  if (h) {
    select(h.idx);
    const l = cur();
    if (locked(l)) { drag = { kind: 'bg', start: p, orig: { ...state.bg } }; return; }
    drag = { kind: 'text', start: p, orig: { x: l.x, y: l.y } };
  } else {
    drag = { kind: 'bg', start: p, orig: { ...state.bg } };
  }
}

cv.addEventListener('pointerdown', (e) => {
  try { cv.setPointerCapture(e.pointerId); } catch {}
  const p = toCanvas(e);
  ptrs.set(e.pointerId, p);
  if (ptrs.size === 1) startDrag(p);
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const l = cur();
    const onText = drag && drag.kind === 'text' && l;
    pinch = { d0: dist(a, b), a0: angle(a, b), onText, z0: state.bg.z,
              s0: onText ? l.size : 0, r0: onText ? l.rot : 0 };
  }
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const p = toCanvas(e);
  ptrs.set(e.pointerId, p);
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const k = dist(a, b) / pinch.d0;
    if (pinch.onText) {
      const l = cur();
      l.size = Math.round(clamp(pinch.s0 * k, 30, 300));
      let r = pinch.r0 + (angle(a, b) - pinch.a0);
      r = ((r + 180) % 360 + 360) % 360 - 180;
      l.rot = Math.abs(r) < 3 ? 0 : Math.round(clamp(r, -45, 45));
    } else {
      state.bg.z = clamp(pinch.z0 * k, 0.3, 4);
    }
    draw();
    return;
  }
  if (!drag) return;
  const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
  if (drag.kind === 'bg') { state.bg.x = drag.orig.x + dx; state.bg.y = drag.orig.y + dy; }
  else {
    const l = cur();
    const x = drag.orig.x + dx;
    l.x = Math.abs(x - W / 2) < 18 ? W / 2 : x;
    l.y = drag.orig.y + dy;
  }
  draw();
});
function endPtr(e) {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (ptrs.size === 0) { drag = null; changed(); }
  else if (ptrs.size === 1) startDrag([...ptrs.values()][0]);
}
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);

cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const h = grab(toCanvas(e));
  const k = Math.exp(-e.deltaY * 0.0015);
  if (h && !locked(state.texts[h.idx])) { select(h.idx); cur().size = Math.round(clamp(cur().size * k, 30, 300)); }
  else state.bg.z = clamp(state.bg.z * k, 0.3, 4);
  changed();
}, { passive: false });

$('#btn-guide').addEventListener('click', (e) => {
  const on = $('#guide').hidden;
  $('#guide').hidden = !on;
  e.currentTarget.setAttribute('aria-pressed', String(on));
});

$('#btn-reset').addEventListener('click', () => { $('#reset-sheet').hidden = false; });
$('#reset-sheet').addEventListener('click', (e) => {
  const b = e.target.closest('[data-reset]');
  if (!b && e.target !== e.currentTarget) return;
  $('#reset-sheet').hidden = true;
  const how = b ? b.dataset.reset : 'cancel';
  if (how === 'cancel') return;
  assets.bg = null;
  if (how === 'all') {
    Object.assign(state, fresh());
  } else {
    state.bg = { x: 0, y: 0, z: 1 };
    const first = state.texts[Math.max(0, titleIndex())];
    state.texts = first ? [{ ...first, text: '', styles: [] }] : [newLayer('text', { y: H * ANCHOR.bottom })];
    state.active = 0;
    if (TEMPLATES[state.mode]) state.texts[0].title = true;
  }
  ta.value = cur() ? cur().text : '';
  sel = null;
  changed();
  showTab('bg');
});

const STYLE_KEYS = ['color', 'size', 'stroke', 'weight', 'box', 'boxColor', 'rot', 'x', 'y', 'align', 'lead', 'leadColor'];
function renderPresets() {
  const list = load(LS_PRESETS, []);
  $('#presets').replaceChildren(...list.map((p, i) => {
    const el = document.createElement('span');
    el.className = 'preset';
    el.innerHTML = `<button type="button" data-apply="${i}"></button><button type="button" data-rm="${i}" aria-label="지우기">✕</button>`;
    el.firstChild.textContent = p.name;
    return el;
  }));
}
$('#btn-preset-save').addEventListener('click', () => {
  const l = cur(); if (!l) return;
  const where = l.y < H / 3 ? '상단' : l.y > H * 2 / 3 ? '하단' : '중간';
  const name = $('#preset-name').value.trim() ||
    `${where} · 딤${state.dim.on ? `${state.dim.layers}겹×${state.dim.scaleY}` : '없음'}`;
  const style = {};
  STYLE_KEYS.forEach((k) => { style[k] = l[k]; });
  const list = load(LS_PRESETS, []);
  list.push({ name, mode: locked(l) ? state.mode : 'free', dim: { ...state.dim }, style });
  store(LS_PRESETS, list);
  $('#preset-name').value = '';
  renderPresets();
});
$('#presets').addEventListener('click', (e) => {
  const list = load(LS_PRESETS, []);
  const a = e.target.closest('[data-apply]'), r = e.target.closest('[data-rm]');
  if (a) {
    const p = list[a.dataset.apply];
    if (TEMPLATES[p.mode]) setMode(p.mode);
    else if (locked(cur())) setMode('free');
    Object.assign(state.dim, p.dim);
    const l = cur();
    if (l && p.style) { Object.assign(l, { align: 'center', lead: false }, p.style); l.styles.forEach((st) => delete st.c); }
    changed();
  } else if (r) {
    list.splice(r.dataset.rm, 1);
    store(LS_PRESETS, list);
    renderPresets();
  }
});

$('#btn-export').addEventListener('click', async () => {
  hits = render(ctx, state, assets);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `nyadays-thumb-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }

  const url = URL.createObjectURL(blob);
  $('#out-img').src = url;
  $('#out-dl').href = url;
  $('#out-dl').download = name;
  $('#out').hidden = false;
});
$('#out-close').addEventListener('click', () => {
  $('#out').hidden = true;
  URL.revokeObjectURL($('#out-img').src);
});

(async function boot() {
  const dim = new Image();
  const dimReady = new Promise((r) => { dim.onload = r; dim.onerror = r; });
  dim.src = 'assets/dim.png';

  await Promise.all([document.fonts.load('100px NyjoaB'), document.fonts.load('100px NyjoaR'), dimReady]);
  assets.dim = dim;
  ready = true;
  $('#loading').hidden = true;
  showTab(load('nyathumb.tab', 'bg'));
  renderPresets();
  fit();
  changed();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
