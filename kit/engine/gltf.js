// Zero-dependency .glb / .gltf 3D asset loader for hero props & sculpted Blender sets (Pure Three.js r160 ESM).
// Serves /assets/* from project web/assets/ (or zero-copy fallback kit/vendor/assets/).
import * as THREE from './lib/three.module.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { NOINK } from './ink.js';
import { stylizePbr } from './pbr.js';
import { attachOutlineShell } from './actor3d.js';

const loader = new GLTFLoader();
const cache = new Map();

function postProcess(rawScene, animations = [], opts = {}) {
  const root = new THREE.Group();
  const inner = rawScene.clone(true);
  root.add(inner);

  // Normalize scale & rest bounding-box base flush on y = 0 when normalizeHeight is specified
  if (opts.normalizeHeight && opts.normalizeHeight > 0) {
    inner.updateMatrixWorld(true);
    const box0 = new THREE.Box3().setFromObject(inner);
    const sz0 = new THREE.Vector3();
    box0.getSize(sz0);
    if (sz0.y > 1e-5) {
      const k = opts.normalizeHeight / sz0.y;
      inner.scale.multiplyScalar(k);
      inner.updateMatrixWorld(true);
      const box1 = new THREE.Box3().setFromObject(inner);
      const ctr = new THREE.Vector3();
      box1.getCenter(ctr);
      if (opts.centerXZ !== false) {
        inner.position.x -= ctr.x;
        inner.position.z -= ctr.z;
      }
      if (opts.groundY !== false) {
        inner.position.y -= box1.min.y;
      }
    }
  }

  if (opts.scale !== undefined) {
    if (Array.isArray(opts.scale)) root.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    else root.scale.setScalar(opts.scale);
  }
  if (Array.isArray(opts.position)) root.position.set(opts.position[0], opts.position[1], opts.position[2]);
  if (Array.isArray(opts.rotation)) root.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);

  const cast = opts.castShadow ?? true;
  const receive = opts.receiveShadow ?? true;
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = cast;
    o.receiveShadow = receive;
    if (opts.noInk) o.layers.set(NOINK);
    meshes.push(o);
  });

  if (opts.stylized) {
    stylizePbr(root, typeof opts.stylized === 'object' ? opts.stylized : {});
  }

  if (opts.outline) {
    const w = typeof opts.outline === 'number' ? opts.outline : (opts.outline.width ?? 0.015);
    const col = typeof opts.outline === 'object' && opts.outline.color ? opts.outline.color : '#2d1f1d';
    for (const m of meshes) attachOutlineShell(m, w, col);
  }

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (opts.parent) opts.parent.add(root);
  return { scene: root, animations, box, size };
}

/** Parse an ArrayBuffer or JSON string containing a .glb / .gltf asset directly (works in browser & Node tests). */
export function parseGLB(data, opts = {}) {
  return new Promise((resolve, reject) => {
    loader.parse(
      data,
      opts.resourcePath || '',
      (gltf) => resolve(postProcess(gltf.scene, gltf.animations || [], opts)),
      reject,
    );
  });
}

/** Load and cache a .glb / .gltf 3D asset by URL (e.g. '/assets/kettle.glb'), returning a configured instance clone. */
export async function loadGLB(url, opts = {}) {
  const resolved = url.startsWith('http') || url.startsWith('/') || url.startsWith('data:') ? url : '/' + url.replace(/^\/+/, '');
  let entryPromise = opts.cache === false ? null : cache.get(resolved);
  if (!entryPromise) {
    entryPromise = loader.loadAsync(resolved).catch((err) => {
      cache.delete(resolved);
      throw err;
    });
    if (opts.cache !== false) cache.set(resolved, entryPromise);
  }
  const gltf = await entryPromise;
  return postProcess(gltf.scene, gltf.animations || [], opts);
}

/** Load multiple .glb assets in parallel from a `{ key: url | { url, ...opts } }` map. */
export async function loadGLBPack(manifest, defaultOpts = {}) {
  const entries = await Promise.all(
    Object.entries(manifest).map(async ([k, spec]) => {
      const isStr = typeof spec === 'string';
      const url = isStr ? spec : spec.url;
      const opts = isStr ? defaultOpts : { ...defaultOpts, ...spec };
      return [k, await loadGLB(url, opts)];
    }),
  );
  return Object.fromEntries(entries);
}

/** Dispose GPU geometries & materials of a loaded GLB root group. */
export function disposeGLB(root) {
  if (!root) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) m?.dispose();
  });
}
