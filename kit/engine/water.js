// Animated painterly ocean / water surface with analytical buoyancy, painted wave commas,
// capsule contact foam, and moving boat V-wakes. Calibrated for linear-HDR PostPipeline (NOINK layer).
import * as THREE from './lib/three.module.js';
import { NOINK } from './ink.js';

export const DEFAULT_WAVES = [
  { ang: 0.35, length: 23.0, amp: 0.20, phase: 0.0 },
  { ang: -0.50, length: 13.5, amp: 0.12, phase: 1.7 },
  { ang: 1.20, length: 8.2, amp: 0.07, phase: 4.1 },
  { ang: -1.40, length: 5.1, amp: 0.04, phase: 2.4 },
];

export const WATER_PALETTES = {
  day: {
    near: '#0a93ac', far: '#22bcc6', crest: '#5fe6e0',
    sky: '#3aa4e4', horizon: '#a6e6ea', foam: '#f4fbff',
    strokes: 1.0, sunGlint: 0.65, fog: '#c4e6ee', fogRange: [260, 1800], warm: 0.08,
  },
  golden: {
    near: '#0d7e98', far: '#1daab8', crest: '#68e2d8',
    sky: '#3a8ee4', horizon: '#ffe4c2', foam: '#fff8ea',
    strokes: 1.0, sunGlint: 0.80, fog: '#d6e4ee', fogRange: [280, 1900], warm: 0.30,
  },
  night: {
    near: '#1450a8', far: '#1f5cb4', crest: '#3f8fe0',
    sky: '#244a9e', horizon: '#4a7ad8', foam: '#d6e6ff',
    strokes: 0.9, sunGlint: 1.05, fog: '#2b4a94', fogRange: [140, 1300], warm: 0.24,
  },
};

const MAX_FOAM = 8;
const MAX_WAKES = 4;

const WATER_VERT = /* glsl */ `
uniform float uT;
uniform vec4 uOla[4];
uniform vec2 uCam;
uniform vec2 uDer;
varying vec3 vW;
varying float vDist;
void main() {
  vec3 p = position;
  p.xz += uCam;
  float fade = 1.0 - smoothstep(120.0, 420.0, length(p.xz - uCam));
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 o = uOla[i];
    vec2 d = vec2(cos(o.x), sin(o.x));
    float k = 6.2831853 / o.y;
    h += o.z * sin(k * dot(d, p.xz - uDer) - sqrt(9.8 * k) * uT + o.w);
  }
  p.y = h * fade;
  vW = p;
  vDist = length(p.xz - uCam);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const WATER_FRAG = /* glsl */ `
uniform float uT;
uniform vec4 uOla[4];
uniform vec3 uSol, uSolCol, uCerca, uLejos, uCresta, uCielo, uHor, uEsp, uNiebla;
uniform float uTrazo, uBrillo, uCal;
uniform vec2 uND;
uniform vec4 uE[${MAX_FOAM}];
uniform float uEk[${MAX_FOAM}];
uniform int uNE;
uniform vec2 uDer;
uniform vec4 uK[${MAX_WAKES}];
uniform vec4 uKd[${MAX_WAKES}];
uniform int uNK;
varying vec3 vW;
varying float vDist;

