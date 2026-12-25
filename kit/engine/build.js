// Geometry helpers, world-scaled UV boxes, 3D struts, static Batch merger, and camera sight-line culling.
// Zero external BufferGeometryUtils dependency.
import * as THREE from './lib/three.module.js';
import { NOINK } from './ink.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Add a mesh with shadows enabled by default. */
export const add = (geo, mat, x = 0, y = 0, z = 0, parent, opts = {}) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (parent) parent.add(m);
  return m;
};

/** Quad a,b,c,d counter-clockwise seen from its front; UV (u0,v0) at a, (u1,v1) at c. */
export const quad = (a, b, c, d, u1 = 1, v1 = 1, u0 = 0, v0 = 0) => {
  const g = new THREE.BufferGeometry();
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3, 4, 5].flatMap(() => [n.x, n.y, n.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  return g;
};

export const tri = (a, b, c) => {
  const g = new THREE.BufferGeometry();
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c].flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2].flatMap(() => [n.x, n.y, n.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  return g;
};

/** Self-contained non-indexed geometry merger (position, normal, uv + shared extra float attrs) -> 1 BufferGeometry. */
export const mergeGeos = (geos) => {
  const list = geos.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (list.length === 0) return new THREE.BufferGeometry();
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  // Preserve any extra float attributes present across all merged geometries (e.g. aS for RopeBatch, color)
  const extraNames = Object.keys(list[0].attributes).filter(
    (k) => k !== 'position' && k !== 'normal' && k !== 'uv'
      && list.every((g) => g.attributes[k] && g.attributes[k].itemSize === list[0].attributes[k].itemSize),
  );
  const extras = extraNames.map((name) => ({
    name,
    itemSize: list[0].attributes[name].itemSize,
    arr: new Float32Array(total * list[0].attributes[name].itemSize),
  }));
  let off = 0;
  for (const g of list) {
    const p = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const i3 = (off + i) * 3, i2 = (off + i) * 2;
      pos[i3] = p.getX(i); pos[i3 + 1] = p.getY(i); pos[i3 + 2] = p.getZ(i);
      nor[i3] = n ? n.getX(i) : 0; nor[i3 + 1] = n ? n.getY(i) : 1; nor[i3 + 2] = n ? n.getZ(i) : 0;
      uv[i2] = u ? u.getX(i) : 0; uv[i2 + 1] = u ? u.getY(i) : 0;
    }
    for (const ex of extras) {
      const src = g.attributes[ex.name];
      const sz = ex.itemSize;
      for (let i = 0; i < p.count; i++) {
        for (let c = 0; c < sz; c++) ex.arr[(off + i) * sz + c] = src.array[i * sz + c];
      }
    }
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (const ex of extras) out.setAttribute(ex.name, new THREE.BufferAttribute(ex.arr, ex.itemSize));
  return out;
};

/** Axis-aligned box from min to max, texture tiled every `tile` metres (0 = one image per face). */
export const boxGeo = (min, max, tile = 0, bottom = false) => {
  const [x0, y0, z0] = [min.x, min.y, min.z], [x1, y1, z1] = [max.x, max.y, max.z];
  const t = (a) => (tile ? a / tile : 1);
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const faces = [
    quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), t(w), t(h)),
    quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), t(w), t(h)),
    quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), t(d), t(h)),
    quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), t(d), t(h)),
    quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), t(w), t(d)),
  ];
  if (bottom) faces.push(quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), t(w), t(d)));
  return mergeGeos(faces);
};

/** Centred BoxGeometry with world-scaled UVs per face (1 texture repeat per `tile` metres).
 *  Keep default rx=1, ry=1 in pbrMat() when using tbox()! */
export const tbox = (w, h, d, tile = 2) => {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const kTile = tile > 0 ? tile : 1;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / kTile, (uv.getY(i) * dims[f][1]) / kTile);
    }
  }
  return g;
};

const _upY = new THREE.Vector3(0, 1, 0);
/** Box-section 3D strut between two points with world-scaled UVs (girders, trusses, bracing). */
export const strut = (a, b, radius, mat, parent, tile = 2) => {
  const va = Array.isArray(a) ? V(...a) : a.clone();
  const vb = Array.isArray(b) ? V(...b) : b.clone();
  const dir = vb.clone().sub(va);
  const len = Math.max(1e-4, dir.length());
  const m = new THREE.Mesh(tbox(radius * 2, len, radius * 2, tile), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_upY, dir.divideScalar(len));
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
};

/** Static geometry batcher with nested local transform stack (.scope / .put / .box / .cyl / .sphere).
 *  Merges all parts sharing a material into 1 draw call (huge speedup on GPU & SwiftShader). */
export class Batch {
  constructor() {
    this.groups = new Map();
    this._obj = new THREE.Object3D();
    this._base = new THREE.Matrix4();
    this._tmpMat = new THREE.Matrix4();
  }
  add(geo, mat, cast = true) {
    const key = `${mat.uuid}_${cast ? 1 : 0}`;
    let entry = this.groups.get(key);
    if (!entry) {
      entry = { mat, cast, geos: [] };
      this.groups.set(key, entry);
    }
    entry.geos.push(geo);
    return this;
  }
  /** Push a local transform frame (pos, rot, scale) onto the stack while running `fn(this)`. */
  scope(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, fn = null) {
    const cb = typeof scale === 'function' ? scale : (typeof rot === 'function' ? rot : fn);
    const p = Array.isArray(pos) ? pos : [0, 0, 0];
    const r = Array.isArray(rot) ? rot : [0, 0, 0];
    const s = typeof scale === 'function' ? 1 : scale;
    const prev = this._base.clone();
    const T = this._obj;
    T.position.set(p[0] || 0, p[1] || 0, p[2] || 0);
    T.rotation.set(r[0] || 0, r[1] || 0, r[2] || 0);
    if (Array.isArray(s)) T.scale.set(s[0] ?? 1, s[1] ?? 1, s[2] ?? 1);
    else T.scale.setScalar(typeof s === 'number' ? s : 1);
    T.updateMatrix();
    this._base = prev.clone().multiply(T.matrix);
    if (typeof cb === 'function') cb(this);
    this._base = prev;
    return this;
  }
  /** Clone, normalize, transform by current stack + local (pos, rot, scale), and queue into material batch. */
  put(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, cast = true) {
    const T = this._obj;
    T.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
    T.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    if (Array.isArray(scale)) T.scale.set(scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1);
    else T.scale.setScalar(typeof scale === 'number' ? scale : 1);
    T.updateMatrix();
    const q = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!q.attributes.normal) q.computeVertexNormals();
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    q.clearGroups();
    this._tmpMat.multiplyMatrices(this._base, T.matrix);
    q.applyMatrix4(this._tmpMat);
    return this.add(q, mat, cast);
  }
  box(w, h, d, mat, x = 0, y = 0, z = 0, bevel = 0.02, rot = [0, 0, 0], cast = true) {
    const g = bevel > 0 ? bevelBox(w, h, d, bevel) : new THREE.BoxGeometry(w, h, d);
    this.put(g, mat, [x, y, z], rot, 1, cast);
    g.dispose();
    return this;
  }
  cyl(r, h, mat, x = 0, y = 0, z = 0, rot = [0, 0, 0], segs = 16, rTop = undefined, cast = true) {
    const g = new THREE.CylinderGeometry(rTop ?? r, r, h, segs);
    this.put(g, mat, [x, y, z], rot, 1, cast);
    g.dispose();
    return this;
  }
  sphere(r, mat, x = 0, y = 0, z = 0, scale = [1, 1, 1], cast = true) {
    const g = new THREE.SphereGeometry(r, 14, 10);
    this.put(g, mat, [x, y, z], [0, 0, 0], scale, cast);
    g.dispose();
    return this;
  }
  build(parent) {
    const meshes = [];
    for (const { mat, cast, geos } of this.groups.values()) {
      const m = new THREE.Mesh(mergeGeos(geos), mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      if (parent) parent.add(m);
      meshes.push(m);
    }
    this.groups.clear();
    return meshes;
  }
  buildGroup(parent = null) {
    const g = new THREE.Group();
    this.build(g);
    if (parent) parent.add(g);
    return g;
  }
}

/** Sample camera frustum sight-line rays across every shot so obstructing houses/trees can be culled. */
export const sightLines = (shots, camAt, step = 2) => {
  const out = [];
  for (const s of shots) {
    for (let f = Math.max(0, s.a - 4); f <= s.b + 4; f += step) {
      const c = camAt(f);
      const o = V(...c.pos), look = V(...c.look);
      const fw = look.clone().sub(o), len = fw.length();
      if (len < 1e-3) continue;
      fw.divideScalar(len);
      const rt = fw.clone().cross(V(0, 1, 0)).normalize();
      if (rt.lengthSq() < 1e-4) continue;
      const up = rt.clone().cross(fw);
      const ty = Math.tan(((c.fov || 40) * Math.PI) / 360), tx = ty * (9 / 16);
      for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]]) {
        out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty).normalize(), len, core: sx === 0 && sy === 0 });
      }
    }
  }
  return out;
};

const _ray = new THREE.Ray(), _hit = new THREE.Vector3();
/** Returns true if an axis-aligned Box3 intersects any camera sight-line before its target. */
export const hitsSightLine = (box3, rays, margin = 0.5) => {
  const b = margin ? box3.clone().expandByScalar(margin) : box3;
  for (const r of rays) {
    if (b.containsPoint(r.o)) return true;
    _ray.set(r.o, r.d);
    if (_ray.intersectBox(b, _hit) && _hit.distanceTo(r.o) < r.len - 0.5) return true;
  }
  return false;
};

// ---------------- Sculpted 3D World & Architectural Builders ----------------

const mkRng = (seed = 1) => {
  let s = (Math.floor(seed * 1664525) + 1013904223) >>> 0;
  return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
};

/** Recompute world-scaled box-projected UVs on any BufferGeometry (tile metres per repeat). */
const boxProjectUv = (geo, tile = 2) => {
  const k = tile > 0 ? tile : 1;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    if (ay >= ax && ay >= az) { uv[i * 2] = x / k; uv[i * 2 + 1] = z / k; }
    else if (ax >= az) { uv[i * 2] = z / k; uv[i * 2 + 1] = y / k; }
    else { uv[i * 2] = x / k; uv[i * 2 + 1] = y / k; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
};

/** Chamfered/beveled 3D box catching specular highlights and clean InkPass creases (counters, crates, steps, frames). */
export const bevelBox = (w, h, d, bevel = 0.04, tile = 2) => {
  const b = Math.min(bevel, Math.min(w, h, d) * 0.22);
  if (b <= 1e-4) return tbox(w, h, d, tile);
  const iw = Math.max(0.01, w - 2 * b), ih = Math.max(0.01, h - 2 * b), id = Math.max(0.01, d - 2 * b);
  const sh = new THREE.Shape();
  sh.moveTo(-iw / 2, -ih / 2);
  sh.lineTo(iw / 2, -ih / 2);
  sh.lineTo(iw / 2, ih / 2);
  sh.lineTo(-iw / 2, ih / 2);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: id,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
  });
  g.center();
  g.computeVertexNormals();
  return boxProjectUv(g, tile);
};

/** Organic stratified 3D cliff / boulder geometry (replaces vertical flat cubes). */
export const cliffRock3D = (w = 6, h = 5, d = 4, opts = {}) => {
  const { seed = 1, boulder = false, rough = 0.24, strata = 2.6, taper = 0.28, tile = 3, faceted = true } = opts;
  const r = mkRng(seed);
  const ph1 = r() * 6.28, ph2 = r() * 6.28, ph3 = r() * 6.28;
  let g = boulder
    ? new THREE.IcosahedronGeometry(0.5, 2)
    : new THREE.BoxGeometry(w, h, d, Math.max(3, Math.round(w / 1.4)), Math.max(4, Math.round(h / 1.1)), Math.max(3, Math.round(d / 1.4)));
  if (boulder) g.scale(w, h, d);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const yn = (y / Math.max(0.01, h)) + 0.5; // 0 bottom .. 1 top
    const topK = boulder ? 1 : (1 - taper * yn * yn);
    const ledge = Math.sin(y * strata + ph1) * 0.45 + Math.cos(x * 0.85 + z * 0.72 + ph2) * 0.55;
    const detail = Math.sin(x * 1.9 - y * 1.3 + ph3) * Math.cos(z * 1.7 + ph1) * 0.35;
    const disp = 1 + rough * (ledge + detail);
    x *= topK * disp;
    z *= topK * disp;
    if (!boulder && yn > 0.05) y += rough * 0.35 * h * 0.2 * detail;
    else if (boulder) y *= 1 + rough * 0.45 * detail;
    pos.setXYZ(i, x, y, z);
  }
  if (faceted && g.index) g = g.toNonIndexed();
  g.computeVertexNormals();
  return boxProjectUv(g, tile);
};

/** Sculpted multi-tier organic 3D pine tree (tapered trunk + 4 irregular notched tiers; zero bare smooth cones). */
export const pineTree3D = (opts = {}) => {
  const {
    height = 6.2,
    radius = 1.65,
    seed = 1,
    trunkMat = new THREE.MeshLambertMaterial({ color: '#6e4a2f' }),
    foliageMat = new THREE.MeshLambertMaterial({ color: '#3f7a38' }),
    foliageMatAlt = null,
    parent = null,
  } = opts;
  const r = mkRng(seed);
  const g = new THREE.Group();
  const trunkH = height * 0.34;
  add(new THREE.CylinderGeometry(radius * 0.11, radius * 0.19, trunkH, 8), trunkMat, 0, trunkH * 0.5, 0, g);
  add(new THREE.ConeGeometry(radius * 0.28, trunkH * 0.28, 7), trunkMat, 0, trunkH * 0.14, 0, g);

  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const tr = radius * (1.0 - frac * 0.56) * (0.94 + r() * 0.14);
    const th = height * (0.34 - frac * 0.05);
    const ty = trunkH * 0.78 + t * (height * 0.185) + th * 0.35;
    const cone = new THREE.ConeGeometry(tr, th, 9, 2);
    const pos = cone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const radDist = Math.hypot(px, pz);
      if (radDist > 0.05) {
        const ang = Math.atan2(pz, px);
        const notch = 1 + 0.18 * Math.sin(ang * 5 + t * 2.1 + seed) + 0.10 * Math.cos(ang * 3 - t);
        const droop = py < 0 ? -0.14 * tr * (0.5 + 0.5 * Math.sin(ang * 4 + seed)) : 0;
        pos.setXYZ(i, px * notch, py + droop, pz * notch);
      }
    }
    cone.computeVertexNormals();
    const mat = (t % 2 === 1 && foliageMatAlt) ? foliageMatAlt : foliageMat;
    const m = add(cone, mat, (r() - 0.5) * 0.12, ty, (r() - 0.5) * 0.12, g);
    m.rotation.set((r() - 0.5) * 0.08, r() * Math.PI * 2, (r() - 0.5) * 0.08);
  }
  if (parent) parent.add(g);
  return g;
};

