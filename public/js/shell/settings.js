// Operator settings: pick a camera, see what it sees, adjust it. Mouse and keyboard.
import { BONES } from '../vision/gestures.js';
import { HandTrack } from '../vision/track.js';

const TRAVEL = 'handshake.travel';
HandTrack.travel = Number(localStorage.getItem(TRAVEL)) || HandTrack.travel;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export class Settings {
  constructor(tracker, audio) {
    this.tracker = tracker; this.audio = audio; this.open = false;
    const cam = tracker.camera;
    this.view = el('canvas', { width: 560, height: 420 }); this.status = el('p', { className: 'status' }); this.status.setAttribute('role', 'status');
    this.cams = el('div', { className: 'cams' });
    this.address = el('input', { type: 'text', placeholder: '192.168.1.5:8080', autocomplete: 'off', spellcheck: false }); this.address.setAttribute('aria-label', 'Address of the phone or network camera');
    this.message = el('p', { className: 'note' }); this.message.setAttribute('role', 'alert');
    const form = el('form', {}, this.address, el('button', { type: 'submit', textContent: 'Connect' }));
    form.onsubmit = (e) => { e.preventDefault(); const url = this.address.value.trim(); if (url) this.pick({ kind: 'net', id: url, name: url.replace(/^\w+:\/\//, '').replace(/^[^@/]*@/, '').replace(/\/$/, '') }).then((ok) => { if (ok) this.address.value = ''; }); };

    this.mirror = el('input', { type: 'checkbox', onchange: () => { cam.set({ mirror: this.mirror.checked }); tracker.drop(); } });
    this.sharp = el('input', { type: 'checkbox', onchange: () => { cam.set({ sharp: this.sharp.checked }); if (cam.source) this.pick(cam.source); } });
    this.sound = el('input', { type: 'checkbox', onchange: () => audio.toggle() });
    this.zoom = el('input', { type: 'range', min: 1, max: 3, step: 0.1, oninput: () => { cam.set({ zoom: +this.zoom.value }); tracker.drop(); this.sync(); } });
    this.travel = el('input', { type: 'range', min: 3, max: 8, step: 0.2, oninput: () => { HandTrack.travel = +this.travel.value; localStorage.setItem(TRAVEL, this.travel.value); this.sync(); } });
    this.zoomText = el('output'); this.travelText = el('output');
    const row = (label, ...kids) => el('label', { className: 'row' }, el('span', { textContent: label }), ...kids);
    const turn = el('button', { type: 'button', textContent: 'Turn 90°', onclick: () => { cam.set({ turn: (cam.prefs.turn + 90) % 360 }); tracker.drop(); } });

    this.root = el('dialog', { className: 'settings' },
      el('header', {}, el('h1', { textContent: 'Settings' }), el('button', { type: 'button', className: 'done', textContent: 'Done', onclick: () => this.hide() })),
      el('div', { className: 'cols' },
        el('section', {}, this.view, this.status),
        el('section', {},
          el('h2', { textContent: 'Camera' }), this.cams, el('p', { className: 'hint', textContent: 'Plug in a webcam and it is used straight away.' }),
          el('h2', { textContent: 'Phone or network camera' }), form, this.message,
          el('p', { className: 'hint', textContent: 'On a phone, install a camera app such as IP Webcam or DroidCam, join the same Wi-Fi, and type the address it shows.' }),
          el('h2', { textContent: 'Picture' }), row('Mirror, like a selfie', this.mirror), row('Rotate', turn), row('Zoom in', this.zoom, this.zoomText), row('Sharper picture, for distant players', this.sharp),
          el('h2', { textContent: 'Play' }), row('Hand movement needed', this.travel, this.travelText), row('Sound', this.sound))));
    this.root.addEventListener('close', () => { this.open = false; document.body.classList.remove('setup'); });
    this.root.addEventListener('keydown', (e) => e.stopPropagation()); // game shortcuts must not fire while typing here
    document.body.append(this.root);
    this.gear = el('button', { type: 'button', className: 'gear', textContent: 'Settings', onclick: () => this.show() }); document.body.append(this.gear);
    let hide; addEventListener('pointermove', () => { document.body.classList.add('mouse'); clearTimeout(hide); hide = setTimeout(() => document.body.classList.remove('mouse'), 2500); });
    tracker.onCameras = () => { if (this.open) this.list(); };
  }

  show(message = '') { if (this.open) return; this.open = true; document.body.classList.add('setup'); this.message.textContent = message; this.root.showModal(); this.list(); this.draw(); }
  hide() { this.root.close(); }

  sync() {
    const { prefs } = this.tracker.camera, t = HandTrack.travel;
    this.mirror.checked = prefs.mirror; this.sharp.checked = prefs.sharp; this.zoom.value = prefs.zoom; this.travel.value = t; this.sound.checked = !this.audio.muted;
    this.zoomText.textContent = `${prefs.zoom.toFixed(1)}×`; this.travelText.textContent = t < 4.6 ? 'Small' : t < 6.2 ? 'Medium' : 'Large';
    this.sharp.disabled = this.tracker.camera.net;
  }

  async list() {
    const cam = this.tracker.camera, all = await cam.list().catch(() => []);
    this.cams.replaceChildren(...all.map((c) => {
      const on = cam.source && c.kind === cam.source.kind && c.id === cam.source.id;
      const b = el('button', { type: 'button', className: 'cam', textContent: c.name, onclick: () => this.pick(c) }); b.setAttribute('aria-pressed', String(!!on));
      const line = el('div', { className: 'line' }, b);
      if (c.kind === 'net') line.append(el('button', { type: 'button', className: 'forget', textContent: 'Remove', onclick: () => { cam.forget(c.id); this.list(); } }));
      return line;
    }));
    if (!all.length) this.cams.append(el('p', { className: 'hint', textContent: 'No webcam found. Plug one in, or connect a phone below.' }));
    this.sync();
  }

  async pick(source) {
    const turn = this.turn = (this.turn || 0) + 1, latest = () => turn === this.turn;
    this.message.textContent = `Connecting to ${source.name}`; this.root.classList.add('busy');
    try { await this.tracker.use(source); if (latest()) this.message.textContent = ''; return true; } catch (e) {
      if (e.name === 'AbortError' || !latest()) return false; // a newer choice replaced this one
      this.message.textContent = { NotAllowedError: 'The browser is not allowed to use the camera. Allow it for this page, then try again.', NotReadableError: 'Another app is using that camera. Close it, then try again.', NotFoundError: 'That camera is not connected.' }[e.name] || e.message;
      return false;
    } finally { if (latest()) { this.root.classList.remove('busy'); this.list(); } }
  }

  draw() {
    if (!this.open) return;
    setTimeout(() => requestAnimationFrame(() => this.draw()), 45);
    const tr = this.tracker, cam = tr.camera, c = this.view.getContext('2d'), W = 560, H = 420, pic = cam.picture(), h = tr.player && performance.now() / 1000 - tr.player.tSeen < 0.45 ? tr.player : null;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    if (pic) {
      const a = cam.aspect, k = Math.min(H, W / a), ox = (W - a * k) / 2, oy = (H - k) / 2;
      c.save(); if (cam.prefs.mirror) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(pic, ox, oy, a * k, k); c.restore();
      if (h) {
        c.strokeStyle = '#c9f04d'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath();
        for (const [i, j] of BONES) { c.moveTo(ox + h.points[i].x * k, oy + h.points[i].y * k); c.lineTo(ox + h.points[j].x * k, oy + h.points[j].y * k); } c.stroke();
        const b = h.box; c.lineWidth = 2; c.setLineDash([8, 8]); c.strokeRect(ox + (b.cx - b.w / 2) * k, oy + (b.cy - b.h / 2) * k, b.w * k, b.h * k); c.setLineDash([]);
      }
    }
    const s = tr.stats, dark = s.light < 0.16, slow = s.ms > 90;
    this.status.textContent = !pic ? 'No picture yet.' : dark ? 'Too dark. Add light in front of the player.' : !h ? 'Raise a hand to test. A green outline means it works.' : h.size < 0.08 ? 'Hand found, but far away. Move closer or zoom in.' : slow ? `Hand found. Tracking is slow (${s.ms.toFixed(0)} ms): close other apps.` : `Hand found. ${s.fps.toFixed(0)} readings a second. The dashed box reaches the whole screen.`;
  }
}
