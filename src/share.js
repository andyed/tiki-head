// The page's state as URL params: ?say=…&mood=fierce&voice=Daniel&view=-29,95,5.4
// view is where the camera stands: degrees around him, degrees down from overhead, distance.
export const LIMITS = { say: 800, dist: [2.8, 9], polar: [52, 111] };
const clamp = (v, [a, b]) => Math.max(a, Math.min(b, v));
/** Reads what is valid and ignores the rest, so a mangled link still opens. */
export function readLink(search, moods) {
  const q = new URLSearchParams(search), out = {}, say = q.get('say')?.replace(/\s+/g, ' ').trim();
  if (say) out.say = say.slice(0, LIMITS.say);
  const mood = q.get('mood')?.toLowerCase(); if (moods.includes(mood)) out.mood = mood;
  if (q.get('voice')) out.voice = q.get('voice').slice(0, 80);
  const v = (q.get('view') ?? '').split(',').map((x) => (x.trim() === '' ? NaN : Number(x)));
  if (v.length === 3 && v.every(Number.isFinite)) out.view = [((v[0] % 360) + 540) % 360 - 180, clamp(v[1], LIMITS.polar), clamp(v[2], LIMITS.dist)];
  return out;
}
/** Only what differs from the defaults goes in. Params it doesn't own are kept. */
export function writeLink(href, { say, mood, voice, view }) {
  const u = new URL(href), set = (k, v) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
  set('say', say); set('mood', mood); set('voice', voice); set('view', view && [Math.round(view[0]), Math.round(view[1]), view[2].toFixed(1)].join(','));
  return u.href.replace(/%2C/gi, ',');
}
/** Voice names differ between devices: "Daniel" should find "Daniel (English (UK))". */
export const matchVoice = (want, list) => list.find((v) => v === want) ?? list.find((v) => v.split(' (')[0] === want?.split(' (')[0]);
