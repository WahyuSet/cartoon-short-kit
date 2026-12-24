// Procedural 3D Bean-Head character rig + 3D hats + 3D held props (pure Three.js r160, zero external models).
// Renders on Layer 0 so InkPass v2 outlines characters cleanly from any 360-degree camera angle
// while smooth sphere/capsule normals keep faces completely free of interior crease scribbles.
import * as THREE from './lib/three.module.js';
import * as Shade from './shade.js';
import { NOINK } from './ink.js';

const INK = '#241726';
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
  return new THREE.ShaderMaterial({
    uniforms: { uWidth: { value: width }, uColor: { value: new THREE.Color(color) }, uBotBias: { value: botBias } },
    vertexShader: `uniform float uWidth; uniform float uBotBias;
      void main() {
        vec4 vp = modelViewMatrix * vec4(position, 1.0);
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
  const footSoleY = isNoodle ? 0.021 : 0.038;
  const hipY = B.legLen + footSoleY;
  const torsoCenterY = B.torsoR + B.torsoH * 0.5 - 0.04;
  const shoulderYLocal = torsoCenterY + B.torsoH * 0.42 + B.torsoR * 0.32;
  const neckYLocal = torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.86;
  const headCenterYLocal = neckYLocal + B.headR * 0.86;
  const headTopYLocal = headCenterYLocal + B.headR * B.headSy;
  const torsoRx = B.torsoR * B.torsoSx;
  const torsoRz = B.torsoR * B.torsoSz;
  const outlinePad = 0.028;
  return {
    footSoleY: footSoleY * s,
    hipY: hipY * s,
    waistY: (hipY + torsoCenterY - B.torsoH * 0.35) * s,
    torsoCenterY: (hipY + torsoCenterY) * s,
    shoulderY: (hipY + shoulderYLocal) * s,
    shoulderX: (torsoRx * (isNoodle ? 0.86 : 0.92)) * s,
    neckY: (hipY + neckYLocal) * s,
    headCenterY: (hipY + headCenterYLocal) * s,
    eyeY: (hipY + headCenterYLocal) * s,
    headTopY: (hipY + headTopYLocal) * s,
    torsoRx: torsoRx * s,
    torsoRz: torsoRz * s,
    torsoRadius: (Math.max(torsoRx, torsoRz) + outlinePad) * s,
    headRadius: (B.headR * Math.max(B.headSx, B.headSz) + outlinePad) * s,
    armUpper: B.armUpper * s,
    armFore: B.armFore * s,
    reach: (B.armUpper + B.armFore) * s,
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

/** Convert a MeshLambertMaterial into Blender-EEVEE ShaderToRGB-style flat 2D cel-toon (zero 3D ball/pill shading,
 *  responds softly to PointLights + DirectionalLight + HemisphereLight while keeping faces crisp bright 2D). */
function applyFlatCel(mat, opts = {}) {
  // Keep litTint strictly below 1.0 (HDR bloom threshold) so white faces stay crisp & never trigger bloom glare!
  const sh = opts.shadowTint || [0.74, 0.70, 0.78];
  const lt = opts.litTint || [0.95, 0.93, 0.90];
  const lo = opts.rampLo ?? 0.14;
  const hi = opts.rampHi ?? 0.50;
  const bottomShade = opts.bottomShade ?? 0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelShadow = { value: new THREE.Vector3(sh[0], sh[1], sh[2]) };
    shader.uniforms.uCelLit = { value: new THREE.Vector3(lt[0], lt[1], lt[2]) };
    shader.uniforms.uCelRamp = { value: new THREE.Vector2(lo, hi) };
    shader.uniforms.uCelBotShade = { value: bottomShade };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCelShadow; uniform vec3 uCelLit; uniform vec2 uCelRamp; uniform float uCelBotShade;')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 rawLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.002));
          float lum = dot(max(rawLight, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
          float cel = smoothstep(uCelRamp.x, uCelRamp.y, lum);
          // Subtle warm tint from scene lights (e.g. cave candle on one cheek) without 3D spherical falloff
          vec3 normTint = rawLight / max(lum, 0.05);
          vec3 lightCast = mix(vec3(1.0), clamp(normTint, vec3(0.86), vec3(1.16)), 0.22 * cel);
          vec3 litOut = diffuseColor.rgb * mix(uCelShadow, uCelLit * lightCast, cel);
          // Optional RicksClips soft bottom-edge shade band (e.g. lower belly/hem of bean torso)
          if (uCelBotShade > 0.001) {
            float botW = smoothstep(-0.35, -0.82, geometryNormal.y);
            litOut *= mix(1.0, 1.0 - uCelBotShade, botW);
          }
          outgoingLight = litOut + totalEmissiveRadiance;
        }\n#include <opaque_fragment>`,
      );
  };
  const key = `flatCel2_${sh.join(',')}_${lt.join(',')}_${lo}_${hi}_${bottomShade}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Chain an unbroken RicksClips view-space chin ink contour + subtle jaw crescent onto any head material
 *  (MeshLambertMaterial/applyFlatCel/twoTone/MeshStandardMaterial) so torso overlap never breaks the chin outline! */
function applyHeadChinContour(mat, inkCol = '#2d1f1d', opts = {}) {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const rimCut = opts.rimCut ?? 0.43;
  const crescentK = opts.crescent ?? 0.36;
  const inkColor = new THREE.Color(inkCol);
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile(shader, renderer);
    shader.uniforms.uChinInk = { value: inkColor };
    shader.uniforms.uChinRim = { value: rimCut };
    shader.uniforms.uChinCresc = { value: crescentK };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uChinInk; uniform float uChinRim; uniform float uChinCresc;')
      .replace(
        '#include <opaque_fragment>',
        `{
          float nv = max(dot(geometryNormal, geometryViewDir), 0.0);
          // Subtle soft jaw shadow crescent (matches RicksClips ~0.91x pastel edge shade on lower-right cheek)
          float cresc = smoothstep(0.50, 0.92, 1.0 - nv) * clamp(-geometryNormal.y * 0.55 + geometryNormal.x * 0.45 + 0.20, 0.0, 1.0);
          outgoingLight *= mix(vec3(1.0), vec3(0.92, 0.90, 0.95), cresc * uChinCresc);
          // Unbroken razor-sharp chin ink arc: activates right where torso hides BackSide shell so jaw corners never double-thicken
          float chinArc = smoothstep(-0.52, -0.84, geometryNormal.y);
          float cut = chinArc * (uChinRim + 0.03 * clamp(-geometryNormal.y * 0.75 + geometryNormal.x * 0.25, 0.0, 1.0));
          float aa = max(fwidth(nv) * 1.4, 0.018);
          float chinInk = step(0.02, cut) * (1.0 - smoothstep(cut - aa, cut, nv));
          outgoingLight = mix(outgoingLight, uChinInk, chinInk);
        }\n#include <opaque_fragment>`,
      );
  };
  const suffix = `chin2_${inkCol}_${rimCut}_${crescentK}`;
  mat.customProgramCacheKey = () => `${typeof prevKey === 'function' ? prevKey() : ''}_${suffix}`;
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

