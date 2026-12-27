import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildScene } from './scene.js';
import { woodMaterial, woodDepthMaterial, addMoss, mossTufts } from './wood.js';
import { createEye } from './eyes.js';
import { deformUniforms as D } from './deform.js';
import { Gaze, MOODS } from './gaze.js';
import { Voice } from './voice.js';
import { readLink, writeLink, matchVoice } from './share.js';

const $ = (id) => document.getElementById(id), still = new URLSearchParams(location.search).has('still');
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = buildScene(renderer), camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60), orbit = new OrbitControls(camera, renderer.domElement);
const LOOK = new THREE.Vector3(0.04, 0.05, 0.1), VIEW = new THREE.Vector3(-2.55, -0.45, 4.7); // the photo's angle: low, from the head's right
orbit.enablePan = false; orbit.enableDamping = true; orbit.minPolarAngle = 0.9; orbit.maxPolarAngle = 1.95; orbit.minDistance = 2.8; orbit.maxDistance = 9;
// Frame him in the space above the controls, so they never cover his mouth.
function resize() { const w = innerWidth, h = innerHeight, panel = $('say').offsetHeight, free = Math.max(200, h - (panel ? panel + 24 : 0)), a = w / free; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = 2 * Math.atan(Math.tan(0.297) * Math.max(1, 0.86 / a) * h / free) * 57.2958; camera.setViewOffset(w, h, 0, (h - free) / 2, w, h); }
addEventListener('resize', resize); new ResizeObserver(resize).observe($('say')); resize(); camera.position.copy(VIEW); orbit.target.copy(LOOK);
const link = readLink(location.search, Object.keys(MOODS)), RAD = Math.PI / 180;
if (link.view) camera.position.setFromSphericalCoords(link.view[2], link.view[1] * RAD, link.view[0] * RAD).add(LOOK);
orbit.update();

const head = new THREE.Group(); head.position.y = -2.1; const body = new THREE.Group(); body.position.y = 2.1; head.add(body); scene.add(head);
const wood = woodMaterial(), depth = woodDepthMaterial();
const gltf = await new GLTFLoader().loadAsync('models/tiki.glb');
for (const name of ['Head', 'TeethUpper', 'TeethLower']) {
  const mesh = gltf.scene.getObjectByName(name); if (!mesh) throw new Error('tiki.glb has no ' + name);
  const g = mesh.geometry; g.setAttribute('aData', g.attributes.color); g.deleteAttribute('color'); addMoss(g);
  if (name !== 'Head') { const a = g.attributes.aMoss.array; for (let i = 0; i < a.length; i++) a[i] *= 0.35; }
  mesh.material = wood; mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; body.add(mesh);
  if (name === 'Head') body.add(mossTufts(g));
}
const eyes = [createEye(-1), createEye(1)]; for (const e of eyes) body.add(e.root);
// The head swivels on a stump that stays put.
{ const pts = [[0, -2.1], [1.0, -2.1], [1.1, -2.16], [1.13, -2.3], [1.13, -4.6]].map(([r, y]) => new THREE.Vector2(r, y)), g = new THREE.LatheGeometry(pts, 128), n = g.attributes.position.count, d = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) d.set([0.8, 0, 0.1, 0], i * 4); g.setAttribute('aData', new THREE.BufferAttribute(d, 4)); g.setAttribute('aMoss', new THREE.BufferAttribute(new Float32Array(n).fill(0.12), 1));
  const m = new THREE.Mesh(g, wood); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; scene.add(m); }

