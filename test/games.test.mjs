// Plays every game with its autopilot at many times real speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Fx } from '../public/js/engine/fx.js';
import { EMPTY } from '../public/js/vision/tracker.js';
import { GAMES } from '../public/js/games/index.js';
import { Predictor, beats, judge } from '../public/js/games/predictor.js';
import { Scores } from '../public/js/shell/scores.js';
globalThis.document ??= { createElement: () => ({}) };

const audio = { play() {}, music() {} };
const run = async (meta, brain, secs = 240, extra = {}) => {
  const gm = new meta.Game({ W: 986, audio, fx: new Fx(), pace: 1, players: 1, demo: true, ...extra }); let t = 0;
  for (; t < secs && !gm.over; t += 1 / 60) { if (meta.id === 'rps' && !gm.sealed) await new Promise(setImmediate); gm.fx.update(1 / 60); gm.update(1 / 60, { ...EMPTY, present: true, missing: 0, ...brain(gm) }); assert.ok(Number.isFinite(gm.score), 'score is a number'); }
  return { t, score: gm.score, over: gm.over, gm };
};
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

for (const meta of GAMES) {
  test(`${meta.id}: competent play lasts and scores`, async (c) => {
    const r = []; for (let i = 0; i < 5; i++) r.push(await run(meta, (gm) => gm.bot()));
    c.diagnostic(`bot  time ${r.map((q) => q.t.toFixed(0)).join(' ')}s  score ${r.map((q) => q.score).join(' ')}`);
    assert.ok(median(r.map((q) => q.t)) > 20, 'not over at once'); assert.ok(median(r.map((q) => q.score)) > 0);
  });
  test(`${meta.id}: idle play is survivable but ends`, async (c) => {
    const r = []; for (let i = 0; i < 3; i++) r.push(await run(meta, () => ({}), 180));
    c.diagnostic(`idle time ${r.map((q) => q.t.toFixed(0)).join(' ')}s  score ${r.map((q) => q.score).join(' ')}`);
    if (['runner', 'rex', 'slice', 'swarm', 'pong'].includes(meta.id)) assert.ok(r.every((q) => q.over));
  });
}
test('two-player pong routes each hand to its own side', () => {
  const gm = new (GAMES.find((m) => m.id === 'pong').Game)({ W: 986, audio, fx: new Fx(), pace: 1, players: 2 });
  const L = { camX: 0.2, y: 0.2 }, R = { camX: 0.8, y: 0.8 };
  for (let i = 0; i < 40; i++) gm.update(1 / 60, { ...EMPTY, present: true, hands: [R, L] });
  assert.ok(gm.pad[0].y < 260 && gm.pad[1].y > 460); assert.ok(gm.unranked);
});
test('mind reader beats a patterned player and stays fair against a random one', (c) => {
  const M = ['rock', 'paper', 'scissors'];
  const rate = (next) => { let w = 0, l = 0; for (let g = 0; g < 40; g++) { const p = new Predictor(); let last = null; for (let i = 0; i < 25; i++) { const it = p.choose(), you = next(i, last), r = judge(you, it); w += r === 'win'; l += r === 'loss'; p.learn(you, r); last = { you, r }; } } return l / (w + l); };
  const cyc = rate((i) => M[i % 3]), rnd = rate(() => M[Math.floor(Math.random() * 3)]), wsls = rate((i, q) => (!q ? 'rock' : q.r === 'win' ? q.you : beats(q.you)));
  c.diagnostic(`machine win rate: cycler ${cyc.toFixed(2)}, win-stay ${wsls.toFixed(2)}, random ${rnd.toFixed(2)}`);
  assert.ok(cyc > 0.7); assert.ok(rnd > 0.42 && rnd < 0.58);
});
test('leaderboard ranks, trims and filters', () => {
  const m = {}, s = new Scores({ getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: (k) => { delete m[k]; } });
  for (let i = 1; i <= 12; i++) s.add('x', 'BOB', i * 10);
  assert.equal(s.top('x', 99).length, 10); assert.equal(s.rank('x', 121), 1); assert.equal(s.rank('x', 5), 0); assert.equal(s.add('x', 'ASS', 500).name, 'ACE');
});
