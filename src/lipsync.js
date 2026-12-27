// Turns a spoken recording into mouth shapes, 100 frames a second, before it plays.
// Knowing the whole phrase in advance means the mouth can lead the sound slightly, as mouths do.
export const FPS = 100;
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, h = len >> 1;
    for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export function analyze(x, rate) {
  const N = 512, hop = rate / FPS, n = Math.max(1, Math.ceil(x.length / hop)), out = { n, seconds: x.length / rate, open: new Float32Array(n), round: new Float32Array(n), wide: new Float32Array(n), loud: new Float32Array(n), accent: new Float32Array(n), pauses: [] };
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), hz = rate / N, db = new Float32Array(n), bands = [];
  for (let f = 0; f < n; f++) {
    const re = new Float64Array(N), im = new Float64Array(N), o = Math.round(f * hop) - N / 2; let e = 0;
    for (let i = 0; i < N; i++) { const v = (x[o + i] || 0); re[i] = v * win[i]; e += re[i] * re[i]; }
    fft(re, im); const band = (a, b) => { let s = 0; for (let k = Math.ceil(a / hz); k < b / hz && k < N / 2; k++) s += re[k] * re[k] + im[k] * im[k]; return s + 1e-9; };
    db[f] = 10 * Math.log10(e / N + 1e-10); bands.push([band(120, 420), band(420, 1050), band(1050, 1700), band(1700, 3200), band(3800, 9000)]);
  }
  const top = Float32Array.from(db).sort()[Math.floor(n * 0.95)];
  for (let f = 0; f < n; f++) {
    const [low, f1, mid, f2, hiss] = bands[f], voiced = low + f1 + mid + f2, L = clamp01((db[f] - top + 30) / 30); out.loud[f] = L;
    const fric = clamp01((hiss / voiced - 0.35) * 1.6), openness = clamp01(f1 / (low + f1) * 1.25 - 0.12);
    out.open[f] = L * L * (0.22 + 0.9 * openness) * (1 - 0.8 * fric);
    out.round[f] = L * clamp01(1.05 - (mid + f2 * 2.2) / (low + f1) * 7) * (1 - fric);
    out.wide[f] = L * clamp01(f2 / (f1 + mid) * 1.5 - 0.15) * (1 - 0.4 * fric);
  }
  const smooth = (a, r) => { const b = a.slice(); for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const k = i + j; if (k < 0 || k >= n) continue; const q = r + 1 - Math.abs(j); s += b[k] * q; w += q; } a[i] = s / w; } };
  smooth(out.open, 3); smooth(out.round, 6); smooth(out.wide, 5);
  // Accents: loudness peaks that stand above the surrounding second. They drive brows and nods.
  const slow = out.loud.slice(); smooth(slow, 45); const fast = out.loud.slice(); smooth(fast, 6);
  let last = -99; for (let f = 2; f < n - 2; f++) if (fast[f] > fast[f - 1] && fast[f] >= fast[f + 1] && fast[f] > slow[f] + 0.16 && f - last > 45) { last = f; for (let j = -12; j < 34; j++) if (f + j >= 0 && f + j < n) out.accent[f + j] = Math.max(out.accent[f + j], Math.exp(-((j - 4) ** 2) / (j < 4 ? 40 : 150))); }
  for (let f = 0, s = -1; f < n; f++) { if (out.loud[f] < 0.08) { if (s < 0) s = f; } else { if (s > 0 && f - s > 16) out.pauses.push(s / FPS); s = -1; } }
  return out;
}
export function sample(track, sec) { const f = sec * FPS, i = Math.floor(f), t = f - i; if (i < 0 || i >= track.n) return { open: 0, round: 0, wide: 0, loud: 0, accent: 0 }; const j = Math.min(track.n - 1, i + 1), g = (a) => a[i] + (a[j] - a[i]) * t; return { open: g(track.open), round: g(track.round), wide: g(track.wide), loud: g(track.loud), accent: g(track.accent) }; }

/** Rough mouth track from spelling, for browser voices whose audio can't be read. */
export function fromText(text, wps = 2.6) {
  const V = { a: [0.8, 0, 0.2], e: [0.5, 0, 0.7], i: [0.4, 0, 0.8], o: [0.65, 0.9, 0], u: [0.35, 1, 0], y: [0.35, 0, 0.7] }, shut = 'mbpfv', ev = [];
  for (const w of text.toLowerCase().split(/\s+/)) { for (const c of w.replace(/(.)\1/g, '$1')) { if (V[c]) ev.push([0.11, ...V[c]]); else if (shut.includes(c)) ev.push([0.07, 0, 0, 0]); else if (/[.,!?;:]/.test(c)) ev.push([0.28, 0, 0, 0]); else if (/[a-z]/.test(c)) ev.push([0.05, 0.2, c === 'w' ? 0.8 : 0, 0.2]); } ev.push([0.04, 0.12, 0, 0]); }
  const k = (text.trim().split(/\s+/).length / wps) / Math.max(0.1, ev.reduce((s, e) => s + e[0], 0)), n = Math.max(1, Math.ceil(ev.reduce((s, e) => s + e[0] * k, 0) * FPS));
  const T = { n, seconds: n / FPS, open: new Float32Array(n), round: new Float32Array(n), wide: new Float32Array(n), loud: new Float32Array(n), accent: new Float32Array(n), pauses: [] };
  let t = 0; for (const [d, o, r, w] of ev) { if (d > 0.2) T.pauses.push(t); for (let f = Math.floor(t * FPS); f < (t + d * k) * FPS && f < n; f++) { T.open[f] = o; T.round[f] = r; T.wide[f] = w; T.loud[f] = o ? 0.7 : 0.1; } t += d * k; }
  for (const key of ['open', 'round', 'wide']) { const b = T[key].slice(); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = -4; j <= 4; j++) if (b[i + j] !== undefined) { s += b[i + j]; c++; } T[key][i] = s / c; } }
  return T;
}
