import { C } from '../engine/gfx.js';
import { drawPose, POSES } from '../engine/pose.js';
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
    const L = g.W * 0.27, Rx = g.W * 0.73, mid = g.W / 2, show = this.state === 'reveal';
    g.hair(C.dim, (c) => { c.moveTo(mid, 560); c.lineTo(mid, 640); });
    g.title(this.pts[0], L, 560, 60, C.strike, 'center'); g.title(this.pts[1], Rx, 560, 60, C.rival, 'center');
    g.text('You', L, 650, 18, C.beam, 'center'); g.text(`Machine, ${this.brain.seen} throws learned`, Rx, 650, 14, C.beam, 'center');
    const youColor = show && this.res === 'win' && this.you ? C.glow : C.strike, itColor = show && this.res === 'loss' && this.you ? C.alarm : C.rival;
    const bob = this.state === 'count' ? Math.abs(Math.sin(this.clock / BEAT * Math.PI)) * -36 : 0;
    if (show && this.you) drawPose(g, POSES[SHAPE[this.you]], L, 330, 135, youColor, { flip: -1, width: 4 }); else if (this.live) drawPose(g, this.live, L, 330 + bob, 135, C.strike, { flip: -1, width: 4 }); else g.text('Show your hand', L, 330, 20, C.glow, 'center');
    drawPose(g, POSES[show ? SHAPE[this.it] : 'fist'], Rx, 330 + bob, 135, itColor, { width: 4 });
    if (this.state === 'ready') g.title('Get ready', mid, 316, 26, C.beam, 'center');
    if (this.state === 'count') g.title(3 - Math.min(2, this.beat < 0 ? 0 : this.beat), mid, 290, 80, C.strike, 'center');
    if (this.state === 'throw') g.title('Throw!', mid, 306, 44, C.glow, 'center');
    if (show) { const [s, c] = !this.you ? ['Again', C.beam] : { win: ['You win', C.glow], loss: ['You lose', C.alarm], draw: ['Draw', C.beam] }[this.res]; g.title(s, mid, 96, 52, c, 'center'); if (!this.you) g.text('That throw was unclear', mid, 184, 15, C.beam, 'center'); }
    if (this.sealed) {
      g.text(show ? `sha256("${this.it}:${this.sealed.nonce}") matches the seal` : 'The machine has already picked. Its move is sealed:', mid, 676, 14, show ? C.glow : C.beam, 'center');
      g.text(this.sealed.hash.slice(0, 48), mid, 700, 14, '#6f8fc4', 'center');
    }
  }
  bot() { if (this.state === 'ready') this.pick = MOVES[Math.floor(Math.random() * 3)]; const e = POSES[this.state === 'throw' || this.state === 'reveal' ? SHAPE[this.pick] : 'fist']; return { ext: e }; }
}

export default {
  id: 'rps', title: 'Mind reader', blurb: 'Rock paper scissors against a machine that learns you.', hold: 0.55, Game: Rps,
  lessons: [
    { say: 'Make a fist for rock', pose: 'fist', done: (h) => throwShape(h.ext).name === 'rock' },
    { say: 'Two fingers for scissors', pose: 'victory', done: (h) => throwShape(h.ext).name === 'scissors' },
    { say: 'Open hand for paper', pose: 'open', done: (h) => throwShape(h.ext).name === 'paper' },
  ],
  icon(g, x, y, s, t, color) {
    const list = ['fist', 'open', 'victory'], i = Math.floor(t) % 3;
    drawPose(g, POSES[list[i]], x - s * 0.6, y, s * 0.55, color, { flip: -1, width: 1.8 }); drawPose(g, POSES[list[(i + 1) % 3]], x + s * 0.6, y, s * 0.55, C.rival, { width: 1.8 });
  },
};
