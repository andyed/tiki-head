// Renders fixed poses to shots/ through the running dev server. Usage: node scripts/shots.mjs [name ...]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || new URL('../../flint3d/package.json', import.meta.url))('playwright');
const url = process.env.URL || 'http://127.0.0.1:5198/?still'; mkdirSync('shots', { recursive: true });
const F = { yaw: -0.64, pitch: -0.1, head: { yaw: 0, pitch: 0, roll: 0 }, blink: 0, pupil: 0.137, upper: 0.095, lower: 0.095, tilt: 0, brow: 0, frown: 0, squint: 0 };
const EYE = [[-1.35, 0.35, 2.7], [-0.55, 0.5, 0.8]];
const POSES = { photo: { f: F }, front: { f: { ...F, yaw: 0 }, cam: [[0, 0, 5.6], [0, 0, 0]] }, eye: { f: F, cam: EYE }, half: { f: { ...F, blink: 0.5 }, cam: EYE }, shut: { f: { ...F, blink: 1 }, cam: EYE },
  startled: { f: { ...F, upper: 0.25, lower: 0.125, brow: 1, frown: -0.6, pupil: 0.1 } }, fierce: { f: { ...F, upper: 0.15, lower: 0.085, tilt: 0.09, brow: -0.7, frown: 1, squint: 0.55, pupil: 0.105 } },
  left: { f: { ...F, yaw: -1.3 }, cam: EYE }, right: { f: { ...F, yaw: 0.35 }, cam: EYE }, closed: { f: F, mouth: { jaw: -0.18, round: 0, wide: 0 } }, open: { f: F, mouth: { jaw: 0.16, round: 0, wide: 0.5 } }, round: { f: F, mouth: { jaw: -0.05, round: 1, wide: 0 } } };
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(POSES);
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 900 } });
p.on('console', (m) => { if (/error|warn/.test(m.type())) console.log(m.type(), m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.goto(url); await p.waitForSelector('body[data-ready]', { timeout: 40000 }); await p.addStyleTag({ content: 'form{display:none!important}' }); await p.evaluate(() => new Promise((r) => { dispatchEvent(new Event('resize')); requestAnimationFrame(r); }));
for (const n of names) { const { f, cam, mouth } = POSES[n]; await p.evaluate(([f, cam, mouth]) => { const t = window.tiki; t.camera.position.copy(t.view); t.orbit.target.copy(t.look); if (cam) { t.orbit.minDistance = 0.5; t.camera.position.set(...cam[0]); t.orbit.target.set(...cam[1]); } t.force(f); t.step(0.001); t.pose(mouth ?? { jaw: 0, round: 0, wide: 0 }); }, [f, cam, mouth]); await p.screenshot({ path: `shots/${n}.png` }); }
await b.close(); console.log(names.join(' '));