/** Sculpted organic 3D leafy tree (tapered trunk + 3 forked limbs + displaced overlapping canopy puffs). */
export const leafyTree3D = (opts = {}) => {
  const {
    height = 5.4,
    radius = 1.8,
    seed = 1,
    trunkMat = new THREE.MeshLambertMaterial({ color: '#6b472d' }),
    foliageMat = new THREE.MeshLambertMaterial({ color: '#4f8c3c' }),
    foliageMatAlt = null,
    parent = null,
  } = opts;
  const r = mkRng(seed);
  const g = new THREE.Group();
  const trunkH = height * 0.52;
  add(new THREE.CylinderGeometry(radius * 0.10, radius * 0.18, trunkH, 8), trunkMat, 0, trunkH * 0.5, 0, g);
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI * 2 + r() * 0.6;
    const br = add(new THREE.CylinderGeometry(radius * 0.05, radius * 0.08, trunkH * 0.55, 6), trunkMat,
      Math.cos(a) * radius * 0.25, trunkH * 0.92, Math.sin(a) * radius * 0.25, g);
    br.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
  }
  const puffs = [
    [0, height * 0.78, 0, 0.74],
    [0.52, height * 0.66, 0.28, 0.56],
    [-0.50, height * 0.68, 0.24, 0.58],
    [0.14, height * 0.65, -0.52, 0.55],
    [-0.36, height * 0.63, -0.38, 0.50],
    [0.34, height * 0.84, -0.18, 0.48],
    [-0.26, height * 0.85, 0.26, 0.46],
  ];
  puffs.forEach(([ox, oy, oz, kr], idx) => {
    const geo = new THREE.IcosahedronGeometry(radius * kr, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const j = 1 + 0.14 * Math.sin(px * 4 + idx + seed) * Math.cos(pz * 4 - py * 3);
      pos.setXYZ(i, px * j, py * 0.84 * j, pz * j);
    }
    geo.computeVertexNormals();
    const mat = (idx % 2 === 1 && foliageMatAlt) ? foliageMatAlt : foliageMat;
    add(geo, mat, ox * radius, oy, oz * radius, g);
  });
  if (parent) parent.add(g);
  return g;
};

/** Procedural 3D building with real depth: stepped plinth, timber beams, recessed 3D windows with sills/shutters,
 *  recessed 3D doorway with step, gabled overhang roof with rafter tails, and optional chimney. Faces +Z. */
export const building3D = (opts = {}) => {
  const {
    w = 5.4, h = 4.6, d = 4.6,
    floors = 2, cols = 2,
    wallMat = new THREE.MeshLambertMaterial({ color: '#f2e5cb' }),
    roofMat = new THREE.MeshLambertMaterial({ color: '#b84930' }),
    timberMat = new THREE.MeshLambertMaterial({ color: '#5c3c24' }),
    stoneMat = new THREE.MeshLambertMaterial({ color: '#8e8a84' }),
    shutterMat = new THREE.MeshLambertMaterial({ color: '#456f54' }),
    glassMat = null,
    litWindows = false,
    door = true,
    chimney = true,
    parent = null,
  } = opts;

  const g = new THREE.Group();
  const paneMat = glassMat || (litWindows
    ? new THREE.MeshStandardMaterial({ color: '#ffe9a6', emissive: '#ffaa38', emissiveIntensity: 2.2, roughness: 0.2 })
    : new THREE.MeshLambertMaterial({ color: '#2b384d' }));

  // 1. Stepped stone plinth (grounds building into terrain for crisp SSAO)
  const plinthH = 0.34;
  add(bevelBox(w + 0.26, plinthH, d + 0.26, 0.04, 2), stoneMat, 0, plinthH / 2, 0, g);

  // 2. Main wall core
  add(tbox(w, h, d, 2.5), wallMat, 0, plinthH + h / 2, 0, g);

  // 3. Projecting 3D timber corner posts & floor belt beams (+0.07 m proud of wall)
  const postW = 0.20;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(tbox(postW, h + 0.04, postW, 2), timberMat, sx * (w / 2 - 0.02), plinthH + h / 2, sz * (d / 2 - 0.02), g);
  }
  for (let fl = 1; fl <= floors; fl++) {
    const by = plinthH + (fl / floors) * h;
    add(tbox(w + 0.16, 0.16, d + 0.16, 2), timberMat, 0, by, 0, g);
  }

  // Helper: true 3D projecting window assembly (recessed pane + 3D frame + thick sill + angled shutters)
  const addWindow = (wx, wy, wz, rotY) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    g.add(wg);
    const ww = 0.82, wh = 1.02;
    add(new THREE.BoxGeometry(ww, wh, 0.04), paneMat, 0, 0, 0.02, wg, { cast: false });
    // Projecting outer wooden frame
    add(tbox(ww + 0.16, 0.10, 0.12, 1), timberMat, 0, wh / 2 + 0.03, 0.05, wg);
    add(tbox(0.09, wh, 0.11, 1), timberMat, -ww / 2 - 0.03, 0, 0.05, wg);
    add(tbox(0.09, wh, 0.11, 1), timberMat, ww / 2 + 0.03, 0, 0.05, wg);
    // Mullion crossbars
    add(new THREE.BoxGeometry(ww, 0.045, 0.07), timberMat, 0, 0.04, 0.05, wg, { cast: false });
    add(new THREE.BoxGeometry(0.045, wh, 0.07), timberMat, 0, 0, 0.05, wg, { cast: false });
    // Thick projecting sill
    add(bevelBox(ww + 0.28, 0.12, 0.22, 0.02, 1), stoneMat, 0, -wh / 2 - 0.04, 0.09, wg);
    // Open angled 3D shutters flanking window
    for (const side of [-1, 1]) {
      const sh = add(tbox(0.32, wh, 0.05, 1), shutterMat, side * (ww / 2 + 0.21), 0, 0.08, wg);
      sh.rotation.y = -side * 0.28;
    }
  };

  const flH = h / floors;
  for (let fl = 0; fl < floors; fl++) {
    const wy = plinthH + fl * flH + flH * 0.54;
    for (let c = 0; c < cols; c++) {
      const wx = cols === 1 ? 0 : (-0.32 + (c / (cols - 1)) * 0.64) * w;
      if (door && fl === 0 && c === Math.floor(cols / 2)) continue;
      addWindow(wx, wy, d / 2, 0);
      addWindow(wx, wy, -d / 2, Math.PI);
    }
    // Side windows on +/-X faces
    addWindow(w / 2, wy, 0, Math.PI / 2);
    addWindow(-w / 2, wy, 0, -Math.PI / 2);
  }

  // 4. Recessed/protruding 3D doorway with threshold step on +Z
  if (door) {
    const dw = 1.04, dh = Math.min(2.15, flH * 0.86);
    const dx = cols % 2 === 1 ? 0 : (-0.32 + (Math.floor(cols / 2) / Math.max(1, cols - 1)) * 0.64) * w;
    add(bevelBox(dw + 0.44, 0.24, 0.58, 0.03, 1.5), stoneMat, dx, 0.12, d / 2 + 0.22, g);
    add(tbox(dw, dh, 0.06, 1.5), timberMat, dx, plinthH + dh / 2, d / 2 + 0.02, g);
    add(tbox(dw + 0.22, 0.14, 0.16, 1), timberMat, dx, plinthH + dh + 0.05, d / 2 + 0.07, g);
    for (const s of [-1, 1]) add(tbox(0.12, dh, 0.16, 1), timberMat, dx + s * (dw / 2 + 0.05), plinthH + dh / 2, d / 2 + 0.07, g);
  }

  // 5. Pitched gabled overhang roof with triangular gable ends & projecting rafter tails
  const roofY = plinthH + h;
  const ridgeH = Math.max(1.35, d * 0.38);
  const ovX = 0.45, ovZ = 0.48;
  const halfSpan = d / 2 + ovZ;
  const slopeLen = Math.hypot(halfSpan, ridgeH);
  const slopeAng = Math.atan2(ridgeH, halfSpan);
  for (const sz of [-1, 1]) {
    const slab = add(bevelBox(w + ovX * 2, 0.20, slopeLen + 0.16, 0.03, 2), roofMat,
      0, roofY + ridgeH / 2 + 0.06, sz * (halfSpan / 2), g);
    slab.rotation.x = sz * slopeAng;
  }
  add(tbox(w + ovX * 2 + 0.12, 0.20, 0.24, 2), timberMat, 0, roofY + ridgeH + 0.12, 0, g);
  // Triangular gable end walls (+/-X)
  const gableSh = new THREE.Shape();
  gableSh.moveTo(-d / 2, 0); gableSh.lineTo(d / 2, 0); gableSh.lineTo(0, ridgeH); gableSh.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableSh, { depth: 0.18, bevelEnabled: false });
  gableGeo.translate(0, 0, -0.09);
  boxProjectUv(gableGeo, 2.5);
  for (const sx of [-1, 1]) {
    const gb = add(gableGeo, wallMat, sx * (w / 2 - 0.09), roofY, 0, g);
    gb.rotation.y = Math.PI / 2;
  }
  // Exposed rafter tails along front & back eaves
  const rafCount = Math.max(4, Math.round(w / 0.85));
  for (let i = 0; i <= rafCount; i++) {
    const rx = -w / 2 + (i / rafCount) * w;
    for (const sz of [-1, 1]) {
      const rf = add(tbox(0.11, 0.12, 0.56, 1), timberMat, rx, roofY - 0.02, sz * (d / 2 + 0.22), g);
      rf.rotation.x = sz * slopeAng;
    }
  }

  // 6. Optional 3D stone chimney with crown cap
  if (chimney) {
    const cx = w * 0.28, cz = -d * 0.18, ch = ridgeH + 1.15;
    add(bevelBox(0.68, ch, 0.68, 0.03, 1.5), stoneMat, cx, roofY + ch / 2 - 0.1, cz, g);
    add(bevelBox(0.84, 0.16, 0.84, 0.02, 1.5), stoneMat, cx, roofY + ch - 0.06, cz, g);
  }

  if (parent) parent.add(g);
  return g;
};

/** Soft rounded storybook 3D tree (smooth clustered spheres — zero blocky icosahedron facets, RicksClips style). */
export const storyTree3D = (opts = {}) => {
  const {
    height = 5.8,
    radius = 1.85,
    seed = 1,
    trunkMat = new THREE.MeshLambertMaterial({ color: '#6b3b20' }),
    foliageMat = new THREE.MeshLambertMaterial({ color: '#5eb43c' }),
    foliageMatAlt = null,
    parent = null,
  } = opts;
  const g = new THREE.Group();
  const trunkH = height * 0.48;
  add(new THREE.CylinderGeometry(radius * 0.11, radius * 0.18, trunkH, 10), trunkMat, 0, trunkH * 0.5, 0, g);
  const puffs = [
    [0, height * 0.74, 0, 0.72, 0],
    [0.48, height * 0.62, 0.22, 0.56, 1],
    [-0.48, height * 0.64, 0.18, 0.58, 0],
    [0.14, height * 0.62, -0.46, 0.54, 1],
    [-0.32, height * 0.60, -0.34, 0.50, 0],
    [0.24, height * 0.84, 0.10, 0.48, 1],
  ];
  for (const [ox, oy, oz, kr, alt] of puffs) {
    const m = add(new THREE.SphereGeometry(radius * kr, 18, 14), (alt && foliageMatAlt) ? foliageMatAlt : foliageMat, ox * radius, oy, oz * radius, g);
    m.scale.set(1.05, 0.88, 1.05);
  }
  g.rotation.y = seed * 1.7;
  if (parent) parent.add(g);
  return g;
};

/** Additive volumetric light shaft / god-ray plane on NOINK (window beams, overhead workshop lamps). */
export const lightShaft3D = (tex, opts = {}) => {
  const { w = 2.0, h = 4.6, x = 0, y = 2.4, z = 0, rotX = 0, rotY = 0, rotZ = 0, crossed = false, parent = null } = opts;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
  });
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rotX, rotY, rotZ);
  for (const ry of (crossed ? [0, Math.PI * 0.42] : [0])) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    pl.rotation.y = ry;
    pl.layers.set(NOINK);
    pl.userData.depthSkip = true;
    pl.renderOrder = 3;
    g.add(pl);
  }
  if (parent) parent.add(g);
  return g;
};

const _instObj = new THREE.Object3D();
const _instCol = new THREE.Color();

/** GPU-instanced scatter helper (1 draw call for dozens/hundreds of rocks, pebbles, props, trees, or crowd silhouettes).
 *  placements: Array<{ x, y?, z, rx?, ry?, rz?, s?, sx?, sy?, sz?, color? }> */
export const scatterProps3D = (geo, mat, placements = [], opts = {}) => {
  const count = placements.length;
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  im.count = count;
  im.castShadow = opts.castShadow ?? true;
  im.receiveShadow = opts.receiveShadow ?? true;
  if (opts.noInk) im.layers.set(NOINK);
  let hasColors = false;
  for (let i = 0; i < count; i++) {
    const p = placements[i];
    _instObj.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    _instObj.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    const s = p.s ?? 1;
    _instObj.scale.set(p.sx ?? s, p.sy ?? s, p.sz ?? s);
    _instObj.updateMatrix();
    im.setMatrixAt(i, _instObj.matrix);
    if (p.color !== undefined) {
      im.setColorAt(i, _instCol.set(p.color));
      hasColors = true;
    }
  }
  im.instanceMatrix.needsUpdate = true;
  if (hasColors && im.instanceColor) im.instanceColor.needsUpdate = true;
  if (opts.parent) opts.parent.add(im);
  return im;
};

/** GPU-instanced crossed grass / wildflower tuft scatter on NOINK (1 draw call for rich RicksClips meadow detail).
 *  placements: Array<{ x, y?, z, ry?, s?, color? }> */
export const scatterTufts3D = (tex, placements = [], opts = {}) => {
  const w = opts.w ?? 0.55;
  const h = opts.h ?? 0.42;
  const p1 = new THREE.PlaneGeometry(w, h);
  p1.translate(0, h * 0.48, 0);
  const p2 = new THREE.PlaneGeometry(w, h);
  p2.rotateY(Math.PI * 0.5);
  p2.translate(0, h * 0.48, 0);
  const geo = mergeGeos([p1, p2]);
  p1.dispose();
  p2.dispose();
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    alphaTest: opts.alphaTest ?? 0.45,
    side: THREE.DoubleSide,
  });
  return scatterProps3D(geo, mat, placements, {
    castShadow: opts.castShadow ?? false,
    receiveShadow: opts.receiveShadow ?? true,
    noInk: true,
    parent: opts.parent ?? null,
  });
};

// ---------- 3D Instanced Tall Wild Grass & Wildflowers (Mode D & Mode A, 1-3 draw calls) ----------
const _cTmp1 = new THREE.Color();
const _cTmp2 = new THREE.Color();
const _cTmp3 = new THREE.Color();
const _cTmp4 = new THREE.Color();
const _cMix = new THREE.Color();

function _pushDoubleTri(pos, nor, col, a, b, c, nf, nb, ca, cb, cc) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nor.push(nf[0], nf[1], nf[2], nf[0], nf[1], nf[2], nf[0], nf[1], nf[2]);
  col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
  nor.push(nb[0], nb[1], nb[2], nb[0], nb[1], nb[2], nb[0], nb[1], nb[2]);
  col.push(ca[0], ca[1], ca[2], cc[0], cc[1], cc[2], cb[0], cb[1], cb[2]);
}

function _blendedNormals(a, b, c, upBlend = 0.62) {
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const blend = (sx, sy, sz) => {
    const bx = sx * (1 - upBlend);
    const by = sy * (1 - upBlend) + upBlend;
    const bz = sz * (1 - upBlend);
    const bl = Math.hypot(bx, by, bz) || 1;
    return [bx / bl, by / bl, bz / bl];
  };
  return [blend(nx, ny, nz), blend(-nx, -ny, -nz)];
}

