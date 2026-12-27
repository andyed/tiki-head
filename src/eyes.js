// Live eye geometry. The eyeball is a fixed cap whose painted pattern turns with gaze; the lids are
// shells over it whose margins are functions of a few numbers, so a blink slides gold over the eye
// and the engraving travels with the margin the way skin does.
import * as THREE from 'three';
import { EYE } from './layout.js';
import { NOISE } from './deform.js';

const LID_FN = /* glsl */`
uniform vec4 uLid;   // upper height, lower height, tilt, blink 0..1
uniform vec2 uGazeUV; // where the pupil sits on the shell, eye coordinates
float almTop(float s) { return ${EYE.topH.toFixed(3)} * pow(max(0., 1. - s * s), .62) * (1. + .22 * s); }
float almBot(float s) { return -${EYE.botH.toFixed(3)} * pow(max(0., 1. - s * s), .7) * (1. + .3 * s); }
float seam(float s) { return -.085 * sqrt(max(0., 1. - s * s)); }
float lens(float s) { // opening profile; its crest leans toward the pupil
  float q = clamp((s + .13) / .75, -1., 1.), lean = clamp(uGazeUV.x / .45 + .13, -.6, .6) * .35;
  q = q - lean * (1. - q * q);
  return pow(max(0., 1. - q * q), 1.05);
}
float lowMargin(float s) { return max(seam(s) - lens(s) * uLid.y, almBot(s) + .035 * step(abs(s), .98)); }
float upMargin(float s) {
  float L = lens(s), open = min(seam(s) + L * (uLid.x + uLid.z * s), almTop(s) - .03);
  open = max(open, lowMargin(s));
  return mix(open, lowMargin(s) + .004, uLid.w);
}`;

const ink = (g, w, c = '#f00') => { g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return [c, g]; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t; };
/** Tapering stroke: thick in the middle, pointed at both ends (or only the tail). */
function brush(g, pts, w, color = '#f00', head = false) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), n = Math.ceil(c.getLength() / 1.5);
  g.fillStyle = color;
  for (let i = 0; i <= n; i++) { const t = i / n, p = c.getPointAt(t), r = w / 2 * (head ? 1 - t * 0.85 : Math.pow(Math.sin(Math.PI * (0.04 + t * 0.92)), 0.6)); g.beginPath(); g.arc(p.x, p.y, Math.max(0.6, r), 0, 7); g.fill(); }
}
const spiral = (x, y, r, a0, turns, dir = 1) => Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = a0 + dir * turns * 6.283 * t, q = r * (1 - 0.88 * t); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });

// Channels: red = black enamel, green = fine engraved line, blue = red lacquer.
// Lid sheets: x = s (inner corner left), y = distance from the margin, 0.5 units over the height.
function upperSheet() {
  const [c, g] = canvas(2048, 1024), X = (s) => (s + 1) * 1024, Y = (d) => 1024 - d / 0.5 * 1024;
  const row = (d, bow = 0, a = -1, b = 1) => Array.from({ length: 12 }, (_, i) => { const s = a + (b - a) * i / 11; return [X(s), Y(d + bow * (1 - s * s))]; });
  brush(g, row(0.012, 0, -1.02, 1.02), 26, '#f00');
  brush(g, row(0.066, 0.012, -0.98, 0.98), 30, '#f00');
  brush(g, row(0.088, 0.018, -0.9, 0.6), 7, '#0f0');
  // hatch fanning up from the inner corner
  for (let i = 0; i < 26; i++) { const t = i / 25; brush(g, [[X(-0.93 + t * 0.2), Y(0.1 + t * 0.02)], [X(-0.74 + t * 0.26), Y(0.135 + t * 0.09)], [X(-0.5 + t * 0.34), Y(0.15 + t * 0.2)]], 5, '#0f0'); }
  // curls toward the outer corner
  const curl = (s, d, r, a, turn, dir, w) => brush(g, spiral(X(s), Y(d), r, a, turn, dir), w, '#f00', true);
  curl(0.40, 0.185, 125, 2.6, 1.3, 1, 34); curl(0.13, 0.17, 92, 2.4, 1.15, 1, 26); curl(0.64, 0.155, 84, 0.4, 1.3, -1, 24); curl(0.27, 0.27, 60, 3.2, 1.2, 1, 18);
  brush(g, [[X(0.86), Y(0.1)], [X(0.6), Y(0.108)], [X(0.3), Y(0.1)], [X(0.02), Y(0.118)]], 20, '#f00');
  brush(g, [[X(0.34), Y(0.25)], [X(0.16), Y(0.21)], [X(-0.02), Y(0.2)]], 12, '#f00', true);
  for (let i = 0; i < 9; i++) brush(g, [[X(0.12 - i * 0.05), Y(0.13 + i * 0.004)], [X(0.05 - i * 0.055), Y(0.17 + i * 0.008)], [X(-0.06 - i * 0.05), Y(0.2 + i * 0.011)]], 4, '#0f0');
  for (let i = 0; i < 5; i++) brush(g, row(0.3 + i * 0.03, 0.02, -0.7 + i * 0.05, 0.7 - i * 0.04), 5, '#0f0');
  return tex(c);
}
function lowerSheet() {
  const [c, g] = canvas(2048, 1024), X = (s) => (s + 1) * 1024, Y = (d) => 1024 - d / 0.5 * 1024;
  const row = (d, w, col, a = -1, b = 1, bow = 0) => brush(g, Array.from({ length: 12 }, (_, i) => { const s = a + (b - a) * i / 11; return [X(s), Y(d + bow * (1 - s * s))]; }), w, col);
  row(0.006, 18, '#00f', -0.95, 0.75); row(0.034, 62, '#f00', -1, 1, 0.004); row(0.092, 7, '#0f0', -0.8, 0.8, 0.01);
  for (let i = 0; i < 13; i++) { const s = 0.38 + i * 0.045; brush(g, [[X(s), Y(0.08)], [X(s + 0.03), Y(0.105 + (i % 3) * 0.012)], [X(s - 0.015), Y(0.13 + (i % 2) * 0.02)]], 13, '#f00', true); }
  brush(g, spiral(X(0.72), Y(0.12), 44, 0, 1.2), 14, '#f00', true); brush(g, spiral(X(0.52), Y(0.135), 34, 2, 1.2, -1), 11, '#f00', true);
  for (let i = 0; i < 30; i++) { const s = -0.75 + i * 0.036; brush(g, [[X(s), Y(0.105)], [X(s + 0.05), Y(0.125)]], 4, '#0f0'); }
  return tex(c);
}
/** Eyeball pattern, azimuthal around the pupil: 1 radian to the edge. The pupil itself is live. */
function ballSheet() {
  const [c, g] = canvas(1024, 1024), R = 512, at = (a, r) => [R + Math.cos(a) * r * R, R + Math.sin(a) * r * R];
  g.beginPath(); g.arc(R, R, 0.262 * R, 0, 7); ink(g, 5, '#0f0');
  for (let i = 0; i < 72; i++) { const a = i / 72 * 6.283, k = i % 3 === 0 ? 0.245 : 0.215; g.beginPath(); g.moveTo(...at(a, 0.175)); g.lineTo(...at(a + 0.03, k)); ink(g, 2.5, '#0b0'); }
  for (const side of [0, Math.PI]) for (let i = -4; i <= 4; i++) {
    const a = side + i * 0.17, b = i >= 0 ? 1 : -1;
    brush(g, [at(a, 0.285), at(a + b * 0.08, 0.36), at(a + b * 0.02, 0.45), at(side + i * 0.1, 0.56)], 8, '#f00');
    brush(g, [at(a + 0.08, 0.3), at(a + b * 0.13, 0.35), at(a + b * 0.11, 0.41)], 5, '#0f0');
  }
  for (const side of [0, Math.PI]) for (const b of [-1, 1]) brush(g, spiral(...at(side + b * 0.52, 0.37), 26, side, 1.2, b), 8, '#f00', true);
  return tex(c);
}

const GOLD = /* glsl */`
vec3 gold(vec3 p, out float rough, inout float h) { // hammered leaf with rubbed spots
  float a = vnoise(p * 9.), b = vnoise(p * 34. + 3.), c = vnoise(p * vec3(160., 60., 160.));
  rough = .24 + .2 * a + .12 * c; h += .0022 * a + .0009 * b;
  vec3 col = mix(vec3(.86, .46, .10), vec3(1., .68, .25), smoothstep(.2, .8, a * .6 + b * .4));
  return mix(col, vec3(.42, .19, .05), smoothstep(.74, .86, b * .7 + a * .35));
}`;
function gildedMaterial(uniforms, vertex, fragment) {
  const m = new THREE.MeshPhysicalMaterial({ name: 'gilt', metalness: 1, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.12 });
  m.customProgramCacheKey = () => vertex.normal + fragment.color; // three would otherwise share one program between lids and ball
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${LID_FN}\n${vertex.head}`)
      .replace('#include <beginnormal_vertex>', vertex.normal).replace('#include <begin_vertex>', vertex.pos);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\n${GOLD}\n${LID_FN}\n${fragment.head}\nfloat eH = 0., eR = .3, eM = 1., eOcc = 1.;`)
      .replace('#include <map_fragment>', fragment.color)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = eR + .1 * smoothstep(.0012, .0035, length(fwidth(vP)));').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = eM;')
      .replace('#include <normal_fragment_maps>', 'normal = bump(-vViewPosition, normal, eH * (1. - .8 * smoothstep(.0012, .0035, length(fwidth(vP)))));')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= eOcc; reflectedLight.indirectSpecular *= eOcc; reflectedLight.directDiffuse *= mix(1., eOcc, .7); reflectedLight.directSpecular *= mix(1., eOcc, .7);')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = nonPerturbedNormal;');
  };
  return m;
}

