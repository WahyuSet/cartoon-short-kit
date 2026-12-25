// Wind-animated cloth / sails / banners (with backlight subsurface translucency)
// and single-draw-call catenary ropes / coils / ratlines. Zero external dependencies.
import * as THREE from './lib/three.module.js';
import { mergeGeos } from './build.js';
import { NOINK } from './ink.js';

const makeCanvas = (w, h) => {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { canvas: c, ctx: c.getContext('2d') };
  }
  return { canvas: { width: w, height: h }, ctx: null };
};

/** Procedural Canvas2D painter for sails, banners, or awnings: stitched panels, weather shading,
 *  reef bands, corner folds, sewn patch, optional emblem overlay, and optional irregular tears. */
export const sailCanvas = (opts = {}) => (g, W, H) => {
  if (!g) return;
  const panels = opts.panels ?? 8;
  const col = new THREE.Color(opts.color ?? '#efe2c4');
  for (let i = 0; i < panels; i++) {
    const k = 0.94 + 0.09 * Math.abs((Math.sin(i * 12.9898) * 1.7) % 1);
    const c = col.clone().multiplyScalar(k);
    g.fillStyle = `#${c.getHexString()}`;
    g.fillRect((i * W) / panels, 0, W / panels + 1, H);
  }
  // Subtle lower weather gradient
  const gr = g.createLinearGradient(0, H, 0, 0);
  gr.addColorStop(0, 'rgba(120,90,50,0.16)');
  gr.addColorStop(0.25, 'rgba(120,90,50,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);

  // Double vertical panel seams
  g.strokeStyle = opts.seamColor ?? 'rgba(150,120,80,0.55)';
  g.lineWidth = Math.max(2, W / 400);
  for (let i = 1; i < panels; i++) {
    const x = (i * W) / panels;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    g.beginPath(); g.moveTo(x + 4, 0); g.lineTo(x + 4, H); g.stroke();
  }

  // Horizontal reefing bands
  const reefs = opts.reefs ?? [0.22, 0.34];
  for (const r of reefs) {
    const y = H * (1 - r);
    g.strokeStyle = 'rgba(150,120,80,0.58)';
    g.lineWidth = Math.max(2, W / 300);
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    g.fillStyle = '#c7a46a';
    for (let x = W / 24; x < W; x += W / 12) g.fillRect(x - 3, y - 2, 6, H / 32);
  }

  // Soft hand-painted corner stress folds
  for (let k = 0; k < 6; k++) {
    const h = (i) => { const v = Math.sin((k + 1) * 57.3 + i * 9.1) * 43758.5; return v - Math.floor(v); };
    const left = k % 2 === 0;
    const x0 = left ? 0 : W;
    const y0 = H * (k < 4 ? 1 : 0);
    const x1 = W * (left ? 0.25 + 0.5 * h(1) : 0.75 - 0.5 * h(1));
    const y1 = H * (k < 4 ? 0.85 - 0.6 * h(2) : 0.15 + 0.5 * h(2));
    for (const [dx, sc] of [[0, 'rgba(120,88,52,0.13)'], [W / 110, 'rgba(255,250,235,0.2)']]) {
      g.strokeStyle = sc;
      g.lineWidth = Math.max(2, W / 130);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0 + dx, y0);
      g.quadraticCurveTo((x0 + x1) / 2 + dx + W * 0.06 * (h(3) - 0.5), (y0 + y1) / 2 + H * 0.05, x1 + dx, y1);
      g.stroke();
    }
  }

  // Optional sewn repair patch
  if (opts.patch !== false) {
    const px = W * 0.58, py = H * 0.52, pw = W * 0.11, ph = H * 0.07;
    g.fillStyle = 'rgba(196,170,128,0.55)';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = 'rgba(120,88,52,0.7)';
    g.lineWidth = Math.max(2, W / 350);
    if (typeof g.setLineDash === 'function') g.setLineDash([W / 90, W / 120]);
    g.strokeRect(px, py, pw, ph);
    if (typeof g.setLineDash === 'function') g.setLineDash([]);
  }

  // Optional custom emblem / stripe overlay
  if (typeof opts.overlay === 'function') {
    g.save();
    g.globalAlpha = opts.overlayAlpha ?? 0.55;
    opts.overlay(g, W, H);
    g.restore();
  }

  // Optional irregular torn holes (combine with cloth3D({ cutout: true }))
  const tears = opts.tears ?? 0;
  for (let k = 0; k < tears; k++) {
    const h = (i) => { const v = Math.sin((k + 1) * 91.7 + i * 12.3) * 43758.5; return v - Math.floor(v); };
    const cx = W * (0.15 + 0.7 * h(1)), cy = H * (0.1 + 0.6 * h(2));
    const rx = W * (0.08 + 0.12 * h(3)), ry = H * (0.12 + 0.22 * h(4));
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const j = 0.55 + 0.45 * h(10 + i);
      const x = cx + Math.cos(a) * rx * j;
      const y = cy + Math.sin(a) * ry * (0.6 + 0.4 * h(40 + i)) * (a > Math.PI ? 1.5 : 1);
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
    g.fill();
    g.restore();
  }

  g.strokeStyle = 'rgba(140,105,60,0.85)';
  g.lineWidth = Math.max(2, W / 90);
  g.strokeRect(0, 0, W, H);
};

