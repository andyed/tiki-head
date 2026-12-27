// Sculpts the wooden parts as signed-distance fields, meshes them with surface nets,
// bakes occlusion / cavity / jaw weight per vertex and writes public/models/tiki.glb.
// Blender output can replace that file: see docs/BLENDER_SPEC.md for the contract.
import { writeFileSync } from 'node:fs';
import { EYE, MOUTH, almondTop, almondBot, upperLip, jawWeight } from '../src/layout.js';

const CELL = Number(process.env.CELL || 0.0165);
const { abs, max, min, sqrt, hypot, exp, sin, cos, atan2, floor, PI } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const gauss = (v, s) => exp(-(v * v) / (s * s));

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, z) {
  const X = floor(x), Y = floor(y), Z = floor(z);
  let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v),
    l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1;
}
const ell = (x, y, z, a, b, c) => { const k0 = hypot(x / a, y / b, z / c), k1 = hypot(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1; };
function cone(x, y, z, A, B, ra, rb) { // round cone, approximate
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], px = x - A[0], py = y - A[1], pz = z - A[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}

const sy = Math.sin(EYE.yaw), cy = Math.cos(EYE.yaw), sr = Math.sin(EYE.slant), cr = Math.cos(EYE.slant);
/** Point (mirrored to +x) into eye space: u toward the outer corner, v up, w out of the socket. */
function toEye(ax, y, z) {
  const dx = ax - EYE.center[0], dy = y - EYE.center[1], dz = z - EYE.center[2];
  const u = dx * cy - dz * sy, w = dx * sy + dz * cy;
  return [u * cr + dy * sr, -u * sr + dy * cr, w];
}

// Lower edge of the carved hair, by angle: a widow's peak in front, high over the eyes, low at the back.
function hairEdge(a) {
  a = abs(a);
  const peak = 0.76 + 0.34 * sstep(0.0, 0.42, a) + 0.07 * a / (0.1 + a);
  return peak - 0.24 * sstep(0.75, 1.35, a) - 0.42 * sstep(1.3, 2.0, a);
}

// Long drying cracks: angle around the log, bottom, top, half width.
const CRACKS = [[-1.45, -2.1, 0.3, 0.012], [1.62, -1.5, 0.5, 0.014], [0.16, -1.7, -1.05, 0.013], [-2.5, -2, 0.4, 0.02], [2.7, -1.2, 0.9, 0.016], [-0.72, 1.0, 2.1, 0.012]];
function mouth2d(a, y) {
  const arch = (y - upperLip(a)) * 0.8;
  return smax(smax(arch, (abs(a) - MOUTH.half) * 0.95, 0.3), MOUTH.lower - y, 0.1);
}

function head(x, y, z) {
  const ax = abs(x), a = atan2(x, z), aa = abs(a), r = hypot(x, z / 0.96);
  const wob = noise(x * 2.1, y * 1.1, z * 2.1) * 0.014 + noise(x * 6, y * 1.6, z * 6) * 0.004;

  // Log, with the rolled lip around the mouth and a fuller muzzle under the nose.
  const dm = mouth2d(a, y);
  let R = 0.985 + 0.02 * sstep(-0.2, -1, y);
  R += 0.125 * gauss(dm - 0.09, 0.105) * sstep(2.2, 1.3, aa);
  R += 0.15 * gauss(a, 0.5) * gauss(y + 0.4, 0.3);
  R -= 0.07 * gauss(y - 0.02, 0.13) * sstep(0.5, 0.8, aa) * sstep(1.75, 1.2, aa); // hollow under the eye
  R -= 0.13 * gauss(y + 1.86, 0.13);                                             // neck groove
  let d = max(r - R, y - 1.6);
  d = smax(d, -2.16 - y, 0.08);

  // Hair: a thick cap with cut strands, smooth plaque at the widow's peak.
  const edge = hairEdge(a);
  const strandN = a * 21 + noise(a * 5, y * 1.3, 3) * 1.6;
  const strand = 1 - abs(sin(strandN)) ** 0.55;
  const fine = 1 - abs(sin(a * 61 + noise(a * 9, y * 2, 7) * 2.4)) ** 0.7;
  const plaque = sstep(0.52, 0.36, aa + 0.22 * max(0, 1.05 - y) - 0.1);
  let hr = 1.135 + 0.05 * sstep(0.9, 1.9, y) + 0.05 * plaque;
  hr -= (0.055 * strand + 0.02 * fine) * (1 - plaque);
  hr -= 0.12 * sstep(1.75, 2.1, y);
  let hair = smax(r - hr, (edge - y) * 0.86, 0.07);
  hair = smax(hair, y - 2.05 - 0.05 * noise(x * 4, 1, z * 4), 0.1);
  d = smin(d, hair, 0.045);

  // Oval boss on the forehead, with the groove that frames it.
  const boss = ell(x, y - 1.47, z - 1.12, 0.29, 0.31, 0.2);
  d = smax(d, -ell(x, y - 1.47, z - 1.24, 0.325, 0.345, 0.2), 0.05);
  d = min(d, boss);

  // Eye mounds.
  const [u, v, w] = toEye(ax, y, z);
  // A disc with rounded shoulders, not a ball: the photo's mounds have flat faces and crisp sides.
  const mr = hypot(u / 0.565, (v + 0.01) / 0.55), mw = abs(w - 0.36) / 0.285;
  const mound = (Math.pow(mr ** 3.4 + mw ** 3.4, 1 / 3.4) - 1) * 0.42;
  d = smin(d, mound, 0.035);

  // Nose.
  let nose = cone(ax * 1.0, y, z, [0, 0.95, 0.93], [0, -0.14, 1.17], 0.13, 0.205);
  nose = smin(nose, ell(x, y + 0.2, z - 1.17, 0.215, 0.17, 0.215), 0.14); // blunt foot, wider than the bridge
  nose = smax(nose, -0.36 - y, 0.1);
  d = smin(d, nose, 0.09);
  const nostril = ell(ax - 0.34, y + 0.17, z - 0.99, 0.205, 0.205, 0.215);
  d = smin(d, nostril, 0.02);

  // Lower lip: a thick shelf that juts out in front of everything else.
  const lipR = 1.04 + 0.5 * gauss(a, 0.9) - 0.05 * gauss(a, 0.2);
  const lipTop = MOUTH.lower - 0.02 - 0.06 * sstep(1.05, 1.5, lipR > 0 ? r : 0);
  const q1 = r - lipR + 0.1, q2 = max(y - lipTop + 0.1, -1.62 - y + 0.1);
  let lip = min(max(q1, q2), 0) + hypot(max(q1, 0), max(q2, 0)) - 0.1;
  d = smin(d, lip, 0.07);

  // Mouth cavity.
  // It widens behind the rim, so the edge overhangs and throws its own shadow.
  const cav = smax(mouth2d(a * clamp(1 - 0.42 * (0.98 - r), 0.7, 1.05), y - 0.22 * clamp(0.95 - r, 0, 0.4)), 0.34 - r, 0.14);
  d = smax(d, -cav, 0.055);

  // Eye socket: the almond, cut back to just behind the lids.
  const s = clamp(u / EYE.halfW, -1, 1);
  const alm = max(v - almondTop(s), almondBot(s) - v) * 0.8;
  const pit = smax(max(alm, abs(u) - EYE.halfW), (EYE.radius - 0.03) - hypot(u, v, w), 0.01);
  d = smax(d, -max(pit, -w), 0.028);

  // A few long drying cracks.
  for (const [at, y0, y1, w] of CRACKS) {
    const off = abs(a - at - 0.05 * noise(y * 1.7, at * 9, 2)) * r, along = sstep(y0, y0 + 0.25, y) * sstep(y1, y1 - 0.25, y);
    if (off < 0.05 && along > 0) d += 0.035 * along * sstep(w, 0, off) * sstep(0.03, 0, abs(d));
  }
  return d + wob;
}

// Teeth: rounded blocks along the lip curve, each slightly different.
function teeth(upper) {
  const list = [], n = 7;
  const R = upper ? 1.02 : 1.13;
  let a = 0;
  const widths = upper ? [0.2, 0.2, 0.19, 0.18, 0.18, 0.18, 0.17] : [0.215, 0.21, 0.2, 0.18, 0.175, 0.165, 0.14];
  for (let i = 0; i < n; i++) {
    const rr = R + (upper ? 0.05 : 0.12) * gauss(a, 0.6), wA = widths[i] / rr;
    a += wA / 2;
    for (const side of [-1, 1]) {
      const h = hash(i, side + 5, upper ? 1 : 2) - 0.5, b = a * side;
      const slope = upper ? (upperLip(a + 0.05) - upperLip(a - 0.05)) / (0.1 * rr) : 0;
      const len = upper ? 0.27 + 0.03 * h : (0.27 - 0.018 * i + 0.03 * h);
      const cyT = upper ? upperLip(a) - len / 2 + 0.07 : MOUTH.lower - 0.03 + len / 2 - 0.02;
      const rx = rr - (upper ? 0.1 : 0.03);
      list.push({ c: [Math.sin(b) * rx, cyT, Math.cos(b) * rx * 0.96], yaw: b,
        roll: side * Math.atan(slope) * 0.55 + h * 0.07, half: [widths[i] / 2 - 0.007, len / 2 + 0.01, 0.085], seed: i * 3 + side });
    }
    a += wA / 2;
  }
  return list;
}
function toothField(t) {
  const c = cos(t.yaw), s = sin(t.yaw), cr2 = cos(t.roll), sr2 = sin(t.roll), rad = 0.042;
  return (x, y, z) => {
    x -= t.c[0]; y -= t.c[1]; z -= t.c[2];
    let u = x * c - z * s; const w = x * s + z * c;
    const uu = u * cr2 + y * sr2, v = -u * sr2 + y * cr2;
    const qx = abs(uu) - t.half[0] + rad + 0.01 * abs(v / t.half[1]), qy = abs(v) - t.half[1] + rad, qz = abs(w) - t.half[2] + rad;
    return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - rad + noise(x * 8 + t.seed, y * 3, z * 8) * 0.006;
  };
}

function surfaceNets(f, lo, hi, cell) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n;
  const g = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  // Probe blocks of 6 cells at their centre; only blocks the surface can reach get full evaluation.
  // The field can understate or overstate distance where shapes are bent, hence the wide margin.
  const B = 6, reach = B * cell * 0.87 * (Number(process.env.REACH) || 4);
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const c = f(lo[0] + (I + B / 2) * cell, lo[1] + (J + B / 2) * cell, lo[2] + (K + B / 2) * cell), far = abs(c) > reach;
    for (let k = K; k < min(nz, K + B); k++) for (let j = J; j < min(ny, J + B); j++) for (let i = I; i < min(nx, I + B); i++)
      g[id(i, j, k)] = far ? c : f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  const vid = new Int32Array(g.length).fill(-1), P = [], I = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const v8 = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { v8[q] = g[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v8[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, c = 0;
    for (const [p, q] of E) if ((v8[p] < 0) !== (v8[q] < 0)) {
      const t = v8[p] / (v8[p] - v8[q]); c++;
      x += (p & 1) + t * ((q & 1) - (p & 1)); y += ((p >> 1) & 1) + t * (((q >> 1) & 1) - ((p >> 1) & 1)); z += (p >> 2) + t * ((q >> 2) - (p >> 2));
    }
    vid[id(i, j, k)] = P.length / 3;
    P.push(lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (min(a, b, c, d) < 0) return; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] < 0;
    if (s !== g[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
    if (s !== g[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
    if (s !== g[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
  }
  const sample = (x, y, z) => {
    x = (x - lo[0]) / cell; y = (y - lo[1]) / cell; z = (z - lo[2]) / cell;
    if (x < 0 || y < 0 || z < 0 || x >= nx - 1 || y >= ny - 1 || z >= nz - 1) return 1;
    const i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k, o = id(i, j, k), Z = nx * ny;
    const a = (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + nx] * (1 - u) + g[o + nx + 1] * u) * v;
    const b = (g[o + Z] * (1 - u) + g[o + Z + 1] * u) * (1 - v) + (g[o + Z + nx] * (1 - u) + g[o + Z + nx + 1] * u) * v;
    return a * (1 - w) + b * w;
  };
  return { P: new Float32Array(P), I: new Uint32Array(I), sample };
}

const RAYS = Array.from({ length: 40 }, (_, i) => { const z = 1 - 2 * (i + 0.5) / 40, p = i * 2.399963, r = sqrt(1 - z * z); return [r * cos(p), r * sin(p), z]; });
function finish(mesh, f, solid, weight) {
  const stray = strayVertices(mesh, f); if (stray > mesh.P.length / 3 * 0.001) { console.error(stray, 'vertices are off the surface; raise REACH'); process.exit(1); } // before the slow part
  const n = mesh.P.length / 3, N = new Float32Array(n * 3), D = new Float32Array(n * 4), e = 0.006;
  for (let i = 0; i < n; i++) {
    let x = mesh.P[i * 3], y = mesh.P[i * 3 + 1], z = mesh.P[i * 3 + 2];
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const gl = hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl; N.set([gx, gy, gz], i * 3);
    let hit = 0, tot = 0;
    for (const [rx, ry, rz] of RAYS) {
      const c = rx * gx + ry * gy + rz * gz; if (c < 0.05) continue; tot += c;
      let t = 0.05, open = 1;
      for (let k = 0; k < 14 && t < 1.1; k++) { const s = solid(x + rx * t + gx * 0.02, y + ry * t + gy * 0.02, z + rz * t + gz * 0.02); if (s < 0.002) { open = min(1, t / 1.1); break; } t += max(0.03, s * 0.8); }
      hit += c * open;
    }
    const cav = solid(x + gx * 0.05, y + gy * 0.05, z + gz * 0.05) / 0.05; // <1 in creases
    const edge = -solid(x - gx * 0.05, y - gy * 0.05, z - gz * 0.05) / 0.05; // <1 on ridges
    D.set([hit / tot, clamp(1 - cav, 0, 1), clamp(1 - edge, 0, 1), weight(x, y, z)], i * 4);
  }
  return { ...mesh, N, D };
}

/** Skipping empty space too eagerly leaves block-shaped steps: vertices off the real surface. Sharp hair corners give a few dozen. */
function strayVertices({ P }, f) { let n = 0; for (let i = 0; i < P.length; i += 3) if (abs(f(P[i], P[i + 1], P[i + 2])) > 1.5 * CELL) n++; return n; }

function writeGlb(parts, path) {
  const bufs = [], views = [], acc = [], meshes = [], nodes = []; let off = 0;
  const push = (arr, target) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; bufs.push(b, Buffer.alloc(pad)); views.push({ buffer: 0, byteOffset: off, byteLength: b.length, target }); off += b.length + pad; return views.length - 1; };
  for (const { name, P, N, D, I } of parts) {
    const n = P.length / 3, lo = [9, 9, 9], hi = [-9, -9, -9];
    for (let i = 0; i < P.length; i++) { lo[i % 3] = min(lo[i % 3], P[i]); hi[i % 3] = max(hi[i % 3], P[i]); }
    const n8 = new Int8Array(n * 4), d8 = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { if (c < 3) n8[i * 4 + c] = Math.round(N[i * 3 + c] * 127); d8[i * 4 + c] = Math.round(clamp(D[i * 4 + c], 0, 1) * 255); }
    const vn = push(n8, 34962); views[vn].byteStride = 4;
    acc.push({ bufferView: push(P, 34962), componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi },
      { bufferView: vn, componentType: 5120, normalized: true, count: n, type: 'VEC3' },
      { bufferView: push(d8, 34962), componentType: 5121, normalized: true, count: n, type: 'VEC4' },
      { bufferView: push(I, 34963), componentType: 5125, count: I.length, type: 'SCALAR' });
    const k = acc.length - 4;
    meshes.push({ name, primitives: [{ attributes: { POSITION: k, NORMAL: k + 1, COLOR_0: k + 2 }, indices: k + 3 }] });
    nodes.push({ name, mesh: meshes.length - 1 });
    console.log(name, n, 'verts', I.length / 3, 'tris');
  }
  let js = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'tiki-head/sculpt' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors: acc, bufferViews: views, buffers: [{ byteLength: off }] }));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  b.writeUInt32LE(off, 0); b.writeUInt32LE(0x004e4942, 4);
  writeFileSync(path, Buffer.concat([h, js, b, ...bufs]));
  console.log(path, ((28 + js.length + off) / 1e6).toFixed(1), 'MB');
}

const t0 = Date.now();
const body = surfaceNets(head, [-1.5, -2.24, -1.35], [1.5, 2.2, 1.68], CELL);
console.log('field', Date.now() - t0, 'ms');
const parts = [{ name: 'Head', ...finish(body, head, body.sample, jawWeight) }];
for (const upper of [true, false]) {
  const P = [], N = [], D = [], I = [], list = teeth(upper), fs = list.map(toothField);
  const solid = (x, y, z) => { let d = body.sample(x, y, z); for (let i = 0; i < fs.length; i++) d = min(d, fs[i](x, y, z)); return d; };
  list.forEach((t, i) => {
    const m = finish(surfaceNets(fs[i], t.c.map((v) => v - 0.25), t.c.map((v) => v + 0.25), CELL * 0.8), fs[i], solid, () => (upper ? 0 : 1));
    const base = P.length / 3;
    for (const v of m.P) P.push(v); for (const v of m.N) N.push(v); for (const v of m.D) D.push(v); for (const v of m.I) I.push(v + base);
  });
  parts.push({ name: upper ? 'TeethUpper' : 'TeethLower', P: new Float32Array(P), N: new Float32Array(N), D: new Float32Array(D), I: new Uint32Array(I) });
}
writeGlb(parts, process.env.OUT || new URL('../public/models/tiki.glb', import.meta.url).pathname);
console.log((Date.now() - t0) / 1000, 's');
