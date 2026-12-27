// Shared measurements, read by the sculpt script, the eye rig and the shaders.
// Head space: +y up, face toward +z, +x is the viewer's right. 1 unit = the log's radius.
// Proportions were read off reference/tiki.jpg (about 545 px per unit).
export const EYE = {
  // Point where the socket axis meets the surface, for the viewer's-right eye (x is mirrored for the other).
  surface: [0.62, 0.52, 0.89],
  yaw: 0.40,          // sockets face outward around the log
  radius: 0.6,        // eyeball; only the front cap shows
  lidRadius: 0.622,
  halfW: 0.45,        // almond opening
  topH: 0.3,
  botH: 0.28,
  slant: 0.17,        // outer corner higher than inner
};
EYE.dir = [Math.sin(EYE.yaw), 0, Math.cos(EYE.yaw)];
EYE.center = EYE.surface.map((v, i) => v - EYE.dir[i] * EYE.lidRadius);

// Almond outline in slanted eye coordinates. s runs -1 (inner corner) to 1 (outer corner).
export const almondTop = (s) => EYE.topH * Math.pow(Math.max(0, 1 - s * s), 0.62) * (1 + 0.22 * s);
export const almondBot = (s) => -EYE.botH * Math.pow(Math.max(0, 1 - s * s), 0.7) * (1 + 0.3 * s);

export const MOUTH = { half: 1.13, lower: -1.08 };
const ARCH = [[0, -0.47], [0.36, -0.47], [0.6, -0.37], [0.82, -0.12], [1.0, -0.03], [1.3, -0.03], [3.2, -0.03]];
const smooth = (t) => t * t * (3 - 2 * t);
/** Height of the upper lip edge at angle a (radians) around the log. */
export function upperLip(a) {
  a = Math.abs(a);
  for (let i = 1; i < ARCH.length; i++) {
    if (a <= ARCH[i][0]) {
      const [a0, y0] = ARCH[i - 1], [a1, y1] = ARCH[i];
      return y0 + (y1 - y0) * smooth((a - a0) / (a1 - a0));
    }
  }
  return ARCH.at(-1)[1];
}
/** How far a point follows the jaw: 0 = skull, 1 = jaw, fading back to 0 at the foot of the log. */
export function jawWeight(x, y, z) {
  const a = Math.atan2(x, z), yu = upperLip(a);
  const down = smooth(Math.min(1, Math.max(0, (yu - y) / (yu - MOUTH.lower - 0.04))));
  const foot = smooth(Math.min(1, Math.max(0, (y + 2.12) / 0.5)));
  return down * foot;
}
