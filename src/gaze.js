// Decides where the tiki looks and how the lids, pupils and head follow. Pure logic, no three.js,
// so tests can run it. Angles are radians in body space; yaw + is the viewer's right.
//
// Eyes jump (saccades: about 21 ms + 2.2 ms per degree) or, for a moving thing, glide (pursuit).
// The head is wood: it follows late and slowly, and the eyes counter-turn while it moves, so gaze
// stays put on the target.
const DEG = Math.PI / 180;
export const MOODS = {
  // open/low: lid heights; tilt + drops the inner corner; pupil: radius in radians
  calm:       { open: 0.095, low: 0.095, tilt: 0.00, brow: 0.0, frown: 0.0, squint: 0.0, pupil: 0.137, blink: 4.2, dart: 1 },
  fierce:     { open: 0.150, low: 0.085, tilt: 0.09, brow: -0.7, frown: 1.0, squint: 0.55, pupil: 0.105, blink: 8, dart: 0.4 },
  startled:   { open: 0.250, low: 0.125, tilt: -0.02, brow: 1.0, frown: -0.6, squint: -0.3, pupil: 0.100, blink: 6, dart: 1.6 },
  sleepy:     { open: 0.045, low: 0.085, tilt: -0.03, brow: -0.15, frown: 0.0, squint: 0.0, pupil: 0.150, blink: 2.2, dart: 0.3 },
  suspicious: { open: 0.075, low: 0.045, tilt: 0.05, brow: -0.35, frown: 0.6, squint: 1.0, pupil: 0.125, blink: 7, dart: 2.2 },
};
export const saccadeSeconds = (deg) => 0.021 + 0.0022 * Math.abs(deg);
const jerk = (t) => t * t * t * (10 + t * (6 * t - 15));
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

export class Gaze {
  constructor(rand = Math.random) {
    this.rand = rand; this.t = 0; this.mood = 'calm'; this.m = { ...MOODS.calm };
    this.yaw = 0; this.pitch = 0; this.head = { yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0 };
    this.sac = null; this.nextSac = 0; this.aim = 'viewer'; this.aimUntil = 2; this.offset = [0, 0]; this.fixAt = 0; this.micro = [0, 0];
    this.blinkAt = 1.8; this.blinkT = -1; this.blink = 0; this.blinkAgain = false; this.prev = null; this.vel = [0, 0];
    this.pursuing = false; this.speaking = false; this.accent = 0; this.pupilKick = 0; this.count = { saccades: 0, blinks: 0 };
  }
  setMood(name) { if (!MOODS[name] || name === this.mood) return; this.mood = name; if (name === 'startled') this.pupilKick = -0.03; else this.startBlink(); }
  startBlink(double = false) { if (this.blinkT < 0 && (double || this.t - (this.lastBlink ?? -9) > 1.7)) { this.lastBlink = this.t; this.blinkT = 0; this.count.blinks++; } }
  /** People look away as they start a sentence and come back near its end. */
  speechStart() { this.speaking = true; this.avert(0.45 + this.rand() * 0.5); }
  speechPause() { if (this.rand() < 0.45) this.startBlink(); if (this.rand() < 0.35) this.avert(0.4 + this.rand() * 0.4); else { this.aim = 'viewer'; this.aimUntil = this.t + 2; } }
  speechEnd() { this.speaking = false; this.aim = 'viewer'; this.aimUntil = this.t + 2.5; this.startBlink(); }
  avert(sec) { this.aim = 'away'; this.aimUntil = this.t + sec; const s = this.rand() < 0.5 ? -1 : 1; this.offset = [s * (14 + this.rand() * 14) * DEG, (4 + this.rand() * 10) * DEG]; }

