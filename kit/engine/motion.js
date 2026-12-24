// Motion, curved camera, idle life, and smooth rack-focus DOF helpers.
// Unit contract: Cam.roll is in DEGREES (core.js converts via deg(C.roll)).
// Import in story.js:  import { M, deg, dist3, lerpDof, camFromKeys, idle, blinkAt, walk, q, ramp, lerp, lerp3, clamp, spline } from './motion.js';
export const deg = (d) => (d * Math.PI) / 180;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const ramp = (f, a, b) => (b === a ? (f >= b ? 1 : 0) : clamp((f - a) / (b - a)));
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const q = (x, n = 2) => {
  const k = 10 ** n;
  return Math.round(x * k) / k;
};

export const M = {
  smooth: (t) => { const u = clamp(t); return u * u * u * (u * (u * 6 - 15) + 10); },       // smootherstep (glides)
  easeOut: (t) => 1 - (1 - clamp(t)) ** 3,                                                   // fast start, soft land (burst moves)
  easeIn: (t) => clamp(t) ** 3,
  back: (t, s = 1.7) => { const u = clamp(t) - 1; return u * u * ((s + 1) * u + s) + 1; },   // overshoot then settle (pops, arrivals)
  anticip: (t, s = 0.12) => { const u = clamp(t); return u < 0.25 ? -s * Math.sin((u / 0.25) * Math.PI) : M.back((u - 0.25) / 0.75); }, // wind-up then go
  spring: (tSec, freq = 3, damp = 5) => { const u = Math.max(0, tSec); return 1 - Math.exp(-damp * u) * Math.cos(freq * 2 * Math.PI * u); }, // settle wobble (t in s)
  expoInOut: (t) => { const u = clamp(t); if (u <= 0) return 0; if (u >= 1) return 1; return u < 0.5 ? 0.5 * (2 ** (20 * u - 10)) : 1 - 0.5 * (2 ** (-20 * u + 10)); }, // intense speed-ramp whip
  whip: (t) => { const u = clamp(t); if (u <= 0) return 0; if (u >= 1) return 1; return u < 0.5 ? 0.5 * (2 ** (16 * u - 8)) : 1 - 0.5 * (2 ** (-16 * u + 8)); }, // snappy cinematic whip-pan
  dive: (t) => 1 - (1 - clamp(t)) ** 5,                                                      // fast FPV dive-bomb with buttery quintic brake
};

/** Catmull-Rom 3D spline through control points; u in [0, 1]. */
export const spline = (pts, u) => {
  if (!pts || pts.length === 0) return [0, 0, 0];
  if (pts.length === 1) return [pts[0][0], pts[0][1], pts[0][2]];
  if (pts.length === 2) return lerp3(pts[0], pts[1], clamp(u));
  const n = pts.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const t2 = t * t, t3 = t2 * t;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const axis = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
  return [axis(0), axis(1), axis(2)];
};

/** Keyframed camera {f, pos, look, fov, roll (deg), ease?, path?, lookPath?, fovKick?, bank?}.
 *  Every hold creeps (gentle push-in) so nothing freezes; kicks add decaying impact flip-shakes. */
export const camFromKeys = (K, f, { creep = 0.0012, kicks = [] } = {}) => {
  if (!K || K.length === 0) return { pos: [0, 1.6, 5], look: [0, 1.5, 0], fov: 40, roll: 0 };
  let c;
  if (K.length === 1 || f <= K[0].f) {
    const k0 = K[0];
    c = { pos: [...k0.pos], look: [...k0.look], fov: k0.fov, roll: k0.roll || 0 };
  } else if (f >= K[K.length - 1].f) {
    const kn = K[K.length - 1];
    c = { pos: [...kn.pos], look: [...kn.look], fov: kn.fov, roll: kn.roll || 0 };
  } else {
    let i = 0;
    for (let j = 0; j < K.length - 1; j++) {
      if (f >= K[j].f && f <= K[j + 1].f) { i = j; break; }
    }
    const a = K[i], b = K[i + 1];
    const span = b.f - a.f;
    const rawU = span === 0 ? 1 : clamp((f - a.f) / span);
    const ease = M[b.ease || 'smooth'] || M.smooth;
    const t = span === 0 ? 1 : ease(rawU);
    const pos = b.path && b.path.length > 0 ? spline([a.pos, ...b.path, b.pos], t) : lerp3(a.pos, b.pos, t);
    const look = b.lookPath && b.lookPath.length > 0 ? spline([a.look, ...b.lookPath, b.look], t) : lerp3(a.look, b.look, t);
    const fovPulse = b.fovKick ? b.fovKick * Math.sin(rawU * Math.PI) ** 2 : 0;
    const bankRoll = b.bank ? b.bank * Math.sin(rawU * Math.PI) : 0;
    c = {
      pos,
      look,
      fov: lerp(a.fov, b.fov, t) + fovPulse,
      roll: lerp(a.roll || 0, b.roll || 0, t) + bankRoll,
    };
  }
  c.fov *= 1 - creep * Math.max(0, f - K[0].f) * 0.15;
  for (const k of kicks) {
    const dur = k.dur || 7;
    const d = f - k.f;
    if (d >= 0 && d < dur) {
      const s = (d % 2 ? -1 : 1) * k.a * (1 - d / dur);
      c.look = [c.look[0], c.look[1] + s * 3, c.look[2] + s * 2];
      c.roll = (c.roll || 0) + s * 20;
    }
  }
  return c;
};

