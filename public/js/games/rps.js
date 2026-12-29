import { C } from '../engine/gfx.js';
import { drawGlove, POSES } from '../engine/pose.js';
import { throwShape } from '../vision/gestures.js';
import { clamp } from '../vision/filter.js';
import { MOVES, Predictor, judge } from './predictor.js';

const SHAPE = { rock: 'fist', paper: 'open', scissors: 'victory' }, KEY = 'handshake.rps', TO = 5, BEAT = 0.62;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
async function seal(move) { // commitment: proves the machine did not peek
  const nonce = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${move}:${nonce}`));
  return { nonce, hash: [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

class Rps {
  constructor(env) {
    Object.assign(this, env);
    this.brain = new Predictor(env.demo ? {} : load());
    this.score = 0; this.over = false; this.t = 0; this.pts = [0, 0]; this.best = 0; this.streak = 0;
    this.round();
  }
  get tempo() { return 0.9; }
  round() { this.state = 'ready'; this.clock = 0; this.it = this.brain.choose(); this.sealed = null; const move = this.it; seal(move).then((s) => { if (this.it === move) this.sealed = s; }); this.votes = {}; this.you = null; }
  update(dt, h) {
    this.t += dt;
    this.live = h.present ? h.ext : null;
    if (this.state === 'ready') { if (h.present) this.clock += dt; if (this.clock > 0.9 && this.sealed) { this.state = 'count'; this.clock = 0; this.beat = -1; } return; }
    this.clock += dt;
    if (this.state === 'count') {
      const b = Math.floor(this.clock / BEAT);
      if (b !== this.beat) { this.beat = b; this.audio.play(b < 3 ? 'tick' : 'go'); }
      if (b >= 3) { this.state = 'throw'; this.clock = 0; }
    } else if (this.state === 'throw') {
      // Hands are still changing shape on the beat, so later frames count for more.
      if (h.present && this.clock > 0.18) { const s = throwShape(h.ext); if (s.name) this.votes[s.name] = (this.votes[s.name] || 0) + s.confidence * this.clock * this.clock; }
      if (this.clock > 0.85) this.settle();
    } else if (this.clock > (this.you ? 2.3 : 1.8)) {
      if (this.pts.some((p) => p >= TO)) { this.over = true; this.result = this.pts[0] >= TO ? 'You beat the machine' : 'The machine read you'; } else if (this.you) this.round(); else { this.state = 'ready'; this.clock = 0; this.votes = {}; }
    }
  }
  settle() {
    const v = Object.entries(this.votes).sort((a, b) => b[1] - a[1])[0];
    this.state = 'reveal'; this.clock = 0; this.you = v ? v[0] : null;
    if (!this.you) return;
    this.res = judge(this.you, this.it); this.brain.learn(this.you, this.res);
    if (!this.demo) localStorage.setItem(KEY, JSON.stringify(this.brain.save()));
    if (this.res === 'win') { this.pts[0]++; this.streak++; this.score += 100 + (this.streak - 1) * 50; this.audio.play('win'); this.fx.burst(this.W * 0.27, 330, C.glow, 30, 420); }
    if (this.res === 'loss') { this.pts[1]++; this.streak = 0; this.audio.play('hurt'); this.fx.shake(0.3); }
    if (this.res === 'draw') this.audio.play('bounce');
  }
  draw(g) {
    g.image('stage', 0, 0, g.W, 720);
    const L = g.W * 0.27, Rx = g.W * 0.73, mid = g.W / 2, show = this.state === 'reveal', won = show && this.you && this.res;
    const bob = this.state === 'count' ? Math.abs(Math.sin(this.clock / BEAT * Math.PI)) * -40 : 0;
    const YOU = ['#ffe14d', '#ff9a1f'], IT = ['#7df0e0', '#1a9ab0'];
    if (won && won !== 'draw') g.sprite('glow', won === 'win' ? L : Rx, 330, 560, 560, 0, { tint: won === 'win' ? '#ffe14d' : '#5df2e0', add: true, alpha: 0.8 });
    for (const x of [L, Rx]) g.sprite('shadow', x, 548, 250, 56);
    if (show && this.you) drawGlove(g, POSES[SHAPE[this.you]], L, 330, 140, YOU, -1); else if (this.live) drawGlove(g, this.live, L, 330 + bob, 140, YOU, -1); else g.sign('Show your hand', L, 320, 20, '#ffffff', 'center');
    drawGlove(g, POSES[show ? SHAPE[this.it] : 'fist'], Rx, 330 + bob, 140, IT, 1);
    g.sign(this.pts[0], L, 566, 56, '#ffe14d', 'center'); g.sign(this.pts[1], Rx, 566, 56, '#7df0e0', 'center');
    g.fill('#1b0a38', (c) => c.rect(0, 634, g.W, 86), 0.82);
    g.text('You', L, 654, 17, '#ffffff', 'center'); g.text(`Machine, ${this.brain.seen} throws learned`, Rx, 654, 14, '#ffffff', 'center');
    if (this.state === 'ready') g.sign('Get ready', mid, 110, 40, '#ffffff', 'center');
    if (this.state === 'count') g.sign(3 - Math.min(2, this.beat < 0 ? 0 : this.beat), mid, 270, 110, '#ffffff', 'center');
    if (this.state === 'throw') g.sign('Throw!', mid, 96, 64, '#ffe14d', 'center');
    if (show) { const [q, c] = !this.you ? ['Again', '#ffffff'] : { win: ['You win', '#ffe14d'], loss: ['You lose', '#7df0e0'], draw: ['Draw', '#ffffff'] }[this.res]; g.sign(q, mid, 88, 60, c, 'center'); if (!this.you) g.text('That throw was unclear', mid, 184, 17, '#ffffff', 'center'); }
    if (this.sealed) {
      g.text(show ? `sha256("${this.it}:${this.sealed.nonce}") matches the seal` : 'The machine has already picked. Its move is sealed:', mid, 682, 14, show ? '#ffe14d' : '#ffffff', 'center');
      g.text(this.sealed.hash.slice(0, 48), mid, 704, 14, '#c9a8ff', 'center');
    }
  }
  bot() { if (this.state === 'ready') this.pick = MOVES[Math.floor(Math.random() * 3)]; const e = POSES[this.state === 'throw' || this.state === 'reveal' ? SHAPE[this.pick] : 'fist']; return { ext: e }; }
}

export default {
  id: 'rps', title: 'Mind reader', blurb: 'Rock paper scissors against a machine that learns you.', Game: Rps,
  lessons: [
    { say: 'Make a fist for rock', pose: 'fist', done: (h) => throwShape(h.ext).name === 'rock' },
    { say: 'Two fingers for scissors', pose: 'victory', done: (h) => throwShape(h.ext).name === 'scissors' },
    { say: 'Open hand for paper', pose: 'open', done: (h) => throwShape(h.ext).name === 'paper' },
  ],
  cover(g, x, y, w, h, t) {
    g.image('stage', x, y, w, h); const list = ['fist', 'open', 'victory'], i = Math.floor(t * 0.8) % 3, b = Math.abs(Math.sin(t * 2.5)) * -6;
    drawGlove(g, POSES[list[i]], x + w * 0.27, y + h * 0.52 + b, 44, ['#ffe14d', '#ff9a1f'], -1); drawGlove(g, POSES[list[(i + 1) % 3]], x + w * 0.73, y + h * 0.52 + b, 44, ['#7df0e0', '#1a9ab0'], 1);
  },
};
