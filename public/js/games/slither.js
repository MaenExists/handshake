import { C } from '../engine/gfx.js';
import { clamp, ease } from '../vision/filter.js';
import { roam, squeeze } from './lessons.js';

const R = 1250, GAP = 11; // arena radius, spacing between body points
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Snake {
  constructor(x, y, len, skin) { Object.assign(this, { x, y, len, skin, a: Math.random() * 7, want: 0, pts: [], boost: false, think: 0, alive: true }); this.want = this.a; for (let i = 0; i < len; i++) this.pts.push([x - Math.cos(this.a) * i * GAP, y - Math.sin(this.a) * i * GAP]); }
  get r() { return 13 + Math.min(12, this.len * 0.07); }
  move(dt, pace) {
    const boosting = this.boost && this.len > 14;
    if (boosting) this.len -= dt * 3.5;
    this.a += clamp(wrap(this.want - this.a), -4.4 * dt, 4.4 * dt);
    const v = (boosting ? 370 : 205) * pace * dt;
    this.x += Math.cos(this.a) * v; this.y += Math.sin(this.a) * v;
    const d = Math.hypot(this.x, this.y), lim = R - this.r;
    if (d > lim) { this.x *= lim / d; this.y *= lim / d; }
    const head = this.pts[0];
    if (Math.hypot(this.x - head[0], this.y - head[1]) >= GAP) this.pts.unshift([this.x, this.y]);
    this.pts.length = Math.min(this.pts.length, Math.floor(this.len));
  }
}

