// One tracked hand: smoothing, latency prediction, reach box, resting height.
// Camera space here is mirrored, in units of frame height: x 0..aspect, y 0..1.
import { OneEuro, clamp, ease } from './filter.js';
import { Grab, classify, fingers, pinchRatio } from './gestures.js';

const MAX_LEAD = 0.11; // seconds of prediction before we stop trusting velocity
const PALM = [0, 5, 9, 13, 17];

export function measure(lm, aspect, mirror = true) {
  const p = lm.map((q) => ({ x: (mirror ? 1 - q.x : q.x) * aspect, y: q.y, z: q.z }));
  const d = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
  const palm = { x: 0, y: 0 };
  for (const i of PALM) { palm.x += p[i].x / 5; palm.y += p[i].y / 5; }
  // Max of palm length and width keeps the size steady when the hand tilts.
  return { points: p, palm, size: Math.max(d(0, 9), d(5, 17) * 1.35) };
}

export class HandTrack {
  static travel = 5.4; // width of the reach box in hand sizes: smaller means less arm movement
  constructor(aspect, stageAspect) {
    this.aspect = aspect;
    this.stageAspect = stageAspect;
    this.f = { px: new OneEuro(), py: new OneEuro(), tx: new OneEuro(2.2, 9), ty: new OneEuro(2.2, 9) };
    this.grabber = new Grab();
    this.size = 0;
    this.box = null;
    this.rest = null;
    this.grab = false;
    this.grabEdge = false;
    this.gesture = { name: 'none', confidence: 0 };
    this.votes = [];
    this.view = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    this.tSeen = 0;
  }

  update(m, world, t) { // t seconds, capture time
    const gap = t - this.tSeen;
    if (gap > 0.5) for (const k in this.f) this.f[k].reset();
    this.tSeen = t;
    this.points = m.points;
    this.world = world;
    this.size = this.size ? this.size + ease(3, Math.min(gap, 0.2)) * (m.size - this.size) : m.size;
    this.f.px.update(m.palm.x, t); this.f.py.update(m.palm.y, t);
    this.f.tx.update(m.points[8].x, t); this.f.ty.update(m.points[8].y, t);

    this.ext = fingers(world);
    this.pinch = pinchRatio(world);
    const was = this.grab;
    this.grab = this.grabber.update(this.ext, this.pinch);
    if (this.grab && !was) this.grabEdge = true;

    // Majority vote over the last few frames removes one-frame misreads.
    this.votes.push(classify(this.ext, this.pinch));
    if (this.votes.length > 5) this.votes.shift();
    const tally = {};
    for (const v of this.votes) tally[v.name] = (tally[v.name] || 0) + 0.3 + v.confidence;
    const name = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
    const same = this.votes.filter((v) => v.name === name);
    this.gesture = { name, confidence: same.reduce((n, v) => n + v.confidence, 0) / this.votes.length };

    this.fitBox();
    this.settleRest(Math.min(gap, 0.2));
  }

  // The reach box is the patch of air that maps to the whole screen. It scales
  // with hand size, so standing near or far feels the same, and it slides along
  // when the hand pushes past an edge, so there is never a "wrong place to stand".
  fitBox() {
    const m = this.size * 0.55;
    const x = this.f.px.x, y = this.f.py.x;
    let w = Math.min(this.size * HandTrack.travel, this.aspect - 2 * m);
    let h = w / this.stageAspect;
    if (h > 1 - 2 * m) { h = 1 - 2 * m; w = h * this.stageAspect; }
    let { cx, cy } = this.box || { cx: x, cy: y };
    cx = clamp(cx, x - w / 2, x + w / 2);
    cy = clamp(cy, y - h / 2, y + h / 2);
    cx = clamp(cx, m + w / 2, Math.max(m + w / 2, this.aspect - m - w / 2));
    cy = clamp(cy, m + h / 2, Math.max(m + h / 2, 1 - m - h / 2));
    this.box = { cx, cy, w, h };
  }

  // Resting height for raise/lower controls. Learns quickly while the hand is
  // near rest, slowly otherwise, so holding a duck does not become the new rest.
  settleRest(dt) {
    const y = this.f.py.x;
    if (this.rest === null) this.rest = y;
    const lift = (this.rest - y) / this.size;
    this.rest += ease(Math.abs(lift) < 0.35 ? 1.2 : 0.22, dt) * (y - this.rest);
  }

  recenter() { this.rest = this.f.py.x; }

  /** Position now, not when the frame was captured. Call once per render frame. */
  read(now, dt) {
    const lead = clamp(now - this.tSeen, 0, MAX_LEAD) * 0.85;
    const at = (f) => f.x + f.v * lead;
    const u = (x) => clamp((x - this.box.cx) / this.box.w + 0.5);
    const v = (y) => clamp((y - this.box.cy) / this.box.h + 0.5);
    const k = ease(38, dt), o = this.view;
    const tip = { x: at(this.f.tx), y: at(this.f.ty) };
    o.x += k * (u(at(this.f.px)) - o.x); o.y += k * (v(at(this.f.py)) - o.y);
    o.tx += k * (u(tip.x) - o.tx); o.ty += k * (v(tip.y) - o.ty);
    const grabbed = this.grabEdge;
    this.grabEdge = false;
    return {
      x: o.x, y: o.y, tip: { x: o.tx, y: o.ty },
      speed: Math.hypot(this.f.tx.v, this.f.ty.v) / this.box.h,
      lift: (this.rest - at(this.f.py)) / this.size,
      grab: this.grab, grabbed, gesture: this.gesture.name, confidence: this.gesture.confidence,
      ext: this.ext, camX: at(this.f.px) / this.aspect,
    };
  }
}