float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * ns(p); p = p * 2.07 + 3.1; a *= 0.5; }
  return v;
}
float celdas(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float m = 9.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hs(i + g), hs(i + g + 7.3));
      m = min(m, length(g + o - f));
    }
  }
  return m;
}
float dSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 p = vW.xz;
  vec2 pw = p - uDer;
  float fade = 1.0 - smoothstep(120.0, 420.0, vDist);

  // Analytical wave slope + distance-attenuated fine ripples (aliasing-free)
  vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 o = uOla[i];
    vec2 d = vec2(cos(o.x), sin(o.x));
    float k = 6.2831853 / o.y;
    g += o.z * k * d * cos(k * dot(d, pw) - sqrt(9.8 * k) * uT + o.w);
  }
  g *= fade;
  float rz = 1.0 - smoothstep(25.0, 140.0, vDist);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float a = fi * 2.399 + 0.6;
    vec2 d = vec2(cos(a), sin(a));
    float L = 0.55 + fi * 0.42;
    float k = 6.2831853 / L;
    g += 0.009 * k * d * cos(k * dot(d, pw) - sqrt(9.8 * k) * uT + fi * 1.3) * (0.35 + 0.65 * rz) * L * 0.6;
  }
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vW);

  float cr = clamp(0.5 + 0.5 * (vW.y / 0.32), 0.0, 1.0);
  vec3 base = mix(uCerca, uLejos, smoothstep(8.0, 260.0, vDist));
  float tr = pow(max(dot(-V, -uSol) * 0.5 + 0.5, 0.0), 3.0) * cr * fade;
  base = mix(base, uCresta, 0.35 * cr + 0.4 * tr);
  float dif = 0.72 + 0.34 * max(dot(N, uSol), 0.0);
  vec3 c = base * dif;

  // Fresnel sky reflection
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 sky = mix(uHor, uCielo, pow(clamp(R.y, 0.0, 1.0), 0.55));
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  c = mix(c, sky, clamp(F, 0.0, 0.16));

  // Painted wave commas (near + far layers) aligned along primary wave crest
  vec2 d0 = vec2(cos(uOla[0].x), sin(uOla[0].x));
  vec2 t0 = vec2(-d0.y, d0.x);
  for (int capa = 0; capa < 2; capa++) {
    float sc = capa == 0 ? 1.0 : 0.34;
    float tz = uTrazo * (capa == 0
      ? 1.0 - smoothstep(25.0, 110.0, vDist)
      : smoothstep(30.0, 80.0, vDist) * (1.0 - smoothstep(180.0, 420.0, vDist)));
    if (tz <= 0.0) continue;
    vec2 q = vec2(dot(pw, t0) * 0.32, dot(pw, d0) * 1.25) * sc + vec2(fbm(pw * 0.21 * sc) * 2.0, 0.0) + float(capa) * 17.3;
    vec2 ci = floor(q);
    vec2 cf = fract(q) - 0.5;
    float rnd = hs(ci);
    vec2 off = vec2(hs(ci + 3.1) - 0.5, hs(ci + 5.7) - 0.5) * 0.45;
    vec2 e = (cf - off) * vec2(1.0, 4.2);
    e.y += 0.75 * e.x * e.x;
    float coma = 1.0 - smoothstep(0.16, 0.24, length(e) + 0.12 * abs(cf.x));
    float claro = coma * step(0.45, rnd) * smoothstep(0.38, 0.62, cr);
    float oscuro = coma * step(rnd, 0.38) * smoothstep(0.62, 0.36, cr);
    float blanco = claro * step(0.64, rnd) * (0.6 + 0.4 * sin(uT * 1.3 + rnd * 40.0));
    c = mix(c, min(uCresta * 1.25 + 0.05, vec3(0.92)), claro * 0.80 * tz);
    c = mix(c, min(uEsp, vec3(0.94)), clamp(blanco, 0.0, 1.0) * 0.90 * tz);
    c = mix(c, uCerca * 0.5, oscuro * 0.75 * tz);
  }

  float fo0 = smoothstep(uND.x, uND.y, vDist);

  // Capsule contact foam rings (hulls, rocks, buoys)
  float esp = 0.0;
  for (int i = 0; i < ${MAX_FOAM}; i++) {
    if (i >= uNE) break;
    vec4 e = uE[i];
    float r = uEk[i];
    float d = dSeg(p, e.xy, e.zw) - r;
    float anillo = (1.0 - smoothstep(0.0, 0.55 + 0.25 * ns(p * 1.7 + uT), d)) * step(-0.4, d);
    esp = max(esp, anillo);
  }
  float cel = celdas(pw * 2.3 + vec2(uT * 0.05, 0.0));
  float cel2 = celdas(pw * 6.1 - vec2(0.0, uT * 0.08));
  float tex = smoothstep(0.15, 0.55, cel) * (0.55 + 0.45 * smoothstep(0.1, 0.4, cel2));
  float espCr = smoothstep(0.8, 1.0, cr) * smoothstep(0.5, 0.7, fbm(pw * 0.9 + uT * 0.1)) * fade * 0.85;

  // Moving hull V-wakes (bow mustache, Kelvin V-arms, turbulent stern wash)
  float wk = 0.0, agua = 0.0;
  float lejosT = smoothstep(35.0, 140.0, vDist);
  for (int i = 0; i < ${MAX_WAKES}; i++) {
    if (i >= uNK) break;
    vec4 k = uK[i], kd = uKd[i];
    float hL = kd.x, hB = kd.y, s = clamp(kd.z / 3.2, 0.0, 1.6), Lw = kd.w;
    if (s <= 0.01) continue;
    vec2 d = p - k.xy;
    float u = dot(d, k.zw), av = abs(dot(d, vec2(-k.w, k.z)));
    float du = hL - u;
    if (du < -0.15 * hL - 1.0 || du > Lw * 4.0 + 2.0 * hL) continue;
    float hw = hB * sqrt(clamp(1.0 - pow(clamp(u / hL, -1.0, 1.0), 2.0), 0.04, 1.0));
    float bw = (0.35 + 0.15 * hB) * (0.6 + s) * (0.4 + 0.6 * smoothstep(-0.2 * hL, 0.9 * hL, u));
    float big = (1.0 - smoothstep(0.0, bw, av - hw)) * step(-0.3, av - hw) * smoothstep(-0.4 * hL, 0.6 * hL, u);
    float roda = (1.0 - smoothstep(0.0, 0.5 + 0.13 * hB, length(vec2(max(u - hL, 0.0), av)))) * step(0.85 * hL, u);
    float arm = abs(av - (0.25 * hB + 0.33 * du));
    float w = 0.2 + 0.045 * du + 0.08 * hB;
    float fA = exp(-du / Lw) * smoothstep(0.15 * hL, 0.6 * hL, du);
    float brazo = (1.0 - smoothstep(0.0, w, arm)) * fA * (0.55 + 0.45 * smoothstep(0.3, 0.7, fbm(pw * 0.6 + float(i) * 3.0)));
    float dentro = smoothstep(0.0, 0.6 * w, (0.25 * hB + 0.33 * du) - av) * fA;
    float us = du - 2.0 * hL;
    float ww = hB * 0.8 + 0.07 * max(us, 0.0);
    float turb = (1.0 - smoothstep(ww * 0.45, ww, av)) * exp(-max(us, 0.0) / (0.9 * Lw)) * smoothstep(-0.5 * hL, 0.0, us);
    vec2 ql = vec2(dot(pw, k.zw) * 0.28, dot(pw, vec2(-k.w, k.z)) * 1.6);
    float tx = mix(
      smoothstep(0.1, 0.5, celdas(ql)) * (0.55 + 0.45 * smoothstep(0.08, 0.4, celdas(ql * 2.6 + 5.0))),
      0.55 + 0.45 * smoothstep(0.35, 0.65, fbm(pw * 0.35)),
      lejosT
    );
    wk = max(wk, s * max(max(big * 1.2, roda), max(brazo, turb * 0.95)) * tx);
    agua = max(agua, s * max(turb, dentro * 0.5));
  }

  c = mix(c, min(uCresta * 1.12 + 0.03, vec3(0.92)), clamp(agua, 0.0, 1.0) * 0.35 * (1.0 - fo0));
  float E = clamp(esp * tex * 1.25 + espCr * tex + wk * 1.35, 0.0, 1.0);
  c = mix(c, min(uEsp * (0.76 + 0.26 * max(dot(N, uSol), 0.0)), vec3(0.95)), E);

  // Linear-HDR sun/moon path & controlled sparkles (base ocean stays < 0.95; only crisp glints cross bloom 1.0)
  float sd = max(dot(R, uSol), 0.0);
  c += uSolCol * uBrillo * (1.35 * pow(sd, 900.0) + 0.12 * pow(sd, 60.0));
  if (uCal > 0.0) {
    vec2 vh = normalize(vW.xz - cameraPosition.xz + vec2(1e-5));
    vec2 sh = normalize(uSol.xz + vec2(1e-5));
    float az = max(dot(vh, sh), 0.0);
    float bajo = 1.0 - smoothstep(0.15, 0.6, uSol.y);
    float cal = uCal * bajo * smoothstep(0.2, 0.97, az);
    c = mix(c, c * 0.72 + uSolCol * 0.18 + uHor * 0.05, cal * 0.4);
    float camPath = pow(az, 260.0) * bajo * uCal;
    float gl = smoothstep(0.6, 0.95, cr + 0.35 * fbm(pw * vec2(0.9, 2.6) + uT * 0.15));
    c += uSolCol * uBrillo * camPath * (0.05 + 0.42 * gl + 0.38 * pow(sd, 40.0));
  }
  {
    vec2 sc3 = floor(pw * 2.2);
    float on = hs(sc3 + floor(uT * 7.0 + hs(sc3) * 7.0) * 1.37);
    float camino = pow(sd, 18.0) * (1.0 - smoothstep(20.0, 260.0, vDist));
    vec2 fc = fract(pw * 2.2) - 0.5;
    float pt = 1.0 - smoothstep(0.05, 0.2, length(fc));
    c += uSolCol * uBrillo * step(0.93, on) * pt * camino * 1.65;
  }

  // Horizon fog blend (linear HDR; PostPipeline performs toneNeutral + sRGB + 7-knot grade)
  c = mix(c, uNiebla, fo0);
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;

