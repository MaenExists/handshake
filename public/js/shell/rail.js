// The left-hand instrument panel. Every number and line here is live data from
// the tracker; nothing is decorative.
import { C } from '../engine/gfx.js';
import { traceText } from '../engine/font.js';
import { BONES } from '../vision/gestures.js';

const NAMES = { none: 'No sign', open: 'Open hand', fist: 'Fist', point: 'Pointing', victory: 'Two up', horns: 'Horns', pinch: 'Pinch', thumb: 'Thumb' };
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];

export class Rail {
  constructor(canvas, tracker) {
    this.canvas = canvas; this.c = canvas.getContext('2d', { alpha: false, willReadFrequently: true }); this.tracker = tracker;
    this.log = []; this.small = new OffscreenCanvas(160, 120); this.sc = this.small.getContext('2d', { alpha: false, willReadFrequently: true });
    this.lightAt = 0; this.resize();
  }
  resize() { const r = this.canvas.getBoundingClientRect(); this.canvas.width = r.width; this.canvas.height = r.height; this.k = r.width / 300; this.h = r.height / this.k; }
  say(msg) { this.log.push({ msg, t: performance.now() }); if (this.log.length > 30) this.log.shift(); }

  stroke(color, w, trace, a = 1) { const c = this.c; c.strokeStyle = color; c.lineWidth = w; c.globalAlpha = a; c.beginPath(); trace(c); c.stroke(); c.globalAlpha = 1; }
  text(s, x, y, size = 11, color = C.beam, align = 'left') { const c = this.c; c.font = `${size}px "Martian Mono"`; c.textAlign = align; c.fillStyle = color; c.fillText(s, x, y); }

  draw(input, state, now) {
    const c = this.c, tr = this.tracker, s = tr.stats, me = tr.player && now / 1000 - tr.player.tSeen < 0.45 ? tr.player : null;
    c.setTransform(this.k, 0, 0, this.k, 0, 0); c.lineCap = c.lineJoin = 'round';
    c.fillStyle = '#000'; c.fillRect(0, 0, 300, this.h);
    this.camera(tr, me, now);

    // Hand as the model sees it: the 3D landmarks, slowly turned so depth is visible.
    const top = 232, mid = top + 92;
    this.text(state, 12, top + 12, 11, me ? C.glow : C.beam);
    if (me) {
      this.text(`${(me.size * 100).toFixed(0)}% scale`, 288, top + 12, 11, C.beam, 'right');
      const a = Math.sin(now / 1400) * 0.9, cs = Math.cos(a), sn = Math.sin(a), w = me.world;
      const cx = (w[0].x + w[9].x) / 2, cy = (w[0].y + w[9].y) / 2, cz = w[9].z, q = w.map((p) => [150 - ((p.x - cx) * cs + (p.z - cz) * sn) * 640, mid + 22 + (p.y - cy) * 640]);
      this.stroke(me.grab ? C.glow : C.beam, 1.8, () => { for (const [i, j] of BONES) { c.moveTo(...q[i]); c.lineTo(...q[j]); } });
      c.fillStyle = C.strike; for (const p of q) c.fillRect(p[0] - 1.8, p[1] - 1.8, 3.6, 3.6);
    } else this.text('No hand in view', 150, mid + 14, 12, C.dim, 'center');

    // Finger extension
    let y = top + 192;
    FINGERS.forEach((n, i) => {
      const v = me ? me.ext[i] : 0, yy = y + i * 17;
      this.text(n, 12, yy + 4, 11, C.beam);
      c.fillStyle = C.faint; c.fillRect(74, yy - 4, 214, 7); c.fillStyle = v > 0.6 ? C.glow : C.beam; c.fillRect(74, yy - 4, 214 * v, 7);
    });
    y += 100;
    this.stroke(me ? C.strike : C.dim, 1.8, () => traceText(c, me ? NAMES[me.gesture.name] : '- - -', 12, y, 20));
    if (me && me.gesture.name !== 'none') this.text(`${Math.round(me.gesture.confidence * 100)}%`, 288, y + 17, 13, C.beam, 'right');

    // Inference time per frame, newest at the right. The line is 33 ms: one camera frame.
    y += 44;
    const gh = 44, n = s.history.length, sy = (v) => y + gh - Math.min(1, v / 100) * gh;
    this.stroke(C.dim, 1, () => { c.moveTo(12, sy(33)); c.lineTo(288, sy(33)); });
    this.stroke(C.beam, 1.4, () => { for (let i = 0; i < n; i++) { const v = s.history[(s.head + 1 + i) % n]; const x = 12 + 276 * i / (n - 1); i ? c.lineTo(x, sy(v)) : c.moveTo(x, sy(v)); } });
    this.text(`${s.delegate || 'Sim'} ${s.ms.toFixed(0)} ms, ${s.fps.toFixed(0)} fps, lag ${s.lag.toFixed(0)} ms`, 12, y + gh + 17, 11);

    y += gh + 40;
    const end = this.h - 34, room = Math.max(0, Math.floor((end - y) / 16));
    this.log.slice(-room || this.log.length).slice(0, room).forEach((l, i) => this.text(l.msg.slice(0, 40), 12, y + i * 16, 10.5, now - l.t < 1500 ? C.glow : '#6f8fc4'));
    this.text('Video is not recorded. S: settings', 12, this.h - 14, 10.5, C.beam);
  }