function lidGeometry(flip, cols = 120, rows = 36) { // position = (s, t, roll): roll walks around the margin's thickness
  const p = [], idx = [], R = rows + 4;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= cols; i++) p.push(-1 + 2 * i / cols, Math.max(0, j - 4) / rows, Math.min(1, j / 4));
  for (let j = 0; j < R; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; flip ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.6), 0.7); return g;
}

let sheets;
export function createEye(side) { // side: -1 viewer's left, +1 viewer's right
  sheets ??= { up: upperSheet(), low: lowerSheet(), ball: ballSheet() };
  const u = { uLid: { value: new THREE.Vector4(0.09, 0.1, 0, 0) }, uGazeUV: { value: new THREE.Vector2() }, uGaze: { value: new THREE.Matrix3() }, uPupil: { value: 0.137 } };
  const lid = (upper) => {
    const sgn = upper ? '(1.)' : '(-1.)';
    const mat = gildedMaterial({ ...u, uSheet: { value: upper ? sheets.up : sheets.low } }, {
      head: 'varying vec4 vL; varying vec3 vP;',
      normal: `
        float s = position.x, m = ${upper ? 'upMargin(s)' : 'lowMargin(s)'}, rim = ${upper ? 'almTop(s) + .05' : 'almBot(s) - .05'};
        float v = mix(m, rim, position.y), d = abs(v - m), ang = position.z * 1.5708;
        // raised roll along the margin, then the shell
        float R = ${EYE.lidRadius.toFixed(3)} - .028 * (1. - sin(ang)) + ${upper ? '.016' : '.010'} * exp(-pow((d - .03) / .032, 2.)) * step(.5, position.z);
        v -= ${sgn} * .006 * cos(ang);
        vec3 pp = vec3(s * ${EYE.halfW.toFixed(3)} * 1.03, v, 0.); pp.z = sqrt(max(.01, R * R - dot(pp.xy, pp.xy)));
        float sl = -(.016 * 2. * (d - .03) / .001024) * exp(-pow((d - .03) / .032, 2.));
        vec3 objectNormal = normalize(normalize(pp) * max(.05, sin(ang)) + vec3(0., -${sgn} * (cos(ang) * 1.2 + sl * .6), 0.));`,
      pos: `vec3 transformed = pp; vL = vec4(s, d, ${upper ? 'almTop(s) - v' : 'v - almBot(s)'}, position.z); vP = pp;`,
    }, {
      head: 'varying vec4 vL; varying vec3 vP; uniform sampler2D uSheet;',
      color: `
        vec3 k = texture2D(uSheet, vec2(vL.x * .5 + .5, vL.y / .5)).rgb;
        k.b = max(k.b, 1. - smoothstep(.022, .030, vL.z)); 
        float border = smoothstep(.026, .032, vL.z) * (1. - smoothstep(.040, .047, vL.z));
        k.r = max(k.r * (1. - k.b), border); 
        eH = -.0035 * k.r - .0022 * k.g;
        // the pupil's swell shows through the shell and slides under it as the eye moves
        vec2 bd = (vP.xy - uGazeUV) / .13; eH += .012 * exp(-dot(bd, bd));
        vec3 leaf = gold(vP * vec3(1., 1., .5) - vec3(0., ${upper ? 'upMargin(vL.x)' : 'lowMargin(vL.x)'}, 0.), eR, eH);
        diffuseColor.rgb = mix(leaf, leaf * .28, k.g * .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009, .010, .016), k.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .022, .012), k.b);
        eM = 1. - max(k.r, k.b); eR = mix(eR, .34, 1. - eM);
        eOcc = smoothstep(-.01, .09, vL.z) * .75 + .25;`,
    });
    const mesh = new THREE.Mesh(lidGeometry(!upper), mat); mat.side = THREE.DoubleSide; mesh.receiveShadow = true; mesh.name = upper ? 'LidUpper' : 'LidLower'; return mesh;
  };

  const ballMat = gildedMaterial({ ...u, uSheet: { value: sheets.ball } }, {
    head: 'varying vec3 vP;', normal: 'vec3 objectNormal = normalize(position);', pos: 'vec3 transformed = position; vP = position;',
  }, {
    head: 'varying vec3 vP; uniform sampler2D uSheet; uniform mat3 uGaze; uniform float uPupil;',
    color: `
      vec3 dir = normalize(vP), l = dir * uGaze;                 // into the eyeball's own frame
      float ang = acos(clamp(l.z, -1., 1.)); vec2 az = l.xy / max(1e-4, length(l.xy));
      vec3 k = texture2D(uSheet, .5 + az * ang * .5).rgb * step(ang, .98);
      float aa = fwidth(ang), pup = 1. - smoothstep(uPupil - aa, uPupil + aa, ang);
      float rim = smoothstep(uPupil + .004, uPupil + .016, ang);
      eH = -.003 * k.r - .002 * k.g - .008 * pup + .004 * (1. - smoothstep(.2, .3, ang));
      vec3 leaf = gold(vec3(l.xy, 0.) * .6, eR, eH);
      leaf *= mix(vec3(1., .80, .50), vec3(1.), smoothstep(.14, .27, ang));
      diffuseColor.rgb = mix(leaf, leaf * .22, k.g * .9);
      float s = vP.x / ${EYE.halfW.toFixed(3)};
      float red = max(smoothstep(.36, .54, s), smoothstep(-.62, -.80, s)) * smoothstep(uPupil + .1, uPupil + .2, ang);
      float line = max(k.r, 1. - rim);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .018, .010), red);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.010, .009, .010), max(line * (1. - red * .4), pup));
      eM = 1. - max(max(line, pup), red); eR = mix(eR, .30, 1. - eM); eR = mix(eR, .5, pup);
      // contact shade from both lids, deeper under the upper one
      float up = upMargin(s) - vP.y, lo = vP.y - lowMargin(s);
      eOcc = (.22 + .78 * smoothstep(-.01, .075, up)) * (.45 + .55 * smoothstep(-.01, .035, lo));`,
  });
  ballMat.clearcoat = 0.9; ballMat.clearcoatRoughness = 0.06;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(EYE.radius, 96, 48, 0, Math.PI * 2, 0, 1.0).rotateX(Math.PI / 2), ballMat); ball.name = 'Eyeball';

  const frame = new THREE.Group(), sy = Math.sin(EYE.yaw), cy = Math.cos(EYE.yaw), sr = Math.sin(EYE.slant), cr = Math.cos(EYE.slant);
  const U = new THREE.Vector3(cr * cy, sr, -cr * sy), V = new THREE.Vector3(-sr * cy, cr, sr * sy), W = new THREE.Vector3(sy, 0, cy);
  frame.matrixAutoUpdate = false; frame.matrix.makeBasis(U, V, W).setPosition(...EYE.center);
  frame.add(ball, lid(true), lid(false));
  const root = new THREE.Group(); root.scale.x = side; root.add(frame);

  const f = new THREE.Vector3(), r = new THREE.Vector3(), up = new THREE.Vector3();
  return { root, side, uniforms: u, center: new THREE.Vector3(EYE.center[0] * side, EYE.center[1], EYE.center[2]),
    /** dir: unit gaze direction in head space. */
    look(dir) {
      const x = dir.x * side; f.set(x * U.x + dir.y * U.y + dir.z * U.z, x * V.x + dir.y * V.y + dir.z * V.z, x * W.x + dir.y * W.y + dir.z * W.z);
      // The socket limits travel: past these angles the head has to turn.
      let yaw = Math.atan2(f.x, f.z), pitch = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)); const c = Math.cos(EYE.slant);
      yaw = soft(yaw * 0.86, yaw > 0 ? 0.33 : 0.5); // the opening ends sooner on the outer side
      pitch = soft((pitch + 0.02) * 0.9, 0.3) - 0.135 * c;
      f.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      r.set(0, 1, 0).cross(f).normalize(); up.crossVectors(f, r);
      u.uGaze.value.set(r.x, up.x, f.x, r.y, up.y, f.y, r.z, up.z, f.z); u.uGazeUV.value.set(f.x * EYE.radius, f.y * EYE.radius);
    } };
}
const soft = (v, lim) => lim * Math.tanh(v / lim);