function _mkColorGeo(pos, nor, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** GPU-instanced 3D curved tall wild grass clumps with optional slender reed seed-spikes (1 draw call).
 *  placements: Array<{ x, y?, z, ry?, s?, sx?, sy?, sz?, color? }> */
export const scatterWildGrass3D = (placements = [], opts = {}) => {
  const height = opts.height ?? 0.68;
  const width = opts.width ?? 0.052;
  const blades = opts.blades ?? 18;
  const spread = opts.spread ?? 0.24;
  const bend = opts.bend ?? 0.46;
  const plumes = opts.plumes ?? 2;
  const seed = opts.seed ?? 1;
  const rng = mkRng(seed * 73 + 11);

  _cTmp1.set(opts.rootColor ?? '#224612');
  _cTmp2.set(opts.midColor ?? '#4d8e20');
  _cTmp3.set(opts.tipColor ?? '#8ec638');
  _cTmp4.set(opts.dryTipColor ?? '#b4ba4c');
  const plumeBase = new THREE.Color(opts.plumeBaseColor ?? '#86a43e');
  const plumeTip = new THREE.Color(opts.plumeTipColor ?? '#cec672');

  const pos = [], nor = [], col = [];
  const segs = 4;
  const tallTips = [];

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.48;
    const tier = b % 3;
    const hK = tier === 0 ? (0.30 + rng() * 0.26) : tier === 1 ? (0.58 + rng() * 0.28) : (0.82 + rng() * 0.34);
    const bh = height * hK;
    const bw = width * (tier === 0 ? (0.86 + rng() * 0.30) : (0.72 + rng() * 0.38));
    const r0 = spread * (tier === 0 ? (0.30 + rng() * 0.68) : (0.10 + rng() * 0.65));
    const bAmt = bend * (0.40 + rng() * 0.90) * (0.45 + 0.55 * hK);
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const tx = -dz, tz = dx;
    const leanSide = (rng() - 0.5) * 0.24;
    const useDry = tier === 2 && rng() < 0.30;

    const ptAt = (t) => {
      const out = r0 + bh * bAmt * (t * t);
      const sw = bh * leanSide * (t * t);
      const cx = dx * out + tx * sw;
      const cz = dz * out + tz * sw;
      const cy = bh * (t - 0.18 * bAmt * t * t * t);
      const hw = bw * 0.5 * Math.pow(Math.max(0, 1 - t), 1.18) * (1 + 0.18 * Math.sin(t * Math.PI));
      const cVal = t < 0.44
        ? _cMix.copy(_cTmp1).lerp(_cTmp2, t / 0.44)
        : _cMix.copy(_cTmp2).lerp(useDry ? _cTmp4 : _cTmp3, (t - 0.44) / 0.56);
      return {
        l: [cx - tx * hw, cy, cz - tz * hw],
        r: [cx + tx * hw, cy, cz + tz * hw],
        m: [cx, cy, cz],
        c: [cVal.r, cVal.g, cVal.b],
      };
    };

    const rings = [];
    for (let s = 0; s <= segs; s++) rings.push(ptAt(s / segs));
    for (let s = 0; s < segs; s++) {
      const a = rings[s], d = rings[s + 1];
      if (s === segs - 1) {
        const [nf, nb] = _blendedNormals(a.l, a.r, d.m, 0.64);
        _pushDoubleTri(pos, nor, col, a.l, a.r, d.m, nf, nb, a.c, a.c, d.c);
      } else {
        const [nf1, nb1] = _blendedNormals(a.l, a.r, d.r, 0.62);
        _pushDoubleTri(pos, nor, col, a.l, a.r, d.r, nf1, nb1, a.c, a.c, d.c);
        const [nf2, nb2] = _blendedNormals(a.l, d.r, d.l, 0.62);
        _pushDoubleTri(pos, nor, col, a.l, d.r, d.l, nf2, nb2, a.c, d.c, d.c);
      }
    }
    if (tier === 2) {
      tallTips.push({ hK, base: rings[segs - 1].m, tip: rings[segs].m, dx, dz, tx, tz });
    }
  }

  tallTips.sort((a, b) => b.hK - a.hK);
  for (let i = 0; i < Math.min(plumes, tallTips.length); i++) {
    const tt = tallTips[i];
    const vx = tt.tip[0] - tt.base[0], vy = tt.tip[1] - tt.base[1], vz = tt.tip[2] - tt.base[2];
    const vl = Math.hypot(vx, vy, vz) || 1;
    const ux = vx / vl, uy = vy / vl, uz = vz / vl;
    const pLen = height * 0.17;
    const pMaxW = width * 0.24;
    const nodes = 4;
    const axes = [[tt.tx, 0, tt.tz], [tt.dx * 0.65, 0.25, tt.dz * 0.65]];
    for (const [ax, ay, az] of axes) {
      for (let n = 0; n < nodes; n++) {
        const t0 = n / nodes, t1 = (n + 1) / nodes;
        const w0 = pMaxW * Math.sin(t0 * Math.PI);
        const w1 = pMaxW * Math.sin(t1 * Math.PI);
        const droop0 = -0.025 * t0 * t0, droop1 = -0.025 * t1 * t1;
        const c0 = [tt.tip[0] + ux * pLen * (t0 - 0.15), tt.tip[1] + uy * pLen * (t0 - 0.15) + droop0, tt.tip[2] + uz * pLen * (t0 - 0.15)];
        const c1 = [tt.tip[0] + ux * pLen * (t1 - 0.15), tt.tip[1] + uy * pLen * (t1 - 0.15) + droop1, tt.tip[2] + uz * pLen * (t1 - 0.15)];
        const col0 = _cMix.copy(plumeBase).lerp(plumeTip, t0);
        const k0 = [col0.r, col0.g, col0.b];
        const col1 = _cMix.copy(plumeBase).lerp(plumeTip, t1);
        const k1 = [col1.r, col1.g, col1.b];
        const l0 = [c0[0] - ax * w0, c0[1] - ay * w0, c0[2] - az * w0];
        const r0p = [c0[0] + ax * w0, c0[1] + ay * w0, c0[2] + az * w0];
        const l1 = [c1[0] - ax * w1, c1[1] - ay * w1, c1[2] - az * w1];
        const r1p = [c1[0] + ax * w1, c1[1] + ay * w1, c1[2] + az * w1];
        if (n === 0) {
          const [nf, nb] = _blendedNormals(c0, r1p, l1, 0.68);
          _pushDoubleTri(pos, nor, col, c0, r1p, l1, nf, nb, k0, k1, k1);
        } else if (n === nodes - 1) {
          const [nf, nb] = _blendedNormals(l0, r0p, c1, 0.68);
          _pushDoubleTri(pos, nor, col, l0, r0p, c1, nf, nb, k0, k0, k1);
        } else {
          const [nf1, nb1] = _blendedNormals(l0, r0p, r1p, 0.68);
          _pushDoubleTri(pos, nor, col, l0, r0p, r1p, nf1, nb1, k0, k0, k1);
          const [nf2, nb2] = _blendedNormals(l0, r1p, l1, 0.68);
          _pushDoubleTri(pos, nor, col, l0, r1p, l1, nf2, nb2, k0, k1, k1);
        }
      }
    }
  }

  const geo = _mkColorGeo(pos, nor, col);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts.rough ?? 0.90,
    metalness: 0.0,
    envMapIntensity: opts.env ?? 0.58,
    side: THREE.FrontSide,
  });

  const clumpTints = ['#ffffff', '#f0f8d8', '#e4f4ca', '#f8f2d8', '#ecf6dc'];
  const enriched = placements.map((p, i) => (
    p.color !== undefined ? p : { ...p, color: clumpTints[i % clumpTints.length] }
  ));
  return scatterProps3D(geo, mat, enriched, {
    castShadow: opts.castShadow ?? false,
    receiveShadow: opts.receiveShadow ?? true,
    noInk: opts.noInk ?? true,
    parent: opts.parent ?? null,
  });
};

/** GPU-instanced 3D wildflowers (curved stems & basal leaves + rounded 7-petal cupped blooms + golden centers, 3 draw calls).
 *  placements: Array<{ x, y?, z, ry?, s?, sx?, sy?, sz?, color? }> */
export const scatterFlowers3D = (placements = [], opts = {}) => {
  const height = opts.height ?? 0.48;
  const bloomSize = opts.bloomSize ?? 0.092;
  const blooms = opts.blooms ?? 3;
  const palette = opts.palette ?? ['#fffdf5', '#ffe038', '#ff6472', '#c292ff', '#ff96be', '#ffa438'];
  const seed = opts.seed ?? 3;
  const rng = mkRng(seed * 97 + 19);

  const sPos = [], sNor = [], sCol = [];
  const pPos = [], pNor = [], pCol = [];
  const cPos = [], cNor = [], cCol = [];

  const stemRoot = new THREE.Color('#224612');
  const stemTop = new THREE.Color('#549c24');
  const leafRoot = new THREE.Color('#285214');
  const leafTip = new THREE.Color('#74bc30');
  const petBase = new THREE.Color('#ddd6c6');
  const petTip = new THREE.Color('#ffffff');
  const cenBot = new THREE.Color(opts.centerShade ?? '#d4820c');
  const cenTop = new THREE.Color(opts.centerColor ?? '#ffe452');

  for (let l = 0; l < 5; l++) {
    const ang = (l / 5) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dx = Math.cos(ang), dz = Math.sin(ang), tx = -dz, tz = dx;
    const lh = height * (0.28 + rng() * 0.16);
    const lw = bloomSize * 0.48;
    const bendL = 0.72 + rng() * 0.3;
    const r0 = [dx * 0.02, 0.0, dz * 0.02];
    const r1 = [dx * (0.02 + lh * bendL * 0.42), lh * 0.62, dz * (0.02 + lh * bendL * 0.42)];
    const r2 = [dx * (0.02 + lh * bendL * 1.05), lh * 0.85, dz * (0.02 + lh * bendL * 1.05)];
    const bL = [r0[0] - tx * lw * 0.35, 0, r0[2] - tz * lw * 0.35];
    const bR = [r0[0] + tx * lw * 0.35, 0, r0[2] + tz * lw * 0.35];
    const mL = [r1[0] - tx * lw * 0.55, r1[1], r1[2] - tz * lw * 0.55];
    const mR = [r1[0] + tx * lw * 0.55, r1[1], r1[2] + tz * lw * 0.55];
    const c0 = [leafRoot.r, leafRoot.g, leafRoot.b];
    const cm = [(leafRoot.r + leafTip.r) * 0.5, (leafRoot.g + leafTip.g) * 0.5, (leafRoot.b + leafTip.b) * 0.5];
    const c2 = [leafTip.r, leafTip.g, leafTip.b];
    const [nf1, nb1] = _blendedNormals(bL, bR, mR, 0.65);
    _pushDoubleTri(sPos, sNor, sCol, bL, bR, mR, nf1, nb1, c0, c0, cm);
    const [nf2, nb2] = _blendedNormals(bL, mR, mL, 0.65);
    _pushDoubleTri(sPos, sNor, sCol, bL, mR, mL, nf2, nb2, c0, cm, cm);
    const [nf3, nb3] = _blendedNormals(mL, mR, r2, 0.68);
    _pushDoubleTri(sPos, sNor, sCol, mL, mR, r2, nf3, nb3, cm, cm, c2);
  }

  const bloomSpecs = [
    { hk: 1.00, lean: 0.14, ang: 0.4,  sz: 1.05, tilt: 0.42 },
    { hk: 0.78, lean: 0.34, ang: 2.55, sz: 0.90, tilt: 0.56 },
    { hk: 0.64, lean: 0.36, ang: 4.55, sz: 0.84, tilt: 0.58 },
    { hk: 0.86, lean: 0.28, ang: 5.70, sz: 0.78, tilt: 0.48 },
  ].slice(0, Math.max(1, blooms));

  const stemR = 0.011;
  const stemSegs = 3;
  const sides = 3;

  for (const sp of bloomSpecs) {
    const bh = height * sp.hk;
    const dx = Math.cos(sp.ang), dz = Math.sin(sp.ang);
    const tx = -dz, tz = dx;
    const stemPt = (t) => [
      dx * bh * sp.lean * (t * t),
      bh * (t - 0.08 * sp.lean * t * t * t),
      dz * bh * sp.lean * (t * t),
    ];

    const rings = [];
    for (let s = 0; s <= stemSegs; s++) {
      const t = s / stemSegs;
      const p = stemPt(t);
      const r = stemR * (1 - 0.25 * t);
      const colC = _cMix.copy(stemRoot).lerp(stemTop, t);
      const ring = [];
      for (let k = 0; k < sides; k++) {
        const ka = (k / sides) * Math.PI * 2;
        ring.push({ p: [p[0] + Math.cos(ka) * r, p[1], p[2] + Math.sin(ka) * r], c: [colC.r, colC.g, colC.b] });
      }
      rings.push(ring);
    }
    for (let s = 0; s < stemSegs; s++) {
      for (let k = 0; k < sides; k++) {
        const kn = (k + 1) % sides;
        const a = rings[s][k], b = rings[s][kn], c = rings[s + 1][kn], d = rings[s + 1][k];
        const [nf1] = _blendedNormals(a.p, b.p, c.p, 0.45);
        sPos.push(...a.p, ...b.p, ...c.p, ...a.p, ...c.p, ...d.p);
        sNor.push(...nf1, ...nf1, ...nf1, ...nf1, ...nf1, ...nf1);
        sCol.push(...a.c, ...b.c, ...c.c, ...a.c, ...c.c, ...d.c);
      }
    }

    const head = stemPt(1.0);
    const cosT = Math.cos(sp.tilt), sinT = Math.sin(sp.tilt);
    const upX = dx * sinT, upY = cosT, upZ = dz * sinT;
    const fwX = dx * cosT, fwY = -sinT, fwZ = dz * cosT;
    const rtX = tx, rtY = 0, rtZ = tz;
    const toWorld = (lx, ly, lz) => [
      head[0] + rtX * lx + upX * ly + fwX * lz,
      head[1] + rtY * lx + upY * ly + fwY * lz,
      head[2] + rtZ * lx + upZ * ly + fwZ * lz,
    ];

    const rad = bloomSize * sp.sz;
    const numPetals = 7;
    const cPB = [petBase.r, petBase.g, petBase.b];
    const cPM = [(petBase.r + petTip.r) * 0.55, (petBase.g + petTip.g) * 0.55, (petBase.b + petTip.b) * 0.55];
    const cPT = [petTip.r, petTip.g, petTip.b];
    for (let p = 0; p < numPetals; p++) {
      const pa = (p / numPetals) * Math.PI * 2 + sp.ang;
      const ca = Math.cos(pa), sa = Math.sin(pa);
      const px = -sa, pz = ca;
      const r0p = rad * 0.14, r1p = rad * 0.48, r2p = rad * 0.86, r3p = rad * 1.04;
      const w1 = rad * 0.25, w2 = rad * 0.22;
      const y1 = rad * 0.11, y2 = rad * 0.21, y3 = rad * 0.23;

      const v0 = toWorld(ca * r0p, 0.005, sa * r0p);
      const v1L = toWorld(ca * r1p - px * w1, y1, sa * r1p - pz * w1);
      const v1R = toWorld(ca * r1p + px * w1, y1, sa * r1p + pz * w1);
      const v2L = toWorld(ca * r2p - px * w2, y2, sa * r2p - pz * w2);
      const v2R = toWorld(ca * r2p + px * w2, y2, sa * r2p + pz * w2);
      const v3 = toWorld(ca * r3p, y3, sa * r3p);

      const [nf1, nb1] = _blendedNormals(v0, v1R, v1L, 0.72);
      _pushDoubleTri(pPos, pNor, pCol, v0, v1R, v1L, nf1, nb1, cPB, cPM, cPM);
      const [nf2, nb2] = _blendedNormals(v1L, v1R, v2R, 0.74);
      _pushDoubleTri(pPos, pNor, pCol, v1L, v1R, v2R, nf2, nb2, cPM, cPM, cPT);
      const [nf3, nb3] = _blendedNormals(v1L, v2R, v2L, 0.74);
      _pushDoubleTri(pPos, pNor, pCol, v1L, v2R, v2L, nf3, nb3, cPM, cPT, cPT);
      const [nf4, nb4] = _blendedNormals(v2L, v2R, v3, 0.74);
      _pushDoubleTri(pPos, pNor, pCol, v2L, v2R, v3, nf4, nb4, cPT, cPT, cPT);
    }

    const cr = rad * 0.30, ch = rad * 0.22;
    const cB = [cenBot.r, cenBot.g, cenBot.b];
    const cT = [cenTop.r, cenTop.g, cenTop.b];
    const apex = toWorld(0, ch + 0.006, 0);
    const domeSides = 7;
    for (let k = 0; k < domeSides; k++) {
      const a0 = (k / domeSides) * Math.PI * 2;
      const a1 = ((k + 1) / domeSides) * Math.PI * 2;
      const v0 = toWorld(Math.cos(a0) * cr, 0.01, Math.sin(a0) * cr);
      const v1 = toWorld(Math.cos(a1) * cr, 0.01, Math.sin(a1) * cr);
      const [nf] = _blendedNormals(v0, v1, apex, 0.76);
      cPos.push(...v0, ...v1, ...apex);
      cNor.push(...nf, ...nf, ...nf);
      cCol.push(...cB, ...cB, ...cT);
    }
  }

  const grp = new THREE.Group();
  const matStem = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0, envMapIntensity: 0.58 });
  const matPetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0, envMapIntensity: 0.64 });
  const matCenter = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, envMapIntensity: 0.62 });

  const noColorPlacements = placements.map(({ color, ...rest }) => rest);
  const petalPlacements = placements.map((p, i) => (
    p.color !== undefined ? p : { ...p, color: palette[i % palette.length] }
  ));

  const common = {
    castShadow: opts.castShadow ?? false,
    receiveShadow: opts.receiveShadow ?? true,
    noInk: opts.noInk ?? true,
    parent: grp,
  };
  scatterProps3D(_mkColorGeo(sPos, sNor, sCol), matStem, noColorPlacements, common);
  scatterProps3D(_mkColorGeo(pPos, pNor, pCol), matPetal, petalPlacements, common);
  scatterProps3D(_mkColorGeo(cPos, cNor, cCol), matCenter, noColorPlacements, common);
  if (opts.parent) opts.parent.add(grp);
  return grp;
};

