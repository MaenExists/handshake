import { C, place, poly } from '../engine/gfx.js';
import { clamp, lerp } from '../vision/filter.js';
import { squeeze } from './lessons.js';

const X = 260, R = 19;
class Flap {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.lives = 3; this.over = false; this.t = 0; this.y = 330; this.vy = 0; this.wing = 0; this.safeT = 0;
    this.gates = []; this.next = 420; this.waiting = true; this.dist = 0; this.last = 360;
  }
  get speed() { return Math.min(330, 205 + this.score * 3.5) * this.pace; }
  get tempo() { return 0.8 + this.speed / 700; }
  update(dt, h) {
    this.t += dt; this.wing = Math.max(0, this.wing - dt * 4); this.safeT = Math.max(0, this.safeT - dt);
    if (h.grabbed) { this.vy = -425; this.wing = 1; this.waiting = false; this.audio.play('flap'); }
    if (this.waiting) { this.y = 330 + Math.sin(this.t * 3) * 14; return; } // hover until the first flap
    const step = this.speed * dt;
    this.dist += step;
    this.vy = Math.min(560, this.vy + 1180 * dt); this.y += this.vy * dt;
    this.next -= step;
    if (this.next <= 0) {
      const gap = lerp(265, 190, clamp(this.score / 30));
      this.last = clamp(this.last + (Math.random() - 0.5) * 400, 90 + gap / 2, 610 - gap / 2);
      this.gates.push({ x: this.W + 50, y: this.last, gap }); this.next = lerp(360, 300, clamp(this.score / 30));
    }
    let hit = this.y > 690 - R || this.y < R - 30;
    for (const p of this.gates) {
      p.x -= step;
      if (Math.abs(p.x - X) < 42 + R * 0.7 && Math.abs(this.y - p.y) > p.gap / 2 - R * 0.8) hit ||= !this.safeT;
      if (!p.done && p.x < X - 42) { p.done = true; this.score++; this.audio.play('coin'); this.fx.ring(X, this.y, C.glow, 60); }
    }
    this.gates = this.gates.filter((p) => p.x > -80);
    if (hit) {
      this.lives--; this.audio.play('hurt'); this.fx.hurt(); this.fx.burst(X, this.y, C.alarm, 22, 380);
      if (this.lives <= 0) { this.over = true; return; }
      this.gates = this.gates.filter((p) => p.x > X + 330); // clear air to recover in
      this.y = 330; this.vy = 0; this.safeT = 1.2; this.waiting = true;
    }
  }
  draw(g) {
    g.hair(C.dim, (c) => { for (let i = 0; i < 14; i++) { const x = ((i * 131 - this.dist * 0.3) % (g.W + 80) + g.W + 80) % (g.W + 80) - 40, y = 60 + (i * 173) % 560; c.moveTo(x, y); c.lineTo(x + 30, y); } });
    for (const p of this.gates) for (const [a, b, lip] of [[-10, p.y - p.gap / 2, -1], [p.y + p.gap / 2, 690, 1]]) {
      g.solid(C.beam, 2.4, (c) => { c.rect(p.x - 38, a, 76, b - a); });
      g.solid(C.beam, 2.4, (c) => c.rect(p.x - 46, lip < 0 ? b - 26 : a, 92, 26));
      g.hair(C.dim, (c) => { for (const o of [-20, 0, 20]) { c.moveTo(p.x + o, lip < 0 ? 0 : a + 32); c.lineTo(p.x + o, lip < 0 ? b - 32 : 688); } });
    }
    g.stroke(C.beam, 2, (c) => { c.moveTo(0, 690); c.lineTo(g.W, 690); });
    if (this.waiting) g.title('Pinch to flap', X + 60, this.y - 9, 20, C.glow);
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const r = clamp(this.vy / 700, -0.5, 0.8), w = this.wing * 22 - 6;
    g.solid(C.strike, 3, poly(place([[-24, -4], [-12, -16], [8, -18], [20, -8], [36, 0], [20, 6], [8, 16], [-12, 14], [-32, 8]], X, this.y, 1, r)));
    g.stroke(C.glow, 3, poly(place([[-14, 0], [-20, w], [4, 2]], X, this.y, 1, r)));
    g.stroke(C.strike, 3, (c) => { const [[ex, ey]] = place([[11, -8]], X, this.y, 1, r); c.moveTo(ex + 2, ey); c.arc(ex, ey, 2, 0, 7); });
  }
  bot() {
    const p = this.gates.filter((q) => q.x > X - 60)[0];
    return { grabbed: this.waiting ? this.t > 0.5 : this.vy > -60 && this.y > (p && p.x < X + 330 ? p.y + p.gap * 0.2 : 390) };
  }
}

export default {
  id: 'flap', title: 'Flap', blurb: 'Pinch to flap. Thread the pipes.', hold: 0.5, Game: Flap,
  lessons: [squeeze('Pinch or close your hand to flap')],
  icon(g, x, y, s, t, color) {
    g.stroke(color, 2, (c) => { c.rect(x + s * 0.4, y - s * 0.7, s * 0.4, s * 0.45); c.rect(x + s * 0.4, y + s * 0.35, s * 0.4, s * 0.4); });
    const b = Math.sin(t * 4) * s * 0.1;
    g.stroke(C.strike, 2, poly(place([[-24, -4], [-12, -16], [8, -18], [20, -8], [36, 0], [20, 6], [8, 16], [-12, 14], [-32, 8]], x - s * 0.4, y + b, s / 62)));
  },
};
