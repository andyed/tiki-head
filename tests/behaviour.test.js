import test from 'node:test'; import assert from 'node:assert/strict';
import { Gaze, MOODS, saccadeSeconds } from '../src/gaze.js'; import { analyze, fromText, sample, FPS } from '../src/lipsync.js'; import { readLink, writeLink, matchVoice } from '../src/share.js'; import { rank } from '../src/voice.js'; import { jawWeight, MOUTH } from '../src/layout.js';
const D = Math.PI / 180, seeded = (s = 1) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const run = (g, sec, target, each) => { for (let t = 0; t < sec; t += 1 / 120) { const o = g.update(1 / 120, typeof target === "function" ? target(t) : target); each?.(o, t); } };

test('a jump to a far cursor lands on it, quickly and without overshoot', () => {
  const g = new Gaze(seeded(3)), tgt = { viewer: [0, 0], cursor: [30 * D, 5 * D], cursorAge: 0 }; let peak = 0, at = null;
  run(g, 1, tgt, (o, t) => { peak = Math.max(peak, o.yaw); if (at === null && Math.abs(o.yaw - 30 * D) < 1.2 * D) at = t; });
  assert.ok(at < 0.35, `arrived at ${at}`); assert.ok(peak < 30.5 * D); assert.ok(Math.abs(saccadeSeconds(30) - 0.087) < 1e-9);
});
test('gaze holds still while the wooden head catches up', () => {
  const g = new Gaze(seeded(5)), tgt = { viewer: [0, 0], cursor: [25 * D, 0], cursorAge: 0 }; run(g, 0.4, tgt); const y0 = g.yaw, h0 = g.head.yaw; run(g, 0.6, tgt);
  assert.ok(g.head.yaw - h0 > 4 * D, 'head kept turning'); assert.ok(Math.abs(g.yaw - y0) < 1 * D, 'gaze drifted');
});
test('a slow moving cursor is followed smoothly', () => {
  const g = new Gaze(seeded(7)); let pursuit = 0, n = 0, worst = 0; const at = (t) => 15 * D * Math.sin(t);
  run(g, 6, (t) => ({ viewer: [0, 0], cursor: [at(t), 0], cursorAge: 0 }), (o, t) => { if (t > 1) { n++; pursuit += g.pursuing; worst = Math.max(worst, Math.abs(o.yaw - at(t))); } });
  assert.ok(pursuit / n > 0.6, `pursuing ${pursuit / n}`); assert.ok(worst < 6 * D, `worst ${worst / D}`);
});
test('blinks close fully, fall faster than they rise, and keep a natural rate', () => {
  const g = new Gaze(seeded(11)); let down = 0, up = 0, prev = 0, max = 0; run(g, 120, { viewer: [0, 0], cursor: null, cursorAge: 99 }, (o) => { if (o.blink > prev) down++; if (o.blink < prev) up++; prev = o.blink; max = Math.max(max, o.blink); });
  assert.equal(max, 1); assert.ok(up > down * 1.5); assert.ok(g.count.blinks >= 15 && g.count.blinks <= 60, `${g.count.blinks} in 2 min`);
});
test('every mood stays finite and inside the lids', () => {
  for (const mood of Object.keys(MOODS)) { const g = new Gaze(seeded(13)); g.setMood(mood); g.speechStart(); run(g, 20, { viewer: [0.4, -0.1], cursor: null, cursorAge: 99 }, (o) => { for (const k of ['yaw', 'pitch', 'upper', 'lower', 'pupil', 'brow']) assert.ok(Number.isFinite(o[k]), k); assert.ok(o.pupil > 0.05 && o.pupil < 0.2); assert.ok(o.blink >= 0 && o.blink <= 1); }); }
});
const tone = (rate, sec, f) => Float32Array.from({ length: rate * sec }, (_, i) => f(i / rate));
test('mouth opens for "ah", rounds for "oo", shuts in silence', () => {
  const v = (list) => (t) => list.reduce((s, [f, a]) => s + a * Math.sin(6.283 * f * t), 0) * 0.3, ah = v([[120, 0.4], [720, 1], [1100, 0.6], [2500, 0.1]]), oo = v([[120, 0.5], [300, 1], [800, 0.12]]);
  const tr = analyze(tone(22050, 1.5, (t) => (t < 0.5 ? ah(t) : t < 1 ? oo(t) : 0)), 22050), A = sample(tr, 0.25), O = sample(tr, 0.75), S = sample(tr, 1.3);
  assert.ok(A.open > 0.6 && A.open > O.open + 0.2, `${A.open} ${O.open}`); assert.ok(O.round > A.round + 0.3, `${O.round} ${A.round}`); assert.ok(S.open < 0.02); assert.equal(tr.n, 1.5 * FPS);
});
test('spelling fallback fills the whole phrase', () => { const t = fromText('Mama, open the window.'); assert.ok(t.pauses.length >= 2); assert.ok(Math.max(...t.open) > 0.4); assert.ok(t.open.every(Number.isFinite)); });
test('jaw weight: none at the upper lip, full at the lower lip, none at the foot', () => { assert.equal(jawWeight(0, -0.4, 1), 0); assert.ok(jawWeight(0, MOUTH.lower - 0.05, 1) > 0.99); assert.ok(jawWeight(0, -2.13, 1) < 0.01); });
test('talking does not turn into fluttering', () => { let total = 0; for (let k = 1; k <= 5; k++) { const g = new Gaze(seeded(k * 17)); g.speechStart(); let next = 1.2; run(g, 60, { viewer: [0, 0], cursor: null, cursorAge: 99 }, (o, t) => { if (t > next) { g.speechPause(); next += 1.6; } }); total += g.count.blinks; } assert.ok(total / 5 >= 12 && total / 5 <= 34, `${total / 5} blinks a minute`); });
test('browser voices: English only, on-device before remote, liked ones first', () => { const v = (name, lang, localService) => ({ name, lang, localService });
  assert.deepEqual(rank([v('Albert', 'en-US', true), v('Google UK English Male', 'en-GB', false), v('Thomas', 'fr-FR', true), v('Daniel (English (UK))', 'en-GB', true)]), ['Daniel (English (UK))', 'Albert']);
  assert.deepEqual(rank([v('Google UK English Male', 'en-GB', false)]), ['Google UK English Male']); assert.deepEqual(rank([]), []); });
test('a link round-trips, awkward characters included', () => { const m = Object.keys(MOODS), st = { say: 'Tea & moss? 100% #1 + "aloha" ʻāina 🌺', mood: 'fierce', voice: 'Daniel', view: [-29, 95, 5.4] };
  const href = writeLink('https://x.test/tiki-head/?still=1', st); assert.deepEqual(readLink(new URL(href).search, m), st); assert.ok(href.includes('still=1'));
  assert.equal(writeLink(href, {}), 'https://x.test/tiki-head/?still=1'); });
test('a mangled link is ignored where wrong and clamped where extreme', () => { const m = Object.keys(MOODS);
  assert.deepEqual(readLink('?mood=constructor&view=1,2&say=%20', m), {}); assert.deepEqual(readLink('?view=,,', m), {}); assert.deepEqual(readLink('?view=725,900,0', m).view, [5, 111, 2.8]); assert.equal(readLink('?say=' + 'a'.repeat(2000), m).say.length, 800);
  assert.equal(matchVoice('Daniel', ['Albert', 'Daniel (English (UK))']), 'Daniel (English (UK))'); assert.equal(matchVoice(undefined, ['Albert']), undefined); });
