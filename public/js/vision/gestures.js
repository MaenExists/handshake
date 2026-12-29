// Turns 21 hand landmarks into finger extension, pinch, grab and a named gesture.
// Uses joint angles from the 3D world landmarks, so it does not care how the
// hand is rotated or how far it is from the camera.
import { clamp } from './filter.js';

export const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
export const TIPS = [4, 8, 12, 16, 20];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

function angle(a, b, c) { // degrees at b; 180 = straight
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const len = Math.hypot(...u) * Math.hypot(...v) || 1e-9;
  return Math.acos(clamp(dot / len, -1, 1)) * 180 / Math.PI;
}

const ramp = (v, lo, hi) => clamp((v - lo) / (hi - lo));

/** Extension of thumb, index, middle, ring, pinky: 0 curled, 1 straight. */
export function fingers(w) {
  const palm = dist(w[0], w[9]) || 1e-9;
  const out = [ramp(dist(w[4], w[5]) / palm, 0.42, 0.72)];
  for (let base = 5; base <= 17; base += 4) {
    const bend = angle(w[base], w[base + 1], w[base + 3]);
    // Reach catches fingers folded at the knuckle that are otherwise straight.
    const reach = dist(w[0], w[base + 3]) / (dist(w[0], w[base]) || 1e-9);
    out.push(Math.min(ramp(bend, 95, 155), ramp(reach, 1.05, 1.5)));
  }
  return out;
}

export const pinchRatio = (w) => dist(w[4], w[8]) / (dist(w[0], w[9]) || 1e-9);

const SHAPES = { // index, middle, ring, pinky
  fist: [0, 0, 0, 0], open: [1, 1, 1, 1], point: [1, 0, 0, 0], victory: [1, 1, 0, 0], horns: [1, 0, 0, 1],
};

function match(ext, names) {
  let best = 'none', bestScore = 0, second = 0;
  for (const name of names) {
    const s = 1 - Math.max(...SHAPES[name].map((want, i) => Math.abs(want - ext[i + 1])));
    if (s > bestScore) { second = bestScore; bestScore = s; best = name; } else if (s > second) second = s;
  }
  return { name: best, score: bestScore, second };
}

/** Best named gesture with a 0..1 confidence. */
export function classify(ext, pinch) {
  const m = match(ext, Object.keys(SHAPES));
  if (m.name !== 'fist' && pinch < 0.32) return { name: 'pinch', confidence: clamp(1.3 - pinch * 1.6) };
  if (m.score < 0.5) return { name: 'none', confidence: 0 };
  if (m.name === 'fist' && ext[0] > 0.8) return { name: 'thumb', confidence: m.score };
  return { name: m.name, confidence: m.score };
}

/** Only rock, paper or scissors: averages instead of worst-case, so sloppy throws still count. */
export function throwShape(ext) {
  const opts = { rock: SHAPES.fist, paper: SHAPES.open, scissors: SHAPES.victory };
  const s = Object.entries(opts).map(([k, v]) => [k, 1 - v.reduce((n, want, i) => n + Math.abs(want - ext[i + 1]), 0) / 4]);
  s.sort((a, b) => b[1] - a[1]);
  return { name: s[0][1] - s[1][1] > 0.12 ? s[0][0] : null, confidence: s[0][1] };
}

/** Pinch or fist, with hysteresis so it never flickers at the threshold. */
export class Grab {
  constructor() { this.on = false; }
  update(ext, pinch) {
    const curl = (ext[1] + ext[2] + ext[3] + ext[4]) / 4;
    this.on = this.on ? pinch < 0.5 || curl < 0.45 : pinch < 0.32 || curl < 0.25;
    return this.on;
  }
}
