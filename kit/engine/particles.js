// Deterministic GPU particle emitter (pure function of time `t` in seconds; safe for multi-worker Playwright)
// + 3-layer practical lantern helper (emissive glass core + non-shadow PointLight + additive halo + floor light pool).
import * as THREE from './lib/three.module.js';
import { NOINK } from './ink.js';
import { texHalo } from './paint.js';

const _h1 = (i, s) => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export const PARTICLE_PRESETS = {
  humo:        { vida: [1.6, 2.5], tam: [0.16, 0.85], color: '#f2ece4', color2: '#7a8498', alfa: 0.56, suma: false, grav: 0.65, freno: 0.7, vel: [0.55, 1.1], abre: 0.30, dir: [0, 1, 0], brillo: 1.0, estela: 0, turb: 0.25, duro: 0 },
  chispas:     { vida: [0.25, 0.55], tam: [0.036, 0.012], color: '#ffdf88', color2: '#ff5214', alfa: 1.0, suma: true, grav: -9.5, freno: 0.7, vel: [1.8, 3.8], abre: 0.85, dir: [0, 1, 0], brillo: 2.2, estela: 4, turb: 0, duro: 1, suelo: 0.04 },
  polvo:       { vida: [3.0, 5.0], tam: [0.025, 0.055], color: '#fff3cf', color2: '#ffe0a0', alfa: 0.52, suma: true, grav: 0.03, freno: 0.2, vel: [0.08, 0.22], abre: 1.5, dir: [0.4, 0.3, 0.2], brillo: 1.3, estela: 0, turb: 0.15, duro: 0 },
  nieve:       { vida: [0.6, 1.1], tam: [0.045, 0.10], color: '#ffffff', color2: '#dceaff', alfa: 0.92, suma: false, grav: -7.5, freno: 1.4, vel: [1.2, 2.6], abre: 0.70, dir: [0, 1, 0], brillo: 1.15, estela: 0, turb: 0.02, duro: 0.6 },
  salpicadura: { vida: [0.35, 0.65], tam: [0.032, 0.015], color: '#d8e8f8', color2: '#86b8e0', alfa: 0.92, suma: false, grav: -9.8, freno: 0.4, vel: [1.4, 3.0], abre: 0.70, dir: [0, 1, 0], brillo: 1.15, estela: 2, turb: 0, duro: 0.8 },
};

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cTmp = new THREE.Color();
const _cOp = new THREE.Color();
const _d0 = new THREE.Vector3();
const _tA = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class Emisor {
  constructor(parent, preset = 'humo', opts = {}) {
    const base = PARTICLE_PRESETS[preset] || PARTICLE_PRESETS.humo;
    this.def = { ...base, ...(opts.def || {}) };
    this.max = opts.max ?? 240;
    this.ops = [];
    this.motesD = null;
    this.caidaD = null;
    this.envD = null;

    const n = this.max;
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: this.def.suma ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 500 }, uDuro: { value: this.def.duro } },
      vertexShader: `attribute float aSize, aAlpha; attribute vec3 aCol; uniform float uScale; varying float vA; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          float px = aSize * uScale / max(-mv.z, 0.05); gl_PointSize = clamp(px, 0.0, 600.0);
          vA = aAlpha * clamp(px / 1.5, 0.0, 1.0); vC = aCol; }`,
      fragmentShader: `uniform float uDuro; varying float vA; varying vec3 vC;
        void main(){ vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d); if (r > 1.0) discard;
          float soft = exp(-3.2 * r) * (1.0 - r); float hard = 1.0 - smoothstep(0.55, 1.0, r);
          gl_FragColor = vec4(vC, mix(soft, hard, uDuro) * vA); }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(NOINK);
    this.points.userData.depthSkip = true;
    this.points.renderOrder = 6;
    if (parent) parent.add(this.points);
  }

  /** Instant burst of `n` particles at timestamp `t0` (seconds). */
  rafaga(t0, n, src, o = {}) {
    this.ops.push({
      kind: 'rafaga', t0, t1: t0, n, ritmo: 0,
      src: typeof src === 'function' ? src : () => src,
      dir: o.dir, color: o.color, esc: o.esc ?? 1, seed: o.seed ?? (this.ops.length * 17 + 3),
    });
    return this;
  }

  /** Continuous stream from `t0` to `t1` (seconds) at `ritmo` particles/sec. */
  chorro(t0, t1, src, o = {}) {
    this.ops.push({
      kind: 'chorro', t0, t1, n: 0, ritmo: o.ritmo ?? 18,
      src: typeof src === 'function' ? src : () => src,
      dir: o.dir, color: o.color, esc: o.esc ?? 1, seed: o.seed ?? (this.ops.length * 17 + 5),
    });
    return this;
  }

  /** Floating atmospheric sunbeam dust motes inside `box` centered at `center`. */
  motes(center, box, mult = 1) {
    this.motesD = { c: center, box, mult };
    return this;
  }

  /** Falling precipitation inside a fixed world box centered at `center`. */
  caida(center, box, vel = 0.7) {
    this.caidaD = { c: center, box, vel };
    return this;
  }

  /** Camera-wrapped parallax falling snow/ash (`center` tracks camera, particles stay world-locked). */
  caidaEnvuelta(center, box, vel = 0.7, mult = 1, viento = [0, 0, 0]) {
    this.envD = { c: center, box, vel, mult, viento };
    return this;
  }

  update(t, cam, altoPx) {
    this.mat.uniforms.uScale.value = altoPx / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5));
    const D = this.def;
    _cA.set(D.color);
    _cB.set(D.color2 || D.color);
    let k = 0;

    const emit = (x, y, z, s, a, c) => {
      if (k >= this.max || a <= 0.002) return;
      this.pos[k * 3] = x;
      this.pos[k * 3 + 1] = y;
      this.pos[k * 3 + 2] = z;
      this.size[k] = s;
      this.alpha[k] = a;
      this.col[k * 3] = c.r * D.brillo;
      this.col[k * 3 + 1] = c.g * D.brillo;
      this.col[k * 3 + 2] = c.b * D.brillo;
      k++;
    };

    if (this.motesD && this.motesD.mult > 0.01) {
      const { c, box, mult } = this.motesD;
      for (let i = 0; i < this.max; i++) {
        const fx = _h1(i, 1) - 0.5, fy = _h1(i, 2) - 0.5, fz = _h1(i, 3) - 0.5;
        const swayX = 0.25 * Math.sin(t * 0.8 + i * 1.7);
        const swayY = 0.18 * Math.cos(t * 0.6 + i * 2.3);
        const tw = 0.5 + 0.5 * Math.sin(t * 2.5 + i * 3.1);
        emit(
          c[0] + fx * box[0] + swayX,
          c[1] + fy * box[1] + swayY,
          c[2] + fz * box[2],
          D.tam[0] + (D.tam[1] - D.tam[0]) * _h1(i, 7),
          mult * D.alfa * (0.45 + 0.55 * tw),
          _h1(i, 9) < 0.5 ? _cA : _cB,
        );
      }
    }

    if (this.caidaD) {
      const { c, box, vel } = this.caidaD;
      for (let i = 0; i < this.max; i++) {
        const fx = _h1(i, 1), fy = _h1(i, 2), fz = _h1(i, 3), sp = vel * (0.7 + 0.6 * _h1(i, 4));
        const y = c[1] + box[1] * (0.5 - (((fy + (t * sp) / box[1]) % 1) + 1) % 1);
        const sway = 0.18 * Math.sin(t * (1.1 + _h1(i, 5)) + i);
        const sway2 = 0.14 * Math.cos(t * (0.9 + _h1(i, 6)) + i * 1.7);
        emit(
          c[0] + box[0] * (fx - 0.5) + sway,
          y,
          c[2] + box[2] * (fz - 0.5) + sway2,
          D.tam[0] + (D.tam[1] - D.tam[0]) * _h1(i, 7),
          D.alfa * (0.6 + 0.4 * _h1(i, 8)),
          _cA,
        );
      }
    }

    if (this.envD && this.envD.mult > 0.002) {
      const { c, box, vel, mult, viento } = this.envD;
      const wrap = (v, L) => (((v % L) + L) % L) - L * 0.5;
      for (let i = 0; i < this.max; i++) {
        const sp = vel * (0.7 + 0.6 * _h1(i, 4));
        const x0 = box[0] * 4 * _h1(i, 1) + viento[0] * t;
        const y0 = box[1] * 4 * _h1(i, 2) - t * sp;
        const z0 = box[2] * 4 * _h1(i, 3) + viento[2] * t;
        const sway = 0.18 * Math.sin(t * (1.1 + _h1(i, 5)) + i);
        const sway2 = 0.14 * Math.cos(t * (0.9 + _h1(i, 6)) + i * 1.7);
        emit(
          c[0] + wrap(x0 - c[0], box[0]) + sway,
          c[1] + wrap(y0 - c[1], box[1]),
          c[2] + wrap(z0 - c[2], box[2]) + sway2,
          D.tam[0] + (D.tam[1] - D.tam[0]) * _h1(i, 7),
          mult * D.alfa * (0.6 + 0.4 * _h1(i, 8)),
          _h1(i, 9) < 0.5 ? _cA : _cB,
        );
      }
    }

    const one = (op, j, tb) => {
      const age = t - tb;
      const s = op.seed * 31 + j;
      const life = D.vida[0] + (D.vida[1] - D.vida[0]) * _h1(s, 1);
      if (age < 0 || age > life) return;
      const u = age / life;
      const dd = op.dir || D.dir;
      _d0.set(dd[0], dd[1], dd[2]).normalize();
      const th = 2 * Math.PI * _h1(s, 2);
      const ph = D.abre * Math.sqrt(_h1(s, 3));
      if (Math.abs(_d0.y) < 0.9) _tA.set(0, 1, 0); else _tA.set(1, 0, 0);
      _e1.crossVectors(_d0, _tA).normalize();
      _e2.crossVectors(_d0, _e1);
      _dir.copy(_d0).multiplyScalar(Math.cos(ph))
        .addScaledVector(_e1, Math.sin(ph) * Math.cos(th))
        .addScaledVector(_e2, Math.sin(ph) * Math.sin(th));

      const v = (D.vel[0] + (D.vel[1] - D.vel[0]) * _h1(s, 4)) * op.esc;
      const p0 = op.src(tb);
      const at = (a) => {
        const f = D.freno > 0 ? (1 - Math.exp(-D.freno * a)) / D.freno : a;
        const tu = D.turb * op.esc;
        let y = p0[1] + _dir.y * v * f + 0.5 * D.grav * a * a;
        if (D.suelo !== undefined && y < D.suelo) y = D.suelo + (D.suelo - y) * 0.32;
        return [
          p0[0] + _dir.x * v * f + tu * Math.sin(a * 2.3 + s),
          y,
          p0[2] + _dir.z * v * f + tu * Math.cos(a * 1.9 + s * 1.3),
        ];
      };
      const sz = (D.tam[0] + (D.tam[1] - D.tam[0]) * Math.sqrt(u)) * op.esc * (0.75 + 0.5 * _h1(s, 5));
      const fade = D.suma ? 1 - u * u : Math.min(1, u * 6) * Math.pow(1 - u, 1.4);
      _cTmp.copy(_cA).lerp(_cB, u);
      if (op.color) _cTmp.lerp(_cOp.set(op.color), 0.85);
      const p = at(age);
      emit(p[0], p[1], p[2], sz, D.alfa * fade, _cTmp);
      for (let e = 1; e <= D.estela; e++) {
        const q = at(Math.max(0, age - e * 0.008));
        emit(q[0], q[1], q[2], sz * (1 - e / (D.estela + 2)), D.alfa * fade * (1 - e / (D.estela + 1)), _cTmp);
      }
    };

    for (const op of this.ops) {
      if (t < op.t0 - 0.01) continue;
      if (op.kind === 'rafaga') {
        for (let j = 0; j < op.n; j++) one(op, j, op.t0 + 0.012 * _h1(op.seed + j, 9));
        continue;
      }
      const j0 = Math.max(0, Math.floor((t - D.vida[1] - op.t0) * op.ritmo));
      const j1 = Math.floor((Math.min(t, op.t1) - op.t0) * op.ritmo);
      for (let j = j0; j <= j1; j++) one(op, j, op.t0 + j / op.ritmo);
    }

    this.geo.setDrawRange(0, k);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aCol.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** 3-layer practical lantern/lamp rig: emissive glass core + non-shadow PointLight + additive radial halo + optional floor pool.
 *  Call `setLevel(k, isNight)` per frame and pass `lightSpec()` from `worldCtrl.getPointLights()`. */
export function makeLantern3Layer(parent, opts = {}) {
  const pos = opts.pos || [0, 2.2, 0];
  const color = opts.color || '#ffb048';
  const emissive = opts.emissive || '#ff9824';
  const range = opts.range ?? 8.5;
  const maxIntensity = opts.intensity ?? 18;
  const maxCharForce = opts.charForce ?? 1.85;
  const haloScale = opts.haloScale ?? 1.65;
  const poolRadius = opts.poolRadius ?? 2.0;
  const floorY = opts.floorY ?? 0;

  const group = new THREE.Group();
  if (parent) parent.add(group);

  let bulb = opts.bulbMesh || null;
  let bulbMat = bulb ? bulb.material : null;
  if (!bulb && opts.createBulb !== false) {
    bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffe8b8', emissive, emissiveIntensity: 0.4, roughness: 0.25, metalness: 0,
    });
    bulb = new THREE.Mesh(new THREE.CylinderGeometry(opts.bulbRadius ?? 0.09, opts.bulbRadius ?? 0.08, opts.bulbHeight ?? 0.22, 12), bulbMat);
    bulb.position.set(pos[0], pos[1], pos[2]);
    bulb.layers.set(NOINK);
    group.add(bulb);
  }

  const pointLight = new THREE.PointLight(color, 0, range, 2);
  pointLight.position.set(pos[0], pos[1], pos[2]);
  pointLight.castShadow = false;
  group.add(pointLight);

  const haloMat = new THREE.SpriteMaterial({
    map: texHalo(), color, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(pos[0], pos[1], pos[2]);
  halo.scale.setScalar(haloScale);
  halo.layers.set(NOINK);
  halo.userData.depthSkip = true;
  halo.renderOrder = 7;
  group.add(halo);

  let pool = null;
  if (poolRadius > 0) {
    const poolMat = new THREE.MeshBasicMaterial({
      map: texHalo(), color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    });
    pool = new THREE.Mesh(new THREE.PlaneGeometry(poolRadius * 2, poolRadius * 2), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(pos[0], floorY + 0.014, pos[2]);
    pool.layers.set(NOINK);
    pool.userData.depthSkip = true;
    pool.renderOrder = 2;
    group.add(pool);
  }

  let level = 0;
  let nightMode = false;
  const setLevel = (k = 1, isNight = true) => {
    level = Math.max(0, k);
    nightMode = Boolean(isNight);
    if (bulbMat && 'emissiveIntensity' in bulbMat) {
      bulbMat.emissiveIntensity = nightMode ? 0.35 + level * 2.85 : 0.35 + level * 0.6;
    }
    pointLight.intensity = maxIntensity * level;
    haloMat.opacity = nightMode ? Math.min(1, 0.72 * level) : Math.min(0.35, 0.25 * level);
    halo.visible = haloMat.opacity > 0.005;
    if (pool) {
      pool.material.opacity = nightMode ? Math.min(0.6, 0.36 * level) : Math.min(0.18, 0.12 * level);
      pool.visible = pool.material.opacity > 0.005;
    }
  };

  const lightSpec = () => ({
    pos: [pos[0], pos[1], pos[2]],
    color,
    force: maxCharForce * level,
    range: opts.charRange ?? Math.min(range, 7.0),
  });

  return { group, bulb, pointLight, halo, pool, setLevel, lightSpec };
}
