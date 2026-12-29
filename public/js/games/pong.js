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
    g.hair(C.dim, (c) => { for (let y = 10; y < 720; y += 34) { c.moveTo(g.W / 2, y); c.lineTo(g.W / 2, y + 17); } }, 3);
    g.title(this.pts[0], g.W / 2 - 50, 90, 88, C.strike, 'right', 1, 0.75); g.title(this.pts[1], g.W / 2 + 50, 90, 88, C.rival, 'left', 1, 0.75);
    this.pad.forEach((p, i) => g.solid(i ? C.rival : C.strike, 3.4, (c) => c.rect(i ? g.W - 52 : 36, p.y - PH / 2, 16, PH)));
    const b = this.ball;
    if (this.trail.length > 1) g.stroke(C.glow, 3, (c) => this.trail.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))), 0.45);
    g.solid(C.glow, 3.4, (c) => c.rect(b.x - 9, b.y - 9, 18, 18));
    if (this.wait > 0) g.circle(C.glow, 2, b.x, b.y, 20 + this.wait * 50, 0.6);
  }
  bot() { const b = this.ball; this.by = (this.by ?? 0.5) + clamp((b.vx < 0 ? b.y + Math.sin(this.rally * 9) * 50 : 360) / 720 - (this.by ?? 0.5), -0.013, 0.013); return { y: this.by, camX: 0.2, hands: [] }; }
}

export default {
  id: 'pong', title: 'Pong', blurb: 'First to five. Play the machine or a friend.', hold: 0.7, Game: Pong, choosePlayers: true,
  lessons: [raise('Lift your hand to move the paddle up'), lower('Drop your hand to move it down')],
  icon(g, x, y, s, t, color) {
    const k = Math.sin(t * 2.2), bx = x + k * s * 0.8, by = y + Math.sin(t * 3.1) * s * 0.35;
    g.stroke(color, 3, (c) => c.rect(x - s * 1.05, y + Math.sin(t * 3.1) * s * 0.25 - s * 0.3, s * 0.12, s * 0.6));
    g.stroke(C.rival, 3, (c) => c.rect(x + s * 0.93, y + Math.sin(t * 3.1 + 0.6) * s * 0.25 - s * 0.3, s * 0.12, s * 0.6));
    g.stroke(C.glow, 3, (c) => c.rect(bx - 5, by - 5, 10, 10));
  },
};
