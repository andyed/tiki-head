// Speech. The dev server speaks through macOS `say` and returns a WAV; here it is slowed to sound
// like something the size of a tree and rung through a hollow log. Away from that server the
// browser's own voices take over, without the log.
import { analyze, fromText, sample } from './lipsync.js';
const RATE = 0.8; // playback speed: lowers pitch and lengthens the vocal tract together
const LIKED = ['Daniel', 'Ralph', 'Fred', 'Rocko', 'Grandpa', 'Google UK English Male', 'Microsoft Guy', 'Microsoft David'];
/** English voices, suitable ones first. On-device voices win when there are any: remote ones send the text away. */
export function rank(all) {
  const en = all.filter((v) => /^en/i.test(v.lang)), near = en.filter((v) => v.localService), score = (n) => { const i = LIKED.findIndex((l) => n.startsWith(l)); return i < 0 ? LIKED.length : i; };
  return [...new Set((near.length ? near : en).map((v) => v.name))].sort((a, b) => score(a) - score(b));
}
export class Voice {
  constructor(on = {}) { this.on = on; this.track = null; this.local = null; this.voices = []; this.id = 0; }
  async init() {
    try { const r = await fetch('/api/voices'); if (!r.ok) throw 0; this.voices = await r.json(); this.local = true; }
    catch { this.local = false; const get = () => rank(globalThis.speechSynthesis?.getVoices() ?? []); this.voices = get();
      if (!this.voices.length && globalThis.speechSynthesis) await new Promise((ok) => { const done = () => { this.voices = get(); ok(); }; speechSynthesis.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500); }); }
    return this.voices;
  }
  get speaking() { return !!this.track; }
  stop() { this.id++; try { this.src?.stop(); } catch { /* already ended */ } globalThis.speechSynthesis?.cancel(); if (this.track) { this.track = null; this.on.end?.(); } }
  async speak(text, voice) {
    this.stop(); const id = this.id; text = text.trim(); if (!text) return;
    if (this.local) {
      const ctx = this.ctx ??= new AudioContext(); if (ctx.state === 'suspended') await ctx.resume();
      const r = await fetch('/api/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, voice }) });
      if (!r.ok) throw new Error((await r.text()) || 'The voice server did not answer.');
      const buf = await ctx.decodeAudioData(await r.arrayBuffer()); if (id !== this.id) return;
      const src = this.src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = RATE; src.connect(this.log());
      this.start(analyze(buf.getChannelData(0), buf.sampleRate)); const t0 = ctx.currentTime + 0.03; src.start(t0);
      this.clock = () => (ctx.currentTime - t0 - (ctx.outputLatency || 0)) * RATE; src.onended = () => { if (id === this.id) this.stop(); };
    } else {
      if (!globalThis.speechSynthesis) throw new Error('This browser has no speech voices.');
      const u = new SpeechSynthesisUtterance(text); u.voice = speechSynthesis.getVoices().find((v) => v.name === voice) ?? null; u.pitch = 0.3; u.rate = 0.85;
      const track = fromText(text); let base = 0, at = performance.now(); const now = () => base + (performance.now() - at) / 1000;
      u.onstart = () => { if (id !== this.id) return; at = performance.now(); this.start(track); this.clock = now; };
      u.onboundary = (e) => { base = track.seconds * e.charIndex / text.length; at = performance.now(); }; // re-align at each word
      u.onend = () => { if (id === this.id) this.stop(); }; u.onerror = (e) => { if (id === this.id && e.error !== 'canceled' && e.error !== 'interrupted') this.on.error?.('The browser voice stopped: ' + e.error); if (id === this.id) this.stop(); };
      speechSynthesis.speak(u);
    }
  }
  start(track) { this.track = track; this.nextPause = 0; this.on.start?.(track); }
  mouth() {
    if (!this.track) return null; const t = this.clock(), p = this.track.pauses;
    while (this.nextPause < p.length && t > p[this.nextPause]) { this.nextPause++; this.on.pause?.(); }
    return sample(this.track, t + 0.05);
  }
  log() { // resonances of a hollow trunk, a little drive, a short woody tail
    if (this.input) return this.input; const c = this.ctx, input = this.input = c.createGain(), out = c.createDynamicsCompressor(); let n = input;
    const eq = (type, f, g, Q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = Q; n.connect(b); n = b; };
    eq('highpass', 45, 0, 0.7); eq('peaking', 105, 6, 1.2); eq('peaking', 230, 3.5, 2.2); eq('peaking', 480, -2.5, 1); eq('peaking', 2300, 3, 0.8); eq('highshelf', 6000, -5, 0.7);
    const len = Math.floor(c.sampleRate * 0.55), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / c.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * 0.18; let v = lp * Math.exp(-t * 11); for (const [f, k, a] of [[118, 16, 0.12], [247, 22, 0.08], [391, 30, 0.05]]) v += Math.sin(6.283 * f * t + ch) * Math.exp(-t * k) * a; d[i] = v; } }
    const conv = c.createConvolver(); conv.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.34; const dry = c.createGain(); dry.gain.value = 0.95;
    n.connect(dry).connect(out); n.connect(conv).connect(wet).connect(out); const master = c.createGain(); master.gain.value = 1.15; out.connect(master).connect(c.destination);
    this.tap = c.createAnalyser(); master.connect(this.tap); return input;
  }
}
