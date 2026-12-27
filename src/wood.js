import * as THREE from 'three';
import { DEFORM, NOISE, deformUniforms } from './deform.js';
import { EYE } from './layout.js';

/** Painted commas over each inner brow. Drawn once in eye coordinates and mirrored. */
function browPaint() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  // Canvas spans u -0.60..0.05 (inner side is negative), v 0.02..0.52.
  const X = (u) => (0.05 - u) / 0.65 * 512, Y = (v) => (0.52 - v) / 0.5 * 512;
  const comma = (pts, r0, r1, color) => { // tapered stroke along a Catmull-Rom path
    const curve = new THREE.CatmullRomCurve3(pts.map(([u, v]) => new THREE.Vector3(X(u), Y(v), 0)));
    for (const [grow, col] of [[7, '#00f'], [0, color]]) { g.fillStyle = col;
      for (let i = 0; i <= 160; i++) { const t = i / 160, p = curve.getPoint(t); g.beginPath(); g.arc(p.x, p.y, r0 + (r1 - r0) * t + grow, 0, 7); g.fill(); } }
  };
  comma([[-0.13, 0.415], [-0.16, 0.37], [-0.215, 0.325]], 19, 5, '#f00');
  comma([[-0.235, 0.375], [-0.26, 0.32], [-0.3, 0.27], [-0.335, 0.225]], 19, 5, '#ff0');
  comma([[-0.33, 0.29], [-0.35, 0.235], [-0.385, 0.185], [-0.425, 0.185], [-0.437, 0.225], [-0.405, 0.24]], 7, 13, '#f00');
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export function woodMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.42 });
  const sy = Math.sin(EYE.yaw), cy = Math.cos(EYE.yaw), sr = Math.sin(EYE.slant), cr = Math.cos(EYE.slant);
  const uniforms = { ...deformUniforms, uPaint: { value: browPaint() }, uEyeC: { value: new THREE.Vector3(...EYE.center) },
    uEyeU: { value: new THREE.Vector3(cr * cy, sr, -cr * sy) }, uEyeV: { value: new THREE.Vector3(-sr * cy, cr, sr * sy) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${DEFORM} attribute vec4 aData; attribute float aMoss; varying vec3 vRest, vRestN; varying vec4 vData; varying float vMoss;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = deformNormal(position, normal, aData.w);')
      .replace('#include <begin_vertex>', 'vec3 transformed = deform(position, aData.w); vRest = position; vRestN = normal; vData = aData; vMoss = aMoss;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${NOISE} varying vec3 vRest, vRestN; varying vec4 vData; varying float vMoss; uniform sampler2D uPaint; uniform vec3 uEyeC, uEyeU, uEyeV; float wH, wR, wMoss, wPaint;`)
      .replace('#include <map_fragment>', `
      vec3 q = vRest;
      float px = length(fwidth(q));                              // fade detail that is finer than a pixel
      vec3 w3 = vec3(vnoise(q * vec3(2.3, .8, 2.3)), 0., vnoise(q * vec3(2.1, .9, 2.1) + 7.)) - vec3(.5, 0., .5);
      vec3 g = q + w3 * .16;
      float rr = length(g.xz * vec2(1., 1.06)) + .05 * (vnoise(q * vec3(1.4, .6, 1.4) + 3.) - .5);
      float ring = .5 + .5 * sin(rr * 105.);
      ring = mix(.5, ring * ring, 1. - smoothstep(.012, .035, px));
      // Around the eyes the carver followed the form, so the grain wraps the mound. The nostrils are turned end grain.
      vec3 e = vec3(abs(q.x), q.yz) - uEyeC; vec2 uv = vec2(dot(e, uEyeU), dot(e, uEyeV)); float er = length(uv);
      float around = smoothstep(.70, .56, er) * smoothstep(.35, .55, q.z);
      vec3 F = vec3(g.x, g.y, g.z), E = vec3(er + w3.x * .05, uv / max(er, .05));
      float f1 = mix(vnoise(F * vec3(34., 1.7, 34.)), vnoise(E * vec3(34., 1.9, 1.9)), around);
      float f2 = mix(vnoise(F * vec3(85., 3.6, 85.) + 11.), vnoise(E * vec3(85., 4., 4.) + 11.), around);
      float nd = length(vec2(abs(q.x) - .34, q.y + .17)), nz = smoothstep(.235, .2, nd) * smoothstep(1., 1.06, q.z);
      ring = mix(ring, pow(.5 + .5 * sin((nd + .035 * vnoise(q * 7.)) * 170.), 1.5) * (.4 + .8 * vnoise(q * 14.)), nz * .7);
      float endgrain = max(smoothstep(.45, .85, abs(vRestN.y)) * (1. - around), nz * .8);
      float f3 = vnoise(vec3(g.x * 190., g.y * 9., g.z * 190.) + 5.);
      float a2 = 1. - smoothstep(.006, .016, px), a3 = 1. - smoothstep(.0025, .007, px);
      f2 = mix(.5, f2, a2); f3 = mix(.5, f3, a3);
      float broad = vnoise(q * vec3(3.5, .9, 3.5) + 20.);
      float pore = smoothstep(.62, .9, f1) * .65 + smoothstep(.6, .92, f2) * .75; pore *= 1. - .75 * endgrain;
      float tone = .36 + .3 * (broad - .5) + .24 * (f1 - .5) + .5 * (f2 - .5) + .3 * (f3 - .5) + .2 * (ring - .4);
      vec3 col = mix(vec3(.060, .013, .007), vec3(.30, .074, .029), smoothstep(-.02, .5, tone));
      col = mix(col, vec3(.55, .19, .080), smoothstep(.42, .95, tone));
      col *= 1. - .82 * pore;
      col = mix(col, vec3(.55, .20, .095), .38 * smoothstep(.25, .8, vData.z) * (.5 + f2));   // worn ridges
      float cav = vData.y;
      col *= mix(1., .2, smoothstep(.08, .75, cav));
      wH = -.0036 * pore + .0022 * (f2 - .5) + .0012 * (f3 - .5) + .0022 * ring + .003 * (f1 - .5);
      wR = .58 - .12 * smoothstep(.2, .8, vData.z) + .25 * pore;
      // brow paint
      vec2 puv = vec2((.05 - uv.x) / .65, (uv.y - .02) / .5);
      vec3 pt = (q.z > .3 && all(greaterThan(puv, vec2(0.))) && all(lessThan(puv, vec2(1.)))) ? texture2D(uPaint, puv).rgb : vec3(0.);
      float wear = smoothstep(.25, .5, f2 * .6 + f1 * .5);
      wPaint = pt.r * mix(.78, 1., wear);
      col = mix(col, vec3(.40, .20, .10), pt.b * .55);
      col = mix(col, mix(vec3(.012, .011, .012), vec3(.23, .21, .19), pt.g * smoothstep(.35, .6, f2 * .5 + broad * .5)), wPaint);
      wH -= .004 * max(pt.b, pt.r); wR = mix(wR, .42, wPaint);
      // moss film under the tufts
      float mn = vnoise(q * 26.) * .6 + vnoise(q * 70.) * .4;
      wMoss = smoothstep(.36, .62, vMoss + (mn - .5) * .6);
      col = mix(col, mix(vec3(.045, .042, .008), vec3(.17, .155, .03), mn), wMoss);
      wH += wMoss * .004 * mn; wR = mix(wR, .97, wMoss);
      // The mouth is a hollow: its walls lose light with depth.
      float hollow = smoothstep(.95, .62, length(q.xz)) * smoothstep(-1.2, -1.02, q.y) * smoothstep(.1, -.1, q.y);
      col *= 1. - .84 * hollow; wR = mix(wR, .85, hollow);
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(wR, .2, 1.);')
      .replace('#include <normal_fragment_maps>', 'normal = bump(-vViewPosition, normal, wH);')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .7));')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat *= (1. - wMoss) * smoothstep(.15, .7, vData.x);`)
      .replace('#include <aomap_fragment>', `
        float occ = mix(.03, 1., pow(vData.x, 1.7));
        reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * occ;
        float sunk = mix(.2, 1., smoothstep(.08, .5, vData.x)); reflectedLight.directDiffuse *= sunk; reflectedLight.directSpecular *= sunk; // the unshadowed rim light would leak in here
        // light bouncing around inside red wood stays red
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.32, .10, .05) * occ * (1. - occ);`);
  };
  return m;
}

/** Shadows have to follow the bent wood. */
export function woodDepthMaterial() {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (s) => { Object.assign(s.uniforms, deformUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DEFORM} attribute vec4 aData;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = deform(position, aData.w);'); };
  return d;
}

function n3(x, y, z) { // same family of smooth noise, on the CPU, for placing moss
  const h = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = [x - X, y - Y, z - Z].map((t) => t * t * (3 - 2 * t));
  let r = 0; for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, c = i >> 2; r += h(X + a, Y + b, Z + c) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]); } return r;
}
/** Moss grows in creases and on ledges, in patches, below the hair and never on the eyes. */
export function addMoss(geo) {
  const P = geo.attributes.position, N = geo.attributes.normal, D = geo.attributes.aData, M = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), patch = n3(x * 3.1 + 4, y * 3.1, z * 3.1);
    const crease = Math.min(1, D.getY(i) * 1.5), shade = 1 - D.getX(i), ledge = Math.max(0, N.getY(i));
    const eye = Math.hypot(Math.abs(x) - 0.62, y - 0.62, z - 0.85) < 0.55 ? 0.35 : 0;
    const low = y < -1.1 ? 0.12 : 0, top = y > 1.0 ? 0.3 : 0;
    M[i] = Math.max(0, Math.min(1, crease * 0.55 + shade * 0.22 + ledge * 0.2 + low + (patch - 0.62) * 1.9 - eye - top));
  }
  geo.setAttribute('aMoss', new THREE.BufferAttribute(M, 1));
}

