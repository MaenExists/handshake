// Draws a schematic hand from finger extensions, for lessons, icons and the RPS opponent.
import { BONES } from '../vision/gestures.js';
import { lerp } from '../vision/filter.js';

const KNUCKLES = [[-0.3, -0.92, -0.2], [-0.02, -1, -0.03], [0.24, -0.93, 0.12], [0.46, -0.78, 0.28]];
const LENGTH = [0.86, 0.96, 0.88, 0.7];

export const POSES = {
  open: [1, 1, 1, 1, 1], fist: [0, 0, 0, 0, 0], point: [0, 1, 0, 0, 0], victory: [0, 1, 1, 0, 0], pinch: [0.5, 0.45, 1, 1, 1],
};
export const mix = (a, b, k) => POSES[a].map((v, i) => lerp(v, POSES[b][i], k));

/** 21 points around the wrist at (0,0), fingers up, about 2 units tall. */
export function posePoints(ext) {
  const p = [[0, 0]];
  const t = ext[0];
  p.push([-0.3, -0.24], [-0.52, -0.5], [lerp(-0.4, -0.78, t), lerp(-0.72, -0.76, t)], [lerp(-0.12, -0.98, t), lerp(-0.76, -1.04, t)]);
  KNUCKLES.forEach(([x, y, a], i) => {
    const e = ext[i + 1], L = LENGTH[i], dx = Math.sin(a), dy = -Math.cos(a);
    const along = [lerp(0.2, 0.45, e), lerp(0.16, 0.75, e), lerp(-0.16, 1, e)]; // curled fingers fold back to the palm
    p.push([x, y]);
    for (const k of along) p.push([x + dx * k * L, y + dy * k * L]);
  });
  return p;
}

/** Small hollow rings on every landmark. */
export function joints(g, pts, color, r) {
  const trace = (c) => { for (const [x, y] of pts) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } };
  g.fill('#000', trace); g.hair(color, trace, Math.max(1.2, r * 0.42));
}

/** A padded cartoon glove in the same pose: palm, then fingers, with a lit side. */
export function drawGlove(g, ext, x, y, s, [light, dark], flip = 1) {
  const p = posePoints(ext).map(([a, b]) => [x + a * flip * s, y + (b + 0.9) * s]), w = s * 0.27, edge = '#1b1430';
  const chain = (ids) => (c) => ids.forEach((i, k) => (k ? c.lineTo(...p[i]) : c.moveTo(...p[i])));
  const palm = chain([0, 1, 5, 9, 13, 17, 0]), digits = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const cuff = (c) => { c.moveTo(x - s * 0.3, y + s * 1.1); c.lineTo(x + s * 0.3, y + s * 1.1); };
  g.hair(edge, cuff, s * 0.4 + 8); g.hair('#ffffff', cuff, s * 0.4);
  g.hair(edge, palm, w * 1.35 + 8); g.fill(dark, palm); g.hair(dark, palm, w * 1.35);
  const inset = (c) => { const m = [x + 0.04 * flip * s, y + 0.34 * s]; [1, 5, 9, 13, 17].forEach((i, k) => { const q = [m[0] + (p[i][0] - m[0]) * 0.72, m[1] + (p[i][1] - m[1]) * 0.72]; k ? c.lineTo(...q) : c.moveTo(...q); }); c.closePath(); };
  g.fill(light, inset); g.hair(light, inset, w * 0.7);
  // Curled fingers sit on top of the palm, so they go last.
  for (const d of digits) { g.hair(edge, chain(d), w + 8); g.hair(dark, chain(d), w); g.hair(light, (c) => d.forEach((i, k) => { const q = [p[i][0] - w * 0.12, p[i][1] - w * 0.12]; k ? c.lineTo(...q) : c.moveTo(...q); }), w * 0.55); }
}

export function drawPose(g, ext, x, y, s, color, { flip = 1, rot = 0, width = 2.6 } = {}) {
  const cs = Math.cos(rot) * s, sn = Math.sin(rot) * s;
  const p = posePoints(ext).map(([a, b]) => [x + a * flip * cs - (b + 0.9) * sn, y + a * flip * sn + (b + 0.9) * cs]);
  g.stroke(color, width, (c) => {
    for (const [a, b] of BONES) { c.moveTo(...p[a]); c.lineTo(...p[b]); }
  });
  joints(g, p, color, Math.min(width * 1.5, s * 0.07));
}