  camera(tr, me, now) {
    const c = this.c, W = 300, H = 225;
    const pic = tr.simulated ? null : tr.camera.picture(), a = pic ? tr.camera.aspect : tr.aspect || 4 / 3, k = Math.min(H, W / a), ox = (W - a * k) / 2, oy = (H - k) / 2;
    if (pic) {
      const sc = this.sc;
      sc.globalCompositeOperation = 'source-over'; sc.setTransform(...(tr.camera.prefs.mirror ? [-1, 0, 0, 1, 160, 0] : [1, 0, 0, 1, 0, 0])); sc.drawImage(pic, 0, 0, 160, 120); sc.setTransform(1, 0, 0, 1, 0, 0);
      if (now - this.lightAt > 3000) { this.lightAt = now; this.light(sc); }
      sc.globalCompositeOperation = 'saturation'; sc.fillStyle = '#808080'; sc.fillRect(0, 0, 160, 120);
      sc.globalCompositeOperation = 'multiply'; sc.fillStyle = '#6f93d8'; sc.fillRect(0, 0, 160, 120);
      c.drawImage(this.small, ox, oy, a * k, k);
      c.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1.2);
    } else this.text(tr.simulated ? 'Mouse is standing in for a hand' : 'Waiting for camera', 150, 112, 11, C.beam, 'center');
    this.stroke(C.dim, 1, () => { c.moveTo(0, H); c.lineTo(W, H); });
    for (const h of [me, tr.second && now / 1000 - tr.second.tSeen < 0.45 ? tr.second : null]) {
      if (!h) continue;
      const col = h === me ? C.glow : C.rival, b = h.box;
      this.stroke(col, 1.8, () => { for (const [i, j] of BONES) { c.moveTo(ox + h.points[i].x * k, oy + h.points[i].y * k); c.lineTo(ox + h.points[j].x * k, oy + h.points[j].y * k); } });
      this.stroke(col, 1.4, () => { // reach box: corners of the area that maps to the whole screen
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = ox + (b.cx + sx * b.w / 2) * k, y = oy + (b.cy + sy * b.h / 2) * k; c.moveTo(x - sx * 14, y); c.lineTo(x, y); c.lineTo(x, y - sy * 14); }
      }, 0.8);
    }
  }

  light(sc) { // warn the operator when the room is too dark for reliable tracking
    const d = sc.getImageData(0, 0, 160, 120).data;
    let sum = 0; for (let i = 0; i < d.length; i += 64) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const was = this.tracker.stats.light, l = sum / (d.length / 64) / 255;
    this.tracker.stats.light = l;
    if (l < 0.16 && was >= 0.16) this.say('Too dark. Add light in front.');
  }
}
