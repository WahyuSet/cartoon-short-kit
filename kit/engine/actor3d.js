// Procedural 3D Bean-Head character rig + 3D hats + 3D held props (pure Three.js r160, zero external models).
// Renders on Layer 0 so InkPass v2 outlines characters cleanly from any 360-degree camera angle
// while smooth sphere/capsule normals keep faces completely free of interior crease scribbles.
import * as THREE from './lib/three.module.js';
import * as Shade from './shade.js';
import { NOINK } from './ink.js';
import { makeContactBlob } from './paint.js';

const INK = '#221618';
export const PLUM_INK = '#2e1b24';
const DEFAULT_SKIN = '#fffbf5';
const DEFAULT_WHITE_HAIR = '#e6e8ec';

export const HAIR_STYLES = [
  'hair',
  'hair_bowl',
  'hair_bun',
  'hair_long',
  'hair_ponytail',
  'hair_spiky',
  'hair_curly',
  'hair_sidepart',
  'hair_balding',
  'hair_balding_white',
  'hair_mullet',
];

export const isHairStyle = (kind) => kind === 'hair' || (typeof kind === 'string' && kind.startsWith('hair_'));

/** Build a welded-normal clone of a geometry so thick BackSide outlines never crack at cylinder/box sharp seams. */
function makeSmoothOutlineGeo(srcGeo) {
  const g = srcGeo.clone();
  const pos = g.attributes.position;
  if (!pos) return g;
  if (!g.attributes.normal) g.computeVertexNormals();
  const nor = g.attributes.normal;
  const sums = new Map();
  const keys = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    keys[i] = k;
    let s = sums.get(k);
    if (!s) { s = [0, 0, 0]; sums.set(k, s); }
    s[0] += nor.getX(i); s[1] += nor.getY(i); s[2] += nor.getZ(i);
  }
  const smooth = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(keys[i]);
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    smooth[i * 3] = s[0] / len;
    smooth[i * 3 + 1] = s[1] / len;
    smooth[i * 3 + 2] = s[2] / len;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(smooth, 3));
  return g;
}

/** View-space normal-extruded BackSide cartoon outline (Blender Solidify style, immune to non-uniform scale squish,
 *  weighted thicker on bottom-right shadow side to match RicksClips3000 calligraphic ~5.5% W ink contours). */
function makeOutlineMat(width = 0.030, color = INK, opts = {}) {
  const botBias = opts.botBias ?? 0.34;
  const spineBend = opts.spineBend || null;
  const uniforms = { uWidth: { value: width }, uColor: { value: new THREE.Color(color) }, uBotBias: { value: botBias } };
  if (spineBend) uniforms.uSpineBend = spineBend;
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `uniform float uWidth; uniform float uBotBias;
      ${spineBend ? 'uniform vec2 uSpineBend;' : ''}
      void main() {
        vec3 pos = position;
        ${spineBend ? `{ float tSp = clamp((pos.y + 0.30) / 0.62, 0.0, 1.0); float bend = sin(tSp * 3.14159) * 0.5 + tSp * tSp * 0.5; pos.x += uSpineBend.x * bend; pos.z += uSpineBend.y * bend; }` : ''}
        vec4 vp = modelViewMatrix * vec4(pos, 1.0);
        vec3 vn = normalize(normalMatrix * normal);
        // Scale outline proportionally with character root scale while staying uniform across non-uniform hat/squash axes
        float sAvg = (length(modelMatrix[0].xyz) + length(modelMatrix[1].xyz) + length(modelMatrix[2].xyz)) / 3.0;
        float wBias = 1.0 + uBotBias * clamp(-vn.y * 0.85 + vn.x * 0.35, -0.28, 0.78);
        vp.xyz += vn * (uWidth * sAvg * wBias);
        gl_Position = projectionMatrix * vp;
      }`,
    fragmentShader: `uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
    toneMapped: false,
  });
}

export function attachOutlineShell(mesh, width = 0.030, color = INK, opts = {}) {
  const sh = new THREE.Mesh(makeSmoothOutlineGeo(mesh.geometry), makeOutlineMat(width, color, opts));
  sh.castShadow = false;
  sh.receiveShadow = false;
  sh.layers.set(NOINK);
  mesh.add(sh);
  return sh;
}

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qInv = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _m4 = new THREE.Matrix4();
const _downY = new THREE.Vector3(0, -1, 0);

function updateNoodleTube(holder, p0, p1, p2, radius, key, bendOffset = null) {
  if (holder.tubeKey === key) return;
  holder.tubeKey = key;
  // Slightly soften elbow/knee apex for Blender Bendy-Bone style curve smoothness + optional Bendy offset
  const mid = p0.clone().add(p2).multiplyScalar(0.5);
  const ctrl = p1.clone().lerp(mid, 0.14);
  if (bendOffset) ctrl.add(bendOffset);
  const curve = new THREE.QuadraticBezierCurve3(p0.clone(), ctrl, p2.clone());
  const nextGeo = new THREE.TubeGeometry(curve, 18, radius, 8, false);
  if (holder.tubeMesh.geometry) holder.tubeMesh.geometry.dispose();
  holder.tubeMesh.geometry = nextGeo;
}

/** Exact analytical 2-bone leg IK in character-local space (hip at hipPos, ankle target at [fx, fy, fz]).
 *  Uses ZYX Euler order on hip so foot lands at target to machine precision while knee bends cleanly forward (+Z). */
export function solveLegIK(hipPos, target, thighLen, shinLen) {
  const dx = target[0] - hipPos.x;
  const dy = target[1] - hipPos.y;
  const dz = target[2] - hipPos.z;
  const dPlane = Math.hypot(dx, dy);
  const roll = Math.atan2(dx, Math.max(0.02, -dy));
  const rawD = Math.hypot(dPlane, dz);
  const minD = Math.abs(thighLen - shinLen) + 0.01;
  const maxD = thighLen + shinLen - 0.002;
  const d = Math.max(minD, Math.min(maxD, rawD));
  const cosKnee = Math.max(-1, Math.min(1, (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen)));
  const kneeBend = Math.PI - Math.acos(cosKnee);
  const cosAlpha = Math.max(-1, Math.min(1, (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d)));
  const alpha = Math.acos(cosAlpha);
  const basePitch = Math.atan2(dz, Math.max(0.01, dPlane));
  return {
    hipRx: -(basePitch + alpha),
    hipRz: roll,
    kneeRx: kneeBend,
  };
}

function _torsoPushXZ(pt, tc, side = 1) {
  if (!tc || pt.y <= tc.minY || pt.y >= tc.maxY) return null;
  const nx = pt.x / tc.rx;
  const nz = pt.z / tc.rz;
  const q = Math.hypot(nx, nz);
  if (q >= 1.0) return null;
  let ux, uz;
  if (q > 1e-4) {
    ux = nx / q;
    uz = nz / q;
  } else {
    ux = side * 0.45;
    uz = 0.89;
  }
  return [ux * tc.rx - pt.x, 0, uz * tc.rz - pt.z];
}

/** Exact analytical 2-bone arm IK in bodyPivot-local space (shoulder at shPos, hand target at [tx, ty, tz]).
 *  Returns unit quaternions for shoulder and elbow with outward-back pole vector + optional torso-clearance push-out. */
export function solveArmIK(shPos, target, upperLen, foreLen, side = 1, pole = null, torsoClearance = null) {
  const toT = _v3.set(target[0] - shPos.x, target[1] - shPos.y, target[2] - shPos.z);
  const rawL = toT.length();
  const minD = Math.abs(upperLen - foreLen) + 0.008;
  const maxD = upperLen + foreLen - 0.002;
  const d = Math.max(minD, Math.min(maxD, rawL));
  const u = rawL > 1e-5 ? toT.clone().divideScalar(rawL) : new THREE.Vector3(0, -1, 0);

  const cosA = Math.max(-1, Math.min(1, (upperLen * upperLen + d * d - foreLen * foreLen) / (2 * upperLen * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const evalPlane = (pIn) => {
    const v = pIn.clone().addScaledVector(u, -pIn.dot(u));
    if (v.lengthSq() < 1e-6) {
      v.set(side, 0, -0.5);
      v.addScaledVector(u, -v.dot(u));
    }
    v.normalize();
    const ep = new THREE.Vector3().copy(shPos).addScaledVector(u, upperLen * cosA).addScaledVector(v, upperLen * sinA);
    return { v, ep };
  };

  const pVec = pole ? new THREE.Vector3(pole[0], pole[1], pole[2]) : new THREE.Vector3(side * 0.68, -0.25, -0.68);
  let { v, ep: elbowPos } = evalPlane(pVec);

  // Keep elbow outside torso ellipsoid by searching the exact 2-bone IK elbow circle (preserves exact hand landing & lengths!)
  if (torsoClearance && !pole && _torsoPushXZ(elbowPos, torsoClearance, side)) {
    const tc = torsoClearance;
    const b1 = v.clone();
    const b2 = new THREE.Vector3().crossVectors(u, b1).normalize();
    const center = new THREE.Vector3().copy(shPos).addScaledVector(u, upperLen * cosA);
    const rad = upperLen * sinA;
    let bestScore = -1e9;
    let bestV = v;
    let bestEp = elbowPos;
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const candV = new THREE.Vector3().addScaledVector(b1, ca).addScaledVector(b2, sa);
      const candEp = new THREE.Vector3().copy(center).addScaledVector(candV, rad);
      const outY = candEp.y <= tc.minY || candEp.y >= tc.maxY;
      const q = outY ? 1.25 : Math.hypot(candEp.x / tc.rx, candEp.z / tc.rz);
      const clearScore = Math.min(q, 1.18) * 4.0;
      const natBias = (candV.x * side * 0.35) + (candV.z * 0.45) - (candV.y * 0.15);
      const score = clearScore + natBias;
      if (score > bestScore) {
        bestScore = score;
        bestV = candV;
        bestEp = candEp;
      }
    }
    v = bestV;
    elbowPos = bestEp;
  }

  const handPos = new THREE.Vector3().copy(shPos).addScaledVector(u, d);

  const dir1 = elbowPos.clone().sub(shPos).normalize();
  const dir2 = handPos.clone().sub(elbowPos).normalize();

  // Singularity-free orthonormal basis for upper arm where local -Y aligns with dir1
  const yAxis = dir1.clone().negate();
  let xAxis = _v4.crossVectors(v, yAxis);
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  xAxis.normalize();
  const zAxis = _v5.crossVectors(xAxis, yAxis).normalize();
  _m4.makeBasis(xAxis, yAxis, zAxis);
  const qShoulder = new THREE.Quaternion().setFromRotationMatrix(_m4);

  const dir2Local = dir2.clone().applyQuaternion(_qInv.copy(qShoulder).invert()).normalize();
  const qElbow = new THREE.Quaternion().setFromUnitVectors(_downY, dir2Local);
  return { qShoulder, qElbow, elbowPos, handPos, reachExceeded: Math.max(0, rawL - maxD) };
}

// RicksClips3000-calibrated proportions: adult ~3.5 HH (H/W 0.925, legs 1.41 HH, torso 1.10 HH), stout ~3.45 HH, kid ~2.9 HH.
const BUILDS = {
  adult: { headR: 0.265, headSx: 1.04, headSy: 0.96, headSz: 0.96, torsoR: 0.205, torsoH: 0.20, torsoSx: 1.02, torsoSz: 0.86, legLen: 0.72, armUpper: 0.27, armFore: 0.25 },
  stout: { headR: 0.270, headSx: 1.08, headSy: 0.95, headSz: 0.98, torsoR: 0.245, torsoH: 0.19, torsoSx: 1.10, torsoSz: 1.00, legLen: 0.67, armUpper: 0.27, armFore: 0.25 },
  kid:   { headR: 0.250, headSx: 1.06, headSy: 0.96, headSz: 0.96, torsoR: 0.165, torsoH: 0.15, torsoSx: 1.02, torsoSz: 0.86, legLen: 0.49, armUpper: 0.21, armFore: 0.19 },
};

/** Exact anatomical world metrics for any Actor3D outfit & scale (zero height/reach/clearance guessing!). */
export function getActorMetrics(outfit = {}, s = 1) {
  const B = BUILDS[outfit?.build || 'adult'] || BUILDS.adult;
  const isNoodle = (outfit?.limbStyle || 'noodle') !== 'tube';
  const wScale = Math.max(0.65, Math.min(1.6, Number(outfit?.widthScale) || 1));
  const hScale = Math.max(0.65, Math.min(1.6, Number(outfit?.heightScale) || 1));
  const effS = s * hScale;
  const footSoleY = isNoodle ? 0.021 : 0.038;
  const hipY = B.legLen + footSoleY;
  const torsoCenterY = B.torsoR + B.torsoH * 0.5 - 0.04;
  const shoulderYLocal = torsoCenterY + B.torsoH * 0.42 + B.torsoR * 0.32;
  const stoutLift = (outfit?.build === 'stout') ? 0.018 : 0;
  const neckYLocal = torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.86 + stoutLift;
  const headCenterYLocal = neckYLocal + B.headR * 0.86;
  const headTopYLocal = headCenterYLocal + B.headR * B.headSy;
  const torsoRx = B.torsoR * B.torsoSx * wScale;
  const torsoRz = B.torsoR * B.torsoSz * wScale;
  const outlinePad = 0.028;
  return {
    footSoleY: footSoleY * effS,
    hipY: hipY * effS,
    waistY: (hipY + torsoCenterY - B.torsoH * 0.35) * effS,
    torsoCenterY: (hipY + torsoCenterY) * effS,
    shoulderY: (hipY + shoulderYLocal) * effS,
    shoulderX: (torsoRx * (isNoodle ? 0.86 : 0.92)) * effS,
    neckY: (hipY + neckYLocal) * effS,
    headCenterY: (hipY + headCenterYLocal) * effS,
    eyeY: (hipY + headCenterYLocal) * effS,
    headTopY: (hipY + headTopYLocal) * effS,
    torsoRx: torsoRx * effS,
    torsoRz: torsoRz * effS,
    torsoRadius: (Math.max(torsoRx, torsoRz) + outlinePad) * effS,
    headRadius: (B.headR * Math.max(B.headSx, B.headSz) + outlinePad) * effS,
    armUpper: B.armUpper * effS,
    armFore: B.armFore * effS,
    reach: (B.armUpper + B.armFore) * effS,
    _localTorso: {
      cy: torsoCenterY,
      minY: torsoCenterY - B.torsoH * 0.5 - B.torsoR * 0.85,
      maxY: torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.85,
      rx: torsoRx + 0.045,
      rz: torsoRz + 0.045,
    },
  };
}

// All 17 ArmPose presets from toon.ts + 6 expressive acting/combat poses mapped to 3D shoulder (pitch, roll, yaw) + elbow bend/roll (radians).
// Convention: side = -1 (character's right / screen-left when facing +Z), side = +1 (character's left / screen-right).
// Positive pitch rotates the downward arm FORWARD toward +Z; positive roll (multiplied by side) lifts arm OUTWARD.
export const ARM_POSES = {
  none:    { sp: 0,     sr: 0,     sy: 0,     eb: 0,    hidden: true },
  hang:    { sp: 0.06,  sr: 0.14,  sy: 0,     eb: 0.14 },
  hip:     { sp: -0.14, sr: 0.78,  sy: -0.22, eb: 1.56, er: -1.18 },
  point:   { sp: 1.42,  sr: 0.22,  sy: -0.12, eb: 0.12 },
  two:     { sp: 1.25,  sr: 0.58,  sy: 0.08,  eb: 0.85 },
  thumb:   { sp: 0.92,  sr: 0.36,  sy: 0.12,  eb: 0.72 },
  up:      { sp: 2.55,  sr: 0.48,  sy: 0.0,   eb: 0.28 },
  wave:    { sp: 2.25,  sr: 0.68,  sy: 0.0,   eb: 0.65, waveAmp: 0.42 },
  chin:    { sp: 1.15,  sr: 0.18,  sy: -0.52, eb: 1.72 },
  cross:   { sp: 0.62,  sr: 0.08,  sy: -0.78, eb: 1.38 },
  cheek:   { sp: 1.38,  sr: 0.32,  sy: -0.45, eb: 1.65 },
  cover:   { sp: 1.28,  sr: 0.14,  sy: -0.62, eb: 1.68 },
  whisper: { sp: 1.22,  sr: 0.24,  sy: -0.54, eb: 1.58 },
  slide:   { sp: 0.88,  sr: 0.34,  sy: 0.18,  eb: 0.35 },
  belly:   { sp: 0.42,  sr: 0.12,  sy: -0.65, eb: 1.18 },
  temple:  { sp: 1.78,  sr: 0.52,  sy: -0.35, eb: 1.48 },
  reach:   { sp: 1.32,  sr: 0.18,  sy: 0.05,  eb: 0.20 },
  // Expressive acting & combat poses
  shrug:   { sp: 0.18,  sr: 0.56,  sy: 0.10,  eb: 0.32, er: 1.78 },
  cower:   { sp: 1.32,  sr: 0.16,  sy: -0.68, eb: 1.85 },
  thrust:  { sp: 1.54,  sr: 0.08,  sy: -0.22, eb: 0.08 },
  guard:   { sp: 1.24,  sr: 0.36,  sy: -0.46, eb: 1.08 },
  present: { sp: 0.86,  sr: 0.96,  sy: 0.42,  eb: 0.24 },
  raise:   { sp: 2.38,  sr: 0.62,  sy: 0.14,  eb: 0.42 },
};

const toArmTuple = (spec) => {
  if (Array.isArray(spec)) return [spec[0] || 0, spec[1] ?? 0.14, spec[2] || 0, spec[3] ?? 0.15, spec[4] || 0];
  const p = ARM_POSES[spec] || ARM_POSES.hang;
  return [p.sp || 0, p.sr || 0, p.sy || 0, p.eb || 0, p.er || 0];
};

/** Smoothly interpolate between two arm poses (preset names or [sp, sr, sy, eb, er] arrays) with optional easing (e.g. M.back, M.anticip). */
export function blendArm(poseA, poseB, t, easeFn = null) {
  const a = toArmTuple(poseA), b = toArmTuple(poseB);
  const u = typeof easeFn === 'function' ? easeFn(t) : t;
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
    a[3] + (b[3] - a[3]) * u,
    a[4] + (b[4] - a[4]) * u,
  ];
}

const makeCanvas = (w, h) => {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { canvas: c, ctx: c.getContext('2d') };
  }
  return { canvas: { width: w, height: h }, ctx: null };
};

const mixHex = (a, b, t) => {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return '#' + ca.lerp(cb, t).getHexString();
};

/** Shared uniforms for painterly character shading (sun direction, key/ambient chroma, and up to 2 nearest PointLights). */
export const PAINTERLY_LIGHT = {
  uSunDir:   { value: new THREE.Vector3(0.58, 0.64, 0.50).normalize() },
  uLuzColor: { value: new THREE.Color('#fff5e6') },
  uAmbiente: { value: new THREE.Color('#c0cef0') },
  uPLPos:    { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uPLCol:    { value: [new THREE.Color('#ffa848'), new THREE.Color('#ffa848')] },
  uPLForce:  { value: [0, 0] },
  uPLRange:  { value: [6, 6] },
};

/** Sync painterly character shader lighting with the active shot's sun, ambient chroma, and up to 2 nearest PointLights. */
export function syncPainterlyLight({ sunDir, keyColor, ambColor, pointLights = [] } = {}) {
  if (sunDir) {
    if (Array.isArray(sunDir)) PAINTERLY_LIGHT.uSunDir.value.set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    else PAINTERLY_LIGHT.uSunDir.value.copy(sunDir).normalize();
  }
  if (keyColor) PAINTERLY_LIGHT.uLuzColor.value.set(keyColor);
  if (ambColor) PAINTERLY_LIGHT.uAmbiente.value.set(ambColor);
  for (let i = 0; i < 2; i++) {
    const p = pointLights[i];
    if (p && p.force > 0.001 && p.pos) {
      PAINTERLY_LIGHT.uPLPos.value[i].set(p.pos[0], p.pos[1], p.pos[2]);
      PAINTERLY_LIGHT.uPLCol.value[i].set(p.color || '#ffa848');
      PAINTERLY_LIGHT.uPLForce.value[i] = p.force;
      PAINTERLY_LIGHT.uPLRange.value[i] = p.range || 6;
    } else {
      PAINTERLY_LIGHT.uPLForce.value[i] = 0;
    }
  }
}

/** RicksClips matPintura shader patched onto MeshLambertMaterial (linear-HDR PostPipeline safe, bloom-clamped < 0.955):
 *  violet-tinted shadows (uSombra), brushstroke terminator wobble (uPint), real cast shadow reception,
 *  soft painted highlight (uVeta), sun-side Fresnel rim (uFilo), and 2 dynamic nearby PointLights. */
export function applyPainterlyShader(mat, opts = {}) {
  const sombra = opts.sombra || [0.62, 0.56, 0.78];
  const brillo = opts.brillo ?? 0.03;
  const filo = opts.filo ?? 0.14;
  const veta = opts.veta ?? 0.18;
  const pint = opts.pint ?? 0.50;
  const shadowAccept = opts.shadowAccept ?? 0.55;
  const spineBend = opts.spineBend || null;

  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, PAINTERLY_LIGHT);
    sh.uniforms.uSombra = { value: new THREE.Vector3(...sombra) };
    sh.uniforms.uBrillo = { value: brillo };
    sh.uniforms.uFilo = { value: filo };
    sh.uniforms.uVeta = { value: veta };
    sh.uniforms.uPint = { value: pint };
    sh.uniforms.uShAccept = { value: shadowAccept };
    if (spineBend) sh.uniforms.uSpineBend = spineBend;

    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNor; varying vec2 vPUv;
        ${spineBend ? 'uniform vec2 uSpineBend;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${spineBend ? `{ float tSp = clamp((position.y + 0.30) / 0.62, 0.0, 1.0); float bend = sin(tSp * 3.14159) * 0.5 + tSp * tSp * 0.5; transformed.x += uSpineBend.x * bend; transformed.z += uSpineBend.y * bend; }` : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 _wp = modelMatrix * vec4(transformed, 1.0);
        vWPos = _wp.xyz;
        vWNor = normalize(mat3(modelMatrix) * objectNormal);
        vPUv = uv;`);

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNor; varying vec2 vPUv;
        uniform vec3 uSunDir, uLuzColor, uAmbiente, uSombra;
        uniform float uBrillo, uFilo, uVeta, uPint, uShAccept;
        uniform vec3 uPLPos[2]; uniform vec3 uPLCol[2]; uniform float uPLForce[2]; uniform float uPLRange[2];`)
      .replace('#include <opaque_fragment>', `{
        vec3 base = diffuseColor.rgb;
        vec3 N = normalize(vWNor);
        if (!gl_FrontFacing) N = -N;
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWPos);
        float pulso = uPint * (0.18 * sin(vPUv.x * 18.85 + vPUv.y * 7.0) * sin(vPUv.y * 11.0 + 1.3) + 0.08 * sin(vPUv.x * 31.42 + 2.0 + vPUv.y * 4.0));
        float nl = dot(N, L) + pulso;
        vec3 safeAlb = max(base, vec3(0.004));
        float dirLum = dot(max(reflectedLight.directDiffuse / safeAlb, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
        float castVis = smoothstep(0.02, 0.25, dirLum);
        float nlMask = mix(1.0, castVis, step(0.18, dot(N, L)) * uShAccept);
        float s = smoothstep(0.35, -0.68, nl);
        s = max(s, uPint * 0.72 * smoothstep(-0.02, -0.22, nl));
        s = max(s, (1.0 - nlMask) * 0.72);
        vec3 c = base * mix(vec3(1.0), uSombra, s);
        c += base * uBrillo * smoothstep(0.15, 1.0, nl) * nlMask;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        c += uFilo * fres * max(nl, 0.0) * uLuzColor * nlMask;
        float h = dot(N, normalize(L + V));
        c += uVeta * smoothstep(0.86, 0.96, h + pulso * 0.20) * (base * 0.42 + vec3(0.20)) * nlMask;
        c *= mix(uAmbiente, uLuzColor, smoothstep(-0.16, 0.55, nl) * nlMask);
        for (int i = 0; i < 2; i++) {
          if (uPLForce[i] > 0.001) {
            vec3 d = uPLPos[i] - vWPos;
            float r = length(d);
            float at = 1.0 - smoothstep(0.0, uPLRange[i], r);
            float ndlP = smoothstep(-0.25, 0.72, dot(N, d / max(r, 1e-4)));
            c += base * uPLCol[i] * (uPLForce[i] * at * at * ndlP);
          }
        }
        outgoingLight = min(c, vec3(0.955)) + totalEmissiveRadiance;
      }\n#include <opaque_fragment>`);
  };
  const key = `pintura_ab_${sombra.join(',')}_${brillo}_${filo}_${veta}_${pint}_${shadowAccept}_${spineBend ? 1 : 0}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Convert a MeshLambertMaterial into Environment-Aware Soft Cel toon shading:
 *  smooth directional cel ramp + automatic scene light & ambient chromaticity bleed so characters
 *  integrate naturally into warm candlelit caves, bright daylight, or indigo nights (strictly < 1.0 bloom cap). */
function applyFlatCel(mat, opts = {}) {
  const sh = opts.shadowTint || [0.74, 0.72, 0.80];
  const lt = opts.litTint || [0.95, 0.94, 0.92];
  const lo = opts.rampLo ?? 0.06;
  const hi = opts.rampHi ?? 0.62;
  const bottomShade = opts.bottomShade ?? 0;
  const envBleed = opts.envBleed ?? 0.34;
  const shBleed = opts.shBleed ?? 0.42;
  const spineBend = opts.spineBend || null;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelShadow = { value: new THREE.Vector3(sh[0], sh[1], sh[2]) };
    shader.uniforms.uCelLit = { value: new THREE.Vector3(lt[0], lt[1], lt[2]) };
    shader.uniforms.uCelRamp = { value: new THREE.Vector2(lo, hi) };
    shader.uniforms.uCelBotShade = { value: bottomShade };
    shader.uniforms.uEnvBleed = { value: envBleed };
    shader.uniforms.uShBleed = { value: shBleed };
    if (spineBend) {
      shader.uniforms.uSpineBend = spineBend;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uSpineBend;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float tSp = clamp((position.y + 0.30) / 0.62, 0.0, 1.0); float bend = sin(tSp * 3.14159) * 0.5 + tSp * tSp * 0.5; transformed.x += uSpineBend.x * bend; transformed.z += uSpineBend.y * bend; }');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCelShadow; uniform vec3 uCelLit; uniform vec2 uCelRamp; uniform float uCelBotShade; uniform float uEnvBleed; uniform float uShBleed;')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 safeAlb = max(diffuseColor.rgb, vec3(0.004));
          vec3 dirL = reflectedLight.directDiffuse / safeAlb;
          vec3 indL = reflectedLight.indirectDiffuse / safeAlb;
          vec3 rawL = dirL + indL;
          float lum = dot(max(rawL, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
          float dirLum = dot(max(dirL, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
          float cel = smoothstep(uCelRamp.x, uCelRamp.y, lum * 0.42 + dirLum * 0.88);
          vec3 litChroma = rawL / max(lum, 0.08);
          float indLum = dot(max(indL, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
          vec3 ambChroma = indL / max(indLum, 0.08);
          vec3 envLit = mix(vec3(1.0), clamp(litChroma, vec3(0.76), vec3(1.26)), uEnvBleed);
          vec3 envSh  = mix(vec3(1.0), clamp(ambChroma, vec3(0.72), vec3(1.28)), uShBleed);
          float envLevel = clamp(0.84 + 0.14 * clamp(lum, 0.0, 1.4), 0.78, 1.00);
          vec3 shCol = uCelShadow * envSh * envLevel;
          vec3 ltCol = min(uCelLit * envLit * envLevel, vec3(0.955));
          vec3 litOut = diffuseColor.rgb * mix(shCol, ltCol, cel);
          if (uCelBotShade > 0.001) {
            float botW = smoothstep(-0.28, -0.82, geometryNormal.y);
            litOut *= mix(1.0, 1.0 - uCelBotShade, botW);
          }
          outgoingLight = litOut + totalEmissiveRadiance;
        }\n#include <opaque_fragment>`,
      );
  };
  const key = `flatCel2_env_${sh.join(',')}_${lt.join(',')}_${lo}_${hi}_${bottomShade}_${envBleed}_${shBleed}${spineBend ? '_sp' : ''}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Chain an unbroken 360-degree object-space chin ink contour + soft jaw crescent onto any head material
 *  so torso collars never break the lower chin outline regardless of camera pitch or yaw! */
function applyHeadChinContour(mat, inkCol = INK, opts = {}) {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const rimCut = opts.rimCut ?? 0.43;
  const crescentK = opts.crescent ?? 0.34;
  const inkColor = new THREE.Color(inkCol);
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
    shader.uniforms.uChinInk = { value: inkColor };
    shader.uniforms.uChinRim = { value: rimCut };
    shader.uniforms.uChinCresc = { value: crescentK };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = normalize(objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nuniform vec3 uChinInk; uniform float uChinRim; uniform float uChinCresc;')
      .replace(
        '#include <opaque_fragment>',
        `{
          float nv = max(dot(geometryNormal, geometryViewDir), 0.0);
          // Subtle soft jaw shadow crescent on lower-right cheek
          float cresc = smoothstep(0.48, 0.92, 1.0 - nv) * clamp(-geometryNormal.y * 0.56 + geometryNormal.x * 0.42 + 0.16, 0.0, 1.0);
          outgoingLight *= mix(vec3(1.0), vec3(0.89, 0.88, 0.94), cresc * uChinCresc);
          // Unbroken object-space chin ink arc strictly across the lower jaw-collar contact zone
          float chinArc = smoothstep(-0.46, -0.78, vObjN.y);
          float cut = chinArc * uChinRim;
          float aa = max(fwidth(nv) * 1.4, 0.016);
          float chinInk = step(0.02, cut) * (1.0 - smoothstep(cut - aa, cut, nv));
          outgoingLight = mix(outgoingLight, uChinInk, chinInk);
        }\n#include <opaque_fragment>`,
      );
  };
  const suffix = `chin2_obj_${inkCol}_${rimCut}_${crescentK}`;
  mat.customProgramCacheKey = () => `${typeof prevKey === 'function' ? prevKey.call(mat) : ''}_${suffix}`;
  return mat;
}

