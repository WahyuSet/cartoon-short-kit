// Calibrated light presets per mood (day | golden | night) + camera-relative sun solver.
// Default style is 'bright' (sunlit cartoon look: front-3/4 sun, clean pastel shadows, gentle SSAO);
// set `export const LIGHT_STYLE = 'classic'` in story.js for the deeper moody preset.
// az = degrees from camera forward axis (0 = backlight ahead, +90 = screen right, 180 = behind camera), el = elevation.
import * as THREE from './lib/three.module.js';

export const LIGHTS = {
  day: {
    az: 136, el: 48,
    lit: [1.08, 1.05, 0.99], shade: [0.44, 0.47, 0.62], lift: [0.035, 0.045, 0.085], lambert: 0.26, sideK: 0.88, term: 0.16,
    charTint: [1.0, 0.97, 0.95], charShade: 0.88, charGrad: 0.06, bodyGrad: 0.16, sideTint: [0.92, 0.92, 0.98],
    blob: [0.64, 0.63, 0.70], actorShadow: false,
    top: '#197ad4', hor: '#9fd8fa', skyCurve: [0.0, 0.5, 0.6], fog: '#a8d8f5', fogNear: 36, fogFar: 230, sunDisc: '#000000',
    sunCol: '#fff5e2', sunI: 2.95, sky: '#cde6ff', ground: '#b8a27c', hemiI: 0.72,
    pbrHemiI: 0.84, pbrSunI: 3.1,
    rimCol: '#dceeff', rimI: 0.42, toonRim: [0.08, 0.11, 0.16],
    aoStrength: 0.30, aoRadius: 0.54, aoTint: [0.34, 0.36, 0.54],
    bias: -0.0002, normalBias: 0.012,
  },
  golden: {
    az: 116, el: 20,
    lit: [1.22, 0.86, 0.58], shade: [0.38, 0.34, 0.52], lift: [0.04, 0.04, 0.11], lambert: 0.28, sideK: 0.85, term: 0.14,
    charTint: [1.0, 0.85, 0.70], charShade: 0.88, charGrad: 0.08, bodyGrad: 0.20, sideTint: [0.88, 0.85, 0.96],
    blob: [0.70, 0.68, 0.84], actorShadow: true,
    top: '#6e569c', hor: '#ffc882', skyCurve: [0.05, 0.6, 1.0], fog: '#efb88a', fogNear: 28, fogFar: 230, sunDisc: '#ffd09c',
    sunCol: '#ffb66c', sunI: 3.6, sky: '#deb4bc', ground: '#947464', hemiI: 0.65,
    pbrHemiI: 0.74, pbrSunI: 3.4,
    rimCol: '#ffc480', rimI: 0.90, toonRim: [0.30, 0.18, 0.08],
    aoStrength: 0.32, aoRadius: 0.56, aoTint: [0.32, 0.28, 0.46],
    bias: -0.0004, normalBias: 0.02,
  },
  night: {
    // Stylized twilight-indigo night/indoor (readable rich indigo + warm light contrast; charTint[2] = 1.0 keeps golden rim OFF).
    az: 124, el: 36,
    lit: [0.58, 0.64, 0.92], shade: [0.20, 0.22, 0.36], lift: [0.03, 0.04, 0.09], lambert: 0.32, sideK: 0.82, term: 0.16,
    charTint: [0.84, 0.88, 1.0], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.18, sideTint: [0.80, 0.84, 1.0],
    blob: [0.48, 0.50, 0.66], actorShadow: false,
    top: '#182248', hor: '#364678', skyCurve: [0.0, 0.55, 0.85], fog: '#2b3760', fogNear: 18, fogFar: 160, sunDisc: '#000000',
    sunCol: '#b0c8f8', sunI: 1.75, sky: '#4e5d92', ground: '#2d2b45', hemiI: 0.54,
    pbrHemiI: 0.58, pbrSunI: 1.9,
    rimCol: '#84b4ff', rimI: 0.72, toonRim: [0.12, 0.18, 0.32],
    aoStrength: 0.38, aoRadius: 0.60, aoTint: [0.20, 0.21, 0.38],
    bias: -0.0003, normalBias: 0.016,
  },
};

