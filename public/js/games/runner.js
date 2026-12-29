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
    this.racks = Array.from({ length: 18 }, (_, i) => ({ side: i % 2 ? 1 : -1, z: (i >> 1) * 10, h: 5 + Math.random() * 6.5, w: 1 + Math.random() * 2.5, look: (i * 7 + (i >> 1)) % 4 }));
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
    for (const r of this.racks) { r.z -= step; if (r.z < -8) { r.z += 90; r.h = 5 + Math.random() * 6.5; r.look = Math.floor(Math.random() * 4); } }
    this.score = Math.floor(this.dist + this.coins * 10);
  }

  at(x, y, z) { const s = F / (z + NEAR); return [this.W / 2 + (x - this.x * 0.55) * s, 262 + (EYE - y) * s]; }

  /** Textured surface from four [x, y, z] corners, clockwise from its top left. */
  face(g, name, corners, opt = {}) {
    g.quad(name, corners.map(([x, y, z]) => this.at(x, y, z)), { ...opt, w: corners.map((c) => c[2] + NEAR) });
  }

  draw(g) {
    const clip = -NEAR + 1.4, eye = this.x * 0.55;
    const haze = (z) => clamp((FAR - z) / 16, 0, 1); // things fade in out of the sunset
    g.image('dusk', -20 - eye * 9, -110, g.W + 40, 400);
    g.fill('#5a2f6e', (c) => c.rect(0, 262, g.W, 458));
    // Ground in 8-unit tiles, so the texture scrolls with distance.
    for (let z = FAR - (this.dist % 8); z > clip - 8; z -= 8) {
      const z0 = Math.max(clip, z), z1 = z + 8, part = [0, 0, 1, (z1 - z0) / 8], alpha = haze(z);
      if (alpha <= 0) continue;
      for (const [name, x0, x1] of [['pavement', -5.4, -1.55 * LANE], ['pavement', 1.55 * LANE, 5.4], ['road', -1.55 * LANE, 1.55 * LANE]]) this.face(g, name, [[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], { alpha, part });
    }
    for (const r of [...this.racks].sort((p, q) => q.z - p.z)) {
      const z0 = Math.max(clip, r.z), z1 = r.z + 8.6, h = r.h, x0 = r.side * 5.2, x1 = r.side * (8 + r.w), alpha = haze(r.z);
      if (z1 <= z0 || alpha <= 0) continue;
      const name = `house${r.look}`, v = 1 - h / 12, near = r.side < 0;
      this.face(g, name, near ? [[x1, h, z0], [x0, h, z0], [x0, 0, z0], [x1, 0, z0]] : [[x0, h, z0], [x1, h, z0], [x1, 0, z0], [x0, 0, z0]], { alpha, tint: '#8a78c0', part: [0, v, 1, 1] });
      const cut = (z0 - r.z) / 8.6;
      this.face(g, name, near ? [[x0, h, z0], [x0, h, z1], [x0, 0, z1], [x0, 0, z0]] : [[x0, h, z1], [x0, h, z0], [x0, 0, z0], [x0, 0, z1]], { alpha, part: near ? [cut, v, 1, 1] : [0, v, 1 - cut, 1] });
    }
    const list = this.things.filter((o) => !o.hit && o.z + o.len > clip).sort((p, q) => q.z - p.z);
    let drawn = false;
    for (const o of list) {
      if (!drawn && o.z < 0) { this.figure(g); drawn = true; }
      const x = o.lane * LANE, z = Math.max(clip, o.z), alpha = haze(o.z), k = F / (z + NEAR);
      if (alpha <= 0) continue;
      if (o.kind !== 'coin') { const [sx, sy] = this.at(x, 0, z); g.sprite('shadow', sx, sy, 2.3 * k, 0.4 * k, 0, { alpha }); }
      if (o.kind === 'coin') {
        const [px, py] = this.at(x, o.y, z), turn = Math.cos(this.t * 4 + o.z * 0.3);
        g.sprite('glow', px, py, 1.1 * k, 1.1 * k, 0, { alpha: alpha * 0.5, tint: '#ffc93d', add: true });
        g.sprite('coin', px, py, 0.55 * k * (Math.abs(turn) * 0.85 + 0.15), 0.55 * k, 0, { alpha });
      } else if (o.kind === 'wall') {
        const back = Math.max(z + 0.1, o.z + o.len), l = x - 0.82, r = x + 0.82, top = 2.25, long = [0, 0, Math.min(1, (back - z) / 5), 1];
        if (eye > r) this.face(g, 'bus-side', [[r, top, z], [r, top, back], [r, 0, back], [r, 0, z]], { alpha, part: long });
        if (eye < l) this.face(g, 'bus-side', [[l, top, back], [l, top, z], [l, 0, z], [l, 0, back]], { alpha, part: long });
        this.face(g, 'bus-roof', [[l, top, back], [r, top, back], [r, top, z], [l, top, z]], { alpha });
        this.face(g, 'bus-front', [[l - 0.03, top + 0.05, z], [r + 0.03, top + 0.05, z], [r + 0.03, 0, z], [l - 0.03, 0, z]], { alpha });
      } else if (o.kind === 'low') this.face(g, 'barrier', [[x - 0.92, LOW + 0.1, z], [x + 0.92, LOW + 0.1, z], [x + 0.92, 0, z], [x - 0.92, 0, z]], { alpha });
      else this.face(g, 'gantry', [[x - 0.95, 2.3, z], [x + 0.95, 2.3, z], [x + 0.95, 0, z], [x - 0.95, 0, z]], { alpha });
    }
    if (!drawn) this.figure(g);
  }

  figure(g) {
    const [sx, sy] = this.at(this.x, 0, 0);
    g.sprite('shadow', sx, sy, 130 / (1 + this.y), 34 / (1 + this.y));
    if (this.safeT && Math.floor(this.safeT * 12) % 2) return;
    const s = Math.sin(this.phase), k = Math.cos(this.phase), air = this.y > 0, duck = this.duck > 0;
    const lean = (this.lane * LANE - this.x) * 0.22, bob = air || duck ? 0 : Math.abs(k) * 0.05;
    const P = (x, y) => this.at(this.x + x + lean * y, this.y + y + bob, 0);
    const hip = duck ? 0.35 : 0.8, neck = duck ? 0.66 : 1.36, head = duck ? 0.86 : 1.72;
    const leg = (side, lift) => poly([P(side * 0.13, hip), P(side * (duck ? 0.5 : 0.19), hip * 0.55 + lift * 0.22), P(side * (duck ? 0.75 : 0.16), Math.max(0.08, lift * 0.42))], false);
    const arm = (side, lift) => poly([P(side * 0.3, neck - 0.08), P(side * 0.5, neck - 0.36), P(side * 0.4, neck - 0.38 + lift * 0.36)], false);
    for (const [side, lift] of [[-1, air ? 0.8 : Math.max(0, s)], [1, air ? 0.4 : Math.max(0, -s)]]) { const l = leg(side, lift); g.limb('#3f51d9', 20, l); const [fx, fy] = P(side * (duck ? 0.75 : 0.16), Math.max(0.08, lift * 0.42)); g.limb('#ffe14d', 15, (c) => { c.moveTo(fx - 6, fy + 2); c.lineTo(fx + 6, fy + 2); }); }
    g.limb('#ff8a2f', 16, arm(-1, air ? 1 : k)); g.limb('#ff8a2f', 16, arm(1, air ? 1 : -k));
    const [bx, by] = P(0, (hip + neck) / 2 + 0.05), tilt = lean * 0.7, [hx, hy] = P(0, head);
    g.sprite('pack', bx, by, 84, duck ? 72 : 98, tilt); g.sprite('helmet', hx, hy, 66, 66, tilt);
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
  id: 'runner', title: 'Night run', blurb: 'Three lanes, endless road. Dodge, jump, slide.', Game: Runner,
  lessons: [sides('Move your hand left and right to change lanes'), raise('Lift your hand to jump'), lower('Drop your hand to slide')],
  cover(g, x, y, w, h, t) {
    const horizon = y + h * 0.42, m = x + w / 2;
    g.image('dusk', x, y, w, h * 0.42, { part: [0.1, 0.35, 0.9, 1] });
    g.fill('#5a2f6e', (c) => c.rect(x, horizon, w, h * 0.58));
    g.quad('pavement', [[m - 14, horizon], [m + 14, horizon], [x + w, y + h], [x, y + h]], { w: [6, 6, 1, 1], tint: '#b0a0e0' });
    g.quad('road', [[m - 8, horizon], [m + 8, horizon], [x + w * 0.88, y + h], [x + w * 0.12, y + h]], { w: [9, 9, 1, 1] });
    g.image('bus-front', m + 14, y + h * 0.36, 50, 65);
    for (let i = 0; i < 3; i++) g.sprite('coin', m - 30 - i * 15, y + h * (0.56 + i * 0.12), (13 + i * 6) * (0.2 + 0.8 * Math.abs(Math.cos(t * 3 + i))), 13 + i * 6);
    const b = Math.abs(Math.sin(t * 7)) * 4; g.sprite('shadow', m, y + h - 12, 60, 14); g.sprite('pack', m, y + h - 38 - b, 40, 46); g.sprite('helmet', m, y + h - 70 - b, 34);
  },
};