/** Create a toon or PBR material calibrated for the active render mode. */
export function makeActorMat(color, renderMode = 'A', opts = {}) {
  const map = opts.map || null;
  if (opts.flatCel) {
    const base = new THREE.MeshLambertMaterial({
      color: map ? '#ffffff' : color,
      map,
      side: opts.side ?? THREE.FrontSide,
    });
    if (opts.painterly) {
      return applyPainterlyShader(base, {
        sombra: opts.pSombra || [0.62, 0.56, 0.78],
        brillo: opts.pBrillo ?? 0.035,
        filo: opts.pFilo ?? 0.16,
        veta: opts.pVeta ?? 0.24,
        pint: opts.pPint ?? 0.52,
        shadowAccept: opts.pShAccept ?? 0.55,
        spineBend: opts.spineBend || null,
      });
    }
    return applyFlatCel(base, opts);
  }
  if (renderMode === 'B') {
    // Blender RicksClips hybrid shader: matte Principled BSDF (receives real 3D cave/candle lights & soft spherical falloff)
    // + subtle emissiveMap lift so bright faces & outfits stay readable with cool pastel edge shading instead of muddy dark brown.
    const lift = opts.globeLift ?? 0;
    const hasExplicitEmissive = opts.emissive !== undefined;
    return new THREE.MeshStandardMaterial({
      color: map ? '#ffffff' : color,
      map,
      roughness: opts.roughness ?? (lift > 0 ? 0.90 : 0.72),
      metalness: opts.metalness ?? 0.0,
      emissive: hasExplicitEmissive ? opts.emissive : (lift > 0 ? (map ? (opts.liftCol || '#e0d6ec') : color) : '#000000'),
      emissiveMap: hasExplicitEmissive ? null : (lift > 0 && map ? map : null),
      emissiveIntensity: opts.emissiveIntensity ?? lift,
      envMapIntensity: opts.envMapIntensity ?? (lift > 0 ? 0.30 : 0.62),
      side: opts.side ?? THREE.FrontSide,
    });
  }
  if (opts.emissive && (opts.emissiveIntensity ?? 0) > 0) {
    return new THREE.MeshStandardMaterial({
      color,
      emissive: opts.emissive,
      emissiveIntensity: opts.emissiveIntensity,
      roughness: opts.roughness ?? 0.3,
      metalness: opts.metalness ?? 0.2,
    });
  }
  const base = opts.shiny
    ? new THREE.MeshPhongMaterial({ color: map ? '#ffffff' : color, map, specular: '#ffffff', shininess: 55, side: opts.side ?? THREE.FrontSide })
    : new THREE.MeshLambertMaterial({ color: map ? '#ffffff' : color, map, side: opts.side ?? THREE.FrontSide });
  return Shade.twoTone(base, opts.liftK ?? 0.65, opts.shadeFloor ?? 0);
}

const shadowMesh = (geo, mat, cast = true, receive = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
};

/** Deformed 3D bean-head sphere geometry (subtle crown taper & fuller jaw matching toon.ts headBlob). */
function makeBeanHeadGeo(r) {
  const g = new THREE.SphereGeometry(r, 32, 24);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const yn = y / r; // -1 chin .. +1 crown
    const taper = 1.0 - 0.06 * yn - 0.03 * yn * yn;
    pos.setXYZ(i, x * taper, y, z * taper);
  }
  g.computeVertexNormals();
  return g;
}

/** RicksClips3000 pear-bean 3D torso (exact original 3D shape) + linear height UV mapping
 *  so 1024x1024 costume buttons, belts, pockets, and emblems render distortion-free! */
function makeBeanTorsoGeo(r, h) {
  const g = new THREE.CapsuleGeometry(r, h, 14, 28);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const halfH = r + h * 0.5;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const yn = Math.max(-1, Math.min(1, y / halfH)); // -1 bottom .. +1 neck top
    // Narrower top shoulders (~0.80x), fuller lower belly (~1.09x around yn = -0.35), wide rounded U-base
    let radK = 1.0;
    if (yn >= 0) {
      radK = 1.0 - 0.20 * (yn * yn * 0.8 + yn * 0.2);
    } else {
      const belly = Math.sin(Math.min(1, -yn * 1.25) * Math.PI);
      radK = 1.0 + 0.09 * belly;
    }
    // Gently flatten the very bottom cap into a broad RicksClips bean U-curve
    if (yn < -0.52) {
      const t = (-yn - 0.52) / 0.48;
      y += halfH * 0.13 * (t * t);
      radK *= 1.0 + 0.08 * Math.sin(t * Math.PI * 0.72);
    }
    pos.setXYZ(i, x * radK, y, z * radK);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(1e-4, maxY - minY);
  if (uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setY(i, (pos.getY(i) - minY) / spanY);
    }
    uv.needsUpdate = true;
  }
  g.computeVertexNormals();
  return g;
}