class Slither {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.lives = 3; this.over = false; this.t = 0; this.eaten = 0; this.kills = 0; this.safeT = 2;
    this.me = new Snake(0, 0, 18, 0); this.cam = { x: 0, y: 0 };
    this.food = Array.from({ length: 240 }, () => this.pellet());
    this.rivals = Array.from({ length: 6 }, () => this.rival());
  }
  get tempo() { return this.me.boost ? 1.3 : 1; }
  pellet(x, y, v = 1) { const a = Math.random() * 7, d = Math.sqrt(Math.random()) * (R - 40); return { x: x ?? Math.cos(a) * d, y: y ?? Math.sin(a) * d, v, c: Math.floor(Math.random() * 6) }; }
  rival() {
    let x, y, n = 0;
    do { const a = Math.random() * 7, d = 400 + Math.random() * (R - 500); x = Math.cos(a) * d; y = Math.sin(a) * d; } while (Math.hypot(x - this.me.x, y - this.me.y) < 520 && n++ < 20);
    return new Snake(x, y, 14 + Math.random() * 40, 1 + Math.floor(Math.random() * 5));
  }
  blocked(s, a, reach) {
    const x = s.x + Math.cos(a) * reach, y = s.y + Math.sin(a) * reach;
    if (Math.hypot(x, y) > R - 20) return true;
    for (const o of [this.me, ...this.rivals]) if (o !== s && o.alive) for (let i = 0; i < o.pts.length; i += 2) if (Math.abs(o.pts[i][0] - x) < 34 && Math.abs(o.pts[i][1] - y) < 34) return true;
    return false;
  }
  steer(s) { // used by rivals and by the attract-mode autopilot
    let best = null, bd = 1e9;
    for (const f of this.food) { const d = (f.x - s.x) ** 2 + (f.y - s.y) ** 2, off = Math.abs(wrap(Math.atan2(f.y - s.y, f.x - s.x) - s.a)); const c = d * (1 + off) / f.v; if (c < bd) { bd = c; best = f; } }
    let a = best ? Math.atan2(best.y - s.y, best.x - s.x) : s.a;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4]) if (!this.blocked(s, s.a + turn, 60) && !this.blocked(s, s.a + turn, 110)) { if (turn || this.blocked(s, a, 60)) a = s.a + turn; break; }
    return a;
  }
  eat(s) {
    for (const f of this.food) {
      if (Math.abs(f.x - s.x) > 34 || Math.abs(f.y - s.y) > 34) continue;
      s.len += 0.55 * f.v; f.gone = true;
      if (s === this.me) { this.eaten += f.v; this.audio.play('coin'); }
    }
    this.food = this.food.filter((f) => !f.gone);
    while (this.food.length < 240) this.food.push(this.pellet());
  }
  crashed(s) {
    for (const o of [this.me, ...this.rivals]) {
      if (o === s || !o.alive || (o === this.me && this.safeT)) continue;
      const lim = (o.r + s.r * 0.6) ** 2;
      for (let i = 1; i < o.pts.length; i++) if ((o.pts[i][0] - s.x) ** 2 + (o.pts[i][1] - s.y) ** 2 < lim) return o;
    }
    return null;
  }
  scatter(s) { for (let i = 0; i < s.pts.length; i += 3) if (this.food.length < 420) this.food.push(this.pellet(s.pts[i][0] + Math.random() * 20 - 10, s.pts[i][1] + Math.random() * 20 - 10, 3)); }
  update(dt, h) {
    this.t += dt; this.safeT = Math.max(0, this.safeT - dt);
    const me = this.me, dx = (h.x - 0.5) * this.W, dy = (h.y - 0.5) * 720;
    if (h.present && Math.hypot(dx, dy) > 34) me.want = Math.atan2(dy, dx);
    me.boost = h.present && h.grab;
    me.move(dt, this.pace); this.eat(me);
    this.rivals.forEach((s, i) => {
      if ((s.think -= dt) <= 0) { s.think = 0.14 + Math.random() * 0.12; s.want = this.steer(s); }
      s.move(dt, 0.86 * this.pace); this.eat(s);
      const by = this.crashed(s);
      if (!by) return;
      this.scatter(s);
      if (by === me) { this.kills++; this.audio.play('boom'); this.fx.label('Taken down +100', this.W / 2, 220, C.glow, 30); }
      s.alive = false; this.rivals[i] = this.rival();
    });
    if (!this.safeT && this.crashed(me)) {
      this.lives--; this.audio.play('hurt'); this.fx.hurt(); this.fx.burst(this.W / 2, 360, C.alarm, 30, 420); this.scatter(me);
      if (this.lives <= 0) { this.over = true; this.result = `${this.kills} rivals taken down`; return; }
      this.me = new Snake(0, 0, Math.max(18, me.len * 0.5), 0); this.safeT = 2.5;
    }
    this.cam.x += ease(9, dt) * (this.me.x - this.cam.x); this.cam.y += ease(9, dt) * (this.me.y - this.cam.y);
    this.score = Math.floor(this.eaten * 10 + this.kills * 100);
    this.aim = h.present ? [h.x * this.W, h.y * 720] : null;
  }
  draw(g) {
    const ox = this.W / 2 - this.cam.x, oy = 360 - this.cam.y, seen = (x, y, m = 40) => x + ox > -m && x + ox < g.W + m && y + oy > -m && y + oy < 720 + m, T = 256;
    for (let x = ((ox % T) + T) % T - T; x < g.W; x += T) for (let y = ((oy % T) + T) % T - T; y < 720; y += T) g.image('moss', x, y, T + 0.5, T + 0.5);
    g.hair('#0a0526', (c) => c.arc(ox, oy, R + 402, 0, 7), 800, 0.8); // outside the arena
    g.hair('#ff3d8a', (c) => c.arc(ox, oy, R, 0, 7), 14); g.hair('#ffe14d', (c) => c.arc(ox, oy, R, 0, 7), 5);
    for (const f of this.food) if (seen(f.x, f.y)) { const big = f.v > 1, k = (big ? 34 : 24) + Math.sin(this.t * 5 + f.x) * 2; if (big) g.sprite('glow', f.x + ox, f.y + oy, 84, 84, 0, { tint: '#ffe14d', add: true, alpha: 0.55 }); g.sprite(`candy${f.c}`, f.x + ox, f.y + oy, k); }
    for (const s of [...this.rivals, this.me]) {
      const mine = s === this.me, n = s.pts.length, d = s.r * 2.15;
      if (mine && this.safeT && Math.floor(this.safeT * 10) % 2) continue;
      for (let i = n - 1; i > 0; i -= 2) if (seen(...s.pts[i])) g.sprite('shadow', s.pts[i][0] + ox + 7, s.pts[i][1] + oy + 10, d * 1.35, d * 1.25, 0, { alpha: 0.5 });
      for (let i = n - 1; i > 0; i--) { // tail to head, overlapping like beads
        const [x, y] = s.pts[i]; if (!seen(x, y)) continue;
        const [u, v] = s.pts[i - 1], k = d * Math.min(1, 0.45 + (n - i) * 0.09);
        g.sprite(`skin${s.skin}`, x + ox, y + oy, k, k, Math.atan2(v - y, u - x), mine && s.boost && (i + Math.floor(this.t * 24)) % 6 < 2 ? { tint: '#ffffff', alpha: 0.75 } : undefined);
      }
      if (seen(s.x, s.y, 60)) { if (mine && s.boost) g.sprite('glow', s.x + ox, s.y + oy, d * 4, d * 4, 0, { tint: '#ffe14d', add: true, alpha: 0.6 }); g.sprite(`head${s.skin}`, s.x + ox, s.y + oy, d * 1.5, d * 1.4, s.a); }
    }
    if (this.aim) { g.hair('#1b1430', (c) => c.arc(...this.aim, 14, 0, 7), 7, 0.6); g.hair('#ffffff', (c) => c.arc(...this.aim, 14, 0, 7), 3); }
  }
  bot() { const a = this.steer(this.me); return { x: 0.5 + Math.cos(a) * 0.2, y: 0.5 + Math.sin(a) * 0.25 }; }
}

export default {
  id: 'slither', title: 'Slither', blurb: 'Grow long. Make rivals crash into you.', Game: Slither,
  lessons: [roam('Move your hand to steer the snake'), squeeze('Pinch and hold to boost')],
  cover(g, x, y, w, h, t) {
    g.image('moss', x, y, w, h, { part: [0, 0, 1, 0.85] });
    for (let i = 0; i < 6; i++) g.sprite(`candy${i}`, x + 20 + (i * 71) % (w - 40), y + 18 + (i * 47) % (h - 36), 22);
    for (let i = 17; i >= 0; i--) { const at = (k) => [x + w * 0.76 - k * 8, y + h / 2 + Math.sin(k * 0.42 - t * 3) * 30], [a, b] = at(i), [c, d] = at(i - 1); g.sprite(i ? 'skin0' : 'head0', a, b, i ? 34 * Math.min(1, 0.5 + (18 - i) * 0.08) : 50, i ? undefined : 46, Math.atan2(d - b, c - a)); }
  },
};