// ---------- Stylized 3D Organic Trees (Flared Bark Trunks, Forked Boughs, Painterly Leaf & Pine Sprigs) ----------
let _leafSprigTexCache = null;
function _getLeafSprigTex() {
  if (_leafSprigTexCache) return _leafSprigTexCache;
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.needsUpdate = true;
    _leafSprigTexCache = t;
    return t;
  }
  const sz = 256;
  const cv = document.createElement('canvas');
  cv.width = sz; cv.height = sz;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, sz, sz);
  // Neutral-luminance bouquet of rounded organic leaves so vertex colors tint any season cleanly
  const leaves = [
    [128, 128, 36, 23,  0.20, '#c4d0bc'], [90, 134, 34, 22, -0.55, '#c0ccb8'],
    [166, 132, 34, 22,  0.65, '#c4d0bc'], [128, 94, 33, 21,  1.50, '#ccd8c4'],
    [128, 164, 34, 21,  1.45, '#bcc8b4'],
    [68, 102, 36, 22, -0.78, '#dfe8d8'], [188, 100, 36, 22,  0.82, '#e2ebdc'],
    [64, 158, 35, 22, -2.25, '#d8e2d2'], [192, 160, 35, 22,  2.25, '#dbe4d4'],
    [112, 60, 35, 21, -1.35, '#eaf2e4'], [150, 62, 34, 21,  1.30, '#edf5e8'],
    [102, 194, 34, 21,  1.80, '#d4dfd0'], [158, 192, 34, 21, -1.80, '#d8e2d2'],
    [44, 128, 31, 19,  0.05, '#f2f7ee'], [212, 126, 31, 19, -0.05, '#f2f7ee'],
    [84, 52,  29, 18, -0.95, '#f8fbf4'], [174, 54,  29, 18,  0.95, '#f8fbf4'],
    [128, 38, 29, 18,  1.57, '#ffffff'], [78, 198,  27, 17,  2.20, '#e4ece0'],
    [180, 198, 27, 17, -2.20, '#e4ece0'],
    [110, 112, 29, 18, -0.35, '#f4f9f0'], [148, 118, 29, 18,  0.48, '#f6fbf2'],
    [128, 144, 27, 17,  0.10, '#ecf3e6'],
  ];
  for (const [cx, cy, rx, ry, rot, col] of leaves) {
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-rx, 0);
    g.bezierCurveTo(-rx * 0.55, -ry * 1.15, rx * 0.45, -ry * 0.95, rx, 0);
    g.bezierCurveTo(rx * 0.45, ry * 0.95, -rx * 0.55, ry * 1.15, -rx, 0);
    g.closePath();
    g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _leafSprigTexCache = tex;
  return tex;
}

let _pineSprigTexCache = null;
function _getPineSprigTex() {
  if (_pineSprigTexCache) return _pineSprigTexCache;
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.needsUpdate = true;
    _pineSprigTexCache = t;
    return t;
  }
  const sz = 256;
  const cv = document.createElement('canvas');
  cv.width = sz; cv.height = sz;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, sz, sz);
  const drawFan = (cx, cy, len, spread, needles, col, baseRot) => {
    g.fillStyle = col;
    for (let i = 0; i < needles; i++) {
      const u = needles === 1 ? 0 : (i / (needles - 1)) * 2 - 1;
      const a = baseRot + u * spread;
      const nl = len * (0.76 + 0.28 * (1 - Math.abs(u)));
      const nw = len * 0.14;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, -nw * 0.45);
      g.quadraticCurveTo(nl * 0.55, -nw, nl, 0);
      g.quadraticCurveTo(nl * 0.55, nw, 0, nw * 0.45);
      g.closePath();
      g.fill();
      g.restore();
    }
  };
  drawFan(128, 128, 86, Math.PI, 16, '#bac8ba', 0);
  const tufts = [
    [128, 72, 62, 0.95, 7, '#eef5ec', -Math.PI * 0.5],
    [78, 98,  66, 0.95, 7, '#e2ece0', -Math.PI * 0.85],
    [178, 98, 66, 0.95, 7, '#e4eee2', -Math.PI * 0.15],
    [68, 146, 68, 0.95, 7, '#d6e2d4',  Math.PI * 0.82],
    [188, 146, 68, 0.95, 7, '#d8e4d6', Math.PI * 0.18],
    [98, 178, 60, 0.90, 6, '#cedbce',  Math.PI * 0.62],
    [158, 178, 60, 0.90, 6, '#d0ddd0', Math.PI * 0.38],
    [128, 118, 56, 1.30, 8, '#f6fbf4', -Math.PI * 0.5],
  ];
  for (const [x, y, l, sp, n, col, rot] of tufts) drawFan(x, y, l, sp, n, col, rot);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _pineSprigTexCache = tex;
  return tex;
}

/** Build a curved tapered organic bark limb/trunk with optional buttress root flare & cylindrical UVs. */
function _buildBranchGeo(pts, rStart, rEnd, opts = {}) {
  const { sides = 9, rootFlare = 0, seed = 1, tile = 1.6 } = opts;
  const pos = [], nor = [], uv = [];
  const n = pts.length;
  const rings = [];
  let arcLen = 0;

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = pts[i];
    if (i > 0) arcLen += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    const pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(n - 1, i + 1)];
    let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const ax = Math.abs(ty) < 0.92 ? 0 : 1, ay = Math.abs(ty) < 0.92 ? 1 : 0, az = 0;
    let bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    const cx = by * tz - bz * ty, cy = bz * tx - bx * tz, cz = bx * ty - by * tx;

    const rBase = rStart + (rEnd - rStart) * Math.pow(t, 0.85);
    const flareK = rootFlare > 0 && t < 0.28 ? rootFlare * Math.pow(1 - t / 0.28, 2.0) : 0;
    const ring = [];
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const flute = flareK > 0 ? (1 + flareK * (0.65 + 0.45 * Math.cos(ang * 5 + seed * 1.7))) : 1;
      const r = rBase * flute;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = bx * ca + cx * sa, ny = by * ca + cy * sa, nz = bz * ca + cz * sa;
      ring.push({
        p: [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r],
        n: [nx, ny, nz],
        u: (k / sides) * (Math.PI * 2 * rStart / tile),
        v: arcLen / tile,
      });
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k];
      pos.push(...a.p, ...b.p, ...c.p, ...a.p, ...c.p, ...d.p);
      nor.push(...a.n, ...b.n, ...c.n, ...a.n, ...c.n, ...d.n);
      uv.push(a.u, a.v, b.u, b.v, c.u, c.v, a.u, a.v, c.u, c.v, d.u, d.v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function _mkColorUvGeo(pos, nor, col, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function _pushSprigQuad(pos, nor, col, uv, cx, cy, cz, rx, ry, rz, ux, uy, uz, nOut, cBot, cTop) {
  const a = [cx - rx - ux, cy - ry - uy, cz - rz - uz];
  const b = [cx + rx - ux, cy + ry - uy, cz + rz - uz];
  const c = [cx + rx + ux, cy + ry + uy, cz + rz + uz];
  const d = [cx - rx + ux, cy - ry + uy, cz - rz + uz];
  pos.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c);
  for (let k = 0; k < 12; k++) nor.push(nOut[0], nOut[1], nOut[2]);
  col.push(...cBot, ...cBot, ...cTop, ...cBot, ...cTop, ...cTop, ...cBot, ...cTop, ...cBot, ...cBot, ...cTop, ...cTop);
  uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1);
}

/** Stylized Broadleaf / Oak / Park Tree (flared organic bark trunk + forked boughs + billowing Ghibli leaf-sprig canopy).
 *  Supports seasonal tints via shadeColor/midColor/litColor/tipColor (summer green, autumn gold, cherry blossom!). */
export const broadleafTree3D = (opts = {}) => {
  const {
    height = 6.2,
    radius = 2.30,
    seed = 1,
    trunkMat = new THREE.MeshStandardMaterial({ color: '#785234', roughness: 0.98, metalness: 0, envMapIntensity: 0.35 }),
    shadeColor = '#1c461c',
    midColor = '#428826',
    litColor = '#8ac43a',
    tipColor = '#a8da4a',
    noInk = true,
    parent = null,
  } = opts;

  const rng = mkRng(seed * 131 + 7);
  const g = new THREE.Group();
  const trunkH = height * 0.54;
  const rBot = radius * 0.16;
  const rTop = radius * 0.072;

  const bendX = (rng() - 0.5) * radius * 0.22;
  const bendZ = (rng() - 0.5) * radius * 0.22;
  const trunkPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    trunkPts.push([
      bendX * Math.sin(t * Math.PI * 0.85),
      -0.08 + t * (trunkH + 0.08),
      bendZ * Math.pow(t, 1.3),
    ]);
  }
  const barkGeos = [_buildBranchGeo(trunkPts, rBot, rTop, { sides: 10, rootFlare: 0.65, seed })];

  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2 + (rng() - 0.5) * 0.55;
    const rl = rBot * (1.7 + rng() * 0.9);
    const dx = Math.cos(a), dz = Math.sin(a);
    barkGeos.push(_buildBranchGeo([
      [dx * rBot * 0.35, trunkH * 0.12, dz * rBot * 0.35],
      [dx * rl * 0.62, 0.14, dz * rl * 0.62],
      [dx * rl * 1.15, -0.10, dz * rl * 1.15],
    ], rBot * 0.44, rBot * 0.14, { sides: 6, seed: seed + r }));
  }

  const lobes = [];
  const topP = trunkPts[trunkPts.length - 1];
  lobes.push({ cx: topP[0], cy: height * 0.77, cz: topP[2], r: radius * 0.68, flatY: 0.78 });

  const boughCount = 5;
  for (let b = 0; b < boughCount; b++) {
    const a = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const tFork = 0.56 + (b % 2) * 0.14 + rng() * 0.08;
    const fx = bendX * Math.sin(tFork * Math.PI * 0.85);
    const fy = tFork * trunkH;
    const fz = bendZ * Math.pow(tFork, 1.3);
    const span = radius * (0.64 + rng() * 0.22);
    const rise = height * (0.16 + rng() * 0.12);
    const dx = Math.cos(a), dz = Math.sin(a);
    const pMid = [fx + dx * span * 0.56, fy + rise * 0.54, fz + dz * span * 0.56];
    const pEnd = [fx + dx * span, fy + rise, fz + dz * span];
    barkGeos.push(_buildBranchGeo([[fx, fy, fz], pMid, pEnd], rTop * 0.92, rTop * 0.34, { sides: 7, seed: seed + 10 + b }));
    lobes.push({ cx: pEnd[0], cy: pEnd[1] + radius * 0.08, cz: pEnd[2], r: radius * (0.56 + rng() * 0.14), flatY: 0.76 });
  }
  const aEx = rng() * Math.PI * 2;
  lobes.push({
    cx: topP[0] + Math.cos(aEx) * radius * 0.36,
    cy: height * 0.71,
    cz: topP[2] + Math.sin(aEx) * radius * 0.36,
    r: radius * 0.54,
    flatY: 0.78,
  });

  const trunkMesh = add(mergeGeos(barkGeos), trunkMat, 0, 0, 0, g);
  barkGeos.forEach((bg) => bg.dispose());
  if (noInk) trunkMesh.layers.set(NOINK);

  const cShade = new THREE.Color(shadeColor);
  const cMid = new THREE.Color(midColor);
  const cLit = new THREE.Color(litColor);
  const cTip = new THREE.Color(tipColor);
  const crownCy = height * 0.69;
  const crownHalfH = Math.max(0.5, height * 0.28);

  const sampleLeafCol = (y, outY, warmJitter) => {
    const hNorm = Math.max(0, Math.min(1, (y - (crownCy - crownHalfH)) / (crownHalfH * 2.0)));
    const shadeK = Math.max(0, Math.min(1, hNorm * 0.66 + (outY * 0.5 + 0.5) * 0.34 + warmJitter));
    if (shadeK < 0.42) _cMix.copy(cShade).lerp(cMid, shadeK / 0.42);
    else if (shadeK < 0.80) _cMix.copy(cMid).lerp(cLit, (shadeK - 0.42) / 0.38);
    else _cMix.copy(cLit).lerp(cTip, (shadeK - 0.80) / 0.20);
    return [_cMix.r, _cMix.g, _cMix.b];
  };

  const corePos = [], coreNor = [], coreCol = [];
  for (const lb of lobes) {
    const rawIc = new THREE.IcosahedronGeometry(lb.r * 0.54, 1);
    const ic = rawIc.index ? rawIc.toNonIndexed() : rawIc;
    const ip = ic.attributes.position;
    for (let i = 0; i < ip.count; i++) {
      const vx = ip.getX(i), vy = ip.getY(i) * lb.flatY, vz = ip.getZ(i);
      const l = Math.hypot(vx, vy, vz) || 1;
      corePos.push(lb.cx + vx, lb.cy + vy, lb.cz + vz);
      coreNor.push(vx / l, (vy / l) * 0.7 + 0.3, vz / l);
      const c = sampleLeafCol(lb.cy + vy, vy / l - 0.26, -0.18);
      coreCol.push(c[0], c[1], c[2]);
    }
    rawIc.dispose();
    if (ic !== rawIc) ic.dispose();
  }
  const coreMesh = add(
    _mkColorUvGeo(corePos, coreNor, coreCol),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, envMapIntensity: 0.40 }),
    0, 0, 0, g,
  );
  if (noInk) coreMesh.layers.set(NOINK);

  const pos = [], nor = [], col = [], uv = [];
  const cardsPerLobe = 30;
  for (const lb of lobes) {
    for (let i = 0; i < cardsPerLobe; i++) {
      const yU = 1 - (i + 0.5) / cardsPerLobe * 1.76;
      const rRing = Math.sqrt(Math.max(0.01, 1 - yU * yU));
      const phi = i * 2.399963 + seed * 3.1 + rng() * 0.45;
      const ox = Math.cos(phi) * rRing, oy = yU * lb.flatY, oz = Math.sin(phi) * rRing;
      const radK = 0.66 + rng() * 0.40;
      const cx = lb.cx + ox * lb.r * radK;
      const cy = lb.cy + oy * lb.r * radK;
      const cz = lb.cz + oz * lb.r * radK;

      let nx = ox * 0.80, ny = oy * 0.80 + 0.36, nz = oz * 0.80;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      const wJit = (rng() - 0.45) * 0.16;
      const cBot = sampleLeafCol(cy - 0.2, oy - 0.14, wJit - 0.06);
      const cTop = sampleLeafCol(cy + 0.22, oy + 0.12, wJit + 0.06);
      const wSz = lb.r * (0.48 + rng() * 0.20);
      const hSz = wSz * (0.86 + rng() * 0.16);

      for (let q = 0; q < 2; q++) {
        const ya = phi + q * 1.52 + (rng() - 0.5) * 0.5;
        const tilt = (rng() - 0.5) * 0.95;
        const roll = (rng() - 0.5) * 2.2;
        const cr = Math.cos(roll), sr = Math.sin(roll);
        const bRx = Math.cos(ya), bRy = 0, bRz = Math.sin(ya);
        const bUx = -Math.sin(ya) * Math.sin(tilt), bUy = Math.cos(tilt), bUz = Math.cos(ya) * Math.sin(tilt);
        const rx = (bRx * cr + bUx * sr) * wSz;
        const ry = (bRy * cr + bUy * sr) * wSz;
        const rz = (bRz * cr + bUz * sr) * wSz;
        const ux = (-bRx * sr + bUx * cr) * hSz;
        const uy = (-bRy * sr + bUy * cr) * hSz;
        const uz = (-bRz * sr + bUz * cr) * hSz;
        _pushSprigQuad(pos, nor, col, uv, cx, cy, cz, rx, ry, rz, ux, uy, uz, [nx, ny, nz], cBot, cTop);
      }
    }
  }

  const fGeo = _mkColorUvGeo(pos, nor, col, uv);
  const fMat = new THREE.MeshStandardMaterial({
    map: opts.leafTex ?? _getLeafSprigTex(),
    vertexColors: true,
    alphaTest: 0.42,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.54,
    side: THREE.FrontSide,
  });
  const fMesh = add(fGeo, fMat, 0, 0, 0, g);
  if (noInk) fMesh.layers.set(NOINK);

  if (parent) parent.add(g);
  return g;
};

