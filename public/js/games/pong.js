import { C } from '../engine/gfx.js';
import { clamp, ease } from '../vision/filter.js';
import { raise, lower } from './lessons.js';

const PH = 132, TO = 5;
class Pong {
  constructor(env) {
    Object.assign(this, env);
    this.two = env.players === 2; this.unranked = this.two;
    this.score = 0; this.over = false; this.t = 0; this.pts = [0, 0]; this.pad = [{ y: 360, v: 0 }, { y: 360, v: 0 }]; this.hits = 0; this.rally = 0; this.trail = []; this.miss = 0;
    this.serve(1);
  }
  get tempo() { return 0.9 + this.rally * 0.03; }
  serve(dir) { this.ball = { x: this.W / 2, y: 360, vx: 0, vy: 0 }; this.dir = dir; this.wait = 1.1; this.rally = 0; this.trail = []; this.err = 0; }
  drive(p, y, dt) { const o = p.y; p.y += ease(26, dt) * (clamp(y, PH / 2 + 8, 712 - PH / 2) - p.y); p.v += 0.4 * ((p.y - o) / dt - p.v); }
  update(dt, h) {
    this.t += dt;
    if (this.two) {
      const hands = [...h.hands].sort((a, b) => a.camX - b.camX);
      const pair = hands.length > 1 ? hands : hands.length ? (hands[0].camX < 0.5 ? [hands[0]] : [null, hands[0]]) : [];
      pair.forEach((q, i) => q && this.drive(this.pad[i], q.y * 720, dt));
    } else {
      if (h.present) this.drive(this.pad[0], h.y * 720, dt);
      this.think(dt);
    }
    const b = this.ball;
    if ((this.wait -= dt) > 0) return;
    if (!b.vx) { const a = (Math.random() - 0.5) * 0.9, v = 500 * this.pace; b.vx = Math.cos(a) * v * this.dir; b.vy = Math.sin(a) * v; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if ((b.y < 14 && b.vy < 0) || (b.y > 706 && b.vy > 0)) { b.vy *= -1; this.audio.play('bounce'); }
    for (const i of [0, 1]) {
      const px = i ? this.W - 46 : 46, p = this.pad[i], toward = i ? b.vx > 0 : b.vx < 0;
      if (!toward || Math.abs(b.x - px) > 10 + Math.abs(b.vx) * dt || Math.abs(b.y - p.y) > PH / 2 + 12) continue;
      const v = Math.min(1080, Math.hypot(b.vx, b.vy) * 1.055), a = clamp((b.y - p.y) / (PH / 2), -1, 1) * 0.85 + clamp(p.v / 2600, -0.3, 0.3); // moving paddle adds spin
      b.vx = Math.cos(a) * v * (i ? -1 : 1); b.vy = Math.sin(a) * v; b.x = px + (i ? -11 : 11);
      this.rally++; if (!i) this.hits++;
      this.err = (Math.random() - 0.5) * PH * (1.25 + 0.25 * (this.pts[1] - this.pts[0])); // machine gets sloppier when ahead
      this.audio.play('bounce'); this.fx.burst(b.x, b.y, i ? C.rival : C.strike, 9, 240);
    }
    this.trail.push([b.x, b.y]); if (this.trail.length > 12) this.trail.shift();
    if (b.x < -20 || b.x > this.W + 20) {
      const won = b.x > 0 ? 0 : 1; this.pts[won]++;
      this.audio.play(won && !this.two ? 'hurt' : 'win'); this.fx.shake(0.3); this.fx.burst(clamp(b.x, 10, this.W - 10), b.y, won ? C.rival : C.strike, 28, 420);
      if (this.pts[won] >= TO) { this.over = true; this.result = this.two ? (won ? 'Right player wins' : 'Left player wins') : won ? 'The machine wins' : 'You beat the machine'; }
      this.serve(won ? -1 : 1);
    }
    this.score = this.pts[0] * 100 + this.hits * 10 + (this.over && this.pts[0] >= TO ? (TO - this.pts[1]) * 60 : 0);
  }
  think(dt) {
    const b = this.ball, p = this.pad[1];
    let y = 360;
    if (b.vx > 0) { // reflect the ball's path off the walls to find where it lands
      const land = b.y + b.vy * (this.W - 46 - b.x) / b.vx, m = ((land % 1440) + 1440) % 1440;
      y = (m > 720 ? 1440 - m : m) + this.err;
    }
    const max = (430 + 40 * (this.pts[0] - this.pts[1])) * this.pace * dt, o = p.y;
    p.y = clamp(p.y + clamp(y - p.y, -max, max), PH / 2 + 8, 712 - PH / 2); p.v = (p.y - o) / dt;
  }
  draw(g) {
    g.image('table', 0, 0, g.W, 720);
    for (let y = 0; y < 720; y += 240) g.image('net', g.W / 2 - 12, y, 24, 240);
    g.sign(this.pts[0], g.W / 2 - 60, 60, 84, '#ff9aa8', 'right'); g.sign(this.pts[1], g.W / 2 + 60, 60, 84, '#ffd98a', 'left');
    this.pad.forEach((p, i) => { const x = i ? g.W - 44 : 44; g.sprite('shadow', x + 12, p.y + 14, 74, PH * 1.35, 0, { alpha: 0.7 }); g.sprite(`bat${i}`, x, p.y, 38, PH + 18); });
    const b = this.ball, n = this.trail.length;
    this.trail.forEach(([x, y], i) => g.sprite('glow', x, y, 26 + i * 3, 26 + i * 3, 0, { tint: '#ffe14d', add: true, alpha: 0.5 * i / n }));
    g.sprite('shadow', b.x + 10, b.y + 16, 46, 34); g.sprite('pingball', b.x, b.y, 38, 38, this.t * 6);
    if (this.wait > 0) g.hair('#ffffff', (c) => c.arc(b.x, b.y, 24 + this.wait * 50, 0, 7), 4, 0.8);
  }
  bot() { const b = this.ball; this.by = (this.by ?? 0.5) + clamp((b.vx < 0 ? b.y + Math.sin(this.rally * 9) * 50 : 360) / 720 - (this.by ?? 0.5), -0.013, 0.013); return { y: this.by, camX: 0.2, hands: [] }; }
}

export default {
  id: 'pong', title: 'Pong', blurb: 'First to five. Play the machine or a friend.', Game: Pong, choosePlayers: true,
  lessons: [raise('Lift your hand to move the paddle up'), lower('Drop your hand to move it down')],
  cover(g, x, y, w, h, t) {
    g.image('table', x, y, w, h); g.image('net', x + w / 2 - 8, y, 16, h);
    const by = y + h / 2 + Math.sin(t * 3.1) * 40; g.sprite('bat0', x + 22, by, 24, 84); g.sprite('bat1', x + w - 22, y + h / 2 + Math.sin(t * 3.1 + 0.5) * 40, 24, 84);
    const bx = x + w / 2 + Math.sin(t * 2.2) * w * 0.33; g.sprite('glow', bx, by, 66, 66, 0, { tint: '#ffe14d', add: true }); g.sprite('pingball', bx, by, 30);
  },
};
