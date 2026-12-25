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

/** Normalized cumulative Gaussian speed table so a camera move accelerates smoothly to ONE peak and eases out. */
export const gaussianBell = (lengthFrames, center = 0.5, sigma = 0.2, floor = 0) => {
  const n = Math.max(1, Math.round(lengthFrames));
  const sig = Math.max(1e-4, sigma);
  const arr = [0];
  let sum = 0;
  for (let i = 1; i <= n; i++) {
    const u = (i - 0.5) / n;
    const d = (u - center) / sig;
    sum += floor + Math.exp(-0.5 * d * d);
    arr.push(sum);
  }
  const inv = sum > 1e-12 ? 1 / sum : 1 / n;
  return arr.map((v, i) => (sum > 1e-12 ? v * inv : i / n));
};

/** Linearly sample a normalized bell table at fractional `frameOffset` (0 .. table.length - 1). */
export const sampleBell = (table, frameOffset) => {
  if (!table || table.length === 0) return 0;
  if (table.length === 1) return table[0];
  const maxIdx = table.length - 1;
  const x = clamp(frameOffset, 0, maxIdx);
  const i0 = Math.floor(x);
  const i1 = Math.min(maxIdx, i0 + 1);
  return table[i0] + (table[i1] - table[i0]) * (x - i0);
};

/** 1-frame impact zoom accent (+1.7% to +2.7% zoom on exact hitF, returning to baseline on hitF + 1). */
export const zoomAccent = (fov, f, hitF, pct = 2.2) =>
  Math.abs(f - hitF) < 0.5 ? fov / (1 + pct / 100) : fov;

/** Keyframed camera {f, pos, look, fov, roll (deg), ease?, path?, lookPath?, fovKick?, bank?}.
 *  Every hold creeps (gentle push-in) so nothing freezes; `accents` adds clean 1-frame impact zooms
 *  (preferred over legacy 7-frame `kicks` flip-shakes). */
