// Pure Three.js r160 PostPipeline (zero postprocessing package dependency):
//   Pass A1-A2: MSAA 4 scene colour + non-MSAA alpha-tested main depth (WebGL2-safe DepthTexture)
//   Pass A3: Half-Res View-Space SSAO (16-tap Vogel hemisphere + depth-aware bilateral blur, HDR-safe)
//   Pass B: InkPass v2 (ON in Mode A & D, OFF in Mode B)
//   Pass C: 2-pass Thin-Lens DOF (pre 16-tap + main 64-tap Vogel disc + 32-tap near-field gather)
//   Pass D: Resolution-independent HDR Mipmap Bloom (base height locked to 960 -> 540x960 @ 9:16)
//   Pass E: GLSL Khronos PBR-Neutral (Mode A/D) or ACES Filmic (Mode B) + 7-knot Grade + Flash + sRGB
import * as THREE from './lib/three.module.js';
import { InkPass } from './ink.js';

// ---------------- 7-knot Grade presets & tangents ----------------
const E_CB = [0.0, -0.18733, 1.8556];
const E_CR = [1.5748, -0.46813, 0.0];
export const tintRGB = (cb, cr) =>
  new THREE.Vector3(cb * E_CB[0] + cr * E_CR[0], cb * E_CB[1] + cr * E_CR[1], cb * E_CB[2] + cr * E_CR[2]);

export const KX = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
export function monoTangents(ky) {
  const n = KX.length, h = [], d = [], m = new Array(n).fill(0);
  for (let k = 0; k < n - 1; k++) { h.push(KX[k + 1] - KX[k]); d.push((ky[k + 1] - ky[k]) / h[k]); }
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] * d[k] <= 0) { m[k] = 0; continue; }
    const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1];
    m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  }
  return m;
}

export const GRADE_DAY = {
  ky: [0, 0.1, 0.28, 0.6, 0.835, 0.945, 1],
  sat: [1.0, 1.05, 1.0],
  tintS: [0.01, 0.002], tintM: [0, 0], tintH: [0.006, 0],
  vig: [0.12, 0.45],
};
export const GRADE_GOLDEN = {
  ky: [0, 0.09, 0.245, 0.54, 0.8, 0.93, 1],
  sat: [1.0, 1.12, 1.15],
  tintS: [0.02, 0.002], tintM: [0, 0], tintH: [-0.012, 0.006],
  vig: [0.2, 0.4],
};
export const GRADE_NIGHT = {
  ky: [0, 0.085, 0.23, 0.5, 0.78, 0.92, 1],
  sat: [0.92, 0.96, 1.0],
  tintS: [0.018, -0.004], tintM: [0.008, -0.002], tintH: [0.004, 0],
  vig: [0.28, 0.38],
};
export const GRADES = { day: GRADE_DAY, golden: GRADE_GOLDEN, night: GRADE_NIGHT };

export const GRADES_BRIGHT = {
  day: {
    ky: [0, 0.09, 0.25, 0.52, 0.78, 0.925, 1],
    sat: [1.06, 1.16, 1.04],
    tintS: [0.008, 0.001], tintM: [0, 0], tintH: [0.003, 0],
    vig: [0.09, 0.50],
  },
  golden: {
    ky: [0, 0.085, 0.235, 0.50, 0.77, 0.92, 1],
    sat: [1.05, 1.16, 1.14],
    tintS: [0.015, 0.002], tintM: [0, 0], tintH: [-0.010, 0.005],
    vig: [0.14, 0.46],
  },
  night: {
    ky: [0, 0.075, 0.21, 0.46, 0.74, 0.90, 1],
    sat: [0.98, 1.06, 1.04],
    tintS: [0.016, -0.003], tintM: [0.005, 0], tintH: [0.003, 0],
    vig: [0.20, 0.44],
  },
};

export const GRADES_RICKS = {
  day: {
    ky: [0, 0.095, 0.265, 0.56, 0.81, 0.935, 1],
    sat: [1.04, 1.12, 1.04],
    tintS: [0.008, 0.002], tintM: [0, 0], tintH: [0.004, 0],
    vig: [0.08, 0.50],
  },
  golden: {
    ky: [0, 0.088, 0.24, 0.52, 0.79, 0.925, 1],
    sat: [1.04, 1.14, 1.14],
    tintS: [0.018, 0.002], tintM: [0, 0], tintH: [-0.011, 0.006],
    vig: [0.16, 0.44],
  },
  night: {
    ky: [0, 0.08, 0.22, 0.48, 0.76, 0.91, 1],
    sat: [0.96, 1.04, 1.04],
    tintS: [0.018, -0.004], tintM: [0.006, -0.001], tintH: [0.004, 0],
    vig: [0.22, 0.42],
  },
};

export const GRADES_PAINTERLY = {
  day: {
    ky: [0, 0.095, 0.26, 0.54, 0.80, 0.93, 1],
    sat: [1.05, 1.12, 1.04],
    tintS: [0.008, 0.002], tintM: [0, 0], tintH: [0.003, 0],
    vig: [0.09, 0.50],
  },
  golden: {
    ky: [0, 0.09, 0.25, 0.53, 0.79, 0.925, 1],
    sat: [1.04, 1.14, 1.10],
    tintS: [0.014, 0.002], tintM: [0, 0], tintH: [-0.008, 0.004],
    vig: [0.13, 0.46],
  },
  night: {
    ky: [0, 0.08, 0.225, 0.49, 0.77, 0.915, 1],
    sat: [0.98, 1.06, 1.04],
    tintS: [0.016, -0.003], tintM: [0.005, 0], tintH: [0.003, 0],
    vig: [0.18, 0.44],
  },
};