/** Paint crisp 1024x1024 cylindrical torso wrap (u=0.5 faces +Z chest, linear V from neck y=0 to base y=1024). */
function paintTorsoCanvas(outfit) {
  const { canvas, ctx: g } = makeCanvas(1024, 1024);
  if (!g) return canvas;
  const jacket = outfit.armor || outfit.jacket || '#3f6fb5';
  const vest = outfit.vest || null;
  const shirt = outfit.shirt || null;
  const tie = outfit.tie || null;
  const cx = 512;

  g.fillStyle = jacket;
  g.fillRect(0, 0, 1024, 1024);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const drawRoundedRect = (x, y, w, h, r) => {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y); g.quadraticCurveTo(x + w, y, x + w, y + rr);
    g.lineTo(x + w, y + h - rr); g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    g.lineTo(x + rr, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rr);
    g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y);
    g.closePath();
  };

  const paintStripes = (colA = '#e54826', colB = '#f9f0e7', count = 6) => {
    g.fillStyle = colB;
    g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = colA;
    const per = 1024 / count;
    for (let i = 0; i < count + 1; i++) g.fillRect(0, i * per - per * 0.12, 1024, per * 0.52);
  };

  const paintFloral = (cfg = {}) => {
    const fl1 = cfg.flower || '#f26a8d';
    const fl2 = cfg.flower2 || '#ffd166';
    const cen = cfg.center || '#fff8dc';
    const n = cfg.count ?? 32;
    const baseR = cfg.radius ?? 34;
    const cols = Math.max(4, Math.round(Math.sqrt(n * 1.8)));
    const rows = Math.max(3, Math.ceil(n / cols));
    g.save();
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    for (let i = 0; i < cols * rows; i++) {
      const cI = i % cols, rI = Math.floor(i / cols);
      const hv = Math.sin(i * 12.9898 + 1.7) * 43758.5453, j = hv - Math.floor(hv);
      const px = ((cI + 0.5 + (rI % 2) * 0.45 + 0.25 * (j - 0.5)) / cols) * 1024;
      const py = 110 + ((rI + 0.5 + 0.25 * (j - 0.5)) / rows) * 760;
      const rr = baseR * (0.78 + 0.40 * j);
      const rot = j * Math.PI * 2;
      g.fillStyle = i % 2 && fl2 ? fl2 : fl1;
      for (let p = 0; p < 5; p++) {
        const a = rot + (p * Math.PI * 2) / 5;
        g.beginPath();
        g.ellipse(px + Math.cos(a) * rr * 0.58, py + Math.sin(a) * rr * 0.58, rr * 0.44, rr * 0.34, a, 0, Math.PI * 2);
        g.fill(); g.stroke();
      }
      g.fillStyle = cen;
      g.beginPath(); g.arc(px, py, rr * 0.28, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.restore();
  };

  const paintOpenChest = (cfg) => {
    const col = typeof cfg === 'string' ? cfg : (cfg.color || outfit.skin || DEFAULT_SKIN);
    const yTop = Math.round((1 - (cfg?.top ?? 1.0)) * 1024);
    const yBot = Math.round((1 - (cfg?.bottom ?? 0.14)) * 1024);
    const wTop = Math.round((cfg?.widthTop ?? 0.14) * 1024);
    const wBot = Math.round((cfg?.widthBottom ?? 0.085) * 1024);
    const wMid = (wTop + wBot) * 0.5 + 14;
    const yMid = (yTop + yBot) * 0.5;
    g.fillStyle = col;
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx - wBot, yBot);
    g.quadraticCurveTo(cx - wMid, yMid, cx - wTop, yTop);
    g.lineTo(cx + wTop, yTop);
    g.quadraticCurveTo(cx + wMid, yMid, cx + wBot, yBot);
    g.closePath();
    g.fill(); g.stroke();
  };

  const paintBowtie = (cfg) => {
    const col = typeof cfg === 'string' ? cfg : (cfg.color || '#c9343a');
    const by = cfg?.y ?? 204;
    const w = 64, h = 34;
    g.save();
    g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 9;
    for (const sg of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, by);
      g.quadraticCurveTo(cx + sg * w * 0.52, by - h * 0.92, cx + sg * w, by - h * 0.78);
      g.quadraticCurveTo(cx + sg * w * 1.12, by, cx + sg * w, by + h * 0.78);
      g.quadraticCurveTo(cx + sg * w * 0.52, by + h * 0.92, cx, by);
      g.closePath();
      g.fill(); g.stroke();
    }
    g.beginPath(); g.ellipse(cx, by, 15, 18, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  };

  const paintNameTag = (cfg) => {
    const obj = typeof cfg === 'string' ? { text: cfg } : cfg;
    const txt = obj.text || 'STAFF';
    const bg = obj.color || '#fbf8ee';
    const side = (obj.side ?? 1) < 0 ? -1 : 1;
    const tx = cx + side * 124, ty = obj.y ?? 346, w = 116, h = 54;
    g.save();
    g.fillStyle = bg; g.strokeStyle = INK; g.lineWidth = 8;
    drawRoundedRect(tx - w * 0.5, ty - h * 0.5, w, h, 10);
    g.fill(); g.stroke();
    g.fillStyle = INK;
    g.font = 'bold 28px Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, tx, ty + 2);
    g.restore();
  };

  const paintSashTail = (cfg) => {
    const col = typeof cfg === 'object' && cfg?.color ? cfg.color : (outfit.sash || '#c0353a');
    const side = (typeof cfg === 'object' && cfg?.side ? cfg.side : 1) < 0 ? -1 : 1;
    const x0 = cx + side * 168, y0 = 668, y1 = 905, w = 68;
    g.save();
    g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 9;
    g.beginPath();
    g.moveTo(x0 - w * 0.48, y0);
    g.lineTo(x0 + w * 0.48, y0);
    g.quadraticCurveTo(x0 + w * 0.82, (y0 + y1) * 0.5, x0 + w * 0.58, y1);
    g.quadraticCurveTo(x0, y1 - 24, x0 - w * 0.48, y1 - 8);
    g.quadraticCurveTo(x0 - w * 0.68, (y0 + y1) * 0.5, x0 - w * 0.48, y0);
    g.closePath();
    g.fill(); g.stroke();
    g.restore();
  };

  const paintRibs = (cfg) => {
    const col = typeof cfg === 'string' ? cfg : mixHex(jacket, INK, 0.45);
    g.save();
    g.strokeStyle = col; g.lineWidth = 8;
    for (let i = 0; i < 4; i++) {
      const y = 310 + i * 76;
      for (const sg of [-1, 1]) {
        g.beginPath();
        g.moveTo(cx + sg * 24, y);
        g.quadraticCurveTo(cx + sg * 110, y + 26, cx + sg * 204, y - 4);
        g.stroke();
      }
    }
    g.restore();
  };

  const paintDoubleButtons = (cfg) => {
    const bCol = typeof cfg === 'string' ? cfg : (outfit.buttons || '#e8c45a');
    for (const y of [308, 412, 516, 620]) {
      for (const sg of [-1, 1]) {
        g.fillStyle = bCol; g.strokeStyle = INK; g.lineWidth = 8;
        g.beginPath(); g.arc(cx + sg * 74, y, 14, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
  };

  // --- Horizontal Stripes & Floral Base Patterns ---
  if (outfit.stripes) {
    const [a, b] = Array.isArray(outfit.stripes) ? outfit.stripes : ['#e54826', '#f9f0e7'];
    paintStripes(a, b);
  }
  if (outfit.floral) {
    paintFloral(typeof outfit.floral === 'object' ? outfit.floral : {});
  }

  // Subtle vertical tailoring seam on back
  g.strokeStyle = mixHex(jacket, INK, 0.34);
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(8, 120); g.lineTo(8, 900); g.stroke();
  g.beginPath(); g.moveTo(1016, 120); g.lineTo(1016, 900); g.stroke();

  // --- Royal open robe over cream inner tunic ---
  if (outfit.royalRobe) {
    const robeCol = typeof outfit.royalRobe === 'string' ? outfit.royalRobe : '#8c2246';
    const trimCol = outfit.robeTrim || '#eab834';
    const tunicCol = outfit.tunic || '#f2e8da';
    g.fillStyle = robeCol;
    g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = tunicCol;
    g.fillRect(cx - 86, 0, 172, 825);
    g.fillStyle = trimCol;
    g.strokeStyle = INK; g.lineWidth = 10;
    for (const s of [-1, 1]) {
      const lx = s < 0 ? cx - 122 : cx + 82;
      g.fillRect(lx, 0, 40, 825);
      g.strokeRect(lx, 0, 40, 825);
    }
    for (const y of [410, 525, 640]) {
      g.fillStyle = trimCol;
      g.strokeStyle = INK; g.lineWidth = 8;
      g.beginPath(); g.arc(cx, y, 16, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.strokeStyle = INK; g.lineWidth = 12;
    g.beginPath(); g.moveTo(0, 815); g.lineTo(1024, 815); g.stroke();
  }

  // --- Medieval segmented plate armor with rivets, leather belt & heraldic shield cross ---
  if (outfit.armor) {
    const plateCol = typeof outfit.armor === 'string' ? outfit.armor : '#a3b1bf';
    const plateDark = mixHex(plateCol, '#3d4a5a', 0.24);
    const crossCol = outfit.armorCross || '#cc332e';
    const bands = [265, 390, 520, 635, 735];
    g.fillStyle = plateDark;
    g.fillRect(0, 735, 1024, 289);
    g.strokeStyle = INK; g.lineWidth = 10;
    for (const y of bands) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke();
    }
    g.fillStyle = mixHex(plateCol, INK, 0.55);
    for (const y of [330, 455, 580, 685]) {
      for (const x of [cx - 175, cx + 175, cx - 340, cx + 340]) {
        g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
      }
    }
    g.fillStyle = '#5c4030';
    g.fillRect(0, 504, 1024, 46);
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, 504); g.lineTo(1024, 504); g.moveTo(0, 550); g.lineTo(1024, 550); g.stroke();
    g.fillStyle = '#e6b83e';
    g.fillRect(cx - 34, 496, 68, 62);
    g.strokeRect(cx - 34, 496, 68, 62);

    const ew = 92, eh = 114, ey = 282;
    g.fillStyle = crossCol;
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx - ew * 0.5, ey);
    g.lineTo(cx + ew * 0.5, ey);
    g.lineTo(cx + ew * 0.5, ey + eh * 0.62);
    g.lineTo(cx, ey + eh);
    g.lineTo(cx - ew * 0.5, ey + eh * 0.62);
    g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = '#f8f5ee';
    g.fillRect(cx - 13, ey + 14, 26, eh - 30);
    g.fillRect(cx - 32, ey + 38, 64, 24);
  }

  // --- Coat hem with crisp border & center hem vent ---
  if (outfit.coatHem) {
    g.fillStyle = mixHex(jacket, INK, 0.20);
    g.fillRect(0, 775, 1024, 249);
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, 775); g.lineTo(1024, 775); g.moveTo(cx, 775); g.lineTo(cx, 1024); g.stroke();
  }

  // --- Classic vest panel with crisp ink seams & welt pocket ticks ---
  if (vest) {
    g.fillStyle = vest;
    g.fillRect(cx - 114, 150, 228, 560);
    g.strokeStyle = INK; g.lineWidth = 10;
    g.strokeRect(cx - 114, 150, 228, 560);
    g.beginPath(); g.moveTo(cx, 260); g.lineTo(cx, 710); g.stroke();
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(cx - 92, 575); g.lineTo(cx - 38, 575); g.moveTo(cx + 38, 575); g.lineTo(cx + 92, 575); g.stroke();
  }

  // --- Gentleman Waistcoat with tucked V-collar, 5 buttons & draped gold pocket-watch chain ---
  if (outfit.waistcoat) {
    g.fillStyle = '#f9f7f2';
    g.strokeStyle = INK; g.lineWidth = 11;
    g.beginPath();
    g.moveTo(cx - 104, 0);
    g.lineTo(cx + 104, 0);
    g.lineTo(cx, 330);
    g.closePath();
    g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(cx - 80, 32); g.lineTo(cx - 38, 176); g.lineTo(cx, 128);
    g.lineTo(cx + 38, 176); g.lineTo(cx + 80, 32);
    g.stroke();
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath(); g.moveTo(cx, 328); g.lineTo(cx, 754); g.stroke();
    const btnCol = outfit.buttons || mixHex(jacket, '#fff6d0', 0.25);
    for (const y of [380, 462, 544, 626, 708]) {
      g.fillStyle = btnCol;
      g.strokeStyle = INK; g.lineWidth = 8;
      g.beginPath(); g.arc(cx, y, 14, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (outfit.watchChain !== false) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push([cx + 10 + t * 150, 544 + t * 18 + Math.sin(t * Math.PI) * 56]);
      }
      g.strokeStyle = INK; g.lineWidth = 22;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      for (const [x, y] of pts) {
        g.fillStyle = '#f5cb42';
        g.strokeStyle = INK; g.lineWidth = 5;
        g.beginPath(); g.arc(x, y, 9.5, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      g.strokeStyle = INK; g.lineWidth = 10;
      g.beginPath(); g.moveTo(cx + 142, 548); g.lineTo(cx + 204, 568); g.stroke();
    }
  }

  // --- Shirt V-neck opening tucked cleanly up to chin (y=0) with folded collar points ---
  if (shirt && !outfit.waistcoat) {
    g.fillStyle = shirt;
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx - 104, 0);
    g.lineTo(cx + 104, 0);
    g.lineTo(cx, 440);
    g.closePath();
    g.fill(); g.stroke();
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(cx - 76, 48); g.lineTo(cx - 34, 178); g.lineTo(cx, 126);
    g.lineTo(cx + 34, 178); g.lineTo(cx + 76, 48);
    g.stroke();
  }

  // --- Tailored Tie with crisp Windsor knot ---
  if (tie) {
    g.fillStyle = tie;
    g.strokeStyle = INK; g.lineWidth = 9;
    g.beginPath();
    g.moveTo(cx - 22, 160); g.lineTo(cx + 22, 160);
    g.lineTo(cx + 34, 412); g.lineTo(cx, 470); g.lineTo(cx - 34, 412);
    g.closePath();
    g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(cx - 28, 128); g.lineTo(cx + 28, 128); g.lineTo(cx + 18, 178); g.lineTo(cx - 18, 178);
    g.closePath();
    g.fill(); g.stroke();
  }

  // --- Tailored Notched Lapels ---
  if (outfit.lapels) {
    const lapCol = typeof outfit.lapels === 'string' ? outfit.lapels : mixHex(jacket, '#000000', 0.16);
    g.fillStyle = lapCol;
    g.strokeStyle = INK; g.lineWidth = 10;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + s * 86, 40);
      g.lineTo(cx + s * 170, 224);
      g.lineTo(cx + s * 134, 248);
      g.lineTo(cx + s * 156, 286);
      g.lineTo(cx + s * 36, 466);
      g.closePath();
      g.fill(); g.stroke();
    }
  }

  // --- Folded Pocket Square + Welt Pocket ---
  if (outfit.pocSq) {
    g.fillStyle = outfit.pocSq;
    g.strokeStyle = INK; g.lineWidth = 8;
    g.beginPath();
    g.moveTo(cx + 104, 392); g.lineTo(cx + 158, 356); g.lineTo(cx + 178, 404); g.lineTo(cx + 108, 412);
    g.closePath();
    g.fill(); g.stroke();
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(cx + 98, 412); g.lineTo(cx + 186, 404); g.stroke();
  }

  // --- Red Polka-Dot Bandana / Neck Kerchief tucked flush under chin ---
  if (outfit.bandana) {
    const bCol = typeof outfit.bandana === 'string' ? outfit.bandana : '#cf3832';
    g.fillStyle = bCol;
    g.strokeStyle = INK; g.lineWidth = 11;
    g.beginPath();
    g.moveTo(cx - 116, 0);
    g.lineTo(cx + 116, 0);
    g.lineTo(cx + 30, 275);
    g.lineTo(cx - 30, 275);
    g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = outfit.bandanaDots || '#faf5eb';
    for (const [dx, dy] of [[-58, 92], [0, 86], [58, 92], [-34, 152], [34, 152], [0, 214]]) {
      g.beginPath(); g.arc(cx + dx, dy, 10, 0, Math.PI * 2); g.fill();
    }
  }

  // --- Twin Vertical Suspenders with Stitches & Gold Clasps ---
  if (outfit.suspenders) {
    const sCol = typeof outfit.suspenders === 'string' ? outfit.suspenders : '#543c32';
    for (const s of [-1, 1]) {
      const sx = cx + s * 64;
      g.fillStyle = sCol;
      g.strokeStyle = INK; g.lineWidth = 9;
      g.fillRect(sx - 18, 0, 36, 753);
      g.strokeRect(sx - 18, 0, 36, 753);
      g.fillStyle = mixHex(sCol, '#e8d8c0', 0.45);
      for (let y = 110; y < 710; y += 54) {
        g.beginPath(); g.arc(sx, y, 4.5, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#ebb93c';
      g.strokeStyle = INK; g.lineWidth = 7;
      g.fillRect(sx - 21, 706, 42, 42);
      g.strokeRect(sx - 21, 706, 42, 42);
    }
    g.fillStyle = '#e8f5f0';
    g.strokeStyle = INK; g.lineWidth = 7;
    for (const y of [355, 480, 605]) {
      g.beginPath(); g.arc(cx, y, 11, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }

  // --- Outlined Chest Pocket ---
  if (outfit.pocket) {
    const pCol = typeof outfit.pocket === 'string' ? outfit.pocket : mixHex(jacket, '#000000', 0.08);
    g.fillStyle = pCol;
    g.strokeStyle = INK; g.lineWidth = 8;
    const px = cx - 188, py = 468, pw = 80, ph = 94;
    g.fillRect(px, py, pw, ph);
    g.strokeRect(px, py, pw, ph);
    g.beginPath(); g.moveTo(px, py + 22); g.lineTo(px + pw, py + 22); g.stroke();
  }

  // --- Official Tricolour Sash ---
  if (outfit.officialSash) {
    const [c1, c2, c3] = Array.isArray(outfit.officialSash) ? outfit.officialSash : ['#1f4788', '#f4f1ea', '#c22d30'];
    const drawDiag = (col, dy, w) => {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath(); g.moveTo(cx - 260, 180 + dy); g.lineTo(cx + 260, 670 + dy); g.stroke();
    };
    drawDiag(INK, 0, 86);
    drawDiag(c1, -18, 22);
    drawDiag(c2, 0, 22);
    drawDiag(c3, 18, 22);
  }

  // --- Waist Belt with Stitches & Outlined Buckle ---
  if (outfit.belt) {
    g.fillStyle = outfit.belt;
    g.fillRect(0, 646, 1024, 58);
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, 646); g.lineTo(1024, 646); g.moveTo(0, 704); g.lineTo(1024, 704); g.stroke();
    g.fillStyle = '#e0e3e8';
    g.fillRect(cx - 38, 634, 76, 82);
    g.strokeRect(cx - 38, 634, 76, 82);
    g.fillStyle = outfit.belt;
    g.fillRect(cx - 18, 654, 36, 42);
    g.strokeRect(cx - 18, 654, 36, 42);
  }

  // --- Waist Sash with Fold Lines ---
  if (outfit.sash) {
    g.fillStyle = outfit.sash;
    g.fillRect(0, 622, 1024, 78);
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, 622); g.lineTo(1024, 622); g.moveTo(0, 700); g.lineTo(1024, 700); g.stroke();
    g.strokeStyle = mixHex(outfit.sash, INK, 0.42); g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, 656); g.lineTo(1024, 656); g.stroke();
  }

  // --- Upgraded Artisan Apron (Neck Straps + Waist Ties + Center Pocket!) ---
  if (outfit.apron) {
    g.fillStyle = '#5a3b2a';
    g.fillRect(0, 560, 1024, 34);
    g.strokeStyle = INK; g.lineWidth = 8;
    g.beginPath(); g.moveTo(0, 560); g.lineTo(1024, 560); g.moveTo(0, 594); g.lineTo(1024, 594); g.stroke();
    // Neck bib straps tucked neatly up to collar
    g.strokeStyle = INK; g.lineWidth = 28;
    g.beginPath(); g.moveTo(cx - 72, 0); g.lineTo(cx - 98, 300); g.moveTo(cx + 72, 0); g.lineTo(cx + 98, 300); g.stroke();
    g.strokeStyle = outfit.apron; g.lineWidth = 12;
    g.beginPath(); g.moveTo(cx - 72, 0); g.lineTo(cx - 98, 300); g.moveTo(cx + 72, 0); g.lineTo(cx + 98, 300); g.stroke();
    // Main apron bib + skirt
    g.fillStyle = outfit.apron;
    g.strokeStyle = INK; g.lineWidth = 10;
    g.fillRect(cx - 118, 286, 236, 274);
    g.strokeRect(cx - 118, 286, 236, 274);
    g.fillRect(cx - 178, 560, 356, 370);
    g.strokeRect(cx - 178, 560, 356, 370);
    // Front apron pocket
    g.fillStyle = mixHex(outfit.apron, INK, 0.08);
    g.fillRect(cx - 72, 656, 144, 112);
    g.strokeRect(cx - 72, 656, 144, 112);
  }

  // --- Upgraded Classical Toga Drape (Bold Fold Lines + Gold Border Trim) ---
  if (outfit.toga) {
    g.strokeStyle = INK; g.lineWidth = 96;
    g.beginPath(); g.moveTo(cx - 240, 180); g.lineTo(cx + 240, 710); g.stroke();
    g.strokeStyle = outfit.toga; g.lineWidth = 74;
    g.beginPath(); g.moveTo(cx - 240, 180); g.lineTo(cx + 240, 710); g.stroke();
    g.strokeStyle = mixHex(outfit.toga, '#fff3cc', 0.35); g.lineWidth = 14;
    g.beginPath(); g.moveTo(cx - 224, 198); g.lineTo(cx + 224, 692); g.stroke();
    g.strokeStyle = mixHex(outfit.toga, INK, 0.45); g.lineWidth = 6;
    g.beginPath(); g.moveTo(cx - 252, 212); g.lineTo(cx + 210, 720); g.stroke();
  }

  // --- Ribbed Sweater Hem Band ---
  if (outfit.ribHem) {
    const hCol = typeof outfit.ribHem === 'string' ? outfit.ribHem : '#c9942a';
    g.fillStyle = hCol;
    g.fillRect(0, 744, 1024, 68);
    g.strokeStyle = mixHex(hCol, INK, 0.45);
    g.lineWidth = 6;
    for (let x = 16; x < 1024; x += 28) {
      g.beginPath(); g.moveTo(x, 748); g.lineTo(x, 808); g.stroke();
    }
    g.strokeStyle = INK; g.lineWidth = 8;
    g.beginPath(); g.moveTo(0, 744); g.lineTo(1024, 744); g.moveTo(0, 812); g.lineTo(1024, 812); g.stroke();
  }

  // --- Casual Pullover V-Collar / Placket tucked cleanly to neck ---
  if (outfit.vCollar) {
    const innerCol = typeof outfit.vCollar === 'string' ? outfit.vCollar : '#c9382e';
    g.fillStyle = innerCol;
    g.strokeStyle = INK; g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx - 72, 0); g.lineTo(cx + 72, 0); g.lineTo(cx, 250); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = mixHex(jacket, '#ffffff', 0.14);
    g.fillRect(cx - 24, 240, 48, 122);
    g.strokeStyle = mixHex(jacket, INK, 0.55); g.lineWidth = 7;
    g.strokeRect(cx - 24, 240, 48, 122);
    g.fillStyle = '#f2efe6';
    g.strokeStyle = INK; g.lineWidth = 6;
    g.beginPath(); g.arc(cx, 304, 15, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  // --- Opt-in Dark Trouser Bottom Cap (pantsCap: true | '#hex') ---
  if (outfit.pantsCap && !outfit.dress && !outfit.armor && !outfit.royalRobe) {
    const pCol = typeof outfit.pantsCap === 'string' ? outfit.pantsCap : (outfit.pants || '#453838');
    g.fillStyle = pCol;
    g.fillRect(0, 754, 1024, 270);
    g.strokeStyle = INK; g.lineWidth = 13;
    g.beginPath(); g.moveTo(0, 754); g.lineTo(1024, 754); g.stroke();
  }

  // --- Additional Character-Pack Torso Details (openChest, ribs, doubleButtons, bowtie, nameTag, sashTail) ---
  if (outfit.openChest) paintOpenChest(outfit.openChest);
  if (outfit.ribs) paintRibs(outfit.ribs);
  if (outfit.doubleButtons) paintDoubleButtons(outfit.doubleButtons);
  if (outfit.bowtie) paintBowtie(outfit.bowtie);
  if (outfit.nameTag) paintNameTag(outfit.nameTag);
  if (outfit.sashTail) paintSashTail(outfit.sashTail);

  // --- Declarative Custom Torso Layers Array ---
  if (Array.isArray(outfit.layers)) {
    for (const ly of outfit.layers) {
      if (!ly || !ly.type) continue;
      if (ly.type === 'stripes') paintStripes(ly.a || '#e54826', ly.b || '#f9f0e7', ly.count || 6);
      else if (ly.type === 'floral') paintFloral(ly);
      else if (ly.type === 'open') paintOpenChest(ly);
      else if (ly.type === 'bowtie') paintBowtie(ly);
      else if (ly.type === 'nameTag') paintNameTag(ly);
      else if (ly.type === 'sashTail') paintSashTail(ly);
      else if (ly.type === 'ribs') paintRibs(ly.color || true);
      else if (ly.type === 'band') {
        const y1 = Math.round((1 - (ly.top ?? 0.42)) * 1024);
        const y0 = Math.round((1 - (ly.bottom ?? 0.30)) * 1024);
        g.fillStyle = ly.color || '#c0353a';
        g.fillRect(0, y1, 1024, Math.max(4, y0 - y1));
        g.strokeStyle = INK; g.lineWidth = 9;
        g.beginPath(); g.moveTo(0, y1); g.lineTo(1024, y1); g.moveTo(0, y0); g.lineTo(1024, y0); g.stroke();
      } else if (ly.type === 'panel') {
        const y1 = Math.round((1 - (ly.top ?? 0.72)) * 1024);
        const y0 = Math.round((1 - (ly.bottom ?? 0.08)) * 1024);
        const hw = Math.round((ly.width ?? 0.15) * 1024);
        g.fillStyle = ly.color || '#f4efe2'; g.strokeStyle = INK; g.lineWidth = 9;
        g.fillRect(cx - hw, y1, hw * 2, Math.max(4, y0 - y1));
        g.strokeRect(cx - hw, y1, hw * 2, Math.max(4, y0 - y1));
      } else if (ly.type === 'buttons') {
        const n = Math.max(1, ly.count ?? 4);
        const bx = cx + Math.round((ly.offsetX ?? 0) * 1024);
        const y1 = Math.round((1 - (ly.top ?? 0.70)) * 1024);
        const y0 = Math.round((1 - (ly.bottom ?? 0.34)) * 1024);
        const r = ly.radius ?? 14;
        for (let i = 0; i < n; i++) {
          const y = n > 1 ? y1 + ((y0 - y1) * i) / (n - 1) : y1;
          g.fillStyle = ly.color || '#e8c45a'; g.strokeStyle = INK; g.lineWidth = 7;
          g.beginPath(); g.arc(bx, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        }
      }
    }
  }

  // --- Default Buttons (skipped for outfits with custom buttons/panels) ---
  const skipDefBtns = outfit.apron || outfit.buttons === false || outfit.vCollar || outfit.waistcoat || outfit.armor || outfit.royalRobe || outfit.suspenders
    || outfit.doubleButtons || ((outfit.stripes || outfit.openChest || outfit.floral || outfit.ribs || outfit.layers) && !outfit.buttons);
  if (!skipDefBtns) {
    const bCol = outfit.buttons || (tie ? '#1d1b1e' : mixHex(jacket, '#000000', 0.35));
    const ys = tie ? [532, 608, 684] : [340, 444, 548, 652];
    for (const y of ys) {
      g.fillStyle = bCol;
      g.strokeStyle = INK; g.lineWidth = 8;
      g.beginPath(); g.arc(cx, y, 14, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }

  // --- Optional Soot / Ash Smudge Overlay (0..1) for Explosion Comedy Gags ---
  const soot = Math.max(0, Math.min(1, Number(outfit.soot) || 0));
  if (soot > 0.01) {
    const smudges = [[440, 240, 128], [585, 360, 146], [478, 540, 162], [620, 660, 118], [345, 430, 112]];
    for (const [sx, sy, sr] of smudges) {
      const gr = g.createRadialGradient(sx, sy, sr * 0.14, sx, sy, sr);
      gr.addColorStop(0, `rgba(24, 20, 22, ${(0.70 * soot).toFixed(3)})`);
      gr.addColorStop(0.62, `rgba(38, 34, 36, ${(0.34 * soot).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(38, 34, 36, 0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();
    }
  }
  return canvas;
}

/** Smoothly trace a polyline on Canvas2D (midpoint quadratic curve; duplicate a point for a crisp V-part notch). */
function traceSmoothLine(ctx, pts, move = true) {
  if (!pts.length) return;
  if (move) ctx.moveTo(pts[0][0], pts[0][1]);
  else ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

/** Paint flush RicksClips-style scalp hair, hairline ink border, sideburns, and strand strokes onto the 1024x512 head UV. */
function paintHairOnHead(ctx, outfit) {
  const rawHat = outfit.hat;
  const isHatHair = isHairStyle(rawHat);
  const explicitBald = outfit.hair === false || outfit.hair === 'none' || outfit.hair === 'bald';
  const comboHair = (!isHatHair && isHairStyle(outfit.hairStyle)) ? outfit.hairStyle : null;
  if (!isHatHair && !comboHair && (!rawHat || explicitBald)) return;
  if (explicitBald && !isHatHair) return;

  const kind = isHatHair ? rawHat : (comboHair || rawHat);
  const isHair = isHatHair || Boolean(comboHair && !outfit.bangs);
  const isWhiteBald = kind === 'hair_balding_white';
  const defaultCol = isWhiteBald ? DEFAULT_WHITE_HAIR : (outfit.moustache || outfit.beard || '#4a3525');
  const hCol = (typeof outfit.hair === 'string' && outfit.hair && outfit.hair !== 'none' && outfit.hair !== 'bald')
    ? outfit.hair : defaultCol;
  const hShade = mixHex(hCol, INK, 0.28);
  const strandCol = mixHex(hCol, INK, isWhiteBald ? 0.35 : 0.48);
  const lineW = 12.0;

  const fillTopCap = (pts, strokeEdge = true) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1024, 0);
    ctx.lineTo(1024, pts[pts.length - 1][1]);
    traceSmoothLine(ctx, [...pts].reverse(), false);
    ctx.closePath();
    ctx.fillStyle = hCol;
    ctx.fill();
    // Subtle 2-tone cel shade band near lower hairline for clean illustrated depth
    ctx.clip();
    ctx.fillStyle = hShade;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(0, 232, 1024, 130);
    ctx.globalAlpha = 1.0;
    ctx.restore();
    if (strokeEdge) {
      ctx.save();
      ctx.beginPath();
      traceSmoothLine(ctx, pts);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
  };

  const drawStrands = (curves, width = 6.0) => {
    ctx.save();
    ctx.strokeStyle = strandCol;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of curves) {
      ctx.beginPath();
      traceSmoothLine(ctx, c);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Hair peeking under a hat (auto-enabled unless outfit.hair === false/'bald')
  if (!isHair) {
    const defaultBangs = rawHat === 'beanie'
      ? 'wavy'
      : rawHat === 'conductor' ? 'conductor'
        : rawHat === 'bowler' ? 'back_crop'
          : rawHat === 'crown' ? 'king'
            : (rawHat === 'knight_helm' || rawHat === 'helmet') ? 'knight'
              : (rawHat === 'beret' || rawHat === 'flatcap') ? 'side' : 'short';
    const bStyle = outfit.bangs || defaultBangs;

    if (bStyle === 'conductor') {
      fillTopCap([
        [0, 314], [190, 312], [280, 294], [332, 288], [362, 256], [374, 198],
        [428, 174], [512, 168], [596, 174], [650, 198], [662, 256],
        [692, 288], [744, 294], [834, 312], [1024, 314],
      ]);
      return;
    }
    if (bStyle === 'back_crop') {
      fillTopCap([
        [0, 272], [210, 268], [298, 250], [344, 218], [382, 172],
        [512, 166], [642, 172], [680, 218], [726, 250], [814, 268], [1024, 272],
      ]);
      return;
    }
    if (bStyle === 'king') {
      fillTopCap([
        [0, 316], [190, 310], [276, 290], [332, 274], [358, 216], [392, 172],
        [512, 162], [632, 172], [666, 216], [692, 274], [748, 290], [834, 310], [1024, 316],
      ]);
      return;
    }
    if (bStyle === 'knight') {
      fillTopCap([
        [0, 286], [220, 282], [312, 266], [348, 224], [386, 178],
        [512, 168], [638, 178], [676, 224], [712, 266], [804, 282], [1024, 286],
      ]);
      return;
    }

    if (bStyle === 'wavy') {
      const pts = [[0, 268], [180, 264], [284, 246], [336, 214]];
      const bumps = 6;
      for (let i = 0; i <= bumps * 2; i++) {
        const x = 350 + (324 * i) / (bumps * 2);
        const y = i % 2 === 0 ? 188 : 210;
        pts.push([x, y]);
      }
      pts.push([688, 214], [740, 246], [844, 264], [1024, 268]);
      fillTopCap(pts, false);
      return;
    }
    if (bStyle === 'side') {
      fillTopCap([
        [0, 304], [180, 300], [268, 286], [312, 282], [344, 274], [358, 232],
        [374, 188], [412, 168], [430, 148], [456, 174], [524, 194], [608, 206],
        [662, 214], [672, 262], [696, 282], [756, 286], [844, 300], [1024, 304],
      ]);
      drawStrands([
        [[436, 154], [504, 174], [588, 188]],
        [[458, 144], [542, 162], [634, 182]],
        [[300, 224], [326, 244], [340, 268]],
      ], 5.4);
      return;
    }
    if (bStyle === 'part') {
      fillTopCap([
        [0, 308], [176, 304], [260, 288], [308, 282], [344, 270], [362, 222],
        [394, 190], [456, 184], [512, 152], [568, 184], [630, 190],
        [662, 222], [680, 270], [716, 282], [764, 288], [848, 304], [1024, 308],
      ]);
      drawStrands([
        [[498, 154], [454, 166], [408, 178]],
        [[526, 154], [570, 166], [616, 178]],
      ], 5.4);
      return;
    }
    if (bStyle === 'straight') {
      fillTopCap([
        [0, 304], [180, 300], [274, 286], [332, 278], [356, 244], [364, 202],
        [436, 200], [512, 198], [588, 200], [660, 202], [668, 244],
        [692, 278], [750, 286], [844, 300], [1024, 304],
      ]);
      drawStrands([
        [[442, 164], [442, 190]],
        [[512, 162], [512, 188]],
        [[582, 164], [582, 190]],
      ], 5.0);
      return;
    }
    fillTopCap([
      [0, 308], [180, 304], [262, 288], [306, 282], [338, 284], [358, 256],
      [364, 214], [398, 182], [512, 172], [626, 182], [660, 214],
      [666, 256], [686, 284], [718, 282], [762, 288], [844, 304], [1024, 308],
    ]);
    drawStrands([
      [[294, 224], [322, 244], [338, 268]],
      [[730, 224], [702, 244], [686, 268]],
    ], 5.2);
    return;
  }

  if (kind === 'hair') {
    // Classic RicksClips center-parted flush hair with soft curved sideburns & hand-drawn parting strands
    fillTopCap([
      [0, 312], [160, 308], [248, 290], [304, 284], [344, 266], [364, 206],
      [404, 168], [462, 162], [506, 134], [506, 134], [552, 162], [614, 168],
      [656, 206], [676, 266], [716, 284], [776, 290], [864, 308], [1024, 312],
    ]);
    drawStrands([
      [[494, 130], [454, 138], [412, 154]],
      [[484, 114], [430, 124], [378, 152]],
      [[518, 130], [560, 138], [602, 154]],
      [[528, 114], [584, 126], [636, 154]],
    ], 6.5);
  } else if (kind === 'hair_bowl') {
    // Flush bold bowl-cut with crisp straight horizontal bangs
    fillTopCap([
      [0, 272], [210, 268], [306, 240], [346, 190], [386, 168],
      [512, 164], [638, 168], [678, 190], [718, 240], [814, 268], [1024, 272],
    ]);
    drawStrands([
      [[454, 118], [450, 150]],
      [[512, 114], [512, 148]],
      [[570, 118], [574, 150]],
    ], 5.6);
  } else if (kind === 'hair_sidepart') {
    // Flush sleek asymmetrical side-parted hair with comb-over strands & neat sideburns
    fillTopCap([
      [0, 310], [170, 304], [256, 286], [310, 278], [346, 258], [366, 200],
      [402, 166], [434, 132], [434, 132], [488, 158], [568, 164], [632, 174],
      [664, 210], [682, 258], [718, 280], [774, 288], [858, 304], [1024, 310],
    ]);
    drawStrands([
      [[448, 128], [518, 132], [592, 148]],
      [[458, 110], [542, 118], [624, 146]],
      [[422, 130], [394, 142], [368, 162]],
    ], 6.4);
  } else if (kind === 'hair_bun' || kind === 'hair_ponytail') {
    // Sleek pulled-back scalp flush inside head contour (3D bun/ponytail emerges cleanly from crown/back)
    fillTopCap([
      [0, 306], [180, 298], [270, 274], [326, 250], [358, 196],
      [410, 156], [512, 148], [614, 156], [666, 196], [698, 250],
      [754, 274], [844, 298], [1024, 306],
    ]);
    const dirY = kind === 'hair_bun' ? 78 : 112;
    drawStrands([
      [[428, 140], [456, 108], [484, dirY]],
      [[596, 140], [568, 108], [540, dirY]],
      [[356, 212], [386, 166], [428, 118]],
      [[668, 212], [638, 166], [596, 118]],
    ], 5.2);
  } else if (kind === 'hair_long') {
    // Center-parted flush forehead hairline feeding seamlessly into 3D side/back curtains
    fillTopCap([
      [0, 336], [190, 332], [290, 302], [344, 244], [372, 184],
      [422, 156], [474, 148], [512, 124], [512, 124], [550, 148],
      [602, 156], [652, 184], [680, 244], [734, 302], [834, 332], [1024, 336],
    ]);
    drawStrands([
      [[502, 118], [448, 130], [392, 160]],
      [[522, 118], [576, 130], [632, 160]],
    ], 5.4);
  } else if (kind === 'hair_mullet') {
    // Textured short forehead bangs + high-cropped sides + low back nape leading into 3D mullet tail
    fillTopCap([
      [0, 332], [176, 326], [254, 296], [296, 240], [336, 198], [384, 162],
      [430, 146], [458, 166], [492, 142], [526, 166], [562, 144], [596, 164],
      [640, 162], [688, 198], [728, 240], [770, 296], [848, 326], [1024, 332],
    ]);
    drawStrands([
      [[448, 112], [470, 138]],
      [[512, 108], [524, 140]],
      [[574, 114], [562, 138]],
    ], 5.2);
  } else if (kind === 'hair_spiky') {
    // Jagged spiky forehead bangs + neat tapered sides (3D spikes burst cleanly from crown)
    fillTopCap([
      [0, 302], [180, 296], [280, 274], [336, 242], [364, 190],
      [402, 158], [434, 138], [462, 166], [498, 134], [534, 166],
      [568, 138], [604, 164], [656, 190], [688, 242], [744, 274],
      [844, 296], [1024, 302],
    ]);
  } else if (kind === 'hair_curly') {
    // Bubbly scalloped hairline flush behind the outer 3D curly puff ring
    fillTopCap([
      [0, 316], [180, 308], [280, 278], [338, 236], [368, 184],
      [414, 162], [446, 146], [480, 162], [512, 144], [544, 162],
      [578, 146], [610, 162], [656, 184], [686, 236], [744, 278],
      [844, 308], [1024, 316],
    ]);
  } else if (kind === 'hair_balding' || kind === 'hair_balding_white') {
    // Exposed smooth bald crown; horseshoe fringe painted cleanly around sides & back with ink outline
    const drawBand = (topPts, botPts) => {
      ctx.save();
      ctx.beginPath();
      traceSmoothLine(ctx, topPts);
      ctx.lineTo(botPts[botPts.length - 1][0], botPts[botPts.length - 1][1]);
      traceSmoothLine(ctx, [...botPts].reverse(), false);
      ctx.closePath();
      ctx.fillStyle = hCol;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    };
    // Left half wrapping from back seam (0) to left temple (346)
    drawBand(
      [[0, 212], [120, 216], [230, 224], [312, 220], [346, 238]],
      [[0, 326], [140, 322], [248, 306], [318, 292], [346, 266]],
    );
    // Right half wrapping from right temple (678) to back seam (1024)
    drawBand(
      [[678, 238], [712, 220], [794, 224], [904, 216], [1024, 212]],
      [[678, 266], [706, 292], [776, 306], [884, 322], [1024, 326]],
    );
    // Cover the vertical internal seam lines at x=0 and x=1024 cleanly
    ctx.fillStyle = hCol;
    ctx.fillRect(0, 218, 14, 102);
    ctx.fillRect(1010, 218, 14, 102);
    drawStrands([
      [[240, 258], [286, 250], [326, 254]],
      [[784, 258], [738, 250], [698, 254]],
    ], 5.0);
  }
}

/** Paint a 1024x512 equirectangular head face texture reusing toon.ts drawFace() verbatim + flush painted hair + optional soot smudges. */
function paintHeadCanvas(ctx, T, outfit, faceOpts) {
  if (!ctx) return;
  const baseSkin = outfit.skin || DEFAULT_SKIN;
  const blush = faceOpts.blush || 0;
  const skin = blush > 0.01 ? mixHex(baseSkin, '#e84a48', Math.min(0.45, blush * 0.45)) : baseSkin;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 1024, 512);

  paintHairOnHead(ctx, outfit);

  // Optional charred soot/ash smudges across cheeks, temples & forehead (keeps mouth/eyes crisp!)
  const soot = Math.max(0, Math.min(1, Number(faceOpts.soot ?? outfit.soot) || 0));
  if (soot > 0.01) {
    const spots = [[426, 226, 52], [600, 236, 54], [442, 326, 46], [588, 320, 44], [514, 178, 50]];
    for (const [sx, sy, sr] of spots) {
      const gr = ctx.createRadialGradient(sx, sy, sr * 0.14, sx, sy, sr);
      gr.addColorStop(0, `rgba(30, 24, 26, ${(0.56 * soot).toFixed(3)})`);
      gr.addColorStop(0.65, `rgba(46, 40, 42, ${(0.24 * soot).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(46, 40, 42, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (T && typeof T.Pen === 'function' && typeof T.drawFace === 'function') {
    const p = new T.Pen(ctx);
    const hasBrim = !!outfit.hat && !isHairStyle(outfit.hat) && outfit.hat !== 'bonnet' && outfit.hat !== 'cap' && outfit.hat !== 'crown' && outfit.hat !== 'curlers';
    const effStyle = faceOpts.faceStyle || outfit.faceStyle || 'classic';
    const isClassic = effStyle === 'classic' || effStyle === 'painterly';
    const bangCfg = outfit.bangCover ? (typeof outfit.bangCover === 'object' ? outfit.bangCover : { side: 1 }) : null;
    const hideEye = faceOpts.hideEye ?? outfit.hideEye ?? (bangCfg ? ((bangCfg.side ?? 1) < 0 ? -1 : 1) : undefined);
    // When sculpted 3D beard is active, only draw 2D moustache if explicitly provided on outfit.moustache
    const mCol = outfit.beard ? outfit.moustache : outfit.moustache;
    T.drawFace(p, 512, isClassic ? 268 : 272, isClassic ? 326 : 345, {
      expr: faceOpts.expr || 'neutral',
      facing: faceOpts.facing || 0,
      look: faceOpts.look || 0,
      lookY: faceOpts.lookY || 0,
      pupilScale: faceOpts.pupilScale ?? 1,
      mouthOpen: faceOpts.mouthOpen || 0,
      browL: faceOpts.browL,
      browR: faceOpts.browR,
      sweat: faceOpts.sweat,
      faceStyle: effStyle,
      blink: faceOpts.blink || false,
      brim: hasBrim,
      skin,
      moustache: mCol,
      brows: outfit.brows,
      blush,
      fakeStache: faceOpts.fakeStache || 0,
      stout: outfit.build === 'stout',
      viseme: faceOpts.viseme ?? null,
      wink: faceOpts.wink ?? 0,
      glasses: faceOpts.glasses ?? outfit.glasses ?? false,
      eyepatch: faceOpts.eyepatch ?? outfit.eyepatch ?? false,
      tongue: faceOpts.tongue ?? 0,
      cigar: faceOpts.cigar ?? outfit.cigar ?? false,
      eyeOverride: faceOpts.eyeOverride ?? outfit.eyeOverride,
      eyeGlow: faceOpts.eyeGlow ?? outfit.eyeGlow,
      eyeGlowSide: faceOpts.eyeGlowSide ?? outfit.eyeGlowSide,
      brushStroke: faceOpts.brushStroke ?? outfit.brushStroke,
      scar: faceOpts.scar ?? outfit.scar,
      hideEye,
      stubble: faceOpts.stubble ?? outfit.stubble,
      goatee: faceOpts.goatee ?? outfit.goatee,
      goldTooth: faceOpts.goldTooth ?? outfit.goldTooth,
      bubblegum: faceOpts.bubblegum ?? outfit.bubblegum,
      mouthTilt: faceOpts.mouthTilt ?? outfit.mouthTilt,
      mouthOffsetX: faceOpts.mouthOffsetX ?? outfit.mouthOffsetX,
      mouthOffsetY: faceOpts.mouthOffsetY ?? outfit.mouthOffsetY,
      moustacheStyle: faceOpts.moustacheStyle ?? outfit.moustacheStyle,
      foreheadStrands: faceOpts.foreheadStrands ?? outfit.foreheadStrands,
      hairColor: typeof outfit.hair === 'string' ? outfit.hair : undefined,
    });
  }

  // Optional draped long bang covering one eye (painted cleanly over face)
  if (outfit.bangCover) {
    const cfg = typeof outfit.bangCover === 'object' ? outfit.bangCover : {};
    const side = (cfg.side ?? 1) < 0 ? -1 : 1;
    const hCol = cfg.color || (typeof outfit.hair === 'string' && outfit.hair !== 'none' && outfit.hair !== 'bald' ? outfit.hair : '#3a2a24');
    const strCol = mixHex(hCol, INK, 0.45);
    const sx = (dx) => 512 + side * dx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx(6), 146);
    ctx.quadraticCurveTo(sx(94), 160, sx(118), 248);
    ctx.quadraticCurveTo(sx(124), 312, sx(78), 344);
    ctx.quadraticCurveTo(sx(48), 318, sx(36), 278);
    ctx.quadraticCurveTo(sx(22), 232, sx(6), 146);
    ctx.closePath();
    ctx.fillStyle = hCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = strCol;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx(34), 174); ctx.quadraticCurveTo(sx(78), 228, sx(76), 310); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx(62), 184); ctx.quadraticCurveTo(sx(98), 234, sx(96), 302); ctx.stroke();
    ctx.restore();
  }
}

/** Paint a 512x512 contoured cel beard canvas with optional 2-tier royal ink seam & vertical hair-strand lines. */
function paintBeardCanvas(bCol, style = 'royal') {
  const { canvas, ctx } = makeCanvas(512, 512);
  if (!ctx) return canvas;
  ctx.fillStyle = bCol;
  ctx.fillRect(0, 0, 512, 512);
  if (style === 'royal') {
    ctx.fillStyle = mixHex(bCol, '#e8a862', 0.18);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(512, 0); ctx.lineTo(512, 138);
    ctx.quadraticCurveTo(256, 178, 0, 138);
    ctx.closePath();
    ctx.fill();
  }
  const gr = ctx.createLinearGradient(0, 140, 0, 512);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(34,22,24,0.22)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 140, 512, 372);
  ctx.lineCap = 'round';
  if (style === 'royal') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(0, 136); ctx.quadraticCurveTo(256, 178, 512, 136); ctx.stroke();
  }
  ctx.strokeStyle = mixHex(bCol, INK, 0.56);
  ctx.lineWidth = style === 'short' ? 8 : 9;
  const xs = style === 'short' ? [140, 215, 297, 372] : [96, 172, 256, 340, 416];
  const y0 = style === 'royal' ? 165 : 72;
  for (const x of xs) {
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.quadraticCurveTo(x + (x < 256 ? 10 : x > 256 ? -10 : 0), 320, 256 + (x - 256) * (style === 'long' ? 0.52 : 0.68), 478);
    ctx.stroke();
  }
  return canvas;
}

/** Build a sculpted contoured cel 3D beard ('royal' | 'short' | 'long') hugging cleanly below the mouth. */
export function buildBeard3D(outfit, renderMode = 'A', headR = 0.265, flatCel = false, painterly = false) {
  const bCol = outfit.beard;
  if (!bCol) return null;
  const style = outfit.beardStyle || 'royal';
  const g = new THREE.Group();
  const bTex = new THREE.CanvasTexture(paintBeardCanvas(bCol, style));
  bTex.colorSpace = THREE.SRGBColorSpace;
  bTex.anisotropy = 4;
  const bMat = makeActorMat('#ffffff', renderMode, {
    map: bTex, flatCel, painterly,
    shadowTint: [0.74, 0.70, 0.74], litTint: [0.95, 0.93, 0.90], bottomShade: 0.14,
    pSombra: [0.66, 0.60, 0.80], pFilo: 0.14, pVeta: 0.16, pPint: 0.42,
    globeLift: 0.22, liftCol: '#eee4d0',
  });

  const shape = new THREE.Shape();
  const bw = headR * (style === 'short' ? 0.68 : 0.78);
  const bh = headR * (style === 'long' ? 1.18 : style === 'short' ? 0.58 : 0.80);
  shape.moveTo(-bw, bh * 0.30);
  shape.quadraticCurveTo(0, bh * 0.14, bw, bh * 0.30);
  if (style === 'long') {
    shape.quadraticCurveTo(bw * 0.90, -bh * 0.28, bw * 0.34, -bh * 0.72);
    shape.quadraticCurveTo(0, -bh * 0.98, -bw * 0.34, -bh * 0.72);
    shape.quadraticCurveTo(-bw * 0.90, -bh * 0.28, -bw, bh * 0.30);
  } else {
    shape.quadraticCurveTo(bw * 0.98, -bh * 0.22, bw * 0.48, -bh * 0.60);
    shape.quadraticCurveTo(0, -bh * 0.86, -bw * 0.48, -bh * 0.60);
    shape.quadraticCurveTo(-bw * 0.98, -bh * 0.22, -bw, bh * 0.30);
  }
  const beardGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.052, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.015, bevelSegments: 3, curveSegments: 20,
  });
  beardGeo.center();
  const pos = beardGeo.attributes.position;
  const uv = beardGeo.attributes.uv;
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    pos.setXYZ(i, x, y, z - (x * x) * 1.55);
    uv.setXY(i, (x - minX) / Math.max(1e-4, maxX - minX), (y - minY) / Math.max(1e-4, maxY - minY));
  }
  uv.needsUpdate = true;
  beardGeo.computeVertexNormals();
  const mainBeard = shadowMesh(beardGeo, bMat);
  const yOff = style === 'long' ? -headR * 0.32 : style === 'short' ? headR * 0.08 : -headR * 0.01;
  mainBeard.position.set(0, yOff, headR * 0.84);
  mainBeard.rotation.x = 0.08;
  g.add(mainBeard);
  return g;
}

/** Paint a 512x256 striped pleated conductor cap canvas. */
function paintConductorCapCanvas(stripeCol = '#2d5c94', bgCol = '#f4f6fa') {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (!ctx) return canvas;
  ctx.fillStyle = bgCol;
  ctx.fillRect(0, 0, 512, 256);
  const stripes = 22, sw = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = stripeCol;
    ctx.fillRect(i * sw, 0, sw * 0.52, 256);
    ctx.fillStyle = INK;
    ctx.fillRect(i * sw, 0, 2.2, 256);
  }
  ctx.fillStyle = INK; ctx.fillRect(0, 212, 512, 44);
  ctx.fillStyle = '#5c6674'; ctx.fillRect(0, 224, 512, 18);
  return canvas;
}

/** Paint a 1024x512 riveted medieval knight helmet canvas with visor brow band & slits. */
function paintKnightHelmCanvas(steelCol = '#b8c3cf') {
  const { canvas, ctx } = makeCanvas(1024, 512);
  if (!ctx) return canvas;
  ctx.fillStyle = steelCol;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(260, 40, 210, 260);
  ctx.fillStyle = mixHex(steelCol, '#4a5568', 0.22);
  ctx.fillRect(0, 340, 1024, 96);
  ctx.strokeStyle = INK; ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(0, 340); ctx.lineTo(1024, 340);
  ctx.moveTo(0, 436); ctx.lineTo(1024, 436);
  ctx.moveTo(0, 496); ctx.lineTo(1024, 496);
  ctx.stroke();
  ctx.fillStyle = INK;
  for (let i = -3; i <= 3; i++) ctx.fillRect(512 + i * 38 - 6, 362, 12, 52);
  for (const x of [110, 220, 315, 710, 805, 915]) {
    ctx.beginPath(); ctx.arc(x, 388, 9, 0, Math.PI * 2); ctx.fill();
  }
  return canvas;
}

/** Paint a 512x256 stitched fabric panel texture for caps & flatcaps. */
function paintCapSeamCanvas(baseCol = '#3f6fb5') {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (!ctx) return canvas;
  ctx.fillStyle = baseCol;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = mixHex(baseCol, INK, 0.45);
  ctx.lineWidth = 5;
  ctx.setLineDash([12, 8]);
  for (let i = 0; i < 6; i++) {
    const x = (i / 6) * 512;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = INK; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(0, 242); ctx.lineTo(512, 242); ctx.stroke();
  return canvas;
}

/** Paint a 512x256 pleated cloth texture for sunbonnets. */
function paintBonnetCanvas(baseCol = '#e9cf8f') {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (!ctx) return canvas;
  ctx.fillStyle = baseCol;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = mixHex(baseCol, INK, 0.36);
  ctx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    const x = (i / 16) * 512;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  ctx.fillStyle = mixHex(baseCol, '#fffaf0', 0.45);
  ctx.fillRect(0, 214, 512, 42);
  ctx.strokeStyle = INK; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(0, 214); ctx.lineTo(512, 214); ctx.stroke();
  return canvas;
}

/** Paint a 512x512 heraldic medieval knight shield texture. */
function paintShieldCanvas(baseCol = '#b8c3cf', crossCol = '#cc332e') {
  const { canvas, ctx } = makeCanvas(512, 512);
  if (!ctx) return canvas;
  ctx.fillStyle = baseCol;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = crossCol;
  ctx.fillRect(216, 48, 80, 416);
  ctx.fillRect(64, 178, 384, 76);
  ctx.strokeStyle = INK; ctx.lineWidth = 14;
  ctx.strokeRect(216, 48, 80, 416);
  ctx.strokeRect(64, 178, 384, 76);
  ctx.fillStyle = crossCol;
  ctx.fillRect(223, 185, 66, 62);
  ctx.strokeStyle = '#6f7b87'; ctx.lineWidth = 28;
  ctx.strokeRect(14, 14, 484, 484);
  return canvas;
}

/** Paint a 512x128 knitted vertical-rib beanie texture (isCuff adds dark fold borders). */
function paintBeanieCanvas(baseCol = '#dca028', isCuff = false) {
  const { canvas, ctx: g } = makeCanvas(512, 128);
  if (!g) return canvas;
  const fill = isCuff ? mixHex(baseCol, '#8c5610', 0.14) : baseCol;
  const ribDark = mixHex(fill, INK, 0.44);
  const ribHi = mixHex(fill, '#fff4c4', 0.24);
  g.fillStyle = fill;
  g.fillRect(0, 0, 512, 128);
  const ribs = 34;
  for (let i = 0; i < ribs; i++) {
    const x = (i / ribs) * 512;
    g.fillStyle = ribHi;
    g.fillRect(x + 2.5, 0, 4, 128);
    g.fillStyle = ribDark;
    g.fillRect(x, 0, 3, 128);
  }
  if (isCuff) {
    g.fillStyle = INK;
    g.fillRect(0, 0, 512, 13);
    g.fillRect(0, 114, 512, 14);
  }
  return canvas;
}

/** Paint a 1024x512 painted polka-dot headscarf/bandana texture (deterministic uneven dots + warm-to-plum edge gradient). */
function paintHeadscarfCanvas(baseCol = '#e13525', dotCol = '#fbede6') {
  const { canvas, ctx: x } = makeCanvas(1024, 512);
  if (!x) return canvas;
  x.fillStyle = baseCol;
  x.fillRect(0, 0, 1024, 512);
  const gr = x.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, 'rgba(255,225,190,0.16)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(70,0,40,0.26)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 1024, 512);
  const h = (i) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
  x.fillStyle = dotCol;
  const rows = [[0.14, 4, 0.1], [0.30, 6, 0.0], [0.48, 8, 0.45], [0.66, 9, 0.15], [0.84, 8, 0.52]];
  let q = 0;
  for (const [vf, n, off] of rows) {
    for (let i = 0; i < n; i++) {
      q++;
      const u = ((i + off + 0.25 * (h(q + 80) - 0.5)) / n + 1) % 1;
      const v = vf + 0.04 * (h(q) - 0.5);
      const r = 18 * (0.78 + 0.48 * h(q + 50));
      const rx = r / Math.max(0.32, Math.sin(v * Math.PI * 0.72));
      for (const k of [-1, 0, 1]) {
        x.beginPath();
        x.ellipse((u + k) * 1024, v * 512, Math.min(rx, 46), r, 0, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
  return canvas;
}

/** Paint a 64x112 cream & red ticket card for shopkeeper/dealer visor hats. */
function paintTicketCanvas() {
  const { canvas, ctx: x } = makeCanvas(64, 112);
  if (!x) return canvas;
  x.fillStyle = '#fbf3de'; x.fillRect(0, 0, 64, 112);
  x.fillStyle = '#d9342b'; x.fillRect(0, 0, 64, 18);
  x.strokeStyle = '#d9342b'; x.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    x.beginPath(); x.arc(16 + (i % 2) * 30, 34 + i * 15, 6, 0, Math.PI * 2); x.stroke();
  }
  x.strokeStyle = INK; x.lineWidth = 4; x.strokeRect(2, 2, 60, 108);
  return canvas;
}

/** Deformed surface of revolution (phi = 0 faces +Z, u = 0.5 front) for sculptural cartoon hats. */
function makeDeformedLathe(profile, seg = 56, mod = null) {
  const pos = [], uv = [], idx = [], n = profile.length, W = seg + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= seg; j++) {
      const fi = (j / seg) * Math.PI * 2 - Math.PI;
      let r = profile[i][0], y = profile[i][1];
      if (mod) { const out = mod(r, y, fi); r = out[0]; y = out[1]; }
      pos.push(r * Math.sin(fi), y, r * Math.cos(fi));
      uv.push(j / seg, 1 - i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * W + j, b = a + W, c = a + 1, d = b + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Smoothly transition cap drape from front hairline (|phi| <= 86 deg -> 0) down to nape in back (1). */
function backDrapeWeight(fi) {
  const d = Math.abs(Math.atan2(Math.sin(fi), Math.cos(fi)));
  const x = Math.min(1, Math.max(0, (d - 1.50) / 0.48));
  return 1 - (1 - x) * (1 - x);
}

/** Build a true 3D sculpted hat / hair mesh attached to headPivot (casts real 3D shadows!). */
export function buildHat3D(outfit, renderMode = 'A', headR = 0.30, flatCel = false, painterly = false) {
  const kind = outfit.hat;
  if (!kind) return null;
  const g = new THREE.Group();
  const useCel = flatCel || painterly || renderMode === 'D' || renderMode === 'A';
  const mat = (col, opts = {}) => makeActorMat(col, renderMode, {
    globeLift: opts.shiny ? 0 : 0.22,
    flatCel: opts.flatCel ?? useCel,
    painterly,
    shadowTint: [0.74, 0.72, 0.78],
    litTint: [0.95, 0.94, 0.92],
    pSombra: [0.60, 0.54, 0.78],
    pFilo: 0.16,
    pVeta: 0.20,
    pPint: 0.46,
    bottomShade: 0.10,
    ...opts,
  });
  const col = outfit.hatCol || outfit.cap || outfit.hair || '#3a3538';
  const bandCol = outfit.hatBand || '#e0a938';

  if (kind === 'beanie') {
    const domeTex = new THREE.CanvasTexture(paintBeanieCanvas(col, false));
    domeTex.colorSpace = THREE.SRGBColorSpace; domeTex.wrapS = THREE.RepeatWrapping; domeTex.anisotropy = 4;
    const cuffTex = new THREE.CanvasTexture(paintBeanieCanvas(outfit.hatBand || col, true));
    cuffTex.colorSpace = THREE.SRGBColorSpace; cuffTex.wrapS = THREE.RepeatWrapping; cuffTex.anisotropy = 4;
    const domeMat = mat('#ffffff', { map: domeTex, globeLift: 0.26, liftCol: '#eee4d0', roughness: 0.92, envMapIntensity: 0.26 });
    const cuffMat = mat('#ffffff', { map: cuffTex, globeLift: 0.26, liftCol: '#eee4d0', roughness: 0.92, envMapIntensity: 0.26 });
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.885, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.50), domeMat);
    dome.scale.set(1.02, 0.72, 0.96);
    dome.position.set(0, headR * 0.54, 0);
    g.add(dome);
    const cuff = shadowMesh(new THREE.CylinderGeometry(headR * 0.875, headR * 0.910, headR * 0.19, 28, 1, false), cuffMat);
    cuff.scale.set(1.02, 1.0, 0.96);
    cuff.position.set(0, headR * 0.46, 0);
    g.add(cuff);
  } else if (kind === 'conductor') {
    const capTex = new THREE.CanvasTexture(paintConductorCapCanvas(outfit.hatCol || '#2d5c94', '#f4f6fa'));
    capTex.colorSpace = THREE.SRGBColorSpace; capTex.wrapS = THREE.RepeatWrapping; capTex.anisotropy = 4;
    const domeMat = mat('#ffffff', { map: capTex });
    const topMat = mat('#f4f6fa', { map: capTex });
    const crown = shadowMesh(new THREE.CylinderGeometry(headR * 0.94, headR * 0.87, headR * 0.38, 28), [domeMat, topMat, domeMat]);
    crown.scale.set(1.04, 1.0, 1.02);
    crown.position.set(0, headR * 0.76, -0.01);
    g.add(crown);
    const capTop = shadowMesh(new THREE.SphereGeometry(headR * 0.94, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.44), domeMat);
    capTop.scale.set(1.04, 0.28, 1.02);
    capTop.position.set(0, headR * 0.94, -0.01);
    g.add(capTop);
    const billBand = shadowMesh(new THREE.CylinderGeometry(headR * 0.89, headR * 0.91, 0.042, 28), mat('#333844'));
    billBand.scale.set(1.04, 1.0, 1.02);
    billBand.position.set(0, headR * 0.58, -0.01);
    g.add(billBand);
    const bill = shadowMesh(new THREE.CylinderGeometry(headR * 0.70, headR * 0.80, 0.032, 20, 1, false, -Math.PI * 0.44, Math.PI * 0.88), mat('#353944'));
    bill.scale.set(1.06, 1.0, 0.94);
    bill.position.set(0, headR * 0.56, headR * 0.54);
    bill.rotation.x = 0.12;
    g.add(bill);
    g.rotation.x = -0.05;
  } else if (kind === 'fedora') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.54, 0.034, 28), mat(col));
    brim.scale.set(1.02, 1, 1.12);
    brim.position.set(0, headR * 0.56, 0.02);
    g.add(brim);
    // Sculpted pinched-crown fedora with classic center crease & side dents
    const cGeo = new THREE.CylinderGeometry(headR * 0.80, headR * 0.98, headR * 0.72, 28, 4);
    const cp = cGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const topT = Math.max(0, (y / (headR * 0.36)));
      if (topT > 0.3) {
        const pinch = Math.exp(-((x / (headR * 0.26)) ** 2)) * 0.14 * headR * topT;
        y -= pinch;
        if (z > 0) x *= 1.0 - 0.12 * topT * Math.min(1, z / (headR * 0.8));
      }
      cp.setXYZ(i, x, y, z);
    }
    cGeo.computeVertexNormals();
    const crown = shadowMesh(cGeo, mat(col));
    crown.scale.set(0.96, 1, 1.08);
    crown.position.set(0, headR * 0.92, 0.0);
    g.add(crown);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.99, headR * 1.01, headR * 0.17, 28), mat(bandCol));
    band.scale.set(0.96, 1, 1.08);
    band.position.set(0, headR * 0.66, 0.0);
    g.add(band);
    const bow = shadowMesh(new THREE.BoxGeometry(0.032, headR * 0.14, headR * 0.24), mat(mixHex(bandCol, INK, 0.15)));
    bow.position.set(-headR * 0.95, headR * 0.66, 0.02);
    g.add(bow);
    g.rotation.x = -0.08;
  } else if (kind === 'bowler') {
    const bMat = mat(col, { shadowTint: [0.68, 0.68, 0.76], litTint: [0.96, 0.96, 0.98] });
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.24, headR * 1.28, 0.034, 28), bMat);
    brim.scale.set(1.02, 1, 1.08);
    brim.position.set(0, headR * 0.54, 0.0);
    g.add(brim);
    const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.24, 0.026, 10, 28), bMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.02, 1.08, 1.0);
    rim.position.set(0, headR * 0.57, 0.0);
    g.add(rim);
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.93, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), bMat);
    dome.scale.set(1.0, 0.90, 1.05);
    dome.position.set(0, headR * 0.54, 0);
    g.add(dome);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.945, headR * 0.965, headR * 0.14, 28), mat(outfit.hatBand || '#2b2830'));
    band.scale.set(1.0, 1, 1.05);
    band.position.set(0, headR * 0.63, 0);
    g.add(band);
  } else if (kind === 'flatcap') {
    const fcTex = new THREE.CanvasTexture(paintCapSeamCanvas(col));
    fcTex.colorSpace = THREE.SRGBColorSpace; fcTex.anisotropy = 4;
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), mat('#ffffff', { map: fcTex }));
    dome.scale.set(1.04, 0.55, 1.18);
    dome.position.set(0, headR * 0.52, -0.01);
    g.add(dome);
    const visor = shadowMesh(new THREE.CylinderGeometry(headR * 0.72, headR * 0.78, 0.030, 20), mat(mixHex(col, INK, 0.28)));
    visor.scale.set(1.02, 1, 0.88);
    visor.position.set(0, headR * 0.54, headR * 0.72);
    visor.rotation.x = 0.14;
    g.add(visor);
    const btn = shadowMesh(new THREE.SphereGeometry(0.028, 10, 8), mat(mixHex(col, INK, 0.22)));
    btn.position.set(0, headR * 1.09, -0.02);
    g.add(btn);
  } else if (kind === 'cap') {
    const capTex = new THREE.CanvasTexture(paintCapSeamCanvas(col));
    capTex.colorSpace = THREE.SRGBColorSpace; capTex.anisotropy = 4;
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.05, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.54), mat('#ffffff', { map: capTex }));
    dome.position.set(0, headR * 0.22, 0);
    g.add(dome);
    const bill = shadowMesh(new THREE.CylinderGeometry(headR * 0.68, headR * 0.76, 0.028, 20), mat(mixHex(col, INK, 0.24)));
    bill.scale.set(1.02, 1, 0.94);
    bill.position.set(0, headR * 0.34, headR * 0.82);
    bill.rotation.x = 0.16;
    g.add(bill);
    const btn = shadowMesh(new THREE.SphereGeometry(0.028, 10, 8), mat(bandCol));
    btn.position.set(0, headR * 1.26, 0);
    g.add(btn);
  } else if (kind === 'tophat') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.52, 0.034, 28), mat(col));
    brim.position.set(0, headR * 0.58, 0);
    g.add(brim);
    const curl = shadowMesh(new THREE.TorusGeometry(headR * 1.48, 0.022, 8, 28), mat(col));
    curl.rotation.x = Math.PI / 2;
    curl.position.set(0, headR * 0.60, 0);
    g.add(curl);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.04, headR * 0.90, headR * 1.48, 28), mat(col));
    cyl.position.set(0, headR * 1.32, 0);
    g.add(cyl);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.94, headR * 0.92, headR * 0.24, 28), mat(bandCol));
    band.position.set(0, headR * 0.72, 0);
    g.add(band);
    const buckle = shadowMesh(new THREE.BoxGeometry(0.055, headR * 0.18, 0.028), mat('#f2c138'));
    buckle.position.set(0, headR * 0.72, headR * 0.94);
    g.add(buckle);
  } else if (kind === 'shako' || kind === 'shako_tall') {
    const tall = kind === 'shako_tall';
    const h = headR * (tall ? 1.45 : 1.18);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.03, headR * 0.92, h, 26), mat(outfit.hatCol || '#3a3d47'));
    cyl.position.set(0, headR * 0.56 + h * 0.5, 0);
    g.add(cyl);
    const trimCol = tall ? '#eab838' : '#d6dae0';
    const topBand = shadowMesh(new THREE.CylinderGeometry(headR * 1.04, headR * 1.03, headR * 0.10, 26), mat(trimCol));
    topBand.position.set(0, headR * 0.56 + h - headR * 0.06, 0);
    g.add(topBand);
    const peak = shadowMesh(new THREE.CylinderGeometry(headR * 0.64, headR * 0.72, 0.028, 20), mat('#1c1d24'));
    peak.position.set(0, headR * 0.56, headR * 0.65);
    peak.rotation.x = 0.24;
    g.add(peak);
    const badge = shadowMesh(new THREE.CylinderGeometry(0.062, 0.062, 0.024, 16), mat(trimCol));
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, headR * 0.56 + h * 0.5, headR * 0.97);
    g.add(badge);
    const tuft = shadowMesh(new THREE.SphereGeometry(0.068, 14, 12), mat(outfit.crestCol || '#2b7a4b'));
    tuft.scale.set(0.85, 1.35, 0.85);
    tuft.position.set(0, headR * 0.56 + h + 0.07, 0);
    g.add(tuft);
  } else if (kind === 'beret') {
    const cuff = shadowMesh(new THREE.CylinderGeometry(headR * 0.88, headR * 0.90, headR * 0.12, 26), mat(mixHex(col, INK, 0.24)));
    cuff.position.set(0.01, headR * 0.58, -0.01);
    cuff.rotation.z = -0.10;
    g.add(cuff);
    const disc = shadowMesh(new THREE.SphereGeometry(headR * 1.18, 26, 14), mat(col));
    disc.scale.set(1.06, 0.34, 1.06);
    disc.position.set(0.03, headR * 0.84, -0.02);
    disc.rotation.z = -0.18;
    g.add(disc);
    const stem = shadowMesh(new THREE.CylinderGeometry(0.016, 0.022, 0.075, 10), mat(col));
    stem.position.set(0.05, headR * 1.24, -0.02);
    g.add(stem);
  } else if (kind === 'bonnet') {
    const bonCol = outfit.hatCol || '#e9cf8f';
    const bonTex = new THREE.CanvasTexture(paintBonnetCanvas(bonCol));
    bonTex.colorSpace = THREE.SRGBColorSpace; bonTex.anisotropy = 4;
    const hood = shadowMesh(new THREE.SphereGeometry(headR * 1.16, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.72), mat('#ffffff', { map: bonTex }));
    hood.rotation.x = -0.45;
    hood.position.set(0, headR * 0.14, -0.06);
    g.add(hood);
    const ribbon = shadowMesh(new THREE.TorusGeometry(headR * 1.12, 0.024, 8, 24, Math.PI * 1.15), mat(outfit.hatBand || '#c95c68'));
    ribbon.rotation.z = -Math.PI * 0.08;
    ribbon.position.set(0, headR * 0.34, headR * 0.22);
    g.add(ribbon);
  } else if (kind === 'knight_helm' || kind === 'helmet') {
    if (outfit.helmetStyle === 'roman') {
      const metal = mat(outfit.hatCol || '#aeb8c4', { shadowTint: [0.70, 0.74, 0.82], litTint: [0.96, 0.96, 0.98] });
      const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), metal);
      dome.position.set(0, headR * 0.20, 0);
      g.add(dome);
      const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.06, 0.026, 10, 28), mat(bandCol));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, headR * 0.24, 0);
      g.add(rim);
      if (outfit.crest !== false) {
        const crest = shadowMesh(new THREE.CylinderGeometry(headR * 0.62, headR * 0.62, 0.068, 20, 1, false, 0, Math.PI), mat(outfit.crestCol || '#c23028'));
        crest.rotation.z = Math.PI / 2;
        crest.rotation.y = Math.PI / 2;
        crest.position.set(0, headR * 1.12, -0.02);
        g.add(crest);
      }
    } else {
      // Upgraded riveted medieval knight helmet + sculpted swept red feather plume
      const hTex = new THREE.CanvasTexture(paintKnightHelmCanvas(outfit.hatCol || '#b8c3cf'));
      hTex.colorSpace = THREE.SRGBColorSpace; hTex.anisotropy = 4;
      const steelMat = mat('#ffffff', { map: hTex, shadowTint: [0.70, 0.74, 0.82], litTint: [0.96, 0.96, 0.98] });
      const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.085, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), steelMat);
      dome.scale.set(1.04, 0.98, 1.02);
      dome.rotation.y = -Math.PI / 2;
      dome.position.set(0, headR * 0.16, 0);
      g.add(dome);
      const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.07, 0.028, 10, 32), mat('#8f9baa'));
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1.04, 1.02, 1.0);
      rim.position.set(0, headR * 0.19, 0);
      g.add(rim);
      if (outfit.crest !== false) {
        const pShape = new THREE.Shape();
        pShape.moveTo(-0.04, 0.0);
        pShape.bezierCurveTo(-0.10, 0.16, -0.02, 0.34, 0.14, 0.34);
        pShape.bezierCurveTo(0.32, 0.34, 0.40, 0.14, 0.30, -0.06);
        pShape.bezierCurveTo(0.22, 0.06, 0.10, 0.06, 0.04, 0.0);
        pShape.closePath();
        const plumeGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 2, curveSegments: 18 });
        plumeGeo.translate(0, 0, -0.0375);
        const plume = shadowMesh(plumeGeo, mat(outfit.crestCol || '#d9382e', { shadowTint: [0.68, 0.56, 0.56], litTint: [0.96, 0.92, 0.90] }));
        plume.rotation.y = 0.52;
        plume.position.set(0.01, headR * 1.08, -0.04);
        g.add(plume);
      }
    }
  } else if (kind === 'hair' || kind === 'hair_bowl' || kind === 'hair_sidepart') {
    // Flush RicksClips-style hair painted directly onto headTex for a pure egg silhouette (zero helmet overhang)
    return null;
  } else if (kind === 'hair_bun') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const tieMat = mat(outfit.hatBand || '#d94c54', { liftK: 1.05, shadeFloor: 0.60 });
    const bun = shadowMesh(new THREE.SphereGeometry(headR * (outfit._underHat ? 0.38 : 0.44), 18, 14), hMat);
    bun.scale.set(1.04, 0.92, 1.04);
    bun.position.set(0, headR * (outfit._underHat ? -0.10 : 1.14), -headR * (outfit._underHat ? 0.96 : 0.08));
    g.add(bun);
    const tie = shadowMesh(new THREE.TorusGeometry(headR * (outfit._underHat ? 0.24 : 0.28), headR * 0.055, 8, 18), tieMat);
    tie.rotation.x = outfit._underHat ? 0.15 : (Math.PI / 2 - 0.10);
    tie.position.set(0, headR * (outfit._underHat ? -0.06 : 0.88), -headR * (outfit._underHat ? 0.80 : 0.06));
    g.add(tie);
  } else if (kind === 'hair_long') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    for (const side of [-1, 1]) {
      const lock = shadowMesh(new THREE.CapsuleGeometry(headR * 0.27, headR * 0.96, 8, 14), hMat);
      lock.position.set(side * headR * 0.84, -headR * 0.34, -headR * 0.18);
      lock.rotation.z = side * 0.09;
      g.add(lock);
      const midBack = shadowMesh(new THREE.CapsuleGeometry(headR * 0.34, headR * 0.94, 8, 14), hMat);
      midBack.position.set(side * headR * 0.56, -headR * 0.38, -headR * 0.52);
      midBack.rotation.z = side * 0.05;
      g.add(midBack);
    }
    const backCurtain = shadowMesh(new THREE.CapsuleGeometry(headR * 0.64, headR * 0.94, 10, 16), hMat);
    backCurtain.scale.set(1.16, 1.0, 0.54);
    backCurtain.position.set(0, -headR * 0.40, -headR * 0.62);
    g.add(backCurtain);
  } else if (kind === 'hair_ponytail') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const tieMat = mat(outfit.hatBand || '#d94c54', { liftK: 1.05, shadeFloor: 0.60 });
    const low = Boolean(outfit._underHat);
    const tie = shadowMesh(new THREE.TorusGeometry(headR * 0.18, headR * 0.06, 8, 16), tieMat);
    tie.rotation.x = low ? 0.35 : 0.65;
    tie.position.set(0, headR * (low ? 0.18 : 0.62), -headR * (low ? 0.94 : 0.84));
    g.add(tie);
    const tailSegs = low ? [
      [0,  0.22, -1.18, 0.27, 0.27, 0.34, 0.36],
      [0, -0.04, -1.46, 0.30, 0.42, 0.30, 0.14],
      [0, -0.48, -1.52, 0.27, 0.44, 0.26, -0.06],
      [0, -0.88, -1.44, 0.19, 0.30, 0.18, -0.22],
    ] : [
      [0, 0.74, -1.10, 0.29, 0.29, 0.36, 0.42],
      [0, 0.50, -1.42, 0.31, 0.43, 0.31, 0.18],
      [0, 0.02, -1.52, 0.29, 0.46, 0.27, -0.06],
      [0, -0.42, -1.44, 0.20, 0.32, 0.19, -0.22],
    ];
    for (const [tx, ty, tz, rx, ry, rz, rotX] of tailSegs) {
      const seg = shadowMesh(new THREE.SphereGeometry(headR, 14, 10), hMat);
      seg.scale.set(rx, ry, rz);
      seg.position.set(headR * tx, headR * ty, headR * tz);
      seg.rotation.x = rotX;
      g.add(seg);
    }
  } else if (kind === 'hair_spiky') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const spikes = outfit._underHat ? [
      [-0.86, 0.18,  0.24, 0.20, 0.48,  0.24,  1.25],
      [ 0.86, 0.18,  0.24, 0.20, 0.48,  0.24, -1.25],
      [-0.84, 0.02, -0.34, 0.22, 0.52, -0.32,  1.35],
      [ 0.84, 0.02, -0.34, 0.22, 0.52, -0.32, -1.35],
      [ 0.0, -0.08, -0.90, 0.24, 0.56, -1.35,  0.0],
    ] : [
      [0.04, 1.04, 0.20, 0.30, 0.74, 0.34, -0.10],
      [-0.42, 0.94, 0.12, 0.27, 0.68, 0.18, 0.52],
      [0.44, 0.92, 0.10, 0.27, 0.68, 0.16, -0.54],
      [-0.08, 1.06, -0.20, 0.30, 0.72, -0.26, 0.12],
      [0.42, 0.82, -0.34, 0.25, 0.64, -0.44, -0.58],
      [-0.44, 0.80, -0.32, 0.25, 0.64, -0.42, 0.60],
      [0.0, 0.66, -0.74, 0.27, 0.62, -0.90, 0.0],
    ];
    for (const [sx, sy, sz, sr, sh, rx, rz] of spikes) {
      // Gently swept curved cel spike instead of rigid sharp pyramid
      const cGeo = new THREE.ConeGeometry(headR * sr, headR * sh, 10, 4);
      const cp = cGeo.attributes.position;
      const half = headR * sh * 0.5;
      for (let i = 0; i < cp.count; i++) {
        const y = cp.getY(i);
        const t = Math.max(0, (y + half) / (headR * sh));
        cp.setZ(i, cp.getZ(i) - headR * 0.14 * t * t);
      }
      cGeo.computeVertexNormals();
      const cone = shadowMesh(cGeo, hMat);
      cone.position.set(headR * sx, headR * sy, headR * sz);
      cone.rotation.set(rx, 0, rz);
      g.add(cone);
    }
  } else if (kind === 'hair_curly') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70, rampLo: 0.04, rampHi: 0.46 });
    const puffs = outfit._underHat ? [
      [-0.84, 0.24,  0.20, 0.28], [ 0.84, 0.24,  0.20, 0.28],
      [-0.92, 0.00, -0.14, 0.32], [ 0.92, 0.00, -0.14, 0.32],
      [-0.82, -0.24, -0.42, 0.29], [ 0.82, -0.24, -0.42, 0.29],
      [-0.48, 0.14, -0.74, 0.32], [ 0.48, 0.14, -0.74, 0.32],
      [ 0.00, 0.16, -0.86, 0.34], [ 0.00, -0.22, -0.80, 0.32],
    ] : [
      [0, 1.02, 0.04, 0.40],
      [-0.52, 0.90, 0.18, 0.38], [0.52, 0.90, 0.18, 0.38],
      [-0.22, 0.84, 0.54, 0.30], [0.22, 0.84, 0.54, 0.30],
      [-0.62, 0.64, 0.42, 0.29], [0.62, 0.64, 0.42, 0.29],
      [-0.88, 0.40, 0.02, 0.33], [0.88, 0.40, 0.02, 0.33],
      [-0.84, 0.04, -0.30, 0.32], [0.84, 0.04, -0.30, 0.32],
      [-0.50, 0.80, -0.50, 0.38], [0.50, 0.80, -0.50, 0.38],
      [0, 0.68, -0.76, 0.40], [0, 0.20, -0.86, 0.37],
      [-0.50, 0.20, -0.70, 0.34], [0.50, 0.20, -0.70, 0.34],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const p = shadowMesh(new THREE.SphereGeometry(headR * pr, 14, 10), hMat);
      p.scale.set(1.06, 0.90, 0.96);
      p.position.set(headR * px, headR * py, headR * pz);
      g.add(p);
    }
  } else if (kind === 'hair_balding' || kind === 'hair_balding_white') {
    const isWhite = kind === 'hair_balding_white';
    const hCol = outfit.hair || (isWhite ? DEFAULT_WHITE_HAIR : '#4d3826');
    const hMat = mat(hCol, { liftK: 1.05, shadeFloor: isWhite ? 0.74 : 0.70 });
    const k = isWhite ? 1.12 : 0.96;
    for (const side of [-1, 1]) {
      const puff = shadowMesh(new THREE.SphereGeometry(headR, 12, 10), hMat);
      puff.scale.set(0.20 * k, 0.25 * k, 0.26 * k);
      puff.position.set(side * headR * 0.94, headR * 0.04, -headR * 0.04);
      g.add(puff);
    }
  } else if (kind === 'hair_mullet') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const topTufts = outfit._underHat ? [] : [
      [0.0,   0.98, 0.16, 0.26, 0.44, 0.26, -0.06],
      [-0.36, 0.90, 0.12, 0.22, 0.40, 0.20, 0.36],
      [0.36,  0.90, 0.12, 0.22, 0.40, 0.20, -0.36],
    ];
    for (const [tx, ty, tz, tr, th, rx, rz] of topTufts) {
      const tuft = shadowMesh(new THREE.ConeGeometry(headR * tr, headR * th, 8), hMat);
      tuft.position.set(headR * tx, headR * ty, headR * tz);
      tuft.rotation.set(rx, 0, rz);
      g.add(tuft);
    }
    const backLocks = [
      [0.0,   -0.44, -0.78, 0.42, 1.22, 0.16, 0.0],
      [-0.48, -0.42, -0.66, 0.34, 1.16, 0.18, 0.20],
      [0.48,  -0.42, -0.66, 0.34, 1.16, 0.18, -0.20],
      [-0.84, -0.52, -0.44, 0.26, 0.98, 0.20, 0.36],
      [0.84,  -0.52, -0.44, 0.26, 0.98, 0.20, -0.36],
    ];
    for (const [lx, ly, lz, lr, lh, rx, rz] of backLocks) {
      const lock = shadowMesh(new THREE.CapsuleGeometry(headR * lr, headR * lh, 8, 12), hMat);
      lock.position.set(headR * lx, headR * ly, headR * lz);
      lock.rotation.set(rx, 0, rz);
      g.add(lock);
    }
  } else if (kind === 'crown') {
    // Seamless ONE-PIECE flared 5-point medieval crown ring + red velvet inner cap + 5 white pearls + colored gems
    const goldMat = mat(outfit.hatCol || '#f2be35', { shadowTint: [0.76, 0.64, 0.42], litTint: [0.97, 0.93, 0.78], side: THREE.DoubleSide });
    const velvetMat = mat('#a62639');
    const pearlMat = mat('#fff4dc');
    const rubyMat = mat(outfit.hatBand || '#dc3535');
    const sapphMat = mat('#2f80d8');

    const velvet = shadowMesh(new THREE.SphereGeometry(headR * 0.78, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), velvetMat);
    velvet.scale.set(1.0, 0.70, 1.0);
    velvet.position.set(0, headR * 0.68, 0);
    g.add(velvet);

    const N = 5, segs = N * 8;
    const rBot = headR * 0.80, wallT = 0.032;
    const yBot = headR * 0.54, yVal = headR * 0.94, yPeak = headR * 1.44;
    const verts = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const peakT = Math.abs(((i % 8) / 4) - 1);
      const yT = yVal + (yPeak - yVal) * Math.pow(peakT, 1.15);
      const rT = headR * (0.94 + 0.14 * peakT);
      verts.push(
        sa * rBot, yBot, ca * rBot,
        sa * rT, yT, ca * rT,
        sa * (rT - wallT), yT, ca * (rT - wallT),
        sa * (rBot - wallT), yBot, ca * (rBot - wallT),
      );
      if (i < segs) {
        const b0 = i * 4, b1 = (i + 1) * 4;
        idx.push(
          b0, b1, b1 + 1, b0, b1 + 1, b0 + 1,
          b0 + 1, b1 + 1, b1 + 2, b0 + 1, b1 + 2, b0 + 2,
          b0 + 2, b1 + 2, b1 + 3, b0 + 2, b1 + 3, b0 + 3,
          b0 + 3, b1 + 3, b1, b0 + 3, b1, b0,
        );
      }
    }
    const crownGeo = new THREE.BufferGeometry();
    crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    crownGeo.setIndex(idx);
    crownGeo.computeVertexNormals();
    g.add(shadowMesh(crownGeo, goldMat));

    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const px = Math.sin(a), pz = Math.cos(a);
      const pearl = shadowMesh(new THREE.SphereGeometry(headR * 0.105, 12, 10), pearlMat);
      pearl.position.set(px * headR * 1.07, yPeak + headR * 0.04, pz * headR * 1.07);
      g.add(pearl);
      const gem = shadowMesh(new THREE.SphereGeometry(headR * 0.11, 12, 10), i === 0 ? rubyMat : (i % 2 === 1 ? sapphMat : rubyMat));
      gem.scale.set(1.0, 0.9, 0.55);
      gem.position.set(px * headR * 0.87, headR * 0.74, pz * headR * 0.87);
      gem.rotation.y = a;
      g.add(gem);
    }
    g.rotation.x = -0.05;
  } else if (kind === 'tricorne') {
    const D = headR * 2;
    const triCol = outfit.hatCol || '#2b2530';
    const trimCol = outfit.hatBand || '#f2b92e';
    const sub = new THREE.Group();
    sub.position.set(0, headR * 0.44, 0);
    const triProf = [
      [0, 0.29], [0.20, 0.28], [0.34, 0.22], [0.40, 0.10], [0.42, 0.01],
      [0.52, 0.0], [0.68, 0.0], [0.80, 0.0], [0.85, -0.012], [0.80, -0.028],
      [0.60, -0.03], [0.42, -0.03], [0, -0.03],
    ].map(([r, y]) => [r * D, y * D]);
    const modTri = (r, y, fi) => {
      const b = Math.min(1, Math.max(0, (r - 0.42 * D) / (0.43 * D)));
      const l = 0.5 + 0.5 * Math.cos(3 * fi);
      return [r <= 0.42 * D ? r : 0.42 * D + (r - 0.42 * D) * (1 - 0.42 * l), y + 0.34 * D * Math.pow(b, 1.3) * l];
    };
    sub.add(shadowMesh(makeDeformedLathe(triProf, 64, modTri), mat(triCol, { side: THREE.DoubleSide, pSombra: [0.64, 0.58, 0.78] })));
    const rimPts = [];
    for (let i = 0; i < 72; i++) {
      const fi = (i / 72) * Math.PI * 2;
      const [rr, yy] = modTri(0.845 * D, -0.006 * D, fi);
      rimPts.push(new THREE.Vector3(rr * Math.sin(fi), yy, rr * Math.cos(fi)));
    }
    sub.add(shadowMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 128, 0.026 * D, 6, true), mat(trimCol, { pSombra: [0.80, 0.62, 0.45] })));
    const cockade = shadowMesh(new THREE.CylinderGeometry(headR * 0.14, headR * 0.14, 0.026, 12), mat(trimCol));
    cockade.rotation.z = Math.PI / 2;
    cockade.position.set(-headR * 0.96, headR * 0.28, headR * 0.42);
    sub.add(cockade);
    g.add(sub);
    g.rotation.x = -0.10;
  } else if (kind === 'straw') {
    const D = headR * 2;
    const stCol = outfit.hatCol || '#e8c468';
    const ribCol = outfit.hatBand || '#c83a32';
    const sub = new THREE.Group();
    sub.position.set(0, headR * 0.44, 0);
    const stProf = [
      [0, 0.40], [0.14, 0.395], [0.27, 0.365], [0.36, 0.30], [0.415, 0.20], [0.43, 0.08],
      [0.44, 0.045], [0.54, 0.03], [0.68, 0.022], [0.78, 0.034], [0.83, 0.03],
      [0.80, 0.005], [0.66, -0.008], [0.44, 0.0], [0, 0.0],
    ].map(([r, y]) => [r * D, y * D]);
    sub.add(shadowMesh(makeDeformedLathe(stProf, 56), mat(stCol, { side: THREE.DoubleSide, pSombra: [0.80, 0.62, 0.50] })));
    const ribbon = shadowMesh(new THREE.CylinderGeometry(0.428 * D, 0.445 * D, 0.11 * D, 44, 1, true), mat(ribCol, { side: THREE.DoubleSide }));
    ribbon.position.y = 0.13 * D;
    sub.add(ribbon);
    const inkMat = new THREE.MeshBasicMaterial({ color: INK });
    for (const [yy, rr] of [[0.185 * D, 0.430 * D], [0.075 * D, 0.450 * D]]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.011 * D, 6, 48).rotateX(Math.PI / 2), inkMat);
      t.position.y = yy;
      t.userData.noOutline = true;
      sub.add(t);
    }
    g.add(sub);
    g.rotation.x = -0.12;
  } else if (kind === 'headscarf') {
    const scCol = outfit.hatCol || '#e13525';
    const dotCol = outfit.hatBand || '#fbede6';
    const scTex = new THREE.CanvasTexture(paintHeadscarfCanvas(scCol, dotCol));
    scTex.colorSpace = THREE.SRGBColorSpace; scTex.wrapS = THREE.RepeatWrapping; scTex.anisotropy = 4;
    const rX = headR * 1.09, rY = headR * 1.00, rZ = headR * 1.01, cy = -headR * 0.05;
    const tFront = 1.24, tBack = 2.42, seg = 72, rows = 20;
    const lim = (fi) => tFront + (tBack - tFront) * backDrapeWeight(fi);
    const pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= seg; j++) {
        const fi = (j / seg) * Math.PI * 2 - Math.PI;
        const th = (lim(fi) * i) / rows;
        const px = rX * Math.sin(th) * Math.sin(fi);
        const py = cy + rY * Math.cos(th);
        const pz = rZ * Math.sin(th) * Math.cos(fi);
        const n = new THREE.Vector3(px / (rX * rX), (py - cy) / (rY * rY), pz / (rZ * rZ)).normalize();
        pos.push(px, py, pz); nor.push(n.x, n.y, n.z); uv.push(j / seg, 1 - th / tBack);
      }
    }
    const W = seg + 1;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < seg; j++) {
        const a = i * W + j, b = a + W;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    capGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    capGeo.setIndex(idx);
    g.add(shadowMesh(capGeo, mat('#ffffff', { map: scTex, side: THREE.DoubleSide, pSombra: [0.72, 0.56, 0.62] })));
    const rimPts = [];
    for (let j = 0; j < 96; j++) {
      const fi = (j / 96) * Math.PI * 2 - Math.PI, th = lim(fi);
      rimPts.push(new THREE.Vector3((rX + 0.004) * Math.sin(th) * Math.sin(fi), cy + (rY + 0.004) * Math.cos(th), (rZ + 0.004) * Math.sin(th) * Math.cos(fi)));
    }
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 120, 0.016, 6, true), new THREE.MeshBasicMaterial({ color: INK }));
    rim.userData.noOutline = true;
    g.add(rim);
    // Back bandana knot + two splayed tails
    const solidMat = mat(scCol, { pSombra: [0.72, 0.56, 0.62] });
    const az = 2.35, rb = rX * Math.sin(tFront) + 0.03, yb = cy + rY * Math.cos(tFront);
    const nx = Math.sin(az) * rb, nz = Math.cos(az) * rb;
    const knot = shadowMesh(new THREE.SphereGeometry(headR * 0.13, 14, 12), solidMat);
    knot.position.set(nx, yb, nz);
    g.add(knot);
    for (const [dx, dy, dz, rz] of [[0.048, -0.068, -0.024, 0.62], [-0.016, -0.082, -0.036, -0.22]]) {
      const tail = shadowMesh(new THREE.SphereGeometry(headR * 0.18, 12, 10), solidMat);
      tail.scale.set(0.48, 1.35, 0.24);
      tail.position.set(nx + dx, yb + dy, nz + dz);
      tail.rotation.set(0.25, 0, rz);
      g.add(tail);
    }
  } else if (kind === 'visor') {
    const vCol = outfit.hatCol || '#2d936c';
    const trimCol = outfit.hatBand || INK;
    const rX = headR * 1.10, rY = headR * 1.00, rZ = headR * 1.02, cy = -headR * 0.05;
    const t0 = 0.86, t1 = 1.10, seg = 64, rows = 4;
    const pt = (th, fi, ex = 0) => new THREE.Vector3((rX + ex) * Math.sin(th) * Math.sin(fi), cy + (rY + ex) * Math.cos(th), (rZ + ex) * Math.sin(th) * Math.cos(fi));
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= seg; j++) {
        const fi = (j / seg) * Math.PI * 2 - Math.PI;
        const q = pt(t0 + ((t1 - t0) * i) / rows, fi);
        pos.push(q.x, q.y, q.z); uv.push(j / seg, 1 - i / rows);
      }
    }
    const W = seg + 1;
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + W; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const bandGeo = new THREE.BufferGeometry();
    bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bandGeo.setIndex(idx); bandGeo.computeVertexNormals();
    g.add(shadowMesh(bandGeo, mat(vCol, { side: THREE.DoubleSide })));
    const inkMat = new THREE.MeshBasicMaterial({ color: INK });
    for (const te of [t0, t1]) {
      const rPts = [];
      for (let j = 0; j < seg; j++) rPts.push(pt(te, (j / seg) * Math.PI * 2, 0.003));
      const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts, true), 96, 0.009, 6, true), inkMat);
      t.userData.noOutline = true;
      g.add(t);
    }
    // Forward crescent visor bill angled slightly upward
    const a0 = 0.80, sa = 24, pa = [], ua = [], ia = [], edge = [];
    for (let j = 0; j <= sa; j++) {
      const fi = -a0 + (2 * a0 * j) / sa;
      const b = pt(t1, fi), dir = new THREE.Vector3(Math.sin(fi), 0, Math.cos(fi));
      const ext = headR * 0.54 * Math.pow(Math.max(0, Math.cos(((fi / a0) * Math.PI) / 2)), 0.7);
      const e = b.clone().addScaledVector(dir, ext * Math.cos(0.36)).add(new THREE.Vector3(0, ext * Math.sin(0.36), 0));
      pa.push(b.x, b.y, b.z, e.x, e.y, e.z); ua.push(j / sa, 0, j / sa, 1); edge.push(e);
    }
    for (let j = 0; j < sa; j++) { const a = 2 * j; ia.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const billGeo = new THREE.BufferGeometry();
    billGeo.setAttribute('position', new THREE.Float32BufferAttribute(pa, 3));
    billGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ua, 2));
    billGeo.setIndex(ia); billGeo.computeVertexNormals();
    g.add(shadowMesh(billGeo, mat(vCol, { side: THREE.DoubleSide, pSombra: [0.50, 0.58, 0.56] })));
    const edgeCurve = new THREE.CatmullRomCurve3(edge);
    g.add(shadowMesh(new THREE.TubeGeometry(edgeCurve, 64, 0.011, 6, false), mat(trimCol)));
    if (outfit.ticket) {
      const tTex = new THREE.CanvasTexture(paintTicketCanvas());
      tTex.colorSpace = THREE.SRGBColorSpace;
      const card = shadowMesh(new THREE.BoxGeometry(headR * 0.26, headR * 0.44, 0.012), new THREE.MeshBasicMaterial({ map: tTex, toneMapped: false }));
      const fi = 0.70, q = pt((t0 + t1) / 2, fi, 0.014);
      card.position.set(q.x, q.y + headR * 0.16, q.z);
      card.rotation.set(-0.25, fi, -0.20);
      g.add(card);
    }
  } else if (kind === 'turban') {
    const tCol = outfit.hatCol || '#f2ead8';
    const broochCol = outfit.hatBand || '#f2b92e';
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.92, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mat(mixHex(tCol, INK, 0.10)));
    dome.scale.set(1.04, 0.88, 1.04);
    dome.position.set(0, headR * 0.50, 0);
    g.add(dome);
    const folds = [
      [headR * 0.96, headR * 0.20, headR * 0.60, 0.10, 0.14],
      [headR * 0.94, headR * 0.21, headR * 0.76, -0.12, -0.16],
      [headR * 0.82, headR * 0.18, headR * 0.95, 0.08, 0.08],
    ];
    for (const [rad, tube, y, rx, rz] of folds) {
      const wrap = shadowMesh(new THREE.TorusGeometry(rad, tube, 12, 32), mat(tCol));
      wrap.rotation.set(Math.PI / 2 + rx, 0, rz);
      wrap.position.set(0, y, 0);
      g.add(wrap);
    }
    const brooch = shadowMesh(new THREE.CylinderGeometry(headR * 0.17, headR * 0.17, 0.036, 16), mat(broochCol));
    brooch.rotation.x = Math.PI / 2;
    brooch.position.set(0, headR * 0.82, headR * 1.12);
    g.add(brooch);
    const gem = shadowMesh(new THREE.SphereGeometry(headR * 0.095, 12, 10), mat(outfit.crestCol || '#d93438'));
    gem.scale.set(1, 1.2, 0.55);
    gem.position.set(0, headR * 0.82, headR * 1.15);
    g.add(gem);
    const pShape = new THREE.Shape();
    pShape.moveTo(-0.025, 0); pShape.quadraticCurveTo(-0.075, 0.15, 0.0, 0.30);
    pShape.quadraticCurveTo(0.08, 0.15, 0.025, 0); pShape.closePath();
    const plume = shadowMesh(new THREE.ExtrudeGeometry(pShape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 }), mat('#fbf8f0'));
    plume.position.set(0, headR * 0.92, headR * 1.04);
    plume.rotation.x = -0.18;
    g.add(plume);
  } else if (kind === 'curlers') {
    const cols = Array.isArray(outfit.curlerColors) && outfit.curlerColors.length
      ? outfit.curlerColors
      : ['#f06c9b', '#6ec6e6', '#f5cb5c', '#98d88a', '#c98be8'];
    const cGeo = new THREE.CylinderGeometry(headR * 0.12, headR * 0.12, headR * 0.40, 14).rotateZ(Math.PI / 2);
    const slots = [
      [0.24, 0], [0.58, -0.75], [0.58, 0], [0.58, 0.75],
      [0.92, -1.12], [0.92, 1.12], [0.84, Math.PI],
    ];
    const R = headR * 1.12, RY = headR * 1.04, cy = -headR * 0.05;
    slots.forEach(([te, fi], i) => {
      const m = shadowMesh(cGeo, mat(cols[i % cols.length]));
      m.position.set(R * Math.sin(te) * Math.sin(fi), cy + RY * Math.cos(te), R * Math.sin(te) * Math.cos(fi));
      m.rotation.set(0, fi, 0);
      m.rotateX(-te * 0.58);
      g.add(m);
    });
  }

  return g;
}

