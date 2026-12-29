// Gestures taught before a game starts. Each is ticked off when the player actually does it.
export const raise = (say) => ({ say, pose: 'open', move: 'up', done: (h) => h.lift > 0.5 });
export const lower = (say) => ({ say, pose: 'open', move: 'down', done: (h) => h.lift < -0.45 });
export const sides = (say) => ({ say, pose: 'open', move: 'side', done: (h, m) => ((m.l ||= h.x < 0.33), (m.r ||= h.x > 0.67), m.l && m.r) });
export const roam = (say, pose = 'open') => ({ say, pose, move: 'roam', done: (h, m) => ((m.d = (m.d || 0) + Math.hypot(h.x - (m.x ?? h.x), h.y - (m.y ?? h.y))), (m.x = h.x), (m.y = h.y), m.d > 1) });
export const squeeze = (say) => ({ say, pose: 'pinch', move: 'pinch', done: (h) => h.grabbed });