/** Wind-animated 4-corner cloth mesh (corners: [BL, BR, TR, TL] in local XY, +Z belly).
 *  Call mesh.update(t, sunDir, sunColor, cam, strength) each frame for wind ripple & backlight glow. */
export const cloth3D = (opts = {}) => {
  const [A, B, C, D] = opts.corners || [[0, 0], [2.4, 0], [2.2, 3.0], [0, 2.8]];
  const [nu, nv] = opts.seg || [20, 20];
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const x0 = A[0] + (B[0] - A[0]) * u, y0 = A[1] + (B[1] - A[1]) * u;
      const x1 = D[0] + (C[0] - D[0]) * u, y1 = D[1] + (C[1] - D[1]) * u;
      pos.push(x0 + (x1 - x0) * v, y0 + (y1 - y0) * v, 0);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const width = Math.max(0.1, Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(C[0] - D[0], C[1] - D[1]));
  const height = Math.max(0.1, Math.hypot(D[0] - A[0], D[1] - A[1]), Math.hypot(C[0] - B[0], C[1] - B[1]));
  const [W, H] = opts.px || [512, Math.max(128, Math.round(512 * Math.min(2, height / width)))];
  const { canvas, ctx } = makeCanvas(W, H);
  const painter = opts.draw || sailCanvas({ color: opts.color });
  if (ctx) painter(ctx, W, H);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap: opts.normalMap || null,
    roughness: opts.roughness ?? 0.90,
    metalness: 0.0,
    alphaTest: opts.cutout ? 0.5 : 0,
    side: opts.side ?? THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  if (opts.normalMap) mat.normalScale.setScalar(opts.normalScale ?? 0.16);

  const belly = opts.belly ?? 0.45;
  const U = {
    uT: { value: 0 },
    uVi: { value: belly },
    uVt: { value: opts.wind ?? 0.5 },
    uW: { value: width },
    uH: { value: height },
    uTrans: { value: new THREE.Color(0, 0, 0) },
    uCaida: { value: opts.droop ?? 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform float uT, uVi, uVt, uW, uH, uCaida;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float su = uv.x, sv = uv.y;
        float ola = 1.0 + uVt * 0.07 * sin(uT * 1.6 + su * 4.0 + sv * 2.0);
        float fl = uVt * 0.05 * sin(uT * 8.5 - su * 14.0 + sv * 5.0) * pow(su, 3.0);
        float zz = uVi * sin(PI * su) * sin(PI * mix(0.15, 1.0, sv)) * ola + fl;
        float dzu = uVi * PI * cos(PI * su) * sin(PI * mix(0.15, 1.0, sv)) * ola
          + uVt * 0.05 * (-14.0 * cos(uT * 8.5 - su * 14.0 + sv * 5.0) * pow(su, 3.0));
        float dzv = uVi * PI * 0.85 * sin(PI * su) * cos(PI * mix(0.15, 1.0, sv)) * ola;
        objectNormal = normalize(vec3(-dzu / max(uW, 0.01), -dzv / max(uH, 0.01), 1.0));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.z += zz;
        transformed.y -= uCaida * zz * 0.3;`);
    sh.fragmentShader = 'uniform vec3 uTrans;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += uTrans * diffuseColor.rgb;',
    );
  };
  mat.customProgramCacheKey = () => 'cloth3D_v1';

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  if (opts.noInk) mesh.layers.set(NOINK);

  // Optional stitched perimeter bolt-rope matching the static belly curve
  if (opts.edgeRope > 0) {
    const P = (u, v) => {
      const x0 = A[0] + (B[0] - A[0]) * u, y0 = A[1] + (B[1] - A[1]) * u;
      const x1 = D[0] + (C[0] - D[0]) * u, y1 = D[1] + (C[1] - D[1]) * u;
      return new THREE.Vector3(
        x0 + (x1 - x0) * v,
        y0 + (y1 - y0) * v,
        belly * Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.15 + 0.85 * v)),
      );
    };
    const pts = [];
    for (let i = 0; i <= 10; i++) pts.push(P(0, 1 - i / 10));
    for (let i = 1; i <= 18; i++) pts.push(P(i / 18, 0));
    for (let i = 1; i <= 10; i++) pts.push(P(1, i / 10));
    for (let i = 1; i <= 17; i++) pts.push(P(1 - i / 18, 1));
    const ropeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 100, opts.edgeRope, 6, true),
      new THREE.MeshStandardMaterial({ color: opts.edgeRopeColor ?? '#b8955f', roughness: 0.9 }),
    );
    ropeMesh.castShadow = true;
    ropeMesh.userData.sinTinta = true;
    mesh.add(ropeMesh);
  }

  const _n = new THREE.Vector3(), _wp = new THREE.Vector3(), _q = new THREE.Quaternion();
  const _vc = new THREE.Vector3(), _sol = new THREE.Vector3(), _col = new THREE.Color();

  mesh.update = (t, sunDir = null, sunColor = '#fff0d6', cam = null, strength = 0.45) => {
    U.uT.value = t;
    if (!sunDir || !cam) {
      U.uTrans.value.setRGB(0, 0, 0);
      return;
    }
    mesh.updateWorldMatrix(true, false);
    mesh.getWorldPosition(_wp);
    mesh.getWorldQuaternion(_q);
    _n.set(0, 0, 1).applyQuaternion(_q);
    if (Array.isArray(sunDir)) _sol.set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    else _sol.copy(sunDir).normalize();
    const cp = cam.position || (Array.isArray(cam) ? new THREE.Vector3(...cam) : _wp);
    const lc = Math.sign(_n.dot(_vc.copy(cp).sub(_wp)));
    const ls = _n.dot(_sol);
    const k = lc * ls < 0 ? Math.abs(ls) * strength : 0;
    _col.set(sunColor);
    U.uTrans.value.copy(_col).multiplyScalar(k);
  };

  if (opts.parent) opts.parent.add(mesh);
  return mesh;
};

// ---------------- Single-draw-call Catenary Ropes, Coils & Ratlines ----------------
const _v3 = (p) => (p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2]));

/** Shared time uniform (seconds) for subtle wind sway on all ropeMat() ropes. */
export const ROPE_TIME = { value: 0 };

/** Hanging catenary (parabolic sag) polyline from `a` to `b` with centre drop `sag` (m). */
export const catenary = (a, b, sag = 0.05, n = 16) => {
  const A = _v3(a), B = _v3(b), out = [];
  const segs = Math.max(2, n);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = A.clone().lerp(B, t);
    pt.y -= 4 * sag * t * (1 - t);
    out.push(pt);
  }
  return out;
};

/** Twisted-strand procedural rope material with pinned-end wind sway (`aS = sin(pi * u)`). */
export const ropeMat = (color = '#c9a46a', opts = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: opts.roughness ?? 0.85, metalness: 0.0 });
  const U = {
    uPaso: { value: opts.pitch ?? 0.03 },
    uCon: { value: opts.contrast ?? 0.35 },
    uVai: { value: opts.sway ?? 0.018 },
    uTC: ROPE_TIME,
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec2 vUvC; attribute float aS; uniform float uVai, uTC;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vUvC = uv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += vec3(
          sin(uTC * 1.3 + position.y * 0.35 + position.x * 0.2),
          0.25 * sin(uTC * 0.9 + position.z),
          cos(uTC * 1.05 + position.x * 0.3)
        ) * uVai * aS;`);
    sh.fragmentShader = 'varying vec2 vUvC; uniform float uPaso, uCon;\n' + sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        float h = fract(vUvC.x / max(uPaso, 0.002) + vUvC.y * 3.0);
        float cord = smoothstep(0.0, 0.18, h) * smoothstep(1.0, 0.7, h);
        diffuseColor.rgb *= mix(1.0 - uCon, 1.0, cord);
      }`,
    );
  };
  m.customProgramCacheKey = () => `ropeMat_${opts.pitch ?? 0.03}_${opts.contrast ?? 0.35}_${opts.sway ?? 0.018}`;
  return m;
};

/** Batches ropes, hanging lines, flat deck coils, and rigging ratlines into 1 draw call via mergeGeos. */
export class RopeBatch {
  constructor() {
    this.geos = [];
  }

  line(pts, r = 0.012, radialSegs = 6) {
    if (!pts || pts.length < 2) return this;
    const vecs = pts.map(_v3);
    const curve = new THREE.CatmullRomCurve3(vecs);
    const L = Math.max(0.01, curve.getLength());
    const seg = Math.max(2, Math.min(360, Math.ceil(L / 0.25) + vecs.length));
    const g = new THREE.TubeGeometry(curve, seg, r, radialSegs, false);
    const uv = g.attributes.uv;
    const aS = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      aS[i] = Math.sin(Math.PI * u);
      uv.setX(i, u * L);
    }
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    this.geos.push(g);
    return this;
  }

  rope(a, b, opts = {}) {
    return this.line(catenary(a, b, opts.sag ?? 0.04, opts.segs ?? 12), opts.r ?? 0.012, opts.radialSegs ?? 6);
  }

  /** Flat coiled rope on floor/deck with trailing tail. */
  coil(center, R = 0.35, turns = 6, r = 0.018) {
    const C = _v3(center);
    const pts = [];
    const total = Math.max(12, Math.round(turns * 24));
    for (let i = 0; i <= total; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rr = R - (i / total) * (R - 2.4 * r * 1.2) * 0.85;
      pts.push(new THREE.Vector3(
        C.x + Math.cos(a) * rr,
        C.y + r + 0.002 * Math.sin(i * 0.7) + (i % 48 < 24 ? 0 : 0.18 * r),
        C.z + Math.sin(a) * rr,
      ));
    }
    pts.reverse();
    const end = pts[pts.length - 1].clone();
    pts.push(
      end.clone().add(new THREE.Vector3(R * 0.5, 0, R * 0.25)),
      end.clone().add(new THREE.Vector3(R * 1.05, 0, R * 0.15)),
    );
    return this.line(pts.reverse(), r, 7);
  }

  /** Horizontal climbing rungs between two shrouds (a0->a1 and b0->b1) spaced every `step` m. */
  ratlines(a0, a1, b0, b1, step = 0.42, r = 0.008) {
    const A0 = _v3(a0), A1 = _v3(a1), B0 = _v3(b0), B1 = _v3(b1);
    const n = Math.floor(A0.distanceTo(A1) / Math.max(0.05, step));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      this.rope(A0.clone().lerp(A1, t), B0.clone().lerp(B1, t), { sag: 0.012, r });
    }
    return this;
  }

  build(mat, opts = {}) {
    const geo = this.geos.length ? mergeGeos(this.geos) : new THREE.BufferGeometry();
    for (const g of this.geos) g.dispose();
    this.geos = [];
    const m = new THREE.Mesh(geo, mat || ropeMat());
    m.castShadow = opts.castShadow ?? true;
    m.receiveShadow = opts.receiveShadow ?? true;
    m.userData.sinTinta = true;
    if (opts.noInk) m.layers.set(NOINK);
    if (opts.parent) opts.parent.add(m);
    return m;
  }
}
