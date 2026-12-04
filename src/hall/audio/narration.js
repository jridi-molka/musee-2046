/**
 * Voice narration with a provider architecture.
 *
 *  BrowserSpeechProvider  — Web Speech API (works offline, no key). Default.
 *  RemoteTTSProvider      — calls YOUR backend endpoint, which talks to an AI
 *                           TTS vendor with a server-side key. The frontend
 *                           never sees a key. Enable via window.HUMANITY_TTS_ENDPOINT.
 *  CaptionOnlyProvider    — fallback when no speech is available: captions are
 *                           shown at reading pace so the experience still works.
 *
 * A narration script is a list of segments [{ step, text }]. The narrator
 * plays them in order, splits each into sentences for captions and reports
 * progress, so the 3D panel can follow the voice (onSegment → panel step).
 */

const splitSentences = (t) => t.match(/[^.!?…]+[.!?…]*["»]?\s*/g)?.map((s) => s.trim()).filter(Boolean) || [t];

class BrowserSpeechProvider {
  constructor() { this.name = 'Synthèse vocale du navigateur'; this.synth = window.speechSynthesis; this.voice = null; this._pickVoice(); }
  static available() { return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }
  _pickVoice() {
    const pick = () => {
      const vs = this.synth.getVoices();
      const fr = vs.filter((v) => /^fr/i.test(v.lang));
      this.voice = fr.find((v) => /natural|neural|google|amélie|thomas|audrey|denise|henri/i.test(v.name)) || fr[0] || null;
    };
    pick(); this.synth.addEventListener?.('voiceschanged', pick);
  }
  speak(text, { onBoundary, onEnd, onError, rate = 0.98 }) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; if (this.voice) u.voice = this.voice; u.rate = rate; u.pitch = 1;
    u.onboundary = (e) => onBoundary?.(e.charIndex / text.length);
    u.onend = () => onEnd?.();
    u.onerror = (e) => (e.error === 'interrupted' || e.error === 'canceled' ? null : onError?.(e));
    this.synth.speak(u);
  }
  pause() { this.synth.pause(); }
  resume() { this.synth.resume(); }
  cancel() { this.synth.cancel(); }
}

class RemoteTTSProvider {
  /** endpoint: POST { text, lang } → audio/mpeg. Key stays on the server. */
  constructor(endpoint) { this.name = 'Voix IA (serveur)'; this.endpoint = endpoint; this.audio = new Audio(); }
  async speak(text, { onBoundary, onEnd, onError }) {
    try {
      const res = await fetch(this.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: 'fr-FR' }) });
      if (!res.ok) throw new Error('TTS ' + res.status);
      const url = URL.createObjectURL(await res.blob());
      this.audio.src = url;
      this.audio.ontimeupdate = () => this.audio.duration && onBoundary?.(this.audio.currentTime / this.audio.duration);
      this.audio.onended = () => { URL.revokeObjectURL(url); onEnd?.(); };
      await this.audio.play();
    } catch (e) { onError?.(e); }
  }
  pause() { this.audio.pause(); }
  resume() { this.audio.play(); }
  cancel() { this.audio.pause(); this.audio.removeAttribute('src'); }
}

class CaptionOnlyProvider {
  constructor() { this.name = 'Sous-titres uniquement (aucune voix disponible)'; this.timer = null; this.paused = false; }
  speak(text, { onBoundary, onEnd }) {
    const total = Math.max(1500, text.split(/\s+/).length * 330); // ~180 words/min
    let elapsed = 0; const stepMs = 100;
    this.timer = setInterval(() => {
      if (this.paused) return;
      elapsed += stepMs; onBoundary?.(Math.min(1, elapsed / total));
      if (elapsed >= total) { clearInterval(this.timer); this.timer = null; onEnd?.(); }
    }, stepMs);
  }
  pause() { this.paused = true; }
  resume() { this.paused = false; }
  cancel() { clearInterval(this.timer); this.timer = null; this.paused = false; }
}

export class Narrator {
  constructor() {
    const endpoint = window.HUMANITY_TTS_ENDPOINT;
    this.provider = endpoint ? new RemoteTTSProvider(endpoint)
      : BrowserSpeechProvider.available() ? new BrowserSpeechProvider() : new CaptionOnlyProvider();
    this.state = 'idle'; // idle | playing | paused
    this.segments = []; this.seg = 0; this.sentence = 0; this.sentences = [];
    this.listeners = {};
    this.token = 0;
    this.rate = 1;
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  emit(evt, ...a) { (this.listeners[evt] || []).forEach((f) => f(...a)); }

  /** segments: [{ step, text }]; startAt: segment index */
  play(segments, startAt = 0) {
    this.stop(true);
    this.segments = segments; this.seg = startAt;
    this._flat = segments.map((s) => splitSentences(s.text));
    this._total = this._flat.reduce((n, a) => n + a.length, 0);
    this.state = 'playing'; this.emit('state', this.state);
    this._playSegment(++this.token);
  }

  _done() { let n = 0; for (let i = 0; i < this.seg; i++) n += this._flat[i].length; return n + this.sentence; }

  _playSegment(token) {
    if (token !== this.token) return;
    if (this.seg >= this.segments.length) { this.state = 'idle'; this.emit('progress', 1); this.emit('caption', ''); this.emit('state', 'ended'); return; }
    this.sentences = this._flat[this.seg]; this.sentence = 0;
    this.emit('segment', this.segments[this.seg].step, this.seg);
    this._playSentence(token);
  }

  _playSentence(token) {
    if (token !== this.token) return;
    if (this.sentence >= this.sentences.length) { this.seg++; this._playSegment(token); return; }
    const text = this.sentences[this.sentence];
    this.emit('caption', text);
    this.provider.speak(text, {
      rate: this.rate,
      onBoundary: (f) => token === this.token && this.emit('progress', (this._done() + f) / this._total),
      onEnd: () => { if (token !== this.token) return; this.sentence++; this.emit('progress', this._done() / this._total); this._playSentence(token); },
      onError: (e) => { console.warn('[narration]', e); if (!(this.provider instanceof CaptionOnlyProvider)) { this.provider = new CaptionOnlyProvider(); this.emit('provider', this.provider.name); this._playSentence(token); } },
    });
  }

  pause() { if (this.state !== 'playing') return; this.provider.pause(); this.state = 'paused'; this.emit('state', this.state); }
  resume() { if (this.state !== 'paused') return; this.provider.resume(); this.state = 'playing'; this.emit('state', this.state); }
  stop(silent = false) {
    this.token++;
    this.provider.cancel();
    if (this.state !== 'idle' || !silent) { this.state = 'idle'; this.emit('caption', ''); this.emit('progress', 0); this.emit('state', 'idle'); }
  }
  get providerName() { return this.provider.name; }
}
