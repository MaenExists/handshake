import { C, Gfx, H } from './engine/gfx.js';
import { Audio } from './engine/audio.js';
import { Fx } from './engine/fx.js';
import { Targets } from './engine/ui.js';
import { drawPose, joints, mix, POSES } from './engine/pose.js';
import { textWidth } from './engine/font.js';
import { EMPTY, Tracker } from './vision/tracker.js';
import { BONES } from './vision/gestures.js';
import { clamp, ease } from './vision/filter.js';
import { simulate } from './vision/sim.js';
import { GAMES } from './games/index.js';
import { Scores } from './shell/scores.js';
import { Rail } from './shell/rail.js';
import { Settings } from './shell/settings.js';

const $ = (id) => document.getElementById(id);
const g = new Gfx($('stage')), audio = new Audio(), scores = new Scores(), ui = new Targets(audio);
const say = (m) => { rail?.say(m); };
let rail = null;
const tracker = new Tracker({ stageAspect: g.W / H, onLog: say });
rail = new Rail($('rail'), tracker);
const settings = new Settings(tracker, audio);

let screen = null, input = EMPTY, clock = 0, pace = 1, auto = false;
const go = (s) => { ui.set([]); audio.music(false); clock = 0; screen = s; s.enter?.(); $('live').textContent = s.label || ''; };
const away = (secs) => input.missing > secs && clock > secs;
const newGame = (meta, extra = {}) => new meta.Game({ W: g.W, audio, fx: new Fx(), pace, players: 1, ...extra });
const silent = { play() {}, music() {} };

/* ---------- Boot ---------- */
const boot = {
  label: 'Starting', state: '',
  draw() {
    g.begin(0.016, 0);
    const steps = ['camera', 'model', 'ready'], i = steps.indexOf(this.state);
    g.title('Handshake', g.W / 2, 220, 74, C.strike, 'center', clamp(clock / 1.1));
    if (this.error) {
      g.title(this.error.title, g.W / 2, 370, 24, C.alarm, 'center');
      this.error.lines.forEach((l, k) => g.text(l, g.W / 2, 430 + k * 30, 15, C.beam, 'center'));
      return;
    }
    [['Opening the camera', 'camera'], ['Loading and timing the hand model', 'model']].forEach(([say, key], k) => {
      const done = i > steps.indexOf(key), on = this.state === key, y = 390 + k * 40;
      g.text(say, g.W / 2 - 190, y, 16, done ? C.glow : on ? C.strike : C.dim);
      if (done) g.stroke(C.glow, 2.4, (c) => { c.moveTo(g.W / 2 + 180, y - 6); c.lineTo(g.W / 2 + 187, y + 1); c.lineTo(g.W / 2 + 200, y - 14); });
      else if (on) g.stroke(C.strike, 2.4, (c) => c.arc(g.W / 2 + 190, y - 6, 8, clock * 6, clock * 6 + 4));
    });
  },
};