export const LIGHTS_CLASSIC = {
  day: {
    az: 58, el: 36,
    lit: [1.58, 1.5, 1.33], shade: [0.3, 0.29, 0.36], lift: [0.05, 0.06, 0.11], lambert: 0.38, sideK: 0.82, term: 0.2,
    charTint: [1.0, 0.94, 0.92], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.2, sideTint: [0.92, 0.90, 0.96],
    blob: [0.62, 0.58, 0.58], actorShadow: false,
    top: '#3e7fd2', hor: '#b8d0ec', skyCurve: [0.0, 0.5, 0.6], fog: '#b8d0ec', fogNear: 16, fogFar: 185, sunDisc: '#000000',
    sunCol: '#fff3e0', sunI: 2.9, sky: '#dcecff', ground: '#b49a78', hemiI: 0.52,
    pbrHemiI: 0.62, pbrSunI: 3.4,
    rimCol: '#d8ecff', rimI: 0.55, toonRim: [0.10, 0.14, 0.20],
    aoStrength: 0.58, aoRadius: 0.72, aoTint: [0.22, 0.21, 0.33],
    bias: -0.0002, normalBias: 0.012,
  },
  golden: {
    az: 12, el: 9,
    lit: [1.5, 0.68, 0.24], shade: [0.15, 0.15, 0.3], lift: [0.04, 0.06, 0.17], lambert: 0.38, sideK: 0.80, term: 0.08,
    charTint: [1.0, 0.78, 0.56], charShade: 0.88, charGrad: 0.1, bodyGrad: 0.25, sideTint: [0.85, 0.80, 0.95],
    blob: [0.75, 0.74, 0.9], actorShadow: true,
    top: '#6a4f8c', hor: '#ffd08a', skyCurve: [0.05, 0.6, 1.0], fog: '#efb489', fogNear: 20, fogFar: 220, sunDisc: '#ffcf9e',
    sunCol: '#ffab5e', sunI: 5.5, sky: '#d8b0b8', ground: '#8a6a60', hemiI: 0.48,
    pbrHemiI: 0.52, pbrSunI: 3.9,
    rimCol: '#ffbe78', rimI: 1.35, toonRim: [0.46, 0.24, 0.08],
    aoStrength: 0.60, aoRadius: 0.72, aoTint: [0.20, 0.16, 0.30],
    bias: -0.0005, normalBias: 0.025,
  },
  night: {
    az: 118, el: 32,
    lit: [0.68, 0.80, 1.12], shade: [0.11, 0.14, 0.25], lift: [0.02, 0.035, 0.075], lambert: 0.40, sideK: 0.76, term: 0.16,
    charTint: [0.78, 0.86, 1.0], charShade: 0.82, charGrad: 0.08, bodyGrad: 0.22, sideTint: [0.76, 0.82, 0.98],
    blob: [0.45, 0.48, 0.62], actorShadow: false,
    top: '#0d152a', hor: '#263a62', skyCurve: [0.0, 0.55, 0.85], fog: '#1c2640', fogNear: 12, fogFar: 135, sunDisc: '#000000',
    sunCol: '#a8c2f0', sunI: 1.6, sky: '#4d6598', ground: '#2a3040', hemiI: 0.42,
    pbrHemiI: 0.46, pbrSunI: 1.85,
    rimCol: '#7ab0ff', rimI: 0.85, toonRim: [0.12, 0.20, 0.36],
    aoStrength: 0.64, aoRadius: 0.74, aoTint: [0.12, 0.15, 0.28],
    bias: -0.00035, normalBias: 0.018,
  },
};

