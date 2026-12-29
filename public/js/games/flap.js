import { C, place } from '../engine/gfx.js';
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
    g.image('morning', 0, 0, g.W, 700);
    const strip = (name, speed, y, w, h, opt) => { for (let x = -((this.dist * speed) % w); x < g.W; x += w) g.image(name, x, y, w + 1, h, opt); };
    for (let i = 0; i < 5; i++) { const span = g.W + 320, x = ((i * 263 - this.dist * 0.12 * (1 + i % 2)) % span + span) % span - 160; g.sprite('cloud', x, 80 + (i * 97) % 230, 180 + i * 22, 90 + i * 11, 0, { alpha: 0.95 }); }
    strip('hills', 0.25, 480, 620, 214);
    for (const p of this.gates) for (const top of [true, false]) {
      const edge = p.y + (top ? -1 : 1) * p.gap / 2, y0 = top ? -10 : edge + 20, y1 = top ? edge - 20 : 694;
      for (let y = y0; y < y1; y += 152) g.image('pipe', p.x - 38, y, 76, Math.min(152, y1 - y), { part: [0, 0, 1, Math.min(1, (y1 - y) / 152)] });
      g.image('pipe-lip', p.x - 48, top ? edge - 38 : edge, 96, 38);
    }
    strip('turf', 1, 684, 150, 38);
    if (this.waiting) g.sign('Pinch to flap', X + 70, this.y - 12, 24, '#ffffff');
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const r = clamp(this.vy / 700, -0.5, 0.8);
    g.sprite('bird', X, this.y, 72, 61, r);
    const [[wx, wy]] = place([[-15, 4 - this.wing * 5]], X, this.y, 1, r); g.sprite('wing', wx, wy, 40, 31 * (1 - this.wing * 1.7), r);
  }
  bot() {
    const p = this.gates.filter((q) => q.x > X - 60)[0];
    return { grabbed: this.waiting ? this.t > 0.5 : this.vy > -60 && this.y > (p && p.x < X + 330 ? p.y + p.gap * 0.2 : 390) };
  }
}

export default {
  id: 'flap', title: 'Flap', blurb: 'Pinch to flap. Thread the pipes.', Game: Flap,
  lessons: [squeeze('Pinch or close your hand to flap')],
  cover(g, x, y, w, h, t) {
    g.image('morning', x, y, w, h); g.sprite('cloud', x + w * 0.3, y + h * 0.2, 80, 40); g.image('hills', x, y + h * 0.6, w, h * 0.4);
    g.image('pipe', x + w * 0.68, y, 40, h * 0.2, { part: [0, 0, 1, 0.4] }); g.image('pipe-lip', x + w * 0.68 - 6, y + h * 0.16, 52, 20);
    g.image('pipe', x + w * 0.68, y + h * 0.76, 40, h * 0.24, { part: [0, 0, 1, 0.4] }); g.image('pipe-lip', x + w * 0.68 - 6, y + h * 0.7, 52, 20);
    const by = y + h * 0.48 + Math.sin(t * 4) * 10; g.sprite('bird', x + w * 0.36, by, 74, 62, Math.cos(t * 4) * 0.15); g.sprite('wing', x + w * 0.36 - 15, by + 5, 40, 31 * Math.cos(t * 12));
  },
};
