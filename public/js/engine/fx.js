// Shards, rings, floating score text and screen shake, shared by all games.
import { C } from './gfx.js';

export class Fx {
  constructor() { this.bits = []; this.rings = []; this.labels = []; this.shakeT = 0; this.flashT = 0; }
  burst(x, y, color = C.strike, n = 14, speed = 260) {
    if (this.bits.length > 160) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, v = speed * (0.3 + Math.random());
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a, w: (Math.random() - 0.5) * 14, len: 5 + Math.random() * 13, t: 0, life: 0.35 + Math.random() * 0.5, color });
    }
  }
  ring(x, y, color = C.beam, to = 90) { this.rings.push({ x, y, color, to, t: 0 }); }
  label(str, x, y, color = C.glow, size = 20) { this.labels.push({ str, x, y, color, size, t: 0 }); }
  shake(s = 0.35) { this.shakeT = Math.max(this.shakeT, s); }
  hurt() { this.flashT = 0.35; this.shake(0.45); }
  update(dt) {
    for (const b of this.bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 420 * dt; b.a += b.w * dt; }
    for (const r of this.rings) r.t += dt * 2.4;
    for (const l of this.labels) { l.t += dt; l.y -= 50 * dt; }
    this.bits = this.bits.filter((b) => b.t < b.life);
    this.rings = this.rings.filter((r) => r.t < 1);
    this.labels = this.labels.filter((l) => l.t < 0.9);
    this.shakeT = Math.max(0, this.shakeT - dt); this.flashT = Math.max(0, this.flashT - dt);
  }
  applyShake(g) {
    const s = this.shakeT * 26;
    g.shift((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  draw(g) {
    const groups = {};
    for (const b of this.bits) (groups[b.color] ||= []).push(b);
    for (const color in groups) {
      g.stroke(color, 2, (c) => {
        for (const b of groups[color]) {
          const l = b.len * (1 - b.t / b.life), dx = Math.cos(b.a) * l, dy = Math.sin(b.a) * l;
          c.moveTo(b.x - dx, b.y - dy); c.lineTo(b.x + dx, b.y + dy);
        }
      });
    }
    for (const r of this.rings) g.circle(r.color, 2, r.x, r.y, r.to * Math.sqrt(r.t), 1 - r.t);
    for (const l of this.labels) g.title(l.str, l.x, l.y, l.size, l.color, 'center', 1, 1 - l.t / 0.9);
    if (this.flashT) g.stroke(C.alarm, 14, (c) => c.rect(4, 4, g.W - 8, 712), this.flashT / 0.35);
  }
}
