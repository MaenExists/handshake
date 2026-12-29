// One Euro filter: heavy smoothing when the hand is still (no jitter),
// almost none when it moves fast (no lag). Tracks velocity for prediction.
export class OneEuro {
  constructor(minCutoff = 1.5, beta = 6, dCutoff = 6) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }
  reset() { this.x = null; this.v = 0; this.t = 0; }
  update(x, t) { // t in seconds
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.min(0.2, Math.max(1e-3, t - this.t));
    this.t = t;
    const a = (fc) => { const r = 2 * Math.PI * fc * dt; return r / (r + 1); };
    const rawV = (x - this.x) / dt;
    this.v += a(this.dCutoff) * (rawV - this.v);
    this.x += a(this.minCutoff + this.beta * Math.abs(this.v)) * (x - this.x);
    return this.x;
  }
}

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, k) => a + (b - a) * k;
// Frame-rate independent smoothing factor for "approach at rate per second".
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