/** On-screen target palette per mood (sky 5 stops by elevation deg, water, bounce, sat, cloud). */
export const LOOK = {
  day: {
    sky: { c: ['#9fd8fa', '#74c2f5', '#46aaed', '#2891e3', '#197ad4'], e: [0, 3, 8, 16, 40] },
    water: { near: '#32b2c8', mid: '#228cc2', far: '#1e66ac', crest: '#a8eef8', trough: '#145896', glint: '#ffffff', shade: [0.54, 0.62, 0.78] },
    cloud: { lit: '#ffffff', mid: '#e8effa', shade: '#cad6ee' },
    bounce: [0.02, 0.018, 0.01],
    sat: 1.14,
  },
  golden: {
    sky: { c: ['#ffc882', '#f6b27c', '#e6987e', '#be8294', '#866da4'], e: [0, 4, 10, 20, 40] },
    water: { near: '#24447c', mid: '#3c68a4', far: '#d8aa90', crest: '#e0a88c', trough: '#1b305c', glint: '#ffe4b4', shade: [0.46, 0.50, 0.74] },
    cloud: { lit: '#ffd8ae', mid: '#f2a490', shade: '#b092c6' },
    bounce: [0.04, 0.025, 0.01],
    sat: 1.12,
  },
  night: {
    sky: { c: ['#364678', '#2c3a68', '#232f5a', '#1c264e', '#182248'], e: [0, 4, 10, 22, 42] },
    water: { near: '#1c3562', mid: '#162b52', far: '#243c68', crest: '#7894c4', trough: '#11203e', glint: '#dceaff', shade: [0.30, 0.36, 0.56] },
    cloud: { lit: '#566994', mid: '#415078', shade: '#2c385c' },
    bounce: [0.01, 0.015, 0.035],
    sat: 1.04,
  },
};

export const LOOK_CLASSIC = {
  day: {
    sky: { c: ['#b8d0ec', '#9cbfea', '#6a9fe0', '#4f8cdb', '#3373cc'], e: [0, 3, 8, 16, 40] },
    water: { near: '#22a7b6', mid: '#167fb2', far: '#1a5596', crest: '#7ddfe8', trough: '#0e4a80', glint: '#ffffff', shade: [0.5, 0.56, 0.72] },
    cloud: { lit: '#fbf8f1', mid: '#e1e5f3', shade: '#c3cbe9' },
    bounce: [0, 0, 0],
    sat: 1.08,
  },
  golden: {
    sky: { c: ['#ffc47c', '#f7ae78', '#e8967c', '#c4848e', '#8a6f8a'], e: [0, 4, 10, 20, 40] },
    water: { near: '#1e3a6e', mid: '#355f96', far: '#d4a48e', crest: '#d9a088', trough: '#16294f', glint: '#ffe2b0', shade: [0.42, 0.46, 0.72] },
    cloud: { lit: '#ffd2a8', mid: '#f2a08f', shade: '#a98fc4' },
    bounce: [0.04, 0.02, 0.0],
    sat: 1.1,
  },
  night: {
    sky: { c: ['#263a62', '#1e3054', '#162444', '#111c36', '#0d152a'], e: [0, 4, 10, 22, 42] },
    water: { near: '#132645', mid: '#0e1d38', far: '#1b2e4f', crest: '#6b88b8', trough: '#081122', glint: '#dce8ff', shade: [0.22, 0.28, 0.45] },
    cloud: { lit: '#4b5e82', mid: '#334263', shade: '#202b45' },
    bounce: [0.0, 0.01, 0.03],
    sat: 0.96,
  },
};

export function getLightPreset(modeName, style = 'bright') {
  const bank = style === 'classic' ? LIGHTS_CLASSIC : LIGHTS;
  return bank[modeName] || bank.day;
}

export function getLookPreset(modeName, style = 'bright') {
  const bank = style === 'classic' ? LOOK_CLASSIC : LOOK;
  return bank[modeName] || bank.day;
}

const _clamp01 = (x) => Math.max(0, Math.min(1, x));
const _lerp = (a, b, t) => a + (b - a) * t;
const _lerpArr = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const _lerpDeg = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _HEX_KEYS = new Set(['top', 'hor', 'fog', 'sunDisc', 'sunCol', 'sky', 'ground', 'rimCol']);