/** Lush Stylized Alpine Pine / Conifer Tree (flared bark trunk + shaded inner spruce core + dense feathery pine-sprig boughs). */
export const coniferTree3D = (opts = {}) => {
  const {
    height = 7.4,
    radius = 2.05,
    seed = 1,
    trunkMat = new THREE.MeshStandardMaterial({ color: '#614128', roughness: 0.98, metalness: 0, envMapIntensity: 0.35 }),
    shadeColor = '#143824',
    midColor = '#286636',
    litColor = '#468d42',
    tipColor = '#6cb452',
    noInk = true,
    parent = null,
  } = opts;

  const rng = mkRng(seed * 157 + 23);
  const g = new THREE.Group();
  const rBot = radius * 0.13;
  const leanX = (rng() - 0.5) * 0.16, leanZ = (rng() - 0.5) * 0.16;
  const trunkPts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    trunkPts.push([leanX * t * t, -0.08 + t * (height * 0.88 + 0.08), leanZ * t * t]);
  }
  const barkMesh = add(_buildBranchGeo(trunkPts, rBot, rBot * 0.12, { sides: 8, rootFlare: 0.60, seed }), trunkMat, 0, 0, 0, g);
  if (noInk) barkMesh.layers.set(NOINK);

  const cShade = new THREE.Color(shadeColor);
  const cMid = new THREE.Color(midColor);
  const cLit = new THREE.Color(litColor);
  const cTip = new THREE.Color(tipColor);

  const samplePineCol = (u) => {
    const k = Math.max(0, Math.min(1, u));
    if (k < 0.38) _cMix.copy(cShade).lerp(cMid, k / 0.38);
    else if (k < 0.78) _cMix.copy(cMid).lerp(cLit, (k - 0.38) / 0.40);
    else _cMix.copy(cLit).lerp(cTip, (k - 0.78) / 0.22);
    return [_cMix.r, _cMix.g, _cMix.b];
  };

  const coreH = height * 0.74;
  const rawCore = new THREE.ConeGeometry(radius * 0.54, coreH, 8, 3);
  const coreGeo = rawCore.index ? rawCore.toNonIndexed() : rawCore;
  const cp = coreGeo.attributes.position;
  const cNor = [], cCol = [];
  for (let i = 0; i < cp.count; i++) {
    const vx = cp.getX(i), vy = cp.getY(i), vz = cp.getZ(i);
    const yn = (vy / coreH) + 0.5;
    const tx0 = leanX * yn * yn, tz0 = leanZ * yn * yn;
    cp.setXYZ(i, vx + tx0, vy + height * 0.22 + coreH * 0.5, vz + tz0);
    const l = Math.hypot(vx, vz) || 1;
    cNor.push((vx / l) * 0.6, 0.8, (vz / l) * 0.6);
    const c = samplePineCol(yn * 0.48 - 0.08);
    cCol.push(c[0], c[1], c[2]);
  }
  coreGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cNor, 3));
  coreGeo.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
  const coreMesh = add(
    coreGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, envMapIntensity: 0.38 }),
    0, 0, 0, g,
  );
  if (noInk) coreMesh.layers.set(NOINK);
  if (coreGeo !== rawCore) rawCore.dispose();

  const pos = [], nor = [], col = [], uv = [];
  const whorls = 13;
  for (let w = 0; w < whorls; w++) {
    const frac = w / (whorls - 1);
    const wy = height * (0.20 + frac * 0.75);
    const wRad = radius * Math.pow(1 - frac * 0.86, 0.86) * (0.94 + rng() * 0.14);
    const boughs = Math.max(4, Math.round(9 - frac * 5));
    const tx0 = leanX * frac * frac, tz0 = leanZ * frac * frac;

    for (let b = 0; b < boughs; b++) {
      const ang = (b / boughs) * Math.PI * 2 + w * 0.78 + (rng() - 0.5) * 0.36;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const steps = frac > 0.75 ? [0.55] : [0.46, 0.88];
      for (const st of steps) {
        const rOut = wRad * st * (0.92 + rng() * 0.16);
        const droop = -rOut * (0.22 - frac * 0.14);
        const cx = tx0 + dx * rOut;
        const cy = wy + droop;
        const cz = tz0 + dz * rOut;

        let nx = dx * 0.72, ny = 0.58 + frac * 0.25, nz = dz * 0.72;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const jit = (rng() - 0.45) * 0.14;
        const cBot = samplePineCol(frac * 0.58 + st * 0.22 - 0.12 + jit);
        const cTop = samplePineCol(frac * 0.62 + st * 0.28 + 0.14 + jit);
        const sz = Math.max(0.32, wRad * (0.46 + (1 - st) * 0.14) * (0.90 + rng() * 0.20));

        for (let q = 0; q < 2; q++) {
          const ya = ang + (q === 0 ? Math.PI * 0.5 : 0) + (rng() - 0.5) * 0.35;
          const tilt = q === 0 ? (0.48 + rng() * 0.25) : ((rng() - 0.5) * 0.45);
          const roll = (rng() - 0.5) * 1.4;
          const cr = Math.cos(roll), sr = Math.sin(roll);
          const bRx = Math.cos(ya), bRz = Math.sin(ya);
          const bUx = -Math.sin(ya) * Math.sin(tilt), bUy = Math.cos(tilt), bUz = Math.cos(ya) * Math.sin(tilt);
          const rx = (bRx * cr + bUx * sr) * sz * 1.08;
          const ry = (bUy * sr) * sz * 1.08;
          const rz = (bRz * cr + bUz * sr) * sz * 1.08;
          const ux = (-bRx * sr + bUx * cr) * sz * 0.88;
          const uy = (bUy * cr) * sz * 0.88;
          const uz = (-bRz * sr + bUz * cr) * sz * 0.88;
          _pushSprigQuad(pos, nor, col, uv, cx, cy, cz, rx, ry, rz, ux, uy, uz, [nx, ny, nz], cBot, cTop);
        }
      }
    }
  }
  const peakY = height * 0.96;
  for (let q = 0; q < 2; q++) {
    const ya = q * Math.PI * 0.5 + seed;
    const sz = radius * 0.22;
    _pushSprigQuad(
      pos, nor, col, uv,
      leanX, peakY, leanZ,
      Math.cos(ya) * sz * 0.72, 0, Math.sin(ya) * sz * 0.72,
      0, sz * 1.25, 0,
      [0, 1, 0], samplePineCol(0.75), samplePineCol(1.0),
    );
  }

  const pineMesh = add(
    _mkColorUvGeo(pos, nor, col, uv),
    new THREE.MeshStandardMaterial({
      map: opts.leafTex ?? _getPineSprigTex(),
      vertexColors: true,
      alphaTest: 0.40,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.50,
      side: THREE.FrontSide,
    }),
    0, 0, 0, g,
  );
  if (noInk) pineMesh.layers.set(NOINK);

  if (parent) parent.add(g);
  return g;
};

// ---------- Panoramic Layered Horizon Hills & 3-Tone RicksClips Clouds (NOINK, Aerial Perspective Ready) ----------

/** Build a 360-degree multi-ring undulating valley/mountain horizon (1-3 draw calls on NOINK, zero plastic sphere balls).
 *  rings: Array<{ radius, baseY?, height, amp?, freq?, baseColor, crestColor, fog?: true }> */
export const horizonHills3D = (opts = {}) => {
  const {
    center = [0, 0, 0],
    seed = 1,
    segs = 112,
    rings = [
      { radius: 82,  baseY: -4.0, height: 12.5, amp: 0.52, freq: 6, baseColor: '#4a8838', crestColor: '#7ec24e' },
      { radius: 128, baseY: -5.0, height: 24.0, amp: 0.56, freq: 8, baseColor: '#4d826e', crestColor: '#7cb296' },
      { radius: 178, baseY: -6.0, height: 38.0, amp: 0.62, freq: 10, baseColor: '#5c84b0', crestColor: '#90b6dc' },
    ],
    parent = null,
  } = opts;

  const g = new THREE.Group();
  g.position.set(center[0] || 0, center[1] || 0, center[2] || 0);
  const cBase = new THREE.Color(), cCrest = new THREE.Color(), cTmp = new THREE.Color();

  rings.forEach((rk, ri) => {
    const rad = rk.radius ?? 90;
    const baseY = rk.baseY ?? -4;
    const maxH = rk.height ?? 16;
    const amp = rk.amp ?? 0.52;
    const f1 = rk.freq ?? (6 + ri * 2);
    const ph = seed * 2.13 + ri * 1.87;
    cBase.set(rk.baseColor ?? '#558e4c');
    cCrest.set(rk.crestColor ?? '#86c462');

    const hProf = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const w =
        0.52 * Math.sin(a * f1 + ph) +
        0.30 * Math.cos(a * (f1 * 2 - 1) - ph * 1.4) +
        0.18 * Math.sin(a * (f1 * 3 + 2) + ph * 0.7);
      const shaped = ri === 0 ? (0.52 + 0.48 * w) : Math.pow(Math.max(0.08, 0.52 + 0.48 * w), 1.18);
      hProf.push(maxH * ((1 - amp) + amp * shaped));
    }

    const rows = [
      { dr: -rad * 0.16, hk: 0.00, ck: 0.00 },
      { dr: -rad * 0.05, hk: 0.64, ck: 0.46 },
      { dr:  0.00,       hk: 1.00, ck: 1.00 },
      { dr:  rad * 0.10, hk: 0.00, ck: 0.18 },
    ];
    const pos = [], nor = [], col = [];
    const ringPts = rows.map((row) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const r = rad + row.dr;
        const y = baseY + hProf[i] * row.hk;
        cTmp.copy(cBase).lerp(cCrest, row.ck);
        pts.push({ p: [Math.cos(a) * r, y, Math.sin(a) * r], c: [cTmp.r, cTmp.g, cTmp.b] });
      }
      return pts;
    });

    for (let r = 0; r < rows.length - 1; r++) {
      for (let i = 0; i < segs; i++) {
        const a = ringPts[r][i], b = ringPts[r][i + 1];
        const c = ringPts[r + 1][i + 1], d = ringPts[r + 1][i];
        const pushTri = (p1, p2, p3) => {
          const e1x = p2.p[0] - p1.p[0], e1y = p2.p[1] - p1.p[1], e1z = p2.p[2] - p1.p[2];
          const e2x = p3.p[0] - p1.p[0], e2y = p3.p[1] - p1.p[1], e2z = p3.p[2] - p1.p[2];
          let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny = Math.max(0.28, ny / nl); nz /= nl;
          const nl2 = Math.hypot(nx, ny, nz) || 1;
          nx /= nl2; ny /= nl2; nz /= nl2;
          pos.push(...p1.p, ...p2.p, ...p3.p);
          nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          col.push(...p1.c, ...p2.c, ...p3.c);
        };
        pushTri(a, c, b);
        pushTri(a, d, c);
      }
    }

    const geo = _mkColorGeo(pos, nor, col);
    const mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      fog: rk.fog ?? true,
      side: THREE.DoubleSide,
    });
    const m = add(geo, mat, 0, 0, 0, g, { cast: false, receive: false });
    m.layers.set(NOINK);
  });

  if (parent) parent.add(g);
  return g;
};

/** Build a 360-degree RicksClips 3-tone puffy cumulus cloud deck positioned right in the visible 10-26 deg sky band (1 draw call on NOINK).
 *  Tint dynamically per mood in update() via `cloudMesh.material.color.set(K.cloud.lit)`. */