/** RicksClips3000 pear-bean 3D torso: tapers narrower into the neck (so head chin overlaps cleanly!),
 *  swells fuller at the lower belly, and softens into a wide cozy U-bottom instead of a pointy capsule pill. */
function makeBeanTorsoGeo(r, h) {
  const g = new THREE.CapsuleGeometry(r, h, 14, 28);
  const pos = g.attributes.position;
  const halfH = r + h * 0.5;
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
  }
  g.computeVertexNormals();
  return g;
}

/** Paint a 512x512 cylindrical torso wrap (u=0.5 faces +Z chest, seam hidden at -Z back). */
function paintTorsoCanvas(outfit) {
  const { canvas, ctx: g } = makeCanvas(512, 512);
  if (!g) return canvas;
  const jacket = outfit.jacket || '#3f6fb5';
  const vest = outfit.vest || null;
  const shirt = outfit.shirt || null;
  const tie = outfit.tie || null;
  const cx = 256;

  g.fillStyle = jacket;
  g.fillRect(0, 0, 512, 512);

  // Subtle vertical tailoring seam on back and hem line
  g.strokeStyle = mixHex(jacket, INK, 0.35);
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(4, 90); g.lineTo(4, 440); g.stroke();
  g.beginPath(); g.moveTo(508, 90); g.lineTo(508, 440); g.stroke();

  if (outfit.coatHem) {
    g.fillStyle = mixHex(jacket, INK, 0.2);
    g.fillRect(0, 396, 512, 116);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 396); g.lineTo(512, 396); g.stroke();
  }

  // Vest front panel
  if (vest) {
    g.fillStyle = vest;
    g.fillRect(cx - 56, 130, 112, 240);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.strokeRect(cx - 56, 130, 112, 240);
  }

  // Shirt V-neck opening
  if (shirt) {
    g.fillStyle = shirt;
    g.beginPath();
    g.moveTo(cx - 52, 92);
    g.lineTo(cx + 52, 92);
    g.lineTo(cx, 250);
    g.closePath();
    g.fill();
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  }

  // Tie
  if (tie) {
    g.fillStyle = tie;
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - 11, 112); g.lineTo(cx + 11, 112);
    g.lineTo(cx + 16, 224); g.lineTo(cx, 252); g.lineTo(cx - 16, 224);
    g.closePath();
    g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(cx - 14, 100); g.lineTo(cx + 14, 100); g.lineTo(cx + 9, 122); g.lineTo(cx - 9, 122);
    g.closePath();
    g.fill(); g.stroke();
  }

  // Lapels
  if (outfit.lapels) {
    const lapCol = typeof outfit.lapels === 'string' ? outfit.lapels : mixHex(jacket, '#000000', 0.16);
    g.fillStyle = lapCol;
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + s * 44, 102);
      g.lineTo(cx + s * 86, 148);
      g.lineTo(cx + s * 22, 260);
      g.closePath();
      g.fill(); g.stroke();
    }
  }

  // Pocket square
  if (outfit.pocSq) {
    g.fillStyle = outfit.pocSq;
    g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx + 52, 212); g.lineTo(cx + 82, 198); g.lineTo(cx + 88, 218); g.lineTo(cx + 54, 222);
    g.closePath();
    g.fill(); g.stroke();
  }

  // Official tricolour sash or military cross-belt
  if (outfit.officialSash) {
    const [c1, c2, c3] = Array.isArray(outfit.officialSash) ? outfit.officialSash : ['#1f4788', '#f4f1ea', '#c22d30'];
    const drawDiag = (col, dy, w) => {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath(); g.moveTo(cx - 130, 120 + dy); g.lineTo(cx + 130, 350 + dy); g.stroke();
    };
    drawDiag(INK, 0, 42);
    drawDiag(c1, -8, 12);
    drawDiag(c2, 0, 12);
    drawDiag(c3, 8, 12);
  }
  if (outfit.belt) {
    g.fillStyle = outfit.belt;
    g.fillRect(0, 326, 512, 28);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 326); g.lineTo(512, 326); g.moveTo(0, 354); g.lineTo(512, 354); g.stroke();
    // Buckle
    g.fillStyle = '#d9dde0';
    g.fillRect(cx - 18, 320, 36, 40);
    g.strokeRect(cx - 18, 320, 36, 40);
  }
  if (outfit.sash) {
    g.fillStyle = outfit.sash;
    g.fillRect(0, 314, 512, 38);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 314); g.lineTo(512, 314); g.moveTo(0, 352); g.lineTo(512, 352); g.stroke();
  }
  if (outfit.apron) {
    g.fillStyle = '#5a3b2a';
    g.fillRect(0, 290, 512, 16);
    g.fillStyle = outfit.apron;
    g.fillRect(cx - 88, 298, 176, 176);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.strokeRect(cx - 88, 298, 176, 176);
  }
  if (outfit.toga) {
    g.strokeStyle = INK; g.lineWidth = 42;
    g.beginPath(); g.moveTo(cx - 120, 120); g.lineTo(cx + 120, 360); g.stroke();
    g.strokeStyle = outfit.toga; g.lineWidth = 30;
    g.beginPath(); g.moveTo(cx - 120, 120); g.lineTo(cx + 120, 360); g.stroke();
  }

  // Ribbed sweater hem band with subtle vertical knit ticks (e.g. RicksClips cave pullover)
  if (outfit.ribHem) {
    const hCol = typeof outfit.ribHem === 'string' ? outfit.ribHem : '#c9942a';
    g.fillStyle = hCol;
    g.fillRect(0, 372, 512, 34);
    g.strokeStyle = mixHex(hCol, INK, 0.45);
    g.lineWidth = 3;
    for (let x = 8; x < 512; x += 14) {
      g.beginPath(); g.moveTo(x, 374); g.lineTo(x, 404); g.stroke();
    }
    g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, 372); g.lineTo(512, 372); g.moveTo(0, 406); g.lineTo(512, 406); g.stroke();
  }

  // Casual pullover V-collar / placket (e.g. RicksClips teal sweater with red under-collar & white placket button)
  if (outfit.vCollar) {
    const innerCol = typeof outfit.vCollar === 'string' ? outfit.vCollar : '#c9382e';
    g.fillStyle = innerCol;
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - 34, 88); g.lineTo(cx + 34, 88); g.lineTo(cx, 152); g.closePath();
    g.fill(); g.stroke();
    // Small front placket strip + single pale button
    g.fillStyle = mixHex(jacket, '#ffffff', 0.14);
    g.fillRect(cx - 12, 146, 24, 58);
    g.strokeStyle = mixHex(jacket, INK, 0.55); g.lineWidth = 3.5;
    g.strokeRect(cx - 12, 146, 24, 58);
    g.fillStyle = '#f2efe6';
    g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.arc(cx, 178, 7.5, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  // Buttons
  if (!outfit.apron && outfit.buttons !== false && !outfit.vCollar) {
    const bCol = outfit.buttons || (tie ? '#1d1b1e' : mixHex(jacket, '#000000', 0.35));
    const ys = tie ? [276, 306, 336] : [175, 225, 275, 325];
    for (const y of ys) {
      g.fillStyle = bCol;
      g.strokeStyle = INK; g.lineWidth = 4;
      g.beginPath(); g.arc(cx, y, 7, 0, Math.PI * 2); g.fill(); g.stroke();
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
  const strandCol = mixHex(hCol, INK, isWhiteBald ? 0.35 : 0.48);
  const lineW = 10.5;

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
    if (strokeEdge) {
      ctx.beginPath();
      traceSmoothLine(ctx, pts);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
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

  // Hair peeking under a hat (auto-enabled unless outfit.hair === false/'bald'; supports wavy/side/part/straight/short bangs)
  if (!isHair) {
    const defaultBangs = rawHat === 'beanie'
      ? 'wavy'
      : (rawHat === 'beret' || rawHat === 'flatcap' || rawHat === 'crown') ? 'side' : 'short';
    const bStyle = outfit.bangs || defaultBangs;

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

/** Paint a 1024x512 equirectangular head face texture reusing toon.ts drawFace() verbatim + flush painted hair. */
function paintHeadCanvas(ctx, T, outfit, faceOpts) {
  if (!ctx) return;
  const baseSkin = outfit.skin || DEFAULT_SKIN;
  const blush = faceOpts.blush || 0;
  const skin = blush > 0.01 ? mixHex(baseSkin, '#e84a48', Math.min(0.45, blush * 0.45)) : baseSkin;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 1024, 512);

  paintHairOnHead(ctx, outfit);

  if (T && typeof T.Pen === 'function' && typeof T.drawFace === 'function') {
    const p = new T.Pen(ctx);
    const hasBrim = !!outfit.hat && !isHairStyle(outfit.hat) && outfit.hat !== 'bonnet' && outfit.hat !== 'cap' && outfit.hat !== 'crown';
    const isClassic = (faceOpts.faceStyle || outfit.faceStyle || 'classic') === 'classic';
    // Classic RicksClips framing keeps eyes/brows bold and cleanly centered on front hemisphere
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
      faceStyle: faceOpts.faceStyle || outfit.faceStyle || 'classic',
      blink: faceOpts.blink || false,
      brim: hasBrim,
      skin,
      moustache: outfit.beard ? outfit.beard : outfit.moustache,
      brows: outfit.brows,
      blush,
      fakeStache: faceOpts.fakeStache || 0,
      stout: outfit.build === 'stout',
    });
  }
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

/** Build a true 3D sculpted hat / hair mesh attached to headPivot (casts real 3D shadows!). */
export function buildHat3D(outfit, renderMode = 'A', headR = 0.30, flatCel = false) {
  const kind = outfit.hat;
  if (!kind) return null;
  const g = new THREE.Group();
  const mat = (col, opts = {}) => makeActorMat(col, renderMode, {
    globeLift: opts.shiny ? 0 : 0.22,
    flatCel: !opts.shiny && flatCel,
    shadowTint: [0.72, 0.66, 0.58],
    litTint: [0.95, 0.91, 0.84],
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
    // Ribbed dome hugging the top of the head snugly (no floating helmet overhang!)
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.885, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.50), domeMat);
    dome.scale.set(1.02, 0.72, 0.96);
    dome.position.set(0, headR * 0.54, 0);
    g.add(dome);
    // Snug ribbed cuff brim hugging cleanly above the wavy bangs
    const cuff = shadowMesh(new THREE.CylinderGeometry(headR * 0.875, headR * 0.910, headR * 0.19, 28, 1, false), cuffMat);
    cuff.scale.set(1.02, 1.0, 0.96);
    cuff.position.set(0, headR * 0.46, 0);
    g.add(cuff);
  } else if (kind === 'fedora') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.54, 0.032, 24), mat(col));
    brim.scale.set(1.02, 1, 1.12);
    brim.position.set(0, headR * 0.56, 0.02);
    g.add(brim);
    const crown = shadowMesh(new THREE.CylinderGeometry(headR * 0.78, headR * 0.98, headR * 0.72, 24), mat(col));
    crown.scale.set(0.95, 1, 1.06);
    crown.position.set(0, headR * 0.92, 0.0);
    g.add(crown);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.99, headR * 1.01, headR * 0.16, 24), mat(bandCol));
    band.scale.set(0.95, 1, 1.06);
    band.position.set(0, headR * 0.66, 0.0);
    g.add(band);
    g.rotation.x = -0.08;
  } else if (kind === 'bowler') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.22, headR * 1.26, 0.030, 24), mat(col));
    brim.scale.set(1.0, 1, 1.06);
    brim.position.set(0, headR * 0.56, 0.01);
    g.add(brim);
    const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.22, 0.022, 8, 24), mat(col));
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.0, 1.06, 1.0);
    rim.position.set(0, headR * 0.585, 0.01);
    g.add(rim);
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.94, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), mat(col));
    dome.scale.set(0.98, 0.96, 1.04);
    dome.position.set(0, headR * 0.56, 0);
    g.add(dome);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.955, headR * 0.975, headR * 0.14, 24), mat(bandCol));
    band.scale.set(0.98, 1, 1.04);
    band.position.set(0, headR * 0.65, 0);
    g.add(band);
  } else if (kind === 'flatcap') {
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mat(col));
    dome.scale.set(1.04, 0.55, 1.18);
    dome.position.set(0, headR * 0.52, -0.01);
    g.add(dome);
    const visor = shadowMesh(new THREE.CylinderGeometry(headR * 0.72, headR * 0.78, 0.028, 16), mat(mixHex(col, INK, 0.25)));
    visor.scale.set(1.0, 1, 0.85);
    visor.position.set(0, headR * 0.54, headR * 0.72);
    visor.rotation.x = 0.14;
    g.add(visor);
    const btn = shadowMesh(new THREE.SphereGeometry(0.028, 10, 8), mat(mixHex(col, INK, 0.2)));
    btn.position.set(0, headR * 1.09, -0.02);
    g.add(btn);
  } else if (kind === 'cap') {
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.05, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54), mat(col));
    dome.position.set(0, headR * 0.22, 0);
    g.add(dome);
    const bill = shadowMesh(new THREE.CylinderGeometry(headR * 0.68, headR * 0.74, 0.026, 16), mat(mixHex(col, INK, 0.22)));
    bill.scale.set(1.0, 1, 0.92);
    bill.position.set(0, headR * 0.34, headR * 0.82);
    bill.rotation.x = 0.16;
    g.add(bill);
    const btn = shadowMesh(new THREE.SphereGeometry(0.026, 8, 8), mat(bandCol));
    btn.position.set(0, headR * 1.26, 0);
    g.add(btn);
  } else if (kind === 'tophat') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.52, 0.032, 24), mat(col));
    brim.position.set(0, headR * 0.58, 0);
    g.add(brim);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.02, headR * 0.90, headR * 1.48, 24), mat(col));
    cyl.position.set(0, headR * 1.32, 0);
    g.add(cyl);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.93, headR * 0.92, headR * 0.22, 24), mat(bandCol));
    band.position.set(0, headR * 0.72, 0);
    g.add(band);
  } else if (kind === 'shako' || kind === 'shako_tall') {
    const tall = kind === 'shako_tall';
    const h = headR * (tall ? 1.45 : 1.18);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.02, headR * 0.92, h, 22), mat('#3a3d47'));
    cyl.position.set(0, headR * 0.56 + h * 0.5, 0);
    g.add(cyl);
    const peak = shadowMesh(new THREE.CylinderGeometry(headR * 0.62, headR * 0.70, 0.025, 16), mat('#18191e'));
    peak.position.set(0, headR * 0.56, headR * 0.65);
    peak.rotation.x = 0.24;
    g.add(peak);
    const badge = shadowMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12), mat(tall ? '#e8c45a' : '#c9ccd2', { shiny: true }));
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, headR * 0.56 + h * 0.5, headR * 0.96);
    g.add(badge);
    const tuft = shadowMesh(new THREE.SphereGeometry(0.06, 12, 10), mat('#2b7a4b'));
    tuft.position.set(0, headR * 0.56 + h + 0.05, 0);
    g.add(tuft);
  } else if (kind === 'beret') {
    const disc = shadowMesh(new THREE.SphereGeometry(headR * 1.18, 22, 12), mat(col));
    disc.scale.set(1.06, 0.34, 1.06);
    disc.position.set(0.03, headR * 0.84, -0.02);
    disc.rotation.z = -0.18;
    g.add(disc);
    const stem = shadowMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.07, 8), mat(col));
    stem.position.set(0.05, headR * 1.24, -0.02);
    g.add(stem);
  } else if (kind === 'bonnet') {
    const hood = shadowMesh(new THREE.SphereGeometry(headR * 1.16, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.72), mat(outfit.hatCol || '#e9cf8f'));
    hood.rotation.x = -0.45;
    hood.position.set(0, headR * 0.14, -0.06);
    g.add(hood);
  } else if (kind === 'helmet') {
    const metal = mat(outfit.hatCol || '#aeb8c4', { shiny: true });
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), metal);
    dome.position.set(0, headR * 0.20, 0);
    g.add(dome);
    const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.06, 0.026, 8, 24), mat(bandCol, { shiny: true }));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, headR * 0.24, 0);
    g.add(rim);
    if (outfit.crest !== false) {
      const crest = shadowMesh(new THREE.BoxGeometry(0.06, headR * 0.65, headR * 1.55), mat(outfit.crestCol || '#c23028'));
      crest.position.set(0, headR * 1.32, -0.02);
      g.add(crest);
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
    // Flush parted scalp painted on headTex; 3D drape hangs cleanly from temples/back to shoulders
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
      [-0.88, 0.18,  0.24, 0.22, 0.54,  0.24,  1.25],
      [ 0.88, 0.18,  0.24, 0.22, 0.54,  0.24, -1.25],
      [-0.86, 0.02, -0.34, 0.24, 0.58, -0.32,  1.35],
      [ 0.86, 0.02, -0.34, 0.24, 0.58, -0.32, -1.35],
      [ 0.0, -0.08, -0.92, 0.26, 0.62, -1.35,  0.0],
    ] : [
      [0.04, 1.12, 0.22, 0.34, 0.90, 0.32, -0.10],
      [-0.44, 1.00, 0.12, 0.31, 0.82, 0.18, 0.50],
      [0.46, 0.98, 0.10, 0.31, 0.82, 0.16, -0.52],
      [-0.08, 1.16, -0.22, 0.34, 0.88, -0.26, 0.12],
      [0.44, 0.86, -0.36, 0.28, 0.76, -0.44, -0.58],
      [-0.46, 0.84, -0.34, 0.28, 0.76, -0.42, 0.60],
      [0.0, 0.68, -0.78, 0.30, 0.72, -0.90, 0.0],
    ];
    for (const [sx, sy, sz, sr, sh, rx, rz] of spikes) {
      const cone = shadowMesh(new THREE.ConeGeometry(headR * sr, headR * sh, 7), hMat);
      cone.position.set(headR * sx, headR * sy, headR * sz);
      cone.rotation.set(rx, 0, rz);
      g.add(cone);
    }
  } else if (kind === 'hair_curly') {
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const puffs = outfit._underHat ? [
      [-0.86, 0.26,  0.22, 0.30], [ 0.86, 0.26,  0.22, 0.30],
      [-0.96, 0.00, -0.14, 0.34], [ 0.96, 0.00, -0.14, 0.34],
      [-0.84, -0.26, -0.44, 0.31], [ 0.84, -0.26, -0.44, 0.31],
      [-0.50, 0.14, -0.78, 0.34], [ 0.50, 0.14, -0.78, 0.34],
      [ 0.00, 0.16, -0.90, 0.36], [ 0.00, -0.24, -0.84, 0.34],
    ] : [
      [0, 1.08, 0.04, 0.44],
      [-0.56, 0.94, 0.20, 0.42], [0.56, 0.94, 0.20, 0.42],
      [-0.24, 0.88, 0.58, 0.32], [0.24, 0.88, 0.58, 0.32],
      [-0.66, 0.68, 0.46, 0.31], [0.66, 0.68, 0.46, 0.31],
      [-0.94, 0.42, 0.02, 0.36], [0.94, 0.42, 0.02, 0.36],
      [-0.90, 0.04, -0.32, 0.34], [0.90, 0.04, -0.32, 0.34],
      [-0.54, 0.84, -0.54, 0.42], [0.54, 0.84, -0.54, 0.42],
      [0, 0.72, -0.80, 0.44], [0, 0.22, -0.90, 0.40],
      [-0.54, 0.22, -0.74, 0.36], [0.54, 0.22, -0.74, 0.36],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const p = shadowMesh(new THREE.SphereGeometry(headR * pr, 12, 10), hMat);
      p.position.set(headR * px, headR * py, headR * pz);
      g.add(p);
    }
  } else if (kind === 'hair_balding' || kind === 'hair_balding_white') {
    // Flush horseshoe fringe painted on headTex + subtle tucked temple puffs so front silhouette reads instantly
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
      [0.0,   1.02, 0.16, 0.28, 0.50, 0.26, -0.06],
      [-0.36, 0.94, 0.12, 0.24, 0.44, 0.20, 0.36],
      [0.36,  0.94, 0.12, 0.24, 0.44, 0.20, -0.36],
    ];
    for (const [tx, ty, tz, tr, th, rx, rz] of topTufts) {
      const tuft = shadowMesh(new THREE.ConeGeometry(headR * tr, headR * th, 7), hMat);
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
    const cMat = mat(outfit.hatCol || '#f2c138', { shiny: true });
    const gemMat = mat(outfit.hatBand || '#d9382e', { shiny: true });
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.88, headR * 0.80, headR * 0.30, 18), cMat);
    band.position.set(0, headR * 0.74, 0);
    g.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = shadowMesh(new THREE.ConeGeometry(headR * 0.18, headR * 0.44, 4), cMat);
      spike.position.set(Math.sin(a) * headR * 0.74, headR * 1.04, Math.cos(a) * headR * 0.74);
      g.add(spike);
      const gem = shadowMesh(new THREE.SphereGeometry(headR * 0.08, 10, 8), gemMat);
      gem.position.set(Math.sin(a) * headR * 0.86, headR * 0.74, Math.cos(a) * headR * 0.86);
      g.add(gem);
    }
  }

  return g;
}