/* ---------- Attract and connect ---------- */
const attract = {
  label: 'Raise an open hand to connect',
  enter() { pace = 1; tracker.setHands(1); this.hold = 0; this.i = (this.i ?? -1) + 1; this.start(); },
  start() { this.meta = GAMES.filter((m) => ['runner', 'swarm', 'slither', 'rex'].includes(m.id))[this.i % 4]; this.demo = newGame(this.meta, { audio: silent, demo: true }); this.t = 0; },
  update(dt) {
    this.t += dt;
    this.demo.fx.update(dt); this.demo.update(dt, { ...EMPTY, present: true, ...this.demo.bot() });
    if (this.demo.over || this.t > 24) { this.i++; this.start(); }
    const open = input.present && (input.gesture === 'open' || (input.ext[1] > 0.6 && input.ext[2] > 0.6 && input.ext[3] > 0.5));
    this.hold = clamp(this.hold + (open ? dt / 0.9 : -dt * 1.6));
    if (this.hold > 0 && !this.was) { audio.unlock(); say('SYN: hand seen'); }
    this.was = this.hold > 0;
    if (this.hold >= 1) { say('SYN-ACK: open hand held'); audio.play('link'); go(linked); }
  },
  draw(dt) {
    g.begin(dt, 0); this.demo.draw(g); this.demo.fx.draw(g);
    g.fill('#050214', (c) => c.rect(0, 0, g.W, H), 0.6);
    const m = g.W / 2;
    g.title('Handshake', m, 92, 92, C.strike, 'center', clamp(clock / 1.2));
    if (input.present && tracker.player) {
      bigHand(m, 385, 330, this.hold > 0.02 ? C.glow : C.strike);
      g.stroke(C.dim, 3, (c) => c.arc(m, 385, 172, 0, 7));
      if (this.hold) g.stroke(C.glow, 7, (c) => c.arc(m, 385, 172, -Math.PI / 2, -Math.PI / 2 + this.hold * 2 * Math.PI));
      g.title(this.hold > 0.02 ? 'Hold it there' : 'Open your hand', m, 588, 34, C.glow, 'center');
    } else {
      drawPose(g, mix('fist', 'open', clamp(0.5 + Math.sin(clock * 2.2) * 1.2)), m, 370, 125, C.beam, { width: 4, rot: Math.sin(clock * 2.2) * 0.1 });
      g.title('Raise an open hand to play', m, 562, 34, C.glow, 'center');
      g.text('Stand about a metre from the camera', m, 632, 16, C.beam, 'center');
    }
    const best = scores.bestToday();
    if (best.length) { const b = best[Math.floor(clock / 4) % best.length]; g.text(`Best today in ${GAMES.find((q) => q.id === b.id)?.title}: ${b.name} with ${b.score}`, m, 690, 15, C.rival, 'center'); }
  },
};

/** The visitor's own hand, live, drawn large. */
function bigHand(x, y, size, color, reveal = 1) {
  const h = tracker.player; if (!h) return;
  const p = h.points, cx = h.f.px.x, cy = h.f.py.x, k = size / (h.size * 2.6), n = Math.ceil(BONES.length * reveal);
  const at = (i) => [x + (p[i].x - cx) * k, y + (p[i].y - cy) * k + size * 0.12];
  g.stroke(color, 4, (c) => { for (const [a, b] of BONES.slice(0, n)) { c.moveTo(...at(a)); c.lineTo(...at(b)); } });
  joints(g, p.map((_, i) => at(i)), C.strike, 6.5);
}

const linked = {
  label: 'Connected',
  enter() { tracker.setHands(1); say('ACK: connected'); },
  update() { if (clock > 1.35) go(menu); },
  draw(dt) {
    g.begin(dt, 0.8);
    const m = g.W / 2, k = clamp(clock / 0.7), h = tracker.player;
    if (h) { // every landmark ties itself to the edge of the screen
      const cx = h.f.px.x, cy = h.f.py.x, s = 330 / (h.size * 2.6);
      g.stroke(C.glow, 1.6, (c) => { for (let i = 0; i < 21; i++) { const a = i / 21 * 6.283, x = m + (h.points[i].x - cx) * s, y = 400 + (h.points[i].y - cy) * s; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 760 * k, y + Math.sin(a) * 760 * k); } }, 1 - clamp((clock - 0.7) / 0.5));
      bigHand(m, 360, 330, C.glow);
    }
    g.title('Connected', m, 610, 48, C.strike, 'center', clamp(clock / 0.5));
  },
};

