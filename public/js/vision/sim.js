// Mouse stand-in for a hand (?sim). It fabricates landmarks and sends them
// through the real tracker, so the whole pipeline is exercised without a camera.
// Move = hand, left button = pinch, right button or 1 = fist, 2 = two fingers, 3 = pointing.
import { POSES, posePoints } from '../engine/pose.js';

export function simulate(tracker, stage) {
  tracker.simulated = true; tracker.fault = null; tracker.ready = true; tracker.aspect = 4 / 3; tracker.stats.delegate = null;
  const st = { x: 0.5, y: 0.5, pose: 'open', on: true, size: 0.15 };
  addEventListener('pointermove', (e) => { const r = stage.getBoundingClientRect(); st.x = (e.clientX - r.left) / r.width; st.y = e.clientY / r.height; st.on = e.clientX > r.left; });
  addEventListener('pointerdown', (e) => { st.pose = e.button === 2 ? 'fist' : 'pinch'; });
  addEventListener('pointerup', () => { st.pose = 'open'; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { const p = { 1: 'fist', 2: 'victory', 3: 'point' }[e.key]; if (p) st.pose = p; });
  addEventListener('keyup', (e) => { if ('123'.includes(e.key)) st.pose = 'open'; });
  setInterval(() => {
    const t = performance.now(), landmarks = [], world = [];
    if (st.on) {
      const { lm, w } = fakeHand(st, tracker.stageAspect);
      landmarks.push(lm); world.push(w);
    }
    tracker.receive({ type: 'result', t, ms: 0, landmarks, world });
  }, 33);
  return st;
}

export function fakeHand({ x, y, pose, size = 0.15 }, stageAspect = 1.37, aspect = 4 / 3) {
  const pts = posePoints(POSES[pose]);
  if (pose === 'pinch') pts[8] = [pts[4][0] + 0.05, pts[4][1]];
  const palm = [0, 5, 9, 13, 17].reduce((a, i) => [a[0] + pts[i][0] / 5, a[1] + pts[i][1] / 5], [0, 0]);
  const bw = size * 5.4, X = aspect / 2 + (x - 0.5) * bw, Y = 0.5 + (y - 0.5) * bw / stageAspect;
  return {
    lm: pts.map((p) => ({ x: 1 - (X + (p[0] - palm[0]) * size) / aspect, y: Y + (p[1] - palm[1]) * size, z: 0 })),
    w: pts.map((p) => ({ x: -(p[0] - palm[0]) * 0.09, y: (p[1] - palm[1]) * 0.09, z: 0 })),
  };
}
