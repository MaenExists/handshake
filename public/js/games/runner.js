import { C, poly } from '../engine/gfx.js';
import { clamp, ease, lerp } from '../vision/filter.js';
import { lower, raise, sides } from './lessons.js';

const LANE = 1.9, EYE = 2.7, NEAR = 5, F = 600, FAR = 84;
const LOW = 0.8, GATE = 1.15;

class Runner {
  constructor(env) {
    Object.assign(this, env);
    this.score = 0; this.lives = 3; this.over = false; this.t = 0;
    this.lane = 0; this.x = 0; this.y = 0; this.vy = 0; this.duck = 0; this.safeT = 0; this.ready = true;
    this.dist = 0; this.coins = 0; this.things = []; this.safe = 0; this.next = 12; this.phase = 0;
    this.racks = Array.from({ length: 18 }, (_, i) => ({ side: i % 2 ? 1 : -1, z: (i >> 1) * 10, h: 3 + Math.random() * 8, w: 1 + Math.random() * 2.5 }));
  }
  get speed() { return Math.min(34, 15 + this.t * 0.3) * this.pace * (this.safeT > 1 ? 0.7 : 1); }
  get tempo() { return 0.85 + this.speed / 60; }

  row(z) {
    const d = clamp(this.t / 75), gap = this.speed * lerp(1.25, 0.86, d);
    const was = this.safe;
    this.safe = clamp(was + Math.floor(Math.random() * 3) - 1, -1, 1);
    for (const lane of [-1, 0, 1]) {
      if (lane === this.safe) {
        // The open lane is always passable: at most a jump or a slide, and only if no lane change is needed.
        const trick = was === lane && this.t > 5 && Math.random() < 0.35 + 0.35 * d;
        const kind = trick ? (Math.random() < 0.55 ? 'low' : 'gate') : null;
        if (kind) this.things.push({ kind, lane, z, len: 0.4 });
        for (let i = -2; i <= 2; i++) this.things.push({ kind: 'coin', lane, z: z + i * 1.8, len: 0, y: kind === 'low' ? 1.75 - i * i * 0.14 : 0.6 });
      } else if (Math.random() < 0.5 + 0.4 * d) {
        const r = Math.random();
        this.things.push(r < 0.6 ? { kind: 'wall', lane, z, len: 1.5 + Math.random() * gap * 0.35 } : { kind: r < 0.8 ? 'low' : 'gate', lane, z, len: 0.4 });
      }
    }
    return gap;
  }

  update(dt, h) {
    this.t += dt;
    const step = this.speed * dt;
    this.dist += step; this.phase += step * 0.75; this.safeT = Math.max(0, this.safeT - dt);
    if (h.present) {
      const pad = 0.035;
      if (h.x < 0.37 - (this.lane === -1 ? -pad : pad)) this.lane = -1;
      else if (h.x > 0.63 + (this.lane === 1 ? -pad : pad)) this.lane = 1;
      else if (h.x > 0.37 + pad && h.x < 0.63 - pad) this.lane = 0;
      if (h.lift < 0.32) this.ready = true;
      if (h.lift > 0.52 && this.ready && this.y === 0) { this.vy = 8.6; this.y = 0.01; this.ready = false; this.duck = 0; this.audio.play('jump'); }
      if (h.lift < -0.46) {
        if (!this.duck) this.audio.play('duck');
        this.duck = 0.5;
        if (this.y > 0) this.vy = Math.min(this.vy, -9);
      }
    }
    this.duck = Math.max(0, this.duck - dt);
    this.x += ease(13, dt) * (this.lane * LANE - this.x);
    if (this.y > 0) { this.vy -= 22 * dt; this.y = Math.max(0, this.y + this.vy * dt); }

    this.next -= step;
    if (this.next <= 0) this.next += this.row(FAR);
    for (const o of this.things) {
      o.z -= step;
      if (o.z > 0.35 || o.z + o.len < -0.35 - step || o.hit) continue;
      if (Math.abs(this.x - o.lane * LANE) > (o.kind === 'coin' ? 1.1 : 1.0)) continue;
      if (o.kind === 'coin') {
        if (Math.abs(o.y - this.y - 0.7) < 1.1) { o.hit = true; this.coins++; this.audio.play('coin'); const [x, y] = this.at(o.lane * LANE, o.y, 0.3); this.fx.burst(x, y, C.glow, 5, 160); }
      } else if (!this.safeT && (o.kind === 'wall' || (o.kind === 'low' ? this.y < LOW - 0.1 : !this.duck))) {
        o.hit = true; this.lives--; this.safeT = 1.8; this.audio.play('hurt'); this.fx.hurt();
        const [x, y] = this.at(this.x, 1, 0); this.fx.burst(x, y, C.alarm, 26, 420);
        if (this.lives <= 0) this.over = true;
      }
    }
    this.things = this.things.filter((o) => o.z + o.len > -3 && !(o.hit && o.kind === 'coin'));
    for (const r of this.racks) { r.z -= step; if (r.z < -8) { r.z += 90; r.h = 3 + Math.random() * 8; } }
    this.score = Math.floor(this.dist + this.coins * 10);
  }

