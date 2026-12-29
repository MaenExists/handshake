import { C, place, poly } from '../engine/gfx.js';
import { clamp, ease, lerp } from '../vision/filter.js';
import { roam, squeeze } from './lessons.js';

const SHIP = [[0, -26], [9, -6], [26, 14], [9, 10], [0, 18], [-9, 10], [-26, 14], [-9, -6]];
const KINDS = {
  dart: { shape: [[0, 20], [16, -14], [0, -5], [-16, -14]], hp: 1, r: 18, pts: 20 },
  moth: { shape: [[0, 14], [10, 2], [28, 12], [22, -12], [6, -8], [0, -16], [-6, -8], [-22, -12], [-28, 12], [-10, 2]], hp: 2, r: 24, pts: 40 },
  eye: { shape: [[0, 24], [21, 12], [21, -12], [0, -24], [-21, -12], [-21, 12]], hp: 4, r: 26, pts: 80 },
  carrier: { shape: [[0, 60], [34, 36], [96, 44], [120, -10], [70, -44], [-70, -44], [-120, -10], [-96, 44], [-34, 36]], hp: 60, r: 92, pts: 800 },
};

class Swarm {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.lives = 3; this.over = false; this.t = 0; this.x = this.W / 2; this.y = 600; this.bank = 0;
    this.shots = []; this.foes = []; this.bullets = []; this.drops = []; this.wave = 0; this.gap = 0.8; this.fire = 0; this.charge = 0.5; this.safeT = 1.5; this.power = 0;
    this.stars = Array.from({ length: 50 }, () => [Math.random() * this.W, Math.random() * 720, 0.3 + Math.random()]);
  }
  get tempo() { return 1 + Math.min(0.3, this.wave * 0.02); }
  spawn() {
    this.wave++;
    const w = this.wave, hard = 1 + w * 0.06;
    if (w % 5 === 0) { this.add('carrier', { x: this.W / 2, y: -80, path: 'boss', hp: 40 + w * 5 }); this.fx.label('Carrier inbound', this.W / 2, 300, C.alarm, 40); return; }
    this.fx.label(`Wave ${w}`, this.W / 2, 300, C.beam, 32);
    const n = Math.min(12, 5 + Math.floor(w * 0.7)), form = ['snake', 'vee', 'rain', 'cross'][Math.floor(Math.random() * 4)];
    for (let i = 0; i < n; i++) {
      const kind = w > 2 && i % 4 === 3 ? 'eye' : w > 1 && i % 2 ? 'moth' : 'dart', m = i - (n - 1) / 2;
      if (form === 'snake') this.add(kind, { x0: this.W / 2, y: -40 - i * 62, path: 'snake', p: i * 0.35 });
      if (form === 'vee') this.add(kind, { x: this.W / 2 + m * 78, y: -40 - Math.abs(m) * 46, path: 'down' });
      if (form === 'rain') this.add(kind, { x: this.W * (0.1 + 0.8 * Math.random()), y: -40 - i * 95, path: 'down' });
      if (form === 'cross') this.add(kind, { x: i % 2 ? -40 - i * 50 : this.W + 40 + i * 50, y: 70 + (i % 4) * 62, path: 'side', dir: i % 2 ? 1 : -1 });
    }
    for (const f of this.foes) f.v = hard * this.pace;
  }
  add(kind, o) { this.foes.push({ kind, ...KINDS[kind], t: 0, v: 1, cool: 1 + Math.random() * 3, x: 0, ...o }); }
  update(dt, h) {
    this.t += dt; this.safeT = Math.max(0, this.safeT - dt); this.power = Math.max(0, this.power - dt);
    if (h.present) {
      const tx = lerp(30, this.W - 30, h.x), ty = lerp(230, 690, h.y), ox = this.x;
      this.x += ease(20, dt) * (tx - this.x); this.y += ease(20, dt) * (ty - this.y);
      this.bank += ease(10, dt) * (clamp((this.x - ox) / dt / 1500, -0.5, 0.5) - this.bank);
    }
    this.fire -= dt;
    if (this.fire <= 0) {
      this.fire = 0.17; this.audio.play('shot');
      for (const d of this.power ? [-0.13, -0.04, 0.04, 0.13] : [-0.02, 0.02]) this.shots.push({ x: this.x + d * 260, y: this.y - 22, vx: d * 900 * (this.power ? 1 : 0), vy: -920 });
    }
    if (h.grabbed && this.charge >= 1) this.pulse();
    if (!this.foes.length) { this.gap -= dt; if (this.gap <= 0) { this.gap = 1.1; this.spawn(); } }
    for (const f of this.foes) {
      f.t += dt;
      const v = 95 * f.v;
      if (f.path === 'snake') { f.y += v * dt; f.x = f.x0 + Math.sin(f.t * 1.5 + f.p) * this.W * 0.34; } else if (f.path === 'down') { f.y += v * dt; f.x += Math.sin(f.t * 2) * 40 * dt; } else if (f.path === 'side') { f.x += f.dir * v * 1.5 * dt; f.y += 26 * dt; if ((f.dir > 0 && f.x > this.W + 40) || (f.dir < 0 && f.x < -40)) f.dir *= -1; } else { f.y = Math.min(130, f.y + 70 * dt); f.x = this.W / 2 + Math.sin(f.t * 0.7) * this.W * 0.27; }
      f.hot = Math.max(0, (f.hot || 0) - dt);
      f.cool -= dt;
      if (f.cool <= 0 && f.y > 0 && f.y < 480 && (f.kind === 'eye' || f.kind === 'carrier' || this.wave > 5)) {
        const a = Math.atan2(this.y - f.y, this.x - f.x), boss = f.kind === 'carrier';
        for (const s of boss ? [-0.5, -0.25, 0, 0.25, 0.5] : [0]) this.bullets.push({ x: f.x, y: f.y + 10, vx: Math.cos(a + s) * 235, vy: Math.sin(a + s) * 235 });
        f.cool = boss ? 1.15 : 2.6 + Math.random() * 2;
      }
      if (f.y > 770) f.dead = true;
      if (Math.hypot(f.x - this.x, f.y - this.y) < f.r + 12) { this.hurt(); if (f.kind !== 'carrier') this.damage(f, 99); }
    }
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      const f = this.foes.find((q) => !q.dead && Math.abs(q.x - s.x) < q.r + 4 && Math.abs(q.y - s.y) < Math.min(48, q.r) + 8);
      if (f) { s.gone = true; this.damage(f, 1); }
    }
    for (const b of this.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; if (Math.hypot(b.x - this.x, b.y - this.y) < 15) { b.gone = true; this.hurt(); } }
    for (const d of this.drops) { d.y += 130 * dt; if (Math.hypot(d.x - this.x, d.y - this.y) < 46) { d.gone = true; this.power = 8; this.audio.play('win'); this.fx.label('Quad shot', this.x, this.y - 50); } }
    const inView = (q) => !q.gone && q.y > -30 && q.y < 750 && q.x > -30 && q.x < this.W + 30;
    this.shots = this.shots.filter(inView); this.bullets = this.bullets.filter(inView); this.drops = this.drops.filter(inView);
    this.foes = this.foes.filter((f) => !f.dead);
    for (const s of this.stars) { s[1] += s[2] * 90 * dt; if (s[1] > 720) { s[1] = 0; s[0] = Math.random() * this.W; } }
  }
  damage(f, n) {
    f.hp -= n; f.hot = 0.08;
    if (f.hp > 0 || f.dead) return;
    f.dead = true; this.score += f.pts; this.charge = Math.min(1, this.charge + 0.06);
    this.audio.play('boom'); this.fx.burst(f.x, f.y, C.alarm, f.kind === 'carrier' ? 60 : 12, 320); this.fx.ring(f.x, f.y, C.alarm, f.r * 2.4);
    if (f.kind === 'carrier') { this.fx.shake(0.8); this.lives = Math.min(3, this.lives + 1); }
    if (f.kind === 'carrier' || Math.random() < 0.055) this.drops.push({ x: f.x, y: f.y });
  }
  pulse() {
    this.charge = 0; this.bullets = []; this.audio.play('boom'); this.fx.ring(this.x, this.y, C.glow, 900); this.fx.shake(0.4);
    for (const f of this.foes) if (f.y > -30) this.damage(f, 12);
  }
  hurt() {
    if (this.safeT) return;
    this.lives--; this.safeT = 2; this.audio.play('hurt'); this.fx.hurt(); this.fx.burst(this.x, this.y, C.strike, 26, 420);
    if (this.lives <= 0) { this.over = true; this.result = `Wave ${this.wave}`; }
  }
  draw(g) {
    g.hair(C.beam, (c) => { for (const [x, y, v] of this.stars) { c.moveTo(x, y); c.lineTo(x, y + v * 5); } }, 1.4, 0.45);
    g.stroke(C.glow, 2.6, (c) => { for (const s of this.shots) { c.moveTo(s.x, s.y); c.lineTo(s.x, s.y - 16); } });
    for (const f of this.foes) {
      const spin = f.kind === 'eye' ? f.t : 0;
      g.solid(f.hot ? C.strike : C.alarm, 2.6, poly(place(f.shape, f.x, f.y, 1, spin)));
      if (f.kind === 'eye') g.circle(C.alarm, 2, f.x, f.y, 8);
      if (f.kind === 'carrier') { const w = 150 * Math.max(0, f.hp) / (40 + this.wave * 5); g.line(C.alarm, 5, f.x - 75, f.y - 66, f.x - 75 + w, f.y - 66); g.circle(C.rival, 2.4, f.x, f.y, 18 + Math.sin(f.t * 6) * 4); }
    }
    if (this.bullets.length) g.stroke(C.rival, 3, (c) => { for (const b of this.bullets) { c.moveTo(b.x + 5, b.y); c.arc(b.x, b.y, 5, 0, 7); } });
    for (const d of this.drops) g.stroke(C.glow, 2.6, poly(place([[0, -16], [14, 0], [0, 16], [-14, 0]], d.x, d.y, 1 + 0.15 * Math.sin(this.t * 9))));
    if (!(this.safeT && Math.floor(this.safeT * 12) % 2)) {
      g.solid(C.strike, 3, poly(place(SHIP, this.x, this.y, 1, this.bank)));
      const f = 10 + Math.random() * 14; g.stroke(C.beam, 2.4, poly(place([[-5, 18], [0, 18 + f], [5, 18]], this.x, this.y, 1, this.bank), false));
    }
    const full = this.charge >= 1;
    g.stroke(C.dim, 2, (c) => c.rect(28, 676, 200, 14));
    g.fill(full ? C.glow : C.beam, (c) => c.rect(31, 679, 194 * this.charge, 8));
    g.text(full ? 'Pinch to fire pulse' : 'Pulse charging', 28, 666, 14, full ? C.glow : C.beam);
  }
  bot() {
    const danger = [...this.bullets, ...this.foes].filter((b) => Math.hypot(b.x - this.x, b.y - this.y) < 150);
    const f = this.foes.filter((q) => q.y > 0 && q.y < this.y - 60).sort((a, b) => b.y - a.y)[0];
    let x = f ? f.x : this.W / 2, y = 610;
    for (const d of danger) { x = this.x + Math.sign(this.x - d.x || 1) * 170; if (x < 60 || x > this.W - 60) x = this.W / 2; }
    return { x: clamp((x - 30) / (this.W - 60)), y: (y - 230) / 460, grabbed: this.charge >= 1 && (danger.length > 2 || this.foes.length > 7) };
  }
}

export default {
  id: 'swarm', title: 'Swarm', blurb: 'Your hand is the ship. Guns fire themselves.', hold: 0.55, Game: Swarm,
  lessons: [roam('Move your open hand to fly'), squeeze('Pinch to fire a pulse when it is charged')],
  icon(g, x, y, s, t, color) {
    g.stroke(C.alarm, 2, (c) => { for (const k of [-1, 0, 1]) poly(place(KINDS.moth.shape, x + k * s * 0.72 + Math.sin(t * 2) * s * 0.12, y - s * 0.42, s / 85))(c); });
    g.stroke(color, 2.2, poly(place(SHIP, x, y + s * 0.5, s / 72)));
    g.stroke(C.glow, 2.2, (c) => { const k = (t * 1.6) % 1; c.moveTo(x, y + s * (0.15 - k * 0.4)); c.lineTo(x, y + s * (0.02 - k * 0.4)); });
  },
};
