// Drives the real page: types, clicks Speak, and records mouth, eyes, sound level and frame rate.
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || new URL('../../flint3d/package.json', import.meta.url))('playwright');
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 860 } }), bad = [];
p.on('console', (m) => { if (/error|warn/.test(m.type())) bad.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => bad.push(e.message));
await p.goto((process.env.URL || 'http://127.0.0.1:5198/')); await p.waitForSelector('body[data-ready]', { timeout: 40000 }); await p.waitForFunction(() => document.getElementById('voice').options.length > 0);
await p.evaluate(() => { const L = window.log = [], t = window.tiki; let last = performance.now(); const buf = new Float32Array(1024);
  const f = () => { const n = performance.now(); let r = 0; if (t.voice.tap) { t.voice.tap.getFloatTimeDomainData(buf.length === t.voice.tap.fftSize ? buf : (window.b2 ??= new Float32Array(t.voice.tap.fftSize))); for (const v of window.b2 ?? buf) r += v * v; r = Math.sqrt(r / (window.b2 ?? buf).length); }
    L.push({ dt: n - last, on: t.voice.speaking, jaw: t.mouth.jaw, rms: r, blink: t.state?.blink, yaw: t.state?.yaw, brow: t.state?.brow }); last = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
await p.waitForTimeout(1500); await p.mouse.move(950, 300, { steps: 12 }); await p.waitForTimeout(700); await p.screenshot({ path: 'shots/live-cursor.png' });
await p.click('#go'); await p.waitForFunction(() => window.tiki.voice.speaking, null, { timeout: 15000 });
for (let i = 0; i < 4; i++) { await p.waitForTimeout(550); await p.screenshot({ path: `shots/${process.env.PHONE ? 'phone' : 'live'}-${i}.png` }); }
await p.waitForFunction(() => !window.tiki.voice.speaking, null, { timeout: 20000 }); await p.waitForTimeout(900);
const L = await p.evaluate(() => window.log), S = L.filter((x) => x.on), peak = Math.max(...S.map((x) => x.rms));
const corr = (a, c) => { const m = (v) => v.reduce((s, x) => s + x, 0) / v.length, A = m(a), C = m(c); let u = 0, x = 0, y = 0; a.forEach((v, i) => { u += (v - A) * (c[i] - C); x += (v - A) ** 2; y += (c[i] - C) ** 2; }); return u / Math.sqrt(x * y); };
const lag = (k) => corr(S.slice(20, -20).map((x) => x.jaw), S.slice(20, -20).map((_, i) => S[i + 20 + k].rms)), best = Array.from({ length: 31 }, (_, i) => i - 15).sort((a, c) => lag(c) - lag(a))[0];
const dts = L.slice(30).map((x) => x.dt).sort((a, c) => a - c);
console.log(JSON.stringify({ spokenSeconds: +(S.reduce((s, x) => s + x.dt, 0) / 1000).toFixed(2), soundPeak: +peak.toFixed(3), jawRange: [Math.min(...S.map((x) => x.jaw)), Math.max(...S.map((x) => x.jaw))].map((v) => +v.toFixed(3)), jawVsSound: +corr(S.map((x) => x.jaw), S.map((x) => x.rms)).toFixed(2), bestLagFrames: best, corrAtBest: +lag(best).toFixed(2), blinksSeen: L.filter((x, i) => i && x.blink > 0.5 && L[i - 1].blink <= 0.5).length, restJaw: +L.at(-1).jaw.toFixed(3), medianMs: +dts[dts.length >> 1].toFixed(1), p95Ms: +dts[Math.floor(dts.length * 0.95)].toFixed(1), button: await p.textContent('#go'), errors: bad }, null, 1));
await b.close();