const _normWaves = (waves) => {
  const src = Array.isArray(waves) && waves.length > 0 ? waves : DEFAULT_WAVES;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const w = src[i] || { ang: 0, length: 10, amp: 0, phase: 0 };
    out.push({
      ang: w.ang ?? 0,
      length: w.length ?? w.largo ?? 10,
      amp: w.amp ?? w.alto ?? 0,
      phase: w.phase ?? w.fase ?? 0,
    });
  }
  return out;
};

export class PaintedWater {
  constructor(parent, opts = {}) {
    this.waves = _normWaves(opts.waves);
    this.foam = [];
    this.wakes = [];
    this.drift = opts.drift || null;
    this.rollScale = opts.rollScale ?? 1;

    const rings = opts.rings ?? 220;
    const sides = opts.sides ?? 192;
    const radius = opts.radius ?? 3000;
    const pos = [];
    const idx = [];
    const rAt = (i) => (i === 0 ? 0 : 0.25 * Math.pow(radius / 0.25, i / rings));
    for (let i = 0; i <= rings; i++) {
      const r = rAt(i);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j;
        const b = i * sides + ((j + 1) % sides);
        const c = (i + 1) * sides + j;
        const d = (i + 1) * sides + ((j + 1) % sides);
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);

    const p0 = WATER_PALETTES[opts.mood] || WATER_PALETTES.day;
    const uniforms = {
      uT: { value: 0 },
      uCam: { value: new THREE.Vector2() },
      uOla: { value: this.waves.map((w) => new THREE.Vector4(w.ang, w.length, w.amp, w.phase)) },
      uSol: { value: new THREE.Vector3(0.55, 0.55, 0.62).normalize() },
      uSolCol: { value: new THREE.Color('#fff2d6') },
      uCerca: { value: new THREE.Color(p0.near) },
      uLejos: { value: new THREE.Color(p0.far) },
      uCresta: { value: new THREE.Color(p0.crest) },
      uCielo: { value: new THREE.Color(p0.sky) },
      uHor: { value: new THREE.Color(p0.horizon) },
      uEsp: { value: new THREE.Color(p0.foam) },
      uNiebla: { value: new THREE.Color(p0.fog) },
      uTrazo: { value: p0.strokes },
      uBrillo: { value: p0.sunGlint },
      uCal: { value: p0.warm },
      uND: { value: new THREE.Vector2(p0.fogRange[0], p0.fogRange[1]) },
      uE: { value: Array.from({ length: MAX_FOAM }, () => new THREE.Vector4()) },
      uEk: { value: new Array(MAX_FOAM).fill(0) },
      uNE: { value: 0 },
      uDer: { value: new THREE.Vector2() },
      uK: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4()) },
      uKd: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4()) },
      uNK: { value: 0 },
    };

    this.mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = false;
    this.mesh.castShadow = false;
    this.mesh.renderOrder = -1;
    this.mesh.layers.set(NOINK);
    if (opts.y !== undefined) this.mesh.position.y = opts.y;
    if (parent) parent.add(this.mesh);
  }

  /** Analytical wave height (m) at world (x, z) and time t (s), identical to the vertex shader. */
  heightAt(x, z, t) {
    const dr = typeof this.drift === 'function' ? this.drift(t) : [0, 0];
    const px = x - dr[0], pz = z - dr[1];
    let h = 0;
    for (const w of this.waves) {
      if (!w.amp || !w.length) continue;
      const k = (Math.PI * 2) / w.length;
      h += w.amp * Math.sin(k * (Math.cos(w.ang) * px + Math.sin(w.ang) * pz) - Math.sqrt(9.8 * k) * t + w.phase);
    }
    return h + this.mesh.position.y;
  }

  /** Buoyancy heave + pitch/roll ({ y, rx, rz }) for a hull of length L (along local +X) and beam B (along local +Z). */
  floatPose(x, z, yaw, L, B, t) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const h = (dx, dz) => this.heightAt(x + c * dx + s * dz, z - s * dx + c * dz, t);
    const bow = h(L * 0.5, 0);
    const stern = h(-L * 0.5, 0);
    const stbd = h(0, B * 0.5);
    const port = h(0, -B * 0.5);
    return {
      y: (bow + stern + stbd + port) * 0.25,
      rz: this.rollScale * Math.atan2(bow - stern, Math.max(0.01, L)),
      rx: -this.rollScale * Math.atan2(stbd - port, Math.max(0.01, B)),
    };
  }

  /** Update uniforms for time t (s), camera, and palette/mood options. */
  update(t, cam, opts = {}) {
    const palName = typeof opts === 'string' ? opts : (opts.mood || opts.palette || 'day');
    const base = WATER_PALETTES[palName] || WATER_PALETTES.day;
    const o = typeof opts === 'object' && opts ? { ...base, ...opts } : base;
    const U = this.mat.uniforms;
    U.uT.value = t;
    const cx = cam?.position ? cam.position.x : (Array.isArray(cam) ? cam[0] : 0);
    const cz = cam?.position ? cam.position.z : (Array.isArray(cam) ? cam[2] : 0);
    U.uCam.value.set(Math.round(cx / 4) * 4, Math.round(cz / 4) * 4);

    if (o.sunDir) {
      if (Array.isArray(o.sunDir)) U.uSol.value.set(o.sunDir[0], o.sunDir[1], o.sunDir[2]).normalize();
      else U.uSol.value.copy(o.sunDir).normalize();
    }
    if (o.sunColor) U.uSolCol.value.set(o.sunColor);

    U.uCerca.value.set(o.near);
    U.uLejos.value.set(o.far);
    U.uCresta.value.set(o.crest);
    U.uCielo.value.set(o.sky);
    U.uHor.value.set(o.horizon);
    U.uEsp.value.set(o.foam);
    U.uNiebla.value.set(o.fog);
    U.uTrazo.value = o.strokes ?? 1.0;
    U.uBrillo.value = o.sunGlint ?? 0.7;
    U.uCal.value = o.warm ?? 0;
    if (Array.isArray(o.fogRange)) U.uND.value.set(o.fogRange[0], o.fogRange[1]);

    const dr = typeof this.drift === 'function' ? this.drift(t) : [0, 0];
    U.uDer.value.set(dr[0], dr[1]);

    const wakes = (o.wakes || this.wakes).slice(0, MAX_WAKES);
    U.uNK.value = wakes.length;
    for (let i = 0; i < wakes.length; i++) {
      const k = wakes[i];
      const dl = Math.hypot(k.dir[0], k.dir[1]) || 1;
      U.uK.value[i].set(k.c[0], k.c[1], k.dir[0] / dl, k.dir[1] / dl);
      U.uKd.value[i].set((k.L || 4) * 0.5, (k.B || 1.6) * 0.5, k.vel || 0, Math.max(6, (k.L || 4) * 1.6));
    }

    const foam = (o.foamCapsules || this.foam).slice(0, MAX_FOAM);
    U.uNE.value = foam.length;
    for (let i = 0; i < foam.length; i++) {
      const e = foam[i];
      const a = e.a || [0, 0], b = e.b || a;
      U.uE.value[i].set(a[0], a[1], b[0], b[1]);
      U.uEk.value[i] = e.r ?? 0.6;
    }
  }

  dispose() {
    this.mesh.geometry?.dispose();
    this.mat?.dispose();
  }
}
