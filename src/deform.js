// The wood bends in the vertex shader, on rest positions, so any mesh in head space
// (this sculpt or a Blender one) gets the same jaw, brow and cheek motion.
export const deformUniforms = {
  uJaw: { value: 0 },            // + opens, - closes; 0 is the pose in the photo
  uPucker: { value: 0 },
  uBrow: { value: [0, 0] },      // viewer's left, right
  uFrown: { value: 0 },
  uSquint: { value: [0, 0] },
};
export const DEFORM = /* glsl */`
uniform float uJaw, uPucker, uFrown; uniform vec2 uBrow, uSquint;
vec3 deform(vec3 p, float w) {
  float ax = abs(p.x), side = smoothstep(-.12, .12, p.x), front = smoothstep(.1, .7, p.z);
  float brow = mix(uBrow.x, uBrow.y, side), sq = mix(uSquint.x, uSquint.y, side);
  vec2 b = vec2((p.y - 1.1) / .3, (ax - .5) / .5);
  p.y += brow * .1 * exp(-dot(b, b)) * front;
  vec2 c = vec2((p.y - .92) / .3, ax / .33);
  float fr = exp(-dot(c, c)) * front;
  p.y -= uFrown * .11 * fr; p.z += uFrown * .03 * fr;
  vec2 k = vec2((p.y - .1) / .2, (ax - .68) / .45);
  float ck = exp(-dot(k, k)) * front;
  p.y += sq * .06 * ck; p.z += sq * .02 * ck;
  float m = exp(-pow((p.y + .95) / .55, 2.));
  p.x *= 1. - .09 * uPucker * m; p.z += .1 * uPucker * m * smoothstep(0., 1., p.z);
  p.y -= uJaw * w; p.z -= uJaw * w * .16 * smoothstep(0., 1., p.z);
  return p;
}
vec3 deformNormal(vec3 p, vec3 n, float w) {
  vec3 t = normalize(abs(n.y) < .9 ? cross(n, vec3(0, 1, 0)) : cross(n, vec3(1, 0, 0))), b = cross(n, t);
  const float e = .01;
  return normalize(cross(deform(p + t * e, w) - deform(p - t * e, w), deform(p + b * e, w) - deform(p - b * e, w)));
}`;
export const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 o = vec2(0, 1);
  return mix(mix(mix(h31(i), h31(i + o.yxx), f.x), mix(h31(i + o.xyx), h31(i + o.yyx), f.x), f.y),
             mix(mix(h31(i + o.xxy), h31(i + o.yxy), f.x), mix(h31(i + o.xyy), h31(i + o.yyy), f.x), f.y), f.z);
}
// Bump from screen-space height derivatives (Mikkelsen), as three's own bump map does.
vec3 bump(vec3 pos, vec3 n, float h) {
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}`;