/* ---------- Menu ---------- */
const menu = {
  label: 'Pick a game',
  enter() {
    tracker.setHands(1);
    const x0 = 34, y0 = 104, w = (g.W - 68) / 4, h = 256;
    ui.set(GAMES.map((m, i) => ({ meta: m, x: x0 + (i % 4) * w, y: y0 + Math.floor(i / 4) * h, w, h, dwell: 1.5, pick: () => go(m.choosePlayers ? players(m) : brief(m)) })));
  },
  update(dt) { ui.update(dt, input, g.W); if (away(9)) go(attract); },
  draw(dt) {
    g.begin(dt, 0.45);
    g.title('Pick a game', 34, 40, 36, C.strike, 'left', clamp(clock / 0.4));
    g.text('Hold still to choose, or pinch', g.W - 34, 66, 15, C.beam, 'right');
    const l = ui.list, a = l[0], z = l.at(-1);
    g.hair(C.dim, (c) => { c.rect(a.x, a.y, a.w * 4, a.h * 2); for (let i = 1; i < 4; i++) { c.moveTo(a.x + a.w * i, a.y); c.lineTo(a.x + a.w * i, z.y + z.h); } c.moveTo(a.x, z.y); c.lineTo(z.x + z.w, z.y); }, 1.6);
    for (const b of l) {
      const hot = ui.hot === b, p = ui.progress(b), cx = b.x + b.w / 2;
      if (hot) g.stroke(C.strike, 3, (c) => c.rect(b.x, b.y, b.w, b.h));
      if (p) g.fill(C.glow, (c) => c.rect(b.x, b.y + b.h - 8, b.w * p, 8));
      b.meta.cover(g, b.x + 8, b.y + 8, b.w - 16, 180, hot ? clock : 0.4);
      if (!hot) g.fill('#050214', (c) => c.rect(b.x + 8, b.y + 8, b.w - 16, 180), 0.22);
      g.title(b.meta.title, cx, b.y + 208, textWidth(b.meta.title, 22) > b.w - 24 ? 16 : 22, hot ? C.strike : C.beam, 'center');
    }
    const m = ui.hot?.meta;
    if (m) { const best = scores.top(m.id, 1)[0]; g.text(m.blurb, 34, 668, 17, C.strike); if (best) g.text(`Best: ${best.name} ${best.score}`, g.W - 34, 696, 15, C.rival, 'right'); }
    ui.drawCursor(g);
    if (!input.present && clock > 1) g.text('Show your hand to the camera', 34, 668, 17, C.glow);
  },
};

const players = (meta) => ({
  label: 'One player or two',
  enter() {
    const w = 380, y = 230, h = 260;
    ui.set([{ label: 'One player', x: g.W / 2 - w - 14, y, w, h, size: 28, pick: () => go(brief(meta, 1)) }, { label: 'Two players', x: g.W / 2 + 14, y, w, h, size: 28, pick: () => go(brief(meta, 2)) }, { label: 'All games', x: g.W / 2 - 130, y: 580, w: 260, h: 80, pick: () => go(menu) }]);
  },
  update(dt) { ui.update(dt, input, g.W); if (away(9)) go(attract); },
  draw(dt) { g.begin(dt, 0.45); g.title(meta.title, g.W / 2, 90, 60, C.strike, 'center', clamp(clock / 0.4)); ui.list.forEach((b) => ui.drawButton(g, b)); ui.drawCursor(g); },
});