// ---- behaviour
const gaze = new Gaze(), mouth = { jaw: 0, round: 0, wide: 0 }, between = new THREE.Vector3(0, 0.52, 0.8);
const voice = new Voice({ start: () => { gaze.speechStart(); ui(); }, pause: () => gaze.speechPause(), end: () => { gaze.speechEnd(); ui(); }, error: note });
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(); let ptrAt = -99, now = 0;
addEventListener('pointermove', (e) => { ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ptrAt = now; });
const angles = (p) => { v.copy(p).sub(between); return [Math.atan2(v.x, v.z), Math.atan2(v.y, Math.hypot(v.x, v.z))]; };
const point = new THREE.Vector3(), dir = new THREE.Vector3(); let last = null, forced = null;
function step(dt) {
  now += dt;
  // The cursor is a thing floating between him and the camera.
  camera.getWorldDirection(dir); plane.setFromNormalAndCoplanarPoint(dir, v.copy(camera.position).lerp(between, 0.5)); ray.setFromCamera(ptr, camera); const cursor = ray.ray.intersectPlane(plane, hit) ? angles(hit) : null;
  const say = voice.mouth(); gaze.accent += ((say?.accent ?? 0) - gaze.accent) * (1 - Math.exp(-dt / 0.04));
  last = { ...gaze.update(dt, { viewer: angles(camera.position), cursor, cursorAge: now - ptrAt }), ...forced };
  // Mouth: shut is -0.18 (teeth meet), 0 is the carved gape. He speaks around nearly shut.
  const goal = say ? { jaw: -0.18 + 0.36 * Math.min(1, say.open * 1.5) ** 0.85, round: say.round, wide: say.wide } : { jaw: 0, round: 0, wide: 0 }, tau = say ? 0.028 : 0.22;
  for (const k in goal) mouth[k] += (goal[k] - mouth[k]) * (1 - Math.exp(-dt / (k === 'jaw' ? tau : tau * 1.8)));
  apply();
}
function apply() {
  const s = last; head.rotation.set(-s.head.pitch, s.head.yaw, s.head.roll, 'YXZ'); head.updateMatrixWorld();
  D.uJaw.value = mouth.jaw; D.uPucker.value = mouth.round - mouth.wide * 0.7; D.uBrow.value = [s.brow, s.brow * (gaze.mood === 'suspicious' ? -0.9 : 1)]; D.uFrown.value = s.frown; const sq = s.squint + mouth.wide * 0.35; D.uSquint.value = [sq, sq * (gaze.mood === 'suspicious' ? 0.5 : 1)];
  // Both eyes aim at one point in space, so they converge on near things.
  const reach = gaze.aim === 'viewer' ? camera.position.distanceTo(between) : 3.2, cp = Math.cos(s.pitch); point.set(Math.sin(s.yaw) * cp, Math.sin(s.pitch), Math.cos(s.yaw) * cp).multiplyScalar(reach).add(between); body.worldToLocal(point);
  for (const e of eyes) { e.look(dir.copy(point).sub(e.center).normalize()); const u = e.uniforms, lazy = gaze.mood === 'suspicious' && e.side > 0 ? 1.5 : 1; u.uLid.value.set(s.upper * lazy, s.lower, -s.tilt * -1, s.blink); u.uPupil.value = s.pupil; }
}

// ---- controls
const LINES = ['I was a redwood. Then somebody with a chisel had an idea.', 'Go on, move around. I can hold a stare longer than you can.', 'People ask if I ever blink. I do. I wait until you do.', 'There is moss on my lip. You could have said something!', 'Closer. The gold is real. The patience is not.'];
let line = 0, busy = false; const text = $('text'), go = $('go');
function note(m) { $('note').textContent = m ?? ''; }
function ui() { go.textContent = voice.speaking ? 'Stop' : 'Speak'; go.disabled = busy; }
$('say').addEventListener('submit', async (e) => { e.preventDefault(); if (voice.speaking) return voice.stop(); note(); busy = true; ui(); try { await voice.speak(text.value, $('voice').value); } catch (err) { note(err.message); } busy = false; ui(); });
$('next').addEventListener('click', () => { line = (line + 1) % LINES.length; text.value = LINES[line]; keep({ say: text.value }); });

// The address bar always holds a link to what is on screen.
const shared = { ...link }; let saving;
function keep(change) { Object.assign(shared, change); clearTimeout(saving); saving = setTimeout(() => history.replaceState(null, '', writeLink(location.href, shared)), 200); } // browsers limit how often this may run
text.addEventListener('input', () => keep({ say: text.value.trim() === LINES[0] ? '' : text.value.trim() }));
orbit.addEventListener('end', () => { const s = new THREE.Spherical().setFromVector3(v.copy(camera.position).sub(LOOK)); keep({ view: [s.theta / RAD, s.phi / RAD, s.radius] }); });
let told; const share = $('share'); share.addEventListener('click', async () => {
  const url = writeLink(location.href, shared); history.replaceState(null, '', url); let ok = true;
  try { await navigator.clipboard.writeText(url); } catch { ok = false; }
  share.textContent = ok ? 'Copied' : 'In address bar'; clearTimeout(told); told = setTimeout(() => { share.textContent = 'Copy link'; }, 1800);
});
text.value = link.say ?? LINES[0]; for (const m of Object.keys(MOODS)) $('mood').add(new Option(m[0].toUpperCase() + m.slice(1), m)); $('mood').addEventListener('change', (e) => { gaze.setMood(e.target.value); keep({ mood: e.target.value === 'calm' ? '' : e.target.value }); });
if (link.mood) { $('mood').value = link.mood; gaze.setMood(link.mood); }
$('voice').addEventListener('change', (e) => keep({ voice: e.target.value.split(' (')[0] }));
voice.init().then((list) => { for (const n of list) $('voice').add(new Option(n.replace(/ \(English \((\w+)\)\)/, ' $1'), n)); const want = matchVoice(link.voice, list); if (want) $('voice').value = want; if (!list.length) note('No speech voices found on this device.'); });

let then = 0; const frame = (ms) => { const dt = Math.min(0.1, (ms - then) / 1000); then = ms; orbit.update(); step(dt); renderer.render(scene, camera); };
if (!still) renderer.setAnimationLoop(frame);
// Test handle: ?still stops the clock so a script can pose him and step time itself.
window.tiki = { view: VIEW, look: LOOK, gaze, voice, mouth, camera, orbit, step, eyes, renderer, uniforms: D, get state() { return last; }, render() { orbit.update(); renderer.render(scene, camera); }, force(o) { forced = o; }, pose(m) { Object.assign(mouth, m); apply(); this.render(); } };
document.body.dataset.ready = '1';