const gradeBankFor = (lightStyle) => (
  lightStyle === 'painterly' ? GRADES_PAINTERLY
    : lightStyle === 'ricks' ? GRADES_RICKS
      : lightStyle === 'classic' ? GRADES
        : GRADES_BRIGHT
);

/** Linearly interpolate two 7-knot grade presets for smooth within-shot mood shifts. */
export function lerpGradePreset(from, to, t, lightStyle = 'bright') {
  const bank = gradeBankFor(lightStyle);
  const a = bank[from] || bank.day;
  const b = bank[to] || bank.day;
  const u = Math.max(0, Math.min(1, t));
  const mix = (va, vb) => va.map((x, i) => x + (vb[i] - x) * u);
  return {
    ky: mix(a.ky, b.ky),
    sat: mix(a.sat, b.sat),
    tintS: mix(a.tintS, b.tintS),
    tintM: mix(a.tintM, b.tintM),
    tintH: mix(a.tintH, b.tintH),
    vig: mix(a.vig, b.vig),
  };
}

// ---------------- Shaders ----------------
const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DEPTH_VERT = /* glsl */ `
#include <common>
uniform mat3 cutUv;
varying vec2 vCut;
void main() {
  vCut = (cutUv * vec3(uv, 1.0)).xy;
  #include <begin_vertex>
  #include <project_vertex>
}`;
const DEPTH_FRAG = /* glsl */ `
uniform sampler2D tCut;
uniform float cut;
varying vec2 vCut;
void main() {
  if (cut > 0.0 && texture2D(tCut, vCut).a < cut) discard;
  gl_FragColor = vec4(1.0);
}`;

const makeDofFrag = (taps, spread, nearTaps, rot) => /* glsl */ `
#include <packing>
uniform sampler2D tSrc;
uniform sampler2D tDepth;
uniform vec2 res;
uniform vec2 texel;
uniform float cNear;
uniform float cFar;
uniform float focus;
uniform float cInf;
uniform float nearScale;
uniform float maxCoC;
varying vec2 vUv;
#define GOLDEN 2.39996323
#define TAPS ${taps}
#define SPREAD ${spread.toFixed(4)}
#define NEAR_TAPS ${nearTaps}
#define ROT ${rot.toFixed(4)}

float distAt(vec2 uv) {
  float raw = texture2D(tDepth, uv).x;
  if (raw >= 0.99999) return cFar;
  return -perspectiveDepthToViewZ(raw, cNear, cFar);
}
float cocAt(float d, float s) {
  float c = cInf * s * (1.0 - focus / max(d, 1e-3));
  if (c < 0.0) c *= nearScale;
  return clamp(c, -maxCoC * s, maxCoC * s);
}

void main() {
  vec4 inputColor = texture2D(tSrc, vUv);
  if (cInf < 0.25) { gl_FragColor = inputColor; return; }
  float s = res.y / 1920.0;
  float d0 = distAt(vUv);
  float r0 = abs(cocAt(d0, s));
  float R = r0 * SPREAD;
  vec3 acc = inputColor.rgb; float wsum = 1.0;
  if (R > 0.5) {
    for (int i = 0; i < TAPS; i++) {
      float rr = sqrt((float(i) + 0.5) / float(TAPS)) * R;
      float a = float(i) * GOLDEN + ROT;
      vec2 suv = vUv + vec2(cos(a), sin(a)) * rr * texel;
      float ds = distAt(suv);
      float rs = abs(cocAt(ds, s)) * SPREAD;
      if (ds > d0) rs = min(rs, R);
      float w = clamp(rs - rr + 0.5, 0.0, 1.0);
      acc += texture2D(tSrc, suv).rgb * w;
      wsum += w;
    }
  }
  vec3 col = acc / wsum;
#if NEAR_TAPS > 0
  float M = maxCoC * s;
  vec3 fg = vec3(0.0); float fw = 0.0, cov = 0.0;
  for (int i = 0; i < NEAR_TAPS; i++) {
    float rr = sqrt((float(i) + 0.5) / float(NEAR_TAPS)) * M;
    if (rr <= R) continue;
    float a = float(i) * GOLDEN + 1.0;
    vec2 suv = vUv + vec2(cos(a), sin(a)) * rr * texel;
    float ds = distAt(suv);
    if (ds >= d0 * 0.97) continue;
    float rs = abs(cocAt(ds, s));
    float w = clamp(rs - rr + 0.5, 0.0, 1.0);
    fg += texture2D(tSrc, suv).rgb * w;
    fw += w;
    cov += w * (M * M) / max(rs * rs, 1.0);
  }
  if (fw > 0.0) col = mix(col, fg / fw, clamp(cov / float(NEAR_TAPS), 0.0, 1.0));
#endif
  gl_FragColor = vec4(col, inputColor.a);
}`;

const BLOOM_PREFILTER_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform float threshold;
uniform float smoothing;
varying vec2 vUv;
void main() {
  vec3 c = max(texture2D(tSrc, vUv).rgb, vec3(0.0));
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(threshold, threshold + smoothing, lum);
  gl_FragColor = vec4(c * k, 1.0);
}`;

const BLOOM_DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec2 d = texel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + vec2(-d.x, -d.y)).rgb;
  c += texture2D(tSrc, vUv + vec2( d.x, -d.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(-d.x,  d.y)).rgb;
  c += texture2D(tSrc, vUv + vec2( d.x,  d.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(-d.x * 2.0, 0.0)).rgb * 0.5;
  c += texture2D(tSrc, vUv + vec2( d.x * 2.0, 0.0)).rgb * 0.5;
  c += texture2D(tSrc, vUv + vec2(0.0, -d.y * 2.0)).rgb * 0.5;
  c += texture2D(tSrc, vUv + vec2(0.0,  d.y * 2.0)).rgb * 0.5;
  gl_FragColor = vec4(c / 10.0, 1.0);
}`;

