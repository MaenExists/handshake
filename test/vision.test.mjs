import test from 'node:test';
import assert from 'node:assert/strict';
import { OneEuro } from '../public/js/vision/filter.js';
import { classify, fingers, pinchRatio, throwShape, Grab } from '../public/js/vision/gestures.js';
import { fakeHand } from '../public/js/vision/sim.js';
import { Tracker } from '../public/js/vision/tracker.js';
import { textWidth } from '../public/js/engine/font.js';

globalThis.document ??= { createElement: () => ({}) };
globalThis.OffscreenCanvas ??= class { getContext() { return {}; } };
const tracker = (hands = 1) => { const t = new Tracker({ stageAspect: 1.37 }); t.aspect = 4 / 3; t.hands = hands; t.ready = true; return t; };
const feed = (tr, t, ...hands) => { const f = hands.map((h) => fakeHand(h)); tr.assign({ landmarks: f.map((q) => q.lm), world: f.map((q) => q.w) }, t); };

test('each pose is recognised', () => {
  for (const [pose, want] of [['open', 'open'], ['fist', 'fist'], ['point', 'point'], ['victory', 'victory'], ['pinch', 'pinch']]) {
    const { w } = fakeHand({ x: 0.5, y: 0.5, pose });
    assert.equal(classify(fingers(w), pinchRatio(w)).name, want, pose);
  }
});
test('rock, paper and scissors map to the right throws', () => {
  for (const [pose, want] of [['fist', 'rock'], ['open', 'paper'], ['victory', 'scissors']]) assert.equal(throwShape(fingers(fakeHand({ x: 0.5, y: 0.5, pose }).w)).name, want);
});
test('grab does not flicker around the threshold', () => {
  const grab = new Grab(), ext = [1, 1, 1, 1, 1]; let flips = 0, was = false;
  for (let i = 0; i < 60; i++) { const on = grab.update(ext, 0.36 + (i % 2 ? 0.05 : -0.05)); if (on !== was) flips++; was = on; }
  assert.ok(flips <= 1);
});
test('filter removes jitter when still and keeps up when moving', () => {
  const f = new OneEuro(); let worst = 0;
  for (let i = 0; i < 90; i++) { const v = f.update(0.5 + (i % 2 ? 0.004 : -0.004), i / 30); if (i > 30) worst = Math.max(worst, Math.abs(v - 0.5)); }
  assert.ok(worst < 0.002, `jitter ${worst}`);
  const m = new OneEuro(); for (let i = 0; i < 30; i++) m.update(i / 30 * 2, i / 30);
  assert.ok(Math.abs(m.x - 29 / 30 * 2) < 0.06, `lag ${29 / 30 * 2 - m.x}`);
});
test('the whole screen is reachable, near or far from the camera', () => {
  for (const size of [0.08, 0.15, 0.24]) {
    const tr = tracker(); let t = 0; const seen = [];
    for (const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]]) { for (let i = 0; i < 25; i++) feed(tr, t += 0.033, { x, y, pose: 'open', size }); let r; for (let i = 0; i < 20; i++) r = tr.read(t * 1000 + 5, 0.016); seen.push([r.x, r.y]); }
    for (const [i, [x, y]] of [[1, [0, 0]], [2, [1, 0]], [3, [1, 1]], [4, [0, 1]]]) assert.ok(Math.abs(seen[i][0] - x) < 0.1 && Math.abs(seen[i][1] - y) < 0.12, `size ${size} corner ${i}: ${seen[i]}`);
  }
});
test('a bystander cannot steal the player lock', () => {
  const tr = tracker(2); let t = 0;
  for (let i = 0; i < 20; i++) feed(tr, t += 0.033, { x: 0.3, y: 0.5, pose: 'open' });
  const me = tr.player;
  for (let i = 0; i < 30; i++) feed(tr, t += 0.033, { x: 0.95, y: 0.4, pose: 'open', size: 0.2 }, { x: 0.3, y: 0.5, pose: 'open' });
  assert.equal(tr.player, me); assert.ok(tr.read(t * 1000, 0.016).camX < 0.45);
});
test('tiny background hands are ignored', () => { const tr = tracker(); feed(tr, 1, { x: 0.5, y: 0.5, pose: 'open', size: 0.03 }); assert.equal(tr.player, null); });
test('player is replaced after leaving', () => {
  const tr = tracker(); feed(tr, 1, { x: 0.1, y: 0.5, pose: 'open' }); const a = tr.player;
  feed(tr, 1.1); feed(tr, 2.5, { x: 0.9, y: 0.5, pose: 'open', size: 0.3 }); assert.notEqual(tr.player, a);
});
test('raise and lower register, and returning to rest triggers neither', () => {
  const tr = tracker(); let t = 0; const lifts = [];
  const hold = (y, n) => { for (let i = 0; i < n; i++) { feed(tr, t += 0.033, { x: 0.5, y, pose: 'open' }); lifts.push(tr.read(t * 1000 + 3, 0.033).lift); } };
  hold(0.5, 30); lifts.length = 0; hold(0.25, 8); assert.ok(Math.max(...lifts) > 0.52, `raise ${Math.max(...lifts)}`);
  lifts.length = 0; hold(0.5, 20); assert.ok(Math.min(...lifts) > -0.46, `return ${Math.min(...lifts)}`);
  lifts.length = 0; hold(0.75, 8); assert.ok(Math.min(...lifts) < -0.46, `lower ${Math.min(...lifts)}`);
});
test('a pinch gives exactly one click', () => {
  const tr = tracker(); let t = 0, n = 0;
  for (const pose of ['open', 'pinch', 'open']) for (let i = 0; i < 8; i++) { feed(tr, t += 0.033, { x: 0.5, y: 0.5, pose }); for (let k = 0; k < 2; k++) n += tr.read(t * 1000, 0.016).grabbed; }
  assert.equal(n, 1);
});
test('text width', () => assert.equal(textWidth('AB', 6), 10));
