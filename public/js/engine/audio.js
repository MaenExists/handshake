// All sound is synthesised, so there are no audio files to load.
const SFX = {
  hover: [['square', 880, 880, 0.03, 0.03]],
  select: [['square', 440, 880, 0.09, 0.1], ['square', 880, 1320, 0.1, 0.08, 0.07]],
  link: [['sawtooth', 110, 880, 0.35, 0.09], ['square', 880, 880, 0.08, 0.09, 0.35], ['square', 1320, 1320, 0.2, 0.09, 0.44]],
  jump: [['square', 220, 620, 0.16, 0.08]],
  duck: [['triangle', 300, 120, 0.14, 0.16]],
  flap: [['triangle', 340, 560, 0.09, 0.2]],
  coin: [['square', 988, 988, 0.05, 0.06], ['square', 1319, 1319, 0.13, 0.06, 0.05]],
  slice: [['noise', 3000, 900, 0.1, 0.2], ['sawtooth', 900, 240, 0.09, 0.06]],
  shot: [['square', 1200, 300, 0.06, 0.025]],
  boom: [['noise', 900, 80, 0.35, 0.35], ['triangle', 160, 40, 0.3, 0.3]],
  hurt: [['sawtooth', 240, 60, 0.35, 0.2], ['noise', 1200, 200, 0.25, 0.2]],
  bounce: [['square', 330, 330, 0.05, 0.08]],
  tick: [['square', 520, 520, 0.07, 0.1]],
  go: [['square', 1040, 1040, 0.28, 0.1]],
  win: [['square', 523, 523, 0.1, 0.09], ['square', 659, 659, 0.1, 0.09, 0.1], ['square', 784, 784, 0.1, 0.09, 0.2], ['square', 1047, 1047, 0.3, 0.09, 0.3]],
  over: [['triangle', 392, 370, 0.18, 0.25], ['triangle', 311, 294, 0.18, 0.25, 0.18], ['triangle', 233, 110, 0.55, 0.28, 0.36]],
};
const RIFFS = [[0, 0, 12, 0, 3, 0, 10, 7], [0, 7, 0, 10, 0, 12, 7, 3], [0, 0, 7, 0, 12, 10, 7, 5]];

export class Audio {
  constructor() { this.muted = localStorage.getItem('handshake.mute') === '1'; this.last = {}; }
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = this.ctx.createDynamicsCompressor();
      this.vol = this.ctx.createGain();
      this.vol.gain.value = this.muted ? 0 : 0.8;
      this.vol.connect(this.out).connect(this.ctx.destination);
      const n = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  toggle() {
    this.muted = !this.muted;
    localStorage.setItem('handshake.mute', this.muted ? '1' : '0');
    if (this.vol) this.vol.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }
  tone([type, f0, f1, len, gain, delay = 0], at = this.ctx.currentTime) {
    const t = at + delay, amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(0.0008, t + len);
    amp.connect(this.vol);
    let src;
    if (type === 'noise') {
      src = this.ctx.createBufferSource(); src.buffer = this.noise;
      const lp = this.ctx.createBiquadFilter();
      lp.frequency.setValueAtTime(f0, t); lp.frequency.exponentialRampToValueAtTime(f1, t + len);
      src.connect(lp).connect(amp);
    } else {
      src = this.ctx.createOscillator(); src.type = type;
      src.frequency.setValueAtTime(f0, t); src.frequency.exponentialRampToValueAtTime(f1, t + len);
      src.connect(amp);
    }
    src.start(t); src.stop(t + len + 0.02);
  }
  play(name) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] || 0) < 0.04) return;
    this.last[name] = now;
    for (const v of SFX[name]) this.tone(v, now);
  }
  /** A quiet bass riff that speeds up with the game. Call every frame while playing. */
  music(on, tempo = 1, seed = 0) {
    if (!on || !this.ctx || this.muted || this.ctx.state !== 'running') { this.beatAt = 0; return; }
    const now = this.ctx.currentTime;
    if (!this.beatAt || this.beatAt < now - 0.3) { this.beatAt = now + 0.05; this.beat = 0; }
    while (this.beatAt < now + 0.12) {
      const b = this.beat++, riff = RIFFS[seed % RIFFS.length], root = [55, 55, 65.4, 49][(b >> 4) % 4];
      const f = root * Math.pow(2, riff[b % 8] / 12);
      this.tone(['sawtooth', f, f, 0.13, 0.055], this.beatAt);
      if (b % 4 === 0) this.tone(['triangle', 120, 40, 0.12, 0.22], this.beatAt);
      if (b % 4 === 2) this.tone(['noise', 6000, 3000, 0.03, 0.05], this.beatAt);
      this.beatAt += 0.145 / tempo;
    }
  }
}