  /** target: { viewer: [yaw, pitch], cursor: [yaw, pitch] | null, cursorAge: seconds since it moved } */
  update(dt, target) {
    dt = Math.min(dt, 0.05); this.t += dt; const { rand, m } = this, M = MOODS[this.mood];
    for (const k in M) m[k] += (M[k] - m[k]) * ease(dt, k === 'open' && this.mood === 'startled' ? 0.05 : 0.16);

    // What to look at.
    if (this.t > this.aimUntil) {
      if (this.aim !== 'viewer' || rand() > 0.3 * m.dart) { this.aim = 'viewer'; this.aimUntil = this.t + (1.4 + rand() * 3.2) / Math.max(0.5, m.dart); this.offset = [0, 0]; }
      else { this.aim = 'away'; this.aimUntil = this.t + 0.5 + rand() * 1.1; this.offset = [(rand() - 0.5) * 70 * DEG, (rand() - 0.55) * 26 * DEG]; }
    }
    const useCursor = target.cursor && target.cursorAge < 2.2 && !(this.speaking && this.aim === 'away');
    let goal = useCursor ? target.cursor : [target.viewer[0] + this.offset[0], target.viewer[1] + this.offset[1]];
    if (!useCursor && this.aim === 'viewer') { // scan the viewer's face: small hops between a few points
      if (this.t > this.fixAt) { this.fixAt = this.t + 0.35 + rand() * 1.1; this.micro = [(rand() - 0.5) * 4.5 * DEG, (rand() - 0.5) * 3 * DEG]; }
      goal = [goal[0] + this.micro[0], goal[1] + this.micro[1]];
    }

    // Target speed, for pursuit.
    if (this.prev && useCursor) for (let i = 0; i < 2; i++) this.vel[i] += ((goal[i] - this.prev[i]) / dt - this.vel[i]) * ease(dt, 0.06); else this.vel = [0, 0];
    this.prev = goal; const speed = Math.hypot(...this.vel) / DEG;

    const ex = goal[0] - this.yaw, ey = goal[1] - this.pitch, err = Math.hypot(ex, ey) / DEG;
    this.pursuing = false;
    if (this.sac) {
      const s = this.sac; s.t += dt; const k = jerk(Math.min(1, s.t / s.d)); this.yaw = s.a[0] + (s.b[0] - s.a[0]) * k; this.pitch = s.a[1] + (s.b[1] - s.a[1]) * k;
      if (s.t >= s.d) { this.sac = null; this.nextSac = this.t + (s.big ? 0.13 : 0.18) + rand() * 0.07; } // refractory gap
    } else if (err > (speed > 3 ? 4 : 1.1) && this.t > this.nextSac) {
      const g = err > 8 ? 0.91 + rand() * 0.06 : 1; // big jumps land short, then correct
      this.sac = { t: 0, d: saccadeSeconds(err), a: [this.yaw, this.pitch], b: [this.yaw + ex * g, this.pitch + ey * g], big: err > 8 }; this.count.saccades++;
      if (err > 20 && rand() < 0.4) this.startBlink();
    } else if (speed > 1.5 && speed < 60) {
      this.pursuing = true; const cap = Math.min(1, 38 / speed) * 0.93; this.yaw += this.vel[0] * cap * dt + ex * ease(dt, 0.5); this.pitch += this.vel[1] * cap * dt + ey * ease(dt, 0.5);
    }

    // Head: slow, damped, only takes up part of the turn.
    const H = this.head, want = [clamp(this.yaw * 0.55, -0.42, 0.42), clamp(this.pitch * 0.4, -0.16, 0.16)];
    H.vy += ((want[0] - H.yaw) * 15 - H.vy * 6.8) * dt; H.yaw += H.vy * dt;
    H.vp += ((want[1] + this.accent * -0.035 - H.pitch) * 26 - H.vp * 8) * dt; H.pitch += H.vp * dt;
    H.roll += ((this.mood === 'suspicious' ? 0.05 : 0) + Math.sin(this.t * 0.37) * 0.008 - H.yaw * 0.06 - H.roll) * ease(dt, 0.5);

    // Blinks: down fast, up slower.
    this.blinkAt -= dt * (this.speaking ? 1.5 : 1);
    if (this.blinkAt < 0) { this.startBlink(this.doubling); this.doubling = false; this.blinkAt = -Math.log(1 - rand() * 0.95) * m.blink * 0.75 + m.blink * 0.3; this.blinkAgain = rand() < 0.12; }
    if (this.blinkT >= 0) {
      this.blinkT += dt; const slow = this.mood === 'sleepy' ? 2.6 : 1, b = this.blinkT / slow;
      this.blink = b < 0.075 ? jerk(b / 0.075) : b < 0.1 ? 1 : b < 0.31 ? 1 - jerk(Math.pow((b - 0.1) / 0.21, 0.72)) : 0;
      if (b >= 0.31) { this.blinkT = -1; this.blink = 0; if (this.blinkAgain) { this.blinkAgain = false; this.doubling = true; this.blinkAt = 0.06; } }
    }

    // Pupils never hold still; they open with interest and effort.
    this.pupilKick *= Math.exp(-dt / 0.9);
    const hippus = 0.006 * Math.sin(this.t * 1.7) + 0.004 * Math.sin(this.t * 2.9 + 1) + 0.003 * Math.sin(this.t * 0.6);
    const pupil = m.pupil + hippus + this.pupilKick + (this.speaking ? 0.008 : 0) + this.accent * 0.01;

    const relPitch = this.pitch - H.pitch; // lids ride with the eye when it looks up or down
    return { yaw: this.yaw, pitch: this.pitch, head: H, blink: this.blink, pupil,
      upper: Math.max(0, m.open + clamp(relPitch, -0.35, 0.35) * 0.2 + this.accent * 0.03), lower: Math.max(0, m.low - clamp(relPitch, -0.35, 0.35) * 0.09 - this.blink * 0.018),
      tilt: m.tilt, brow: m.brow + this.accent * 0.75 + relPitch * 0.5 - this.blink * 0.12, frown: m.frown, squint: m.squint + this.blink * 0.3 };
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
