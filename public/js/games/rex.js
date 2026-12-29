import { C, place, poly } from '../engine/gfx.js';
import { clamp, lerp } from '../vision/filter.js';
import { lower, raise, squeeze } from './lessons.js';

const GROUND = 560, X = 190;
const BODY = [[-46, -44], [-30, -30], [-14, -48], [4, -56], [8, -92], [18, -100], [50, -100], [56, -92], [56, -78], [32, -74], [50, -68], [28, -64], [26, -40], [12, -18], [-16, -18], [-34, -24]];
const DUCKED = [[-56, -34], [-36, -22], [-20, -40], [20, -44], [34, -58], [70, -58], [76, -50], [76, -38], [50, -34], [68, -29], [40, -26], [16, -14], [-18, -14]];
const CACTUS = [[-7, 0], [-7, -26], [-22, -26], [-22, -50], [-14, -50], [-14, -35], [-7, -35], [-7, -70], [7, -70], [7, -42], [14, -42], [14, -58], [22, -58], [22, -33], [7, -33], [7, 0]];

class Rex {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.lives = 3; this.over = false; this.t = 0; this.dist = 0;
    this.y = 0; this.vy = 0; this.duck = 0; this.safeT = 0; this.ready = true; this.next = 700; this.things = [];
    this.hills = Array.from({ length: 9 }, (_, i) => ({ x: i * 190, h: 50 + Math.random() * 130 }));
  }
  get speed() { return Math.min(960, 430 + this.t * 8) * this.pace; }
  get tempo() { return 0.8 + this.speed / 1700; }
  update(dt, h) {
    this.t += dt;
    const step = this.speed * dt;
    this.dist += step; this.safeT = Math.max(0, this.safeT - dt); this.duck = Math.max(0, this.duck - dt);
    if (h.lift < 0.32) this.ready = true;
    if (((h.lift > 0.5 && this.ready) || h.grabbed) && this.y === 0) { this.vy = 960; this.y = 0.1; this.ready = false; this.duck = 0; this.audio.play('jump'); }
    if (h.lift < -0.46) { if (!this.duck) this.audio.play('duck'); this.duck = 0.4; if (this.y > 0) this.vy = Math.min(this.vy, -900); }
    if (this.y > 0) { this.vy -= 2650 * dt; this.y = Math.max(0, this.y + this.vy * dt); }
    this.next -= step;
    if (this.next <= 0) {
      const d = clamp(this.t / 60);
      const bird = this.t > 9 && Math.random() < 0.32;
      this.things.push(bird ? { bird, x: this.W + 60, w: 34, lo: 62, hi: 104 } : { n: 1 + Math.floor(Math.random() * (1.4 + d * 1.8)), x: this.W + 60, s: lerp(0.8, 1.1, Math.random()) });
      const o = this.things.at(-1);
      if (!bird) { o.w = 20 + (o.n - 1) * 17; o.lo = 0; o.hi = 66 * o.s; }
      this.next = this.speed * lerp(1.25, 0.95, d) + Math.random() * 380;
    }
    const top = this.duck ? 50 : 96;
    for (const o of this.things) {
      o.x -= step * (o.bird ? 1.12 : 1);
      if (!o.hit && !this.safeT && Math.abs(o.x - X - 6) < o.w + 24 && this.y < o.hi - 8 && this.y + top > o.lo) {
        o.hit = true; this.lives--; this.safeT = 1.7; this.audio.play('hurt'); this.fx.hurt(); this.fx.burst(X, GROUND - 50, C.alarm, 24, 380);
        if (this.lives <= 0) this.over = true;
      } else if (!o.hit && !o.done && o.x < X - 60) { o.done = true; this.bonus = (this.bonus || 0) + 25; this.fx.label('+25', X, GROUND - 150); this.audio.play('coin'); }
    }
    this.things = this.things.filter((o) => o.x > -120);
    for (const m of this.hills) { m.x -= step * 0.14; if (m.x < -240) { m.x += 1710; m.h = 50 + Math.random() * 130; } }
    this.score = Math.floor(this.dist / 40) + (this.bonus || 0);
  }
  draw(g) {
    g.hair(C.dim, (c) => { for (const m of this.hills) { c.moveTo(m.x - 150, GROUND); c.lineTo(m.x, GROUND - m.h); c.lineTo(m.x + 30, GROUND - m.h * 0.8); c.lineTo(m.x + 170, GROUND); } }, 1.4, 0.8);
    g.stroke(C.beam, 2, (c) => { c.moveTo(0, GROUND); c.lineTo(g.W, GROUND); });
    g.hair(C.beam, (c) => { for (let i = 0; i < 26; i++) { const x = ((i * 97 - this.dist) % (g.W + 100) + g.W + 100) % (g.W + 100) - 50, y = GROUND + 18 + (i * 53) % 110; c.moveTo(x, y); c.lineTo(x + 12 + (i * 31) % 40, y); } }, 1.4, 0.5);
    for (const o of this.things) {
      if (o.bird) {
        const f = Math.sin(this.t * 13) * 26, y = GROUND - 84;
        g.stroke(C.alarm, 2.6, (c) => { poly([[o.x - 36, y], [o.x - 18, y - 9], [o.x + 26, y - 4], [o.x + 36, y + 4], [o.x - 12, y + 8]])(c); poly([[o.x - 8, y - 4], [o.x + 6, y - f], [o.x + 16, y - 2]], false)(c); });
      } else for (let i = 0; i < o.n; i++) g.solid(C.alarm, 2.6, poly(place(CACTUS, o.x + (i - (o.n - 1) / 2) * 36, GROUND, o.s * (i % 2 ? 0.8 : 1))));
    }
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const y = GROUND - this.y, run = this.y ? 0 : Math.sin(this.dist / 26), duck = this.duck > 0;
    g.solid(C.strike, 3, poly(place(duck ? DUCKED : BODY, X, y)));
    g.stroke(C.strike, 3, (c) => {
      for (const s of [1, -1]) { const lift = Math.max(0, run * s) * 14, bx = X - 2 + s * 8; c.moveTo(bx, y - 17); c.lineTo(bx - 4 + run * s * 6, y - 8 - lift); c.lineTo(bx + 5 + run * s * 6, y - lift); c.lineTo(bx + 13 + run * s * 6, y - lift); }
      if (!duck) { c.moveTo(X + 24, y - 52); c.lineTo(X + 36, y - 48); c.lineTo(X + 35, y - 42); }
      const ex = X + (duck ? 48 : 28), ey = y - (duck ? 49 : 89); c.moveTo(ex + 2, ey); c.arc(ex, ey, 2, 0, 7);
    });
  }
  bot() {
    const o = this.things.filter((q) => q.x > X - 20).sort((a, b) => a.x - b.x)[0];
    const near = o && o.x - X < this.speed * (o.bird ? 0.3 : 0.24) + o.w;
    return { lift: near ? (o.bird ? -1 : 1) : 0 };
  }
}

export default {
  id: 'rex', title: 'Rex', blurb: 'The offline dinosaur. Jump the cacti, duck the birds.', hold: 0.5, Game: Rex,
  lessons: [raise('Lift your hand to jump'), lower('Drop your hand to duck'), squeeze('Or pinch your fingers to jump')],
  icon(g, x, y, s, t, color) {
    const hop = Math.max(0, Math.sin(t * 3)) * s * 0.35;
    g.stroke(color, 2, poly(place(BODY, x - s * 0.4, y + s * 0.62 - hop, s / 88)));
    g.stroke(C.alarm, 2, poly(place(CACTUS, x + s * 0.75, y + s * 0.6, s / 95)));
    g.stroke(color, 2, (c) => { c.moveTo(x - s * 1.2, y + s * 0.62); c.lineTo(x + s * 1.2, y + s * 0.62); });
  },
};