/** Blend two camera states { pos, look, fov, roll } smoothly with factor t. */
export const lerpCam = (a, b, t) => ({
  pos: lerp3(a.pos, b.pos, t),
  look: lerp3(a.look, b.look, t),
  fov: lerp(a.fov, b.fov, t),
  roll: lerp(a.roll || 0, b.roll || 0, t),
});

/** Dynamic tracking camera following a moving subject at targetPos [x, y, z]. */
export const camTrack = (targetPos, offset = [0, 2.0, 4.5], { lookOffset = [0, 1.35, 0], fov = 40, roll = 0, lookTarget = null } = {}) => {
  const lt = lookTarget || targetPos;
  return {
    pos: [targetPos[0] + offset[0], targetPos[1] + offset[1], targetPos[2] + offset[2]],
    look: [lt[0] + lookOffset[0], lt[1] + lookOffset[1], lt[2] + lookOffset[2]],
    fov,
    roll,
  };
};

/** Smooth rack-focus interpolation between two DOF states { focus, cInf (or cinf) }. */
export const lerpDof = (a, b, t) => {
  const u = clamp(t);
  const cA = a.cInf ?? a.cinf ?? 0;
  const cB = b.cInf ?? b.cinf ?? 0;
  const c = lerp(cA, cB, u);
  return { focus: lerp(a.focus, b.focus, u), cInf: c, cinf: c };
};

/** Idle life for a card: breathing bob + small sway, deterministic per seed. Use on EVERY on-screen character. */
export const idle = (f, seed = 1) => ({
  bob: 0.006 * Math.sin((f + seed * 11) * 0.11),
  tilt: 1.2 * Math.sin((f + seed * 7) * 0.05),
  headTilt: 1.5 * Math.sin((f + seed * 5) * 0.037 + 1),
});

/** Blink: 4-frame lid every 0.5-2.3 s. */
export const blinkAt = (f, seed = 1) => {
  const per = 38 + (seed * 17) % 31, ph = (f + seed * 13) % per;
  return ph < 2 ? 0.5 : ph < 4 ? 1 : 0;
};

/** Walk: phase for step cycles + planted travel. speed m/s, stride m. */
export const walk = (f, f0, speed = 1.1, stride = 0.8) => {
  const t = Math.max(0, f - f0) / 30;
  return { dist: t * speed, phase: (t * speed / (2 * stride)) % 1 };
};

/** Foot-planted walk cycle synced to Actor3D analytical 2-bone leg IK (zero foot skating during stance).
 *  Use: const w = walkCycle(f, f0, 1.4, 0.56); actor = { z: z0 + w.dist, walkPhase: w.phase, stepLen: w.stepLen, mode: 'march' } */
export const walkCycle = (f, f0, speed = 1.4, stepLen = 0.56, fps = 30) => {
  const t = Math.max(0, f - f0) / fps;
  const dist = t * speed;
  const phase = stepLen > 0 ? (dist / (2 * stepLen)) % 1 : 0;
  return { dist, phase, stepLen };
};