/* ---------- Learn the controls by doing them ---------- */
const PAIR = { say: 'Second player: raise a hand on the other side', pose: 'open', move: 'pair', done: (h) => h.hands.length > 1 };
const brief = (meta, count = 1) => ({
  label: `${meta.title}. ${meta.lessons.map((l) => l.say).join('. ')}`,
  enter() { tracker.setHands(count); tracker.player?.recenter(); this.list = count === 2 ? [PAIR, ...meta.lessons] : meta.lessons; this.i = 0; this.memo = {}; this.t = 0; this.done = 0; },
  update(dt) {
    this.t += dt;
    if (this.done) { this.done += dt; if (this.done > 0.55) { this.i++; this.t = 0; this.done = 0; this.memo = {}; if (this.i >= this.list.length) go(play(meta, count)); } return; }
    const l = this.list[this.i];
    // Nobody gets stuck: an unfinished step moves on by itself, except waiting for player two.
    if ((input.present && this.t > 0.5 && l.done(input, this.memo)) || (this.t > 9 && input.present && l !== PAIR)) { this.done = 0.01; audio.play('coin'); }
    if (l === PAIR && this.t > 20) go(brief(meta, 1)); else if (input.missing > 10 && this.t > 10) go(attract);
  },
  draw(dt) {
    g.begin(dt, 0.6);
    g.title(meta.title, g.W / 2, 60, 52, C.strike, 'center', clamp(clock / 0.4));
    const l = this.list[Math.min(this.i, this.list.length - 1)], s = Math.sin(clock * 2.6), cx = g.W / 2, cy = 330;
    const off = { up: [0, -Math.max(0, s) * 100 + 30], down: [0, Math.max(0, s) * 100 - 30], side: [s * 190, 0], roam: [Math.cos(clock * 2) * 130, Math.sin(clock * 4) * 50], pair: [s * 20, 0] }[l.move] || [0, 0];
    const ext = l.move === 'pinch' ? mix('open', 'pinch', clamp(0.5 + s * 1.5)) : POSES[l.pose];
    drawPose(g, ext, cx + off[0], cy + off[1], 110, this.done ? C.glow : C.beam, { width: 4 });
    if (this.done) g.circle(C.glow, 4, cx, cy, 150 + this.done * 300, 1 - this.done / 0.6);
    g.title(l.say, cx, 540, Math.min(28, 28 * (g.W - 80) / textWidth(l.say, 28)), this.done ? C.glow : C.strike, 'center');
    if (!input.present) g.text('Show your hand to the camera', cx, 610, 17, C.glow, 'center');
    const n = this.list.length;
    for (let i = 0; i < n; i++) { const x = cx + (i - (n - 1) / 2) * 54, d = i < this.i || (i === this.i && this.done); (d ? g.fill : g.hair).call(g, d ? C.glow : i === this.i ? C.strike : C.dim, (c) => c.rect(x - 21, 652, 42, 8)); }
  },
});

/* ---------- Play ---------- */
const play = (meta, count = 1) => ({
  label: `Playing ${meta.title}`, meta,
  enter() { tracker.setHands(count); this.game = newGame(meta, { players: count }); this.count = 3; this.beat = 4; this.paused = false; this.time = 0; this.seed = GAMES.indexOf(meta); say(`Started ${meta.title}`); },
  update(dt) {
    const gm = this.game;
    gm.fx.update(dt);
    if (this.paused) {
      ui.update(dt, input, g.W);
      if (input.missing > 12 && (this.lost += dt) > 10) go(attract);
      return;
    }
    if (this.count > 0) {
      this.count -= dt / 0.7; tracker.player?.recenter(); // resting height = wherever the hand is at "go"
      const b = Math.ceil(this.count); if (b !== this.beat) { this.beat = b; audio.play(b > 0 ? 'tick' : 'go'); }
      return;
    }
    this.time += dt;
    const h = auto ? { ...EMPTY, present: true, missing: 0, ...gm.bot() } : input;
    gm.update(dt, h); audio.music(true, gm.tempo, this.seed);
    if (gm.over) {
      pace = clamp(pace * (this.time < 20 ? 0.92 : this.time > 80 ? 1.04 : 1), 0.8, 1.1); // ease off after a quick loss
      audio.play('over'); go(over(meta, gm, count));
    } else if (!auto && input.missing > 1.2 && this.time > 0.5) this.pause();
  },
  pause() {
    this.paused = true; this.lost = 0; audio.music(false); say('Hand lost, game paused');
    ui.set([{ label: 'Continue', x: g.W / 2 - 230, y: 300, w: 460, h: 130, size: 34, dwell: 0.7, pick: () => { this.paused = false; this.count = 2; this.beat = 3; ui.set([]); } }, { label: 'All games', x: g.W / 2 - 150, y: 500, w: 300, h: 90, pick: () => go(menu) }]);
  },
  draw(dt) {
    const gm = this.game;
    g.begin(dt, 0); gm.fx.applyShake(g); gm.draw(g); gm.fx.draw(g); g.shift(0, 0);
    if (meta.id !== 'pong') { g.sign(gm.score, 30, 28, 42); }
    for (let i = 0; i < (gm.lives || 0); i++) g.sprite('heart', g.W - 44 - i * 50, 46, 44, 41);
    if (this.count > 0 && !this.paused) g.sign(Math.ceil(this.count), g.W / 2, 270, 140, '#ffe14d', 'center');
    if (this.paused) {
      g.fill('#000', (c) => c.rect(0, 0, g.W, H), 0.75);
      g.title('Paused', g.W / 2, 130, 56, C.strike, 'center');
      g.text(input.present ? 'Point at a button and hold still' : 'Raise your hand to continue', g.W / 2, 240, 18, C.glow, 'center');
      ui.list.forEach((b) => ui.drawButton(g, b)); ui.drawCursor(g);
    }
  },
});

