// Calibrated light presets per mood (day | golden | night) + camera-relative sun solver.
// Default style is 'bright' (sunlit cartoon look: front-3/4 sun, clean pastel shadows, gentle SSAO);
// set `export const LIGHT_STYLE = 'classic'` in story.js for the deeper moody preset.
// az = degrees from camera forward axis (0 = backlight ahead, +90 = screen right, 180 = behind camera), el = elevation.
import * as THREE from './lib/three.module.js';
import { NOINK } from './ink.js';

export const LIGHTS = {
  day: {
    az: 136, el: 48,
    lit: [1.08, 1.05, 0.99], shade: [0.44, 0.47, 0.62], lift: [0.035, 0.045, 0.085], lambert: 0.26, sideK: 0.88, term: 0.16,
    charTint: [1.0, 0.97, 0.95], charShade: 0.88, charGrad: 0.06, bodyGrad: 0.16, sideTint: [0.92, 0.92, 0.98],
    blob: [0.64, 0.63, 0.70], actorShadow: false,
    top: '#197ad4', hor: '#9fd8fa', skyCurve: [0.0, 0.5, 0.6], fog: '#a6d8f7', fogNear: 32, fogFar: 255, sunDisc: '#000000',
    sunCol: '#fff5e2', sunI: 2.95, sky: '#cde6ff', ground: '#b8a27c', hemiI: 0.72,
    pbrHemiI: 1.04, pbrSunI: 3.2,
    rimCol: '#dceeff', rimI: 0.42, toonRim: [0.08, 0.11, 0.16],
    aoStrength: 0.30, aoRadius: 0.54, aoTint: [0.34, 0.36, 0.54],
    bias: -0.0002, normalBias: 0.012,
  },
  golden: {
    az: 116, el: 20,
    lit: [1.22, 0.86, 0.58], shade: [0.38, 0.34, 0.52], lift: [0.04, 0.04, 0.11], lambert: 0.28, sideK: 0.85, term: 0.14,
    charTint: [1.0, 0.85, 0.70], charShade: 0.88, charGrad: 0.08, bodyGrad: 0.20, sideTint: [0.88, 0.85, 0.96],
    blob: [0.70, 0.68, 0.84], actorShadow: true,
    top: '#6e569c', hor: '#ffc882', skyCurve: [0.05, 0.6, 1.0], fog: '#f4c08d', fogNear: 28, fogFar: 230, sunDisc: '#ffd09c',
    sunCol: '#ffb66c', sunI: 3.6, sky: '#deb4bc', ground: '#947464', hemiI: 0.65,
    pbrHemiI: 0.90, pbrSunI: 3.5,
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

export const LIGHTS_RICKS = {
  day: {
    az: 62, el: 46,
    lit: [1.38, 1.34, 1.24], shade: [0.46, 0.44, 0.54], lift: [0.04, 0.05, 0.09], lambert: 0.24, sideK: 0.88, term: 0.16,
    charTint: [1.0, 0.98, 0.97], charShade: 0.90, charGrad: 0.06, bodyGrad: 0.16, sideTint: [0.92, 0.90, 0.96],
    blob: [0.64, 0.63, 0.72], actorShadow: false,
    top: '#238bf4', hor: '#b5d9fb', skyCurve: [0.0, 0.5, 0.6], fog: '#b2daf9', fogNear: 32, fogFar: 255, sunDisc: '#000000',
    sunCol: '#fff5e4', sunI: 2.85, sky: '#cde6ff', ground: '#b8a27c', hemiI: 0.65,
    pbrHemiI: 0.96, pbrSunI: 3.2,
    rimCol: '#dceeff', rimI: 0.35, toonRim: [0.10, 0.14, 0.20],
    aoStrength: 0, aoRadius: 0.48, aoTint: [0.34, 0.36, 0.54],
    bias: -0.0002, normalBias: 0.012,
  },
  golden: {
    az: 8, el: 8,
    lit: [1.55, 0.78, 0.34], shade: [0.22, 0.21, 0.42], lift: [0.05, 0.05, 0.16], lambert: 0.30, sideK: 0.82, term: 0.08,
    charTint: [1.0, 0.80, 0.56], charShade: 0.86, charGrad: 0.09, bodyGrad: 0.24, sideTint: [0.85, 0.80, 0.96],
    blob: [0.72, 0.70, 0.88], actorShadow: true,
    top: '#6e5296', hor: '#ffc882', skyCurve: [0.05, 0.6, 1.0], fog: '#f2b88a', fogNear: 24, fogFar: 185, sunDisc: '#ffd09c',
    sunCol: '#ffb060', sunI: 4.8, sky: '#deb4bc', ground: '#8c6a5e', hemiI: 0.54,
    pbrHemiI: 0.82, pbrSunI: 3.7,
    rimCol: '#ffd08a', rimI: 1.25, toonRim: [0.46, 0.26, 0.10],
    aoStrength: 0, aoRadius: 0.52, aoTint: [0.28, 0.22, 0.42],
    bias: -0.00045, normalBias: 0.022,
  },
  night: {
    az: 128, el: 34,
    lit: [0.46, 0.54, 0.96], shade: [0.13, 0.15, 0.33], lift: [0.02, 0.03, 0.09], lambert: 0.36, sideK: 0.80, term: 0.16,
    charTint: [0.84, 0.88, 1.0], charShade: 0.86, charGrad: 0.08, bodyGrad: 0.20, sideTint: [0.74, 0.78, 1.0],
    blob: [0.46, 0.48, 0.64], actorShadow: false,
    top: '#101838', hor: '#2c3f74', skyCurve: [0.0, 0.55, 0.85], fog: '#182042', fogNear: 14, fogFar: 135, sunDisc: '#000000',
    sunCol: '#a8c2f0', sunI: 1.45, sky: '#405290', ground: '#2a2438', hemiI: 0.44,
    pbrHemiI: 0.48, pbrSunI: 1.75,
    rimCol: '#7eb2ff', rimI: 0.75, toonRim: [0.14, 0.22, 0.38],
    aoStrength: 0, aoRadius: 0.56, aoTint: [0.18, 0.20, 0.38],
    bias: -0.0003, normalBias: 0.016,
  },
};

export const LOOK_RICKS = {
  day: {
    sky: { c: ['#b8dcfa', '#8ec8f8', '#5aaaf2', '#3590e8', '#1d7be0'], e: [0, 3, 8, 16, 40] },
    water: { near: '#2db8d0', mid: '#2092c8', far: '#1e69b5', crest: '#dcf9ff', trough: '#145896', glint: '#ffffff', shade: [0.54, 0.62, 0.78] },
    cloud: { lit: '#fffcf7', mid: '#e4ecf9', shade: '#c5cde8' },
    bounce: [0.025, 0.02, 0.01],
    sat: 1.12,
  },
  golden: {
    sky: { c: ['#ffc67e', '#f7ae78', '#e8967c', '#c48490', '#866b96'], e: [0, 4, 10, 20, 40] },
    water: { near: '#203c72', mid: '#38629a', far: '#d6a68e', crest: '#dfa68a', trough: '#182c54', glint: '#ffe4b4', shade: [0.44, 0.48, 0.74] },
    cloud: { lit: '#ffd8ae', mid: '#f2a490', shade: '#b092c6' },
    bounce: [0.04, 0.025, 0.01],
    sat: 1.12,
  },
  night: {
    sky: { c: ['#2c3f74', '#22315f', '#1a264d', '#141e40', '#101838'], e: [0, 4, 10, 22, 42] },
    water: { near: '#162b52', mid: '#112244', far: '#203460', crest: '#7490c2', trough: '#0c1830', glint: '#dceaff', shade: [0.26, 0.32, 0.52] },
    cloud: { lit: '#526490', mid: '#3d4c72', shade: '#283456' },
    bounce: [0.01, 0.015, 0.035],
    sat: 1.02,
  },
};

export const LIGHTS_PAINTERLY = {
  day: {
    az: 150, el: 42, minShadowEl: 36, shadowDist: 26, shadowHeight: 12,
    lit: [1.14, 1.10, 1.02], shade: [0.44, 0.46, 0.62], lift: [0.035, 0.045, 0.085], lambert: 0.25, sideK: 0.88, term: 0.16,
    charTint: [1.0, 0.98, 0.96], charShade: 0.90, charGrad: 0.06, bodyGrad: 0.16, sideTint: [0.92, 0.90, 0.96],
    charKey: '#fff5e6', charAmb: '#c0cef0', worldInk: '#2a160e',
    blob: [0.58, 0.58, 0.72], actorShadow: true,
    top: '#2c80e2', hor: '#d6ecfb', skyTop: '#2c80e2', skyHor: '#d6ecfb', uGold: 0.0, uNoche: 0.0, uHalo: 0.65,
    skyCurve: [0.0, 0.5, 0.6], fog: '#cfe3f4', fogNear: 28, fogFar: 220, sunDisc: '#000000',
    sunCol: '#fff0d6', sunI: 3.45, sky: '#8eb6fa', ground: '#dfc6a4', hemiI: 0.58,
    pbrHemiI: 0.58, pbrSunI: 3.45, envI: 0.30,
    rimCol: '#dceeff', rimI: 0.28, toonRim: [0.08, 0.12, 0.18],
    aoStrength: 0, aoRadius: 0.48, aoTint: [0.34, 0.36, 0.54],
    gradeAmount: 0.48, bloomIntensity: 0.35, satMul: 1.08,
    bias: -0.00015, normalBias: 0.02,
  },
  golden: {
    // Clean sunlit afternoon golden (RicksClips atardecer): raking warm side-sun + crisp azure sky + violet-blue shadows, zero orange wash.
    az: 142, el: 24, minShadowEl: 30, shadowDist: 26, shadowHeight: 12,
    lit: [1.26, 0.92, 0.64], shade: [0.36, 0.34, 0.54], lift: [0.04, 0.04, 0.11], lambert: 0.28, sideK: 0.85, term: 0.14,
    charTint: [1.0, 0.86, 0.70], charShade: 0.88, charGrad: 0.08, bodyGrad: 0.20, sideTint: [0.88, 0.85, 0.96],
    charKey: '#ffdbb0', charAmb: '#b8bce6', worldInk: '#3a1a0e',
    blob: [0.64, 0.62, 0.82], actorShadow: true,
    top: '#2e80e2', hor: '#ffe2ba', skyTop: '#2e80e2', skyHor: '#ffe2ba', uGold: 0.90, uNoche: 0.0, uHalo: 0.95,
    skyCurve: [0.05, 0.6, 1.0], fog: '#d6e4f2', fogNear: 36, fogFar: 260, sunDisc: '#000000',
    sunCol: '#ffdca8', sunI: 3.75, sky: '#9ec4fc', ground: '#edc89e', hemiI: 0.56,
    pbrHemiI: 0.56, pbrSunI: 3.75, envI: 0.26,
    rimCol: '#ffd08a', rimI: 0.75, toonRim: [0.30, 0.18, 0.08],
    aoStrength: 0, aoRadius: 0.50, aoTint: [0.30, 0.26, 0.46],
    gradeAmount: 0.48, bloomIntensity: 0.35, satMul: 1.08,
    bias: -0.00015, normalBias: 0.02,
  },
  night: {
    // Readable luminous indigo night + warm golden practical lanterns (charTint[2] = 1.0 keeps golden rim OFF).
    az: -118, el: 28, minShadowEl: 30, shadowDist: 24, shadowHeight: 12,
    lit: [0.54, 0.62, 0.94], shade: [0.18, 0.22, 0.38], lift: [0.03, 0.04, 0.09], lambert: 0.32, sideK: 0.82, term: 0.16,
    charTint: [0.84, 0.88, 1.0], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.18, sideTint: [0.78, 0.82, 1.0],
    charKey: '#c8d6fc', charAmb: '#788ac6', worldInk: '#141a32',
    blob: [0.46, 0.48, 0.66], actorShadow: true,
    top: '#12246e', hor: '#446ec8', skyTop: '#12246e', skyHor: '#446ec8', uGold: 0.0, uNoche: 1.0, uHalo: 0.0,
    skyCurve: [0.0, 0.55, 0.85], fog: '#29448e', fogNear: 24, fogFar: 170, sunDisc: '#000000',
    sunCol: '#8eaaff', sunI: 1.25, sky: '#4870e6', ground: '#243678', hemiI: 0.72,
    pbrHemiI: 0.72, pbrSunI: 1.25, envI: 0.24,
    rimCol: '#7eb2ff', rimI: 0.55, toonRim: [0.12, 0.18, 0.34],
    aoStrength: 0, aoRadius: 0.54, aoTint: [0.18, 0.20, 0.38],
    gradeAmount: 0.48, bloomIntensity: 0.38, satMul: 1.08,
    bias: -0.00015, normalBias: 0.02,
  },
};

export const LOOK_PAINTERLY = {
  day: {
    sky: { c: ['#d6ecfb', '#9fd2fa', '#64b2f4', '#3d96ea', '#2c80e2'], e: [0, 3, 8, 16, 40] },
    water: { near: '#2db8d0', mid: '#2092c8', far: '#1e69b5', crest: '#dcf9ff', trough: '#145896', glint: '#ffffff', shade: [0.54, 0.62, 0.78] },
    cloud: { lit: '#fffcf7', mid: '#e4ecf9', shade: '#b8c6e4' },
    bounce: [0.025, 0.02, 0.01],
    sat: 1.10,
  },
  golden: {
    sky: { c: ['#ffe2ba', '#f8d2a8', '#9ecaf6', '#569ae8', '#2e80e2'], e: [0, 4, 12, 22, 40] },
    water: { near: '#20427c', mid: '#3266a6', far: '#d8b498', crest: '#ffe2b8', trough: '#182c58', glint: '#ffe8bc', shade: [0.44, 0.48, 0.76] },
    cloud: { lit: '#fff5e0', mid: '#f6d2b6', shade: '#e0b09a' },
    bounce: [0.04, 0.025, 0.01],
    sat: 1.12,
  },
  night: {
    sky: { c: ['#446ec8', '#3054a8', '#223e8c', '#182e7a', '#12246e'], e: [0, 4, 10, 22, 42] },
    water: { near: '#183264', mid: '#122652', far: '#243f74', crest: '#84a4d8', trough: '#0e1c3a', glint: '#dceaff', shade: [0.26, 0.34, 0.56] },
    cloud: { lit: '#5670a8', mid: '#3d5284', shade: '#243462' },
    bounce: [0.01, 0.015, 0.035],
    sat: 1.04,
  },
};

export function getLightPreset(modeName, style = 'bright') {
  const bank = style === 'painterly' ? LIGHTS_PAINTERLY : style === 'ricks' ? LIGHTS_RICKS : style === 'classic' ? LIGHTS_CLASSIC : LIGHTS;
  return bank[modeName] || bank.day;
}

export function getLookPreset(modeName, style = 'bright') {
  const bank = style === 'painterly' ? LOOK_PAINTERLY : style === 'ricks' ? LOOK_RICKS : style === 'classic' ? LOOK_CLASSIC : LOOK;
  return bank[modeName] || bank.day;
}

const _clamp01 = (x) => Math.max(0, Math.min(1, x));
const _lerp = (a, b, t) => a + (b - a) * t;
const _lerpArr = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const _lerpDeg = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _HEX_KEYS = new Set(['top', 'hor', 'fog', 'sunDisc', 'sunCol', 'sky', 'ground', 'rimCol', 'charKey', 'charAmb', 'skyTop', 'skyHor', 'worldInk']);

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

const _ex = new THREE.Vector3();
const _ey = new THREE.Vector3();
const _ez = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _q = new THREE.Vector3();
const _foco = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);

/** Fit a directional light's orthographic shadow box tightly around the camera frustum with texel snapping
 *  so 4096 PCF shadows achieve ~1 cm/texel crispness with zero camera-motion shimmering. */
export function fitShadowToCamera(sun, sunDir, cam, maxDist = 26, maxHeight = 12, mapSize = 4096) {
  cam.updateMatrixWorld();
  _ez.copy(sunDir).normalize();
  _ex.crossVectors(_upY, _ez);
  if (_ex.lengthSq() < 1e-5) _ex.set(1, 0, 0);
  _ex.normalize();
  _ey.crossVectors(_ez, _ex).normalize();

  const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (let i = 0; i <= 6; i++) {
        const d = Math.max(cam.near, 0.2) + (maxDist - 0.2) * Math.pow(i / 6, 1.5);
        _tmp.set(sx * tanHalf * cam.aspect * d, sy * tanHalf * d, -d).applyMatrix4(cam.matrixWorld);
        for (const yy of [THREE.MathUtils.clamp(_tmp.y, -0.5, maxHeight), 0]) {
          _q.set(_tmp.x, yy, _tmp.z);
          const lx = _q.dot(_ex), ly = _q.dot(_ey);
          if (lx < x0) x0 = lx;
          if (lx > x1) x1 = lx;
          if (ly < y0) y0 = ly;
          if (ly > y1) y1 = ly;
        }
      }
    }
  }
  const hx = Math.ceil(((x1 - x0) * 0.5 + 1.8) * 2) / 2;
  const hy = Math.ceil(((y1 - y0) * 0.5 + 1.8) * 2) / 2;
  const tx = (2 * hx) / mapSize;
  const ty = (2 * hy) / mapSize;
  const cx = Math.round(((x0 + x1) * 0.5) / tx) * tx;
  const cy = Math.round(((y0 + y1) * 0.5) / ty) * ty;
  _foco.set(0, 0, 0).addScaledVector(_ex, cx).addScaledVector(_ey, cy);

  sun.target.position.copy(_foco);
  sun.position.copy(_foco).addScaledVector(_ez, 180);
  const sc = sun.shadow.camera;
  sc.left = -hx; sc.right = hx; sc.top = hy; sc.bottom = -hy;
  sc.near = 60; sc.far = 320;
  sc.updateProjectionMatrix();
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