/** Calm RicksClips-style hold pose (near-still per motion.md with micro weight shift only — zero frantic spring bobbing). */
export const idleRicks = (f, seed = 1) => ({
  bob: 0.003 * Math.sin((f + seed * 11) * 0.08),
  bodyTilt: 0.008 * Math.sin((f + seed * 7) * 0.035),
  headTilt: 0.012 * Math.sin((f + seed * 5) * 0.028 + 1),
  headPitch: 0.006 * Math.sin((f + seed * 9) * 0.04 + 0.5),
});

/** Lively 3D idle breathing, gentle sway, and shoulder pulse (visible at 3D metre scale). */
export const idle3D = (f, seed = 1, energy = 1) => ({
  bob: 0.018 * energy * Math.sin((f + seed * 11) * 0.12),
  bodyTilt: 0.036 * energy * Math.sin((f + seed * 7) * 0.055),
  headTilt: 0.052 * energy * Math.sin((f + seed * 5) * 0.043 + 1),
  headPitch: 0.028 * energy * Math.sin((f + seed * 9) * 0.067 + 0.5),
  shrug: 0.010 * energy * (0.5 + 0.5 * Math.sin((f + seed * 11) * 0.12)),
});

/** Surprise / impact reaction pop: 3f anticipation dip -> stretch + jump + delayed hatPop -> spring settle. */
export const reactPop = (f, f0, { dur = 14, amp = 1 } = {}) => {
  const d = f - f0;
  if (d < 0 || d > dur + 18) {
    return { bob: 0, jumpY: 0, squash: 0, headSquash: 0, hatPop: 0, bodyPitch: 0 };
  }
  if (d < 3) {
    const u = Math.sin((d / 3) * Math.PI);
    return {
      bob: -0.04 * amp * u,
      jumpY: 0,
      squash: 0.16 * amp * u,
      headSquash: 0.10 * amp * u,
      hatPop: 0,
      bodyPitch: 0.08 * amp * u,
    };
  }
  const dd = d - 3;
  const span = Math.max(1, dur - 3);
  const t = dd / span;
  const tSec = dd / 30;
  const env = Math.exp(-5.5 * tSec);
  const arc = t < 1 ? Math.sin(t * Math.PI) : 0;
  const hatT = clamp((d - 4) / Math.max(1, dur - 1));
  return {
    bob: 0,
    jumpY: Math.max(0, arc * 0.14 * amp),
    squash: -0.22 * amp * env * Math.cos(3.2 * 2 * Math.PI * tSec),
    headSquash: -0.18 * amp * env * Math.cos(3.0 * 2 * Math.PI * tSec),
    hatPop: hatT > 0 && hatT < 1 ? Math.sin(hatT * Math.PI) * 0.16 * amp : 0,
    bodyPitch: -0.14 * amp * env * (t < 1 ? Math.sin(t * Math.PI) : 0),
  };
};

/** Anticipation -> lunge strike -> hold -> recover cycle for thrusts, pushes, and impacts. */
export const lungeAnim = (f, f0, { windup = 8, strike = 4, hold = 12, recover = 10, dir = 1 } = {}) => {
  const d = f - f0;
  const t1 = windup, t2 = t1 + strike, t3 = t2 + hold, t4 = t3 + recover;
  if (d < 0 || d > t4) {
    return { active: false, hit: false, tStrike: 0, bodyPitch: 0, bodyYaw: 0, squash: 0, shiftX: 0, shiftZ: 0 };
  }
  if (d < t1) {
    const u = M.smooth(d / Math.max(1, windup));
    return { active: true, hit: false, tStrike: 0, bodyPitch: -0.12 * u, bodyYaw: -0.24 * dir * u, squash: 0.14 * u, shiftX: -0.14 * dir * u, shiftZ: -0.06 * u };
  }
  if (d < t2) {
    const u = M.easeOut((d - t1) / Math.max(1, strike));
    return { active: true, hit: u >= 0.75, tStrike: u, bodyPitch: lerp(-0.12, 0.24, u), bodyYaw: lerp(-0.24, 0.20, u) * dir, squash: lerp(0.14, -0.16, u), shiftX: lerp(-0.14, 0.34, u) * dir, shiftZ: lerp(-0.06, 0.14, u) };
  }
  if (d < t3) {
    const k = (d - t2) / Math.max(1, hold);
    const vib = Math.sin((d - t2) * 2.2) * 0.03 * (1 - k);
    return { active: true, hit: true, tStrike: 1, bodyPitch: 0.24 + vib, bodyYaw: 0.20 * dir, squash: -0.06 * (1 - k), shiftX: (0.34 + vib) * dir, shiftZ: 0.14 };
  }
  const u = M.smooth((d - t3) / Math.max(1, recover));
  return { active: true, hit: false, tStrike: 1 - u, bodyPitch: lerp(0.24, 0, u), bodyYaw: lerp(0.20 * dir, 0, u), squash: 0, shiftX: lerp(0.34 * dir, 0, u), shiftZ: lerp(0.14, 0, u) };
};