/* ---------- Results ---------- */
const over = (meta, gm, count) => ({
  label: `${gm.result || 'Game over'}. Score ${gm.score}`,
  enter() { this.rank = gm.unranked ? 0 : scores.rank(meta.id, gm.score); tracker.setHands(1); say(`${meta.title}: ${gm.score}`); },
  update() { if (clock > 2.2) go(this.rank ? initials(meta, gm, count, this.rank) : board(meta, gm, count)); },
  draw(dt) {
    g.begin(dt, 0.8);
    const s = gm.result || 'Game over';
    g.title(s, g.W / 2, 190, Math.min(54, 54 * (g.W - 80) / textWidth(s, 54)), C.strike, 'center', clamp(clock / 0.5));
    if (!gm.unranked) { g.title(Math.round(gm.score * clamp(clock / 1.1)), g.W / 2, 330, 120, C.glow, 'center'); if (this.rank && clock > 1.1) g.title(this.rank === 1 ? 'New record' : `Number ${this.rank} on the board`, g.W / 2, 510, 30, C.rival, 'center'); }
  },
});

const initials = (meta, gm, count, rank) => ({
  label: 'Enter your initials', name: '',
  enter() {
    const w = (g.W - 68) / 9, h = 118;
    const put = (ch) => { if (ch === '<') this.name = this.name.slice(0, -1); else this.name += ch; if (this.name.length === 3) this.save(); };
    ui.set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ<'].map((ch, i) => ({ label: ch, x: 34 + (i % 9) * w, y: 326 + Math.floor(i / 9) * h, w, h, size: 38, dwell: 0.85, repeat: true, pick: () => put(ch) })));
  },
  save() { const e = scores.add(meta.id, this.name.padEnd(3, '-') === '---' ? 'YOU' : this.name.padEnd(3, '-'), gm.score); go(board(meta, gm, count, e)); },
  update(dt) { ui.update(dt, input, g.W); if (away(8) || clock > 45) this.save(); },
  draw(dt) {
    g.begin(dt, 0.4);
    g.title(rank === 1 ? 'New record. Sign it' : 'You made the board', 34, 50, 34, C.strike); g.text('Hold on a letter, or pinch', 34, 124, 15, C.beam);
    g.title(gm.score, 34, 170, 64, C.glow);
    for (let i = 0; i < 3; i++) { const x = g.W - 330 + i * 104; g.line(i === this.name.length ? C.glow : C.dim, 4, x, 262, x + 80, 262); if (this.name[i]) g.title(this.name[i], x + 40, 130, 100, C.strike, 'center'); }
    ui.list.forEach((b) => ui.drawButton(g, b)); ui.drawCursor(g);
  },
});

const board = (meta, gm, count, mine) => ({
  label: 'Leaderboard',
  enter() {
    const y = 560, w = 300, h = 110;
    ui.set([{ label: 'Play again', x: g.W / 2 - w - 14, y, w, h, size: 26, pick: () => go(play(meta, count)) }, { label: 'All games', x: g.W / 2 + 14, y, w, h, size: 26, pick: () => go(menu) }]);
    if (count === 2) tracker.setHands(2);
  },
  update(dt) { ui.update(dt, input, g.W); if (away(8)) go(attract); },
  draw(dt) {
    g.begin(dt, 0.45);
    g.title(meta.title, g.W / 2, 50, 44, C.strike, 'center');
    const list = scores.top(meta.id), L = g.W / 2 - 250;
    if (gm.unranked) g.title(gm.result, g.W / 2, 290, 40, C.glow, 'center');
    else if (!list.length) g.text('No scores yet. Set the first one.', g.W / 2, 300, 17, C.beam, 'center');
    else list.forEach((e, i) => { const me = e === mine, y = 150 + i * 62, c = me ? C.glow : C.beam; g.title(i + 1, L, y, 30, c); g.title(e.name, L + 90, y, 30, c); g.title(e.score, L + 500, y, 30, c, 'right'); });
    if (!mine && !gm.unranked) g.text(`Your score: ${gm.score}`, g.W / 2, 500, 17, C.strike, 'center');
    ui.list.forEach((b) => ui.drawButton(g, b)); ui.drawCursor(g);
  },
});