/** Paint a 512x512 folded cartoon newspaper front page with custom headline. */
function paintNewspaperCanvas(headline = 'EXTRA!') {
  const { canvas, ctx: g } = makeCanvas(512, 512);
  if (!g) return canvas;
  g.fillStyle = '#f4ebd6';
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = INK; g.lineWidth = 10;
  g.strokeRect(12, 12, 488, 488);
  g.fillStyle = '#2c2224';
  g.fillRect(32, 32, 448, 42);
  g.fillStyle = '#f4ebd6';
  g.font = 'bold 24px Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('THE DAILY CHRONICLE', 256, 53);
  g.fillStyle = '#241726';
  g.font = '900 58px Arial Black, Arial, sans-serif';
  g.fillText(String(headline || 'EXTRA!').slice(0, 14), 256, 124);
  g.strokeStyle = '#241726'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(32, 162); g.lineTo(480, 162); g.stroke();
  // Photo box + column ink lines
  g.fillStyle = '#c8c0b0';
  g.fillRect(36, 184, 204, 152);
  g.strokeRect(36, 184, 204, 152);
  g.strokeStyle = '#4a4244'; g.lineWidth = 8;
  for (let i = 0; i < 7; i++) {
    const y = 194 + i * 24;
    g.beginPath(); g.moveTo(260, y); g.lineTo(474, y); g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const y = 368 + i * 26;
    g.beginPath(); g.moveTo(36, y); g.lineTo(240, y); g.moveTo(260, y); g.lineTo(474, y); g.stroke();
  }
  return canvas;
}

