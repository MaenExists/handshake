// Paints every texture the games use into one atlas at startup. No image files:
// shapes, then noise for surface grain, then shading and a dark outline.
const SIZE = 2048, TAU = Math.PI * 2;

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a, b) => a + (b - a) * rnd();
const canvas = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d')]; };

/** Tileable cloudy noise, dark to light. */
function noise(size, base, octaves) {
  const v = new Float32Array(size * size);
  for (let o = 0, n = base, amp = 1; o < octaves; o++, n *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: n * n }, rnd);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * n, fy = y / size * n, x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      let tx = fx - x0, ty = fy - y0; tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty);
      v[y * size + x] += amp * ((g[y0 * n + x0] * (1 - tx) + g[y0 * n + x1] * tx) * (1 - ty) + (g[y1 * n + x0] * (1 - tx) + g[y1 * n + x1] * tx) * ty);
    }
  }
  let lo = 1e9, hi = -1e9; for (const q of v) { if (q < lo) lo = q; if (q > hi) hi = q; }
  const [c, x] = canvas(size, size), img = x.createImageData(size, size);
  for (let i = 0; i < v.length; i++) { const q = (v[i] - lo) / (hi - lo) * 255; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = q; img.data[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0); return c;
}

/** Closed smooth shape through the midpoints of a polygon. */
function blob(c, pts) {
  const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length;
  c.beginPath(); c.moveTo(...m(pts[n - 1], pts[0]));
  for (let i = 0; i < n; i++) c.quadraticCurveTo(...pts[i], ...m(pts[i], pts[(i + 1) % n]));
  c.closePath();
}
const lin = (c, x0, y0, x1, y1, ...stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
const rad = (c, x, y, r, ...stops) => { const g = c.createRadialGradient(x, y, 0, x, y, r); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
const disc = (c, x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const oval = (c, x, y, rx, ry, fill, rot = 0) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); };
const box = (c, x, y, w, h, r, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const stroke = (c, color, w, ...pts) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
const ball = (c, x, y, r, light, mid, dark) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r); g.addColorStop(0, light); g.addColorStop(0.5, mid); g.addColorStop(1, dark); disc(c, x, y, r, g); };
const shine = (c, x, y, rx, ry, a = 0.75, rot = -0.6) => oval(c, x, y, rx, ry, `rgba(255,255,255,${a})`, rot);

