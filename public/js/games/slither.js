import { C, place, poly } from '../engine/gfx.js';
import { clamp, ease } from '../vision/filter.js';
import { roam, squeeze } from './lessons.js';

const R = 1250, GAP = 11; // arena radius, spacing between body points
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Snake {
  constructor(x, y, len, color) { Object.assign(this, { x, y, len, color, a: Math.random() * 7, want: 0, pts: [], boost: false, think: 0, alive: true }); this.want = this.a; for (let i = 0; i < len; i++) this.pts.push([x - Math.cos(this.a) * i * GAP, y - Math.sin(this.a) * i * GAP]); }
  get r() { return 11 + Math.min(12, this.len * 0.07); }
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
    this.me = new Snake(0, 0, 18, C.strike); this.cam = { x: 0, y: 0 };
    this.food = Array.from({ length: 240 }, () => this.pellet());
    this.rivals = Array.from({ length: 6 }, () => this.rival());
  }
  get tempo() { return this.me.boost ? 1.3 : 1; }
  pellet(x, y, v = 1) { const a = Math.random() * 7, d = Math.sqrt(Math.random()) * (R - 40); return { x: x ?? Math.cos(a) * d, y: y ?? Math.sin(a) * d, v }; }
  rival() {
    let x, y, n = 0;
    do { const a = Math.random() * 7, d = 400 + Math.random() * (R - 500); x = Math.cos(a) * d; y = Math.sin(a) * d; } while (Math.hypot(x - this.me.x, y - this.me.y) < 520 && n++ < 20);
    return new Snake(x, y, 14 + Math.random() * 40, C.rival);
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
      this.me = new Snake(0, 0, Math.max(18, me.len * 0.5), C.strike); this.safeT = 2.5;
    }
    this.cam.x += ease(9, dt) * (this.me.x - this.cam.x); this.cam.y += ease(9, dt) * (this.me.y - this.cam.y);
    this.score = Math.floor(this.eaten * 10 + this.kills * 100);
    this.aim = h.present ? [h.x * this.W, h.y * 720] : null;
  }
  draw(g) {
    const ox = this.W / 2 - this.cam.x, oy = 360 - this.cam.y, seen = (x, y, m = 30) => x + ox > -m && x + ox < g.W + m && y + oy > -m && y + oy < 720 + m;
    g.hair(C.faint, (c) => { for (let x = ((ox % 90) + 90) % 90; x < g.W; x += 90) { c.moveTo(x, 0); c.lineTo(x, 720); } for (let y = ((oy % 90) + 90) % 90; y < 720; y += 90) { c.moveTo(0, y); c.lineTo(g.W, y); } });
    g.circle(C.beam, 3, ox, oy, R);
    g.stroke(C.glow, 2, (c) => { for (const f of this.food) if (seen(f.x, f.y)) { const r = f.v > 1 ? 7 : 4, x = f.x + ox, y = f.y + oy; c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); } });
    for (const s of [...this.rivals, this.me]) {
      if (!s.pts.some((p, i) => i % 4 === 0 && seen(p[0], p[1], 60))) continue;
      if (s === this.me && this.safeT && Math.floor(this.safeT * 10) % 2) continue;
      const r = s.r, body = (c) => { c.moveTo(s.x + ox, s.y + oy); s.pts.forEach((p, i) => { if (i % 2 === 0 || i === s.pts.length - 1) c.lineTo(p[0] + ox, p[1] + oy); }); };
      g.lines(s.color, r * 2 + 3, 7, 1, body);
      g.hair('#000', body, r * 2 - 3);
      g.hair(s.color, (q) => { for (let i = 3; i < s.pts.length - 1; i += 4) { const [x, y] = s.pts[i], [u, v] = s.pts[i + 1], a = Math.atan2(v - y, u - x) + Math.PI / 2, k = r * 0.8; q.moveTo(x + ox + Math.cos(a) * k, y + oy + Math.sin(a) * k); q.lineTo(x + ox - Math.cos(a) * k, y + oy - Math.sin(a) * k); } }, 1.6, 0.6);
      g.fill(s.color, (q) => { for (const e of [[r * 0.35, -r * 0.45], [r * 0.35, r * 0.45]]) { const [[x, y]] = place([e], s.x + ox, s.y + oy, 1, s.a); q.moveTo(x + 3, y); q.arc(x, y, 3, 0, 7); } });
    }
    if (this.aim) g.circle(C.beam, 2, ...this.aim, 12, 0.8);
  }
  bot() { const a = this.steer(this.me); return { x: 0.5 + Math.cos(a) * 0.2, y: 0.5 + Math.sin(a) * 0.25 }; }
}

export default {
  id: 'slither', title: 'Slither', blurb: 'Grow long. Make rivals crash into you.', hold: 0.35, Game: Slither,
  lessons: [roam('Move your hand to steer the snake'), squeeze('Pinch and hold to boost')],
  icon(g, x, y, s, t, color) {
    const p = Array.from({ length: 16 }, (_, i) => [x - s + i * s * 0.125, y + Math.sin(i * 0.55 - t * 3) * s * 0.4]);
    g.lines(color, 13, 5, 1, poly(p, false)); g.hair('#000', poly(p, false), 8);
    g.stroke(C.glow, 2, poly(place([[0, -8], [8, 0], [0, 8], [-8, 0]], x + s * 1.15, y)));
  },
};
