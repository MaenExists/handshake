// Camera + worker + player lock. Emits a clean `input` once per render frame.
import { HandTrack, measure } from './track.js';

const MIN_SIZE = 0.045;  // palm size / frame height: ignores passers-by in the background
const HOLD_LOCK = 0.7;   // seconds a missing player keeps their claim
const KEY = 'handshake.vision';

export class Tracker {
  constructor({ stageAspect, onLog }) {
    this.stageAspect = stageAspect;
    this.log = onLog || (() => {});
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    this.player = null; this.second = null;
    this.stats = { ms: 0, fps: 0, lag: 0, delegate: null, history: new Float32Array(90), head: 0, frames: 0, light: 1, rejected: 0 };
    this.hands = 1;
    this.busy = false; this.ready = false;
    this.lastResult = 0;
    this.fault = null;
    this.simulated = false;
  }

  async start(onStage = () => {}) {
    onStage('camera');
    await this.openCamera();
    onStage('model');
    await this.openWorker();
    onStage('ready');
    this.pump();
    setInterval(() => this.watchdog(), 2000);
  }

  async openCamera(deviceId) {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: 640, height: 480, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }) },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.aspect = this.video.videoWidth / this.video.videoHeight;
    this.deviceId = this.stream.getVideoTracks()[0].getSettings().deviceId;
    this.cameraName = this.stream.getVideoTracks()[0].label;
  }

  async nextCamera() {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const i = cams.findIndex((c) => c.deviceId === this.deviceId);
    if (cams.length > 1) { await this.openCamera(cams[(i + 1) % cams.length].deviceId); this.drop(); }
    this.log(cams.length > 1 ? `Camera: ${this.cameraName}` : 'Only one camera connected');
  }

  spawn(delegate) {
    return new Promise((resolve, reject) => {
      const w = new Worker('/js/vision/worker.js', { type: 'module' });
      const fail = (why) => { clearTimeout(timer); w.terminate(); reject(new Error(why)); };
      const timer = setTimeout(() => fail('timed out'), 45000);
      w.onerror = (e) => fail(e.message || 'worker failed to load');
      w.onmessage = ({ data }) => {
        if (data.type === 'ready') { clearTimeout(timer); resolve(w); } else if (data.type === 'error') fail(data.message);
      };
      w.postMessage({ type: 'init', delegate, numHands: this.hands });
    });
  }

  // Times real inferences on this machine. The first ones compile shaders.
  async time(w) {
    const runs = [];
    for (let i = 0; i < 8; i++) {
      const bitmap = await createImageBitmap(this.video);
      runs.push(await new Promise((resolve, reject) => {
        w.onmessage = ({ data }) => (data.type === 'error' ? reject(new Error(data.message)) : resolve(data.ms));
        w.postMessage({ type: 'frame', bitmap, t: performance.now(), id: -1 }, [bitmap]);
      }));
    }
    return runs.slice(3).sort((a, b) => a - b)[2];
  }

  async openWorker() {
    let best = null;
    const saved = localStorage.getItem(KEY);
    for (const delegate of saved === 'CPU' ? ['CPU'] : ['GPU', 'CPU']) {
      try {
        const w = await this.spawn(delegate);
        const ms = await this.time(w);
        this.log(`${delegate} inference ${ms.toFixed(0)} ms`);
        if (!best || ms < best.ms) { best?.w.terminate(); best = { w, ms, delegate }; } else w.terminate();
        if (ms < 60) break; // fast enough, no need to try the other one
      } catch (e) { this.log(`${delegate} unavailable: ${e.message}`); }
    }
    if (!best) throw new Error('Hand tracking could not start on the GPU or the CPU.');
    localStorage.setItem(KEY, best.delegate);
    this.worker = best.w;
    this.stats.delegate = best.delegate; this.stats.ms = best.ms;
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = () => { this.fault = 'worker'; };
    this.sentHands = this.hands;
    this.busy = false; this.ready = true; this.fault = null;
    this.lastResult = performance.now();
  }

  /** 1 is twice as fast; 2 is only for two-player games. */
  setHands(n) { this.hands = n; if (n === 1) this.second = null; }

  pump() {
    const again = () => (this.video.requestVideoFrameCallback
      ? this.video.requestVideoFrameCallback(step) : setTimeout(() => step(performance.now(), {}), 33));
    const step = (now, meta) => { this.submit(meta?.captureTime || now); again(); };
    again();
  }

  // Never queues, so lag cannot build up: while the worker is busy only the
  // newest frame is remembered, and it goes out the moment the worker is free.
  async submit(t) {
    if (!this.ready || this.simulated) return;
    if (this.busy) { this.waiting = t; return; }
    this.busy = true; this.waiting = 0;
    if (this.sentHands !== this.hands) {
      this.worker.postMessage({ type: 'hands', numHands: this.hands });
      this.sentHands = this.hands;
    }
    try {
      const bitmap = await createImageBitmap(this.video);
      this.worker.postMessage({ type: 'frame', bitmap, t }, [bitmap]);
    } catch { this.busy = false; }
  }

  receive(data) {
    this.busy = false;
    if (this.waiting) this.submit(this.waiting);
    if (data.type === 'error') { this.fault = 'worker'; this.log(`Tracker error: ${data.message}`); return; }
    if (data.type !== 'result') return;
    const now = performance.now(), s = this.stats;
    s.fps += 0.1 * (1000 / Math.max(1, now - this.lastResult) - s.fps);
    this.lastResult = now;
    s.ms += 0.15 * (data.ms - s.ms);
    s.lag += 0.15 * (now - data.t - s.lag);
    s.history[s.head = (s.head + 1) % s.history.length] = data.ms;
    s.frames++;
    this.assign(data, data.t / 1000);
  }

  assign(data, t) {
    let seen = data.landmarks.map((lm, i) => ({ ...measure(lm, this.aspect), world: data.world[i] })).filter((m) => m.size > MIN_SIZE);
    this.stats.rejected = data.landmarks.length - seen.length;
    const take = (track, max) => {
      if (!track || !seen.length) return false;
      const near = (m) => Math.hypot(m.palm.x - track.f.px.x, m.palm.y - track.f.py.x);
      const best = seen.reduce((a, b) => (near(a) < near(b) ? a : b));
      const ratio = best.size / track.size;
      if (near(best) > max || ratio < 0.45 || ratio > 2.2) return false;
      track.update(best, best.world, t);
      seen = seen.filter((m) => m !== best);
      return true;
    };
    const fresh = () => {
      const m = seen.reduce((a, b) => (a.size > b.size ? a : b)); // nearest person wins
      seen = seen.filter((q) => q !== m);
      const h = new HandTrack(this.aspect, this.stageAspect);
      h.update(m, m.world, t);
      return h;
    };
    // The allowed jump grows while the hand is missing: fast swipes blur out for a frame or two.
    // After HOLD_LOCK the claim lapses, so the next hand starts fresh.
    const reach = (track) => (track && t - track.tSeen <= HOLD_LOCK ? track.size * (3 + 12 * (t - track.tSeen)) : 0);
    if (!take(this.player, reach(this.player)) && seen.length && (!this.player || t - this.player.tSeen > HOLD_LOCK)) {
      const old = this.player;
      this.player = fresh();
      if (old && t - old.tSeen < 6) this.player.box = { ...old.box };
    }
    if (this.hands === 2) {
      if (!take(this.second, reach(this.second)) && seen.length && this.player && (!this.second || t - this.second.tSeen > HOLD_LOCK)) this.second = fresh();
    }
  }

  drop() { this.player = null; this.second = null; }

  /** The state games use. Missing hands coast on their last position briefly. */
  read(now, dt) {
    const t = now / 1000;
    const live = (h) => h && t - h.tSeen < 0.45;
    const main = live(this.player) ? this.player.read(t, dt) : null;
    const hands = [main, live(this.second) ? this.second.read(t, dt) : null].filter(Boolean);
    return main ? { present: true, missing: 0, ...main, hands }
      : { ...EMPTY, missing: this.player ? t - this.player.tSeen : Infinity, hands };
  }

  // An exhibition runs all day. Restart whatever stops responding.
  async watchdog() {
    if (!this.ready || this.simulated || document.hidden) return;
    const dead = this.stream.getVideoTracks()[0]?.readyState !== 'live';
    if (dead) {
      this.fault = 'camera';
      try { await this.openCamera(); this.fault = null; this.log('Camera reconnected'); } catch { /* retried on the next tick */ }
    } else if (this.fault === 'worker' || performance.now() - this.lastResult > 6000) {
      this.ready = false;
      this.log('Restarting tracker');
      this.worker.terminate();
      try { await this.openWorker(); } catch { this.ready = true; this.fault = 'worker'; }
    }
  }
}

export const EMPTY = {
  present: false, missing: Infinity, x: 0.5, y: 0.5, tip: { x: 0.5, y: 0.5 }, speed: 0, lift: 0,
  grab: false, grabbed: false, gesture: 'none', confidence: 0, ext: [0, 0, 0, 0, 0], camX: 0.5, hands: [],
};