/** Build a built-in 3D hand-held prop attached to handSocket (or usable standalone in world.js). */
export function buildProp3D(spec, renderMode = 'A', flatCel = false, painterly = false) {
  if (!spec) return null;
  if (spec.isObject3D) return spec;
  const kind = typeof spec === 'object' ? spec.kind : spec;
  const propCfg = typeof spec === 'object' ? spec : {};
  if (!kind) return null;
  const g = new THREE.Group();
  const useCel = flatCel || painterly || renderMode === 'D' || renderMode === 'A';
  const mat = (col, opts = {}) => makeActorMat(col, renderMode, {
    flatCel: !opts.emissive && useCel,
    painterly: !opts.emissive && painterly,
    shadowTint: [0.72, 0.72, 0.78],
    litTint: [0.95, 0.94, 0.92],
    pSombra: [0.58, 0.54, 0.76],
    pFilo: 0.18,
    pVeta: 0.24,
    pPint: 0.42,
    ...opts,
  });
  const wood = mat('#b3743b');
  const steel = mat('#cfd9e3', { shadowTint: [0.68, 0.72, 0.80], litTint: [0.96, 0.96, 0.98] });
  const darkSteel = mat('#6f7b87');
  const gold = mat('#f5c542', { shadowTint: [0.76, 0.64, 0.42], litTint: [0.96, 0.93, 0.80] });

  // Convention in handSocket: forearm extends along -Y from elbow to fist, so -Y points OUTWARD past the fist
  // (pointing UP when arm is raised 'up'/'wave' and FORWARD when 'reach'/'point').
  switch (kind) {
    case 'shovel': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.85, 8), wood);
      shaft.position.set(0, -0.22, 0);
      g.add(shaft);
      const grip = shadowMesh(new THREE.TorusGeometry(0.052, 0.016, 6, 12), mat('#784c24'));
      grip.position.set(0, 0.24, 0);
      g.add(grip);
      const blade = shadowMesh(new THREE.BoxGeometry(0.24, 0.30, 0.032), steel);
      blade.position.set(0, -0.72, 0.01);
      g.add(blade);
      const tip = shadowMesh(new THREE.ConeGeometry(0.12, 0.12, 4), steel);
      tip.rotation.x = Math.PI;
      tip.scale.set(1.4, 1, 0.2);
      tip.position.set(0, -0.92, 0.01);
      g.add(tip);
      g.rotation.x = -0.18;
      break;
    }
    case 'pickaxe': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.82, 8), wood);
      shaft.position.set(0, -0.26, 0);
      g.add(shaft);
      const head = shadowMesh(new THREE.BoxGeometry(0.10, 0.09, 0.44), darkSteel);
      head.position.set(0, -0.64, 0);
      g.add(head);
      for (const sz of [-1, 1]) {
        const tip = shadowMesh(new THREE.ConeGeometry(0.048, 0.24, 6), steel);
        tip.rotation.x = sz * (Math.PI / 2 - 0.18);
        tip.position.set(0, -0.61, sz * 0.32);
        g.add(tip);
      }
      g.rotation.x = -0.22;
      break;
    }
    case 'broken_pickaxe': {
      const stub = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.56, 8), wood);
      stub.position.set(0, -0.18, 0);
      g.add(stub);
      const spl = shadowMesh(new THREE.ConeGeometry(0.024, 0.10, 5), mat('#d9a870'));
      spl.rotation.x = Math.PI;
      spl.position.set(0, -0.50, 0);
      g.add(spl);
      break;
    }
    case 'coin': {
      const c = shadowMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 18), gold);
      c.rotation.x = Math.PI / 2;
      c.position.set(0, -0.08, 0.04);
      g.add(c);
      break;
    }
    case 'goldnugget': {
      const n = shadowMesh(new THREE.DodecahedronGeometry(0.14, 0), mat('#ffdb47', { emissive: '#ffaa14', emissiveIntensity: 1.4 }));
      n.scale.set(1.15, 0.88, 1.0);
      n.position.set(0, -0.08, 0.06);
      g.add(n);
      break;
    }
    case 'moneybag':
    case 'moneybag_gbp': {
      const sym = kind === 'moneybag_gbp' ? '£' : '$';
      const { canvas: bagCvs, ctx: bg } = makeCanvas(512, 256);
      if (bg) {
        bg.fillStyle = '#d9b574';
        bg.fillRect(0, 0, 512, 256);
        // Subtle burlap weave lines
        bg.strokeStyle = 'rgba(122, 86, 40, 0.16)';
        bg.lineWidth = 2;
        for (let x = 0; x < 512; x += 14) { bg.beginPath(); bg.moveTo(x, 0); bg.lineTo(x, 256); bg.stroke(); }
        for (let y = 0; y < 256; y += 14) { bg.beginPath(); bg.moveTo(0, y); bg.lineTo(512, y); bg.stroke(); }
        // Bold currency emblem repeated at 4 longitudes so it reads unmistakably from any arm angle!
        bg.fillStyle = '#3b2416';
        bg.font = '900 108px Georgia, serif';
        bg.textAlign = 'center';
        bg.textBaseline = 'middle';
        for (const cx of [64, 192, 320, 448]) {
          bg.beginPath();
          bg.arc(cx, 134, 52, 0, Math.PI * 2);
          bg.fillStyle = '#c89e56';
          bg.fill();
          bg.lineWidth = 6;
          bg.strokeStyle = '#3b2416';
          bg.stroke();
          bg.fillStyle = '#3b2416';
          bg.fillText(sym, cx, 138);
        }
      }
      const bagTex = new THREE.CanvasTexture(bagCvs);
      bagTex.colorSpace = THREE.SRGBColorSpace;
      const sackMat = mat('#ffffff', { map: bagTex, liftK: 0.78, shadeFloor: 0.35 });
      const sack = shadowMesh(new THREE.SphereGeometry(0.135, 16, 12), sackMat);
      sack.scale.set(1.02, 1.12, 0.94);
      sack.position.set(0, -0.15, 0.06);
      g.add(sack);
      const neck = shadowMesh(new THREE.TorusGeometry(0.068, 0.023, 8, 14), mat('#6e4220'));
      neck.rotation.x = Math.PI / 2;
      neck.position.set(0, -0.015, 0.06);
      g.add(neck);
      const frill = shadowMesh(new THREE.ConeGeometry(0.095, 0.10, 10), mat('#d9b574'));
      frill.rotation.x = Math.PI;
      frill.position.set(0, 0.045, 0.06);
      g.add(frill);
      break;
    }
    case 'lantern': {
      const body = shadowMesh(new THREE.CylinderGeometry(0.09, 0.08, 0.22, 8), mat('#fff6cc', { emissive: '#ffb238', emissiveIntensity: 3.0 }));
      body.position.set(0, -0.18, 0.04);
      g.add(body);
      const cap = shadowMesh(new THREE.ConeGeometry(0.12, 0.08, 8), darkSteel);
      cap.position.set(0, -0.05, 0.04);
      g.add(cap);
      const base = shadowMesh(new THREE.CylinderGeometry(0.10, 0.10, 0.04, 8), darkSteel);
      base.position.set(0, -0.30, 0.04);
      g.add(base);
      break;
    }
    case 'sword': {
      const grip = shadowMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 10), mat('#5a3922'));
      g.add(grip);
      const pommel = shadowMesh(new THREE.SphereGeometry(0.036, 10, 8), gold);
      pommel.position.set(0, 0.10, 0);
      g.add(pommel);
      const guard = shadowMesh(new THREE.BoxGeometry(0.24, 0.040, 0.048), gold);
      guard.position.set(0, -0.10, 0);
      g.add(guard);
      const blade = shadowMesh(new THREE.BoxGeometry(0.072, 0.72, 0.024), steel);
      blade.position.set(0, -0.48, 0);
      g.add(blade);
      const tip = shadowMesh(new THREE.ConeGeometry(0.042, 0.15, 4), steel);
      tip.rotation.x = Math.PI;
      tip.rotation.y = Math.PI / 4;
      tip.position.set(0, -0.90, 0);
      g.add(tip);
      break;
    }
    case 'shield': {
      const shTex = new THREE.CanvasTexture(paintShieldCanvas('#b8c3cf', '#cc332e'));
      shTex.colorSpace = THREE.SRGBColorSpace; shTex.anisotropy = 4;
      const shShape = new THREE.Shape();
      shShape.moveTo(-0.22, 0.26);
      shShape.lineTo(0.22, 0.26);
      shShape.lineTo(0.22, -0.02);
      shShape.quadraticCurveTo(0.20, -0.22, 0, -0.32);
      shShape.quadraticCurveTo(-0.20, -0.22, -0.22, -0.02);
      shShape.closePath();
      const shGeo = new THREE.ExtrudeGeometry(shShape, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.008, bevelSegments: 2 });
      shGeo.center();
      const sp = shGeo.attributes.position, suv = shGeo.attributes.uv;
      for (let i = 0; i < sp.count; i++) suv.setXY(i, sp.getX(i) / 0.46 + 0.5, sp.getY(i) / 0.60 + 0.5);
      suv.needsUpdate = true;
      const body = shadowMesh(shGeo, mat('#ffffff', { map: shTex }));
      body.position.set(0, -0.06, 0.08);
      g.add(body);
      break;
    }
    case 'cane': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.018, 0.016, 0.88, 10), mat('#7a5330'));
      shaft.position.set(0, -0.44, 0);
      g.add(shaft);
      const knob = shadowMesh(new THREE.SphereGeometry(0.038, 12, 10), gold);
      knob.position.set(0, 0.0, 0);
      g.add(knob);
      break;
    }
    case 'rifle': {
      const stock = shadowMesh(new THREE.BoxGeometry(0.055, 0.52, 0.09), wood);
      stock.position.set(0, -0.12, 0);
      g.add(stock);
      const barrel = shadowMesh(new THREE.CylinderGeometry(0.02, 0.022, 0.95, 8), darkSteel);
      barrel.position.set(0, -0.62, 0.01);
      g.add(barrel);
      break;
    }
    case 'hammer': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.48, 8), wood);
      shaft.position.set(0, -0.20, 0);
      g.add(shaft);
      const head = shadowMesh(new THREE.BoxGeometry(0.11, 0.10, 0.22), darkSteel);
      head.position.set(0, -0.44, 0);
      g.add(head);
      break;
    }
    case 'cup': {
      const mug = shadowMesh(new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), mat('#f2ece0'));
      mug.position.set(0, 0.04, 0.05);
      g.add(mug);
      const hdl = shadowMesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), mat('#f2ece0'));
      hdl.rotation.y = Math.PI / 2;
      hdl.position.set(0, 0.04, 0.12);
      g.add(hdl);
      break;
    }
    case 'book': {
      const cov = shadowMesh(new THREE.BoxGeometry(0.24, 0.30, 0.055), mat('#7d2b2b'));
      cov.position.set(0, 0.08, 0.05);
      g.add(cov);
      const pages = shadowMesh(new THREE.BoxGeometry(0.22, 0.28, 0.042), mat('#faf3e0'));
      pages.position.set(0.012, 0.08, 0.05);
      g.add(pages);
      break;
    }
    case 'spyglass': {
      const leather = mat('#7a4326');
      const t1 = shadowMesh(new THREE.CylinderGeometry(0.028, 0.030, 0.18, 16), gold);
      t1.position.set(0, 0.02, 0); g.add(t1);
      const t2 = shadowMesh(new THREE.CylinderGeometry(0.036, 0.038, 0.16, 16), leather);
      t2.position.set(0, -0.14, 0); g.add(t2);
      const t3 = shadowMesh(new THREE.CylinderGeometry(0.046, 0.048, 0.13, 18), gold);
      t3.position.set(0, -0.27, 0); g.add(t3);
      const ring = shadowMesh(new THREE.TorusGeometry(0.052, 0.009, 8, 20), gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, -0.335, 0); g.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 20), new THREE.MeshBasicMaterial({ color: '#4a78d8', side: THREE.DoubleSide, toneMapped: false }));
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, -0.338, 0);
      lens.userData.noOutline = true;
      g.add(lens);
      break;
    }
    case 'pan': {
      const iron = mat('#4b4a5e', { shadowTint: [0.64, 0.62, 0.72] });
      const handle = shadowMesh(new THREE.CylinderGeometry(0.020, 0.022, 0.28, 10), wood);
      handle.position.set(0, -0.10, 0); g.add(handle);
      const bowl = shadowMesh(new THREE.CylinderGeometry(0.175, 0.145, 0.052, 22), iron);
      bowl.rotation.x = Math.PI / 2;
      bowl.position.set(0, -0.38, 0.01); g.add(bowl);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.155, 22), new THREE.MeshBasicMaterial({ color: '#302e3a' }));
      inner.position.set(0, -0.38, 0.038);
      inner.userData.noOutline = true;
      g.add(inner);
      break;
    }
    case 'spoon': {
      const spWood = mat('#c98b4e');
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.014, 0.016, 0.34, 10), spWood);
      shaft.position.set(0, -0.11, 0); g.add(shaft);
      const bowl = shadowMesh(new THREE.SphereGeometry(0.068, 14, 10), spWood);
      bowl.scale.set(0.74, 1.12, 0.34);
      bowl.position.set(0, -0.32, 0.008); g.add(bowl);
      break;
    }
    case 'mug': {
      const oak = mat(propCfg.color || '#9a6434');
      const body = shadowMesh(new THREE.CylinderGeometry(0.095, 0.088, 0.22, 18), oak);
      body.position.set(0, -0.02, 0.12); g.add(body);
      for (const dy of [-0.075, 0.055]) {
        const band = shadowMesh(new THREE.CylinderGeometry(0.098, 0.096, 0.024, 18), darkSteel);
        band.position.set(0, dy, 0.12); g.add(band);
      }
      const hdl = shadowMesh(new THREE.TorusGeometry(0.062, 0.018, 8, 16), oak);
      hdl.rotation.y = Math.PI / 2;
      hdl.position.set(0, -0.02, 0.04); g.add(hdl);
      const foam = shadowMesh(new THREE.SphereGeometry(0.092, 14, 10), mat('#fff6e4'));
      foam.scale.set(1.0, 0.42, 1.0);
      foam.position.set(0, 0.092, 0.12); g.add(foam);
      break;
    }
    case 'wrench': {
      const shank = shadowMesh(new THREE.BoxGeometry(0.036, 0.36, 0.018), steel);
      shank.position.set(0, -0.14, 0); g.add(shank);
      for (const [yy, r, rot] of [[0.04, 0.046, 0.35], [-0.32, 0.054, Math.PI + 0.35]]) {
        const jaw = shadowMesh(new THREE.TorusGeometry(r, 0.018, 8, 18, Math.PI * 1.45), steel);
        jaw.rotation.z = rot;
        jaw.position.set(0, yy, 0); g.add(jaw);
      }
      break;
    }
    case 'musket': {
      const stock = shadowMesh(new THREE.BoxGeometry(0.046, 0.72, 0.082), wood);
      stock.position.set(0, -0.22, 0); g.add(stock);
      const butt = shadowMesh(new THREE.BoxGeometry(0.048, 0.24, 0.11), wood);
      butt.position.set(0, 0.20, -0.02); butt.rotation.x = 0.16; g.add(butt);
      const barrel = shadowMesh(new THREE.CylinderGeometry(0.018, 0.021, 1.08, 10), darkSteel);
      barrel.position.set(0, -0.64, 0.026); g.add(barrel);
      for (const yy of [-0.26, -0.52, -0.78]) {
        const bRing = shadowMesh(new THREE.BoxGeometry(0.054, 0.026, 0.092), gold);
        bRing.position.set(0, yy, 0.01); g.add(bRing);
      }
      const bayonet = shadowMesh(new THREE.ConeGeometry(0.018, 0.28, 3), steel);
      bayonet.rotation.x = Math.PI;
      bayonet.position.set(0, -1.26, 0.048); g.add(bayonet);
      break;
    }
    case 'newspaper': {
      const nTex = new THREE.CanvasTexture(paintNewspaperCanvas(propCfg.headline || 'EXTRA!'));
      nTex.colorSpace = THREE.SRGBColorSpace; nTex.anisotropy = 4;
      const pMat = mat('#ffffff', { map: nTex, side: THREE.DoubleSide });
      const backMat = mat('#ece2ca', { side: THREE.DoubleSide });
      const leftHalf = shadowMesh(new THREE.BoxGeometry(0.18, 0.28, 0.014), [backMat, backMat, backMat, backMat, pMat, backMat]);
      leftHalf.position.set(-0.082, -0.08, 0.06); leftHalf.rotation.y = 0.28; g.add(leftHalf);
      const rightHalf = shadowMesh(new THREE.BoxGeometry(0.18, 0.28, 0.014), [backMat, backMat, backMat, backMat, pMat, backMat]);
      rightHalf.position.set(0.082, -0.08, 0.06); rightHalf.rotation.y = -0.28; g.add(rightHalf);
      break;
    }
    default:
      return null;
  }
  return g;
}

