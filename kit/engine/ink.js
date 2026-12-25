// Pure Three.js r160 InkPass v2 (zero postprocessing package dependency).
// - Layer NOINK (3) excludes characters, FX cards, sky, clouds, and Mode D PBR surfaces.
// - Signed 2nd-difference of 1/z (zero false lines on grazing planes) + normal creases + concave damping.
// - Continuous sub-pixel coverage, resolution-independent pxScale (H / 1920), 3x3 tent AA, gamma-space blend.
import * as THREE from './lib/three.module.js';

/** Layer for objects never outlined by the world ink pass (must match PBR_LAYER in pbr.js). */
export const NOINK = 3;

const DEF = {
  color: '#030303',
  strength: 1.0,
  widthNear: 5.1,
  widthFar: 3.3,
  distNear: 6,
  distFar: 90,
  creaseScale: 0.8,
  depthLo: 0.01,
  depthHi: 0.03,
  angleLo: 35,
  angleHi: 50,
  concaveGain: 0.7,
  farOpacity: 0.95,
  fadeNear: 150,
  fadeFar: 450,
};

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const NORMAL_VERT = /* glsl */ `
#include <common>
uniform mat3 cutUv;
varying vec3 vN;
varying vec3 vV;
varying vec2 vCut;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vN = transformedNormal;
  vCut = (cutUv * vec3(uv, 1.0)).xy;
  #include <begin_vertex>
  #include <project_vertex>
  vV = mvPosition.xyz;
}`;

const NORMAL_FRAG = /* glsl */ `
uniform sampler2D tCut;
uniform float cut;
varying vec3 vN;
varying vec3 vV;
varying vec2 vCut;
void main() {
  if (cut > 0.0 && texture2D(tCut, vCut).a < cut) discard;
  vec3 n;
  if (dot(vN, vN) < 1e-8) n = normalize(cross(dFdx(vV), dFdy(vV)));
  else n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  gl_FragColor = vec4(n, 1.0);
}`;

const MASK_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform sampler2D tMainDepth;
uniform vec2 texel;
uniform float cNear;
uniform float cFar;
uniform float p00;
uniform float p11;
uniform float wNear;
uniform float wFar;
uniform float dNear;
uniform float dFar;
uniform float creaseScale;
uniform float depthLo;
uniform float depthHi;
uniform float cosLo;
uniform float cosHi;
uniform float concaveGain;
uniform float farOpacity;
uniform float fadeNear;
uniform float fadeFar;
uniform float strength;
uniform float useMain;
uniform float pxScale;
uniform vec2 fogRange;
uniform float fogStart;
varying vec2 vUv;

#define RMAX 9

vec2 stepDir(int a) {
  if (a == 0) return vec2(1.0, 0.0);
  if (a == 1) return vec2(0.0, 1.0);
  if (a == 2) return vec2(1.0, 1.0);
  return vec2(1.0, -1.0);
}
float stepLen(int a) { return a < 2 ? 1.0 : 1.41421356; }

float dist(sampler2D t, vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(t, uv).x, cNear, cFar);
}
vec3 viewPos(vec2 uv, float d) {
  vec2 n = uv * 2.0 - 1.0;
  return vec3(n.x * d / p00, n.y * d / p11, -d);
}

float crease(vec3 n0, vec3 P0, float zc, vec2 uq, float zq) {
  vec4 nq = texture2D(tNormal, uq);
  if (nq.a < 0.5 || abs(zq - zc) > zc * depthLo) return 0.0;
  float k = 1.0 - smoothstep(cosHi, cosLo, dot(n0, nq.xyz));
  if (dot(viewPos(uq, zq) - P0, n0) > 0.0) k *= concaveGain;
  return k;
}