/** Short fibres standing on the moss patches; they ride the same deformation. */
export function mossTufts(geo, count = 26000) {
  const P = geo.attributes.position, N = geo.attributes.normal, D = geo.attributes.aData, M = geo.attributes.aMoss;
  const pick = []; for (let i = 0; i < P.count; i++) if (M.getX(i) > 0.5) pick.push(i);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 4), rand = new Float32Array(count * 4);
  for (let k = 0; k < count && pick.length; k++) {
    const i = pick[(rnd() * pick.length) | 0];
    pos.set([P.getX(i) + (rnd() - 0.5) * 0.018, P.getY(i) + (rnd() - 0.5) * 0.018, P.getZ(i) + (rnd() - 0.5) * 0.018], k * 3);
    nor.set([N.getX(i), N.getY(i), N.getZ(i), D.getW(i)], k * 4);
    rand.set([rnd(), rnd(), rnd(), D.getX(i)], k * 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3)); g.setAttribute('iNor', new THREE.InstancedBufferAttribute(nor, 4)); g.setAttribute('iRand', new THREE.InstancedBufferAttribute(rand, 4));
  g.instanceCount = pick.length ? count : 0;
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, deformUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DEFORM} attribute vec3 iPos; attribute vec4 iNor, iRand; varying vec3 vTuft;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = iNor.xyz;')
      .replace('#include <begin_vertex>', `
        vec3 n = iNor.xyz, t = normalize(cross(n, vec3(.3, .9, .2))), b = cross(n, t);
        float a = iRand.x * 6.283; vec3 d = t * cos(a) + b * sin(a), acr = cross(n, d);
        vec3 transformed = deform(iPos, iNor.w) + acr * position.x * .0022 + (n * (.35 + iRand.z * .65) + d * .75 * iRand.y) * position.y * (.010 + .02 * iRand.z);
        vTuft = vec3(position.y, iRand.y, iRand.w);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTuft;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(vec3(.03, .03, .006), mix(vec3(.20, .19, .035), vec3(.34, .27, .07), vTuft.y), .25 + .75 * vTuft.x) * mix(.35, 1., vTuft.z);');
  };
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; return mesh;
}