const BLOOM_UP_FRAG = /* glsl */ `
uniform sampler2D tLow;
uniform sampler2D tHigh;
uniform vec2 texel;
uniform float radius;
varying vec2 vUv;
void main() {
  vec2 d = texel * radius;
  vec3 low = (
    texture2D(tLow, vUv).rgb * 4.0
    + (texture2D(tLow, vUv + vec2(d.x, 0.0)).rgb + texture2D(tLow, vUv - vec2(d.x, 0.0)).rgb
     + texture2D(tLow, vUv + vec2(0.0, d.y)).rgb + texture2D(tLow, vUv - vec2(0.0, d.y)).rgb) * 2.0
    + texture2D(tLow, vUv + vec2( d.x,  d.y)).rgb + texture2D(tLow, vUv + vec2(-d.x,  d.y)).rgb
    + texture2D(tLow, vUv + vec2( d.x, -d.y)).rgb + texture2D(tLow, vUv + vec2(-d.x, -d.y)).rgb
  ) / 16.0;
  vec3 high = texture2D(tHigh, vUv).rgb;
  gl_FragColor = vec4(high + low * 0.65, 1.0);
}`;

const FINAL_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tBloom;
uniform float uBloomI;
uniform int uToneMode;      // 0 = Khronos PBR-Neutral (Mode A/D), 1 = ACES Filmic (Mode B)
uniform float gradeKy[7];
uniform float gradeKm[7];
uniform vec3 gradeSat;
uniform vec3 gradeTintS;
uniform vec3 gradeTintM;
uniform vec3 gradeTintH;
uniform vec2 gradeVig;
uniform float gradeAmount;
uniform float uSatMul;
uniform float uFlash;
uniform float uLensK;
uniform vec2 uRes;
uniform vec4 uShockwave;    // [cx, cy, radius, strength]
varying vec2 vUv;

vec3 toneNeutral(vec3 c) {
  c = max(c, vec3(0.0));
  float x = min(c.r, min(c.g, c.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  const float S = 0.76;
  if (peak < S) return c;
  float d = 1.0 - S;
  float np = 1.0 - (d * d) / (peak + d - S);
  float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c * (np / peak), vec3(np), g);
}

vec3 toneACES(vec3 c) {
  c = max(c, vec3(0.0));
  const mat3 ACESIn = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACESOut = mat3(
    1.60475, -0.10208, -0.00327,
    -0.53108, 1.10813, -0.07276,
    -0.07367, -0.00605, 1.07602
  );
  vec3 v = ACESIn * (c / 0.6);
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(ACESOut * (a / b), 0.0, 1.0);
}

vec3 gradeEncode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float gradeHermite(float v, float x0, float x1, float y0, float y1, float m0, float m1) {
  float h = x1 - x0, t = (v - x0) / h, t2 = t * t, t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * y0 + (t3 - 2.0 * t2 + t) * h * m0 + (-2.0 * t3 + 3.0 * t2) * y1 + (t3 - t2) * h * m1;
}

float gradeCurve(float v) {
  v = clamp(v, 0.0, 1.0);
  if (v < 0.1)  return gradeHermite(v, 0.0, 0.1, gradeKy[0], gradeKy[1], gradeKm[0], gradeKm[1]);
  if (v < 0.25) return gradeHermite(v, 0.1, 0.25, gradeKy[1], gradeKy[2], gradeKm[1], gradeKm[2]);
  if (v < 0.5)  return gradeHermite(v, 0.25, 0.5, gradeKy[2], gradeKy[3], gradeKm[2], gradeKm[3]);
  if (v < 0.75) return gradeHermite(v, 0.5, 0.75, gradeKy[3], gradeKy[4], gradeKm[3], gradeKm[4]);
  if (v < 0.9)  return gradeHermite(v, 0.75, 0.9, gradeKy[4], gradeKy[5], gradeKm[4], gradeKm[5]);
  return gradeHermite(v, 0.9, 1.0, gradeKy[5], gradeKy[6], gradeKm[5], gradeKm[6]);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  if (abs(uLensK) > 0.001) {
    vec2 cc = vUv - 0.5;
    cc.x *= aspect;
    float r2 = dot(cc, cc);
    vec2 dd = cc * (1.0 + uLensK * r2) / (1.0 + uLensK * 0.32);
    dd.x /= aspect;
    uv = clamp(dd + 0.5, vec2(0.001), vec2(0.999));
  }
  vec3 hdr;
  if (uShockwave.w > 0.001) {
    vec2 q = vUv - uShockwave.xy;
    q.x *= aspect;
    float rr = length(q);
    float band = exp(-pow((rr - uShockwave.z) / 0.045, 2.0));
    vec2 dir = q / max(rr, 1e-4);
    dir.x /= aspect;
    vec2 off = dir * uShockwave.w * band;
    vec2 uvR = clamp(uv - off * 1.5, vec2(0.001), vec2(0.999));
    vec2 uvG = clamp(uv - off,       vec2(0.001), vec2(0.999));
    vec2 uvB = clamp(uv - off * 0.7, vec2(0.001), vec2(0.999));
    hdr = vec3(
      texture2D(tSrc, uvR).r + texture2D(tBloom, uvR).r * uBloomI,
      texture2D(tSrc, uvG).g + texture2D(tBloom, uvG).g * uBloomI,
      texture2D(tSrc, uvB).b + texture2D(tBloom, uvB).b * uBloomI
    );
  } else {
    hdr = texture2D(tSrc, uv).rgb + texture2D(tBloom, uv).rgb * uBloomI;
  }
  vec3 mapped = uToneMode == 1 ? toneACES(hdr) : toneNeutral(hdr);
  vec3 src = gradeEncode(mapped);
  vec3 c = vec3(gradeCurve(src.r), gradeCurve(src.g), gradeCurve(src.b));
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float y = dot(c, W);
  float wS = 1.0 - smoothstep(0.0, 0.55, y);
  float wH = smoothstep(0.45, 1.0, y);
  float wM = 1.0 - wS - wH;
  float s = gradeSat.y + (gradeSat.x - gradeSat.y) * wS + (gradeSat.z - gradeSat.y) * wH;
  c = vec3(y) + s * (c - vec3(y));
  c += wS * gradeTintS + wM * gradeTintM + wH * gradeTintH;
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p) * 0.70710678;
  c *= 1.0 - gradeVig.x * smoothstep(gradeVig.y, 1.0, r);
  c = clamp(mix(src, clamp(c, 0.0, 1.0), gradeAmount), 0.0, 1.0);
  float yOut = dot(c, W);
  c = clamp(mix(vec3(yOut), c, uSatMul), 0.0, 1.0);
  c = mix(c, vec3(1.0), clamp(uFlash, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
}`;

const XFADE_FRAG = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform float alpha;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, clamp(alpha, 0.0, 1.0)), 1.0);
}`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D tSrc;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }`;

const MBLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tDepth;
uniform mat4 uInvViewProj;
uniform mat4 uPrevViewProj;
uniform float uStrength;
uniform float uMaxBlur;
uniform float uThreshold;
varying vec2 vUv;

void main() {
  vec4 base = texture2D(tSrc, vUv);
  float rawDepth = texture2D(tDepth, vUv).x;
  float d = rawDepth >= 0.99999 ? 0.9995 : rawDepth;
  vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 worldPos = uInvViewProj * ndc;
  float wSafe = abs(worldPos.w) < 1e-5 ? 1e-5 : worldPos.w;
  worldPos /= wSafe;
  vec4 prevClip = uPrevViewProj * worldPos;
  float valid = step(0.001, prevClip.w) * step(0.001, uStrength);
  vec2 prevUv = (prevClip.xy / max(prevClip.w, 0.001)) * 0.5 + 0.5;
  vec2 vel = (vUv - prevUv) * uStrength * valid;
  float speed = length(vel);
  float eff = clamp(speed - uThreshold, 0.0, uMaxBlur);
  vec2 dir = (vel / max(speed, 1e-5)) * eff;
  const int SAMPLES = 15;
  float jitter = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / float(SAMPLES);
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) / float(SAMPLES - 1) - 0.5) + jitter;
    vec2 suv = clamp(vUv + dir * t, vec2(0.001), vec2(0.999));
    float w = 1.0 - abs(t) * 0.65;
    acc += texture2D(tSrc, suv).rgb * w;
    wsum += w;
  }
  vec3 blurred = acc / max(wsum, 1e-5);
  gl_FragColor = vec4(mix(base.rgb, blurred, step(1e-5, eff)), base.a);
}`;

const SSAO_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tDepth;
uniform vec2 texel;
uniform vec2 depthTexel;
uniform float aspectInv;
uniform float cNear;
uniform float cFar;
uniform float p00;
uniform float p11;
uniform float aoRadius;
uniform float aoBias;
varying vec2 vUv;

float distAt(vec2 uv) {
  float raw = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).x;
  if (raw >= 0.99999) return cFar;
  return -perspectiveDepthToViewZ(raw, cNear, cFar);
}
vec3 viewPos(vec2 uv, float d) {
  vec2 n = uv * 2.0 - 1.0;
  return vec3(n.x * d / p00, n.y * d / p11, -d);
}