/** 3-band anti-muddy painted sky dome (horizon -> warm cream -> azure -> zenith) with FBM sun-rimmed cumulus clouds. */
export function createPaintedSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uA: { value: new THREE.Color('#2c80e2') },
      uH: { value: new THREE.Color('#d6ecfb') },
      uS: { value: new THREE.Vector3(0.58, 0.64, 0.50).normalize() },
      uK: { value: 0.65 },
      uNoche: { value: 0.0 },
      uGold: { value: 0.0 },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uA, uH, uS; uniform float uK, uNoche, uGold; varying vec3 vD;
      float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * ns(p); p *= 2.03; a *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vD);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 cream = mix(vec3(0.95, 0.94, 0.88), vec3(1.0, 0.88, 0.66), uGold);
        cream = mix(cream, uH * 1.08, uNoche);
        vec3 midSky = mix(vec3(0.36, 0.70, 0.98), mix(uH, uA, 0.52), uNoche);
        vec3 c = h < 0.05 ? mix(uH, cream, h / 0.05)
               : (h < 0.18 ? mix(cream, midSky, smoothstep(0.05, 0.18, h))
               : mix(midSky, uA, pow((h - 0.18) / 0.82, 0.72)));
        float s = max(dot(d, normalize(uS)), 0.0);
        vec2 uv = d.xz / max(d.y + 0.14, 0.05) * 1.15;
        float n = fbm(uv * 0.95 + vec2(2.7, 1.4));
        float m = smoothstep(0.50, 0.70, n) * smoothstep(0.02, 0.14, d.y);
        vec3 clShade = mix(vec3(0.62, 0.72, 0.88), vec3(0.96, 0.76, 0.62), uGold);
        vec3 clLit = mix(vec3(0.99, 0.99, 0.97), vec3(1.0, 0.96, 0.88), uGold);
        vec3 nube = mix(clShade, clLit, smoothstep(0.50, 0.84, fbm(uv * 1.8 + 4.0)));
        nube += vec3(0.55, 0.34, 0.14) * pow(s, 5.0) * (0.35 + 0.65 * uGold);
        nube = mix(nube, uA * 1.85 + vec3(0.03, 0.05, 0.12), uNoche);
        c = mix(c, nube, m * (0.86 - 0.42 * uNoche));
        c += uK * (vec3(1.0, 0.72, 0.40) * (0.18 * pow(s, 10.0) + 0.48 * pow(s, 90.0)));
        if (d.y < 0.0) c = uH;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1050, 48, 24), mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.layers.set(NOINK);
  mesh.userData.sky = true;
  mesh.userData.depthSkip = true;
  if (scene) scene.add(mesh);
  return { mesh, mat };
}
