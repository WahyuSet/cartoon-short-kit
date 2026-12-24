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

/** Self-contained non-indexed geometry merger (position, normal, uv) -> 1 BufferGeometry. */
export const mergeGeos = (geos) => {
  const list = geos.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  if (list.length === 0) return new THREE.BufferGeometry();
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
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
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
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

/** Static geometry batcher: merges meshes sharing a material into 1 draw call (huge speedup on SwiftShader). */
export class Batch {
  constructor() {
    this.groups = new Map();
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