/** Rhythmic cartoon belly-laugh animation (shoulder bounce, head-back pitch, squash pulse, mouthOpen). */
export const laughAnim = (f, seed = 1, amp = 1) => {
  const c = Math.sin((f + seed * 3) * 0.58);
  return {
    bob: Math.abs(c) * 0.045 * amp,
    bodyPitch: (-0.12 + c * 0.06) * amp,
    headPitch: (-0.18 + c * 0.10) * amp,
    squash: -c * 0.10 * amp,
    shrug: Math.max(0, c) * 0.032 * amp,
    mouthOpen: clamp(0.35 + 0.65 * (0.5 + 0.5 * c), 0, 1),
  };
};

/** Syllable-paced talking mouthOpen + subtle head accents; optionally gated by work/words.json intervals. */
export const talkAnim = (f, active = true, seed = 1, words = null, fps = 30) => {
  let speaking = Boolean(active);
  if (speaking && Array.isArray(words) && words.length > 0) {
    const tSec = f / fps;
    speaking = words.some((w) => tSec >= (w.start ?? w.s ?? 0) - 0.02 && tSec <= (w.end ?? w.e ?? 0) + 0.04);
  }
  if (!speaking) return { speaking: false, mouthOpen: 0, headPitch: 0, headTilt: 0, bob: 0 };
  const wave = 0.5 + 0.38 * Math.sin(f * 0.72 + seed * 2.1) + 0.22 * Math.cos(f * 1.19 + seed * 1.3);
  const mouthOpen = clamp(0.15 + 0.85 * clamp(wave), 0, 1);
  return {
    speaking: true,
    mouthOpen,
    headPitch: 0.045 * Math.sin(f * 0.34 + seed),
    headTilt: 0.035 * Math.cos(f * 0.23 + seed * 1.7),
    bob: 0.012 * Math.abs(Math.sin(f * 0.34 + seed)),
  };
};

/** Saccadic eye-dart [look, lookY] with delayed headYaw follow-through (eyes lead, head follows). */
export const lookDart = (f, stops, { hold = 28, snap = 4, headLag = 3 } = {}) => {
  if (!stops || stops.length === 0) return { look: 0, lookY: 0, headYaw: 0 };
  const get = (idx) => {
    const s = stops[((idx % stops.length) + stops.length) % stops.length];
    return Array.isArray(s) ? [s[0] || 0, s[1] || 0] : [s.look || 0, s.lookY || 0];
  };
  const evalAt = (ff, sn) => {
    const k = Math.max(0, Math.floor(ff / hold));
    const local = ff - k * hold;
    const prev = get(Math.max(0, k - 1)), cur = get(k);
    const u = M.easeOut(ramp(local, 0, sn));
    return [lerp(prev[0], cur[0], u), lerp(prev[1], cur[1], u)];
  };
  const [look, lookY] = evalAt(Math.max(0, f), snap);
  const [hx] = evalAt(Math.max(0, f - headLag), Math.max(snap, Math.round(snap * 2.2)));
  return { look, lookY, headYaw: hx * 0.28 };
};

/** Select active beat from a declarative timeline [{ f, expr, armL, armR, ... }] with eased transition factor t. */
export const beatSwitch = (f, beats, { trans = 8, ease = 'back' } = {}) => {
  if (!beats || beats.length === 0) return { prev: {}, cur: {}, t: 1, rawT: 1, index: 0 };
  let idx = 0;
  for (let i = 0; i < beats.length; i++) {
    if (f >= beats[i].f) idx = i;
    else break;
  }
  const cur = beats[idx];
  const prev = beats[Math.max(0, idx - 1)];
  const span = cur.trans ?? trans;
  const rawT = idx === 0 ? 1 : ramp(f, cur.f, cur.f + span);
  const easeFn = M[cur.ease || ease] || M.back;
  return { prev, cur, t: idx === 0 ? 1 : easeFn(rawT), rawT, index: idx };
};
