// Shards, rings, floating score text and screen shake, shared by all games.
import { C } from './gfx.js';

export class Fx {
  constructor() { this.bits = []; this.rings = []; this.labels = []; this.booms = []; this.shakeT = 0; this.flashT = 0; }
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
    for (const b of this.booms) b.t += dt;
    this.booms = this.booms.filter((b) => b.t < 0.5);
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
  /** Fireball: hot core, coloured bloom, then smoke. */
  boom(x, y, size) { this.booms.push({ x, y, size, t: 0, a: Math.random() * 6 }); }
  draw(g) {
    for (const b of this.booms) {
      const k = b.t / 0.5, r = b.size * (0.4 + 0.6 * Math.sqrt(k));
      g.sprite('puff', b.x, b.y - k * 20, r, r, b.a + k, { tint: '#6a3f7a', alpha: 0.7 * (1 - k) });
      g.sprite('glow', b.x, b.y, r * 1.5, r * 1.5, 0, { tint: '#ff7a2f', add: true, alpha: 1 - k });
      if (k < 0.5) g.sprite('glow', b.x, b.y, r * 0.8, r * 0.8, 0, { tint: '#fff3b0', add: true, alpha: 1 - k * 2 });
    }
    for (const b of this.bits) {
      const k = 1 - b.t / b.life, s = (6 + b.len) * (0.5 + 0.5 * k);
      g.sprite('chip', b.x, b.y, s, s * 0.7, b.a, { tint: b.color, alpha: Math.min(1, k * 2) });
    }
    for (const r of this.rings) g.hair(r.color, (c) => c.arc(r.x, r.y, r.to * Math.sqrt(r.t), 0, 7), 2 + 6 * (1 - r.t), 1 - r.t);
    for (const l of this.labels) g.sign(l.str, l.x, l.y, l.size * 1.1, l.color, 'center', Math.min(1, 2 - l.t / 0.45));
    if (this.flashT) g.image('vignette', 0, 0, g.W, 720, { tint: '#ff1f3d', alpha: this.flashT / 0.35 });
  }
}
