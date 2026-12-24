// Optional Hybrid PBR toolkit for Mode D (Outdoor Selective Hybrid) and Mode B (Indoor / Dark Hybrid).
// Pure Three.js r160 ES module (zero React/Remotion/postprocessing dependencies).
import * as THREE from './lib/three.module.js';

/** Layer excluding PBR meshes from InkPass in Mode D. Must match NOINK = 3 in ink.js. */
export const PBR_LAYER = 3;

/** Built-in CC0 1K starter packs shipped under kit/vendor/pbr/<name>/{diff,nor,rough}.jpg. */
export const PBR_PACKS = [
  'asphalt', 'brick', 'cobble', 'concrete', 'dirt', 'grass', 'marble',
  'metal', 'metal_clean', 'plaster', 'rock', 'roof',
  'wood', 'wood_light', 'wood_white',
];

const setCache = new Map();

const defaultResolve = (relPath) => '/' + relPath.replace(/^\/+/, '');

const loadTex = (loader, url, isColor) =>
  new Promise((resolve, reject) => {
    loader.load(
      url,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      reject,
    );
  });

/** Load and cache a 1K PBR map triple (diff/nor/rough).
 *  By default loads from /pbr/<name>/{diff,nor,rough}.jpg (served zero-copy by render.mjs). */
export function loadPbrSet(name, resolveUrl = defaultResolve) {
  const base = resolveUrl(`pbr/${name}`);
  const hit = setCache.get(base);
  if (hit) return hit;

  const loader = new THREE.TextureLoader();
  const promise = Promise.all([
    loadTex(loader, resolveUrl(`pbr/${name}/diff.jpg`), true),
    loadTex(loader, resolveUrl(`pbr/${name}/nor.jpg`), false),
    loadTex(loader, resolveUrl(`pbr/${name}/rough.jpg`), false),
  ])
    .then(([map, normalMap, roughnessMap]) => ({ map, normalMap, roughnessMap }))
    .catch((err) => {
      setCache.delete(base);
      throw err;
    });

  setCache.set(base, promise);
  return promise;
}

/** Load multiple PBR packs in parallel and return a dictionary keyed by pack name. */
export async function loadPbrPack(names, resolveUrl = defaultResolve) {
  const entries = await Promise.all(names.map(async (name) => [name, await loadPbrSet(name, resolveUrl)]));
  return Object.fromEntries(entries);
}

const cloneRep = (tex, rx, ry) => {
  if (rx === 1 && ry === 1) return tex;
  const copy = tex.clone();
  copy.repeat.set(rx, ry);
  copy.needsUpdate = true;
  return copy;
};

/** Create a calibrated MeshStandardMaterial from a loaded PbrSet without mutating cached textures.
 *  Keep default rx=1, ry=1 for tbox()/boxGeo() which already scale UVs in metres!
 *  Set `stylized: true` for RicksClips matte painted 3D sets (gentle bump, zero glossy plastic/chrome shine). */
export function pbrMat(set, opts = {}) {
  const rx = opts.rx ?? 1;
  const ry = opts.ry ?? 1;
  const sty = Boolean(opts.stylized);
  const norm = opts.norm ?? (sty ? 0.42 : 1.5);
  return new THREE.MeshStandardMaterial({
    map: cloneRep(set.map, rx, ry),
    normalMap: cloneRep(set.normalMap, rx, ry),
    normalScale: new THREE.Vector2(norm, norm),
    roughnessMap: sty ? null : cloneRep(set.roughnessMap, rx, ry),
    roughness: opts.rough ?? (sty ? 0.94 : 1.0),
    metalness: opts.metal ?? (sty ? 0.04 : 0.0),
    color: opts.color ?? '#ffffff',
    envMapIntensity: opts.env ?? (sty ? 0.50 : 0.62),
    side: opts.side ?? THREE.FrontSide,
  });
}

/** Convert any 3D mesh/group (e.g. loaded .glb asset) into RicksClips matte stylized PBR (soft bump, low shine). */
export function stylizePbr(obj, opts = {}) {
  const maxNorm = opts.maxNorm ?? 0.45;
  const minRough = opts.minRough ?? 0.78;
  const maxMetal = opts.maxMetal ?? 0.14;
  const envI = opts.env ?? 0.32;
  const patch = (m) => {
    if (!m || !m.isMeshStandardMaterial) return;
    if (m.normalScale) {
      m.normalScale.x = Math.min(m.normalScale.x, maxNorm);
      m.normalScale.y = Math.min(m.normalScale.y, maxNorm);
    }
    const isEmissive = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01 && (m.emissiveIntensity ?? 1) > 0.01;
    if (!isEmissive) {
      m.roughness = Math.max(m.roughness ?? 0.5, minRough);
      m.metalness = Math.min(m.metalness ?? 0, maxMetal);
    }
    m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, envI);
    m.needsUpdate = true;
  };
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) o.material.forEach(patch);
    else patch(o.material);
  });
  return obj;
}

/** Tag a PBR mesh or group onto PBR_LAYER (NOINK) for Mode D so InkPass skips it while keeping depth occlusion. */
export function markPbr(obj) {
  obj.traverse((o) => {
    o.layers.set(PBR_LAYER);
  });
  return obj;
}

const ENV_MOODS = {
  day: { top: '#589ce8', mid: '#e0efff', bot: '#c9b898', keyRgb: [4.8, 4.5, 3.9], keyPos: [7, 9, 5] },
  golden: { top: '#866ba8', mid: '#ffd09c', bot: '#9e7d6c', keyRgb: [5.4, 3.6, 2.2], keyPos: [8, 4.5, 4] },
  night: { top: '#283668', mid: '#526296', bot: '#3c3a5c', keyRgb: [3.0, 3.4, 4.6], keyPos: [-6, 8, 5] },
  cave: { top: '#3c2a1e', mid: '#7d5232', bot: '#3a2a20', keyRgb: [5.6, 3.6, 1.8], keyPos: [6, 2.8, 4] },
};

/** Build a lightweight procedural PMREM environment texture (no .hdr files required). */
export function makePbrEnv(renderer, mood = 'day') {
  const spec = ENV_MOODS[mood] || ENV_MOODS.day;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      top: { value: new THREE.Color(spec.top) },
      mid: { value: new THREE.Color(spec.mid) },
      bot: { value: new THREE.Color(spec.bot) },
    },
    vertexShader:
      'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, bot; varying vec3 vP;
      void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(mid, top, pow(y, 0.55)) : mix(mid, bot, pow(-y, 0.6)); gl_FragColor = vec4(c, 1.0); }`,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const cardGeo = new THREE.PlaneGeometry(6, 6);
  const cardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(...spec.keyRgb),
    side: THREE.DoubleSide,
  });
  const keyCard = new THREE.Mesh(cardGeo, cardMat);
  keyCard.position.set(...spec.keyPos);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  cardGeo.dispose();
  cardMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

/** Bind PMREM environment and ensure PBR_LAYER (NOINK) stays enabled on the camera in both Mode D and Mode B. */
export function applyPbrScene(scene, cam, env) {
  scene.environment = env;
  cam.layers.enable(PBR_LAYER);
}

/** Release GPU memory for a PbrSet's three textures. */
export function disposePbrSet(set) {
  set.map.dispose();
  set.normalMap.dispose();
  set.roughnessMap.dispose();
}