/** Procedural 3D Bean-Head character instance with cached face/torso textures, 3D noodle or sleeved limbs, and always-on cartoon outlines. */
export class Actor3D {
  constructor(outfit = {}, { T = null, renderMode = 'A', lightStyle = 'bright', outline = false } = {}) {
    this.T = T;
    this.renderMode = renderMode;
    this.lightStyle = lightStyle;
    this.outfit = outfit;
    this.build = BUILDS[outfit.build] || BUILDS.adult;
    this.limbStyle = outfit.limbStyle || 'noodle'; // 'noodle' (RicksClips curved dark 3D line) | 'tube' (sleeved 3D cylinders)
    this.defaultFaceStyle = outfit.faceStyle || (lightStyle === 'ricks' ? 'classic' : 'classic');
    this.root = new THREE.Group();
    this.faceKey = '';
    this._propKeyL = '';
    this._propKeyR = '';

    const B = this.build;
    const isNoodle = this.limbStyle === 'noodle';
    this._widthScale = Math.max(0.65, Math.min(1.6, Number(outfit.widthScale) || 1));
    this._heightScale = Math.max(0.65, Math.min(1.6, Number(outfit.heightScale) || 1));
    // Opsi A (Zero Breaking Change): Environment-Aware Soft Cel active in Mode A, Mode D, and Mode B+ricks (or outfit.flatCel: true);
    // Painterly shader activates opt-in via lightStyle === 'painterly' or outfit.painterly === true.
    this.painterly = outfit.painterly ?? (lightStyle === 'painterly');
    this.flatCel = outfit.flatCel ?? (this.painterly || renderMode === 'A' || renderMode === 'D' || (renderMode === 'B' && lightStyle === 'ricks'));
    const inkCol = outfit.inkCol || (this.painterly ? PLUM_INK : INK);
    this._inkCol = inkCol;
    const mat = (col, opts = {}) => makeActorMat(col, renderMode, { painterly: this.painterly, ...opts });
    const inkLimbMat = new THREE.MeshBasicMaterial({ color: inkCol });
    this._spineBend = { value: new THREE.Vector2(0, 0) };

    // ---- 1024x1024 crisp torso canvas texture ----
    this._torsoSoot = Math.max(0, Math.min(1, Number(outfit.soot) || 0));
    const torsoCvs = paintTorsoCanvas(outfit);
    this.torsoTex = new THREE.CanvasTexture(torsoCvs);
    this.torsoTex.colorSpace = THREE.SRGBColorSpace;
    this.torsoTex.anisotropy = 8;

    // ---- Face canvas texture (reuses toon.ts drawFace!) ----
    const { canvas: headCvs, ctx: headCtx } = makeCanvas(1024, 512);
    this.headCanvas = headCvs;
    this.headCtx = headCtx;
    this.headTex = new THREE.CanvasTexture(headCvs);
    this.headTex.colorSpace = THREE.SRGBColorSpace;
    this.headTex.anisotropy = 4;

    // ---- Legs & feet (sole planted flush at y = 0.000) ----
    const legCol = mixHex(outfit.pants || '#3d4440', INK, 0.45);
    const bootCol = outfit.boots || INK;
    const legMat = mat(legCol);
    const bootMat = mat(bootCol);
    this._footSoleY = isNoodle ? 0.021 : 0.038;
    this.hipY = B.legLen + this._footSoleY;
    this.thighLen = B.legLen * 0.51;
    this.shinLen = B.legLen * 0.49;
    this.metrics = getActorMetrics(outfit, 1);
    this._localTorso = this.metrics._localTorso;
    this.lastReachOverflow = [];

    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * (B.torsoR * 0.52 * Math.sqrt(this._widthScale)), this.hipY, 0);
      this.root.add(hip);
      const knee = new THREE.Group();
      knee.position.y = -this.thighLen;
      hip.add(knee);
      const foot = new THREE.Group();
      foot.position.y = -this.shinLen;
      knee.add(foot);

