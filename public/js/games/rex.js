import { C, poly } from '../engine/gfx.js';
import { clamp, lerp } from '../vision/filter.js';
import { lower, raise, squeeze } from './lessons.js';

const GROUND = 560, X = 190;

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
    g.image('desert', 0, 0, g.W, GROUND + 10);
    const strip = (name, speed, y, w, h, opt) => { for (let x = -((this.dist * speed) % w); x < g.W; x += w) g.image(name, x, y, w + 1, h, opt); };
    for (const [i, m] of this.hills.entries()) if (i % 2) g.sprite('cloud', m.x, 60 + m.h, 210, 105, 0, { alpha: 0.9 });
    strip('mesa', 0.12, GROUND - 190, 760, 200); strip('dunes', 0.3, GROUND - 92, 620, 110); strip('sand', 1, GROUND - 6, 540, 170);
    for (const o of this.things) {
      if (o.bird) { const y = GROUND - 84; g.sprite('shadow', o.x, GROUND + 12, 90, 20, 0, { alpha: 0.6 }); g.sprite(`ptero${Math.floor(this.t * 7) % 2}`, o.x, y, 112, 100); } else {
        g.sprite('shadow', o.x, GROUND + 6, o.w * 2 + 70, 24);
        for (let i = 0; i < o.n; i++) { const k = o.s * (i % 2 ? 0.82 : 1) * 0.52; g.image(`cactus${(i + Math.floor(o.s * 50)) % 3}`, o.x + (i - (o.n - 1) / 2) * 36 - 56 * k, GROUND + 8 - 160 * k, 112 * k, 160 * k); }
      }
    }
    g.sprite('shadow', X, GROUND + 8, 120 - this.y * 0.25, 24, 0, { alpha: 0.9 });
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const y = GROUND + 6 - this.y, run = this.y ? 0.4 : Math.sin(this.dist / 26), duck = this.duck > 0;
    const foot = (s, color) => { const lift = Math.max(0, run * s) * 16, x = X - 6 + s * 9, swing = run * s * 10; g.limb(color, 13, poly([[x, y - 26], [x - 4 + swing, y - 14 - lift], [x + 2 + swing, y - 5 - lift], [x + 13 + swing, y - 5 - lift]], false)); };
    foot(-1, '#118a5e'); foot(1, '#2fb85a');
    g.sprite('rex', X + (duck ? 12 : 4), y - (duck ? 44 : 66), duck ? 150 : 132, duck ? 74 : 109, duck ? 0.08 : this.y ? -0.12 : Math.abs(run) * 0.03);
  }
  bot() {
    const o = this.things.filter((q) => q.x > X - 20).sort((a, b) => a.x - b.x)[0];
    const near = o && o.x - X < this.speed * (o.bird ? 0.3 : 0.24) + o.w;
    return { lift: near ? (o.bird ? -1 : 1) : 0 };
  }
}

export default {
  id: 'rex', title: 'Rex', blurb: 'The offline dinosaur. Jump the cacti, duck the birds.', Game: Rex,
  lessons: [raise('Lift your hand to jump'), lower('Drop your hand to duck'), squeeze('Or pinch your fingers to jump')],
  cover(g, x, y, w, h, t) {
    g.image('desert', x, y, w, h * 0.82); g.image('mesa', x, y + h * 0.34, w, h * 0.42); g.image('sand', x, y + h * 0.74, w, h * 0.26, { part: [0, 0, 0.5, 0.6] });
    const hop = Math.max(0, Math.sin(t * 3.4)) * 26; g.sprite('shadow', x + w * 0.36, y + h * 0.8, 76, 14);
    g.image('cactus0', x + w * 0.7, y + h * 0.42, 48, 68); g.sprite('rex', x + w * 0.36, y + h * 0.58 - hop, 104, 86, -hop / 180);
  },
};
