import { C } from '../engine/gfx.js';
import { clamp, lerp } from '../vision/filter.js';
import { roam } from './lessons.js';

const FRUIT = { // r: size for hits, juice: splash colour
  melon: { r: 58, size: 146, pts: 10, juice: '#ff4f63' }, orange: { r: 42, size: 108, pts: 15, juice: '#ffa62e' },
  apple: { r: 44, size: 112, pts: 15, juice: '#f7f0b0' }, banana: { r: 46, size: 124, pts: 20, juice: '#ffe14d' },
  star: { r: 38, size: 100, pts: 50, juice: '#fff27a' },
};
const COMMON = ['melon', 'orange', 'apple', 'banana'];

class Slice {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.over = false; this.t = 0; this.time = 60; this.items = []; this.halves = []; this.stains = []; this.trail = [];
    this.next = 0.6; this.combo = 0; this.comboT = 0; this.seen = 0; this.cut = 0;
  }
  get tempo() { return this.time < 10 ? 1.35 : 1; }
  update(dt, h) {
    this.t += dt; this.time -= dt;
    if (this.time <= 0) { this.time = 0; this.over = true; this.result = `${this.cut} sliced`; return; }
    this.next -= dt;
    if (this.next <= 0) {
      const d = clamp(this.t / 45), n = 1 + Math.floor(Math.random() * lerp(1.6, 4.2, d));
      for (let i = 0; i < n; i++) this.launch(Math.random() < lerp(0.08, 0.2, d) && this.t > 6);
      this.next = lerp(1.35, 0.85, d) / this.pace;
    }
    // Fast swipes blur the hand out for a frame or two. Joining the last seen
    // point to the next one keeps the blade continuous through the gap.
    this.seen += dt;
    if (h.present) {
      const p = { x: h.tip.x * this.W, y: h.tip.y * 720, t: this.t }, last = this.trail.at(-1);
      if (last && this.t - last.t < 0.3) {
        const len = Math.hypot(p.x - last.x, p.y - last.y), v = len / Math.max(0.008, this.t - last.t);
        if (v > 420) this.swipe(last, p);
      }
      this.trail.push(p);
    }
    this.trail = this.trail.filter((p) => this.t - p.t < 0.22);
    this.comboT -= dt;
    if (this.comboT <= 0 && this.combo) {
      if (this.combo >= 3) { const b = this.combo * 10; this.score += b; this.fx.label(`${this.combo} combo +${b}`, this.W / 2, 200, C.glow, 36); this.audio.play('win'); }
      this.combo = 0;
    }
    for (const o of [...this.items, ...this.halves]) { o.vy += 760 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.w * dt; }
    for (const q of this.stains) q.t += dt;
    this.stains = this.stains.filter((q) => q.t < 4);
    this.items = this.items.filter((o) => !o.gone && (o.y < 800 || o.vy < 0));
    this.halves = this.halves.filter((o) => o.y < 820);
  }
  launch(bomb) {
    const x = this.W * (0.15 + Math.random() * 0.7), apex = 380 + Math.random() * 230, vy = -Math.sqrt(2 * 760 * apex);
    const kind = bomb ? 'bomb' : Math.random() < 0.06 ? 'star' : COMMON[Math.floor(Math.random() * 4)];
    this.items.push({ kind, x, y: 770, vx: (this.W / 2 - x) * (0.2 + Math.random() * 0.4), vy, a: Math.random() * 6, w: (Math.random() - 0.5) * 4, r: bomb ? 34 : FRUIT[kind].r });
  }
  swipe(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
    for (const o of this.items) {
      const k = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / L);
      if (o.gone || Math.hypot(a.x + dx * k - o.x, a.y + dy * k - o.y) > o.r + 10) continue;
      o.gone = true;
      if (o.kind === 'bomb') {
        this.time = Math.max(0, this.time - 5); this.combo = 0; this.audio.play('boom'); this.fx.hurt();
        this.fx.burst(o.x, o.y, C.alarm, 34, 520); this.fx.ring(o.x, o.y, C.alarm, 190); this.fx.label('-5 seconds', o.x, o.y - 50, C.alarm, 26);
        continue;
      }
      const f = FRUIT[o.kind], ang = Math.atan2(dy, dx);
      this.score += f.pts; this.cut++; this.combo++; this.comboT = 0.45;
      this.audio.play('slice'); this.fx.burst(o.x, o.y, f.juice, 16, 360); this.stains.push({ x: o.x, y: o.y, s: f.size * (1 + Math.random() * 0.7), a: Math.random() * 6, t: 0, color: f.juice }); if (this.stains.length > 14) this.stains.shift(); this.fx.label(`+${f.pts}`, o.x, o.y - 40);
      for (const s of [1, -1]) this.halves.push({ ...o, a: ang + (s > 0 ? Math.PI / 2 : -Math.PI / 2), s, vx: o.vx - Math.sin(ang) * 130 * s, vy: o.vy * 0.5 + Math.cos(ang) * 130 * s, w: o.w + s * 2 });
    }
  }
  draw(g) {
    g.image('board', 0, 0, g.W, 720);
    for (const q of this.stains) g.sprite('splat', q.x, q.y + q.t * 5, q.s, q.s * (1 + q.t * 0.05), q.a, { tint: q.color, alpha: 0.75 * clamp((4 - q.t) / 2) });
    for (const o of this.halves) { const f = FRUIT[o.kind]; g.sprite(`${o.kind}-half`, o.x, o.y, f.size, f.size, o.a); }
    for (const o of this.items) {
      g.sprite('shadow', o.x + 16, o.y + 26, o.r * 2.6, o.r * 2.2, 0, { alpha: 0.55 });
      if (o.kind === 'bomb') { const p = 1 + 0.08 * Math.sin(this.t * 18); g.sprite('glow', o.x, o.y, 210 * p, 210 * p, 0, { tint: '#ff2e4c', add: true, alpha: 0.7 }); g.sprite('bomb', o.x, o.y, 96 * p, 96 * p, o.a * 0.15); const f = 26 + Math.random() * 22; g.sprite('glow', o.x + 24, o.y - 42, f, f, 0, { tint: '#ffd23f', add: true }); } else {
        const f = FRUIT[o.kind]; if (o.kind === 'star') g.sprite('glow', o.x, o.y, 200, 200, 0, { tint: '#ffd23f', add: true, alpha: 0.6 }); g.sprite(o.kind, o.x, o.y, f.size, f.size, o.a);
      }
    }
    for (let i = 1; i < this.trail.length; i++) { const a = this.trail[i - 1], b = this.trail[i], k = i / this.trail.length, seg = (c) => { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }; g.hair('#39d5ff', seg, 4 + 18 * k, 0.4 * k); g.hair('#ffffff', seg, 1 + 8 * k, 0.5 + 0.5 * k); }
    const tip = this.trail.at(-1);
    if (tip) { g.sprite('glow', tip.x, tip.y, 70, 70, 0, { tint: '#6be4ff', add: true }); g.fill('#ffffff', (c) => c.arc(tip.x, tip.y, 8, 0, 7)); }
    const w = g.W - 260, late = this.time < 10;
    g.hair('#1b1430', (c) => { c.moveTo(130, 694); c.lineTo(130 + w, 694); }, 20, 0.85); g.hair(late ? '#ff3d5a' : '#ffc93d', (c) => { c.moveTo(130, 694); c.lineTo(130 + w * this.time / 60, 694); }, 12);
    g.sign(Math.ceil(this.time), g.W - 30, 678, 28, late ? '#ff8a9a' : '#ffffff', 'right');
  }
  bot() { // chases fruit, steering away when a bomb is close
    const o = this.items.filter((q) => q.kind !== 'bomb' && q.y < 640 && !this.items.some((b) => b.kind === 'bomb' && Math.hypot(b.x - q.x, b.y - q.y) < 130))[0];
    const tx = o ? o.x / this.W : 0.5, ty = o ? o.y / 720 : 0.55;
    this.bx = lerp(this.bx ?? 0.5, tx, 0.25) + Math.sin(this.t * 20) * 0.012; this.by = lerp(this.by ?? 0.5, ty, 0.25);
    return { x: this.bx, y: this.by, tip: { x: this.bx, y: this.by } };
  }
}

export default {
  id: 'slice', title: 'Slice', blurb: 'Sixty seconds. Cut the fruit, not the bombs.', Game: Slice,
  lessons: [roam('Point one finger and swipe it around', 'point')],
  cover(g, x, y, w, h, t) {
    g.image('board', x, y, w, h, { part: [0.1, 0.1, 0.7, 0.75] });
    const o = (Math.sin(t * 2.4) * 0.5 + 0.5) * 14, m = x + w / 2, c = y + h * 0.52;
    g.sprite('splat', m, c, 150, 150, 1, { tint: '#ff4f63', alpha: 0.85 }); g.sprite('orange', x + 34, y + 40, 54); g.sprite('banana', x + w - 36, y + h - 34, 62, 62, -0.4); g.sprite('star', x + w - 32, y + 32, 44, 44, t);
    g.sprite('melon-half', m + 8 + o, c + o * 0.4, 112, 112, 0.35); g.sprite('melon-half', m - 8 - o, c - o * 0.4, 112, 112, 0.35 + Math.PI);
  },
};