      let tubeMesh = null;
      if (isNoodle) {
        // Bold RicksClips plum 3D ink leg (~0.075 W) on NOINK (casts real 3D shadow without double-thickening)
        tubeMesh = shadowMesh(new THREE.BufferGeometry(), inkLimbMat, true, false);
        tubeMesh.layers.set(NOINK);
        this.root.add(tubeMesh);
        // Clean RicksClips stick-foot stroke planted flush at y = 0
        const sFoot = shadowMesh(new THREE.CapsuleGeometry(0.021, 0.145, 6, 8), inkLimbMat, true, false);
        sFoot.rotation.set(Math.PI / 2, 0, -side * 0.30);
        sFoot.position.set(side * 0.018, 0, 0.062);
        sFoot.layers.set(NOINK);
        foot.add(sFoot);
      } else {
        const thigh = shadowMesh(new THREE.CylinderGeometry(0.040, 0.036, this.thighLen, 10), legMat);
        thigh.position.y = -this.thighLen / 2;
        hip.add(thigh);
        knee.add(shadowMesh(new THREE.SphereGeometry(0.037, 10, 8), legMat));
        const shin = shadowMesh(new THREE.CylinderGeometry(0.036, 0.033, this.shinLen, 10), legMat);
        shin.position.y = -this.shinLen / 2;
        knee.add(shin);
        const boot = shadowMesh(new THREE.SphereGeometry(0.066, 12, 10), bootMat);
        boot.scale.set(0.82, 0.56, 1.48);
        boot.position.set(0, 0, 0.042);
        foot.add(boot);
      }
      return { side, hip, knee, foot, tubeMesh, tubeKey: '' };
    };
    this.legL = makeLeg(-1);
    this.legR = makeLeg(1);

    // ---- Body pivot (rotates around hipY for lean/sway/bob) ----
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, this.hipY, 0);
    this.root.add(this.bodyPivot);

    const torsoGeo = makeBeanTorsoGeo(B.torsoR, B.torsoH);
    const torsoMat = mat('#ffffff', {
      map: this.torsoTex, liftK: 0.90, shadeFloor: 0.56,
      flatCel: this.flatCel, shadowTint: [0.68, 0.68, 0.76], litTint: [0.95, 0.94, 0.92],
      rampLo: 0.06, rampHi: 0.64, bottomShade: 0.16, envBleed: 0.32, shBleed: 0.42,
      pSombra: [0.60, 0.54, 0.78], pBrillo: 0.03, pFilo: 0.15, pVeta: 0.22, pPint: 0.52, pShAccept: 0.58,
      spineBend: this._spineBend,
      globeLift: 0.22, liftCol: '#ddd6e8', roughness: 0.90, envMapIntensity: 0.30,
    });
    this.torsoMesh = shadowMesh(torsoGeo, torsoMat);
    const torsoCenterY = B.torsoR + B.torsoH * 0.5 - 0.04;
    this.torsoMesh.position.y = torsoCenterY;
    this.torsoMesh.scale.set(B.torsoSx * this._widthScale, 1.0, B.torsoSz * this._widthScale);
    // Rotate +PI so u=0.5 faces +Z (chest) with seam hidden at -Z (back).
    this.torsoMesh.rotation.y = Math.PI;
    this.bodyPivot.add(this.torsoMesh);

    if (this.painterly && outfit.contactBlob !== false) {
      this._contactBlob = makeContactBlob(this.root, 0, 0, 0.02, B.torsoR * 1.45 * this._widthScale, B.torsoR * 1.15 * this._widthScale, 0.34, '#243054');
    } else {
      this._contactBlob = null;
    }

    if (outfit.dress) {
      const skirt = shadowMesh(
        new THREE.CylinderGeometry(B.torsoR * 0.92 * this._widthScale, B.torsoR * 1.48 * this._widthScale, B.legLen * 0.78, 24),
        mat(outfit.dress, { flatCel: this.flatCel, shadowTint: [0.68, 0.66, 0.74], litTint: [0.95, 0.94, 0.92], bottomShade: 0.14 }),
      );
      skirt.position.y = -B.legLen * 0.28;
      this.bodyPivot.add(skirt);
      this.skirt = skirt;
    }
    if (outfit.cape) {
      const cape = shadowMesh(
        new THREE.CylinderGeometry(B.torsoR * 0.85 * this._widthScale, B.torsoR * 1.35 * this._widthScale, B.torsoH + B.legLen * 0.85, 18, 1, true, Math.PI * 0.62, Math.PI * 0.76),
        mat(outfit.cape, { flatCel: this.flatCel, side: THREE.DoubleSide, shadowTint: [0.66, 0.62, 0.68], litTint: [0.94, 0.92, 0.90] }),
      );
      cape.position.set(0, torsoCenterY - B.legLen * 0.34, -0.05);
      this.bodyPivot.add(cape);
      this.cape = cape;
    }

    // ---- Optional Dynamic 3D Body Attachments (coatTail, furCollar, hipSwords) ----
    this.coatTailPivot = null;
    if (outfit.coatTail) {
      const cfg = typeof outfit.coatTail === 'object' ? outfit.coatTail : { color: outfit.coatTail };
      const cCol = typeof cfg.color === 'string' ? cfg.color : (outfit.jacket || '#2d3b52');
      const lCol = cfg.lining || mixHex(cCol, '#201624', 0.28);
      const len = cfg.length ?? B.legLen * 0.72;
      const r0 = B.torsoR * B.torsoSx * this._widthScale * 1.04;
      const a0 = 0.62, segA = 24, segR = 4;
      const pos = [], idx = [];
      for (let j = 0; j <= segR; j++) {
        const t = j / segR, y = -len * t, cmb = 0.03 * Math.sin(Math.PI * t);
        for (let i = 0; i <= segA; i++) {
          const a = a0 + ((Math.PI * 2 - 2 * a0) * i) / segA;
          const r = r0 * (1 + 0.42 * t) + cmb;
          pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        }
      }
      for (let j = 0; j < segR; j++) {
        for (let i = 0; i < segA; i++) {
          const a = j * (segA + 1) + i, b = a + segA + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cGeo.setIndex(idx);
      cGeo.computeVertexNormals();
      const outerMesh = shadowMesh(cGeo, mat(cCol, { flatCel: this.flatCel, side: THREE.FrontSide, pSombra: [0.60, 0.56, 0.74] }));
      const innerMesh = shadowMesh(cGeo, mat(lCol, { flatCel: this.flatCel, side: THREE.BackSide, pSombra: [0.58, 0.52, 0.68] }));
      innerMesh.userData.noOutline = true;
      const cp = new THREE.Group();
      cp.position.set(0, 0.09, 0);
      cp.add(outerMesh, innerMesh);
      this.bodyPivot.add(cp);
      this.coatTailPivot = cp;
    }

    this.furCollarGroup = null;
    if (outfit.furCollar) {
      const cfg = typeof outfit.furCollar === 'object' ? outfit.furCollar : { color: outfit.furCollar };
      const fCol = typeof cfg.color === 'string' ? cfg.color : '#e8dcc8';
      const thick = cfg.thickness ?? 0.088;
      const fMat = mat(fCol, { flatCel: this.flatCel, pSombra: [0.80, 0.68, 0.64], shadowTint: [0.76, 0.70, 0.72] });
      const fg = new THREE.Group();
      const fy = torsoCenterY + B.torsoH * 0.46 + B.torsoR * 0.40;
      const rx = B.torsoR * B.torsoSx * this._widthScale * 0.94;
      const rz = B.torsoR * B.torsoSz * this._widthScale * 0.94;
      const sGeo = new THREE.SphereGeometry(thick, 12, 10);
      const cGeo = new THREE.ConeGeometry(thick * 0.72, thick * 1.65, 8, 1); cGeo.translate(0, thick * 0.825, 0);
      const upV = new THREE.Vector3(0, 1, 0);
      for (let row = 0; row < 2; row++) {
        const n = row ? 14 : 11;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + row * 0.22;
          const front = Math.max(0, Math.cos(a));
          const kRad = (row ? 0.80 : 0.96) * (0.88 + 0.22 * ((i * 5) % 4) / 3);
          const rad = thick * kRad;
          const px = Math.sin(a) * (rx + row * 0.045);
          const pz = Math.cos(a) * (rz + row * 0.045);
          const py = fy - 0.055 * front - row * 0.058 + 0.012 * Math.sin(i * 2.1);
          const puff = shadowMesh(sGeo, fMat);
          puff.position.set(px, py, pz);
          puff.scale.setScalar(kRad);
          fg.add(puff);
          const dir = new THREE.Vector3(Math.sin(a) * 0.9, row ? -0.68 : 0.08, Math.cos(a) * 0.9).normalize();
          const tuft = shadowMesh(cGeo, fMat);
          tuft.position.set(px + dir.x * rad * 0.35, py + dir.y * rad * 0.35, pz + dir.z * rad * 0.35);
          tuft.quaternion.setFromUnitVectors(upV, dir);
          tuft.scale.setScalar(kRad);
          fg.add(tuft);
        }
      }
      this.bodyPivot.add(fg);
      this.furCollarGroup = fg;
    }

    this.hipSwordsGroup = null;
    if (outfit.hipSwords) {
      const defaults = [
        { scabbard: '#233044', hilt: '#c8a660', offsetY: 0.0, angle: 0.52 },
        { scabbard: '#6e2832', hilt: '#d6b060', offsetY: -0.055, angle: 0.42 },
        { scabbard: '#3a424c', hilt: '#8fa4bd', offsetY: 0.055, angle: 0.62 },
      ];
      const list = Array.isArray(outfit.hipSwords)
        ? outfit.hipSwords
        : defaults.slice(0, Math.min(3, Math.max(1, Math.round(Number(outfit.hipSwords) || 1))));
      const sg = new THREE.Group();
      const hipRx = B.torsoR * B.torsoSx * this._widthScale;
      const gMat = mat('#f2b92e', { flatCel: this.flatCel, shadowTint: [0.76, 0.62, 0.44] });
      list.forEach((sw, idx) => {
        const sSide = (sw.side ?? -1) < 0 ? -1 : 1;
        const scMat = mat(sw.scabbard || '#233044', { flatCel: this.flatCel });
        const hiMat = mat(sw.hilt || '#c8a660', { flatCel: this.flatCel });
        const one = new THREE.Group();
        const sc = shadowMesh(new THREE.CylinderGeometry(0.022, 0.017, 0.50, 12), scMat);
        sc.position.y = -0.16; one.add(sc);
        const guard = shadowMesh(new THREE.CylinderGeometry(0.044, 0.044, 0.020, 14), gMat);
        guard.position.y = 0.10; one.add(guard);
        const hilt = shadowMesh(new THREE.CylinderGeometry(0.020, 0.020, 0.20, 12), hiMat);
        hilt.position.y = 0.21; one.add(hilt);
        one.position.set(sSide * (hipRx + 0.045 + idx * 0.018), 0.10 + (sw.offsetY ?? (idx - 0.5) * 0.04), -0.02 + idx * 0.025);
        one.rotation.set(sw.angle ?? (0.50 + idx * 0.08), 0, sSide * 0.22);
        sg.add(one);
      });
      this.bodyPivot.add(sg);
      this.hipSwordsGroup = sg;
    }

    // ---- Jointed 3D Arms + Hand Sockets ----
    const armCol = mixHex(outfit.jacket || '#3f6fb5', INK, outfit.skinHands ? 0.14 : 0.42);
    const armMat = mat(armCol);
    const handMat = isNoodle
      ? (outfit.skinHands ? mat(outfit.skin || DEFAULT_SKIN) : inkLimbMat)
      : mat(outfit.skinHands ? (outfit.skin || DEFAULT_SKIN) : INK);
    const shoulderY = torsoCenterY + B.torsoH * 0.42 + B.torsoR * 0.32;
    this._shoulderBaseY = shoulderY;
    const shoulderX = B.torsoR * B.torsoSx * this._widthScale * (isNoodle ? 0.86 : 0.92);
    this._shoulderBaseX = shoulderX;

    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * shoulderX, shoulderY, 0);
      this.bodyPivot.add(shoulder);
      const elbow = new THREE.Group();
      elbow.position.y = -B.armUpper;
      shoulder.add(elbow);
      const socket = new THREE.Group();
      socket.position.y = -B.armFore;
      elbow.add(socket);
      const propMount = new THREE.Group();
      socket.add(propMount);

      let tubeMesh = null;
      let handMesh = null;
      if (isNoodle) {
        tubeMesh = shadowMesh(new THREE.BufferGeometry(), inkLimbMat, true, false);
        tubeMesh.layers.set(NOINK);
        this.bodyPivot.add(tubeMesh);
        handMesh = shadowMesh(new THREE.SphereGeometry(outfit.skinHands ? 0.046 : 0.036, 12, 10), handMat, true, false);
        handMesh.position.y = -B.armFore;
        if (!outfit.skinHands) handMesh.layers.set(NOINK);
        elbow.add(handMesh);
      } else {
        shoulder.add(shadowMesh(new THREE.SphereGeometry(0.042, 10, 8), armMat));
        const upper = shadowMesh(new THREE.CylinderGeometry(0.036, 0.033, B.armUpper, 10), armMat);
        upper.position.y = -B.armUpper / 2;
        shoulder.add(upper);
        elbow.add(shadowMesh(new THREE.SphereGeometry(0.034, 10, 8), armMat));
        const fore = shadowMesh(new THREE.CylinderGeometry(0.033, 0.030, B.armFore, 10), armMat);
        fore.position.y = -B.armFore / 2;
        elbow.add(fore);
        handMesh = shadowMesh(new THREE.SphereGeometry(0.052, 12, 10), handMat);
        handMesh.position.y = -B.armFore;
        elbow.add(handMesh);
      }
      return { side, shoulder, elbow, socket, propMount, propObj: null, handMesh, tubeMesh, tubeKey: '' };
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);

    // ---- Optional 3D Pirate Hook Hand (replaces hand sphere on chosen arm) ----
    this.hookGroup = null;
    if (outfit.hookHand) {
      const cfg = typeof outfit.hookHand === 'object' ? outfit.hookHand : { side: typeof outfit.hookHand === 'string' ? outfit.hookHand : 'L' };
      const isRightHook = cfg.side === 'R' || cfg.side === 'r' || cfg.side === 1;
      const targetArm = isRightHook ? this.armR : this.armL;
      const hCol = cfg.color || '#f2b92e';
      const hMat = mat(hCol, { flatCel: this.flatCel, shadowTint: [0.78, 0.58, 0.42], pSombra: [0.78, 0.58, 0.42] });
      if (targetArm.handMesh) targetArm.handMesh.visible = false;
      const hg = new THREE.Group();
      const cup = shadowMesh(new THREE.CylinderGeometry(0.044, 0.052, 0.070, 14), hMat);
      cup.position.y = 0.015; hg.add(cup);
      const pts = [
        [0, -0.02], [0, -0.09], [0.022, -0.15], [0.072, -0.185], [0.125, -0.168], [0.152, -0.118], [0.140, -0.068], [0.110, -0.038],
      ].map(([x, y]) => new THREE.Vector3(x, y, 0));
      const cur = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      hg.add(shadowMesh(new THREE.TubeGeometry(cur, 28, 0.018, 8, false), hMat));
      const tipPos = pts[pts.length - 1], tipTan = cur.getTangent(1).normalize();
      const tip = shadowMesh(new THREE.ConeGeometry(0.018, 0.055, 8), hMat);
      tip.position.copy(tipPos).addScaledVector(tipTan, 0.026);
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipTan);
      hg.add(tip);
      targetArm.socket.add(hg);
      this.hookGroup = hg;
    }

    // ---- 3D Bean Head + Sculpted Beard + Hat ----
    this.headPivot = new THREE.Group();
    const stoutLift = outfit.build === 'stout' ? 0.018 : 0.0;
    const neckY = torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.86 + stoutLift;
    this._neckY = neckY;
    this.headPivot.position.set(0, neckY, 0.036);
    this.bodyPivot.add(this.headPivot);

    const headGeo = makeBeanHeadGeo(B.headR);
    const headMat = mat('#ffffff', {
      map: this.headTex, liftK: 0.90, shadeFloor: 0.86,
      flatCel: this.flatCel, shadowTint: [0.80, 0.78, 0.86], litTint: [0.955, 0.945, 0.935],
      rampLo: 0.05, rampHi: 0.55, envBleed: 0.34, shBleed: 0.46,
      pSombra: [0.80, 0.75, 0.94], pBrillo: 0.02, pFilo: 0.14, pVeta: 0.18, pPint: 0.34, pShAccept: 0.50,
      globeLift: 0.36, liftCol: '#ddd2e8', roughness: 0.92, envMapIntensity: 0.26,
    });
    this.headMesh = shadowMesh(headGeo, headMat);
    this.headMesh.position.y = B.headR * 0.87;
    this.headMesh.scale.set(B.headSx, B.headSy, B.headSz);
    // Rotate -PI/2 so u=0.5 faces +Z (front face, zero mirroring) and UV seam sits at -Z back.
    this.headMesh.rotation.y = -Math.PI / 2;
    this.headPivot.add(this.headMesh);

    this.beardGroup = buildBeard3D(outfit, renderMode, B.headR, this.flatCel, this.painterly);
    if (this.beardGroup) {
      this.headPivot.add(this.beardGroup);
      this.beardMesh = this.beardGroup.children[0] || null;
    }

    this._hatBaseY = B.headR * 0.92;
    this.hatGroup = buildHat3D(outfit, renderMode, B.headR, this.flatCel, this.painterly);
    if (this.hatGroup) {
      this.hatGroup.position.y = this._hatBaseY;
      this.headPivot.add(this.hatGroup);
    }
    this.hairGroup = (!isHairStyle(outfit.hat) && isHairStyle(outfit.hairStyle))
      ? buildHat3D({ ...outfit, hat: outfit.hairStyle, _underHat: true }, renderMode, B.headR, this.flatCel, this.painterly)
      : null;
    if (this.hairGroup) {
      this.hairGroup.position.y = this._hatBaseY;
      this.headPivot.add(this.hairGroup);
    }

    // ---- Optional 3D Head & Hair Accessories (baldStrands, braid, earring) ----
    this.baldStrandsGroup = null;
    if (outfit.baldStrands > 0) {
      const n = Math.min(6, Math.max(1, Math.round(Number(outfit.baldStrands) || 0)));
      const sCol = (typeof outfit.hair === 'string' && outfit.hair !== 'none' && outfit.hair !== 'bald') ? outfit.hair : inkCol;
      const sMat = new THREE.MeshBasicMaterial({ color: sCol });
      const sg = new THREE.Group();
      sg.position.set(0, B.headR * 1.76, B.headR * 0.06);
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * 0.36;
        const d = i % 2 ? 1 : -1;
        const x0 = Math.sin(a) * B.headR * 0.34;
        const y0 = -Math.abs(a) * B.headR * 0.08;
        const L = B.headR * (0.42 + 0.14 * ((i * 3) % 3) / 2);
        const pts = [
          new THREE.Vector3(x0, y0 - 0.02, 0),
          new THREE.Vector3(x0 + d * 0.014, y0 + L * 0.68, 0),
          new THREE.Vector3(x0 + d * (0.045 + L * 0.36), y0 + L, 0),
          new THREE.Vector3(x0 + d * (0.085 + L * 0.56), y0 + L * 0.54, 0),
        ];
        const m = shadowMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0085, 6, false), sMat, true, false);
        m.layers.set(NOINK);
        m.userData.noOutline = true;
        sg.add(m);
      }
      this.headPivot.add(sg);
      this.baldStrandsGroup = sg;
    }

    this.braidPivot = null;
    if (outfit.braid) {
      const cfg = typeof outfit.braid === 'object' ? outfit.braid : {};
      const bCol = cfg.color || (typeof outfit.hair === 'string' && outfit.hair !== 'none' && outfit.hair !== 'bald' ? outfit.hair : '#2a2224');
      const rCol = cfg.ribbon || outfit.hatBand || '#d94545';
      const az = cfg.side ?? -2.35;
      const L = cfg.length ?? B.headR * 1.68;
      const bMat = mat(bCol, { flatCel: this.flatCel, shadowTint: [0.64, 0.62, 0.74], litTint: [0.95, 0.94, 0.92] });
      const rMat = mat(rCol, { flatCel: this.flatCel });
      const bp = new THREE.Group();
      bp.position.set(Math.sin(az) * B.headR * 0.92, B.headR * 0.44, Math.cos(az) * B.headR * 0.88);
      const hDir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
      const lat = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
      const N = 8;
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const rad = B.headR * (0.14 - 0.055 * t);
        const seg = shadowMesh(new THREE.SphereGeometry(rad, 12, 10), bMat);
        seg.scale.set(1.0, 1.48, 0.95);
        const p = new THREE.Vector3()
          .addScaledVector(hDir, 0.025 + 0.022 * Math.sin(Math.PI * Math.min(1, t * 1.5)))
          .addScaledVector(lat, (i % 2 ? 1 : -1) * B.headR * 0.045 * (1 - t))
          .add(new THREE.Vector3(0, -0.02 - L * t, 0));
        seg.position.copy(p);
        bp.add(seg);
      }
      // Top bow ribbon (knot + 2 loops + 2 tails; built at natural radius so BackSide outline width stays uniform)
      const bowBaseR = 0.030;
      for (const [dx, dy, sx, sy] of [[0, 0, 0.80, 0.80], [-0.045, 0.010, 1.20, 0.74], [0.045, 0.010, 1.20, 0.74], [-0.022, -0.045, 0.48, 1.06], [0.022, -0.045, 0.48, 1.06]]) {
        const rb = shadowMesh(new THREE.SphereGeometry(bowBaseR, 10, 8), rMat);
        rb.scale.set(sx, sy, 0.60);
        const p = new THREE.Vector3().addScaledVector(lat, dx).addScaledVector(hDir, 0.036).add(new THREE.Vector3(0, -0.03 + dy, 0));
        rb.position.copy(p);
        rb.lookAt(p.clone().add(hDir));
        bp.add(rb);
      }
      this.headPivot.add(bp);
      this.braidPivot = bp;
    }

    this.earringPivot = null;
    if (outfit.earring) {
      const cfg = typeof outfit.earring === 'object' ? outfit.earring : { side: outfit.earring };
      const side = (cfg.side ?? -1) < 0 ? -1 : 1;
      const eCol = cfg.color || '#f2b92e';
      const ep = new THREE.Group();
      ep.position.set(side * B.headR * 1.05, B.headR * 0.48, B.headR * 0.14);
      const hoop = shadowMesh(new THREE.TorusGeometry(B.headR * 0.115, B.headR * 0.034, 8, 20), mat(eCol, { flatCel: this.flatCel, shadowTint: [0.78, 0.60, 0.46] }));
      hoop.rotation.y = side * 0.48;
      ep.add(hoop);
      this.headPivot.add(ep);
      this.earringPivot = ep;
    }

    // Weighted espresso/plum BackSide cartoon outline shell: always ON in Mode B, Mode D, painterly, or ricks.
    // Mode D, ricks & painterly use shellOnly on NOINK so InkPass never double-strokes!
    const useInkPassOnly = outline === 'inkpass' || outfit.outline === 'inkpass';
    const wantShell = !useInkPassOnly && outfit.outline !== false && (
      Boolean(outline) || outfit.outline === 'shell' || renderMode === 'B' || renderMode === 'D' || lightStyle === 'ricks' || this.painterly
    );
    const shellOnly = wantShell && (
      outline === 'shell' || outfit.outline === 'shell' || renderMode === 'B' || renderMode === 'D' || lightStyle === 'ricks' || this.painterly
    );
    this._wantShell = wantShell;
    this._shellOnly = shellOnly;
    if (wantShell) {
      // Unbroken object-space 360-degree chin outline so torso collars never break the chin contour (front, 3/4, or stout side!)
      applyHeadChinContour(headMat, inkCol, {
        rimCut: outfit.build === 'stout' ? 0.47 : 0.43,
        crescent: this.flatCel ? 0.34 : 0.24,
      });
      const owScale = this.flatCel ? 0.92 : 1.0;
      attachOutlineShell(this.headMesh, 0.029 * owScale, inkCol, { botBias: this.painterly ? 0.42 : 0.14 });
      attachOutlineShell(this.torsoMesh, 0.028 * owScale, inkCol, { botBias: this.painterly ? 0.52 : 0.44, spineBend: this._spineBend });
      if (this.cape) attachOutlineShell(this.cape, 0.019 * owScale, inkCol, { botBias: 0.16 });
      if (this.skirt) attachOutlineShell(this.skirt, 0.021 * owScale, inkCol, { botBias: 0.24 });
      for (const [grp, w] of [
        [this.beardGroup, 0.019], [this.hatGroup, 0.020], [this.hairGroup, 0.020],
        [this.braidPivot, 0.015], [this.earringPivot, 0.012],
        [this.coatTailPivot, 0.018], [this.furCollarGroup, 0.016], [this.hookGroup, 0.013], [this.hipSwordsGroup, 0.015],
      ]) {
        if (!grp) continue;
        const meshes = [];
        grp.traverse((o) => { if (o.isMesh && !o.userData?.noOutline) meshes.push(o); });
        for (const hm of meshes) attachOutlineShell(hm, w * owScale, inkCol, { botBias: 0.20 });
      }
      if (shellOnly) {
        this.headMesh.layers.set(NOINK);
        this.torsoMesh.layers.set(NOINK);
        if (this.cape) this.cape.layers.set(NOINK);
        if (this.skirt) this.skirt.layers.set(NOINK);
        for (const grp of [this.beardGroup, this.hatGroup, this.hairGroup, this.braidPivot, this.earringPivot, this.coatTailPivot, this.furCollarGroup, this.hookGroup, this.hipSwordsGroup]) {
          if (grp) grp.traverse((o) => { if (o.isMesh) o.layers.set(NOINK); });
        }
      }
    }

    // Paint initial neutral face and build initial noodle tubes
    this.setFace({ expr: 'neutral' });
    this.applyState({});
  }

  setFace(opts = {}) {
    const combo = opts.faceCombo && this.T?.FACE_COMBOS?.[opts.faceCombo] ? this.T.FACE_COMBOS[opts.faceCombo] : null;
    const o = combo ? { ...combo } : {};
    for (const [k, v] of Object.entries(opts)) {
      if (v !== undefined) o[k] = v;
    }
    const bKey = (v) => (Array.isArray(v) ? `${Math.round((v[0] || 0) * 5)},${Math.round((v[1] || 0) * 5)}` : v == null ? '' : Math.round(v * 5));
    const accKey = (v) => {
      if (!v) return '';
      if (typeof v !== 'object') return String(v);
      return [
        v.type ?? '', v.side ?? '', v.color ?? '', v.style ?? '', v.lit ?? '',
        v.chain ?? '', v.offsetY ?? '', Math.round((v.phase || 0) * 5),
        Math.round((v.ember || 0) * 10), Math.round((v.noseSmoke || 0) * 10),
        Math.round((v.sparkle || 0) * 10), Math.round((v.r || 0) * 20),
        Math.round((v.open || 0) * 10), Math.round((v.glow || 0) * 10),
      ].join(':');
    };
    const effStyle = o.faceStyle || this.defaultFaceStyle;
    const key = [
      o.expr || 'neutral',
      o.facing || 0,
      Math.round((o.look || 0) * 10),
      Math.round((o.lookY || 0) * 10),
      Math.round((o.pupilScale ?? 1) * 10),
      Math.round((o.mouthOpen || 0) * 10),
      bKey(o.browL),
      bKey(o.browR),
      o.sweat == null ? '' : Math.round(o.sweat),
      effStyle,
      o.blink === true ? 2 : o.blink ? 1 : 0,
      Math.round((o.blush || 0) * 10),
      Math.round((o.fakeStache || 0) * 10),
      Math.round((o.soot ?? this.outfit.soot ?? 0) * 10),
      o.viseme || '',
      o.wink || 0,
      accKey(o.glasses ?? this.outfit.glasses),
      accKey(o.eyepatch ?? this.outfit.eyepatch),
      Math.round((o.tongue || 0) * 10),
      accKey(o.cigar ?? this.outfit.cigar),
      o.eyeOverride ?? this.outfit.eyeOverride ?? '',
      Math.round((o.eyeGlow ?? this.outfit.eyeGlow ?? 0) * 10),
      o.eyeGlowSide ?? this.outfit.eyeGlowSide ?? '',
      o.brushStroke ?? this.outfit.brushStroke ?? '',
      accKey(o.scar ?? this.outfit.scar),
      o.hideEye ?? this.outfit.hideEye ?? '',
      o.stubble ?? this.outfit.stubble ?? '',
      o.goatee ?? this.outfit.goatee ?? '',
      accKey(o.goldTooth ?? this.outfit.goldTooth),
      accKey(o.bubblegum ?? this.outfit.bubblegum),
      Math.round((o.mouthTilt ?? this.outfit.mouthTilt ?? 0) * 20),
      Math.round((o.mouthOffsetX ?? this.outfit.mouthOffsetX ?? 0) * 10),
      Math.round((o.mouthOffsetY ?? this.outfit.mouthOffsetY ?? 0) * 10),
      o.moustacheStyle ?? this.outfit.moustacheStyle ?? '',
      o.foreheadStrands ?? this.outfit.foreheadStrands ?? '',
    ].join('|');
    if (key === this.faceKey) return;
    this.faceKey = key;
    paintHeadCanvas(this.headCtx, this.T, this.outfit, { ...o, faceStyle: effStyle });
    this.headTex.needsUpdate = true;
  }

  _updateNoodleArm(arm) {
    if (!arm.tubeMesh) return;
    arm.tubeMesh.visible = arm.shoulder.visible;
    if (!arm.shoulder.visible) return;
    const p0 = arm.shoulder.position;
    _q1.setFromEuler(arm.shoulder.rotation);
    _v1.set(0, -this.build.armUpper, 0).applyQuaternion(_q1).add(p0);
    _q2.setFromEuler(arm.elbow.rotation).premultiply(_q1);
    _v2.set(0, -this.build.armFore, 0).applyQuaternion(_q2).add(_v1);
    // Keep curved noodle arm outside the torso capsule when reaching across the chest (pins p0 & p2 exactly)
    let bendOff = null;
    if (this._localTorso && _v2.z >= -this._localTorso.rz * 0.6) {
      const mx = 0.25 * p0.x + 0.5 * (_v1.x * 0.86 + 0.07 * (p0.x + _v2.x)) + 0.25 * _v2.x;
      const my = 0.25 * p0.y + 0.5 * (_v1.y * 0.86 + 0.07 * (p0.y + _v2.y)) + 0.25 * _v2.y;
      const mz = 0.25 * p0.z + 0.5 * (_v1.z * 0.86 + 0.07 * (p0.z + _v2.z)) + 0.25 * _v2.z;
      const push = _torsoPushXZ(_v4.set(mx, my, mz), this._localTorso, arm.side);
      if (push) {
        bendOff = _v5.set(push[0] * 1.9, 0, Math.max(0, push[2]) * 1.9);
      }
    }
    const key = [
      Math.round(p0.y * 1000),
      Math.round(_v1.x * 1000), Math.round(_v1.y * 1000), Math.round(_v1.z * 1000),
      Math.round(_v2.x * 1000), Math.round(_v2.y * 1000), Math.round(_v2.z * 1000),
      bendOff ? `${Math.round(bendOff.x * 1000)}:${Math.round(bendOff.z * 1000)}` : '',
    ].join(',');
    updateNoodleTube(arm, p0, _v1, _v2, 0.0195, key, bendOff);
  }

  _updateNoodleLeg(leg, bend = null) {
    if (!leg.tubeMesh) return;
    const p0 = leg.hip.position;
    _q1.setFromEuler(leg.hip.rotation);
    _v1.set(0, -this.thighLen, 0).applyQuaternion(_q1).add(p0);
    _q2.setFromEuler(leg.knee.rotation).premultiply(_q1);
    _v2.set(0, -this.shinLen, 0).applyQuaternion(_q2).add(_v1);
    const bVec = Array.isArray(bend) ? _v3.set(bend[0] || 0, bend[1] || 0, bend[2] || 0) : null;
    const key = [
      Math.round(p0.y * 1000),
      Math.round(_v1.x * 1000), Math.round(_v1.y * 1000), Math.round(_v1.z * 1000),
      Math.round(_v2.x * 1000), Math.round(_v2.y * 1000), Math.round(_v2.z * 1000),
      bVec ? `${Math.round(bVec.x * 1000)}:${Math.round(bVec.y * 1000)}:${Math.round(bVec.z * 1000)}` : '',
    ].join(',');
    updateNoodleTube(leg, p0, _v1, _v2, 0.021, key, bVec);
  }

  _poseArm(arm, poseSpec, walkSw = 0, wavePhase = 0, targetSpec = null) {
    if (poseSpec === 'none' || poseSpec === false) {
      arm.shoulder.visible = false;
      if (arm.tubeMesh) arm.tubeMesh.visible = false;
      return;
    }
    arm.shoulder.visible = true;
    const s = arm.side;
    if (targetSpec) {
      let loc = targetSpec;
      if (!Array.isArray(targetSpec) && Array.isArray(targetSpec.world)) {
        this.root.updateMatrixWorld(true);
        const wv = _v1.set(targetSpec.world[0], targetSpec.world[1], targetSpec.world[2]);
        this.bodyPivot.worldToLocal(wv);
        loc = [wv.x, wv.y, wv.z];
      }
      const pole = !Array.isArray(targetSpec) && targetSpec.pole ? targetSpec.pole : null;
      const avoidTorso = !Array.isArray(targetSpec) && targetSpec.avoidTorso === false ? null : this._localTorso;
      const ik = solveArmIK(arm.shoulder.position, loc, this.build.armUpper, this.build.armFore, s, pole, avoidTorso);
      if (ik.reachExceeded > 0.025) {
        this.lastReachOverflow.push({ side: s < 0 ? 'L' : 'R', excess: ik.reachExceeded });
      }
      arm.shoulder.rotation.setFromQuaternion(ik.qShoulder, 'XYZ');
      arm.elbow.rotation.setFromQuaternion(ik.qElbow, 'XYZ');
      this._updateNoodleArm(arm);
      return;
    }
    if (Array.isArray(poseSpec)) {
      // Custom 3D joint angles: [shoulderPitch, shoulderRoll, shoulderYaw, elbowBend, elbowRoll?]
      const [sp = 0, sr = 0.14, sy = 0, eb = 0.15, er = 0] = poseSpec;
      arm.shoulder.rotation.set(-sp, s * sy, s * sr);
      arm.elbow.rotation.set(-eb, 0, s * er);
      this._updateNoodleArm(arm);
      return;
    }
    const p = ARM_POSES[poseSpec] || ARM_POSES.hang;
    if (p.hidden) {
      arm.shoulder.visible = false;
      if (arm.tubeMesh) arm.tubeMesh.visible = false;
      return;
    }
    const sp = p.sp + (poseSpec === 'hang' || !poseSpec ? walkSw * s : 0);
    const wave = p.waveAmp ? Math.sin(wavePhase) * p.waveAmp : 0;
    arm.shoulder.rotation.set(-sp, s * (p.sy || 0), s * (p.sr || 0));
    arm.elbow.rotation.set(-(p.eb || 0), 0, s * ((p.er || 0) + wave));
    this._updateNoodleArm(arm);
  }

  _applyLegIK(leg, target, footPitch = 0) {
    const ik = solveLegIK(leg.hip.position, target, this.thighLen, this.shinLen);
    leg.hip.rotation.order = 'ZYX';
    leg.hip.rotation.set(ik.hipRx, 0, ik.hipRz);
    leg.knee.rotation.set(ik.kneeRx, 0, 0);
    // Keep planted foot sole flat against ground (counter-rotate hip+knee pitch) + optional swing toe pitch
    leg.foot.rotation.set(-(ik.hipRx + ik.kneeRx) + footPitch, 0, -ik.hipRz);
  }

  _syncProp(arm, propSpec, isRight, propOpts = null) {
    const key = propSpec && propSpec.isObject3D ? propSpec.uuid : (propSpec && typeof propSpec === 'object' ? JSON.stringify(propSpec) : String(propSpec || ''));
    const cur = isRight ? this._propKeyR : this._propKeyL;
    if (key !== cur) {
      if (arm.propObj) {
        arm.propMount.remove(arm.propObj);
        arm.propObj = null;
      }
      if (isRight) this._propKeyR = key; else this._propKeyL = key;
      if (propSpec) {
        const obj = buildProp3D(propSpec, this.renderMode, this.flatCel, this.painterly);
        if (obj) {
          if (this._wantShell && !obj.userData?.noOutline) {
            const ms = [];
            obj.traverse((o) => { if (o.isMesh && !o.userData?.noOutline && !o.userData?._hasOutlineShell) ms.push(o); });
            for (const m of ms) {
              m.userData._hasOutlineShell = true;
              attachOutlineShell(m, 0.013, this._inkCol, { botBias: 0.16 });
              if (this._shellOnly) m.layers.set(NOINK);
            }
          }
          arm.propObj = obj;
          arm.propMount.add(obj);
        }
      }
    }
    const off = propOpts?.offset;
    const rot = propOpts?.rot;
    const sc = propOpts?.scale;
    arm.propMount.position.set(off?.[0] || 0, off?.[1] || 0, off?.[2] || 0);
    arm.propMount.rotation.set(rot?.[0] || 0, rot?.[1] || 0, rot?.[2] || 0);
    if (Array.isArray(sc)) arm.propMount.scale.set(sc[0] ?? 1, sc[1] ?? 1, sc[2] ?? 1);
    else arm.propMount.scale.setScalar(typeof sc === 'number' ? sc : 1);
  }

  /** Return exact post-IK world position [x, y, z] of left ('L'/-1) or right ('R'/1) hand socket. */
  getHandWorld(side = 'R') {
    this.root.updateMatrixWorld(true);
    const arm = side === 'L' || side === 'l' || side === -1 ? this.armL : this.armR;
    arm.socket.getWorldPosition(_v1);
    return [_v1.x, _v1.y, _v1.z];
  }

  /** Return exact post-IK world { pos: [x,y,z], quat: Quaternion } of left or right hand socket. */
  getHandTransform(side = 'R') {
    this.root.updateMatrixWorld(true);
    const arm = side === 'L' || side === 'l' || side === -1 ? this.armL : this.armR;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    arm.socket.getWorldPosition(pos);
    arm.socket.getWorldQuaternion(quat);
    return { pos: [pos.x, pos.y, pos.z], quat };
  }

  /** Return exact world position [x, y, z] of the 3D bean-head center (for NDC framing & safe-zone audits). */
  getHeadWorld() {
    this.root.updateMatrixWorld(true);
    this.headMesh.getWorldPosition(_v1);
    return [_v1.x, _v1.y, _v1.z];
  }

  /** Return exact world ankle positions { L, R, soleOffset, groundY } for foot-grounding audits. */
  getFeetWorld() {
    this.root.updateMatrixWorld(true);
    this.legL.foot.getWorldPosition(_v1);
    this.legR.foot.getWorldPosition(_v2);
    return {
      L: [_v1.x, _v1.y, _v1.z],
      R: [_v2.x, _v2.y, _v2.z],
      soleOffset: this._footSoleY * (this.root.scale.y || 1),
      groundY: this._groundY ?? 0,
    };
  }

  /** Apply declarative frame state to the 3D character rig. */
  applyState(st = {}) {
    const s = st.s ?? 1;
    this.root.visible = st.visible !== false;
    this._groundY = st.ground ?? Math.max(0, st.y ?? 0);
    this._checkFraming = st.checkFraming;
    this.root.position.set(st.x ?? 0, (st.y ?? 0) + (st.jumpY || 0), st.z ?? 0);
    this.root.scale.setScalar(s * this._heightScale);
    this.root.rotation.set(st.pitch ?? 0, st.yaw ?? 0, st.roll ?? 0);

    const mode = st.mode || 'stand';
    const ph = st.walkPhase ?? st.phase ?? 0;
    const isWalking = mode === 'march' || mode === 'stroll' || (st.stride ?? 0) > 0.001;
    const stepLen = st.stepLen ?? (mode === 'march' ? 0.56 : mode === 'stroll' ? 0.42 : (st.stride || 0) * 0.72);
    const two = Math.PI * 2;
    let bodyDrop = 0;
    let walkLean = 0;

    if (st.footL || st.footR) {
      // Explicit analytical 2-bone foot IK targets in character-local space (supports seated bodyDrop too)
      const fY = this._footSoleY;
      bodyDrop = st.bodyDrop || 0;
      this.legL.hip.position.y = this.hipY + bodyDrop;
      this.legR.hip.position.y = this.hipY + bodyDrop;
      this._applyLegIK(this.legL, st.footL || [this.legL.hip.position.x * 1.15, fY, 0], st.footPitchL || 0);
      this._applyLegIK(this.legR, st.footR || [this.legR.hip.position.x * 1.15, fY, 0], st.footPitchR || 0);
    } else if (mode === 'sit' || st.sit) {
      bodyDrop = -this.build.legLen * 0.42;
      this.legL.hip.position.y = this.hipY + bodyDrop;
      this.legR.hip.position.y = this.hipY + bodyDrop;
      this.legL.hip.rotation.order = 'XYZ';
      this.legR.hip.rotation.order = 'XYZ';
      this.legL.hip.rotation.set(-1.52, 0, -0.06);
      this.legR.hip.rotation.set(-1.52, 0, 0.06);
      this.legL.knee.rotation.set(1.48, 0, 0);
      this.legR.knee.rotation.set(1.48, 0, 0);
      this.legL.foot.rotation.set(0, 0, 0);
      this.legR.foot.rotation.set(0, 0, 0);
    } else if (isWalking && stepLen > 0.001) {
      // Foot-planted 2-bone IK walk cycle (zero foot skating during stance + RicksClips bouncy bob & dynamic lean!)
      const clampStep = Math.min(stepLen, this.build.legLen * 0.96);
      const bobAmp = Math.min(0.055, clampStep * 0.09);
      const liftH = Math.min(0.22, clampStep * 0.34);
      // Lowest at double-contact (ph=0.25, 0.75), highest at passing (ph=0, 0.5)
      const contactWave = Math.cos(4 * Math.PI * (ph - 0.25));
      bodyDrop = -0.028 - bobAmp * (0.5 + 0.5 * contactWave);
      walkLean = (0.025 + 0.065 * (0.5 + 0.5 * contactWave)); // 1.4 deg -> 5.2 deg forward lean on contact
      const hipCurY = this.hipY + bodyDrop;
      this.legL.hip.position.y = hipCurY;
      this.legR.hip.position.y = hipCurY;

      const evalFoot = (leg, phaseShift) => {
        const u = (((ph - phaseShift) % 1) + 1) % 1;
        const fx = leg.hip.position.x * 1.08;
        let fy = this._footSoleY;
        let fz = 0;
        let fPitch = 0;
        if (u < 0.5) {
          // Stance phase: foot stays locked on ground moving linearly from +step/2 to -step/2 (exact zero-skate!)
          fz = clampStep * (0.5 - 2 * u);
        } else {
          // Swing phase: smooth ease-in-out forward transfer with crisp RicksClips high-knee lift
          const s01 = (u - 0.5) * 2;
          const sm = s01 * s01 * s01 * (s01 * (s01 * 6 - 15) + 10);
          fz = clampStep * (-0.5 + sm);
          fy = this._footSoleY + liftH * Math.pow(Math.sin(s01 * Math.PI), 1.15);
          fPitch = -0.22 * Math.sin(s01 * Math.PI * 2);
        }
        this._applyLegIK(leg, [fx, fy, fz], fPitch);
      };
      evalFoot(this.legL, 0.25);
      evalFoot(this.legR, 0.75);
    } else {
      this.legL.hip.position.y = this.hipY;
      this.legR.hip.position.y = this.hipY;
      this.legL.hip.rotation.order = 'XYZ';
      this.legR.hip.rotation.order = 'XYZ';
      this.legL.foot.rotation.set(0, 0, 0);
      this.legR.foot.rotation.set(0, 0, 0);
      const stance = st.stance || 'normal';
      if (stance === 'wide') {
        bodyDrop = -0.045;
        this.legL.hip.rotation.set(-0.24, 0, -0.22);
        this.legR.hip.rotation.set(-0.24, 0, 0.22);
        this.legL.knee.rotation.set(0.32, 0, 0);
        this.legR.knee.rotation.set(0.32, 0, 0);
      } else if (stance === 'lungeL') {
        bodyDrop = -0.11;
        this.legL.hip.rotation.set(-0.68, 0, -0.18);
        this.legL.knee.rotation.set(0.78, 0, 0);
        this.legR.hip.rotation.set(0.46, 0, 0.14);
        this.legR.knee.rotation.set(0.18, 0, 0);
      } else if (stance === 'lungeR') {
        bodyDrop = -0.11;
        this.legR.hip.rotation.set(-0.68, 0, 0.18);
        this.legR.knee.rotation.set(0.78, 0, 0);
        this.legL.hip.rotation.set(0.46, 0, -0.14);
        this.legL.knee.rotation.set(0.18, 0, 0);
      } else if (stance === 'cower') {
        bodyDrop = -0.14;
        this.legL.hip.rotation.set(-0.52, 0, 0.10);
        this.legR.hip.rotation.set(-0.52, 0, -0.10);
        this.legL.knee.rotation.set(0.88, 0, 0);
        this.legR.knee.rotation.set(0.88, 0, 0);
      } else if (stance === 'jump') {
        bodyDrop = 0.04;
        this.legL.hip.rotation.set(-0.42, 0, -0.16);
        this.legR.hip.rotation.set(0.35, 0, 0.16);
        this.legL.knee.rotation.set(0.65, 0, 0);
        this.legR.knee.rotation.set(0.55, 0, 0);
      } else {
        // Subtle RicksClips A-stance (feet slightly wider than hips)
        this.legL.hip.rotation.set(0, 0, -0.065);
        this.legR.hip.rotation.set(0, 0, 0.065);
        this.legL.knee.rotation.set(0, 0, 0);
        this.legR.knee.rotation.set(0, 0, 0);
      }
    }
    const isNormalStand = !st.footL && !st.footR && mode !== 'sit' && !st.sit && !(isWalking && stepLen > 0.001) && (st.stance || 'normal') === 'normal';
    const defBendL = st.legBendL ?? (isNormalStand ? [-0.026, 0, 0.016] : null);
    const defBendR = st.legBendR ?? (isNormalStand ? [0.022, 0, 0.012] : null);
    this._updateNoodleLeg(this.legL, defBendL);
    this._updateNoodleLeg(this.legR, defBendR);

    const bob = st.bob || 0;
    this.bodyPivot.position.y = this.hipY + bodyDrop + bob;
    const sway = isWalking && stepLen > 0.001 ? Math.sin(two * ph) * 0.045 : 0;
    this.bodyPivot.rotation.set((st.bodyPitch ?? 0) + walkLean, st.bodyYaw ?? 0, (st.bodyTilt ?? st.tilt ?? 0) + sway);

    const sq = Math.max(-0.35, Math.min(0.35, st.squash || 0));
    this.bodyPivot.scale.set(1 + sq * 0.55, 1 - sq, 1 + sq * 0.55);

    const bc = Array.isArray(st.bodyCurve) ? st.bodyCurve : [0, 0];
    const bcx = bc[0] || 0, bcz = bc[1] || 0;
    // torsoMesh is rotated +PI around Y, so negate local X/Z to align positive bodyCurve with actor +X (right) / +Z (forward).
    this._spineBend.value.set(-bcx, -bcz);
    this.headPivot.position.set(bcx * 0.5, this._neckY, 0.036 + bcz * 0.5);

    if (this._contactBlob) {
      this._contactBlob.visible = st.contactBlob !== false;
      const jY = Math.max(0, st.jumpY || 0);
      this._contactBlob.position.y = 0.008 - jY;
      const sc = Math.max(0.35, 1.0 - jY * 0.65);
      this._contactBlob.scale.set(sc, sc, 1);
      this._contactBlob.material.opacity = Math.max(0.08, 0.34 * sc);
    }

    this.headPivot.rotation.set(
      st.headPitch ?? 0,
      st.headYaw ?? 0,
      st.headTilt ?? 0,
    );
    const hsq = Math.max(-0.30, Math.min(0.30, st.headSquash || 0));
    this.headPivot.scale.set(1 + hsq * 0.5, 1 - hsq, 1 + hsq * 0.5);

    if (this.hatGroup) {
      const isHair = isHairStyle(this.outfit.hat);
      this.hatGroup.position.y = this._hatBaseY + (isHair ? 0 : (st.hatPop || 0));
      this.hatGroup.rotation.z = isHair ? 0 : (st.hatTilt || 0);
    }

    const hSway = st.hairSway ?? 0;
    if (this.baldStrandsGroup) {
      this.baldStrandsGroup.rotation.z = hSway * 0.35;
      this.baldStrandsGroup.rotation.x = Math.abs(hSway) * 0.12;
    }
    if (this.braidPivot) {
      this.braidPivot.rotation.z = hSway * 0.42;
      this.braidPivot.rotation.x = Math.abs(hSway) * 0.18;
    }
    if (this.earringPivot) {
      this.earringPivot.rotation.z = hSway * 0.25;
    }

    const shL = Math.max(-0.06, Math.min(0.12, st.shrugL ?? st.shrug ?? 0));
    const shR = Math.max(-0.06, Math.min(0.12, st.shrugR ?? st.shrug ?? 0));
    this.armL.shoulder.position.set(-this._shoulderBaseX + bcx * 0.5, this._shoulderBaseY + shL, bcz * 0.5);
    this.armR.shoulder.position.set(this._shoulderBaseX + bcx * 0.5, this._shoulderBaseY + shR, bcz * 0.5);

    const walkSw = isWalking && stepLen > 0.001 ? Math.sin(two * ph) * Math.min(0.55, stepLen * 0.85) : 0;
    const wavePh = st.wave ?? ph * 6;
    this.lastReachOverflow = [];
    this._poseArm(this.armL, st.armL ?? st.L ?? 'hang', walkSw, wavePh, st.armTargetL);
    this._poseArm(this.armR, st.armR ?? st.R ?? 'hang', walkSw, wavePh, st.armTargetR);

    this._syncProp(this.armL, st.propL, false, { offset: st.propOffsetL, rot: st.propRotL, scale: st.propScaleL });
    this._syncProp(this.armR, st.propR ?? st.prop, true, { offset: st.propOffsetR, rot: st.propRotR, scale: st.propScaleR });

    if (this.cape) {
      this.cape.rotation.x = 0.08 + Math.abs(walkSw) * 0.25 + Math.max(0, -(st.bodyPitch || 0) * 0.4);
    }
    if (this.coatTailPivot) {
      const cSwing = st.coatSwing ?? 0;
      this.coatTailPivot.rotation.x = 0.06 + Math.abs(walkSw) * 0.24 + cSwing * 0.35 + Math.max(0, -(st.bodyPitch || 0) * 0.35);
      this.coatTailPivot.rotation.z = cSwing * 0.22;
    }
    if (this.hookGroup) {
      this.hookGroup.rotation.y = st.hookSpin ?? 0;
    }

    const nextSoot = Math.max(0, Math.min(1, Number(st.soot ?? this.outfit.soot) || 0));
    if (Math.abs(nextSoot - this._torsoSoot) > 0.005) {
      this._torsoSoot = nextSoot;
      this.torsoTex.image = paintTorsoCanvas({ ...this.outfit, soot: nextSoot });
      this.torsoTex.needsUpdate = true;
    }

    this.setFace({
      faceCombo: st.faceCombo,
      expr: st.expr,
      facing: st.facing,
      look: st.look,
      lookY: st.lookY,
      pupilScale: st.pupilScale,
      mouthOpen: st.mouthOpen,
      browL: st.browL,
      browR: st.browR,
      sweat: st.sweat,
      faceStyle: st.faceStyle,
      blink: st.blink,
      blush: st.blush,
      fakeStache: st.fakeStache,
      soot: st.soot,
      viseme: st.viseme,
      wink: st.wink,
      glasses: st.glasses,
      eyepatch: st.eyepatch,
      tongue: st.tongue,
      cigar: st.cigar,
      eyeOverride: st.eyeOverride,
      eyeGlow: st.eyeGlow,
      eyeGlowSide: st.eyeGlowSide,
      brushStroke: st.brushStroke,
      scar: st.scar,
      hideEye: st.hideEye,
      stubble: st.stubble,
      goatee: st.goatee,
      goldTooth: st.goldTooth,
      bubblegum: st.bubblegum,
      mouthTilt: st.mouthTilt,
      mouthOffsetX: st.mouthOffsetX,
      mouthOffsetY: st.mouthOffsetY,
      moustacheStyle: st.moustacheStyle,
      foreheadStrands: st.foreheadStrands,
    });
  }

  dispose() {
    this.torsoTex.dispose();
    this.headTex.dispose();
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material?.dispose();
      }
    });
  }
}