  at(x, y, z) { const s = F / (z + NEAR); return [this.W / 2 + (x - this.x * 0.55) * s, 262 + (EYE - y) * s]; }

  box(g, color, x0, x1, y0, y1, z0, z1, w, alpha = 1) {
    const a = this.at.bind(this), side = this.x * 0.55 > x1 ? x1 : this.x * 0.55 < x0 ? x0 : null;
    if (y1 < EYE) g.solid(color, w, poly([a(x0, y1, z0), a(x1, y1, z0), a(x1, y1, z1), a(x0, y1, z1)]), alpha * 0.7);
    if (side !== null) g.solid(color, w, poly([a(side, y0, z0), a(side, y1, z0), a(side, y1, z1), a(side, y0, z1)]), alpha * 0.7);
    g.solid(color, w, poly([a(x0, y0, z0), a(x1, y0, z0), a(x1, y1, z0), a(x0, y1, z0)]), alpha);
  }

  draw(g) {
    const a = this.at.bind(this), clip = -NEAR + 1.4;
    g.hair(C.dim, (c) => { c.moveTo(0, 262); c.lineTo(g.W, 262); });
    for (const r of [...this.racks].sort((p, q) => q.z - p.z)) {
      const x0 = r.side * 5.2, x1 = r.side * (5.2 + r.w), z0 = Math.max(clip, r.z), z1 = r.z + 6;
      if (z1 <= z0) continue;
      const fade = clamp(1.15 - r.z / 85, 0.12, 1);
      g.fill('#000', (c) => { poly([a(x0, 0, z0), a(x0, r.h, z0), a(x0, r.h, z1), a(x0, 0, z1)])(c); poly([a(x0, 0, z0), a(x1, 0, z0), a(x1, r.h, z0), a(x0, r.h, z0)])(c); });
      g.hair(C.dim, (c) => {
        poly([a(x0, 0, z0), a(x0, r.h, z0), a(x0, r.h, z1), a(x0, 0, z1)])(c);
        poly([a(x0, r.h, z0), a(x1, r.h, z0), a(x1, 0, z0)], false)(c);
        for (let y = 1; y < r.h - 0.4; y += 1.1) { c.moveTo(...a(x0, y, z0 + 0.5)); c.lineTo(...a(x0, y, z1 - 0.5)); }
      }, 1.3, fade);
    }
    g.hair(C.dim, (c) => {
      for (let z = 4 - (this.dist % 4) - 4; z < FAR; z += 4) if (z > clip) { c.moveTo(...a(-1.5 * LANE, 0, z)); c.lineTo(...a(1.5 * LANE, 0, z)); }
    }, 1.1, 0.7);
    g.stroke(C.beam, 1.6, (c) => { for (const x of [-1.5, -0.5, 0.5, 1.5]) { c.moveTo(...a(x * LANE, 0, clip)); c.lineTo(...a(x * LANE, 0, FAR)); } }, 0.6);

    const list = this.things.filter((o) => !o.hit && o.z + o.len > clip).sort((p, q) => q.z - p.z);
    let drawn = false;
    for (const o of list) {
      if (!drawn && o.z < 0) { this.figure(g); drawn = true; }
      const x = o.lane * LANE, z = Math.max(clip, o.z), w = clamp(14 / (z + NEAR), 1, 3), fade = clamp(1.25 - o.z / FAR, 0.15, 1);
      if (o.kind === 'coin') {
        const [px, py] = a(x, o.y, z), r = 0.2 * F / (z + NEAR), sq = Math.abs(Math.cos(this.t * 4 + o.z * 0.3));
        g.stroke(C.glow, w, (c) => { c.moveTo(px, py - r); c.lineTo(px + r * sq, py); c.lineTo(px, py + r); c.lineTo(px - r * sq, py); c.closePath(); }, fade);
      } else if (o.kind === 'wall') {
        this.box(g, C.alarm, x - 0.8, x + 0.8, 0, 2.3, z, Math.max(z + 0.1, o.z + o.len), w, fade);
        g.stroke(C.alarm, w * 0.7, (c) => { c.moveTo(...a(x - 0.8, 0, z)); c.lineTo(...a(x + 0.8, 2.3, z)); c.moveTo(...a(x + 0.8, 0, z)); c.lineTo(...a(x - 0.8, 2.3, z)); }, fade * 0.6);
      } else if (o.kind === 'low') {
        this.box(g, C.alarm, x - 0.85, x + 0.85, 0, LOW, z, z + 0.4, w, fade);
        g.stroke(C.strike, w, poly([a(x - 0.3, 0.25, z), a(x, 0.58, z), a(x + 0.3, 0.25, z)], false), fade);
      } else {
        g.stroke(C.alarm, w, (c) => { for (const s of [-0.85, 0.85]) { c.moveTo(...a(x + s, 0, z)); c.lineTo(...a(x + s, GATE, z)); } }, fade);
        this.box(g, C.alarm, x - 0.85, x + 0.85, GATE, 2.2, z, z + 0.4, w, fade);
        g.stroke(C.strike, w, poly([a(x - 0.3, 1.85, z), a(x, 1.5, z), a(x + 0.3, 1.85, z)], false), fade);
      }
    }
    if (!drawn) this.figure(g);
  }

