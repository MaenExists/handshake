// Hand-operated buttons. Point at one and hold still, or pinch to pick at once.
import { C } from './gfx.js';
import { clamp } from '../vision/filter.js';

export class Targets {
  constructor(audio) { this.audio = audio; this.list = []; this.hot = null; this.t = 0; this.armed = false; this.cursor = { x: 0, y: 0, on: false }; }
  /** Replaces the buttons. Selection waits until the hand has opened, so one pinch never hits two screens. */
  set(list) { this.list = list; this.hot = null; this.t = 0; this.armed = false; this.age = 0; this.from = null; this.moved = false; }
  update(dt, input, W) {
    this.age += dt;
    const x = input.x * W, y = input.y * 720;
    this.cursor = { x, y, on: input.present };
    if (!input.present) { this.t = 0; this.hot = null; this.moved = true; return; } // coming back counts as moving
    if (!input.grab && this.age > 0.35) this.armed = true;
    // The current target is a little larger than it looks, so a shaky hand stays on it.
    const inside = (b, pad) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad;
    let hot = this.hot && inside(this.hot, 16) ? this.hot : null;
    if (!hot) hot = this.list.find((b) => inside(b, 0)) || null;
    if (hot !== this.hot) { this.hot = hot; this.t = 0; if (hot) this.audio.play('hover'); }
    // Holding still only counts once the hand has moved on this screen, so a hand that
    // happens to rest on a button does not press it. Pinching always works.
    this.from ||= { x, y };
    if (Math.hypot(x - this.from.x, y - this.from.y) > 40) this.moved = true;
    if (!hot || !this.armed) return;
    if (this.moved) this.t += dt;
    if (input.grabbed || this.t >= (hot.dwell || 1.1)) {
      this.t = 0;
      if (hot.repeat) this.armed = input.grab ? false : this.armed;
      this.audio.play('select');
      hot.pick();
    }
  }
  progress(b) { return this.hot === b ? clamp(this.t / (b.dwell || 1.1)) : 0; }
  drawButton(g, b) {
    const hot = this.hot === b, p = this.progress(b);
    g.solid(hot ? C.strike : C.dim, hot ? 2.5 : 1.6, (c) => c.rect(b.x, b.y, b.w, b.h));
    if (p) g.fill(C.glow, (c) => c.rect(b.x, b.y + b.h - 7, b.w * p, 7));
    if (b.label) {
      const s = b.size || 22;
      g.title(b.label, b.x + b.w / 2, b.y + b.h / 2 - s / 2, s, hot ? C.strike : C.beam, 'center');
    }
  }
  drawCursor(g) {
    const { x, y, on } = this.cursor;
    if (!on) return;
    const p = this.hot ? this.progress(this.hot) : 0;
    g.stroke(C.strike, 2.4, (c) => {
      c.moveTo(x + 15, y); c.arc(x, y, 15, 0, 7);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + a * 21, y + b * 21); c.lineTo(x + a * 31, y + b * 31); }
    });
    if (p) g.stroke(C.glow, 5, (c) => c.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + p * 2 * Math.PI));
  }
}
