/**
 * Sound design, fully synthesised with the Web Audio API (no audio files to
 * load or licence). Nothing plays until `start()` is called from a user
 * gesture, as required by browsers and by the brief.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null; this.master = null; this.muted = false; this.started = false;
    this.volume = 0.7;
  }

  start() {
    if (this.started) { this.ctx?.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    this.started = true;
    this._ambient();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.1);
  }

  _noiseBuffer() {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  _ambient() {
    const c = this.ctx;
    this.amb = c.createGain(); this.amb.gain.value = 0.0; this.amb.connect(this.master);
    this.ambFilter = c.createBiquadFilter(); this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 420; this.ambFilter.Q.value = 2;
    this.ambFilter.connect(this.amb);
    this.drones = [55, 82.4, 110.2, 164.8].map((f, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 1.5) * 6;
      const g = c.createGain(); g.gain.value = i === 0 ? 0.32 : 0.12;
      o.connect(g); g.connect(this.ambFilter); o.start(); return o;
    });
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 180;
    lfo.connect(lg); lg.connect(this.ambFilter.frequency); lfo.start();
    // airy noise bed
    const n = c.createBufferSource(); n.buffer = this._noiseBuffer(); n.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.6;
    const ng = c.createGain(); ng.gain.value = 0.035;
    n.connect(nf); nf.connect(ng); ng.connect(this.amb); n.start();
    this.amb.gain.setTargetAtTime(0.22, c.currentTime, 2.5);
  }

  /** Tints the ambient bed per world (brightness 0..1). */
  setMood(brightness = 0.5, pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ambFilter.frequency.setTargetAtTime(250 + brightness * 700, t, 1.5);
    this.drones.forEach((o, i) => o.frequency.setTargetAtTime([55, 82.4, 110.2, 164.8][i] * pitch, t, 2));
  }

  duck(on) { if (this.amb) this.amb.gain.setTargetAtTime(on ? 0.07 : 0.22, this.ctx.currentTime, 0.4); }

  _tone(freq, dur = 0.25, type = 'sine', vol = 0.15, glideTo) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  hover() { const now = performance.now(); if (now - (this._lh || 0) < 120) return; this._lh = now; this._tone(1320, 0.12, 'sine', 0.04); }
  tick() { this._tone(880, 0.09, 'triangle', 0.05); }
  select() { this._tone(660, 0.35, 'sine', 0.1); setTimeout(() => this._tone(990, 0.5, 'sine', 0.08), 70); }

  whoosh(dur = 2.2, up = true) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = this._noiseBuffer();
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(up ? 200 : 2400, t); f.frequency.exponentialRampToValueAtTime(up ? 3200 : 180, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + dur + 0.1);
    this._tone(80, dur, 'sawtooth', 0.06, up ? 220 : 60);
  }

  portalSurge() { this.whoosh(1.6, true); this._tone(220, 1.8, 'sine', 0.12, 880); }
}