  figure(g) {
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const s = Math.sin(this.phase), k = Math.cos(this.phase), air = this.y > 0, duck = this.duck > 0;
    const lean = (this.lane * LANE - this.x) * 0.22;
    const P = (x, y) => this.at(this.x + x + lean * y, this.y + y, 0);
    const hip = duck ? 0.35 : 0.88, neck = duck ? 0.62 : 1.45, head = duck ? 0.78 : 1.7;
    const leg = (side, lift) => [P(side * 0.12, hip), P(side * (duck ? 0.5 : 0.18), hip * 0.55 + lift * 0.22), P(side * (duck ? 0.75 : 0.15), Math.max(0, lift * 0.42))];
    const arm = (side, lift) => [P(side * 0.24, neck - 0.05), P(side * 0.42, neck - 0.36), P(side * 0.3, neck - 0.42 + lift * 0.4)];
    g.stroke(C.strike, 4, (c) => {
      poly(leg(-1, air ? 0.8 : Math.max(0, s)), false)(c); poly(leg(1, air ? 0.4 : Math.max(0, -s)), false)(c);
      poly(arm(-1, air ? 1 : k), false)(c); poly(arm(1, air ? 1 : -k), false)(c);
      poly([P(-0.24, neck), P(0.24, neck), P(0.13, hip), P(-0.13, hip)])(c);
      const [hx, hy] = P(0, head + 0.05); c.moveTo(hx + 17, hy); c.arc(hx, hy, 17, 0, 7);
    });
    const [sx, sy] = this.at(this.x, 0, 0);
    g.stroke(C.beam, 1.5, (c) => c.ellipse(sx, sy, 40 / (1 + this.y), 9 / (1 + this.y), 0, 0, 7), 0.6);
  }

  bot() {
    const ahead = this.things.filter((o) => o.kind !== 'coin' && !o.hit && o.z + o.len > -0.5 && o.z < this.speed * 0.95);
    const cost = (l) => ahead.filter((o) => o.lane === l).reduce((n, o) => n + (o.kind === 'wall' ? 100 : 5) / (1 + Math.max(0, o.z) / 20), Math.abs(l - this.lane) * 2);
    const lane = [-1, 0, 1].sort((p, q) => cost(p) - cost(q))[0];
    const o = ahead.filter((q) => q.lane === this.lane).sort((p, q) => p.z - q.z)[0];
    const near = o && o.z < this.speed * 0.3;
    return { x: 0.5 + lane * 0.35, lift: near && o.kind === 'low' ? 1 : near && o.kind === 'gate' ? -1 : 0 };
  }
}

export default {
  id: 'runner', title: 'Night run', blurb: 'Three lanes, endless road. Dodge, jump, slide.', hold: 0.42, Game: Runner,
  lessons: [sides('Move your hand left and right to change lanes'), raise('Lift your hand to jump'), lower('Drop your hand to slide')],
  icon(g, x, y, s, t, color) {
    g.stroke(color, 2, (c) => {
      for (const k of [-1, -0.33, 0.33, 1]) { c.moveTo(x + k * s * 0.25, y - s * 0.5); c.lineTo(x + k * s * 1.3, y + s * 0.7); }
      for (let i = 0; i < 4; i++) { const q = ((i + t) % 4) / 4, yy = y - s * 0.5 + s * 1.2 * q * q, w = s * (0.25 + 1.05 * q * q); c.moveTo(x - w, yy); c.lineTo(x + w, yy); }
    });
    g.solid(C.alarm, 2, (c) => c.rect(x - s * 0.2, y - s * 0.45, s * 0.4, s * 0.45));
  },
};
