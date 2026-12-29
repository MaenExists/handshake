// Any picture source, one interface: USB and built-in webcams, phones, network cameras.
import { JpegSplitter } from './jpegs.js';

const PICK = 'handshake.camera', PREFS = 'handshake.camera.prefs', NET = 'handshake.camera.saved';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
export const DEFAULTS = { mirror: true, turn: 0, zoom: 1, sharp: false };

export class Camera {
  constructor() {
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    this.still = new OffscreenCanvas(640, 480); // latest network picture
    this.out = new OffscreenCanvas(640, 480); this.oc = this.out.getContext('2d', { alpha: false });
    this.source = null; this.prefs = { ...DEFAULTS }; this.onframe = () => {}; this.run = 0;
  }

  async list() {
    const usb = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d, i) => ({ kind: 'usb', id: d.deviceId, name: tidy(d.label) || `Camera ${i + 1}` }));
    return [...usb, ...read(NET, []).map((url) => ({ kind: 'net', id: url, name: tidyUrl(url) }))];
  }

  /** Last used camera, else any that works. */
  async auto() {
    const last = read(PICK, null), list = await this.list();
    const again = last && (list.find((c) => c.kind === last.kind && c.id === last.id) || list.find((c) => c.name === last.name));
    const order = [again, ...list.filter((c) => c !== again && c.kind === 'usb'), { kind: 'usb', id: '', name: '' }].filter(Boolean);
    let why; for (const c of order) try { return await this.open(c, false); } catch (e) { why ||= e; if (e.name === 'NotAllowedError') break; }
    throw why;
  }

  /** The latest choice wins: starting another connection cancels one still in progress. */
  async open(source, remember = true) {
    this.trying?.abort(); this.trying = null;
    const turn = this.turn = (this.turn || 0) + 1;
    const prefs = { ...DEFAULTS, ...read(PREFS, {})[source.name] };
    if (source.kind === 'net') await this.openNet(source); else source = await this.openUsb(source, prefs, turn);
    this.source = source; this.prefs = { ...DEFAULTS, ...read(PREFS, {})[source.name] };
    if (remember) write(PICK, source);
    return source;
  }

  async openUsb(source, prefs, turn) {
    const size = prefs.sharp ? { width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 640 }, height: { ideal: 480 } };
    const get = () => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, frameRate: { ideal: 30 }, ...(source.id ? { deviceId: { exact: source.id } } : {}) } });
    // Some webcams will not open twice, so let go of the same one before asking again.
    const same = this.source?.kind === 'usb' && this.source.id === source.id;
    if (same) this.stop();
    const stream = await get();
    if (turn !== this.turn) { stream.getTracks().forEach((t) => t.stop()); throw new DOMException('Another camera was chosen', 'AbortError'); }
    this.stop();
    const run = this.run, track = stream.getVideoTracks()[0];
    this.stream = stream; this.video.srcObject = stream; await this.video.play();
    const step = (now, meta) => { if (run !== this.run) return; this.beat = performance.now(); this.onframe(meta?.captureTime || now); this.video.requestVideoFrameCallback(step); };
    this.video.requestVideoFrameCallback(step);
    this.beat = performance.now();
    return { kind: 'usb', id: track.getSettings().deviceId, name: tidy(track.label) || source.name || 'Camera' };
  }

  async openNet(source) {
    const quit = this.trying = new AbortController(), res = await fetch(`/cam?url=${encodeURIComponent(source.id)}`, { signal: quit.signal });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'That camera did not answer');
    const reader = res.body.getReader(), split = new JpegSplitter();
    let ready, broken; const first = new Promise((a, b) => { ready = a; broken = b; });
    const mine = { active: false }; quit.signal.addEventListener('abort', () => broken(new DOMException('Another camera was chosen', 'AbortError')));
    const loop = async () => {
      let busy = false;
      for (;;) {
        const { done, value } = await reader.read(); if (done) throw new Error('The camera stopped sending');
        const jpeg = split.push(value).at(-1); // only the newest picture matters
        if (!jpeg || busy) continue;
        busy = true;
        createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' })).then((bm) => {
          if (!quit.signal.aborted) { if (this.still.width !== bm.width || this.still.height !== bm.height) { this.still.width = bm.width; this.still.height = bm.height; } this.still.getContext('2d').drawImage(bm, 0, 0); this.beat = performance.now(); ready(); if (mine.active) this.onframe(this.beat); }
          bm.close();
        }, () => {}).finally(() => { busy = false; });
      }
    };
    loop().catch((e) => { broken(e); if (mine.active) this.lost = true; });
    const late = setTimeout(() => broken(new Error('Connected, but no picture arrived')), 14000);
    try { await first; } catch (e) { quit.abort(); throw e; } finally { clearTimeout(late); }
    this.stop(); mine.active = true; this.quit = quit; this.trying = null; this.lost = false; this.beat = performance.now();
    const saved = read(NET, []); if (!saved.includes(source.id)) write(NET, [...saved, source.id]);
  }

  forget(id) { write(NET, read(NET, []).filter((u) => u !== id)); }
  stop() { this.run++; this.stream?.getTracks().forEach((t) => t.stop()); this.quit?.abort(); this.stream = this.quit = null; this.lost = false; }

  set(change) {
    Object.assign(this.prefs, change);
    if (this.source) write(PREFS, { ...read(PREFS, {}), [this.source.name]: this.prefs });
  }

  get net() { return this.source?.kind === 'net'; }
  get live() {
    if (!this.source) return false;
    if (this.net) return !this.lost && performance.now() - this.beat < 6000;
    return this.stream?.getVideoTracks()[0]?.readyState === 'live';
  }
  get size() {
    const w = this.net ? this.still.width : this.video.videoWidth, h = this.net ? this.still.height : this.video.videoHeight;
    return { w: w || 640, h: h || 480 };
  }
  /** Width over height after turning. */
  get aspect() { const { w, h } = this.size; return this.prefs.turn % 180 ? h / w : w / h; }
  get plain() { return !this.net && !this.prefs.turn && this.prefs.zoom === 1; }

  /** The picture as the tracker sees it: turned and zoomed, not mirrored. Null until there is one. */
  picture() {
    const el = this.net ? this.still : this.video;
    if (!this.source || (!this.net && this.video.readyState < 2)) return null;
    if (this.plain) return el;
    const { w, h } = this.size, { turn, zoom } = this.prefs, a = this.aspect, W = a >= 1 ? 640 : Math.round(640 * a), HH = a >= 1 ? Math.round(640 / a) : 640;
    if (this.out.width !== W || this.out.height !== HH) { this.out.width = W; this.out.height = HH; }
    const c = this.oc, k = (turn % 180 ? W / h : W / w) * zoom;
    c.setTransform(1, 0, 0, 1, W / 2, HH / 2); c.rotate(turn * Math.PI / 180); c.drawImage(el, -w * k / 2, -h * k / 2, w * k, h * k); c.setTransform(1, 0, 0, 1, 0, 0);
    return this.out;
  }
  async grab() {
    const p = this.picture(); if (!p) return null;
    return p === this.video && this.size.w > 640 ? createImageBitmap(p, { resizeWidth: 640, resizeHeight: Math.round(640 / this.aspect) }) : createImageBitmap(p);
  }
}

/** "Lenovo EasyCamera: Lenovo EasyC (04f2:b50f)" reads better as "Lenovo EasyCamera". */
export const tidy = (label = '') => { const s = label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim(), i = s.indexOf(': '); return i > 0 && s.slice(0, i).startsWith(s.slice(i + 2, i + 6)) ? s.slice(0, i) : s; };
export const tidyUrl = (url) => url.replace(/^\w+:\/\//, '').replace(/^[^@/]*@/, '').replace(/\/$/, '');