void main() {
  vec4 nc = texture2D(tNormal, vUv);
  if (nc.a < 0.5) { gl_FragColor = vec4(0.0); return; }
  float zc = dist(tDepth, vUv);

  // Occlude world ink wherever the main depth buffer has a nearer NOINK object (characters or Mode D PBR).
  if (useMain > 0.5) {
    float zm = dist(tMainDepth, vUv);
    zm = min(zm, dist(tMainDepth, vUv + vec2(texel.x, 0.0)));
    zm = min(zm, dist(tMainDepth, vUv - vec2(texel.x, 0.0)));
    zm = min(zm, dist(tMainDepth, vUv + vec2(0.0, texel.y)));
    zm = min(zm, dist(tMainDepth, vUv - vec2(0.0, texel.y)));
    if (zm < zc * 0.985 - 0.03) { gl_FragColor = vec4(0.0); return; }
  }

  float t = clamp(log(zc / dNear) / log(dFar / dNear), 0.0, 1.0);
  float w = mix(wNear, wFar, t) * pxScale;
  float hc = 0.5 * w * creaseScale;
  float Wc = 1.0 / zc;
  vec3 n0 = nc.xyz;
  vec3 P0 = viewPos(vUv, zc);
  float eD = 0.0, eN = 0.0;
  for (int a = 0; a < 4; a++) {
    vec2 sd = stepDir(a);
    float sl = stepLen(a);
    for (int r = 1; r <= RMAX; r++) {
      vec2 o = sd * texel * float(r);
      float d = (float(r) - 0.5) * sl;
      float cw = clamp(w + 0.5 - d, 0.0, 1.0);
      float ch = clamp(hc + 0.5 - d, 0.0, 1.0);
      if (cw <= 0.0 && ch <= 0.0) break;
      float z1 = dist(tDepth, vUv - o), z2 = dist(tDepth, vUv + o);
      float s = (1.0 / z1 + 1.0 / z2 - 2.0 * Wc) / Wc;
      eD = max(eD, smoothstep(depthLo, depthHi, -s) * cw);
      if (ch > 0.0) eN = max(eN, max(crease(n0, P0, zc, vUv - o, z1), crease(n0, P0, zc, vUv + o, z2)) * ch);
    }
  }

  float ink = max(eD, eN) * strength * mix(1.0, farOpacity, t) * (1.0 - smoothstep(fadeNear, fadeFar, zc));
  float f0 = max(fogRange.x, fogStart);
  float fogK = fogRange.y > f0 ? clamp((zc - f0) / (fogRange.y - f0), 0.0, 1.0) : 0.0;
  gl_FragColor = vec4(ink, fogK, 0.0, 1.0);
}`;

const COMP_FRAG = /* glsl */ `
uniform sampler2D inputBuffer;
uniform sampler2D tMask;
uniform sampler2D tNormal;
uniform vec2 texel;
uniform vec3 inkColor;
uniform vec3 fogColor;
uniform float fogInk;
uniform int debug;
varying vec2 vUv;
float m(float x, float y) { return texture2D(tMask, vUv + vec2(x, y) * texel).r; }
void main() {
  float a = (4.0 * m(0.0, 0.0)
    + 2.0 * (m(1.0, 0.0) + m(-1.0, 0.0) + m(0.0, 1.0) + m(0.0, -1.0))
    + m(1.0, 1.0) + m(-1.0, 1.0) + m(1.0, -1.0) + m(-1.0, -1.0)) / 16.0;
  vec4 c = texture2D(inputBuffer, vUv);
  if (debug == 1) { gl_FragColor = vec4(vec3(1.0 - a), 1.0); return; }
  if (debug == 2) { gl_FragColor = vec4(texture2D(tNormal, vUv).xyz * 0.5 + 0.5, 1.0); return; }
  float fk = texture2D(tMask, vUv).g;
  fk = max(fk, max(texture2D(tMask, vUv + vec2(texel.x, 0.0)).g, texture2D(tMask, vUv - vec2(texel.x, 0.0)).g));
  fk = max(fk, max(texture2D(tMask, vUv + vec2(0.0, texel.y)).g, texture2D(tMask, vUv - vec2(0.0, texel.y)).g));
  vec3 inkC = mix(inkColor, fogColor, fk * fogInk);
  vec3 g = pow(max(c.rgb, 0.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(pow(mix(g, pow(max(inkC, 0.0), vec3(1.0 / 2.2)), a), vec3(2.2)), c.a);
}`;

export class InkPass {
  constructor(scene, camera, options = {}) {
    const o = { ...DEF, ...options };
    this.debug = 0;
    this.world = scene;
    this.cam = camera;
    this.cam.layers.enable(NOINK);
    this.clearCol = new THREE.Color();

    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      samples: 0,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.maskRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });

    this.normalMat = new THREE.ShaderMaterial({
      vertexShader: NORMAL_VERT,
      fragmentShader: NORMAL_FRAG,
      side: THREE.DoubleSide,
      extensions: { derivatives: true },
      uniforms: { tCut: { value: null }, cut: { value: 0 }, cutUv: { value: new THREE.Matrix3() } },
    });
    this.normalMat.onBeforeRender = (_r, _s, _c, _g, object, group) => {
      const mat = object.material;
      const gi = group?.materialIndex ?? 0;
      const src = Array.isArray(mat) ? mat[gi] : mat;
      const u = this.normalMat.uniforms;
      const map = src && src.alphaTest > 0 ? src.map : null;
      u.tCut.value = map;
      u.cut.value = map ? src.alphaTest : 0;
      if (map) {
        map.updateMatrix();
        u.cutUv.value.copy(map.matrix);
      }
      this.normalMat.uniformsNeedUpdate = true;
    };

    const fs = (fragmentShader, uniforms) =>
      new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

    const texel = new THREE.Vector2(1, 1);
    this.maskMat = fs(MASK_FRAG, {
      tNormal: { value: this.rt.texture },
      tDepth: { value: this.rt.depthTexture },
      tMainDepth: { value: null },
      texel: { value: texel },
      cNear: { value: 0.2 },
      cFar: { value: 1500 },
      p00: { value: 1 },
      p11: { value: 1 },
      wNear: { value: o.widthNear },
      wFar: { value: o.widthFar },
      dNear: { value: o.distNear },
      dFar: { value: o.distFar },
      creaseScale: { value: o.creaseScale },
      depthLo: { value: o.depthLo },
      depthHi: { value: o.depthHi },
      cosLo: { value: Math.cos((o.angleLo * Math.PI) / 180) },
      cosHi: { value: Math.cos((o.angleHi * Math.PI) / 180) },
      concaveGain: { value: o.concaveGain },
      farOpacity: { value: o.farOpacity },
      fadeNear: { value: o.fadeNear },
      fadeFar: { value: o.fadeFar },
      strength: { value: o.strength },
      useMain: { value: 0 },
      pxScale: { value: 1 },
      fogRange: { value: new THREE.Vector2(0, 0) },
      fogStart: { value: 60 },
    });

    this.compMat = fs(COMP_FRAG, {
      inputBuffer: { value: null },
      tMask: { value: this.maskRT.texture },
      tNormal: { value: this.rt.texture },
      texel: { value: texel },
      inkColor: { value: new THREE.Color(o.color) },
      fogColor: { value: new THREE.Color() },
      fogInk: { value: 0.3 },
      debug: { value: 0 },
    });

    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMat);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
  }

  set(options) {
    const u = this.maskMat.uniforms;
    const map = [
      ['widthNear', 'wNear'], ['widthFar', 'wFar'], ['distNear', 'dNear'], ['distFar', 'dFar'],
      ['creaseScale', 'creaseScale'], ['depthLo', 'depthLo'], ['depthHi', 'depthHi'],
      ['concaveGain', 'concaveGain'], ['farOpacity', 'farOpacity'], ['fadeNear', 'fadeNear'],
      ['fadeFar', 'fadeFar'], ['strength', 'strength'],
    ];
    for (const [k, n] of map) if (options[k] !== undefined) u[n].value = options[k];
    if (options.angleLo !== undefined) u.cosLo.value = Math.cos((options.angleLo * Math.PI) / 180);
    if (options.angleHi !== undefined) u.cosHi.value = Math.cos((options.angleHi * Math.PI) / 180);
    if (options.color !== undefined) this.compMat.uniforms.inkColor.value.set(options.color);
  }

  setSize(width, height) {
    this.rt.setSize(width, height);
    this.maskRT.setSize(width, height);
    this.maskMat.uniforms.texel.value.set(1 / width, 1 / height);
    this.maskMat.uniforms.pxScale.value = height / 1920;
  }

  render(renderer, inputTexture, mainDepthTexture, outputTarget) {
    const scene = this.world, cam = this.cam;
    const autoClear = renderer.autoClear, shadowAuto = renderer.shadowMap.autoUpdate;
    const mask = cam.layers.mask, override = scene.overrideMaterial, background = scene.background;
    renderer.getClearColor(this.clearCol);
    const clearAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;

    // 1) World-only (layer 0) normals + depth
    cam.layers.disable(NOINK);
    scene.overrideMaterial = this.normalMat;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);

    cam.layers.mask = mask;
    scene.overrideMaterial = override;
    scene.background = background;
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.setClearColor(this.clearCol, clearAlpha);

    // 2) Edge mask
    const u = this.maskMat.uniforms, e = cam.projectionMatrix.elements;
    u.tMainDepth.value = mainDepthTexture || null;
    u.useMain.value = mainDepthTexture ? 1 : 0;
    u.cNear.value = cam.near;
    u.cFar.value = cam.far;
    u.p00.value = e[0];
    u.p11.value = e[5];
    const fog = scene.fog;
    if (fog && fog.isFog) {
      u.fogRange.value.set(fog.near, fog.far);
      this.compMat.uniforms.fogColor.value.copy(fog.color);
    } else {
      u.fogRange.value.set(0, 0);
    }
    this.quad.material = this.maskMat;
    renderer.setRenderTarget(this.maskRT);
    renderer.render(this.fsScene, this.fsCam);

    // 3) Anti-aliased gamma-space composite directly into outputTarget
    this.compMat.uniforms.inputBuffer.value = inputTexture;
    this.compMat.uniforms.debug.value = this.debug;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(outputTarget);
    renderer.render(this.fsScene, this.fsCam);

    renderer.autoClear = autoClear;
  }

  dispose() {
    this.rt.depthTexture?.dispose();
    this.rt.dispose();
    this.maskRT.dispose();
    this.normalMat.dispose();
    this.maskMat.dispose();
    this.compMat.dispose();
    this.quad.geometry.dispose();
  }
}

/** Safety net for the NOINK contract: sprites, depthWrite:false meshes, cards with customDepthMaterial,
 *  and alpha-tested MeshBasicMaterial FX cards are moved onto NOINK automatically. */
export function noInkFallback(root) {
  root.traverse((o) => {
    if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
    if (o.layers.mask === (1 << NOINK)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const card = !!o.customDepthMaterial || o.isSprite || o.isPoints || o.isLine;
    const noDepth = mats.some((x) => x && x.depthWrite === false);
    const basicCut = mats.some((x) => x && x.isMeshBasicMaterial && x.alphaTest > 0);
    if (card || noDepth || basicCut) o.layers.set(NOINK);
  });
}

// ---------------- Screen-Clamped Colored Hull Outlines (RicksClips entintar) ----------------
/** Global base ink colour for entintar() world outlines; synced automatically per mood in core.js. */
export const WORLD_INK_COLOR = new THREE.Color('#2a160e');
const _tintaDone = new WeakSet();
const _resVec = new THREE.Vector2(1080, 1920);
const _avgTexCache = new Map();

function addSmoothNormalAttr(geo) {
  if (_tintaDone.has(geo) || !geo?.attributes?.position) return;
  _tintaDone.add(geo);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, nn = geo.attributes.normal, N = p.count;
  const out = new Float32Array(N * 3), buckets = new Map();
  for (let i = 0; i < N; i++) {
    const k = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
    let a = buckets.get(k);
    if (!a) { a = []; buckets.set(k, a); }
    a.push(i);
  }
  for (const ids of buckets.values()) {
    let x = 0, y = 0, z = 0;
    for (const i of ids) { x += nn.getX(i); y += nn.getY(i); z += nn.getZ(i); }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) { out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; }
  }
  geo.setAttribute('nTinta', new THREE.BufferAttribute(out, 3));
}

const TINTA_VERT = /* glsl */ `attribute vec3 nTinta; uniform float uG, uMin, uMax; uniform vec2 uRes;
#include <common>
#include <fog_pars_vertex>
void main(){
  vec4 localPos = vec4(position, 1.0);
  vec3 localN = nTinta;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localN = mat3(instanceMatrix) * localN;
  #endif
  vec4 mvPosition = modelViewMatrix * localPos;
  vec3 n = normalize(normalMatrix * localN);
  gl_Position = projectionMatrix * mvPosition;
  vec2 d = n.xy; float l = length(d); d = l > 1e-5 ? d / l : vec2(0.0);
  float k = uRes.y / 1920.0;
  float px = clamp(uG * projectionMatrix[1][1] * uRes.y * 0.5 / max(gl_Position.w, 1e-3), uMin * k, uMax * k);
  gl_Position.xy += d * px * 2.0 / uRes * gl_Position.w;
  #include <fog_vertex>
}`;

const TINTA_FRAG = /* glsl */ `uniform vec3 uColor;
#include <common>
#include <fog_pars_fragment>
void main(){
  gl_FragColor = vec4(uColor, 1.0);
  #include <fog_fragment>
}`;

function getAvgMatColor(mat) {
  const c = mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1);
  const map = mat.map;
  if (map && map.image && typeof document !== 'undefined') {
    let avg = _avgTexCache.get(map.uuid);
    if (avg === undefined) {
      avg = null;
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1;
        const g = cv.getContext('2d'); g.drawImage(map.image, 0, 0, 1, 1);
        const d = g.getImageData(0, 0, 1, 1).data;
        if (d[3] > 8) avg = new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
      } catch {}
      _avgTexCache.set(map.uuid, avg);
    }
    if (avg) c.multiply(avg);
  }
  return c;
}

/** Attach screen-pixel-clamped colored BackSide hull outlines to meshes (including InstancedMesh) under `root`.
 *  `tono` (0..1) blends each outline toward a darkened version of the mesh's own colour. Placed on NOINK to avoid double strokes. */
export function entintar(root, opts = {}) {
  const grosor = opts.grosor ?? 0.016;
  const min = opts.min ?? 2.2;
  const max = opts.max ?? 5.5;
  const tono = opts.tono ?? 0.65;
  const list = [];
  const walk = (o) => {
    if (!o || o.userData?.sinTinta || o.userData?.esTinta) return;
    if (o.isMesh && !o.isSprite) list.push(o);
    for (const ch of o.children || []) walk(ch);
  };
  walk(root);
  const created = [];
  for (const me of list) {
    const mt = Array.isArray(me.material) ? me.material[0] : me.material;
    if (!mt || mt.transparent || mt.isShaderMaterial || mt.isMeshBasicMaterial || mt.side !== THREE.FrontSide || !me.visible) continue;
    addSmoothNormalAttr(me.geometry);
    const osc = getAvgMatColor(mt).convertLinearToSRGB().multiplyScalar(0.32);
    const darkLin = new THREE.Color().setRGB(osc.r, osc.g, osc.b, THREE.SRGBColorSpace);
    const colUniform = WORLD_INK_COLOR.clone().lerp(darkLin, tono);
    const mat = new THREE.ShaderMaterial({
      vertexShader: TINTA_VERT,
      fragmentShader: TINTA_FRAG,
      side: THREE.BackSide,
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uColor: { value: colUniform },
        uG: { value: grosor },
        uMin: { value: min },
        uMax: { value: max },
        uRes: { value: _resVec },
      },
    });
    let hull;
    if (me.isInstancedMesh) {
      hull = new THREE.InstancedMesh(me.geometry, mat, me.count);
      hull.instanceMatrix = me.instanceMatrix;
      hull.frustumCulled = me.frustumCulled;
    } else {
      hull = new THREE.Mesh(me.geometry, mat);
    }
    hull.userData.esTinta = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.layers.set(NOINK);
    hull.onBeforeRender = (r) => {
      r.getDrawingBufferSize(_resVec);
      mat.uniforms.uColor.value.copy(WORLD_INK_COLOR).lerp(darkLin, tono);
    };
    me.add(hull);
    created.push(hull);
  }
  return created;
}