void main() {
  float d0 = distAt(vUv);
  float inRange = step(d0, min(cFar * 0.95, 85.0));
  vec3 P0 = viewPos(vUv, min(d0, 85.0));

  // Halo-free normal reconstruction using min-difference depth neighbors (branchless for zero D3D11 X3595 warnings)
  vec2 dx = vec2(depthTexel.x * 2.0, 0.0);
  vec2 dy = vec2(0.0, depthTexel.y * 2.0);
  float zL = distAt(vUv - dx), zR = distAt(vUv + dx);
  float zD = distAt(vUv - dy), zU = distAt(vUv + dy);
  vec3 dPdx = abs(zR - d0) < abs(zL - d0) ? (viewPos(vUv + dx, zR) - P0) : (P0 - viewPos(vUv - dx, zL));
  vec3 dPdy = abs(zU - d0) < abs(zD - d0) ? (viewPos(vUv + dy, zU) - P0) : (P0 - viewPos(vUv - dy, zD));
  vec3 Nraw = cross(dPdx, dPdy);
  float nLen = length(Nraw);
  vec3 N0 = nLen > 1e-5 ? (Nraw / nLen) : vec3(0.0, 0.0, 1.0);
  N0 *= (dot(N0, -P0) < 0.0 ? -1.0 : 1.0);

  float rScreen = clamp((aoRadius * p11) / max(d0, 0.25) * 0.5, texel.y * 2.0, 0.085);
  float rot = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < 16; i++) {
    float frac = (float(i) + 0.5) / 16.0;
    float rr = sqrt(frac) * rScreen;
    float ang = float(i) * 2.39996323 + rot;
    vec2 suv = vUv + vec2(cos(ang) * aspectInv, sin(ang)) * rr;
    float ds = distAt(suv);
    float valid = step(ds, cFar * 0.95);
    vec3 diff = viewPos(suv, ds) - P0;
    float len = length(diff) + 1e-5;
    float nd = max(0.0, dot(N0, diff / len) - aoBias);
    float atten = 1.0 - smoothstep(aoRadius * 0.15, aoRadius * 1.55, len);
    occ += nd * atten * valid;
  }
  float ao = 1.0 - clamp((occ / 16.0) * 3.8, 0.0, 0.94);
  ao = mix(ao, 1.0, smoothstep(32.0, 82.0, d0));
  ao = mix(1.0, ao, inRange * step(1e-5, nLen));
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}`;

const SSAO_BLUR_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tAo;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float cNear;
uniform float cFar;
varying vec2 vUv;

float distAt(vec2 uv) {
  float raw = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).x;
  if (raw >= 0.99999) return cFar;
  return -perspectiveDepthToViewZ(raw, cNear, cFar);
}

void main() {
  float d0 = distAt(vUv);
  float inRange = step(d0, cFar * 0.95);
  float acc = 0.0, wsum = 0.0;
  float edgeK = max(0.045 * d0, 0.025);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 suv = vUv + vec2(float(x), float(y)) * texel;
      float ds = distAt(suv);
      float spatial = exp(-float(x * x + y * y) * 0.18);
      float depthW = exp(-abs(ds - d0) / edgeK);
      float w = spatial * depthW;
      acc += texture2D(tAo, suv).r * w;
      wsum += w;
    }
  }
  float ao = mix(1.0, acc / max(wsum, 1e-4), inRange);
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}`;