export function paintArt() {
  seed = 7;
  const cloud = noise(256, 4, 5), grain = noise(256, 64, 2);
  const regions = {}, jobs = [];
  const add = (name, w, h, paint) => jobs.push({ name, w, h, paint });

  // Finishing passes. Each only touches pixels the sprite already covers.
  const tools = (cv, c, w, h) => {
    const masked = (draw, mode, alpha) => {
      const [t, x] = canvas(w, h); draw(x); x.globalCompositeOperation = 'destination-in'; x.drawImage(cv, 0, 0);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = mode; c.globalAlpha = alpha; c.drawImage(t, 0, 0); c.restore();
    };
    const tile = (src, s, sy = s) => (x) => { for (let y = 0; y < h; y += 256 * sy) for (let q = 0; q < w; q += 256 * s) x.drawImage(src, q, y, 256 * s, 256 * sy); };
    return {
      grain: (a = 0.5, s = 0.5, sy) => masked(tile(grain, s, sy), 'overlay', a),
      cloud: (a = 0.5, s = 0.5, sy) => masked(tile(cloud, s, sy), 'overlay', a),
      shade: (a = 0.6) => masked((x) => { x.fillStyle = lin(x, w * 0.2, 0, w * 0.75, h, '#ffffff', '#ffffff', '#5a4a86'); x.fillRect(0, 0, w, h); }, 'multiply', a),
      outline: (px = 4, color = '#1b1430') => {
        const [t, x] = canvas(w, h); for (let i = 0; i < 16; i++) x.drawImage(cv, Math.cos(i / 16 * TAU) * px, Math.sin(i / 16 * TAU) * px);
        x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, w, h);
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-over'; c.drawImage(t, 0, 0); c.restore();
      },
    };
  };

  /* ---------- Shared ---------- */
  add('glow', 64, 64, (c) => { c.fillStyle = rad(c, 32, 32, 31, 'rgba(255,255,255,1)', 'rgba(255,255,255,.42)', 'rgba(255,255,255,.1)', 'rgba(255,255,255,0)'); c.fillRect(0, 0, 64, 64); });
  add('shadow', 64, 32, (c) => { c.scale(1, 0.5); c.fillStyle = rad(c, 32, 32, 31, 'rgba(10,6,30,.75)', 'rgba(10,6,30,.4)', 'rgba(10,6,30,0)'); c.fillRect(0, 0, 64, 64); });
  add('chip', 24, 24, (c) => { box(c, 3, 3, 18, 18, 5, lin(c, 0, 0, 24, 24, '#fff', '#c9c9d8')); });
  add('puff', 64, 64, (c) => { for (let i = 0; i < 9; i++) { const a = i * 0.7, x = 32 + Math.cos(a) * 14, y = 32 + Math.sin(a) * 14; c.fillStyle = rad(c, x, y, 17, 'rgba(255,255,255,.6)', 'rgba(255,255,255,0)'); c.fillRect(0, 0, 64, 64); } });
  add('vignette', 128, 96, (c) => { c.scale(1, 0.75); c.fillStyle = rad(c, 64, 64, 90, 'rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,.9)'); c.fillRect(0, 0, 128, 128); });
  add('heart', 56, 52, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, 0, 52, '#ff8fa3', '#ff2e5b', '#b80f3c'); c.beginPath(); c.moveTo(28, 46); c.bezierCurveTo(-8, 22, 8, -2, 28, 14); c.bezierCurveTo(48, -2, 64, 22, 28, 46); c.fill(); shine(c, 17, 16, 6, 4); t.outline(3); });
  add('coin', 80, 80, (c, w, h, t) => { ball(c, 40, 40, 34, '#fff6b8', '#ffcf2e', '#c77800'); c.strokeStyle = '#a85f00'; c.lineWidth = 3; c.beginPath(); c.arc(40, 40, 25, 0, TAU); c.stroke(); star(c, 40, 41, 17, 8, 5, '#fff3a0'); t.grain(0.35, 0.3); shine(c, 26, 22, 9, 4); t.outline(3, '#5e3300'); });
  function star(c, x, y, r1, r2, n, fill) { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? r2 : r1; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill(); }

  const sky = (name, stops, extra) => add(name, 512, 384, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, 0, h, ...stops); c.fillRect(0, 0, w, h); extra?.(c, w, h, t); });
  const cumulus = (c, x, y, s, light = '#fff', dark = '#cfe0f5') => { for (const [a, b, r] of [[-1.5, 0.15, 0.55], [-0.8, -0.25, 0.8], [0, -0.5, 1], [0.8, -0.2, 0.8], [1.5, 0.15, 0.55], [0, 0.1, 0.8]]) disc(c, x + a * s, y + b * s, r * s, rad(c, x + a * s, y + b * s - r * s * 0.4, r * s * 1.4, light, light, dark)); };
  add('cloud', 256, 128, (c) => { cumulus(c, 128, 78, 42); });

  /* ---------- Night run ---------- */
  sky('dusk', ['#1c1147', '#5b1f78', '#d6417e', '#ff8a4c', '#ffd27a'], (c, w, h) => {
    for (let i = 0; i < 90; i++) disc(c, rnd() * w, rnd() * h * 0.4, between(0.4, 1.3), `rgba(255,255,255,${between(0.3, 1)})`);
    disc(c, 256, 300, 74, lin(c, 0, 226, 0, 374, '#fff3b0', '#ff9a56', '#ff4d7a')); c.globalAlpha = 0.45; c.fillStyle = rad(c, 256, 300, 190, '#ffcf8a', 'rgba(255,140,90,0)'); c.fillRect(0, 0, w, h); c.globalAlpha = 1;
    for (let i = 0; i < 9; i++) oval(c, rnd() * w, between(130, 270), between(40, 100), between(3, 8), 'rgba(255,170,190,.35)');
    for (let x = 0; x < w; x += 0) { const bw = between(14, 34), bh = between(18, 74); c.fillStyle = '#3a1a5c'; c.fillRect(x, h - bh, bw, bh); for (let y = h - bh + 5; y < h; y += 7) for (let q = x + 3; q < x + bw - 4; q += 6) if (rnd() < 0.45) { c.fillStyle = rnd() < 0.6 ? '#ffd27a' : '#6be4ff'; c.fillRect(q, y, 2.4, 3); } x += bw; }
  });
  add('road', 256, 256, (c, w, h, t) => {
    c.fillStyle = '#4a4668'; c.fillRect(0, 0, w, h); t.grain(0.75, 0.5); t.cloud(0.5, 1);
    for (let i = 0; i < 7; i++) { let x = rnd() * w, y = rnd() * h; const p = [[x, y]]; for (let k = 0; k < 5; k++) p.push([x += between(-14, 14), y += between(4, 14)]); stroke(c, 'rgba(20,16,40,.5)', 1.2, ...p); }
    c.fillStyle = '#ffd23f'; c.fillRect(2, 0, 6, h); c.fillRect(w - 8, 0, 6, h);
    c.fillStyle = '#f4f1ff'; for (const x of [w / 3, w * 2 / 3]) c.fillRect(x - 3, 20, 6, h / 2); t.grain(0.3, 0.4);
  });
  add('pavement', 128, 256, (c, w, h, t) => { c.fillStyle = '#7d6fa3'; c.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) box(c, x * 32 + 1.5, y * 32 + 1.5, 29, 29, 3, `hsl(${between(250, 275)},24%,${between(52, 64)}%)`); t.grain(0.6, 0.5); t.cloud(0.4, 1); });
  [['#e2495b', '#ffd87a', 'brick'], ['#1fa6a0', '#fff1b0', 'panel'], ['#f0a02c', '#8df0ff', 'brick'], ['#6a55d9', '#ffc46b', 'panel']].forEach(([wall, lit, kind], i) => add(`house${i}`, 192, 320, (c, w, h, t) => {
    c.fillStyle = wall; c.fillRect(0, 0, w, h);
    if (kind === 'brick') { for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * -9; x < w; x += 18) { c.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${between(0, 0.16)})`; c.fillRect(x + 1, y + 1, 16, 6); } } else { c.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 53) c.fillRect(0, y, w, 4); }
    t.cloud(0.45, 1); t.grain(0.4, 0.5);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(0, 0, w, 12); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(0, 12, w, 3);
    for (let y = 30; y < h - 66; y += 46) for (let x = 16; x < w - 20; x += 44) {
      const on = rnd() < 0.68; box(c, x - 3, y - 3, 34, 36, 3, '#2a1c4a'); c.fillStyle = on ? lin(c, x, y, x, y + 30, '#fffbe0', lit) : lin(c, x, y, x + 28, y + 30, '#34507e', '#1d2b55'); c.fillRect(x, y, 28, 30);
      c.fillStyle = '#2a1c4a'; c.fillRect(x + 13, y, 2, 30); c.fillRect(x, y + 14, 28, 2); if (on && rnd() < 0.3) { disc(c, x + 8, y + 24, 5, '#3a2456'); c.fillRect(x + 3, y + 25, 10, 5); }
    }
    const a = ['#ff5fa2', '#ffe14d', '#5df2c0', '#ff7a3d'][i]; for (let x = 0; x < w; x += 24) { c.fillStyle = x % 48 ? '#fff' : a; c.fillRect(x, h - 58, 24, 16); disc(c, x + 12, h - 42, 12, x % 48 ? '#fff' : a); }
    box(c, 14, h - 36, 70, 36, 3, lin(c, 0, h - 36, 0, h, '#fff6c8', lit)); box(c, 112, h - 40, 34, 40, 4, '#3a2456'); disc(c, 139, h - 20, 2.5, '#ffd23f');
  }));
  add('bus-front', 160, 208, (c, w, h, t) => {
    box(c, 4, 4, w - 8, h - 14, 20, lin(c, 0, 0, 0, h, '#ff7a59', '#ff3d5a', '#b5174b')); t.grain(0.25, 0.5); box(c, 16, 38, w - 32, 74, 12, '#241a45'); c.fillStyle = lin(c, 20, 40, 130, 110, '#a8f0ff', '#3f8fd6', '#234a90'); c.beginPath(); c.roundRect(21, 43, w - 42, 64, 9); c.fill();
    c.save(); c.clip(); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(38, 110); c.lineTo(74, 40); c.lineTo(94, 40); c.lineTo(58, 110); c.fill(); c.restore();
    box(c, 34, 12, w - 68, 19, 5, '#241a45'); c.fillStyle = '#ffe14d'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText('EXPRESS', w / 2, 27);
    for (const x of [30, w - 30]) { disc(c, x, 142, 15, '#7a1238'); ball(c, x, 142, 12, '#fff', '#fff6b0', '#ffc93d'); } box(c, 52, 130, w - 104, 26, 5, '#7a1238'); for (let y = 134; y < 154; y += 6) { c.fillStyle = '#ffd0c0'; c.fillRect(57, y, w - 114, 2.5); }
    box(c, 8, 170, w - 16, 16, 7, '#e9e4ff'); for (const x of [18, w - 42]) box(c, x, 184, 24, 22, 6, '#1b1430'); t.outline(3);
  });
  add('bus-side', 384, 208, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, 0, h, '#ff7a59', '#ff3d5a', '#b5174b'); c.fillRect(0, 0, w, h - 12); c.fillStyle = '#ffe14d'; c.fillRect(0, 124, w, 12); t.grain(0.25, 0.5); for (let x = 12; x < w; x += 62) { box(c, x, 34, 52, 66, 8, '#241a45'); box(c, x + 4, 38, 44, 58, 6, lin(c, x, 38, x + 44, 96, '#a8f0ff', '#3f8fd6', '#234a90')); } for (const x of [70, 300]) { disc(c, x, 180, 27, '#1b1430'); disc(c, x, 180, 13, '#b8b2d6'); } });
  add('bus-roof', 160, 128, (c, w, h, t) => { c.fillStyle = '#ff9a7a'; c.fillRect(0, 0, w, h); for (let x = 14; x < w; x += 22) { c.fillStyle = 'rgba(120,10,50,.3)'; c.fillRect(x, 0, 5, h); } t.grain(0.35, 0.5); });
  const stripes = (c, x, y, w, h, a, b) => { c.save(); c.beginPath(); c.roundRect(x, y, w, h, 7); c.clip(); c.fillStyle = a; c.fillRect(x, y, w, h); c.fillStyle = b; for (let q = x - h; q < x + w; q += 36) { c.beginPath(); c.moveTo(q, y + h); c.lineTo(q + h, y); c.lineTo(q + h + 18, y); c.lineTo(q + 18, y + h); c.fill(); } c.restore(); };
  add('barrier', 192, 96, (c, w, h, t) => { for (const x of [22, w - 36]) box(c, x, 20, 14, 72, 4, '#8a84a8'); stripes(c, 6, 18, w - 12, 30, '#fff', '#ff5a1f'); stripes(c, 6, 56, w - 12, 20, '#fff', '#ff5a1f'); t.grain(0.4, 0.4); for (const x of [28, w - 28]) ball(c, x, 11, 9, '#fff', '#ffe14d', '#ff8a00'); t.shade(0.5); t.outline(3); });
  add('gantry', 192, 208, (c, w, h, t) => {
    for (const x of [6, w - 20]) { c.fillStyle = lin(c, x, 0, x + 14, 0, '#d9d4f2', '#7c75a0'); c.fillRect(x, 8, 14, h); }
    box(c, 2, 4, w - 4, 98, 10, '#152a6b'); box(c, 9, 11, w - 18, 84, 7, lin(c, 0, 10, 0, 96, '#22c7ff', '#1466d6')); stripes(c, 9, 74, w - 18, 21, '#ffe14d', '#241a45');
    c.fillStyle = '#fff'; for (const x of [52, 96, 140]) { c.beginPath(); c.moveTo(x - 15, 24); c.lineTo(x + 15, 24); c.lineTo(x + 15, 40); c.lineTo(x + 22, 40); c.lineTo(x, 66); c.lineTo(x - 22, 40); c.lineTo(x - 15, 40); c.fill(); } t.grain(0.25, 0.5); t.outline(3);
  });
  add('helmet', 80, 80, (c, w, h, t) => { ball(c, 40, 42, 32, '#fff', '#37e0d0', '#0b7f9c'); c.save(); c.beginPath(); c.arc(40, 42, 32, 0, TAU); c.clip(); c.fillStyle = '#ffe14d'; c.fillRect(33, 0, 14, 80); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 62, 80, 20); c.restore(); t.grain(0.2, 0.3); shine(c, 26, 26, 8, 5); t.outline(4); });
  add('pack', 96, 112, (c, w, h, t) => { box(c, 8, 8, 80, 96, 24, lin(c, 0, 0, 0, 112, '#ffb03a', '#ff7a1f')); t.grain(0.4, 0.3); box(c, 22, 22, 52, 62, 14, lin(c, 0, 20, 0, 84, '#8a5cff', '#5a2bd0')); box(c, 29, 52, 38, 26, 7, '#4a1fb8'); c.fillStyle = '#ffe14d'; c.fillRect(44, 60, 8, 8); shine(c, 34, 30, 9, 3, 0.5, 0); t.shade(0.6); t.outline(4); });

  /* ---------- Rex ---------- */
  sky('desert', ['#2fb7e8', '#7fdcec', '#ffe9b8', '#ffc98a'], (c, w, h) => { c.fillStyle = rad(c, 390, 120, 200, 'rgba(255,255,220,.9)', 'rgba(255,240,170,.25)', 'rgba(255,240,170,0)'); c.fillRect(0, 0, w, h); disc(c, 390, 120, 34, '#fffbe0'); });
  add('mesa', 512, 160, (c, w, h, t) => { for (const [x, bw, top] of [[40, 130, 40], [210, 90, 74], [330, 150, 22]]) { c.fillStyle = lin(c, 0, top, 0, h, '#ff9a62', '#d9573f', '#a53a4a'); blob(c, [[x - 18, h + 30], [x + 4, top + 28], [x + 12, top], [x + bw * 0.5, top - 5], [x + bw - 12, top], [x + bw, top + 30], [x + bw + 24, h + 30]]); c.fill(); } t.cloud(0.8, 1, 0.14); t.grain(0.4, 0.6); t.shade(0.6); });
  add('dunes', 512, 128, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, 0, h, '#ffcf7d', '#f0a04b'); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 4) c.lineTo(x, 46 + Math.sin(x / w * TAU) * 24 + Math.sin(x / w * TAU * 3 + 1) * 10); c.lineTo(w, h); c.fill(); t.cloud(0.45, 1, 0.3); t.grain(0.35, 0.5); });
  add('sand', 512, 160, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, 0, h, '#f6b85c', '#e08a3c', '#a8552f'); c.fillRect(0, 0, w, h); t.cloud(0.6, 1, 0.35); t.grain(0.7, 0.5); c.fillStyle = '#ffe0a0'; c.fillRect(0, 0, w, 6); for (let i = 0; i < 34; i++) { const x = rnd() * w, y = between(18, h - 8), r = between(2, 7); oval(c, x + 1, y + 2, r * 1.4, r, 'rgba(90,40,30,.4)'); oval(c, x, y, r * 1.3, r * 0.85, `hsl(${between(18, 36)},45%,${between(45, 72)}%)`); } });
  const cactus = (name, arms) => add(name, 112, 160, (c, w, h, t) => { const arm = (pts, lw) => { stroke(c, '#1e9e5a', lw, ...pts); }; arm([[56, 152], [56, 26]], 34); if (arms > 0) arm([[56, 98], [20, 98], [20, 62]], 21); if (arms > 1) arm([[56, 82], [92, 82], [92, 44]], 21); t.shade(0.75); c.globalAlpha = 0.45; for (const x of [47, 56, 65]) stroke(c, '#0d6b42', 2.5, [x, 24], [x, 152]); c.globalAlpha = 1; t.grain(0.4, 0.3); for (let i = 0; i < 24; i++) { const x = between(42, 70), y = between(22, 146); stroke(c, '#f4ffd0', 1.6, [x - 2, y - 2], [x + 2, y + 2]); } for (const [x, y] of [[56, 13], ...(arms > 0 ? [[20, 52]] : [])]) { for (let k = 0; k < 6; k++) oval(c, x + Math.cos(k * 1.05) * 6, y + Math.sin(k * 1.05) * 6, 6, 4, '#ff5fa2', k * 1.05); disc(c, x, y, 4, '#ffe14d'); } t.outline(4); });
  cactus('cactus0', 2); cactus('cactus1', 1); cactus('cactus2', 0);
  const REX = [[4, 64], [20, 92], [38, 112], [70, 118], [96, 112], [112, 88], [114, 66], [146, 62], [152, 46], [150, 20], [120, 10], [92, 16], [84, 42], [72, 62], [46, 68], [28, 78]];
  add('rex', 160, 132, (c, w, h, t) => {
    blob(c, REX); c.fillStyle = lin(c, 0, 10, 0, 120, '#a6f24a', '#37c65a', '#118a5e'); c.fill(); c.save(); c.clip(); oval(c, 104, 104, 34, 40, '#fdf3a8', 0.5); oval(c, 140, 62, 24, 10, '#fdf3a8'); c.fillStyle = 'rgba(8,110,90,.55)'; for (const [x, y] of [[36, 74], [52, 66], [68, 58], [82, 40], [90, 20]]) oval(c, x, y, 5, 16, c.fillStyle, 0.7); c.restore(); t.cloud(0.35, 0.3); t.grain(0.45, 0.25);
    c.fillStyle = '#ff7a3d'; for (const [x, y] of [[30, 78], [46, 67], [62, 62], [76, 48], [84, 28], [96, 12]]) { c.beginPath(); c.moveTo(x - 7, y + 5); c.lineTo(x - 6, y - 11); c.lineTo(x + 8, y); c.fill(); }
    stroke(c, '#0b6b4a', 3, [148, 52], [126, 54], [118, 50]); c.fillStyle = '#fff'; for (const x of [128, 136, 143]) { c.beginPath(); c.moveTo(x - 3, 53); c.lineTo(x + 3, 53); c.lineTo(x, 59); c.fill(); } disc(c, 118, 27, 9, '#fff'); disc(c, 121, 27, 5, '#1b1430'); disc(c, 123, 25, 1.8, '#fff'); disc(c, 145, 28, 2, '#0b6b4a'); stroke(c, '#118a5e', 8, [106, 74], [122, 80], [122, 88]); t.outline(4);
  });
  for (const f of [0, 1]) add(`ptero${f}`, 144, 128, (c, w, h, t) => { const up = f ? -1 : 1, wing = (x, col) => { blob(c, [[60 + x, 62], [84 + x, 58], [96 + x, 64 - up * 26], [70 + x, 64 - up * 58], [62 + x, 64 - up * 26]]); c.fillStyle = col; c.fill(); }; wing(8, '#8a2fb0'); blob(c, [[6, 54], [40, 44], [48, 30], [60, 44], [104, 56], [138, 66], [104, 78], [60, 78], [40, 64]]); c.fillStyle = lin(c, 0, 30, 0, 80, '#ff8ad0', '#d43fc0', '#7d2aa8'); c.fill(); wing(0, lin(c, 0, 0, 0, 128, '#ffb0e0', '#b03fd0')); t.grain(0.4, 0.3); c.fillStyle = '#ffc93d'; c.beginPath(); c.moveTo(0, 58); c.lineTo(34, 46); c.lineTo(36, 62); c.fill(); disc(c, 45, 50, 5.5, '#fff'); disc(c, 43, 50, 3, '#1b1430'); t.outline(4); });

  /* ---------- Slice ---------- */
  add('board', 512, 384, (c, w, h, t) => { for (let i = 0; i < 6; i++) { c.fillStyle = `hsl(${between(18, 28)},${between(52, 64)}%,${between(27, 36)}%)`; c.fillRect(0, i * 64, w, 64); } t.cloud(0.9, 2, 0.12); t.grain(0.5, 1.5, 0.25); for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(20,6,10,.75)'; c.fillRect(0, i * 64, w, 3); c.fillStyle = 'rgba(255,220,170,.14)'; c.fillRect(0, i * 64 + 3, w, 2); const x = between(60, 450); c.fillStyle = 'rgba(20,6,10,.7)'; c.fillRect(x, i * 64, 2.5, 64); for (const d of [-9, 11]) disc(c, x + d, i * 64 + 32, 2.6, '#d9a860'); const kx = rnd() * w; for (let r = 13; r > 2; r -= 3) { c.strokeStyle = 'rgba(40,14,10,.45)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(kx, i * 64 + 32, r * 1.7, r * 0.8, 0, 0, TAU); c.stroke(); } } c.fillStyle = rad(c, w / 2, h / 2, 360, 'rgba(255,210,140,.22)', 'rgba(0,0,0,0)', 'rgba(10,0,20,.6)'); c.fillRect(0, 0, w, h); });
  const fruit = (name, s, skin, flesh) => {
    add(name, s, s, (c, w, h, t) => { skin(c, s / 2, s / 2, s / 2 - 8, t); t.outline(3.5); });
    add(`${name}-half`, s, s, (c, w, h, t) => { // right half, cut face visible along the left edge
      c.save(); c.beginPath(); c.rect(s / 2 - 2, 0, s, s); c.clip(); skin(c, s / 2, s / 2, s / 2 - 8, t); c.restore();
      const cx = s / 2, r = s / 2 - 8; c.save(); c.beginPath(); c.ellipse(cx, cx, r * 0.42, r, 0, 0, TAU); c.clip(); flesh(c, cx, cx, r); c.restore(); t.outline(3.5);
    });
  };
  fruit('melon', 168, (c, x, y, r, t) => { ball(c, x, y, r, '#8df06a', '#2fae4a', '#0c5e36'); c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); for (const k of [-0.85, -0.45, 0, 0.45, 0.85]) { c.strokeStyle = '#0a5a34'; c.lineWidth = 9; c.beginPath(); for (let i = 0; i <= 16; i++) { const v = -1 + i / 8, q = x + k * r * Math.sqrt(Math.max(0, 1 - v * v)) + (i % 2 ? 4 : -4); i ? c.lineTo(q, y + v * r) : c.moveTo(q, y + v * r); } c.stroke(); } c.restore(); t.grain(0.35, 0.4); shine(c, x - r * 0.4, y - r * 0.5, r * 0.2, r * 0.11); }, (c, x, y, r) => { c.fillStyle = '#0f7a3f'; c.fillRect(0, 0, 200, 200); oval(c, x, y, r * 0.38, r * 0.94, '#e9ffd0'); oval(c, x, y, r * 0.33, r * 0.86, lin(c, 0, y - r, 0, y + r, '#ff6f7d', '#ff2f4f')); for (let i = 0; i < 9; i++) oval(c, x + (i % 3 - 1) * r * 0.16, y - r * 0.62 + i * r * 0.155, 2.6, 4.4, '#24112e'); });
  fruit('orange', 128, (c, x, y, r, t) => { ball(c, x, y, r, '#ffe08a', '#ff9a1f', '#d95a00'); t.grain(0.75, 0.25); shine(c, x - r * 0.4, y - r * 0.45, r * 0.2, r * 0.12); star(c, x + 6, y - r * 0.75, 9, 4, 5, '#3a9a3f'); }, (c, x, y, r) => { c.fillStyle = '#ff9a1f'; c.fillRect(0, 0, 200, 200); oval(c, x, y, r * 0.38, r * 0.94, '#fff0c8'); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; oval(c, x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.52, r * 0.1, r * 0.22, '#ffab2e', Math.atan2(Math.sin(a), Math.cos(a) * 0.4) + 1.57); } });
  fruit('apple', 132, (c, x, y, r, t) => { blob(c, [[x, y - r * 0.62], [x + r * 0.55, y - r * 0.98], [x + r * 1.08, y - r * 0.45], [x + r * 0.85, y + r * 0.72], [x + r * 0.3, y + r * 1.02], [x, y + r * 0.84], [x - r * 0.3, y + r * 1.02], [x - r * 0.85, y + r * 0.72], [x - r * 1.08, y - r * 0.45], [x - r * 0.55, y - r * 0.98]]); const g = c.createRadialGradient(x - r * 0.3, y - r * 0.4, 4, x, y, r * 1.1); g.addColorStop(0, '#ffb09a'); g.addColorStop(0.4, '#f5304a'); g.addColorStop(1, '#8f0c34'); c.fillStyle = g; c.fill(); t.cloud(0.35, 0.2, 0.7); t.grain(0.25, 0.3); stroke(c, '#6a3a1e', 6, [x, y - r * 0.6], [x + 5, y - r * 0.95]); oval(c, x + 20, y - r * 0.86, 15, 7, '#59cf3f', -0.4); shine(c, x - r * 0.42, y - r * 0.4, r * 0.2, r * 0.12); }, (c, x, y, r) => { c.fillStyle = '#d5203f'; c.fillRect(0, 0, 200, 200); oval(c, x, y, r * 0.37, r * 0.92, '#fff7d6'); oval(c, x, y, r * 0.16, r * 0.4, '#f3dfa0'); for (const k of [-1, 1]) oval(c, x + k * 4, y, 3, 7, '#5a2f1c'); });
  fruit('banana', 144, (c, x, y, r, t) => { blob(c, [[x - r * 0.98, y - r * 0.55], [x - r * 0.72, y - r * 0.7], [x - r * 0.45, y + r * 0.05], [x + r * 0.1, y + r * 0.22], [x + r * 0.62, y - r * 0.1], [x + r * 0.9, y - r * 0.62], [x + r * 1.04, y - r * 0.42], [x + r * 0.84, y + r * 0.35], [x + r * 0.2, y + r * 0.78], [x - r * 0.5, y + r * 0.6]]); c.fillStyle = lin(c, 0, y - r * 0.6, 0, y + r * 0.7, '#fff27a', '#ffd21f', '#e09a00'); c.fill(); stroke(c, 'rgba(170,110,0,.55)', 3, [x - r * 0.75, y - r * 0.3], [x - r * 0.35, y + r * 0.34], [x + r * 0.2, y + r * 0.48], [x + r * 0.75, y]); for (let i = 0; i < 9; i++) oval(c, x + between(-0.5, 0.6) * r, y + between(0.25, 0.5) * r, 3, 1.6, 'rgba(110,60,10,.6)', rnd()); t.grain(0.25, 0.3); disc(c, x - r * 0.88, y - r * 0.6, 6, '#6a4a1a'); }, (c, x, y, r) => { oval(c, x, y + r * 0.45, r * 0.26, r * 0.3, '#ffd21f'); oval(c, x, y + r * 0.45, r * 0.2, r * 0.23, '#fff8d8'); for (let i = 0; i < 3; i++) disc(c, x + (i - 1) * 4, y + r * 0.45 + (i % 2) * 4, 1.8, '#b08a50'); });
  fruit('star', 120, (c, x, y, r, t) => { star(c, x, y, r, r * 0.52, 5, lin(c, 0, 0, 0, 120, '#fffbd0', '#ffd21f', '#ff8a00')); star(c, x, y, r * 0.6, r * 0.3, 5, 'rgba(255,255,230,.7)'); t.grain(0.3, 0.3); }, () => {});
  add('bomb', 144, 144, (c, w, h, t) => { ball(c, 68, 80, 52, '#8a86a8', '#332c4a', '#0d0818'); t.grain(0.35, 0.4); box(c, 72, 18, 26, 18, 5, '#6a6488'); stroke(c, '#d9a860', 6, [86, 18], [94, 6], [110, 10]); disc(c, 68, 82, 25, '#ff2e4c'); stroke(c, '#fff', 8, [58, 72], [78, 92]); stroke(c, '#fff', 8, [78, 72], [58, 92]); shine(c, 44, 52, 13, 7); t.outline(4, '#ff2e4c'); });
  add('splat', 160, 160, (c, w, h, t) => { const p = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, r = i % 2 ? between(48, 74) : between(24, 36); p.push([80 + Math.cos(a) * r, 80 + Math.sin(a) * r]); } blob(c, p); c.fillStyle = '#fff'; c.fill(); for (let i = 0; i < 12; i++) { const a = rnd() * TAU, r = between(56, 74); disc(c, 80 + Math.cos(a) * r, 80 + Math.sin(a) * r, between(1.5, 5), '#fff'); } t.cloud(0.3, 0.4); });

  /* ---------- Swarm ---------- */
  sky('space', ['#0a0526', '#170a45', '#0b1a4a', '#05081f'], (c, w, h) => {
    const tint = (col, x, y, r) => { const [t, q] = canvas(w, h); q.drawImage(cloud, 0, 0, w, h * 1.4); q.globalCompositeOperation = 'multiply'; q.fillStyle = col; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-in'; q.fillStyle = rad(q, x, y, r, '#fff', 'rgba(255,255,255,.4)', 'rgba(255,255,255,0)'); q.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; c.drawImage(t, 0, 0); c.globalCompositeOperation = 'source-over'; };
    tint('#d62fa0', 130, 110, 240); tint('#2f7dff', 390, 240, 260); tint('#6a2fd6', 260, 330, 230); tint('#ff8a3d', 90, 130, 110);
    for (let i = 0; i < 260; i++) disc(c, rnd() * w, rnd() * h, between(0.3, 1.2), `hsla(${between(180, 320)},80%,88%,${between(0.3, 1)})`);
  });
  add('planet', 256, 256, (c, w, h, t) => { c.save(); c.beginPath(); c.arc(128, 128, 96, 0, TAU); c.clip(); for (let y = 30; y < 226; y += 6) { c.fillStyle = `hsl(${between(18, 46)},85%,${between(52, 74)}%)`; c.fillRect(0, y, 256, 7); } oval(c, 160, 156, 28, 13, '#e0503a'); c.restore(); t.cloud(0.8, 1, 0.18); c.fillStyle = rad(c, 92, 84, 190, 'rgba(255,255,240,.35)', 'rgba(40,0,60,.1)', 'rgba(10,0,40,.92)'); c.beginPath(); c.arc(128, 128, 96.5, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,220,170,.75)'; c.lineWidth = 8; c.beginPath(); c.ellipse(128, 128, 122, 26, -0.35, -0.2, Math.PI + 0.2); c.stroke(); });
  add('ship', 144, 144, (c, w, h, t) => {
    const wing = (k) => { blob(c, [[72, 52], [72 + k * 62, 104], [72 + k * 60, 122], [72 + k * 18, 108]]); c.fillStyle = lin(c, 0, 50, 0, 124, '#ff9ad0', '#ff3d8a', '#a81266'); c.fill(); box(c, 72 + k * 46 - 5, 76, 10, 34, 4, '#ffe14d'); }; wing(1); wing(-1);
    blob(c, [[72, 0], [92, 50], [92, 108], [72, 130], [52, 108], [52, 50]]); c.fillStyle = lin(c, 50, 0, 94, 0, '#8fa0d8', '#ffffff', '#a8b4e6'); c.fill(); t.grain(0.25, 0.4); c.strokeStyle = 'rgba(60,70,130,.6)'; c.lineWidth = 1.6; for (const y of [84, 98]) { c.beginPath(); c.moveTo(54, y); c.lineTo(90, y); c.stroke(); } oval(c, 72, 56, 11, 20, lin(c, 0, 36, 0, 76, '#c8fbff', '#22c7ff', '#1450b0')); shine(c, 68, 48, 3, 8, 0.8, 0); for (const x of [60, 84]) box(c, x - 7, 114, 14, 14, 4, '#4a4668'); t.outline(4);
  });
  add('dart', 96, 96, (c, w, h, t) => { blob(c, [[48, 92], [84, 22], [66, 6], [48, 28], [30, 6], [12, 22]]); c.fillStyle = lin(c, 0, 0, 0, 96, '#ffb03a', '#ff4a2f', '#a50f3c'); c.fill(); t.cloud(0.4, 0.3); t.grain(0.3, 0.3); for (const x of [38, 58]) { disc(c, x, 40, 7, '#fff'); disc(c, x, 42, 3.5, '#1b1430'); } stroke(c, '#5a0a30', 3, [30, 28], [43, 35]); stroke(c, '#5a0a30', 3, [66, 28], [53, 35]); t.outline(4); });
  add('moth', 128, 112, (c, w, h, t) => { for (const k of [-1, 1]) { blob(c, [[64, 50], [64 + k * 40, 8], [64 + k * 60, 40], [64 + k * 50, 74], [64 + k * 34, 100], [64, 70]]); c.fillStyle = rad(c, 64, 52, 66, '#d8ff6a', '#2fc78a', '#0c6a78'); c.fill(); disc(c, 64 + k * 38, 40, 9, '#ff5fa2'); disc(c, 64 + k * 38, 40, 4, '#ffe14d'); disc(c, 64 + k * 30, 76, 5, '#ffe14d'); } t.cloud(0.4, 0.3); t.grain(0.3, 0.3); oval(c, 64, 56, 11, 34, lin(c, 0, 20, 0, 92, '#ffe14d', '#b0561f')); for (const x of [58, 70]) disc(c, x, 80, 4.5, '#1b1430'); t.outline(4); });
  add('eye', 120, 120, (c, w, h, t) => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; stroke(c, '#a03fe0', 11, [60 + Math.cos(a) * 30, 60 + Math.sin(a) * 30], [60 + Math.cos(a + 0.35) * 50, 60 + Math.sin(a + 0.35) * 50]); } ball(c, 60, 60, 38, '#e8a8ff', '#a03fe0', '#4a128a'); t.grain(0.4, 0.3); ball(c, 60, 60, 24, '#fff', '#fff', '#d8d0f0'); disc(c, 60, 60, 13, '#ffb03a'); disc(c, 60, 60, 7, '#1b1430'); shine(c, 54, 52, 5, 4); t.outline(4); });
  add('carrier', 420, 200, (c, w, h, t) => { blob(c, [[210, 196], [270, 150], [370, 160], [416, 84], [330, 22], [210, 8], [90, 22], [4, 84], [50, 160], [150, 150]]); c.fillStyle = lin(c, 0, 0, 0, 200, '#ff8a5c', '#d42a5f', '#5a0f58'); c.fill(); t.cloud(0.6, 0.6, 0.3); t.grain(0.4, 0.4); c.strokeStyle = 'rgba(50,0,50,.55)'; c.lineWidth = 3; for (const k of [0.45, 0.7]) { c.beginPath(); c.ellipse(210, 84, 200 * k, 76 * k, 0, 0, TAU); c.stroke(); } for (let i = 0; i < 9; i++) ball(c, 58 + i * 38, 46 + Math.abs(i - 4) * 9, 8, '#fff', '#ffe14d', '#ff8a00'); for (const x of [96, 324]) { disc(c, x, 118, 23, '#2a0a30'); ball(c, x, 118, 15, '#fff', '#5df2e0', '#0b7f9c'); } t.outline(5); });

  /* ---------- Slither ---------- */
  add('moss', 256, 256, (c, w, h, t) => { c.fillStyle = '#1f7f5c'; c.fillRect(0, 0, w, h); t.cloud(0.25, 0.5); t.grain(0.45, 0.5); for (let i = 0; i < 150; i++) { const x = between(8, 248), y = between(8, 244), a = between(-2.2, -0.9); stroke(c, `hsla(${between(130, 165)},60%,${between(30, 52)}%,.75)`, 2, [x, y], [x + Math.cos(a) * 9, y + Math.sin(a) * 9]); } for (let i = 0; i < 9; i++) { const x = between(16, 240), y = between(16, 240), col = ['#ff8ad0', '#ffe14d', '#a8f0ff'][i % 3]; for (let k = 0; k < 5; k++) disc(c, x + Math.cos(k * 1.26) * 4, y + Math.sin(k * 1.26) * 4, 2.6, col); disc(c, x, y, 2, '#fff'); } });
  const SKINS = [['#7dff9a', '#12c98a', '#ffe14d'], ['#ffb03a', '#ff5a1f', '#ffe9a0'], ['#ff8ad0', '#e02f8f', '#ffd0ec'], ['#8ad8ff', '#2f7dff', '#e0f4ff'], ['#d0a0ff', '#8a3fe0', '#ffc0ff'], ['#ff8f80', '#d92038', '#ffe14d']];
  SKINS.forEach(([light, mid, mark], i) => {
    add(`skin${i}`, 72, 72, (c, w, h, t) => { ball(c, 36, 36, 32, light, mid, '#1b1430'); c.save(); c.beginPath(); c.arc(36, 36, 31, 0, TAU); c.clip(); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.strokeStyle = 'rgba(20,10,40,.28)'; c.lineWidth = 1.6; c.beginPath(); c.arc(x * 10 + (y % 2) * 5, y * 9, 6, 0, Math.PI); c.stroke(); } star(c, 36, 36, 17, 9, 4, mark); c.restore(); t.grain(0.3, 0.3); shine(c, 25, 22, 8, 4, 0.55); });
    add(`head${i}`, 104, 96, (c, w, h, t) => { blob(c, [[4, 48], [18, 10], [56, 6], [98, 26], [102, 48], [98, 70], [56, 90], [18, 86]]); c.fillStyle = rad(c, 44, 34, 66, light, mid, mid); c.fill(); t.grain(0.35, 0.3); t.cloud(0.25, 0.3); for (const y of [28, 68]) { disc(c, 64, y, 15, '#fff'); disc(c, 69, y, 8, '#1b1430'); disc(c, 72, y - 3, 3, '#fff'); } for (const y of [42, 54]) disc(c, 94, y, 2.4, '#1b1430'); star(c, 30, 48, 13, 6, 4, mark); t.outline(4); });
  });
  ['#ff4f6d', '#ffb03a', '#ffe14d', '#5df28a', '#4fc3ff', '#c77dff'].forEach((col, i) => add(`candy${i}`, 48, 48, (c, w, h, t) => { ball(c, 24, 24, 18, '#fff', col, col); c.save(); c.beginPath(); c.arc(24, 24, 18, 0, TAU); c.clip(); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 4; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(24, 24 + 16, 10 + k * 10, 0, TAU); c.stroke(); } c.restore(); shine(c, 18, 16, 5, 3, 0.9); t.outline(3); }));

  /* ---------- Flap ---------- */
  sky('morning', ['#3aa8ff', '#8ad8ff', '#d8f6ff', '#fff3d0']);
  add('hills', 512, 192, (c, w, h, t) => { [['#7fd9a0', '#4fb890', 70, 26, 1], ['#5ccf5a', '#239a52', 112, 20, 2]].forEach(([a, b, y0, amp, n]) => { c.fillStyle = lin(c, 0, y0 - 30, 0, h, a, b); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 4) c.lineTo(x, y0 + Math.sin(x / w * TAU * n) * amp + Math.sin(x / w * TAU * n * 2 + 2) * amp * 0.4); c.lineTo(w, h); c.fill(); }); for (let i = 0; i < 22; i++) { const x = between(20, 492), y = between(130, 176), r = between(9, 17); c.fillStyle = '#7a4a2a'; c.fillRect(x - 2, y, 4, 13); ball(c, x, y - r * 0.5, r, '#b8f26a', '#35b04a', '#137a45'); } t.cloud(0.3, 1); t.grain(0.3, 0.5); });
  add('pipe', 128, 256, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, w, 0, '#0c7a4a', '#5af07a', '#d0ffb0', '#35d060', '#1a9a50', '#075a3c'); c.fillRect(0, 0, w, h); t.cloud(0.35, 1); t.grain(0.4, 0.5); for (let y = 30; y < h; y += 64) { c.fillStyle = 'rgba(5,70,45,.45)'; c.fillRect(0, y, w, 4); for (const x of [14, 64, 114]) disc(c, x, y + 14, 4, 'rgba(5,70,45,.5)'); } c.fillStyle = '#1b1430'; c.fillRect(0, 0, 4, h); c.fillRect(w - 4, 0, 4, h); });
  add('pipe-lip', 160, 64, (c, w, h, t) => { box(c, 4, 4, w - 8, h - 8, 10, lin(c, 0, 0, w, 0, '#0c7a4a', '#6aff8a', '#e8ffc8', '#3fe06a', '#1a9a50', '#075a3c')); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(10, 9, w - 20, 6); t.grain(0.35, 0.5); t.outline(4); });
  add('turf', 256, 64, (c, w, h, t) => { c.fillStyle = lin(c, 0, 14, 0, h, '#c98a4a', '#8a5230'); c.fillRect(0, 14, w, h); t.grain(0.6, 0.4); c.fillStyle = '#4fd04a'; c.fillRect(0, 0, w, 18); for (let x = 0; x < w; x += 8) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 4, 26); c.lineTo(x + 8, 16); c.fill(); } c.fillStyle = '#b8ff7a'; c.fillRect(0, 0, w, 5); });
  add('bird', 128, 108, (c, w, h, t) => { blob(c, [[6, 48], [24, 58], [30, 18], [66, 4], [104, 22], [110, 58], [84, 98], [42, 98], [18, 74]]); c.fillStyle = rad(c, 54, 34, 72, '#fff6a0', '#ffd21f', '#ff9a1f'); c.fill(); oval(c, 70, 78, 28, 16, '#fff3d0'); t.cloud(0.25, 0.3); t.grain(0.35, 0.3); c.fillStyle = '#ff5a1f'; blob(c, [[96, 44], [126, 52], [122, 60], [96, 66]]); c.fill(); stroke(c, '#a82f0a', 2.5, [100, 56], [120, 56]); disc(c, 84, 34, 14, '#fff'); disc(c, 89, 35, 7, '#1b1430'); disc(c, 92, 32, 2.6, '#fff'); oval(c, 78, 58, 8, 5, 'rgba(255,90,90,.5)'); c.fillStyle = '#ff7a3d'; blob(c, [[56, 8], [58, -4], [68, 2], [76, -4], [76, 10]]); c.fill(); t.outline(4); });
  add('wing', 72, 56, (c, w, h, t) => { blob(c, [[68, 14], [46, 4], [16, 16], [2, 38], [22, 40], [30, 50], [44, 42], [64, 36]]); c.fillStyle = lin(c, 0, 0, 0, 56, '#fff9d0', '#ffb01f'); c.fill(); t.grain(0.3, 0.3); t.outline(4); });

  /* ---------- Pong ---------- */
  add('table', 512, 384, (c, w, h, t) => { c.fillStyle = lin(c, 0, 0, w, h, '#1f8fff', '#1a5fd6', '#3a3fd0'); c.fillRect(0, 0, w, h); t.grain(0.55, 0.5); t.cloud(0.35, 2); c.fillStyle = rad(c, w / 2, h / 2, 340, 'rgba(160,230,255,.28)', 'rgba(0,0,0,0)', 'rgba(5,0,50,.55)'); c.fillRect(0, 0, w, h); c.fillStyle = '#f4faff'; c.fillRect(0, 0, w, 5); c.fillRect(0, h - 5, w, 5); c.fillRect(0, 0, 5, h); c.fillRect(w - 5, 0, 5, h); c.globalAlpha = 0.75; c.fillRect(0, h / 2 - 1.5, w, 3); });
  add('net', 24, 256, (c, w, h) => { c.fillStyle = 'rgba(10,10,60,.35)'; c.fillRect(8, 0, 14, h); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.4; for (let y = -16; y < h; y += 8) { c.beginPath(); c.moveTo(4, y); c.lineTo(20, y + 16); c.moveTo(20, y); c.lineTo(4, y + 16); c.stroke(); } c.fillStyle = '#fff'; c.fillRect(10, 0, 4, h); });
  [['#ff8a7a', '#f0263f', '#96102f'], ['#ffe98a', '#ffb01f', '#c96a00']].forEach(([a, b, d], i) => add(`bat${i}`, 56, 288, (c, w, h, t) => { box(c, 6, 6, w - 12, h - 12, 20, lin(c, 0, 0, w, 0, '#f0c890', '#b0743a')); box(c, 13, 13, w - 26, h - 26, 14, lin(c, 12, 0, w - 12, 0, a, b, d)); t.grain(0.5, 0.25); for (let y = 24; y < h - 20; y += 9) for (const x of [21, 28, 35]) disc(c, x, y, 1.7, 'rgba(60,0,20,.35)'); shine(c, 20, 60, 3, 34, 0.45, 0); t.outline(4); }));
  add('pingball', 64, 64, (c, w, h, t) => { ball(c, 32, 32, 25, '#ffffff', '#f6ffd0', '#b8d040'); c.strokeStyle = 'rgba(120,140,30,.5)'; c.lineWidth = 2.5; c.beginPath(); c.arc(12, 32, 26, -0.9, 0.9); c.stroke(); t.outline(3); });

  /* ---------- Mind reader ---------- */
  sky('stage', ['#3a0f6a', '#a0286f', '#ff7a4a'], (c, w, h, t) => { c.save(); c.translate(w / 2, h * 0.52); for (let i = 0; i < 24; i += 2) { c.fillStyle = 'rgba(255,220,120,.2)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 420, i / 24 * TAU, (i + 1) / 24 * TAU); c.fill(); } c.restore(); t.cloud(0.4, 2); t.grain(0.3, 0.6); c.fillStyle = lin(c, 0, h * 0.72, 0, h, '#5a1f8a', '#250a4a'); c.fillRect(0, h * 0.72, w, h); for (let i = -14; i < 15; i++) stroke(c, 'rgba(255,160,220,.22)', 1.5, [w / 2 + i * 16, h * 0.72], [w / 2 + i * 62, h]); c.fillStyle = '#ffb0e0'; c.fillRect(0, h * 0.72, w, 2.5); });

  // Shelf packing, tallest first. Four pixels of margin stop neighbours bleeding in the mipmaps.
  const M = 4; let x = M, y = M, row = 0;
  for (const j of jobs.sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + j.w + M > SIZE) { x = M; y += row + M * 2; row = 0; }
    j.x = x; j.y = y; x += j.w + M * 2; row = Math.max(row, j.h);
  }
  const tall = Math.ceil((y + row + M) / 64) * 64, [sheet, out] = canvas(SIZE, tall);
  for (const j of jobs) {
    const { x, y } = j, [cv, c] = canvas(j.w, j.h); j.paint(c, j.w, j.h, tools(cv, c, j.w, j.h));
    // Opaque tiles repeat their edge into the margin so seams do not show.
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) if (OPAQUE.has(j.name.replace(/\d$/, ''))) out.drawImage(cv, x + dx, y + dy);
    out.drawImage(cv, x, y);
    regions[j.name] = { u: x / SIZE, v: y / tall, w: j.w / SIZE, h: j.h / tall, pw: j.w, ph: j.h };
  }
  return { sheet, regions };
}
const OPAQUE = new Set(['road', 'pavement', 'house', 'bus-side', 'bus-roof', 'sand', 'dunes', 'moss', 'pipe', 'turf', 'mesa', 'hills', 'table', 'board', 'dusk', 'desert', 'space', 'morning', 'stage']);
