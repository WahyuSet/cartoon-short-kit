// Modular Visual Engine v2 runtime (Vanilla Three.js r160, zero React/Remotion/bundler).
// Shorts author only web/world.js (createWorld) and web/story.js (timeline, cameras, actors, RENDER_MODE).
import * as THREE from './lib/three.module.js';
import * as T from './toon.js';
import * as P from './paint.js';
import * as B from './build.js';
import * as Shade from './shade.js';
import * as CardShade from './cardshade.js';
import * as PBR from './pbr.js';
import * as GLTF from './gltf.js';
import * as Lights from './lights.js';
import * as Motion from './motion.js';
import * as Actor3DMod from './actor3d.js';
import * as Particles from './particles.js';
import * as Water from './water.js';
import * as Cloth from './cloth.js';
import { NOINK, noInkFallback, WORLD_INK_COLOR, entintar } from './ink.js';
import { PostPipeline } from './post.js';
import * as story from './story.js';
import * as worldMod from './world.js';

const params = new URLSearchParams(window.location.search);
const scale = Math.max(0.1, Number(params.get('scale') || '1') || 1);
const W = Math.round(1080 * scale);
const H = Math.round(1920 * scale);

const canvas = document.getElementById('c');
canvas.width = W;
canvas.height = H;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.08, 1500);
const prevCam = new THREE.PerspectiveCamera(40, W / H, 0.08, 1500);
const _curVP = new THREE.Matrix4();
const _invVP = new THREE.Matrix4();
const _prevVP = new THREE.Matrix4();
// Always enable NOINK (3) so sky, clouds, 2D character cards, and PBR meshes stay visible in Mode A, D, and B.
camera.layers.enable(NOINK);

const renderMode = (story.RENDER_MODE || 'A').toUpperCase();
const lightStyle = story.LIGHT_STYLE === 'painterly' ? 'painterly'
  : story.LIGHT_STYLE === 'ricks' ? 'ricks'
    : story.LIGHT_STYLE === 'classic' ? 'classic'
      : 'bright';
const isPainterly = lightStyle === 'painterly';
renderer.shadowMap.type = isPainterly ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const post = new PostPipeline(renderer, scene, camera, {
  width: W,
  height: H,
  mode: renderMode,
  inkOptions: story.INK_OPTIONS || {},
});