/* ---------- Main loop ---------- */
let prev = performance.now(), slow = 0, railAt = 0, lastSign = '';
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - prev) / 1000, dt = clamp(real, 0.001, 0.05);
  prev = now; clock += dt;
  if (tracker.ready) input = tracker.read(performance.now(), dt);
  // Everything waits while staff change settings, which also leaves the GPU to the camera preview.
  if (!settings.open) { screen.update?.(dt); screen.draw(dt); g.end(); }
  if (now - railAt > (screen.game ? 125 : 70)) { // drawn on the CPU at a low rate, to leave the GPU to the hand model
    railAt = now;
    if (input.present && input.gesture !== lastSign && input.gesture !== 'none' && input.confidence > 0.7) { lastSign = input.gesture; say(`Sign: ${lastSign}, ${Math.round(input.confidence * 100)}%`); }
    const state = tracker.fault === 'camera' ? 'Camera disconnected' : input.present ? 'Hand locked' : tracker.ready ? 'Scanning' : 'Starting';
    rail.draw(input, state, performance.now());
  }
  // Governor: if this machine cannot hold frame rate, draw fewer pixels.
  slow = real > 0.2 ? slow : slow + ease(1, dt) * (real - slow);
  // The same if tracking is what suffers: smooth control matters more than sharp edges.
  const strained = slow > 0.024 || (tracker.stats.ms > 80 && g.quality > 0.75);
  if (screen.game && strained && g.quality > 0.55 && clock > 3) { g.quality -= 0.15; g.resize(); slow = 0.016; clock = 0.1; say(`Render scale ${Math.round(g.quality * 100)}%`); }
}

/* ---------- Operator keys ---------- */
addEventListener('keydown', async (e) => {
  audio.unlock();
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (tracker.ready) go(screen === menu ? attract : menu); } else if (k === 'm') say(audio.toggle() ? 'Sound off' : 'Sound on');
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
  else if (k === 'c' && tracker.ready) tracker.nextCamera().catch((err) => say(err.message));
  else if (k === 's' && tracker.ready) { e.preventDefault(); settings.show(); }
  else if (k === 'delete' && e.shiftKey && e.ctrlKey) { scores.clear(); say('Leaderboards cleared'); }
});
addEventListener('pointerdown', () => audio.unlock());
addEventListener('resize', () => { g.resize(); rail.resize(); tracker.stageAspect = g.W / H; if (tracker.ready && !screen.game) go(screen === attract ? attract : menu); });
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });

function startSim() { boot.error = null; document.body.classList.add('sim'); window.__sim = simulate(tracker, $('stage')); go(attract); }

window.__hs = { tracker, settings, scores, ui, g, get screen() { return screen; }, get input() { return input; }, set auto(v) { auto = v; }, start: (id, n) => go(play(GAMES.find((m) => m.id === id), n)), brief: (id, n) => go(brief(GAMES.find((m) => m.id === id), n)), menu: () => go(menu), attract: () => go(attract), GAMES };

screen = boot;
document.fonts.load('16px "Martian Mono"').finally(() => { g.resize(); rail.resize(); requestAnimationFrame(frame); });
awake();
if (new URLSearchParams(location.search).has('sim')) startSim();
else tracker.start((s) => { boot.state = s; }).then((missing) => {
  audio.unlock(); go(attract);
  if (missing) settings.show(missing.name === 'NotAllowedError' ? 'The browser is not allowed to use the camera. Allow it for this page, then reload.' : 'No camera yet. Plug in a webcam, or connect a phone below.');
}).catch((e) => {
  console.error(e);
  boot.error = { title: 'Hand tracking did not start', lines: [e.message, 'Press F5 to try again.'] };
});