const SSAO_APPLY_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tAo;
uniform float aoStrength;
uniform vec3 aoTint;
varying vec2 vUv;
void main() {
  vec4 src = texture2D(tSrc, vUv);
  float ao = texture2D(tAo, vUv).r;
  float lum = dot(max(src.rgb, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
  // Protect HDR emissives (lanterns, glowing windows, sun disc) while allowing SSAO on bright sunlit walls
  float emGuard = 1.0 - smoothstep(2.0, 3.6, lum);
  float occ = clamp((1.0 - ao) * aoStrength * emGuard, 0.0, 0.88);
  vec3 col = mix(src.rgb, src.rgb * aoTint, occ);
  gl_FragColor = vec4(col, src.a);
}`;

const BLOOM_LEVELS = 6;

export class PostPipeline {
  constructor(renderer, scene, camera, { width, height, mode = 'A', inkOptions = {} } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.mode = mode;
    this.width = width;
    this.height = height;
    this._lightKey = '';

    const fs = (fragmentShader, uniforms) =>
      new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

    // Main targets
    this.rtColor = new THREE.WebGLRenderTarget(width, height, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
    this.rtMainDepth = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      samples: 0,
      depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
    });
    this.rtInk = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtMBlur = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtAoRaw = new THREE.WebGLRenderTarget(Math.max(1, width >> 1), Math.max(1, height >> 1), { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rtAoBlur = new THREE.WebGLRenderTarget(Math.max(1, width >> 1), Math.max(1, height >> 1), { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rtAoOut = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtDofPre = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtDofMain = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtXfadeA = null;
    this.rtXfadeB = null;

    this.ink = new InkPass(scene, camera, inkOptions);

    // Lightweight non-MSAA depth override material honoring alphaTest cutouts (cards + world cutouts).
    this.depthOverrideMat = new THREE.ShaderMaterial({
      vertexShader: DEPTH_VERT,
      fragmentShader: DEPTH_FRAG,
      side: THREE.DoubleSide,
      colorWrite: false,
      uniforms: { tCut: { value: null }, cut: { value: 0 }, cutUv: { value: new THREE.Matrix3() } },
    });
    this.depthOverrideMat.onBeforeRender = (_r, _s, _c, _g, object, group) => {
      const u = this.depthOverrideMat.uniforms;
      const cdm = object.customDepthMaterial;
      let map = null, cut = 0;
      if (cdm && cdm.map) {
        map = cdm.map;
        cut = cdm.alphaTest || 0.5;
      } else {
        const mat = object.material;
        const gi = group?.materialIndex ?? 0;
        const src = Array.isArray(mat) ? mat[gi] : mat;
        if (src && src.alphaTest > 0 && src.map) {
          map = src.map;
          cut = src.alphaTest;
        }
      }
      u.tCut.value = map;
      u.cut.value = map ? cut : 0;
      if (map) {
        map.updateMatrix();
        u.cutUv.value.copy(map.matrix);
      }
      this.depthOverrideMat.uniformsNeedUpdate = true;
    };

    // 2-pass thin-lens DOF
    const dofUniforms = () => ({
      tSrc: { value: null },
      tDepth: { value: this.rtMainDepth.depthTexture },
      res: { value: new THREE.Vector2(width, height) },
      texel: { value: new THREE.Vector2(1 / width, 1 / height) },
      cNear: { value: 0.08 },
      cFar: { value: 1500 },
      focus: { value: 10 },
      cInf: { value: 0 },
      nearScale: { value: 1.2 },
      maxCoC: { value: 24 },
    });
    this.dofPreMat = fs(makeDofFrag(16, 0.287, 0, 0.61), dofUniforms());
    this.dofMainMat = fs(makeDofFrag(64, 0.958, 32, 0.0), dofUniforms());

    // HDR Mipmap Bloom chain (base locked to height 960 -> 540x960 @ 9:16)
    this.bloomDown = [];
    this.bloomUp = [];
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      this.bloomDown.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
      this.bloomUp.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    }
    this.bloomPreMat = fs(BLOOM_PREFILTER_FRAG, { tSrc: { value: null }, threshold: { value: 1.0 }, smoothing: { value: 0.2 } });
    this.bloomDownMat = fs(BLOOM_DOWN_FRAG, { tSrc: { value: null }, texel: { value: new THREE.Vector2(1, 1) } });
    this.bloomUpMat = fs(BLOOM_UP_FRAG, { tLow: { value: null }, tHigh: { value: null }, texel: { value: new THREE.Vector2(1, 1) }, radius: { value: 1.6 } });

    // Final composite (ToneMap + 7-knot Grade + Flash)
    this.finalMat = fs(FINAL_FRAG, {
      tSrc: { value: null },
      tBloom: { value: this.bloomUp[0].texture },
      uBloomI: { value: 0.5 },
      uToneMode: { value: mode === 'B' ? 1 : 0 },
      gradeKy: { value: GRADE_DAY.ky.slice() },
      gradeKm: { value: monoTangents(GRADE_DAY.ky) },
      gradeSat: { value: new THREE.Vector3(...GRADE_DAY.sat) },
      gradeTintS: { value: tintRGB(...GRADE_DAY.tintS) },
      gradeTintM: { value: tintRGB(...GRADE_DAY.tintM) },
      gradeTintH: { value: tintRGB(...GRADE_DAY.tintH) },
      gradeVig: { value: new THREE.Vector2(...GRADE_DAY.vig) },
      gradeAmount: { value: mode === 'D' ? 0.85 : mode === 'B' ? 0.0 : 1.0 },
      uSatMul: { value: 1.0 },
      uFlash: { value: 0 },
      uLensK: { value: 0 },
      uRes: { value: new THREE.Vector2(width, height) },
      uShockwave: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
    });

    this.xfadeMat = fs(XFADE_FRAG, { tA: { value: null }, tB: { value: null }, alpha: { value: 0 } });
    this.copyMat = fs(COPY_FRAG, { tSrc: { value: null } });
    this.mblurMat = fs(MBLUR_FRAG, {
      tSrc: { value: null },
      tDepth: { value: this.rtMainDepth.depthTexture },
      uInvViewProj: { value: new THREE.Matrix4() },
      uPrevViewProj: { value: new THREE.Matrix4() },
      uStrength: { value: 1.0 },
      uMaxBlur: { value: 0.085 },
      uThreshold: { value: 0.0065 },
    });

    // Half-res SSAO + bilateral blur + HDR-safe tinted composite
    this.ssaoMat = fs(SSAO_FRAG, {
      tDepth: { value: this.rtMainDepth.depthTexture },
      texel: { value: new THREE.Vector2(2 / width, 2 / height) },
      depthTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
      aspectInv: { value: height / Math.max(1, width) },
      cNear: { value: 0.08 },
      cFar: { value: 1500 },
      p00: { value: 1 },
      p11: { value: 1 },
      aoRadius: { value: 0.72 },
      aoBias: { value: 0.06 },
    });
    this.ssaoBlurMat = fs(SSAO_BLUR_FRAG, {
      tAo: { value: this.rtAoRaw.texture },
      tDepth: { value: this.rtMainDepth.depthTexture },
      texel: { value: new THREE.Vector2(2 / width, 2 / height) },
      cNear: { value: 0.08 },
      cFar: { value: 1500 },
    });
    this.ssaoApplyMat = fs(SSAO_APPLY_FRAG, {
      tSrc: { value: null },
      tAo: { value: this.rtAoBlur.texture },
      aoStrength: { value: 0.45 },
      aoTint: { value: new THREE.Vector3(0.24, 0.22, 0.34) },
    });

    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);

    this.setSize(width, height);
  }

  setMode(mode) {
    this.mode = mode;
    this.finalMat.uniforms.uToneMode.value = mode === 'B' ? 1 : 0;
  }

  setGrade(lightMode, lightStyle = 'bright', gradeMix = null) {
    const bank = gradeBankFor(lightStyle);
    let p, cacheKey;
    if (gradeMix && gradeMix.from && gradeMix.to) {
      const t = Math.max(0, Math.min(1, gradeMix.t ?? 0));
      cacheKey = `${lightStyle}:${gradeMix.from}>${gradeMix.to}:${t.toFixed(4)}`;
      if (cacheKey === this._lightKey) return;
      p = lerpGradePreset(gradeMix.from, gradeMix.to, t, lightStyle);
    } else {
      const key = bank[lightMode] ? lightMode : 'day';
      cacheKey = `${lightStyle}:${key}`;
      if (cacheKey === this._lightKey) return;
      p = bank[key];
    }
    this._lightKey = cacheKey;
    const u = this.finalMat.uniforms;
    u.gradeKy.value = p.ky.slice();
    u.gradeKm.value = monoTangents(p.ky);
    u.gradeSat.value.set(...p.sat);
    u.gradeTintS.value = tintRGB(...p.tintS);
    u.gradeTintM.value = tintRGB(...p.tintM);
    u.gradeTintH.value = tintRGB(...p.tintH);
    u.gradeVig.value.set(...p.vig);
  }

  setSize(w, h) {
    this.width = w;
    this.height = h;
    this.rtColor.setSize(w, h);
    this.rtMainDepth.setSize(w, h);
    this.rtInk.setSize(w, h);
    this.rtMBlur.setSize(w, h);
    const aw = Math.max(1, Math.round(w / 2)), ah = Math.max(1, Math.round(h / 2));
    this.rtAoRaw.setSize(aw, ah);
    this.rtAoBlur.setSize(aw, ah);
    this.rtAoOut.setSize(w, h);
    this.ssaoMat.uniforms.texel.value.set(1 / aw, 1 / ah);
    this.ssaoMat.uniforms.depthTexel.value.set(1 / w, 1 / h);
    this.ssaoMat.uniforms.aspectInv.value = h / Math.max(1, w);
    this.ssaoBlurMat.uniforms.texel.value.set(1 / aw, 1 / ah);
    this.rtDofPre.setSize(w, h);
    this.rtDofMain.setSize(w, h);
    if (this.rtXfadeA) this.rtXfadeA.setSize(w, h);
    if (this.rtXfadeB) this.rtXfadeB.setSize(w, h);
    this.ink.setSize(w, h);
    for (const m of [this.dofPreMat, this.dofMainMat]) {
      m.uniforms.res.value.set(w, h);
      m.uniforms.texel.value.set(1 / w, 1 / h);
    }
    this.finalMat.uniforms.uRes.value.set(w, h);
    // Lock bloom level-0 height to 960 (540x960 @ 9:16) so glow radius is identical at 0.5x, 1x, and 2K.
    let bw = Math.max(1, Math.round((960 * w) / Math.max(1, h)));
    let bh = 960;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      this.bloomDown[i].setSize(bw, bh);
      this.bloomUp[i].setSize(bw, bh);
      bw = Math.max(1, Math.floor(bw / 2));
      bh = Math.max(1, Math.floor(bh / 2));
    }
  }

  _renderMainDepth() {
    const { renderer, scene, camera } = this;
    const fog = scene.fog, bg = scene.background, ov = scene.overrideMaterial;
    const sm = renderer.shadowMap.enabled, sa = renderer.shadowMap.autoUpdate;
    const hidden = [];
    scene.traverse((o) => {
      if (!o.visible || !(o.isMesh || o.isSprite)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const noDepth = o.userData.depthSkip || o.userData.sky || mats.every((m) => m && m.depthWrite === false);
      if (noDepth) { o.visible = false; hidden.push(o); }
    });
    scene.fog = null;
    scene.background = null;
    scene.overrideMaterial = this.depthOverrideMat;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rtMainDepth);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    for (const o of hidden) o.visible = true;
    scene.fog = fog;
    scene.background = bg;
    scene.overrideMaterial = ov;
    renderer.shadowMap.enabled = sm;
    renderer.shadowMap.autoUpdate = sa;
  }

  _runBloom(srcTex) {
    const { renderer } = this;
    this.bloomPreMat.uniforms.tSrc.value = srcTex;
    this.quad.material = this.bloomPreMat;
    renderer.setRenderTarget(this.bloomDown[0]);
    renderer.render(this.fsScene, this.fsCam);

    this.quad.material = this.bloomDownMat;
    for (let i = 0; i < BLOOM_LEVELS - 1; i++) {
      const prev = this.bloomDown[i], next = this.bloomDown[i + 1];
      this.bloomDownMat.uniforms.tSrc.value = prev.texture;
      this.bloomDownMat.uniforms.texel.value.set(1 / prev.width, 1 / prev.height);
      renderer.setRenderTarget(next);
      renderer.render(this.fsScene, this.fsCam);
    }

    // Bottom level feeds upsample chain
    this.copyMat.uniforms.tSrc.value = this.bloomDown[BLOOM_LEVELS - 1].texture;
    this.quad.material = this.copyMat;
    renderer.setRenderTarget(this.bloomUp[BLOOM_LEVELS - 1]);
    renderer.render(this.fsScene, this.fsCam);

    this.quad.material = this.bloomUpMat;
    for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
      const low = this.bloomUp[i + 1], high = this.bloomDown[i], dst = this.bloomUp[i];
      this.bloomUpMat.uniforms.tLow.value = low.texture;
      this.bloomUpMat.uniforms.tHigh.value = high.texture;
      this.bloomUpMat.uniforms.texel.value.set(1 / low.width, 1 / low.height);
      renderer.setRenderTarget(dst);
      renderer.render(this.fsScene, this.fsCam);
    }
  }

  render({
    lightMode = 'day',
    lightStyle = 'bright',
    gradeMix = null,
    satMul = 1.0,
    dof = { focus: 10, cInf: 0, near: 1.2 },
    motionBlur = null,
    flash = 0,
    gradeAmount,
    bloomIntensity = 0.5,
    aoStrength,
    aoRadius = 0.72,
    aoTint = [0.24, 0.22, 0.34],
    lensK = 0,
    shockwave = null,
    debug = 0,
    outputTarget = null,
  } = {}) {
    const { renderer, scene, camera } = this;

    // Pass A1: MSAA 4 colour
    renderer.setRenderTarget(this.rtColor);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    // Pass A2: Non-MSAA alpha-tested main depth (shared by SSAO, InkPass & LensBlur)
    this._renderMainDepth();

    // Pass A3: Half-Res Edge-Aware Bilateral SSAO (works in Mode A, D & B; skipped when aoStrength <= 0)
    let curTex = this.rtColor.texture;
    const effAo = aoStrength ?? (this.mode === 'A' ? 0.32 : 0.48);
    if (effAo > 0.001 && debug === 0) {
      const e = camera.projectionMatrix.elements;
      const su = this.ssaoMat.uniforms;
      su.cNear.value = camera.near;
      su.cFar.value = camera.far;
      su.p00.value = e[0];
      su.p11.value = e[5];
      su.aoRadius.value = aoRadius;
      this.quad.material = this.ssaoMat;
      renderer.setRenderTarget(this.rtAoRaw);
      renderer.render(this.fsScene, this.fsCam);

      const bu = this.ssaoBlurMat.uniforms;
      bu.cNear.value = camera.near;
      bu.cFar.value = camera.far;
      this.quad.material = this.ssaoBlurMat;
      renderer.setRenderTarget(this.rtAoBlur);
      renderer.render(this.fsScene, this.fsCam);

      const au = this.ssaoApplyMat.uniforms;
      au.tSrc.value = curTex;
      au.aoStrength.value = effAo;
      au.aoTint.value.set(aoTint[0], aoTint[1], aoTint[2]);
      this.quad.material = this.ssaoApplyMat;
      renderer.setRenderTarget(this.rtAoOut);
      renderer.render(this.fsScene, this.fsCam);
      curTex = this.rtAoOut.texture;
    }

    // Pass B: InkPass v2 (ON for Mode A & D, OFF for Mode B unless debug requested)
    const useInk = this.mode !== 'B' || debug > 0;
    if (useInk) {
      this.ink.debug = debug;
      this.ink.render(renderer, curTex, this.rtMainDepth.depthTexture, this.rtInk);
      curTex = this.rtInk.texture;
      if (debug > 0) {
        this.copyMat.uniforms.tSrc.value = curTex;
        this.quad.material = this.copyMat;
        renderer.setRenderTarget(outputTarget);
        renderer.render(this.fsScene, this.fsCam);
        return;
      }
    }

    // Pass B2: Deterministic Depth-Reprojection Camera Motion Blur (active only on fast whip-pans / dives)
    if (motionBlur && motionBlur.invViewProj && motionBlur.prevViewProj && (motionBlur.strength ?? 1) > 0.001 && debug === 0) {
      const mu = this.mblurMat.uniforms;
      mu.tSrc.value = curTex;
      mu.uInvViewProj.value.copy(motionBlur.invViewProj);
      mu.uPrevViewProj.value.copy(motionBlur.prevViewProj);
      mu.uStrength.value = motionBlur.strength ?? 1.0;
      mu.uMaxBlur.value = motionBlur.maxBlur ?? 0.085;
      mu.uThreshold.value = motionBlur.threshold ?? 0.0065;
      this.quad.material = this.mblurMat;
      renderer.setRenderTarget(this.rtMBlur);
      renderer.render(this.fsScene, this.fsCam);
      curTex = this.rtMBlur.texture;
    }

    // Pass C: 2-Pass Thin-Lens DOF
    const cInf = dof.cInf ?? dof.cinf ?? 0;
    if (cInf >= 0.25) {
      const nearScale = dof.near ?? 1.2;
      for (const m of [this.dofPreMat, this.dofMainMat]) {
        m.uniforms.cNear.value = camera.near;
        m.uniforms.cFar.value = camera.far;
        m.uniforms.focus.value = Math.max(0.3, dof.focus || 10);
        m.uniforms.cInf.value = cInf;
        m.uniforms.nearScale.value = nearScale;
      }
      this.dofPreMat.uniforms.tSrc.value = curTex;
      this.quad.material = this.dofPreMat;
      renderer.setRenderTarget(this.rtDofPre);
      renderer.render(this.fsScene, this.fsCam);

      this.dofMainMat.uniforms.tSrc.value = this.rtDofPre.texture;
      this.quad.material = this.dofMainMat;
      renderer.setRenderTarget(this.rtDofMain);
      renderer.render(this.fsScene, this.fsCam);
      curTex = this.rtDofMain.texture;
    }

    // Pass D: HDR Mipmap Bloom
    if (bloomIntensity > 0.001) this._runBloom(curTex);

    // Pass E: ToneMap + 7-knot Grade + Global Saturation + Flash -> screen (or crossfade target)
    this.setGrade(lightMode, lightStyle, gradeMix);
    const fu = this.finalMat.uniforms;
    fu.tSrc.value = curTex;
    fu.tBloom.value = this.bloomUp[0].texture;
    fu.uBloomI.value = bloomIntensity;
    fu.uToneMode.value = this.mode === 'B' ? 1 : 0;
    fu.gradeAmount.value = gradeAmount ?? (this.mode === 'D' ? 0.85 : this.mode === 'B' ? 0.0 : 1.0);
    fu.uSatMul.value = Math.max(0, satMul ?? 1.0);
    fu.uFlash.value = flash || 0;
    fu.uLensK.value = Number(lensK) || 0;
    if (Array.isArray(shockwave) && shockwave.length >= 4) {
      fu.uShockwave.value.set(shockwave[0], shockwave[1], shockwave[2], shockwave[3]);
    } else if (shockwave && typeof shockwave === 'object' && (shockwave.strength || shockwave.w)) {
      fu.uShockwave.value.set(
        shockwave.cx ?? shockwave.x ?? 0.5,
        shockwave.cy ?? shockwave.y ?? 0.5,
        shockwave.r ?? shockwave.radius ?? 0,
        shockwave.strength ?? shockwave.w ?? 0,
      );
    } else {
      fu.uShockwave.value.set(0.5, 0.5, 0, 0);
    }
    this.quad.material = this.finalMat;
    renderer.setRenderTarget(outputTarget);
    renderer.render(this.fsScene, this.fsCam);
  }

  /** Crossfade two fully rendered shot states (used by XFADE transitions). */
  renderCrossfade(renderA, renderB, alpha) {
    if (!this.rtXfadeA) {
      this.rtXfadeA = new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.UnsignedByteType, depthBuffer: false });
      this.rtXfadeB = new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.UnsignedByteType, depthBuffer: false });
    }
    renderA(this.rtXfadeA);
    renderB(this.rtXfadeB);
    this.xfadeMat.uniforms.tA.value = this.rtXfadeA.texture;
    this.xfadeMat.uniforms.tB.value = this.rtXfadeB.texture;
    this.xfadeMat.uniforms.alpha.value = alpha;
    this.quad.material = this.xfadeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  dispose() {
    this.ink.dispose();
    this.rtMainDepth.depthTexture?.dispose();
    for (const rt of [this.rtColor, this.rtMainDepth, this.rtInk, this.rtMBlur, this.rtAoRaw, this.rtAoBlur, this.rtAoOut, this.rtDofPre, this.rtDofMain, this.rtXfadeA, this.rtXfadeB, ...this.bloomDown, ...this.bloomUp]) {
      rt?.dispose();
    }
    for (const m of [this.depthOverrideMat, this.ssaoMat, this.ssaoBlurMat, this.ssaoApplyMat, this.mblurMat, this.dofPreMat, this.dofMainMat, this.bloomPreMat, this.bloomDownMat, this.bloomUpMat, this.finalMat, this.xfadeMat, this.copyMat]) {
      m.dispose();
    }
    this.quad.geometry.dispose();
  }
}