/** Linearly interpolate two CSS hex colors in Three.js color space. */
export function lerpHex(a, b, t) {
  return '#' + _cA.set(a).lerp(_cB.set(b), _clamp01(t)).getHexString();
}

/** Smoothly interpolate two LOOK presets (sky dome, water, clouds, bounce, sat). */
export function lerpLook(a, b, t, style = 'bright') {
  const u = _clamp01(t);
  const ka = typeof a === 'string' ? getLookPreset(a, style) : a;
  const kb = typeof b === 'string' ? getLookPreset(b, style) : b;
  const mixHexObj = (oa, ob) => {
    const out = {};
    for (const k of Object.keys(oa)) {
      out[k] = Array.isArray(oa[k]) ? _lerpArr(oa[k], ob[k], u) : lerpHex(oa[k], ob[k], u);
    }
    return out;
  };
  return {
    sky: {
      c: ka.sky.c.map((col, i) => lerpHex(col, kb.sky.c[i], u)),
      e: _lerpArr(ka.sky.e, kb.sky.e, u),
    },
    water: mixHexObj(ka.water, kb.water),
    cloud: mixHexObj(ka.cloud, kb.cloud),
    bounce: _lerpArr(ka.bounce, kb.bounce, u),
    sat: _lerp(ka.sat, kb.sat, u),
  };
}

/** Smoothly interpolate two light presets (names 'day'|'golden'|'night' or custom light objects) within one shot.
 *  Attaches interpolated `look` (sky/fog/bounce) and `gradeMix` when preset names are supplied. */
export function lerpLight(a, b, t, style = 'bright') {
  const u = _clamp01(t);
  const nameA = typeof a === 'string' ? a : a?.gradeMode;
  const nameB = typeof b === 'string' ? b : b?.gradeMode;
  const la = typeof a === 'string' ? getLightPreset(a, style) : a;
  const lb = typeof b === 'string' ? getLightPreset(b, style) : b;
  const out = {};
  const keys = new Set([...Object.keys(la), ...Object.keys(lb)]);
  for (const k of keys) {
    if (k === 'look' || k === 'gradeMix' || k === 'gradeMode') continue;
    const va = la[k], vb = lb[k];
    if (va === undefined) { out[k] = vb; continue; }
    if (vb === undefined) { out[k] = va; continue; }
    if (typeof va === 'number' && typeof vb === 'number') {
      out[k] = k === 'az' ? _lerpDeg(va, vb, u) : _lerp(va, vb, u);
    } else if (Array.isArray(va) && Array.isArray(vb) && va.length === vb.length) {
      out[k] = _lerpArr(va, vb, u);
    } else if (_HEX_KEYS.has(k) && typeof va === 'string' && typeof vb === 'string') {
      out[k] = lerpHex(va, vb, u);
    } else {
      out[k] = u < 0.5 ? va : vb;
    }
  }
  if (la.satMul !== undefined || lb.satMul !== undefined) {
    out.satMul = _lerp(la.satMul ?? 1, lb.satMul ?? 1, u);
  }
  const lookA = la.look || (nameA ? getLookPreset(nameA, style) : null);
  const lookB = lb.look || (nameB ? getLookPreset(nameB, style) : null);
  if (lookA && lookB) out.look = lerpLook(lookA, lookB, u, style);
  if (nameA && nameB && nameA !== nameB) out.gradeMix = { from: nameA, to: nameB, t: u };
  return out;
}

/** Compute a normalized sun vector relative to a shot's horizontal view direction (fx, fz).
 *  azDeg: 0 = ahead (backlight), +90 = screen right, 180 = behind camera. */
export function sunDirForShot(fx, fz, azDeg, elDeg, out = new THREE.Vector3()) {
  const n = Math.hypot(fx, fz) || 1;
  const ux = fx / n, uz = fz / n;
  const az = THREE.MathUtils.degToRad(azDeg);
  const el = THREE.MathUtils.degToRad(elDeg);
  const hx = ux * Math.cos(az) - uz * Math.sin(az);
  const hz = uz * Math.cos(az) + ux * Math.sin(az);
  return out.set(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
}