export const clouds3D = (opts = {}) => {
  const {
    center = [0, 0, 0],
    count = 22,
    minRadius = 86,
    maxRadius = 155,
    minY = 15,
    maxY = 40,
    scale = 1.15,
    litColor = '#ffffff',
    midColor = '#eef4fc',
    shadeColor = '#c5d2eb',
    seed = 7,
    parent = null,
  } = opts;

  const rng = mkRng(seed * 211 + 17);
  const cLit = new THREE.Color(litColor);
  const cMid = new THREE.Color(midColor);
  const cShade = new THREE.Color(shadeColor);
  const cTmp = new THREE.Color();

  const rawSphere = new THREE.SphereGeometry(1, 12, 8);
  const baseSphere = rawSphere.index ? rawSphere.toNonIndexed() : rawSphere;
  const bp = baseSphere.attributes.position;
  const bn = baseSphere.attributes.normal;

  const pos = [], nor = [], col = [];
  const puffRecipe = [
    [ 0.0,  0.55,  0.0,  4.4, 2.5, 3.2],
    [-4.0,  0.10,  0.4,  3.6, 2.0, 2.8],
    [ 4.2,  0.15, -0.3,  3.8, 2.1, 2.9],
    [-1.9,  1.65,  0.2,  3.1, 2.2, 2.5],
    [ 1.9,  1.85, -0.2,  3.3, 2.4, 2.6],
    [-6.6, -0.35,  0.2,  2.5, 1.4, 2.2],
    [ 6.9, -0.30,  0.1,  2.6, 1.5, 2.2],
  ];

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / count) * 1.1;
    const rad = minRadius + rng() * (maxRadius - minRadius);
    const tier = i % 3;
    const cy = tier === 0
      ? (minY + rng() * (maxY - minY) * 0.36)
      : tier === 1
        ? (minY + (maxY - minY) * (0.34 + rng() * 0.34))
        : (minY + (maxY - minY) * (0.64 + rng() * 0.36));
    const cx = (center[0] || 0) + Math.cos(ang) * rad;
    const cz = (center[2] || 0) + Math.sin(ang) * rad;
    const sc = scale * (0.85 + rng() * 0.72) * (rad / 145);
    const yaw = -ang + Math.PI * 0.5 + (rng() - 0.5) * 0.45;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);

    for (const [ox, oy, oz, rx, ry, rz] of puffRecipe) {
      const jr = 0.88 + rng() * 0.24;
      for (let v = 0; v < bp.count; v++) {
        const pyRaw = bp.getY(v);
        const pyFlat = pyRaw < 0 ? pyRaw * 0.52 : pyRaw;
        const lx = (ox + bp.getX(v) * rx * jr) * sc;
        const ly = (oy + pyFlat * ry * jr) * sc;
        const lz = (oz + bp.getZ(v) * rz * jr) * sc;

        const wx = cx + lx * cyaw - lz * syaw;
        const wy = (center[1] || 0) + cy + ly;
        const wz = cz + lx * syaw + lz * cyaw;

        const hNorm = Math.max(0, Math.min(1, (ly / (3.4 * sc) + 0.38)));
        if (hNorm < 0.36) cTmp.copy(cShade).lerp(cMid, hNorm / 0.36);
        else cTmp.copy(cMid).lerp(cLit, (hNorm - 0.36) / 0.64);

        pos.push(wx, wy, wz);
        nor.push(bn.getX(v), bn.getY(v), bn.getZ(v));
        col.push(cTmp.r, cTmp.g, cTmp.b);
      }
    }
  }
  rawSphere.dispose();
  if (baseSphere !== rawSphere) baseSphere.dispose();

  const geo = _mkColorGeo(pos, nor, col);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
  });
  const mesh = add(geo, mat, 0, 0, 0, parent, { cast: false, receive: false });
  mesh.layers.set(NOINK);
  mesh.userData.depthSkip = true;
  return mesh;
};

// ---------- Precision Spatial Anchors, Surface Grounding, Hand-Follow & Clearance ----------
const _spBox = new THREE.Box3();
const _spBox2 = new THREE.Box3();
const _spVec = new THREE.Vector3();
const _spVec2 = new THREE.Vector3();

/** Attach a named local grip/socket anchor onto any 3D prop/group (moves & rotates with parent automatically). */
export const addAnchor = (parent, name, localPos = [0, 0, 0]) => {
  const a = new THREE.Object3D();
  a.name = name || 'anchor';
  a.position.set(localPos[0] || 0, localPos[1] || 0, localPos[2] || 0);
  parent.add(a);
  if (!parent.userData.anchors) parent.userData.anchors = Object.create(null);
  parent.userData.anchors[a.name] = a;
  return a;
};

/** Resolve exact world [x, y, z] of an anchor Object3D, named child anchor, or local offset [lx, ly, lz] on obj. */
export const anchorWorld = (obj, nameOrLocal = null) => {
  if (!obj) return [0, 0, 0];
  let target = obj;
  if (typeof nameOrLocal === 'string') {
    target = obj.userData?.anchors?.[nameOrLocal] || obj.getObjectByName(nameOrLocal);
    if (!target) {
      obj.updateWorldMatrix(true, false);
      obj.getWorldPosition(_spVec);
      return [_spVec.x, _spVec.y, _spVec.z];
    }
  } else if (Array.isArray(nameOrLocal)) {
    obj.updateWorldMatrix(true, false);
    _spVec.set(nameOrLocal[0] || 0, nameOrLocal[1] || 0, nameOrLocal[2] || 0);
    obj.localToWorld(_spVec);
    return [_spVec.x, _spVec.y, _spVec.z];
  }
  target.updateWorldMatrix(true, false);
  target.getWorldPosition(_spVec);
  return [_spVec.x, _spVec.y, _spVec.z];
};

/** Ground obj flush on top of a surface Object3D (Box3.max.y) or world height y (zero floating or table-clipping).
 *  Works accurately even when obj lives inside an offset/scaled parent group (e.g., Zone B/C). */
export const placeOn = (obj, surfaceOrY = 0, x = null, z = null, opts = {}) => {
  if (!obj) return 0;
  if (x != null) obj.position.x = x;
  if (z != null) obj.position.z = z;
  let targetY = typeof surfaceOrY === 'number' ? surfaceOrY : 0;
  if (surfaceOrY && surfaceOrY.isObject3D) {
    surfaceOrY.updateWorldMatrix(true, true);
    _spBox2.setFromObject(surfaceOrY);
    if (!_spBox2.isEmpty()) targetY = _spBox2.max.y;
  }
  targetY += opts.yOffset || 0;
  obj.updateWorldMatrix(true, true);
  _spBox.setFromObject(obj);
  if (_spBox.isEmpty()) {
    obj.position.y = targetY;
    return targetY;
  }
  const dy = targetY - _spBox.min.y;
  if (obj.parent) {
    obj.getWorldPosition(_spVec);
    _spVec.y += dy;
    obj.parent.updateWorldMatrix(true, false);
    obj.parent.worldToLocal(_spVec);
    obj.position.y = _spVec.y;
  } else {
    obj.position.y += dy;
  }
  obj.updateWorldMatrix(true, false);
  return targetY;
};

/** Lock a world prop directly onto an actor's post-IK hand world position [x,y,z] (or {pos, quat}) for clean hand-offs. */
export const followHand = (obj, handPosOrTf, opts = {}) => {
  if (!obj || !handPosOrTf) return;
  const pos = Array.isArray(handPosOrTf) ? handPosOrTf : handPosOrTf.pos;
  if (!pos) return;
  const off = opts.offset || [0, 0, 0];
  _spVec.set(pos[0] + (off[0] || 0), pos[1] + (off[1] || 0), pos[2] + (off[2] || 0));
  if (obj.parent) {
    obj.parent.updateWorldMatrix(true, false);
    obj.parent.worldToLocal(_spVec);
  }
  obj.position.copy(_spVec);
  if (opts.copyQuat && handPosOrTf.quat) {
    obj.quaternion.copy(handPosOrTf.quat);
  } else if (opts.rot) {
    obj.rotation.set(opts.rot[0] || 0, opts.rot[1] || 0, opts.rot[2] || 0);
  }
  obj.updateWorldMatrix(true, false);
};

function _resolveObstacle(ob) {
  if (!ob) return null;
  if (ob.isObject3D) {
    if (!ob.visible) return null;
    ob.updateWorldMatrix(true, true);
    _spBox.setFromObject(ob);
    if (_spBox.isEmpty()) return null;
    return {
      kind: 'box', name: ob.name || 'mesh',
      minX: _spBox.min.x, maxX: _spBox.max.x,
      minY: _spBox.min.y, maxY: _spBox.max.y,
      minZ: _spBox.min.z, maxZ: _spBox.max.z,
    };
  }
  if (ob.isBox3) {
    if (ob.isEmpty()) return null;
    return {
      kind: 'box', name: 'box',
      minX: ob.min.x, maxX: ob.max.x, minY: ob.min.y, maxY: ob.max.y, minZ: ob.min.z, maxZ: ob.max.z,
    };
  }
  if (ob.mesh && ob.mesh.isObject3D) {
    const r = _resolveObstacle(ob.mesh);
    if (!r) return null;
    r.name = ob.name || r.name;
    if (ob.pad) { r.minX -= ob.pad; r.maxX += ob.pad; r.minZ -= ob.pad; r.maxZ += ob.pad; }
    return r;
  }
  if (typeof ob.r === 'number' && typeof ob.x === 'number' && typeof ob.z === 'number') {
    return { kind: 'cyl', name: ob.name || 'cyl', x: ob.x, z: ob.z, r: ob.r, minY: ob.minY ?? -1e6, maxY: ob.maxY ?? 1e6 };
  }
  if (typeof ob.minX === 'number' && typeof ob.maxX === 'number') {
    return {
      kind: 'box', name: ob.name || 'box',
      minX: ob.minX, maxX: ob.maxX, minZ: ob.minZ, maxZ: ob.maxZ,
      minY: ob.minY ?? -1e6, maxY: ob.maxY ?? 1e6,
    };
  }
  return null;
}

/** Check XZ circle (x, z, radius) against world meshes, Box3s, or cylinder obstacles inside vertical span [y0, y1]. */
export const checkClearance = (x, z, radius = 0.28, obstacles = [], opts = {}) => {
  const y0 = opts.y0 ?? 0;
  const y1 = opts.y1 ?? 1.85;
  const pad = opts.pad ?? 0.03;
  const R = radius + pad;
  const hits = [];
  for (const raw of obstacles) {
    const ob = _resolveObstacle(raw);
    if (!ob || ob.maxY <= y0 + 0.02 || ob.minY >= y1 - 0.02) continue;
    if (ob.kind === 'cyl') {
      const dx = x - ob.x, dz = z - ob.z;
      const d = Math.hypot(dx, dz);
      const minD = R + ob.r;
      if (d < minD - 1e-4) {
        const overlap = minD - d;
        const nx = d > 1e-5 ? dx / d : 1;
        const nz = d > 1e-5 ? dz / d : 0;
        hits.push({ name: ob.name, overlap, pushX: nx * overlap, pushZ: nz * overlap });
      }
    } else {
      const cx = Math.max(ob.minX, Math.min(x, ob.maxX));
      const cz = Math.max(ob.minZ, Math.min(z, ob.maxZ));
      const dx = x - cx, dz = z - cz;
      const d = Math.hypot(dx, dz);
      if (d < R - 1e-4) {
        let overlap, pushX, pushZ;
        if (d > 1e-5) {
          overlap = R - d;
          pushX = (dx / d) * overlap;
          pushZ = (dz / d) * overlap;
        } else {
          // Circle center is inside the box: push out through the nearest face
          const dl = x - ob.minX, dr = ob.maxX - x, df = z - ob.minZ, db = ob.maxZ - z;
          const m = Math.min(dl, dr, df, db);
          overlap = m + R;
          if (m === dl) { pushX = -overlap; pushZ = 0; }
          else if (m === dr) { pushX = overlap; pushZ = 0; }
          else if (m === df) { pushX = 0; pushZ = -overlap; }
          else { pushX = 0; pushZ = overlap; }
        }
        hits.push({ name: ob.name, overlap, pushX, pushZ });
      }
    }
  }
  return hits;
};

/** Push an actor or prop XZ position cleanly outside all solid obstacles (tables, walls, buckets, other actors). */
export const resolveClearance = (x, z, radius = 0.28, obstacles = [], opts = {}) => {
  let cx = x, cz = z;
  const maxIter = opts.iterations ?? 4;
  let allHits = [];
  for (let it = 0; it < maxIter; it++) {
    const hits = checkClearance(cx, cz, radius, obstacles, opts);
    if (hits.length === 0) break;
    if (it === 0) allHits = hits;
    for (const h of hits) {
      cx += h.pushX;
      cz += h.pushZ;
    }
  }
  return { x: cx, z: cz, moved: Math.hypot(cx - x, cz - z) > 1e-4, hits: allHits };
};

// ---------------- Maquette Geometry Primitives & Multi-Part Prop Builders ----------------
const _maquetteMat = (color, { rough = 0.65, metal = 0.0, emissive = null, emissiveI = 0 } = {}) => {
  const opts = { color, roughness: rough, metalness: metal };
  if (emissive) { opts.emissive = new THREE.Color(emissive); opts.emissiveIntensity = emissiveI; }
  return new THREE.MeshStandardMaterial(opts);
};
const _darkenHex = (hex, k = 0.65) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const _hash1 = (i, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

const _makeDecalTex = (txt, w, h, ink = '#f2f0e6', font = 'bold 96px Arial', bg = null) => {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.fillStyle = ink;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(txt, w / 2, h / 2 + h * 0.04);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Extruded annular arc sector in XY plane centered along Z (fenders, canvas ribs, window arches). */
export const archGeo = (r0, r1, a0, a1, depth, seg = 20) => {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: seg });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return boxProjectUv(g, 1.5);
};

/** Extruded 2D polygon profile centered along Z (fence pickets, gables, brackets). */
export const profileGeo = (pts, depth, bevel = 0) => {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return boxProjectUv(g, 1.5);
};

const _archShape = (w, h) => {
  const s = new THREE.Shape();
  const yA = Math.max(0.05, h - w / 2);
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, yA);
  s.absarc(0, yA, w / 2, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
};

/** Instanced wooden picket fence along polyline `pts` ([[x, z], ...]) with posts, rails, and tilted pickets. */
export const picketFence3D = (pts, opts = {}) => {
  const h = opts.height ?? 1.05;
  const step = opts.step ?? 0.155;
  const wood = opts.woodMat || _maquetteMat(opts.color ?? '#9d7448', { rough: 0.85 });
  const snow = opts.snowMat || null;
  const seed = opts.seed ?? 1;
  const A = new Batch();
  const mats = [];
  const T = new THREE.Object3D();
  const capGeo = profileGeo([[-0.07, 0], [0.07, 0], [0, 0.08]], 0.12);

  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.05) continue;
    const ang = Math.atan2(-(z1 - z0), x1 - x0);
    const np = Math.max(1, Math.round(L / 1.9));
    for (let k = 0; k <= np; k++) {
      if (k === 0 && i > 0) continue;
      const u = k / np, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
      A.box(0.12, h + 0.14, 0.12, wood, x, (h + 0.14) / 2, z, 0.015, [0, ang, 0]);
      A.put(capGeo, wood, [x, h + 0.14, z], [0, ang, 0]);
      if (snow) A.sphere(0.1, snow, x, h + 0.2, z, [1, 0.55, 1]);
    }
    for (const hy of [0.28, 0.76]) {
      A.box(L, 0.07, 0.045, wood, (x0 + x1) / 2, hy * h, (z0 + z1) / 2, 0, [0, ang, 0]);
    }
    const n = Math.max(1, Math.floor(L / step));
    const nx = -Math.sin(ang), nz = -Math.cos(ang);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, j = i * 977 + k;
      T.position.set(x0 + (x1 - x0) * u + nx * 0.04, -0.02, z0 + (z1 - z0) * u + nz * 0.04);
      T.rotation.set(0, ang, (_hash1(j, seed) - 0.5) * 0.09);
      T.scale.set(1, 0.93 + 0.12 * _hash1(j, seed + 1), 1);
      T.updateMatrix();
      mats.push(T.matrix.clone());
    }
  }
  capGeo.dispose();
  const g = A.buildGroup(opts.parent || null);
  const pGeo = profileGeo([[-0.046, 0], [0.046, 0], [0.046, h - 0.07], [0, h], [-0.046, h - 0.07]], 0.024);
  const im = new THREE.InstancedMesh(pGeo, wood, Math.max(1, mats.length));
  im.count = mats.length;
  mats.forEach((m, idx) => im.setMatrixAt(idx, m));
  im.castShadow = true;
  im.receiveShadow = true;
  im.frustumCulled = false;
  g.add(im);
  return g;
};

