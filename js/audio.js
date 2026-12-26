// Tiny WebAudio synth: blaster, boing, siren, engine, pickups. No audio files needed.
export class Sfx {
  constructor() { this.on = true; this.ctx = null; this.engine = null; this.siren = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination); } catch (e) { this.ctx = null; }
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.5 : 0; }
  tone(type, f0, f1, dur, vol = 0.3, delay = 0) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime + delay; const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol = 0.2, freq = 1200) {
    if (!this.ctx || !this.on) return; const n = this.ctx.sampleRate * dur | 0; const b = this.ctx.createBuffer(1, n, this.ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource(); s.buffer = b; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; const g = this.ctx.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  pew() { this.tone('square', 900, 260, 0.12, 0.12); this.noise(0.06, 0.08, 3000); }
  boing() { this.tone('sine', 300, 900, 0.18, 0.25); this.tone('sine', 900, 400, 0.2, 0.15, 0.12); }
  thud(v = 1) { this.noise(0.25, 0.35 * Math.min(1, v), 500); this.tone('sine', 120, 50, 0.25, 0.3 * Math.min(1, v)); }
  click() { this.tone('square', 1400, 1200, 0.04, 0.1); }
  reload() { this.tone('square', 500, 700, 0.06, 0.1); this.tone('square', 700, 1000, 0.06, 0.1, 0.5); }
  pickup() { this.tone('triangle', 660, 1320, 0.15, 0.2); this.tone('triangle', 990, 1760, 0.15, 0.15, 0.08); }
  star() { this.tone('sawtooth', 220, 440, 0.25, 0.15); }
  door() { this.tone('square', 180, 120, 0.08, 0.15); this.noise(0.08, 0.1, 800); }
  busted() { [523, 415, 330, 262].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.3, 0.25, i * 0.22)); }
  escape() { [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.2, i * 0.12)); }
  horn(type) { if (this._hornT && performance.now() - this._hornT < 350) return; this._hornT = performance.now(); if (type === 'auto') { this.tone('square', 520, 500, 0.12, 0.12); this.tone('square', 520, 500, 0.12, 0.12, 0.16); } else if (type === 'bike') this.tone('square', 640, 620, 0.25, 0.1); else { this.tone('sawtooth', 420, 410, 0.35, 0.09); this.tone('sawtooth', 520, 510, 0.35, 0.07); } }
  setEngine(active, speed, max) {
    if (!this.ctx) return;
    if (!this.engine) { const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o.start(); o2.start(); this.engine = { o, o2, g }; }
    const r = Math.min(1, Math.abs(speed) / max); const f = 50 + r * 120 + (r * 4 % 1) * 20;
    this.engine.o.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.05); this.engine.o2.frequency.setTargetAtTime(f * 0.5, this.ctx.currentTime, 0.05);
    this.engine.g.gain.setTargetAtTime(active && this.on ? 0.05 + r * 0.05 : 0, this.ctx.currentTime, 0.1);
  }
  setSiren(on, dist = 50) {
    if (!this.ctx) return;
    if (!this.siren) { const o = this.ctx.createOscillator(), l = this.ctx.createOscillator(), lg = this.ctx.createGain(), g = this.ctx.createGain(); o.type = 'triangle'; o.frequency.value = 700; l.frequency.value = 1.6; lg.gain.value = 180; l.connect(lg); lg.connect(o.frequency); o.connect(g); g.connect(this.master); g.gain.value = 0; o.start(); l.start(); this.siren = { g }; }
    const v = on && this.on ? Math.max(0, 0.07 * (1 - dist / 140)) : 0; this.siren.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2);
  }
}