/** Keyed pool of Actor3D rigs so characters persist cleanly across frames with zero per-frame allocations. */
export class Actor3DPool {
  constructor(scene, { T = null, renderMode = 'A', lightStyle = 'bright' } = {}) {
    this.scene = scene;
    this.T = T;
    this.renderMode = renderMode;
    this.lightStyle = lightStyle;
    this.actors = new Map();
  }

  beginFrame() {
    for (const { rig } of this.actors.values()) rig.root.visible = false;
  }

  update(spec) {
    const id = spec.id || `_a3d_${this.actors.size}`;
    const outfitKey = spec.outfitKey || JSON.stringify(spec.outfit || {});
    let entry = this.actors.get(id);
    if (!entry || entry.outfitKey !== outfitKey) {
      if (entry) {
        this.scene.remove(entry.rig.root);
        entry.rig.dispose();
      }
      const rig = new Actor3D(spec.outfit || {}, {
        T: this.T,
        renderMode: this.renderMode,
        lightStyle: this.lightStyle,
        outline: spec.outline ?? false,
      });
      this.scene.add(rig.root);
      entry = { rig, outfitKey };
      this.actors.set(id, entry);
    }
    entry.rig.applyState(spec);
    return entry.rig;
  }

  get(id) {
    const e = this.actors.get(id);
    return e && e.rig.root.visible ? e.rig : null;
  }

  handWorld(id, side = 'R') {
    const rig = this.get(id);
    return rig ? rig.getHandWorld(side) : null;
  }

  handTransform(id, side = 'R') {
    const rig = this.get(id);
    return rig ? rig.getHandTransform(side) : null;
  }

  auditReach() {
    const out = [];
    for (const [id, { rig }] of this.actors.entries()) {
      if (!rig.root.visible) continue;
      for (const ov of rig.lastReachOverflow || []) out.push({ id, ...ov });
    }
    return out;
  }

  dispose() {
    for (const { rig } of this.actors.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.actors.clear();
  }
}