/** Build a built-in 3D hand-held prop attached to handSocket (or usable standalone in world.js). */
export function buildProp3D(kind, renderMode = 'A') {
  if (!kind) return null;
  if (kind.isObject3D) return kind;
  const g = new THREE.Group();
  const mat = (col, opts) => makeActorMat(col, renderMode, opts);
  const wood = mat('#b3743b');
  const steel = mat('#cfd9e3', { shiny: true });
  const darkSteel = mat('#6f7b87', { shiny: true });
  const gold = mat('#f5c542', { shiny: true });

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
      const grip = shadowMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), mat('#5a3922'));
      g.add(grip);
      const guard = shadowMesh(new THREE.BoxGeometry(0.22, 0.035, 0.045), gold);
      guard.position.set(0, -0.10, 0);
      g.add(guard);
      const blade = shadowMesh(new THREE.BoxGeometry(0.065, 0.72, 0.022), steel);
      blade.position.set(0, -0.48, 0);
      g.add(blade);
      const tip = shadowMesh(new THREE.ConeGeometry(0.036, 0.14, 4), steel);
      tip.rotation.x = Math.PI;
      tip.position.set(0, -0.90, 0);
      g.add(tip);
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
    this.flatCel = outfit.flatCel ?? (renderMode === 'D' || (renderMode === 'B' && lightStyle === 'ricks'));
    const inkCol = outfit.inkCol || (this.flatCel || renderMode === 'B' || renderMode === 'D' ? '#2d1f1d' : INK);
    const mat = (col, opts) => makeActorMat(col, renderMode, opts);
    const inkLimbMat = new THREE.MeshBasicMaterial({ color: inkCol });

    // ---- Torso canvas texture ----
    const torsoCvs = paintTorsoCanvas(outfit);
    this.torsoTex = new THREE.CanvasTexture(torsoCvs);
    this.torsoTex.colorSpace = THREE.SRGBColorSpace;
    this.torsoTex.anisotropy = 4;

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
      hip.position.set(side * (B.torsoR * 0.52), this.hipY, 0);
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
      flatCel: this.flatCel, shadowTint: [0.70, 0.68, 0.74], litTint: [0.94, 0.92, 0.89], rampLo: 0.14, rampHi: 0.50,
      bottomShade: 0.16,
      globeLift: 0.22, liftCol: '#ddd6e8', roughness: 0.90, envMapIntensity: 0.30,
    });
    this.torsoMesh = shadowMesh(torsoGeo, torsoMat);
    const torsoCenterY = B.torsoR + B.torsoH * 0.5 - 0.04;
    this.torsoMesh.position.y = torsoCenterY;
    this.torsoMesh.scale.set(B.torsoSx, 1.0, B.torsoSz);
    // Rotate +PI so u=0.5 faces +Z (chest) with seam hidden at -Z (back).
    this.torsoMesh.rotation.y = Math.PI;
    this.bodyPivot.add(this.torsoMesh);

    if (outfit.dress) {
      const skirt = shadowMesh(new THREE.CylinderGeometry(B.torsoR * 0.92, B.torsoR * 1.48, B.legLen * 0.78, 22), mat(outfit.dress));
      skirt.position.y = -B.legLen * 0.28;
      this.bodyPivot.add(skirt);
    }
    if (outfit.cape) {
      const cape = shadowMesh(new THREE.CylinderGeometry(B.torsoR * 0.85, B.torsoR * 1.35, B.torsoH + B.legLen * 0.85, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76), mat(outfit.cape, { side: THREE.DoubleSide }));
      cape.position.set(0, torsoCenterY - B.legLen * 0.34, -0.05);
      this.bodyPivot.add(cape);
      this.cape = cape;
    }

    // ---- Jointed 3D Arms + Hand Sockets ----
    const armCol = mixHex(outfit.jacket || '#3f6fb5', INK, outfit.skinHands ? 0.14 : 0.42);
    const armMat = mat(armCol);
    const handMat = isNoodle
      ? (outfit.skinHands ? mat(outfit.skin || DEFAULT_SKIN) : inkLimbMat)
      : mat(outfit.skinHands ? (outfit.skin || DEFAULT_SKIN) : INK);
    const shoulderY = torsoCenterY + B.torsoH * 0.42 + B.torsoR * 0.32;
    this._shoulderBaseY = shoulderY;
    const shoulderX = B.torsoR * B.torsoSx * (isNoodle ? 0.86 : 0.92);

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
      if (isNoodle) {
        tubeMesh = shadowMesh(new THREE.BufferGeometry(), inkLimbMat, true, false);
        tubeMesh.layers.set(NOINK);
        this.bodyPivot.add(tubeMesh);
        const hand = shadowMesh(new THREE.SphereGeometry(outfit.skinHands ? 0.046 : 0.036, 12, 10), handMat, true, false);
        hand.position.y = -B.armFore;
        if (!outfit.skinHands) hand.layers.set(NOINK);
        elbow.add(hand);
      } else {
        shoulder.add(shadowMesh(new THREE.SphereGeometry(0.042, 10, 8), armMat));
        const upper = shadowMesh(new THREE.CylinderGeometry(0.036, 0.033, B.armUpper, 10), armMat);
        upper.position.y = -B.armUpper / 2;
        shoulder.add(upper);
        elbow.add(shadowMesh(new THREE.SphereGeometry(0.034, 10, 8), armMat));
        const fore = shadowMesh(new THREE.CylinderGeometry(0.033, 0.030, B.armFore, 10), armMat);
        fore.position.y = -B.armFore / 2;
        elbow.add(fore);
        const hand = shadowMesh(new THREE.SphereGeometry(0.052, 12, 10), handMat);
        hand.position.y = -B.armFore;
        elbow.add(hand);
      }
      return { side, shoulder, elbow, socket, propMount, propObj: null, tubeMesh, tubeKey: '' };
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);

    // ---- 3D Bean Head + Hat + Optional Beard ----
    this.headPivot = new THREE.Group();
    const neckY = torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.86;
    this.headPivot.position.set(0, neckY, 0.022);
    this.bodyPivot.add(this.headPivot);

    const headGeo = makeBeanHeadGeo(B.headR);
    // Clean RicksClips head shading: Flat-Cel 2D in Mode B+ricks (zero 3D ball shading!), soft-globe in classic Mode B, flat-toon in Mode A/D
    const headMat = mat('#ffffff', {
      map: this.headTex, liftK: 0.90, shadeFloor: 0.86,
      flatCel: this.flatCel, shadowTint: [0.76, 0.72, 0.79], litTint: [0.95, 0.93, 0.90], rampLo: 0.10, rampHi: 0.42,
      globeLift: 0.36, liftCol: '#ddd2e8', roughness: 0.92, envMapIntensity: 0.26,
    });
    this.headMesh = shadowMesh(headGeo, headMat);
    this.headMesh.position.y = B.headR * 0.87;
    this.headMesh.scale.set(B.headSx, B.headSy, B.headSz);
    // Rotate -PI/2 so u=0.5 faces +Z (front face, zero mirroring) and UV seam sits at -Z back.
    this.headMesh.rotation.y = -Math.PI / 2;
    this.headPivot.add(this.headMesh);

    if (outfit.beard) {
      const beard = shadowMesh(new THREE.SphereGeometry(B.headR * 0.62, 14, 12), mat(outfit.beard, { flatCel: this.flatCel }));
      beard.scale.set(0.95, 1.15, 0.65);
      beard.position.set(0, B.headR * 0.25, B.headR * 0.68);
      this.headPivot.add(beard);
      this.beardMesh = beard;
    }

    this._hatBaseY = B.headR * 0.92;
    this.hatGroup = buildHat3D(outfit, renderMode, B.headR, this.flatCel);
    if (this.hatGroup) {
      this.hatGroup.position.y = this._hatBaseY;
      this.headPivot.add(this.hatGroup);
    }
    this.hairGroup = (!isHairStyle(outfit.hat) && isHairStyle(outfit.hairStyle))
      ? buildHat3D({ ...outfit, hat: outfit.hairStyle, _underHat: true }, renderMode, B.headR, this.flatCel)
      : null;
    if (this.hairGroup) {
      this.hairGroup.position.y = this._hatBaseY;
      this.headPivot.add(this.hairGroup);
    }

    // Weighted plum/espresso BackSide cartoon outline shell: always ON in Mode B & Mode D (unless explicitly 'inkpass' or false),
    // or when outline=true / outline='shell' / lightStyle='ricks'. Mode D uses shellOnly on NOINK so InkPass never double-strokes!
    const useInkPassOnly = outline === 'inkpass' || outfit.outline === 'inkpass';
    const wantShell = !useInkPassOnly && outfit.outline !== false && (
      Boolean(outline) || outfit.outline === 'shell' || renderMode === 'B' || renderMode === 'D' || lightStyle === 'ricks'
    );
    const shellOnly = wantShell && (
      outline === 'shell' || outfit.outline === 'shell' || renderMode === 'B' || renderMode === 'D' || lightStyle === 'ricks'
    );
    if (wantShell) {
      // Unbroken RicksClips chin outline on headMat so torso collar never breaks the lower head contour
      applyHeadChinContour(headMat, inkCol, { rimCut: 0.44, crescent: this.flatCel ? 0.36 : 0.24 });
      // Calibrated to RicksClips3000 bold calligraphic ink contour (~5.5% of head width W = 0.55 m)
      const owScale = this.flatCel ? 0.92 : 1.0;
      // Keep head shell bottom bias balanced so no downward shoulder spikes jut out beside the neck,
      // while giving the pear-bean torso a bold heavy bottom U-outline matching RicksClips!
      attachOutlineShell(this.headMesh, 0.030 * owScale, inkCol, { botBias: 0.16 });
      attachOutlineShell(this.torsoMesh, 0.028 * owScale, inkCol, { botBias: 0.48 });
      if (this.beardMesh) attachOutlineShell(this.beardMesh, 0.020 * owScale, inkCol, { botBias: 0.20 });
      for (const grp of [this.hatGroup, this.hairGroup]) {
        if (!grp) continue;
        const meshes = [];
        grp.traverse((o) => { if (o.isMesh) meshes.push(o); });
        for (const hm of meshes) attachOutlineShell(hm, 0.021 * owScale, inkCol, { botBias: 0.22 });
      }
      if (shellOnly) {
        this.headMesh.layers.set(NOINK);
        this.torsoMesh.layers.set(NOINK);
        if (this.beardMesh) this.beardMesh.layers.set(NOINK);
        if (this.hatGroup) this.hatGroup.traverse((o) => { if (o.isMesh) o.layers.set(NOINK); });
        if (this.hairGroup) this.hairGroup.traverse((o) => { if (o.isMesh) o.layers.set(NOINK); });
      }
    }

    // Paint initial neutral face and build initial noodle tubes
    this.setFace({ expr: 'neutral' });
    this.applyState({});
  }

  setFace(opts = {}) {
    const bKey = (v) => (Array.isArray(v) ? `${Math.round((v[0] || 0) * 5)},${Math.round((v[1] || 0) * 5)}` : v == null ? '' : Math.round(v * 5));
    const effStyle = opts.faceStyle || this.defaultFaceStyle;
    const key = [
      opts.expr || 'neutral',
      opts.facing || 0,
      Math.round((opts.look || 0) * 10),
      Math.round((opts.lookY || 0) * 10),
      Math.round((opts.pupilScale ?? 1) * 10),
      Math.round((opts.mouthOpen || 0) * 10),
      bKey(opts.browL),
      bKey(opts.browR),
      opts.sweat == null ? '' : Math.round(opts.sweat),
      effStyle,
      opts.blink === true ? 2 : opts.blink ? 1 : 0,
      Math.round((opts.blush || 0) * 10),
      Math.round((opts.fakeStache || 0) * 10),
    ].join('|');
    if (key === this.faceKey) return;
    this.faceKey = key;
    paintHeadCanvas(this.headCtx, this.T, this.outfit, { ...opts, faceStyle: effStyle });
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
    const key = propSpec && propSpec.isObject3D ? propSpec.uuid : String(propSpec || '');
    const cur = isRight ? this._propKeyR : this._propKeyL;
    if (key !== cur) {
      if (arm.propObj) {
        arm.propMount.remove(arm.propObj);
        arm.propObj = null;
      }
      if (isRight) this._propKeyR = key; else this._propKeyL = key;
      if (propSpec) {
        const obj = buildProp3D(propSpec, this.renderMode);
        if (obj) {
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

  /** Apply declarative frame state to the 3D character rig. */
  applyState(st = {}) {
    const s = st.s ?? 1;
    this.root.visible = st.visible !== false;
    this.root.position.set(st.x ?? 0, (st.y ?? 0) + (st.jumpY || 0), st.z ?? 0);
    this.root.scale.setScalar(s);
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

    const shL = Math.max(-0.06, Math.min(0.12, st.shrugL ?? st.shrug ?? 0));
    const shR = Math.max(-0.06, Math.min(0.12, st.shrugR ?? st.shrug ?? 0));
    this.armL.shoulder.position.y = this._shoulderBaseY + shL;
    this.armR.shoulder.position.y = this._shoulderBaseY + shR;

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

    this.setFace({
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
