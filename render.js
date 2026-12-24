

const W = 1080, H = 1920;
const ANCHOR = { top: 0.16, middle: 0.5, bottom: 0.78 };

const TEMPLATES = {
  bottom: { anchor: 'last', y: 1397, size: 158, dim: { on: true, pos: 'bottom', layers: 1, scaleY: 2, opacity: 1 } },
  top:    { anchor: 'first', y: 428, size: 158, dim: { on: true, pos: 'top', layers: 1, scaleY: 1.75, opacity: 0.8 } },
};
const LEAD = 0.68;
const FIXED_W = 0.86 * W;
const INK = 0.5;
const MAX_W = 0.96 * W;

function fontStr(px, weight) {
  return `${Math.round(px)}px ${weight === 'R' ? 'NyjoaR' : 'NyjoaB'}`;
}

function strokeFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l < 0.3 ? '#FFFFFF' : '#000000';
}

function layout(ctx, text, styles, o) {
  const chars = Array.from(text);
  const raw = [];
  let line = { runs: [], w: 0, maxPx: 0 };
  const two = text.trim().includes('\n');
  let row = 0;
  chars.forEach((ch, i) => {
    if (ch === '\n') { row++; raw.push(line); line = { runs: [], w: 0, maxPx: 0 }; return; }
    const st = (styles && styles[i]) || {};
    const lead = o.lead && two && row === 0;
    const px = o.size * (st.s || 1) * (lead ? LEAD : 1);
    const color = st.c || (lead && o.leadColor) || null;
    const last = line.runs[line.runs.length - 1];
    if (last && last.px === px && last.color === color) last.text += ch;
    else line.runs.push({ text: ch, px, color });
  });
  raw.push(line);
  const lines = raw.filter((l) => l.runs.length);
  let widest = 0;
  for (const l of lines) {
    l.w = 0; l.maxPx = 0;
    for (const r of l.runs) {
      ctx.font = fontStr(r.px, o.weight);
      r.w = ctx.measureText(r.text).width;
      l.w += r.w; l.maxPx = Math.max(l.maxPx, r.px);
    }
    widest = Math.max(widest, l.w);
  }
  const k = o.maxW && widest > o.maxW ? o.maxW / widest : 1;
  if (k < 1) for (const l of lines) {
    l.w *= k; l.maxPx *= k;
    for (const r of l.runs) { r.w *= k; r.px *= k; }
  }
  const gap = o.lineGap || 1.08;
  let h = 0;
  for (const l of lines) { l.h = l.maxPx * gap; h += l.h; }
  return { lines, w: lines.reduce((m, l) => Math.max(m, l.w), 0), h, k };
}

function drawBlock(ctx, L, cx, top, o) {
  let y = top;
  for (const l of L.lines) {
    const base = y + (l.h - l.maxPx) / 2 + l.maxPx * 0.86;
    const x0 = o.align === 'left' ? cx - L.w / 2 : cx - l.w / 2;
    if (o.box) {
      const padX = l.maxPx * 0.22, padY = l.maxPx * 0.06;
      ctx.fillStyle = o.boxColor;
      ctx.fillRect(x0 - padX, y + padY, l.w + padX * 2, l.h - padY);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    if (o.stroke > 0 && !o.box) {
      let x = x0;
      for (const r of l.runs) {
        ctx.font = fontStr(r.px, o.weight);
        ctx.lineWidth = o.stroke * 2;
        ctx.strokeStyle = strokeFor(r.color || o.color);
        ctx.strokeText(r.text, x, base);
        x += r.w;
      }
    }
    let x = x0;
    for (const r of l.runs) {
      ctx.font = fontStr(r.px, o.weight);
      ctx.fillStyle = r.color || o.color;
      ctx.fillText(r.text, x, base);
      x += r.w;
    }
    y += l.h;
  }
}

function drawPlaceholder(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d9d4cc');
  g.addColorStop(1, '#a9a197');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.font = '64px NyjoaR';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('[배경] 탭에서 사진을 골라주세요', W / 2, H * 0.44);
}

function drawBg(ctx, img, t) {
  const base = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const s = base * t.z;
  const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
  ctx.drawImage(img, (W - dw) / 2 + t.x, (H - dh) / 2 + t.y, dw, dh);
}

function drawDim(ctx, dim, d) {
  if (!d.on || !dim) return;
  const h = W * dim.naturalHeight / dim.naturalWidth * d.scaleY;
  for (let i = 0; i < d.layers; i++) {
    ctx.save();
    ctx.globalAlpha = d.opacity == null ? 1 : d.opacity;
    if (d.pos === 'top') {
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(dim, 0, 0, W, h);
    } else {
      ctx.drawImage(dim, 0, H - h, W, h);
    }
    ctx.restore();
  }
}

function fixedY(L, tpl) {
  const first = L.lines[0], last = L.lines[L.lines.length - 1];
  return tpl.anchor === 'first'
    ? tpl.y - first.h * INK + L.h / 2
    : tpl.y + last.h * (1 - INK) - L.h / 2;
}

function render(ctx, s, assets) {
  const hits = [];
  ctx.clearRect(0, 0, W, H);
  if (assets.bg) drawBg(ctx, assets.bg, s.bg); else drawPlaceholder(ctx);
  drawDim(ctx, assets.dim, s.dim);

  const tpl = TEMPLATES[s.mode];
  s.texts.forEach((t, idx) => {
    const fixed = !!(tpl && t.title);
    const o = { size: t.size, weight: t.weight, maxW: fixed ? FIXED_W : MAX_W, align: t.align, lead: t.lead, leadColor: t.leadColor, lineGap: t.lead ? 1.14 : 1.08, color: t.color,
                stroke: t.box ? 0 : t.stroke, box: t.box, boxColor: t.boxColor };
    const L = layout(ctx, t.text, t.styles, o);
    if (!L.lines.length) { hits.push(null); return; }
    if (fixed) { t.x = W / 2; t.y = fixedY(L, tpl); }
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate((t.rot || 0) * Math.PI / 180);
    drawBlock(ctx, L, 0, -L.h / 2, o);
    ctx.restore();
    const pad = Math.max(24, t.size * 0.2);
    hits.push({ idx, x: t.x - L.w / 2 - pad, y: t.y - L.h / 2 - pad / 2, w: L.w + pad * 2, h: L.h + pad,
                cx: t.x, cy: t.y, rot: t.rot || 0, k: L.k });
  });
  return hits;
}

function drawSelection(octx, h) {
  octx.clearRect(0, 0, W, H);
  if (!h) return;
  octx.save();
  octx.translate(h.cx, h.cy);
  octx.rotate(h.rot * Math.PI / 180);
  octx.translate(-h.cx, -h.cy);
  octx.lineWidth = 5;
  octx.setLineDash([18, 12]);
  octx.strokeStyle = 'rgba(0,0,0,.55)';
  octx.strokeRect(h.x, h.y + 3, h.w, h.h);
  octx.strokeStyle = '#FFD700';
  octx.strokeRect(h.x, h.y, h.w, h.h);
  octx.restore();
}

function hitTest(hits, p) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (!h) continue;
    const a = -h.rot * Math.PI / 180;
    const dx = p.x - h.cx, dy = p.y - h.cy;
    const x = h.cx + dx * Math.cos(a) - dy * Math.sin(a);
    const y = h.cy + dx * Math.sin(a) + dy * Math.cos(a);
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}