export const camFromKeys = (K, f, { creep = 0.0012, kicks = [], accents = [] } = {}) => {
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
  for (const a of accents) {
    if (a && typeof a.f === 'number') c.fov = zoomAccent(c.fov, f, a.f, a.pct ?? 2.2);
  }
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

/** Blend two camera states { pos, look, fov, roll, lensK? } smoothly with factor t. */
export const lerpCam = (a, b, t) => {
  const out = {
    pos: lerp3(a.pos, b.pos, t),
    look: lerp3(a.look, b.look, t),
    fov: lerp(a.fov, b.fov, t),
    roll: lerp(a.roll || 0, b.roll || 0, t),
  };
  if (a.lensK !== undefined || b.lensK !== undefined) {
    out.lensK = lerp(a.lensK || 0, b.lensK || 0, t);
  }
  return out;
};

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

// ---------- Word-anchored timing, 9-viseme syllable lip-sync & blink-hidden expression swap ----------
const _cleanWord = (s) => String(s || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');

function _normalizeWords(raw, fps = 30) {
  const list = Array.isArray(raw)
    ? raw
    : (raw && Array.isArray(raw.words) ? raw.words : (raw && Array.isArray(raw.subtitles) ? raw.subtitles : []));
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rawText = String(item.w ?? item.word ?? item.t ?? item.text ?? '').trim();
    if (!rawText) continue;
    const f0 = item.f0 !== undefined ? Number(item.f0) : Math.round(Number(item.s ?? item.start ?? 0) * fps);
    const f1 = item.f1 !== undefined ? Number(item.f1) : Math.max(f0 + 1, Math.round(Number(item.e ?? item.end ?? 0) * fps));
    const tokens = rawText.split(/\s+/).filter(Boolean);
    if (tokens.length <= 1) {
      out.push({ text: rawText, clean: _cleanWord(rawText), f0, f1 });
    } else {
      const span = Math.max(1, f1 - f0);
      tokens.forEach((tok, idx) => {
        const a = f0 + (span * idx) / tokens.length;
        const b = f0 + (span * (idx + 1)) / tokens.length;
        out.push({ text: tok, clean: _cleanWord(tok), f0: Math.round(a), f1: Math.max(Math.round(a) + 1, Math.round(b)) });
      });
    }
  }
  return out;
}

/** Find the start frame of the Nth occurrence (1-indexed) of a word in work/words.json or subtitles.json. */
export const wordFrame = (words, query, occurrence = 1, fps = 30) => {
  const target = _cleanWord(query);
  if (!target) return -1;
  const list = _normalizeWords(words, fps);
  let seen = 0;
  for (const w of list) {
    if (w.clean === target) {
      seen++;
      if (seen === occurrence) return w.f0;
    }
  }
  return -1;
};

/** Bind a word list once and anchor beats cleanly: const clk = createWordClock(words); clk.W('boom'), clk.at('boom', -4). */
export const createWordClock = (words, fps = 30) => {
  const norm = _normalizeWords(words, fps);
  const W = (query, occurrence = 1) => {
    const target = _cleanWord(query);
    if (!target) return -1;
    let seen = 0;
    for (const w of norm) {
      if (w.clean === target) {
        seen++;
        if (seen === occurrence) return w.f0;
      }
    }
    return -1;
  };
  const at = (query, offsetF = 0, occurrence = 1) => {
    const base = W(query, occurrence);
    return base < 0 ? -1 : base + offsetF;
  };
  const span = (w0, w1, occ0 = 1, occ1 = 1) => [W(w0, occ0), W(w1, occ1)];
  return { words: norm, W, at, span };
};

function _syllables(word) {
  const clean = _cleanWord(word);
  const out = [];
  const re = /([^aeiouy]*)([aeiouy]+)/g;
  let m;
  while ((m = re.exec(clean))) {
    const cons = m[1], v = m[2][0];
    const vowel = v === 'a' ? 'A' : v === 'e' ? 'E' : (v === 'i' || v === 'y') ? 'I' : v === 'o' ? 'O' : 'U';
    const close = /[mbp]/.test(cons) ? 'M' : /[fv]/.test(cons) ? 'F' : /[lntd]/.test(cons) ? 'L' : null;
    out.push({ vowel, close });
  }
  return out.length ? out : [{ vowel: 'E', close: null }];
}

/** Pure 9-viseme syllable lip-sync at frame f driven by work/words.json ({ w, s, e } or { t, f0, f1 }). */
export const visemeAt = (f, words, fps = 30) => {
  const list = Array.isArray(words) && words.length > 0 && words[0] && words[0].clean !== undefined
    ? words
    : _normalizeWords(words, fps);
  for (const w of list) {
    if (f < w.f0 || f >= w.f1) continue;
    const syls = _syllables(w.clean || w.text);
    const dur = (w.f1 - w.f0) / syls.length;
    const idx = Math.min(syls.length - 1, Math.floor((f - w.f0) / dur));
    const s = syls[idx];
    const viseme = s.close && dur >= 2 && (f - (w.f0 + idx * dur)) < 1 ? s.close : s.vowel;
    return { viseme, speaking: true, word: w.text };
  }
  return { viseme: 'closed', speaking: false, word: '' };
};

/** Hide an expression swap inside a natural blink (t in 0..1): blink peaks at t=0.42 where expr flips cleanly. */
export const swapExpr = (exprA, exprB, t) => {
  const q = clamp(t, 0, 1);
  if (q <= 0) return { expr: exprA, blink: 0, mouthScale: 1 };
  if (q >= 1) return { expr: exprB, blink: 0, mouthScale: 1 };
  const blink = q < 0.25 ? 0 : q < 0.42 ? (q - 0.25) / 0.17 : q < 0.60 ? 1 - (q - 0.42) / 0.18 : 0;
  const mouthScale = q < 0.50 ? 1 : q < 0.68 ? 1 - 0.4 * ((q - 0.50) / 0.18) : 0.6 + 0.4 * clamp((q - 0.68) / 0.22);
  return { expr: q < 0.42 ? exprA : exprB, blink, mouthScale };
};

// ---------- Advanced pure-math camera choreography (whipCam SLERP, viajeCam Hermite, orbitCam, pushCam, fgPos) ----------
const _vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const _vLen = (v) => Math.hypot(v[0], v[1], v[2]);
const _vNorm = (v) => { const l = _vLen(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const _vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const _vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function _slerpDir(da, db, k) {
  const dot = clamp(_vDot(da, db), -1, 1);
  if (dot > 0.9999) return _vNorm(lerp3(da, db, k));
  const theta = Math.acos(dot);
  let axis = _vCross(da, db);
  if (_vLen(axis) < 1e-6) {
    // 180-degree opposite view: rotate horizontally around world Y
    axis = _vCross(da, Math.abs(da[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  }
  axis = _vNorm(axis);
  const ang = theta * k, c = Math.cos(ang), s = Math.sin(ang);
  const cr = _vCross(axis, da), d = _vDot(axis, da);
  return _vNorm([
    da[0] * c + cr[0] * s + axis[0] * d * (1 - c),
    da[1] * c + cr[1] * s + axis[1] * d * (1 - c),
    da[2] * c + cr[2] * s + axis[2] * d * (1 - c),
  ]);
}

/** Whip-pan between two cameras along a spherical gaze arc (SLERP direction rather than linear look lerp). */
export const whipCam = (camA, camB, t) => {
  const u = clamp(t, 0, 1);
  const k = u * u * (3 - 2 * u);
  const va = _vSub(camA.look, camA.pos), vb = _vSub(camB.look, camB.pos);
  const da = _vNorm(va), db = _vNorm(vb);
  const dir = _slerpDir(da, db, k);
  const pos = lerp3(camA.pos, camB.pos, k);
  const dist = lerp(_vLen(va) || 1, _vLen(vb) || 1, k);
  return {
    pos,
    look: [pos[0] + dir[0] * dist, pos[1] + dir[1] * dist, pos[2] + dir[2] * dist],
    fov: lerp(camA.fov ?? 40, camB.fov ?? 40, k),
    roll: lerp(camA.roll ?? 0, camB.roll ?? 0, k),
    lensK: lerp(camA.lensK ?? camA.ojo ?? 0, camB.lensK ?? camB.ojo ?? 0, k),
    whip: Math.sin(Math.PI * u),
  };
};

/** Continuous multi-keyframe camera journey using non-uniform Catmull-Rom Hermite tangents.
 *  Set stop: true on any keyframe to zero its tangent and prevent overshoot near walls/tables. */
export const viajeCam = (keys, f) => {
  if (!keys || keys.length === 0) return { pos: [0, 1.6, 5], look: [0, 1.5, 0], fov: 40, roll: 0, lensK: 0 };
  const K = [...keys].sort((a, b) => a.f - b.f);
  const n = K.length;
  if (n === 1) {
    const k0 = K[0];
    return { pos: [...k0.pos], look: [...k0.look], fov: k0.fov ?? 40, roll: k0.roll ?? k0.giro ?? 0, lensK: k0.lensK ?? k0.ojo ?? 0 };
  }
  const tan = (get, i) => {
    if (K[i].stop || K[i].para) return [0, 0, 0];
    const p = get(K[i]);
    const a = i > 0 ? get(K[i - 1]) : null;
    const b = i < n - 1 ? get(K[i + 1]) : null;
    if (a && b) {
      const d0 = Math.max(1e-6, K[i].f - K[i - 1].f);
      const d1 = Math.max(1e-6, K[i + 1].f - K[i].f);
      return [0, 1, 2].map((j) => (((p[j] - a[j]) / d0) * d1 + ((b[j] - p[j]) / d1) * d0) / (d0 + d1));
    }
    if (b) {
      const d1 = Math.max(1e-6, K[i + 1].f - K[i].f);
      return [0, 1, 2].map((j) => (b[j] - p[j]) / d1);
    }
    const d0 = Math.max(1e-6, K[i].f - K[i - 1].f);
    return [0, 1, 2].map((j) => (p[j] - a[j]) / d0);
  };
  const herm = (a, b, ta, tb, u, d) => {
    const u2 = u * u, u3 = u2 * u;
    return [0, 1, 2].map((j) =>
      (2 * u3 - 3 * u2 + 1) * a[j]
      + (u3 - 2 * u2 + u) * d * ta[j]
      + (-2 * u3 + 3 * u2) * b[j]
      + (u3 - u2) * d * tb[j]);
  };
  const x = clamp(f, K[0].f, K[n - 1].f);
  let i = 0;
  while (i < n - 2 && x >= K[i + 1].f) i++;
  const A = K[i], B = K[Math.min(i + 1, n - 1)];
  const d = Math.max(1e-6, B.f - A.f);
  const u = clamp((x - A.f) / d, 0, 1);
  const s = u * u * (3 - 2 * u);
  const tpA = tan((k) => k.pos, i), tpB = tan((k) => k.pos, Math.min(i + 1, n - 1));
  const tmA = tan((k) => k.look, i), tmB = tan((k) => k.look, Math.min(i + 1, n - 1));
  const fovA = A.fov ?? 40, fovB = B.fov ?? fovA;
  const rollA = A.roll ?? A.giro ?? 0, rollB = B.roll ?? B.giro ?? rollA;
  const lensA = A.lensK ?? A.ojo ?? 0, lensB = B.lensK ?? B.ojo ?? lensA;
  return {
    pos: herm(A.pos, B.pos, tpA, tpB, u, d),
    look: herm(A.look, B.look, tmA, tmB, u, d),
    fov: lerp(fovA, fovB, s),
    roll: lerp(rollA, rollB, s),
    lensK: lerp(lensA, lensB, s),
  };
};

const _camEase = (u, ease = 'smooth') => {
  const x = clamp(u, 0, 1);
  if (ease === 'linear' || ease === 'none') return x;
  if (typeof ease === 'function') return ease(x);
  return (M[ease] || M.smooth)(x);
};

/** Orbit around `center` at radius r and height offset h, sweeping azimuth az0 -> az1 (degrees, 0 = +Z). */
export const orbitCam = (center, r, h, az0, az1, u, opts = {}) => {
  const k = _camEase(u, opts.ease);
  const a = deg(lerp(az0, az1, k));
  const rr = lerp(r, opts.r1 ?? r, k);
  const hh = lerp(h, opts.h1 ?? h, k);
  return {
    pos: [center[0] + Math.sin(a) * rr, center[1] + hh, center[2] + Math.cos(a) * rr],
    look: [...center],
    fov: lerp(opts.fov ?? 44, opts.fov1 ?? opts.fov ?? 44, k),
    roll: lerp(opts.roll ?? 0, opts.roll1 ?? opts.roll ?? 0, k),
    lensK: lerp(opts.lensK ?? 0, opts.lensK1 ?? opts.lensK ?? 0, k),
  };
};

/** Push-in (positive frac) or pull-back (negative frac) along the line from `from` to `look`. */
export const pushCam = (from, look, frac, u, opts = {}) => {
  const k = _camEase(u, opts.ease);
  return {
    pos: lerp3(from, look, frac * k),
    look: [...look],
    fov: lerp(opts.fov ?? 44, opts.fov1 ?? opts.fov ?? 44, k),
    roll: lerp(opts.roll ?? 0, opts.roll1 ?? opts.roll ?? 0, k),
    lensK: lerp(opts.lensK ?? 0, opts.lensK1 ?? opts.lensK ?? 0, k),
  };
};

/** Floor [x, z] coordinate `dist` metres ahead of camera and `side` metres to screen-right (for foreground framing props). */
export const fgPos = (cam, dist, side = 0) => {
  let fx = cam.look[0] - cam.pos[0];
  let fz = cam.look[2] - cam.pos[2];
  const l = Math.hypot(fx, fz);
  if (l > 1e-6) { fx /= l; fz /= l; } else { fx = 0; fz = -1; }
  const rx = -fz, rz = fx;
  return [cam.pos[0] + fx * dist + rx * side, cam.pos[2] + fz * dist + rz * side];
};

/** Subtle deterministic handheld camera breathing (1-2 cm) with optional seamless loop taper at start/end. */
export const handheldDrift = (cam, f, { amp = 0.012, lookScale = 1.5, loopTotal = 0, taperFrames = 24 } = {}) => {
  const env = loopTotal > 0
    ? Math.min(1, clamp(f / Math.max(1, taperFrames)), clamp((loopTotal - f) / Math.max(1, taperFrames)))
    : 1;
  const a = amp * env;
  const pulse = (t, s) => [
    s * Math.sin(t * 0.071 + 1.3) + 0.5 * s * Math.sin(t * 0.173),
    0.7 * s * Math.sin(t * 0.093 + 0.4),
    s * Math.sin(t * 0.057 + 2.1),
  ];
  const p = pulse(f, a);
  const m = pulse(f + 400, a * lookScale);
  const look = cam.look || cam.mira || [0, 0, 0];
  return {
    ...cam,
    pos: [cam.pos[0] + p[0], cam.pos[1] + p[1], cam.pos[2] + p[2]],
    look: [look[0] + m[0], look[1] + m[1], look[2] + m[2]],
  };
};

/** Place a look point at fixed distance `dist` along the ray from `pos` toward a distant `target` (prevents look-lerp explosions). */
export const lookToward = (pos, target, dist = 9) => {
  const d = _vNorm(_vSub(target, pos));
  return [pos[0] + d[0] * dist, pos[1] + d[1] * dist, pos[2] + d[2] * dist];
};

/** Geometric-progression flight between distant locations so subject screen-size grows at a constant visual rate. */
export const flyCam = (f, f0, f1, posA, posB, lookA, lookB, opts = {}) => {
  const s = _camEase(ramp(f, f0, f1), opts.ease ?? 'linear');
  const mA = typeof lookA === 'function' ? lookA(f) : lookA;
  const mB = typeof lookB === 'function' ? lookB(f) : lookB;
  const dA = Math.max(1e-4, dist3(posA, mA));
  const dB = Math.max(1e-4, dist3(posB, mB));
  const d = dA * Math.pow(dB / dA, s);
  const kPos = Math.abs(dB - dA) > 1e-6 ? (d - dA) / (dB - dA) : s;
  const lookPow = opts.lookPow ?? 1;
  const e = s * s * (3 - 2 * s);
  const kLook = lookPow < 0 ? kPos : Math.pow(e, lookPow);
  const out = {
    pos: lerp3(posA, posB, kPos),
    look: lerp3(mA, mB, kLook),
    fov: lerp(opts.fovA ?? opts.fov ?? 44, opts.fovB ?? opts.fov ?? 44, s),
    roll: lerp(opts.rollA ?? opts.roll ?? 0, opts.rollB ?? opts.roll ?? 0, s),
  };
  if (opts.lensKA !== undefined || opts.lensKB !== undefined || opts.lensK !== undefined) {
    out.lensK = lerp(opts.lensKA ?? opts.lensK ?? 0, opts.lensKB ?? opts.lensK ?? 0, s);
  }
  return out;
};

/** Pure-3D mathematical camera smoothness check per shot (zero optical-flow noise, runs pre-render in ms).
 *  Verifies: dead camera <= maxDeadFrames, 0 shakes (pos/aim/roll reversals), 0 sudden jumps
 *  (allowing at most maxAccentsPerShot valid 1-frame impact zoom accents), and <= 1 speed bell peak per shot. */
export const checkCameraCurves = (camAt, shots, opts = {}) => {
  const maxDead = opts.maxDeadFrames ?? 13;
  const maxFovStep = opts.maxFovStepDeg ?? 2.5;
  const maxAimStep = opts.maxAimStepDeg ?? 8.0;
  const maxAccents = opts.maxAccentsPerShot ?? 1;
  const maxAccentPct = opts.maxAccentZoomPct ?? 3.5;
  const failures = [];
  const reports = [];

  for (const shot of shots || []) {
    const id = String(shot.id ?? shot.name ?? 'shot');
    const start = shot.a ?? shot.start ?? 0;
    const end = shot.b ?? shot.end ?? start;
    const len = end - start + 1;
    if (len < 3) continue;

    const poses = new Array(len);
    for (let i = 0; i < len; i++) {
      const c = camAt(start + i, id) || {};
      const pos = c.pos || [0, 0, 0];
      const look = c.look || c.mira || [0, 0, -1];
      poses[i] = {
        pos,
        dir: _vNorm(_vSub(look, pos)),
        fov: c.fov ?? 40,
        roll: c.roll ?? c.giro ?? 0,
      };
    }

    // Detect clean 1-frame zoom-in accents that return to baseline on the next frame.
    const accentIndices = [];
    for (let k = 1; k < len - 1; k++) {
      const fPrev = poses[k - 1].fov;
      const fCur = poses[k].fov;
      const fNext = poses[k + 1].fov;
      const dIn = fCur - fPrev;
      const dOut = fNext - fCur;
      if (dIn < -0.35 && dOut > 0.35 && Math.abs(fNext - fPrev) <= maxFovStep) {
        const baseFov = 0.5 * (fPrev + fNext);
        const zoomPct = ((baseFov / Math.max(1e-4, fCur)) - 1) * 100;
        if (zoomPct >= 0.8 && zoomPct <= maxAccentPct) accentIndices.push(k);
      }
    }
    const allowedAccents = new Set(accentIndices.slice(0, maxAccents));
    if (accentIndices.length > maxAccents) {
      failures.push(`${id}: ${accentIndices.length} zoom accents (max ${maxAccents} per shot)`);
    }

    const speeds = [];
    let jumps = 0;
    let shakes = 0;
    let deadRun = 0;
    let longestDead = 0;
    let prevDp = null;
    let prevPosStep = 0;
    let prevDDir = null;
    let prevAimDeg = 0;
    let prevDRoll = 0;

    for (let i = 1; i < len; i++) {
      const f = start + i;
      const prev = poses[i - 1];
      const cur = poses[i];
      const dp = _vSub(cur.pos, prev.pos);
      const posStep = _vLen(dp);
      const aimDeg = Math.acos(clamp(_vDot(prev.dir, cur.dir), -1, 1)) * (180 / Math.PI);
      const dDir = _vSub(cur.dir, prev.dir);
      const fovStep = Math.abs(cur.fov - prev.fov);
      const dRoll = cur.roll - prev.roll;
      const speed = posStep * 100 + aimDeg * 12 + fovStep * 10;

      speeds.push(speed);
      if (speed < 0.05) {
        deadRun++;
        if (deadRun > longestDead) longestDead = deadRun;
      } else {
        deadRun = 0;
      }

      const isAccentEdge = allowedAccents.has(i) || allowedAccents.has(i - 1);
      if (!shot.allowWhip) {
        if ((!isAccentEdge && fovStep > maxFovStep) || aimDeg > maxAimStep) {
          jumps++;
          failures.push(`${id} f${f}: sudden camera jump (aim=${aimDeg.toFixed(2)} deg, fov=${fovStep.toFixed(2)} deg)`);
        }
        if (i >= 2) {
          const posShake = prevPosStep > 0.015 && posStep > 0.015 && _vDot(_vNorm(prevDp), _vNorm(dp)) < -0.25;
          const aimShake = prevAimDeg > 0.45 && aimDeg > 0.45 && _vDot(_vNorm(prevDDir), _vNorm(dDir)) < -0.25;
          const rollShake = Math.abs(prevDRoll) > 0.5 && Math.abs(dRoll) > 0.5 && (prevDRoll * dRoll) < 0;
          if (posShake || aimShake || rollShake) {
            shakes++;
            const kind = [posShake && 'pos', aimShake && 'aim', rollShake && 'roll'].filter(Boolean).join('+');
            failures.push(`${id} f${f}: 3D camera direction reversal (${kind} shake)`);
          }
        }
      }

      prevDp = dp;
      prevPosStep = posStep;
      prevDDir = dDir;
      prevAimDeg = aimDeg;
      prevDRoll = dRoll;
    }

    // Smooth over exempted 1-frame zoom accents so they do not register as a second speed peak.
    const sp = speeds.slice();
    for (const k of allowedAccents) {
      const a = Math.max(0, k - 2);
      const b = Math.min(sp.length - 1, k + 1);
      const fill = 0.5 * (sp[a] + sp[b]);
      if (k - 1 >= 0 && k - 1 < sp.length) sp[k - 1] = fill;
      if (k >= 0 && k < sp.length) sp[k] = fill;
    }

    const sm = sp.map((_, i) => {
      const a = Math.max(0, i - 2);
      const b = Math.min(sp.length - 1, i + 2);
      let s = 0;
      for (let k = a; k <= b; k++) s += sp[k];
      return s / (b - a + 1);
    });
    const top = sm.length ? Math.max(...sm) : 0;
    const rawPeaks = [];
    for (let i = 1; i < sm.length - 1; i++) {
      if (sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && sm[i] > 0.6 * top) rawPeaks.push(i);
    }
    let peaks = rawPeaks.length > 0 ? 1 : 0;
    for (let p = 1; p < rawPeaks.length; p++) {
      const i0 = rawPeaks[p - 1];
      const i1 = rawPeaks[p];
      let valley = Infinity;
      for (let k = i0; k <= i1; k++) valley = Math.min(valley, sm[k]);
      if (valley < 0.85 * Math.min(sm[i0], sm[i1])) peaks++;
    }

    if (longestDead > maxDead) failures.push(`${id}: dead camera for ${longestDead} f (max ${maxDead})`);
    if (!shot.allowWhip && peaks > 1) failures.push(`${id}: ${peaks} speed peaks (keep each shot to one smooth bell)`);

    reports.push({
      id,
      frames: len,
      longestDead,
      shakes,
      jumps,
      accents: accentIndices.length,
      peaks,
      ok: longestDead <= maxDead && shakes === 0 && jumps === 0 && accentIndices.length <= maxAccents && (shot.allowWhip || peaks <= 1),
    });
  }

  return { ok: failures.length === 0, reports, failures };
};