/** Arched architectural window facing +Z: glass pane, outer frame, mullions, keystone, projecting sill, optional snow. */
export const archWindow3D = (opts = {}) => {
  const w = opts.w ?? 1.4, h = opts.h ?? 2.2;
  const x = opts.x ?? 0, y = opts.y ?? 0, z = opts.z ?? 0;
  const frameMat = opts.frameMat || _maquetteMat('#47372a', { rough: 0.78 });
  const glassMat = opts.glassMat || (opts.lit
    ? _maquetteMat('#ffe9a6', { rough: 0.18, emissive: '#ffaa38', emissiveI: 2.0 })
    : _maquetteMat('#1d2a3d', { rough: 0.12, metal: 0.35 }));
  const stoneMat = opts.stoneMat || _maquetteMat('#9c968c', { rough: 0.88 });
  const archMat = opts.archMat || _maquetteMat('#b0a695', { rough: 0.88 });
  const snowMat = opts.snowMat || null;
  const A = opts.batch || new Batch();
  const yA = Math.max(0.05, h - w / 2);

  A.scope([x, y, z], opts.rot || [0, 0, 0], 1, () => {
    const gPane = new THREE.ExtrudeGeometry(_archShape(w, h), { depth: 0.03, bevelEnabled: false, curveSegments: 16 });
    A.put(gPane, glassMat, [0, 0, 0], [0, 0, 0], 1, false);
    gPane.dispose();

    const fr = _archShape(w + 0.22, h + 0.11);
    fr.holes.push(_archShape(Math.max(0.1, w - 0.06), Math.max(0.1, h - 0.03)));
    const gFrame = new THREE.ExtrudeGeometry(fr, { depth: 0.16, bevelEnabled: false, curveSegments: 16 });
    A.put(gFrame, frameMat, [0, 0, 0]);
    gFrame.dispose();

    for (const k of [-1, 1]) A.box(0.07, yA, 0.08, frameMat, (k * w) / 6, yA / 2, 0.07, 0);
    for (let j = 1; j * 0.75 < yA; j++) A.box(w, 0.06, 0.08, frameMat, 0, j * 0.75, 0.07, 0);
    A.box(w, 0.08, 0.09, frameMat, 0, yA, 0.07, 0);
    for (const a of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
      A.box(w / 2, 0.06, 0.08, frameMat, (Math.cos(a) * w) / 4, yA + (Math.sin(a) * w) / 4, 0.07, 0, [0, 0, a]);
    }
    const gArch = archGeo(w / 2 + 0.11, w / 2 + 0.42, 0, Math.PI, 0.12, 18);
    A.put(gArch, archMat, [0, yA + 0.05, 0.06]);
    gArch.dispose();

    A.box(0.32, 0.46, 0.20, stoneMat, 0, yA + w / 2 + 0.30, 0.08, 0.02);
    A.box(w + 0.56, 0.16, 0.40, stoneMat, 0, -0.08, 0.15, 0.03);
    if (snowMat) A.box(w + 0.46, 0.10, 0.32, snowMat, 0, 0.04, 0.18, 0.04);
  });

  return opts.batch ? A : A.buildGroup(opts.parent || null);
};

/** 200L metal oil drum with raised ribs and optional snow cap. */
export const oilDrum3D = (opts = {}) => {
  const o = typeof opts === 'string' ? { color: opts } : opts;
  const paint = o.mat || _maquetteMat(o.color ?? '#3f6f8a', { rough: 0.45, metal: 0.25 });
  const A = new Batch();
  A.cyl(0.29, 0.88, paint, 0, 0.44, 0, [0, 0, 0], 24);
  const ring = new THREE.TorusGeometry(0.292, 0.014, 6, 28);
  for (const y of [0.06, 0.30, 0.58, 0.82]) A.put(ring, paint, [0, y, 0], [Math.PI / 2, 0, 0]);
  ring.dispose();
  if (o.snowMat) {
    const cap = new THREE.SphereGeometry(0.30, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    A.put(cap, o.snowMat, [0, 0.88, 0], [0, 0, 0], [1, 0.35, 1]);
    cap.dispose();
  }
  return A.buildGroup(o.parent || null);
};

/** Wooden shipping pallet (3 stringers + 7 deck boards). */
export const pallet3D = (opts = {}) => {
  const wood = opts.woodMat || _maquetteMat(opts.color ?? '#ad804f', { rough: 0.86 });
  const A = new Batch();
  for (const z of [-0.45, 0, 0.45]) A.box(1.2, 0.10, 0.10, wood, 0, 0.05, z, 0.01);
  for (let i = 0; i < 7; i++) A.box(0.14, 0.025, 1.0, wood, -0.53 + i * 0.177, 0.113, 0, 0.006);
  if (opts.snowMat) A.box(1.1, 0.06, 0.9, opts.snowMat, 0, 0.15, 0, 0.03);
  return A.buildGroup(opts.parent || null);
};

const _addCrate = (A, w, h, d, wood, trim, x, y, z, ry = 0) => A.scope([x, y, z], [0, ry, 0], 1, () => {
  A.box(w, h, d, wood, 0, h / 2, 0, 0.012);
  for (const s of [-1, 1]) {
    for (const yy of [0.07, h - 0.07]) {
      A.box(w + 0.03, 0.08, 0.025, trim, 0, yy, s * (d / 2 + 0.008), 0.006);
      A.box(0.025, 0.08, d + 0.03, trim, s * (w / 2 + 0.008), yy, 0, 0.006);
    }
    for (const xx of [-w / 2 + 0.05, w / 2 - 0.05]) A.box(0.08, h, 0.025, trim, xx, h / 2, s * (d / 2 + 0.008), 0.006);
  }
});

/** Stack of 3 slatted wooden crates (batched into 2 draw calls). */
export const crateStack3D = (opts = {}) => {
  const wood = opts.woodMat || _maquetteMat(opts.color ?? '#bc7d42', { rough: 0.85 });
  const trim = opts.trimMat || _maquetteMat(opts.trimColor ?? '#8b572a', { rough: 0.88 });
  const seed = opts.seed ?? 1;
  const A = new Batch();
  _addCrate(A, 0.80, 0.55, 0.60, wood, trim, 0, 0, 0, 0.05);
  _addCrate(A, 0.80, 0.55, 0.60, wood, trim, 0.84, 0, 0.04, -0.06);
  _addCrate(A, 0.74, 0.50, 0.56, wood, trim, 0.40, 0.55, 0.02, 0.18 * (_hash1(seed, 2) - 0.5) + 0.1);
  if (opts.snowMat) {
    A.box(0.70, 0.07, 0.52, opts.snowMat, 0.40, 1.07, 0.02, 0.03, [0, 0.1, 0]);
    A.box(0.30, 0.05, 0.50, opts.snowMat, -0.20, 0.57, 0, 0.025);
    A.box(0.35, 0.05, 0.50, opts.snowMat, 1.05, 0.57, 0.04, 0.025);
  }
  return A.buildGroup(opts.parent || null);
};

/** Stack of old rubber tires (batched into 1 draw call). */
export const tireStack3D = (opts = {}) => {
  const count = opts.count ?? 3;
  const rubber = opts.rubberMat || _maquetteMat('#23262b', { rough: 0.85 });
  const A = new Batch();
  const torus = new THREE.TorusGeometry(0.34, 0.13, 12, 24);
  for (let i = 0; i < count; i++) {
    A.put(torus, rubber, [0.03 * Math.sin(i * 2), 0.13 + i * 0.25, 0.03 * Math.cos(i * 3)], [Math.PI / 2, 0, 0]);
  }
  torus.dispose();
  if (opts.snowMat) {
    const cap = new THREE.TorusGeometry(0.34, 0.10, 8, 24);
    A.put(cap, opts.snowMat, [0, 0.13 + (count - 1) * 0.25 + 0.10, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5]);
    cap.dispose();
  }
  return A.buildGroup(opts.parent || null);
};

/** Workshop workbench (1.74 x 0.70 m, top at y = 0.92 m) with drawers, red toolbox, blue vise, wrench, screwdriver & oil can. */
export const workbench3D = (opts = {}) => {
  const W = opts.woodMat || _maquetteMat(opts.woodColor ?? '#b47c45', { rough: 0.82 });
  const D = opts.darkWoodMat || _maquetteMat(opts.darkWoodColor ?? '#7d522c', { rough: 0.86 });
  const brass = _maquetteMat('#d9a441', { rough: 0.28, metal: 0.55 });
  const steel = _maquetteMat('#b9c1c9', { rough: 0.28, metal: 0.55 });
  const blue = _maquetteMat('#2b7f95', { rough: 0.45, metal: 0.15 });
  const red = _maquetteMat(opts.accent ?? '#c62828', { rough: 0.45, metal: 0.15 });
  const dark = _maquetteMat('#23272d', { rough: 0.65 });
  const A = new Batch();

  A.box(1.74, 0.07, 0.66, W, 0, 0.885, 0, 0.015);
  for (const [x, z] of [[-0.78, -0.27], [0.78, -0.27], [-0.78, 0.27], [0.78, 0.27]]) {
    A.box(0.085, 0.85, 0.085, W, x, 0.425, z, 0.012);
  }
  for (const s of [-1, 1]) {
    A.box(1.48, 0.13, 0.03, W, 0, 0.785, s * 0.285, 0.008);
    A.box(0.03, 0.13, 0.48, W, s * 0.795, 0.785, 0, 0.008);
    A.box(1.48, 0.05, 0.05, W, 0, 0.20, s * 0.27, 0.008);
  }
  A.box(1.50, 0.03, 0.50, D, 0, 0.24, 0, 0.006);

  // Drawers with brass knobs (+Z side)
  A.box(0.50, 0.56, 0.58, W, 0.50, 0.57, 0, 0.012);
  for (const y of [0.71, 0.45]) {
    A.box(0.44, 0.22, 0.03, D, 0.50, y, 0.292, 0.012);
    A.sphere(0.022, brass, 0.50, y, 0.322);
  }

  // Red metal toolbox on lower shelf
  A.box(0.52, 0.20, 0.24, red, -0.32, 0.355, 0.05, 0.02);
  A.box(0.54, 0.04, 0.26, red, -0.32, 0.47, 0.05, 0.015);
  const handle = archGeo(0.07, 0.085, 0, Math.PI, 0.02, 10);
  A.put(handle, dark, [-0.32, 0.49, 0.05]);
  handle.dispose();
  A.box(0.05, 0.04, 0.012, steel, -0.32, 0.43, 0.175, 0);

  // Blue bench vise with steel jaws & screw handle
  A.scope([0.05, 0.92, 0.10], [0, 0, 0], 1, () => {
    A.box(0.20, 0.03, 0.20, blue, 0, 0.015, -0.02, 0.008);
    A.box(0.11, 0.10, 0.10, blue, 0, 0.075, -0.07, 0.015);
    A.box(0.15, 0.085, 0.04, blue, 0, 0.145, -0.036, 0.008);
    A.box(0.15, 0.085, 0.04, blue, 0, 0.145, 0.036, 0.008);
    A.box(0.15, 0.03, 0.008, steel, 0, 0.172, -0.013, 0);
    A.box(0.15, 0.03, 0.008, steel, 0, 0.172, 0.013, 0);
    A.box(0.06, 0.05, 0.20, blue, 0, 0.085, 0.07, 0.008);
    A.cyl(0.013, 0.20, steel, 0, 0.085, 0.20, [Math.PI / 2, 0, 0], 8);
    A.cyl(0.007, 0.17, steel, 0, 0.07, 0.29, [0, 0, 0.5], 6);
    A.sphere(0.014, steel, -0.04, 0.145, 0.29);
    A.sphere(0.014, steel, 0.04, -0.005, 0.29);
  });

  // Loose tools on benchtop: wrench, screwdriver, brass oil can
  const jaw = new THREE.TorusGeometry(0.024, 0.009, 6, 12, Math.PI * 1.5);
  A.scope([0.42, 0.925, -0.12], [0, 0.5, 0], 1, () => {
    A.box(0.20, 0.01, 0.028, steel, 0, 0, 0, 0);
    for (const s of [-1, 1]) A.put(jaw, steel, [s * 0.115, 0, 0], [Math.PI / 2, 0, s > 0 ? 0 : Math.PI]);
  });
  jaw.dispose();
  A.scope([0.66, 0.935, 0.20], [0, -0.9, 0], 1, () => {
    A.cyl(0.016, 0.10, red, 0, 0, 0, [0, 0, Math.PI / 2], 10);
    A.cyl(0.005, 0.14, steel, 0.12, 0, 0, [0, 0, Math.PI / 2], 6);
  });
  A.scope([-0.20, 0.925, -0.20], [0, 0, 0], 1, () => {
    A.cyl(0.045, 0.07, brass, 0, 0.035, 0, [0, 0, 0], 12);
    A.cyl(0.045, 0.05, brass, 0, 0.095, 0, [0, 0, 0], 12, 0.008);
    A.cyl(0.006, 0.16, brass, 0.07, 0.14, 0, [0, 0, -1.0], 6);
  });
  if (opts.snowMat) {
    A.box(0.34, 0.05, 0.60, opts.snowMat, -0.68, 0.94, 0, 0.025);
    A.box(0.90, 0.04, 0.12, opts.snowMat, 0.30, 0.935, -0.29, 0.02);
  }
  return A.buildGroup(opts.parent || null);
};

/** Tapered courtyard street lamp with curved gooseneck arm, shade, and glowing bulb. */
export const streetLamp3D = (opts = {}) => {
  const h = opts.height ?? 5.2;
  const iron = opts.poleMat || _maquetteMat(opts.color ?? '#2f3b46', { rough: 0.55, metal: 0.3 });
  const A = new Batch();
  A.cyl(0.13, 0.50, iron, 0, 0.25, 0, [0, 0, 0], 12, 0.09);
  A.cyl(0.075, h, iron, 0, h / 2, 0, [0, 0, 0], 12, 0.05);
  for (const y of [0.55, h * 0.5, h - 0.1]) A.cyl(0.085, 0.07, iron, 0, y, 0, [0, 0, 0], 12);
  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, h - 0.15, 0),
    new THREE.Vector3(0.10, h + 0.55, 0),
    new THREE.Vector3(0.85, h + 0.35, 0),
  );
  const armGeo = new THREE.TubeGeometry(armCurve, 14, 0.03, 8);
  A.put(armGeo, iron);
  armGeo.dispose();
  A.cyl(0.02, 0.60, iron, 0.35, h + 0.15, 0, [0, 0, -0.9], 6);
  A.cyl(0.32, 0.20, iron, 0.85, h + 0.24, 0, [0, 0, 0], 16, 0.07);
  A.cyl(0.07, 0.10, iron, 0.85, h + 0.38, 0, [0, 0, 0], 10);
  if (opts.snowMat) A.sphere(0.30, opts.snowMat, 0.85, h + 0.33, 0, [1, 0.3, 1]);
  const g = A.buildGroup(opts.parent || null);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.10, 12, 8),
    _maquetteMat('#fff3d0', { rough: 0.2, emissive: '#ffc878', emissiveI: opts.bulbIntensity ?? 2.4 }),
  );
  bulb.position.set(0.85, h + 0.12, 0);
  g.add(bulb);
  g.userData.bulbPos = [0.85, h + 0.12, 0];
  return g;
};

