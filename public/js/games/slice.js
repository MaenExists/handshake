import { C, place, poly } from '../engine/gfx.js';
import { clamp, lerp } from '../vision/filter.js';
import { roam } from './lessons.js';

const ring = (r, n, wob = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return [Math.cos(a) * r * (1 + wob * Math.cos(a * 2)), Math.sin(a) * r]; });
// outline + inner detail lines, in units
const FRUIT = {
  melon: { r: 56, body: ring(56, 26), lines: [-0.55, 0, 0.55].map((k) => Array.from({ length: 9 }, (_, i) => { const y = -1 + i / 4; return [k * 56 * Math.sqrt(1 - y * y * 0.98), y * 55]; })), pts: 10 },
  orange: { r: 40, body: ring(40, 20), lines: [ring(31, 16).concat([[31, 0]]), ...[0, 1, 2].map((i) => [[Math.cos(i * 1.047) * 31, Math.sin(i * 1.047) * 31], [-Math.cos(i * 1.047) * 31, -Math.sin(i * 1.047) * 31]])], pts: 15 },
  apple: { r: 42, body: [[0, -28], [14, -38], [34, -32], [42, -8], [34, 22], [16, 40], [0, 34], [-16, 40], [-34, 22], [-42, -8], [-34, -32], [-14, -38]], lines: [[[0, -28], [4, -52]], [[4, -46], [20, -56], [26, -46], [4, -46]]], pts: 15 },
  banana: { r: 44, body: [[-46, -22], [-38, -26], [-26, -2], [0, 12], [28, 4], [44, -18], [50, -14], [40, 16], [12, 34], [-18, 28], [-38, 8]], lines: [[[-40, -12], [-20, 14], [8, 24], [36, 8]]], pts: 20 },
  star: { r: 34, body: Array.from({ length: 10 }, (_, i) => { const a = i * 0.6283 - 1.57, r = i % 2 ? 17 : 38; return [Math.cos(a) * r, Math.sin(a) * r]; }), lines: [], pts: 50 },
};
const COMMON = ['melon', 'orange', 'apple', 'banana'];

class Slice {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.over = false; this.t = 0; this.time = 60; this.items = []; this.halves = []; this.trail = [];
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
      this.audio.play('slice'); this.fx.burst(o.x, o.y, o.kind === 'star' ? C.rival : C.glow, 10, 300); this.fx.label(`+${f.pts}`, o.x, o.y - 40);
      for (const s of [1, -1]) this.halves.push({ ...o, ang: ang - o.a, s, vx: o.vx - Math.sin(ang) * 130 * s, vy: o.vy * 0.5 + Math.cos(ang) * 130 * s, w: o.w + s * 2 });
    }
  }
  /** Half of an outline: keep the points on one side of the cut. */
  half(pts, ang, s) { const nx = -Math.sin(ang) * s, ny = Math.cos(ang) * s; return pts.map(([x, y]) => { const d = x * nx + y * ny; return d < 0 ? [x - nx * d, y - ny * d] : [x, y]; }); }
  draw(g) {
    g.hair(C.faint, (c) => { for (let x = 0; x < g.W; x += 80) { c.moveTo(x, 0); c.lineTo(x, 720); } for (let y = 0; y < 720; y += 80) { c.moveTo(0, y); c.lineTo(g.W, y); } });
    for (const o of this.halves) g.solid(C.glow, 2.2, poly(place(this.half(FRUIT[o.kind].body, o.ang, o.s), o.x, o.y, 1, o.a)), 0.8);
    for (const o of this.items) {
      if (o.kind === 'bomb') {
        const p = 1 + 0.12 * Math.sin(this.t * 18);
        g.solid(C.alarm, 3.4, (c) => c.arc(o.x, o.y, 32 * p, 0, 7), 1, '#2a0903');
        g.stroke(C.alarm, 4, poly(place([[-13, -13], [13, 13]], o.x, o.y), false)); g.stroke(C.alarm, 4, poly(place([[13, -13], [-13, 13]], o.x, o.y), false));
      } else {
        const f = FRUIT[o.kind], color = o.kind === 'star' ? C.rival : C.strike;
        g.solid(color, 2.8, poly(place(f.body, o.x, o.y, 1, o.a)));
        if (f.lines.length) g.stroke(C.beam, 1.6, (c) => { for (const l of f.lines) poly(place(l, o.x, o.y, 1, o.a), false)(c); }, 0.8);
      }
    }
    for (let i = 1; i < this.trail.length; i++) { const a = this.trail[i - 1], b = this.trail[i], k = i / this.trail.length; g.line(C.strike, 1 + 6 * k, a.x, a.y, b.x, b.y, 0.4 + 0.6 * k); }
    const tip = this.trail.at(-1);
    if (tip) g.circle(C.strike, 2.4, tip.x, tip.y, 9);
    const w = g.W - 260;
    g.stroke(this.time < 10 ? C.alarm : C.beam, 3, (c) => { c.moveTo(130, 700); c.lineTo(130 + w * this.time / 60, 700); });
    g.title(Math.ceil(this.time), g.W - 30, 684, 24, this.time < 10 ? C.alarm : C.beam, 'right');
  }
  bot() { // chases fruit, steering away when a bomb is close
    const o = this.items.filter((q) => q.kind !== 'bomb' && q.y < 640 && !this.items.some((b) => b.kind === 'bomb' && Math.hypot(b.x - q.x, b.y - q.y) < 130))[0];
    const tx = o ? o.x / this.W : 0.5, ty = o ? o.y / 720 : 0.55;
    this.bx = lerp(this.bx ?? 0.5, tx, 0.25) + Math.sin(this.t * 20) * 0.012; this.by = lerp(this.by ?? 0.5, ty, 0.25);
    return { x: this.bx, y: this.by, tip: { x: this.bx, y: this.by } };
  }
}

export default {
  id: 'slice', title: 'Slice', blurb: 'Sixty seconds. Cut the fruit, not the bombs.', hold: 0.75, Game: Slice,
  lessons: [roam('Point one finger and swipe it around', 'point')],
  icon(g, x, y, s, t, color) {
    const f = FRUIT.melon, k = s / 80, open = (Math.sin(t * 2) * 0.5 + 0.5) * s * 0.12;
    const cut = Slice.prototype.half;
    g.stroke(color, 2, (c) => { poly(place(cut(f.body, -0.7, 1), x + open, y + open, k))(c); poly(place(cut(f.body, -0.7, -1), x - open, y - open, k))(c); });
    g.stroke(C.glow, 2.6, (c) => { c.moveTo(x - s * 0.8, y + s * 0.67); c.lineTo(x + s * 0.8, y - s * 0.67); });
  },
};