// ---------- 5-stop sky dome + golden sun disc & halo (NOINK) ----------
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
    c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() },
    e: { value: new THREE.Vector4() },
  },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
    void main(){
      float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
      vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
      c = mix(c, c2, smoothstep(e.x, e.y, el));
      c = mix(c, c3, smoothstep(e.y, e.z, el));
      c = mix(c, c4, smoothstep(e.z, e.w, el));
      gl_FragColor = vec4(c, 1.0);
    }`,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), skyMat);
sky.renderOrder = -1;
sky.frustumCulled = false;
sky.layers.set(NOINK);
sky.userData.sky = true;
sky.userData.depthSkip = true;
sky.visible = !isPainterly;
scene.add(sky);
const paintedSky = isPainterly ? Lights.createPaintedSky(scene) : null;

const discTex = () => P.ctex('core_sunDisc', 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => P.ctex('core_sunHalo', 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
    im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true, transparent: true, blending: THREE.AdditiveBlending }));
sunDisc.renderOrder = -0.5;
sunHalo.renderOrder = 5;
for (const sp of [sunDisc, sunHalo]) {
  sp.frustumCulled = false;
  sp.layers.set(NOINK);
  sp.userData.depthSkip = true;
  sp.visible = false;
  scene.add(sp);
}

// ---------- lights & fog ----------
const hemi = new THREE.HemisphereLight('#dcecff', '#b49a78', 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3e0', 2.9);
sun.castShadow = true;
sun.shadow.mapSize.set(isPainterly ? 4096 : 2048, isPainterly ? 4096 : 2048);
sun.shadow.bias = isPainterly ? -0.00015 : -0.0002;
sun.shadow.normalBias = isPainterly ? 0.02 : 0.012;
sun.shadow.radius = isPainterly ? 1.5 : 2;
if (isPainterly) sun.shadow.blurSamples = 8;
scene.add(sun);
scene.add(sun.target);
// Opposite-side subtle 3D rim kicker (no shadows) for PBR & 3D Bean-Head edge separation
const rimLight = new THREE.DirectionalLight('#d8ecff', 0.55);
rimLight.castShadow = false;
scene.add(rimLight);
scene.add(rimLight.target);
scene.fog = new THREE.Fog('#b8d0ec', 16, 185);

// ---------- 2D character & FX card pools (NOINK) ----------
const CM = 2.25; // card height in metres (design 600x1000 -> 2.25 m)
const cardGeo = new THREE.PlaneGeometry(CM * 0.6, CM);
cardGeo.translate(0, CM / 2 - CM * 0.025, 0);
const fxSquareGeo = new THREE.PlaneGeometry(CM * 0.6, CM * 0.6);

const blobTexCache = new Map();
const getBlobTex = (rgb) => {
  const k = rgb.join(',');
  let t = blobTexCache.get(k);
  if (!t) { t = P.contactBlobTex(rgb); blobTexCache.set(k, t); }
  return t;
};

class Card {
  constructor({ lit = true, square = false } = {}) {
    this.square = square;
    this.cw = square ? 600 : 1200;
    this.ch = square ? 600 : 2000;
    this.c = document.createElement('canvas');
    this.c.width = this.cw;
    this.c.height = this.ch;
    this.g = this.c.getContext('2d');
    this.t = new THREE.CanvasTexture(this.c);
    this.t.colorSpace = THREE.SRGBColorSpace;
    this.t.anisotropy = 4;

    if (lit) {
      this.mat = CardShade.cardShade(new THREE.MeshLambertMaterial({
        map: this.t, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide,
      }));
    } else {
      this.mat = new THREE.MeshBasicMaterial({
        map: this.t, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, fog: true,
      });
    }
    this.mesh = new THREE.Mesh(square ? fxSquareGeo : cardGeo, this.mat);
    this.mesh.layers.set(NOINK);
    this.mesh.castShadow = lit;
    this.mesh.receiveShadow = lit;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, map: this.t, alphaTest: 0.5,
    });
    this.blobMat = CardShade.blobMaterial(getBlobTex(Lights.LIGHTS.day.blob));
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(NOINK);
    this.blob.userData.depthSkip = true;
    this.blob.renderOrder = 1;

    scene.add(this.mesh);
    scene.add(this.blob);
    this.key = '';
    this.mesh.visible = this.blob.visible = false;
  }

  draw(key, fn) {
    if (key === this.key) return;
    this.key = key;
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cw, this.ch);
    const sx = this.cw / 600;
    const sy = this.square ? this.ch / 600 : this.ch / 1000;
    g.setTransform(sx, 0, 0, sy, 0, 0);
    const p = new T.Pen(g);
    fn(p);
    this.t.needsUpdate = true;
  }
}

const litCards = [], unlitCards = [], squareFxCards = [];
const getCard = (pool, i, opts) => pool[i] || (pool[i] = new Card(opts));
const actor3dPool = new Actor3DMod.Actor3DPool(scene, { T, renderMode, lightStyle });

// ---------- PBR env cache (Mode D & Mode B) ----------
const pbrEnvCache = new Map();
const getPbrEnv = (mood) => {
  let e = pbrEnvCache.get(mood);
  if (!e) { e = isPainterly ? PBR.makeCleanPbrEnv(renderer, mood) : PBR.makePbrEnv(renderer, mood); pbrEnvCache.set(mood, e); }
  return e;
};

// ---------- camera-relative sun (average shot heading cached per shot ID so dynamic az/el lerps stay O(1)) ----------
const shotFwdCache = new Map();
const tmpFocus = new THREE.Vector3();
const tmpSunDir = new THREE.Vector3();
const tmpDiscCol = new THREE.Color();
function getShotSun(S, L) {
  const az = S.sunAz ?? L.az;
  const el = S.sunEl ?? L.el;
  if (S.worldSun || L.worldSun) {
    const ar = Motion.deg(az), er = Motion.deg(el);
    return tmpSunDir.set(Math.cos(er) * Math.cos(ar), Math.sin(er), Math.cos(er) * Math.sin(ar)).normalize();
  }
  let fwd = shotFwdCache.get(S.id);
  if (!fwd) {
    let fx = 0, fz = 0;
    const a = S.a ?? 0, b = S.b ?? a;
    for (let f = a; f <= b; f += 3) {
      const c = story.camAt(f, S.id);
      const x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    fwd = { x: fx, z: fz };
    shotFwdCache.set(S.id, fwd);
  }
  return Lights.sunDirForShot(fwd.x, fwd.z, az, el, tmpSunDir);
}

function resolveLight(S, f) {
  const modeName = Lights.LIGHTS[S.light] ? S.light : 'day';
  const base = Lights.getLightPreset ? Lights.getLightPreset(modeName, lightStyle) : Lights.LIGHTS[modeName];
  const baseK = Lights.getLookPreset ? Lights.getLookPreset(modeName, lightStyle) : Lights.LOOK[modeName];
  const ov = typeof story.lightFor === 'function' ? (story.lightFor(S, f) || {}) : {};
  const K = ov.look ? { ...baseK, ...ov.look } : baseK;
  return { modeName, L: { ...base, ...ov }, K };
}

function applyLight(modeName, L, K, S, C, f = 0) {
  // Two-tone & character uniforms
  Shade.TONE.uLitCol.value.set(...L.lit);
  Shade.TONE.uShadeCol.value.set(...L.shade);
  Shade.TONE.uShadeLift.value.set(...L.lift);
  Shade.TONE.uLambert.value = L.lambert;
  Shade.TONE.uSideK.value = L.sideK;
  Shade.TONE.uTerm.value = L.term;
  Shade.TONE.uBounce.value.set(...K.bounce);
  Shade.TONE.uSat.value = K.sat;
  const tr = L.toonRim || [0, 0, 0];
  Shade.TONE.uRimCol.value.set(tr[0], tr[1], tr[2]);

  Shade.CHAR.uCharTint.value.set(...L.charTint);
  Shade.CHAR.uCharShade.value = L.charShade;
  Shade.CHAR.uGrad.value = L.charGrad;
  Shade.CHAR.uBodyGrad.value = L.bodyGrad;
  Shade.CHAR.uSideTint.value.set(...L.sideTint);
  CardShade.CARD_K.uPx.value = H / 1920;

  // Three.js lights (also drive PBR MeshStandardMaterial in Mode D & B and 3D actors)
  hemi.color.set(L.sky);
  hemi.groundColor.set(L.ground);
  hemi.intensity = renderMode === 'D' ? (L.pbrHemiI ?? 0.62) : (L.hemiI ?? 0.52);
  sun.color.set(L.sunCol);
  sun.intensity = renderMode === 'D' ? (L.pbrSunI ?? 3.4) : (L.sunI ?? 2.9);

  const sunDir = getShotSun(S, L);
  tmpFocus.set(...(C.shadowAt || C.look));
  if (isPainterly) {
    // Frustum-tight 4096 PCF shadow fitting with elevation floor (keeps golden shadows crisp on the floor).
    const shDir = sunDir.clone();
    const el0 = Math.asin(THREE.MathUtils.clamp(shDir.y, -1, 1));
    const elMin = THREE.MathUtils.degToRad(L.minShadowEl ?? 30);
    if (el0 < elMin) {
      const h = Math.hypot(shDir.x, shDir.z) || 1;
      shDir.set((shDir.x / h) * Math.cos(elMin), Math.sin(elMin), (shDir.z / h) * Math.cos(elMin)).normalize();
    }
    Lights.fitShadowToCamera(sun, shDir, camera, L.shadowDist ?? 26, L.shadowHeight ?? 12, 4096);
    sun.shadow.bias = L.bias ?? -0.00015;
    sun.shadow.normalBias = L.normalBias ?? 0.02;
  } else {
    const dist = camera.position.distanceTo(tmpFocus);
    let ext = L.shadowExt || THREE.MathUtils.clamp(dist * 0.9 + 5, 10, 55);
    if (modeName === 'golden') ext = Math.max(ext, 28);
    sun.position.copy(tmpFocus).addScaledVector(sunDir, 220);
    sun.target.position.copy(tmpFocus);
    const sc = sun.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
    sc.near = 20; sc.far = 480;
    sc.updateProjectionMatrix();
    sun.shadow.bias = L.bias;
    sun.shadow.normalBias = L.normalBias * (ext / 12);
  }

  // Opposite back-3/4 rim light for crisp 3D volume sculpting
  rimLight.color.set(L.rimCol || '#d8ecff');
  rimLight.intensity = renderMode === 'B' ? (L.rimI ?? 0.45) * 0.6 : (L.rimI ?? 0.55);
  rimLight.position.set(
    tmpFocus.x - sunDir.x * 80,
    tmpFocus.y + Math.max(24, sunDir.y * 45 + 22),
    tmpFocus.z - sunDir.z * 80,
  );
  rimLight.target.position.copy(tmpFocus);

  // Sky dome (3-band painted sky in painterly style, or 5-stop gradient dome otherwise)
  if (paintedSky) {
    paintedSky.mesh.position.copy(camera.position);
    Shade.untone(L.skyTop || L.top, paintedSky.mat.uniforms.uA.value);
    Shade.untone(L.skyHor || L.hor, paintedSky.mat.uniforms.uH.value);
    paintedSky.mat.uniforms.uS.value.copy(sunDir);
    paintedSky.mat.uniforms.uK.value = L.uHalo ?? 0.65;
    paintedSky.mat.uniforms.uGold.value = L.uGold ?? 0.0;
    paintedSky.mat.uniforms.uNoche.value = L.uNoche ?? 0.0;
  } else {
    const su = skyMat.uniforms;
    for (let i = 0; i < 5; i++) Shade.untone(K.sky.c[i], su[`c${i}`].value);
    su.e.value.set(Motion.deg(K.sky.e[1]), Motion.deg(K.sky.e[2]), Motion.deg(K.sky.e[3]), Motion.deg(K.sky.e[4]));
    sky.position.copy(camera.position);
  }

  // Fog = untoned horizon/fog colour
  if (renderMode === 'B' && L.fog === false) {
    scene.fog = null;
  } else {
    if (!scene.fog) scene.fog = new THREE.Fog('#b8d0ec', 25, 300);
    Shade.untone(L.fog, scene.fog.color);
    scene.fog.near = L.fogNear;
    scene.fog.far = L.fogFar;
  }

  // Golden sun disc & halo (paintedSky renders its own compact sun glow; standard dome uses sprites)
  const discK = (!paintedSky && L.sunDisc) ? (() => { tmpDiscCol.set(L.sunDisc); return Math.max(tmpDiscCol.r, tmpDiscCol.g, tmpDiscCol.b); })() : 0;
  const hasDisc = discK > 0.01 && renderMode !== 'B';
  sunDisc.visible = sunHalo.visible = hasDisc;
  if (hasDisc) {
    sunDisc.material.color.setRGB(6.0 * discK, 4.4 * discK, 2.4 * discK);
    sunHalo.material.opacity = discK;
    sunDisc.position.copy(camera.position).addScaledVector(sunDir, 900);
    sunHalo.position.copy(camera.position).addScaledVector(sunDir, 850);
    sunDisc.scale.setScalar(72);
    sunHalo.scale.setScalar(420);
  }

  // PBR environment (Mode D & Mode B)
  if (renderMode === 'D') {
    const envKey = L.gradeMix && L.gradeMix.t >= 0.5 ? L.gradeMix.to : modeName;
    PBR.applyPbrScene(scene, camera, getPbrEnv(envKey));
    if (L.envI !== undefined) scene.environmentIntensity = L.envI;
  } else if (renderMode === 'B') {
    const envMood = L.envMood || (modeName === 'night' ? 'night' : 'cave');
    PBR.applyPbrScene(scene, camera, getPbrEnv(envMood));
    if (L.envI !== undefined) scene.environmentIntensity = L.envI;
  } else {
    scene.environment = null;
    camera.layers.enable(NOINK);
  }

  // Sync colored world outline base tint & base painterly character sun/chroma (pointLights synced right before post.render)
  if (L.worldInk) WORLD_INK_COLOR.set(L.worldInk);
  Actor3DMod.syncPainterlyLight({
    sunDir,
    keyColor: L.charKey || L.sunCol,
    ambColor: L.charAmb || L.sky,
  });
}

// ---------- spatial anchors, colliders & post-pose hand helpers ----------
const anchorMap = new Map();
const colliders = [];

const addAnchorReg = (parent, name, localPos = [0, 0, 0]) => {
  const obj = B.addAnchor(parent, name, localPos);
  if (name) anchorMap.set(name, obj);
  return obj;
};
const anchorWorldReg = (nameOrObj, localOrName = null) => {
  if (typeof nameOrObj === 'string') {
    const a = anchorMap.get(nameOrObj);
    return a ? B.anchorWorld(a, localOrName) : null;
  }
  return B.anchorWorld(nameOrObj, localOrName);
};
const addColliderReg = (name, meshOrBox, pad = 0) => {
  const entry = meshOrBox && meshOrBox.isObject3D
    ? { name, mesh: meshOrBox, pad }
    : (meshOrBox && meshOrBox.isBox3)
      ? { name, minX: meshOrBox.min.x - pad, maxX: meshOrBox.max.x + pad, minY: meshOrBox.min.y, maxY: meshOrBox.max.y, minZ: meshOrBox.min.z - pad, maxZ: meshOrBox.max.z + pad }
      : { name, ...(meshOrBox || {}) };
  colliders.push(entry);
  return entry;
};

function resolveArmAnchor(spec) {
  if (!spec || Array.isArray(spec) || typeof spec.anchor !== 'string') return spec;
  const wp = anchorWorldReg(spec.anchor);
  if (!wp) return null;
  const off = spec.offset || [0, 0, 0];
  return {
    ...spec,
    world: [wp[0] + (off[0] || 0), wp[1] + (off[1] || 0), wp[2] + (off[2] || 0)],
  };
}

function resolveActorPrecision(a) {
  let out = a;
  const hasAnchorL = a.armTargetL && !Array.isArray(a.armTargetL) && typeof a.armTargetL.anchor === 'string';
  const hasAnchorR = a.armTargetR && !Array.isArray(a.armTargetR) && typeof a.armTargetR.anchor === 'string';
  if (hasAnchorL || hasAnchorR || a.clear) {
    out = { ...a };
    if (hasAnchorL) out.armTargetL = resolveArmAnchor(a.armTargetL);
    if (hasAnchorR) out.armTargetR = resolveArmAnchor(a.armTargetR);
    if (a.clear && colliders.length > 0) {
      const m = Actor3DMod.getActorMetrics(a.outfit || {}, a.s ?? 1);
      const list = Array.isArray(a.clear)
        ? colliders.filter((c) => a.clear.includes(c.name))
        : (typeof a.clear === 'object' && Array.isArray(a.clear.ignore))
          ? colliders.filter((c) => !a.clear.ignore.includes(c.name))
          : colliders;
      const pad = typeof a.clear === 'object' && typeof a.clear.pad === 'number' ? a.clear.pad : 0.03;
      const y0 = a.y ?? 0;
      const res = B.resolveClearance(a.x ?? 0, a.z ?? 0, m.torsoRadius, list, { y0, y1: y0 + m.headTopY, pad });
      out.x = res.x;
      out.z = res.z;
    }
  }
  return out;
}

function drawCards(actors, fxs, cam, L) {
  for (const pool of [litCards, unlitCards, squareFxCards]) {
    for (const c of pool) c.mesh.visible = c.blob.visible = false;
  }
  actor3dPool.beginFrame();
  const defaultGround = story.DECK ?? 0;
  const blobTex = getBlobTex(L.blob);
  let iLit = 0, iUnlit = 0, iSq = 0;

  const place = (a, isFx) => {
    // Declarative 3D Bean-Head actor (has outfit or rig === '3d', no 2D draw fn) -> Actor3DPool on Layer 0!
    if (!isFx && typeof a.draw !== 'function' && (a.outfit || a.rig === '3d')) {
      actor3dPool.update(resolveActorPrecision(a));
      return;
    }
    const square = Boolean(a.square);
    const lit = !isFx && !a.unlit;
    const c = square
      ? getCard(squareFxCards, iSq++, { lit: false, square: true })
      : lit
        ? getCard(litCards, iLit++, { lit: true, square: false })
        : getCard(unlitCards, iUnlit++, { lit: false, square: false });
    c.draw(a.key, a.draw);
    c.mesh.visible = true;
    c.mesh.position.set(a.x, a.y, a.z);
    const s = a.s || 1;
    c.mesh.scale.set(s * (a.flip ? -1 : 1), s, s);
    c.mesh.rotation.set(0, Math.atan2(cam.position.x - a.x, cam.position.z - a.z) + (a.yaw || 0), a.roll || 0);
    c.mat.color.set(a.tint || '#ffffff');
    c.mat.opacity = a.alpha ?? 1;
    c.mesh.castShadow = isFx ? Boolean(a.shadow) : (a.shadow !== false && (L.actorShadow || a.castShadow !== false));
    c.mesh.receiveShadow = lit && a.receiveShadow !== false;
    c.mesh.renderOrder = a.order || (isFx ? 5 : 2);
    if (!isFx && a.blob !== false && a.y < (a.ground ?? defaultGround) + 0.5) {
      c.blobMat.map = blobTex;
      c.blob.visible = true;
      c.blob.position.set(a.x, (a.ground ?? defaultGround) + 0.02, a.z);
      c.blob.scale.set(0.95 * s, 0.6 * s, 1);
    }
  };

  for (const a of actors) place(a, false);
  for (const a of fxs) place(a, true);
}

// ---------- bootstrap world (sync or async, e.g. PBR texture pack loading) ----------
const ctx = {
  THREE, scene, renderer, camera,
  T, P, B, Shade, CardShade, PBR, GLTF, Lights, Motion, Actor3D: Actor3DMod, Particles, Water, Cloth,
  NOINK, renderMode, lightStyle, scale, width: W, height: H,
  sky, paintedSky, sun, hemi, rimLight, post,
  add: B.add, tbox: B.tbox, strut: B.strut, twoTone: Shade.twoTone,
  gradoPbrMat: PBR.gradoPbrMat,
  makeCleanPbrEnv: PBR.makeCleanPbrEnv,
  paintedWoodMat: P.paintedWoodMat,
  paintedStoneMat: P.paintedStoneMat,
  texHalo: P.texHalo,
  makeContactBlob: P.makeContactBlob,
  entintar,
  WORLD_INK_COLOR,
  Emisor: Particles.Emisor,
  makeLantern3Layer: Particles.makeLantern3Layer,
  PaintedWater: Water.PaintedWater,
  WATER_PALETTES: Water.WATER_PALETTES,
  cloth3D: Cloth.cloth3D,
  sailCanvas: Cloth.sailCanvas,
  RopeBatch: Cloth.RopeBatch,
  ropeMat: Cloth.ropeMat,
  catenary: Cloth.catenary,
  ROPE_TIME: Cloth.ROPE_TIME,
  fitShadowToCamera: Lights.fitShadowToCamera,
  syncPainterlyLight: Actor3DMod.syncPainterlyLight,
  fgPos: Motion.fgPos,
  loadWords: async (url = '/work/words.json') => {
    try {
      const r = await fetch(url);
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data) ? data : (data.words || data.subtitles || []);
    } catch { return []; }
  },
  loadGLB: GLTF.loadGLB, loadGLBPack: GLTF.loadGLBPack,
  buildProp3D: (kind) => Actor3DMod.buildProp3D(kind, renderMode, isPainterly || renderMode === 'D' || renderMode === 'A', isPainterly),
  addAnchor: addAnchorReg,
  anchorWorld: anchorWorldReg,
  placeOn: B.placeOn,
  followHand: B.followHand,
  addCollider: addColliderReg,
  checkClearance: (x, z, r, opts) => B.checkClearance(x, z, r, colliders, opts),
  resolveClearance: (x, z, r, opts) => B.resolveClearance(x, z, r, colliders, opts),
  actorMetrics: Actor3DMod.getActorMetrics,
  actorRig: (id) => actor3dPool.get(id),
  handWorld: (id, side = 'R') => actor3dPool.handWorld(id, side),
  handTransform: (id, side = 'R') => actor3dPool.handTransform(id, side),
};

let worldCtrl = null;
if (typeof worldMod.createWorld === 'function') {
  worldCtrl = await worldMod.createWorld(ctx);
}

function flashAt(f, camFlash = 0) {
  let fl = camFlash || 0;
  const fa = story.FLASH_AT;
  if (typeof fa === 'number') {
    const d = f - fa;
    if (d >= 0 && d < 4) fl = Math.max(fl, [1, 0.75, 0.45, 0.2][d]);
  } else if (Array.isArray(fa)) {
    for (const t0 of fa) {
      const d = f - t0;
      if (d >= 0 && d < 4) fl = Math.max(fl, [1, 0.75, 0.45, 0.2][d]);
    }
  }
  return fl;
}

function applyCamState(cam, C) {
  cam.position.set(...C.pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(...C.look);
  if (C.roll) cam.rotateZ(Motion.deg(C.roll));
  cam.fov = C.fov;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}

function computeMotionBlur(S, f, C) {
  if (story.MOTION_BLUR === false) return null;
  const startF = S.a ?? 0;
  if (f <= startF) return null;
  const cfg = typeof story.MOTION_BLUR === 'object' && story.MOTION_BLUR ? story.MOTION_BLUR : {};
  const shutter = cfg.shutter ?? 0.55;
  const fPrev = Math.max(startF, f - shutter);
  if (fPrev === f) return null;
  const Cprev = story.camAt(fPrev, S.id);
  const dp = Math.hypot(C.pos[0] - Cprev.pos[0], C.pos[1] - Cprev.pos[1], C.pos[2] - Cprev.pos[2]);
  const dl = Math.hypot(C.look[0] - Cprev.look[0], C.look[1] - Cprev.look[1], C.look[2] - Cprev.look[2]);
  const dfov = Math.abs((C.fov || 40) - (Cprev.fov || 40));
  const droll = Math.abs((C.roll || 0) - (Cprev.roll || 0));
  if (dp < 0.004 && dl < 0.004 && dfov < 0.06 && droll < 0.08) return null;

  applyCamState(prevCam, Cprev);
  _curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _invVP.copy(_curVP).invert();
  _prevVP.multiplyMatrices(prevCam.projectionMatrix, prevCam.matrixWorldInverse);
  return {
    invViewProj: _invVP,
    prevViewProj: _prevVP,
    strength: cfg.strength ?? 1.0,
    maxBlur: cfg.maxBlur ?? 0.085,
    threshold: cfg.threshold ?? 0.0065,
  };
}

function renderShotState(S, f, outputTarget = null) {
  const C = story.camAt(f, S.id);
  const { modeName, L, K } = resolveLight(S, f);
  applyCamState(camera, C);

  applyLight(modeName, L, K, S, C, f);
  const W_ = typeof story.worldAt === 'function' ? story.worldAt(f, S.id) : {};
  if (worldCtrl && typeof worldCtrl.update === 'function') {
    worldCtrl.update(f, W_, L, S, K);
  }
  const worldApi = { anchor: anchorWorldReg, metrics: Actor3DMod.getActorMetrics, colliders };
  const actors = typeof story.actorsAt === 'function' ? story.actorsAt(f, T, S.id, worldApi) : [];
  const fxs = typeof story.fxAt === 'function' ? story.fxAt(f, T, S.id, worldApi) : [];
  drawCards(actors, fxs, camera, L);
  if (worldCtrl && typeof worldCtrl.afterActors === 'function') {
    worldCtrl.afterActors(f, W_, ctx, S);
  }
  const pts = worldCtrl && typeof worldCtrl.getPointLights === 'function'
    ? (worldCtrl.getPointLights(modeName, f) || [])
    : [];
  Actor3DMod.syncPainterlyLight({ pointLights: pts });
  noInkFallback(scene);

  const D = typeof story.dofAt === 'function' ? story.dofAt(f, S.id) : { focus: 10, cInf: 0 };
  const debug = window.DEBUG_E ? 1 : window.DEBUG_ND ? 2 : 0;
  const aoCfg = story.SSAO_OPTIONS === false ? { strength: 0 } : (story.SSAO_OPTIONS || {});
  const defaultAo = (lightStyle === 'ricks' || isPainterly) ? 0 : lightStyle === 'classic' ? (renderMode === 'A' ? 0.32 : 0.48) : 0.24;
  const aoStrength = aoCfg.strength ?? L.aoStrength ?? defaultAo;
  const motionBlur = debug === 0 ? computeMotionBlur(S, f, C) : null;
  const shockwave = C.shockwave ?? C.onda ?? (typeof story.shockwaveAt === 'function' ? story.shockwaveAt(f, S.id) : null);
  post.render({
    lightMode: modeName,
    lightStyle,
    gradeMix: L.gradeMix || null,
    satMul: L.satMul ?? S.satMul ?? 1.0,
    dof: D,
    motionBlur,
    flash: flashAt(f, C.flash),
    gradeAmount: L.gradeAmount,
    bloomIntensity: L.bloomIntensity ?? 0.5,
    aoStrength,
    aoRadius: aoCfg.radius ?? L.aoRadius ?? 0.48,
    aoTint: aoCfg.tint ?? L.aoTint ?? [0.24, 0.23, 0.34],
    lensK: C.lensK ?? C.ojo ?? 0,
    shockwave,
    debug,
    outputTarget,
  });
}

function findXfade(f) {
  const xf = story.XFADE;
  if (!Array.isArray(xf)) return null;
  for (const item of xf) {
    const a = Array.isArray(item) ? item[0] : item.a;
    const b = Array.isArray(item) ? item[1] : item.b;
    if (f >= a && f <= b) {
      const fromId = Array.isArray(item) ? item[2] : item.from;
      const toId = Array.isArray(item) ? item[3] : item.to;
      const sA = story.SHOTS.find((s) => s.id === fromId);
      const sB = story.SHOTS.find((s) => s.id === toId);
      if (sA && sB) return { sA, sB, alpha: Motion.clamp((f - a) / Math.max(1, b - a)) };
    }
  }
  return null;
}

window.renderFrame = (f) => {
  const xf = findXfade(f);
  if (xf && !window.DEBUG_E && !window.DEBUG_ND) {
    post.renderCrossfade(
      (rt) => renderShotState(xf.sA, f, rt),
      (rt) => renderShotState(xf.sB, f, rt),
      xf.alpha,
    );
    return true;
  }
  const S = story.shotAt(f);
  renderShotState(S, f, null);
  return true;
};

const _auditHead = new THREE.Vector3();

window.auditCameras = () => {
  if (typeof story.camAt !== 'function' || !Array.isArray(story.SHOTS)) {
    return { ok: true, reports: [], failures: [] };
  }
  return Motion.checkCameraCurves(story.camAt, story.SHOTS, story.CAMERA_AUDIT_OPTIONS || {});
};

window.auditFrame = () => {
  const reachOverflows = actor3dPool.auditReach();
  const collisions = [];
  const framing = [];
  const footSinks = [];
  const visible = [];
  const auditOpts = story.AUDIT_OPTIONS || {};
  const maxNdcX = auditOpts.maxNdcX ?? 0.84;
  const minNdcY = auditOpts.minNdcY ?? -0.48;
  const maxNdcY = auditOpts.maxNdcY ?? 0.88;
  const footSinkTol = auditOpts.footSinkTol ?? 0.035;

  for (const [id, { rig }] of actor3dPool.actors.entries()) {
    if (!rig.root.visible) continue;
    const s = rig.root.scale.x || 1;
    const m = Actor3DMod.getActorMetrics(rig.outfit, s);
    const p = rig.root.position;
    visible.push({ id, x: p.x, y: p.y, z: p.z, r: m.torsoRadius, top: p.y + m.headTopY });
    const hits = B.checkClearance(p.x, p.z, m.torsoRadius, colliders, { y0: p.y, y1: p.y + m.headTopY, pad: 0.01 });
    for (const h of hits) collisions.push({ actor: id, obstacle: h.name, overlap: Number(h.overlap.toFixed(3)) });

    const feet = rig.getFeetWorld();
    const minFootY = Math.min(feet.L[1], feet.R[1]) - feet.soleOffset;
    if (minFootY < feet.groundY - footSinkTol) {
      footSinks.push({
        actor: id,
        depth: Number((feet.groundY - minFootY).toFixed(3)),
        y: Number(minFootY.toFixed(3)),
        groundY: Number(feet.groundY.toFixed(3)),
      });
    }

    if (rig._checkFraming !== false) {
      const hw = rig.getHeadWorld();
      _auditHead.set(hw[0], hw[1], hw[2]).project(camera);
      const inFrustum = _auditHead.z >= -1 && _auditHead.z <= 1
        && Math.abs(_auditHead.x) <= 1.15 && _auditHead.y >= -1.15 && _auditHead.y <= 1.15;
      if (rig._checkFraming === true || inFrustum) {
        const reasons = [];
        if (_auditHead.z < -1 || _auditHead.z > 1) {
          reasons.push('behind-cam');
        } else {
          if (Math.abs(_auditHead.x) > maxNdcX) reasons.push('edge-x');
          if (_auditHead.y <= minNdcY) reasons.push('subtitle-zone');
          if (_auditHead.y >= maxNdcY) reasons.push('top-edge');
        }
        if (reasons.length) {
          framing.push({
            actor: id,
            ndcX: Number(_auditHead.x.toFixed(2)),
            ndcY: Number(_auditHead.y.toFixed(2)),
            reason: reasons.join('+'),
          });
        }
      }
    }
  }
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i], b = visible[j];
      if (a.top <= b.y || b.top <= a.y) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < a.r + b.r) {
        collisions.push({ actor: a.id, obstacle: b.id, overlap: Number((a.r + b.r - d).toFixed(3)) });
      }
    }
  }
  return { collisions, reachOverflows, framing, footSinks };
};

window.TOTAL = story.TOTAL;
window.RENDER_MODE = renderMode;
window.SCALE = scale;
window.ready = true;