/** Detailed maquette truck wheel (lathe tire + treads + painted rim + hub + 6 lug bolts). Axle along Z. */
export const wheel3D = (opts = {}) => {
  const R = opts.radius ?? 0.46;
  const side = opts.side ?? 1;
  const dual = Boolean(opts.dual);
  const rubber = opts.rubberMat || _maquetteMat('#17181b', { rough: 0.88 });
  const rim = opts.rimMat || _maquetteMat(opts.rimColor ?? '#6f7d3c', { rough: 0.5 });
  const iron = opts.ironMat || _maquetteMat('#23272d', { rough: 0.55, metal: 0.25 });
  const A = opts.batch || new Batch();
  const x = opts.x ?? 0, y = opts.y ?? 0, z = opts.z ?? 0;

  const k = R / 0.46;
  const prof = [[0.27, -0.125], [0.40, -0.135], [0.445, -0.11], [0.46, -0.06], [0.46, 0.06], [0.445, 0.11], [0.40, 0.135], [0.27, 0.125]]
    .map(([r, a]) => new THREE.Vector2(r, a));
  const tireGeo = new THREE.LatheGeometry(prof, 24);
  const lugGeo = new THREE.BoxGeometry(0.035, 0.055, 0.10);
  const ringGeo = new THREE.TorusGeometry(0.262, 0.02, 8, 24);

  const buildOne = (dz) => A.scope([x, y, z + dz], [0, 0, 0], k, () => {
    A.put(tireGeo, rubber, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      A.put(lugGeo, rubber, [Math.cos(a) * 0.462, Math.sin(a) * 0.462, i % 2 ? 0.055 : -0.055], [0, 0, a + (i % 2 ? 0.25 : -0.25)]);
    }
    A.cyl(0.275, 0.20, rim, 0, 0, 0, [Math.PI / 2, 0, 0], 20);
    A.put(ringGeo, rim, [0, 0, side * 0.105]);
    A.cyl(0.19, 0.03, iron, 0, 0, side * 0.09, [Math.PI / 2, 0, 0], 18);
    A.cyl(0.085, 0.12, rim, 0, 0, side * 0.13, [Math.PI / 2, 0, 0], 12);
    A.cyl(0.045, 0.04, iron, 0, 0, side * 0.20, [Math.PI / 2, 0, 0], 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A.cyl(0.02, 0.035, iron, Math.cos(a) * 0.14, Math.sin(a) * 0.14, side * 0.115, [Math.PI / 2, 0, 0], 6);
    }
  });
  buildOne(0);
  if (dual) buildOne(-side * 0.29);
  tireGeo.dispose();
  lugGeo.dispose();
  ringGeo.dispose();
  return opts.batch ? A : A.buildGroup(opts.parent || null);
};

/** 1940s maquette truck (~5.9 m, nose +X) with optional open bed, door number decals, snow cap, and spinning wheels. */
export const classicTruck3D = (opts = {}) => {
  const col = opts.color ?? '#6f7d3c';
  const P = _maquetteMat(col, { rough: 0.48 });
  const P2 = _maquetteMat(_darkenHex(col, 0.62), { rough: 0.56 });
  const iron = _maquetteMat('#23272d', { rough: 0.60, metal: 0.20 });
  const rubber = _maquetteMat('#17181b', { rough: 0.88 });
  const chrome = _maquetteMat('#d5dbe0', { rough: 0.20, metal: 0.65 });
  const canvasMat = _maquetteMat(opts.canvasColor ?? '#a9a276', { rough: 0.92 });
  const wood = _maquetteMat(_darkenHex(col, 0.80), { rough: 0.82 });
  const rope = _maquetteMat('#d9c9a0', { rough: 0.92 });
  const glass = _maquetteMat('#16202e', { rough: 0.10, metal: 0.45 });
  const lens = _maquetteMat('#fff3cf', { rough: 0.2, emissive: '#ffd27a', emissiveI: opts.headlightIntensity ?? 0.9 });

  const A = new Batch();
  const N = opts.snowMat || null;
  const X = [0, 0, Math.PI / 2], Z = [Math.PI / 2, 0, 0];

  // Frame rails, crossmembers, axles, fuel tank, exhaust
  for (const s of [-1, 1]) A.box(5.5, 0.15, 0.09, iron, -0.15, 0.74, s * 0.42, 0.015);
  for (const x of [-2.7, -1.5, -0.3, 1.0, 2.3]) A.box(0.10, 0.10, 0.84, iron, x, 0.72, 0, 0);
  A.cyl(0.05, 1.75, iron, 2.0, 0.46, 0, Z, 10);
  A.cyl(0.06, 1.75, iron, -1.5, 0.46, 0, Z, 10);
  A.sphere(0.19, iron, -1.5, 0.46, 0, [1, 1, 0.8]);
  A.cyl(0.035, 2.6, iron, -0.2, 0.52, 0, X, 8);
  A.cyl(0.19, 0.90, P2, -0.25, 0.56, 0.74, X, 14);
  A.cyl(0.04, 0.05, chrome, -0.40, 0.76, 0.74, [0, 0, 0], 10);
  A.cyl(0.035, 2.4, iron, -0.90, 0.44, -0.66, X, 8);
  A.cyl(0.085, 0.50, iron, -0.40, 0.44, -0.66, X, 12);

  // Curved front fenders, running boards & rear mudguards
  const fenderGeo = archGeo(0.56, 0.60, 0.2, Math.PI * 1.02, 0.40, 20);
  for (const s of [-1, 1]) {
    A.put(fenderGeo, P, [2.0, 0.48, s * 0.87]);
    A.box(0.50, 0.04, 0.40, P, 2.62, 0.62, s * 0.87, 0.015, [0, 0, -0.5]);
    A.box(1.25, 0.045, 0.32, P2, 0.78, 0.66, s * 0.98, 0.015);
    A.box(1.25, 0.03, 0.60, P2, -1.5, 1.02, s * 0.84, 0.01);
    A.box(0.03, 0.34, 0.50, rubber, -2.16, 0.82, s * 0.84, 0);
  }
  fenderGeo.dispose();

  // Hood, louver panels, chrome hinge, radiator grille
  A.box(1.42, 0.50, 0.94, P, 1.93, 1.17, 0, 0.07);
  for (const s of [-1, 1]) {
    A.box(1.38, 0.022, 0.50, P, 1.93, 1.445, s * 0.245, 0.01, [s * 0.16, 0, 0]);
    A.box(1.30, 0.36, 0.02, P, 1.93, 1.17, s * 0.478, 0.01);
    for (let i = 0; i < 9; i++) A.box(0.022, 0.26, 0.03, P2, 1.4 + i * 0.13, 1.17, s * 0.49, 0, [0, s * 0.5, 0]);
  }
  A.cyl(0.016, 1.40, chrome, 1.93, 1.488, 0, X, 8);
  A.cyl(0.04, 0.07, chrome, 2.56, 1.50, 0, [0, 0, 0], 10);
  A.box(0.12, 0.78, 1.00, P, 2.64, 1.13, 0, 0.05);
  A.box(0.05, 0.62, 0.82, iron, 2.69, 1.13, 0, 0);
  for (let i = 0; i < 9; i++) A.cyl(0.014, 0.62, chrome, 2.725, 1.13, -0.36 + i * 0.09, [0, 0, 0], 8);
  A.cyl(0.014, 0.84, chrome, 2.728, 1.13, 0, Z, 8);

  // Headlights, front bumper & tow hooks
  const rimTorus = new THREE.TorusGeometry(0.125, 0.016, 8, 20);
  const hookTorus = new THREE.TorusGeometry(0.05, 0.014, 6, 12);
  for (const s of [-1, 1]) {
    A.sphere(0.13, P, 2.42, 1.14, s * 0.70, [1.25, 1, 1]);
    A.cyl(0.022, 0.26, iron, 2.42, 0.98, s * 0.70, [0, 0, 0], 8);
    A.put(rimTorus, chrome, [2.56, 1.14, s * 0.70], [0, Math.PI / 2, 0]);
    A.cyl(0.115, 0.02, lens, 2.565, 1.14, s * 0.70, X, 18);
    A.box(0.34, 0.05, 0.06, iron, 2.72, 0.62, s * 0.42, 0);
    A.put(hookTorus, iron, [2.95, 0.62, s * 0.60], [Math.PI / 2, 0, 0]);
  }
  rimTorus.dispose();
  hookTorus.dispose();
  A.box(0.07, 0.15, 2.10, iron, 2.88, 0.62, 0, 0.02);

  // Cab, doors, handles, windows, visor, mirrors
  A.box(1.20, 0.78, 1.90, P, 0.65, 1.19, 0, 0.06);
  A.box(0.07, 0.70, 1.86, P, 0.085, 1.90, 0, 0.02);
  A.box(1.34, 0.10, 1.96, P, 0.68, 2.29, 0, 0.045);
  for (const s of [-1, 0, 1]) A.box(0.06, 0.68, 0.06, P, 1.215, 1.90, s * 0.91, 0.015);
  for (const s of [-1, 1]) {
    A.box(0.02, 0.60, 0.84, glass, 1.20, 1.90, s * 0.455, 0);
    A.box(1.02, 0.60, 0.02, glass, 0.66, 1.90, s * 0.925, 0);
    A.box(1.10, 0.05, 0.05, P, 0.66, 1.585, s * 0.94, 0);
    A.box(0.92, 0.66, 0.025, P, 0.62, 1.20, s * 0.955, 0.012);
    A.cyl(0.014, 0.15, chrome, 0.30, 1.44, s * 0.985, X, 8);
    A.cyl(0.01, 0.34, iron, 1.30, 1.82, s * 1.08, [s * 0.9, 0, 0], 6);
    A.cyl(0.075, 0.015, iron, 1.30, 1.92, s * 1.22, X, 12);
  }
  A.box(0.40, 0.28, 0.02, glass, 0.05, 1.95, 0, 0, [0, Math.PI / 2, 0]);
  A.box(0.30, 0.025, 1.84, P2, 1.36, 2.20, 0, 0.01, [0, 0, -0.32]);

  // Cargo bed planks, stakes & optional ribbed canvas canopy
  A.box(3.05, 0.07, 2.12, wood, -1.55, 0.95, 0, 0.01);
  for (let i = 0; i < 5; i++) A.box(0.08, 0.10, 2.00, iron, -2.9 + i * 0.68, 0.87, 0, 0);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) A.box(3.05, 0.17, 0.04, wood, -1.55, 1.09 + j * 0.19, s * 1.04, 0.012);
    for (let i = 0; i < 5; i++) A.box(0.07, 0.66, 0.05, P2, -2.95 + i * 0.70, 1.26, s * 1.075, 0.01);
  }
  for (const x of [-0.045, -3.055]) for (let j = 0; j < 3; j++) A.box(0.04, 0.17, 2.04, wood, x, 1.09 + j * 0.19, 0, 0.012);

  const openBed = Boolean(opts.openBed);
  const yL = 1.58, rL = 1.02;
  if (!openBed) {
    const canopyGeo = archGeo(rL - 0.02, rL, 0, Math.PI, 3.0, 24);
    const ribGeo = archGeo(rL - 0.005, rL + 0.03, 0, Math.PI, 0.06, 24);
    const endGeo = new THREE.CircleGeometry(rL - 0.01, 22, 0, Math.PI);
    A.put(canopyGeo, canvasMat, [-1.55, yL, 0], [0, Math.PI / 2, 0], [1, 0.86, 1]);
    for (let i = 0; i < 6; i++) A.put(ribGeo, canvasMat, [-3.02 + i * 0.588, yL, 0], [0, Math.PI / 2, 0], [1, 0.86, 1]);
    for (const x of [-3.04, -0.06]) A.put(endGeo, canvasMat, [x, yL, 0], [0, x < -1 ? -Math.PI / 2 : Math.PI / 2, 0], [1, 0.86, 1]);
    canopyGeo.dispose();
    ribGeo.dispose();
    endGeo.dispose();
    for (const s of [-1, 1]) {
      A.box(3.0, 0.09, 0.03, canvasMat, -1.55, yL - 0.03, s * (rL - 0.01), 0);
      for (let i = 0; i < 10; i++) {
        A.cyl(0.008, 0.36, rope, -2.925 + i * 0.30, 1.42, s * 1.07, [0, 0, (i % 2 ? 1 : -1) * 0.42], 5);
      }
    }
  }

  if (N) {
    if (!openBed) {
      const sCan = archGeo(rL + 0.005, rL + 0.07, Math.PI * 0.27, Math.PI * 0.73, 2.96, 16);
      A.put(sCan, N, [-1.55, yL, 0], [0, Math.PI / 2, 0], [1, 0.86, 1]);
      sCan.dispose();
    }
    A.box(1.28, 0.10, 1.90, N, 0.66, 2.37, 0, 0.05);
    A.box(0.10, 0.05, 1.90, N, 2.88, 0.71, 0, 0.02);
  }

  const separateWheels = opts.separateWheels !== false;
  const wheels = [];
  if (!separateWheels) {
    for (const s of [-1, 1]) {
      wheel3D({ batch: A, x: 2.0, y: 0.46, z: s * 0.86, side: s, rubberMat: rubber, rimMat: P, ironMat: iron });
      wheel3D({ batch: A, x: -1.5, y: 0.46, z: s * 0.90, side: s, dual: true, rubberMat: rubber, rimMat: P, ironMat: iron });
    }
  }

  const group = A.buildGroup(opts.parent || null);
  if (separateWheels) {
    for (const [wx, wz, s, dual] of [[2.0, 0.86, 1, false], [2.0, -0.86, -1, false], [-1.5, 0.90, 1, true], [-1.5, -0.90, -1, true]]) {
      const wg = wheel3D({ side: s, dual, rubberMat: rubber, rimMat: P, ironMat: iron });
      wg.position.set(wx, 0.46, wz);
      group.add(wg);
      wheels.push(wg);
    }
  }

  const decals = [];
  if (opts.number) {
    const tex = _makeDecalTex(String(opts.number), 256, 128);
    if (tex) {
      const dm = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.28), dm);
        m.position.set(0.62, 1.20, s * 0.972);
        if (s < 0) m.rotation.y = Math.PI;
        m.receiveShadow = true;
        group.add(m);
        decals.push(m);
      }
    }
  }

  const hoodCap = new THREE.Mesh(new THREE.SphereGeometry(0.50, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), N || P);
  hoodCap.scale.set(1.3, 0.10, 0.92);
  hoodCap.position.set(1.93, 1.47, 0);
  hoodCap.castShadow = true;
  hoodCap.receiveShadow = true;
  hoodCap.visible = Boolean(N);
  group.add(hoodCap);

  return {
    group,
    hoodCap,
    decals,
    wheels,
    setWheelSpin: (rad) => { for (const w of wheels) w.rotation.z = -rad; },
  };
};
