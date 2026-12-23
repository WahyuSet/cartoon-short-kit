// Procedural 3D Bean-Head character rig + 3D hats + 3D held props (pure Three.js r160, zero external models).
// Renders on Layer 0 so InkPass v2 outlines characters cleanly from any 360-degree camera angle
// while smooth sphere/capsule normals keep faces completely free of interior crease scribbles.
import * as THREE from './lib/three.module.js';
import * as Shade from './shade.js';
import { NOINK } from './ink.js';

const INK = '#241726';
const DEFAULT_SKIN = '#fff4e4';
const DEFAULT_WHITE_HAIR = '#e6e8ec';

export const HAIR_STYLES = [
  'hair',
  'hair_bowl',
  'hair_bun',
  'hair_long',
  'hair_ponytail',
  'hair_spiky',
  'hair_curly',
  'hair_sidepart',
  'hair_balding',
  'hair_balding_white',
  'hair_mullet',
];

export const isHairStyle = (kind) => kind === 'hair' || (typeof kind === 'string' && kind.startsWith('hair_'));

/** Normal-extruded BackSide inverted-hull cartoon outline material (Blender Solidify style, uniform on heads/torsos/hats). */
function makeOutlineMat(width = 0.016, color = INK) {
  return new THREE.ShaderMaterial({
    uniforms: { uWidth: { value: width }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `uniform float uWidth;
      void main() {
        vec3 p = position + normalize(normal) * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
    toneMapped: false,
  });
}

function attachOutlineShell(mesh, width = 0.016) {
  const sh = new THREE.Mesh(mesh.geometry, makeOutlineMat(width));
  sh.castShadow = false;
  sh.receiveShadow = false;
  sh.layers.set(NOINK);
  mesh.add(sh);
  return sh;
}

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function updateNoodleTube(holder, p0, p1, p2, radius, key) {
  if (holder.tubeKey === key) return;
  holder.tubeKey = key;
  const curve = new THREE.QuadraticBezierCurve3(p0.clone(), p1.clone(), p2.clone());
  const nextGeo = new THREE.TubeGeometry(curve, 14, radius, 8, false);
  if (holder.tubeMesh.geometry) holder.tubeMesh.geometry.dispose();
  holder.tubeMesh.geometry = nextGeo;
}

const BUILDS = {
  adult: { headR: 0.30, headSx: 1.06, headSy: 0.98, headSz: 0.96, torsoR: 0.215, torsoH: 0.25, torsoSx: 1.06, torsoSz: 0.88, legLen: 0.56, armUpper: 0.24, armFore: 0.22 },
  stout: { headR: 0.31, headSx: 1.10, headSy: 0.96, headSz: 0.98, torsoR: 0.265, torsoH: 0.24, torsoSx: 1.12, torsoSz: 1.02, legLen: 0.52, armUpper: 0.24, armFore: 0.22 },
  kid:   { headR: 0.27, headSx: 1.08, headSy: 0.98, headSz: 0.96, torsoR: 0.165, torsoH: 0.18, torsoSx: 1.04, torsoSz: 0.88, legLen: 0.40, armUpper: 0.18, armFore: 0.16 },
};

// All 17 ArmPose presets from toon.ts + 6 expressive acting/combat poses mapped to 3D shoulder (pitch, roll, yaw) + elbow bend/roll (radians).
// Convention: side = -1 (character's right / screen-left when facing +Z), side = +1 (character's left / screen-right).
// Positive pitch rotates the downward arm FORWARD toward +Z; positive roll (multiplied by side) lifts arm OUTWARD.
export const ARM_POSES = {
  none:    { sp: 0,     sr: 0,     sy: 0,     eb: 0,    hidden: true },
  hang:    { sp: 0.06,  sr: 0.14,  sy: 0,     eb: 0.14 },
  hip:     { sp: -0.14, sr: 0.78,  sy: -0.22, eb: 1.56, er: -1.18 },
  point:   { sp: 1.42,  sr: 0.22,  sy: -0.12, eb: 0.12 },
  two:     { sp: 1.25,  sr: 0.58,  sy: 0.08,  eb: 0.85 },
  thumb:   { sp: 0.92,  sr: 0.36,  sy: 0.12,  eb: 0.72 },
  up:      { sp: 2.55,  sr: 0.48,  sy: 0.0,   eb: 0.28 },
  wave:    { sp: 2.25,  sr: 0.68,  sy: 0.0,   eb: 0.65, waveAmp: 0.42 },
  chin:    { sp: 1.15,  sr: 0.18,  sy: -0.52, eb: 1.72 },
  cross:   { sp: 0.62,  sr: 0.08,  sy: -0.78, eb: 1.38 },
  cheek:   { sp: 1.38,  sr: 0.32,  sy: -0.45, eb: 1.65 },
  cover:   { sp: 1.28,  sr: 0.14,  sy: -0.62, eb: 1.68 },
  whisper: { sp: 1.22,  sr: 0.24,  sy: -0.54, eb: 1.58 },
  slide:   { sp: 0.88,  sr: 0.34,  sy: 0.18,  eb: 0.35 },
  belly:   { sp: 0.42,  sr: 0.12,  sy: -0.65, eb: 1.18 },
  temple:  { sp: 1.78,  sr: 0.52,  sy: -0.35, eb: 1.48 },
  reach:   { sp: 1.32,  sr: 0.18,  sy: 0.05,  eb: 0.20 },
  // Expressive acting & combat poses
  shrug:   { sp: 0.18,  sr: 0.56,  sy: 0.10,  eb: 0.32, er: 1.78 },
  cower:   { sp: 1.32,  sr: 0.16,  sy: -0.68, eb: 1.85 },
  thrust:  { sp: 1.54,  sr: 0.08,  sy: -0.22, eb: 0.08 },
  guard:   { sp: 1.24,  sr: 0.36,  sy: -0.46, eb: 1.08 },
  present: { sp: 0.86,  sr: 0.96,  sy: 0.42,  eb: 0.24 },
  raise:   { sp: 2.38,  sr: 0.62,  sy: 0.14,  eb: 0.42 },
};

const toArmTuple = (spec) => {
  if (Array.isArray(spec)) return [spec[0] || 0, spec[1] ?? 0.14, spec[2] || 0, spec[3] ?? 0.15, spec[4] || 0];
  const p = ARM_POSES[spec] || ARM_POSES.hang;
  return [p.sp || 0, p.sr || 0, p.sy || 0, p.eb || 0, p.er || 0];
};

/** Smoothly interpolate between two arm poses (preset names or [sp, sr, sy, eb, er] arrays) with optional easing (e.g. M.back, M.anticip). */
export function blendArm(poseA, poseB, t, easeFn = null) {
  const a = toArmTuple(poseA), b = toArmTuple(poseB);
  const u = typeof easeFn === 'function' ? easeFn(t) : t;
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
    a[3] + (b[3] - a[3]) * u,
    a[4] + (b[4] - a[4]) * u,
  ];
}

const makeCanvas = (w, h) => {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { canvas: c, ctx: c.getContext('2d') };
  }
  return { canvas: { width: w, height: h }, ctx: null };
};

const mixHex = (a, b, t) => {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return '#' + ca.lerp(cb, t).getHexString();
};

/** Create a toon or PBR material calibrated for the active render mode. */
export function makeActorMat(color, renderMode = 'A', opts = {}) {
  const map = opts.map || null;
  if (renderMode === 'B') {
    return new THREE.MeshStandardMaterial({
      color: map ? '#ffffff' : color,
      map,
      roughness: opts.roughness ?? 0.72,
      metalness: opts.metalness ?? 0.0,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 0.0,
      side: opts.side ?? THREE.FrontSide,
    });
  }
  if (opts.emissive && (opts.emissiveIntensity ?? 0) > 0) {
    return new THREE.MeshStandardMaterial({
      color,
      emissive: opts.emissive,
      emissiveIntensity: opts.emissiveIntensity,
      roughness: opts.roughness ?? 0.3,
      metalness: opts.metalness ?? 0.2,
    });
  }
  const base = opts.shiny
    ? new THREE.MeshPhongMaterial({ color: map ? '#ffffff' : color, map, specular: '#ffffff', shininess: 55, side: opts.side ?? THREE.FrontSide })
    : new THREE.MeshLambertMaterial({ color: map ? '#ffffff' : color, map, side: opts.side ?? THREE.FrontSide });
  return Shade.twoTone(base, opts.liftK ?? 0.65, opts.shadeFloor ?? 0);
}

const shadowMesh = (geo, mat, cast = true, receive = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
};

/** Deformed 3D bean-head sphere geometry (subtle crown taper & fuller jaw matching toon.ts headBlob). */
function makeBeanHeadGeo(r) {
  const g = new THREE.SphereGeometry(r, 32, 24);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const yn = y / r; // -1 chin .. +1 crown
    const taper = 1.0 - 0.06 * yn - 0.03 * yn * yn;
    pos.setXYZ(i, x * taper, y, z * taper);
  }
  g.computeVertexNormals();
  return g;
}

/** Paint a 512x512 cylindrical torso wrap (u=0.5 faces +Z chest, seam hidden at -Z back). */
function paintTorsoCanvas(outfit) {
  const { canvas, ctx: g } = makeCanvas(512, 512);
  if (!g) return canvas;
  const jacket = outfit.jacket || '#3f6fb5';
  const vest = outfit.vest || null;
  const shirt = outfit.shirt || null;
  const tie = outfit.tie || null;
  const cx = 256;

  g.fillStyle = jacket;
  g.fillRect(0, 0, 512, 512);

  // Subtle vertical tailoring seam on back and hem line
  g.strokeStyle = mixHex(jacket, INK, 0.35);
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(4, 90); g.lineTo(4, 440); g.stroke();
  g.beginPath(); g.moveTo(508, 90); g.lineTo(508, 440); g.stroke();

  if (outfit.coatHem) {
    g.fillStyle = mixHex(jacket, INK, 0.2);
    g.fillRect(0, 396, 512, 116);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 396); g.lineTo(512, 396); g.stroke();
  }

  // Vest front panel
  if (vest) {
    g.fillStyle = vest;
    g.fillRect(cx - 56, 130, 112, 240);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.strokeRect(cx - 56, 130, 112, 240);
  }

  // Shirt V-neck opening
  if (shirt) {
    g.fillStyle = shirt;
    g.beginPath();
    g.moveTo(cx - 52, 92);
    g.lineTo(cx + 52, 92);
    g.lineTo(cx, 250);
    g.closePath();
    g.fill();
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  }

  // Tie
  if (tie) {
    g.fillStyle = tie;
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - 11, 112); g.lineTo(cx + 11, 112);
    g.lineTo(cx + 16, 224); g.lineTo(cx, 252); g.lineTo(cx - 16, 224);
    g.closePath();
    g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(cx - 14, 100); g.lineTo(cx + 14, 100); g.lineTo(cx + 9, 122); g.lineTo(cx - 9, 122);
    g.closePath();
    g.fill(); g.stroke();
  }

  // Lapels
  if (outfit.lapels) {
    const lapCol = typeof outfit.lapels === 'string' ? outfit.lapels : mixHex(jacket, '#000000', 0.16);
    g.fillStyle = lapCol;
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + s * 44, 102);
      g.lineTo(cx + s * 86, 148);
      g.lineTo(cx + s * 22, 260);
      g.closePath();
      g.fill(); g.stroke();
    }
  }

  // Pocket square
  if (outfit.pocSq) {
    g.fillStyle = outfit.pocSq;
    g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx + 52, 212); g.lineTo(cx + 82, 198); g.lineTo(cx + 88, 218); g.lineTo(cx + 54, 222);
    g.closePath();
    g.fill(); g.stroke();
  }

  // Official tricolour sash or military cross-belt
  if (outfit.officialSash) {
    const [c1, c2, c3] = Array.isArray(outfit.officialSash) ? outfit.officialSash : ['#1f4788', '#f4f1ea', '#c22d30'];
    const drawDiag = (col, dy, w) => {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath(); g.moveTo(cx - 130, 120 + dy); g.lineTo(cx + 130, 350 + dy); g.stroke();
    };
    drawDiag(INK, 0, 42);
    drawDiag(c1, -8, 12);
    drawDiag(c2, 0, 12);
    drawDiag(c3, 8, 12);
  }
  if (outfit.belt) {
    g.fillStyle = outfit.belt;
    g.fillRect(0, 326, 512, 28);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 326); g.lineTo(512, 326); g.moveTo(0, 354); g.lineTo(512, 354); g.stroke();
    // Buckle
    g.fillStyle = '#d9dde0';
    g.fillRect(cx - 18, 320, 36, 40);
    g.strokeRect(cx - 18, 320, 36, 40);
  }
  if (outfit.sash) {
    g.fillStyle = outfit.sash;
    g.fillRect(0, 314, 512, 38);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 314); g.lineTo(512, 314); g.moveTo(0, 352); g.lineTo(512, 352); g.stroke();
  }
  if (outfit.apron) {
    g.fillStyle = '#5a3b2a';
    g.fillRect(0, 290, 512, 16);
    g.fillStyle = outfit.apron;
    g.fillRect(cx - 88, 298, 176, 176);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.strokeRect(cx - 88, 298, 176, 176);
  }
  if (outfit.toga) {
    g.strokeStyle = INK; g.lineWidth = 42;
    g.beginPath(); g.moveTo(cx - 120, 120); g.lineTo(cx + 120, 360); g.stroke();
    g.strokeStyle = outfit.toga; g.lineWidth = 30;
    g.beginPath(); g.moveTo(cx - 120, 120); g.lineTo(cx + 120, 360); g.stroke();
  }

  // Buttons
  if (!outfit.apron) {
    const bCol = outfit.buttons || (tie ? '#1d1b1e' : mixHex(jacket, '#000000', 0.35));
    const ys = tie ? [276, 306, 336] : [175, 225, 275, 325];
    for (const y of ys) {
      g.fillStyle = bCol;
      g.strokeStyle = INK; g.lineWidth = 4;
      g.beginPath(); g.arc(cx, y, 7, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
  return canvas;
}

/** Smoothly trace a polyline on Canvas2D (midpoint quadratic curve; duplicate a point for a crisp V-part notch). */
function traceSmoothLine(ctx, pts, move = true) {
  if (!pts.length) return;
  if (move) ctx.moveTo(pts[0][0], pts[0][1]);
  else ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

/** Paint flush RicksClips-style scalp hair, hairline ink border, sideburns, and strand strokes onto the 1024x512 head UV. */
function paintHairOnHead(ctx, outfit) {
  const kind = outfit.hat;
  const isHair = isHairStyle(kind);
  if (!isHair && !(outfit.hair && kind)) return;

  const isWhiteBald = kind === 'hair_balding_white';
  const hCol = outfit.hair || (isWhiteBald ? DEFAULT_WHITE_HAIR : '#4d3826');
  const strandCol = mixHex(hCol, INK, isWhiteBald ? 0.35 : 0.48);
  const lineW = 10.5;

  const fillTopCap = (pts, strokeEdge = true) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1024, 0);
    ctx.lineTo(1024, pts[pts.length - 1][1]);
    traceSmoothLine(ctx, [...pts].reverse(), false);
    ctx.closePath();
    ctx.fillStyle = hCol;
    ctx.fill();
    if (strokeEdge) {
      ctx.beginPath();
      traceSmoothLine(ctx, pts);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawStrands = (curves, width = 6.0) => {
    ctx.save();
    ctx.strokeStyle = strandCol;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of curves) {
      ctx.beginPath();
      traceSmoothLine(ctx, c);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Hair peeking under a hat (clean back hair + curved temple sideburn notch like RicksClips police cap)
  if (!isHair) {
    fillTopCap([
      [0, 304], [180, 300], [262, 282], [308, 276], [336, 282], [356, 250],
      [358, 206], [392, 168], [512, 156], [632, 168], [666, 206],
      [668, 250], [688, 282], [716, 276], [762, 282], [844, 300], [1024, 304],
    ]);
    drawStrands([
      [[294, 218], [322, 236], [338, 260]],
      [[730, 218], [702, 236], [686, 260]],
    ], 5.2);
    return;
  }

  if (kind === 'hair') {
    // Classic RicksClips center-parted flush hair with soft curved sideburns & hand-drawn parting strands
    fillTopCap([
      [0, 312], [160, 308], [248, 290], [304, 284], [344, 266], [364, 206],
      [404, 168], [462, 162], [506, 134], [506, 134], [552, 162], [614, 168],
      [656, 206], [676, 266], [716, 284], [776, 290], [864, 308], [1024, 312],
    ]);
    drawStrands([
      [[494, 130], [454, 138], [412, 154]],
      [[484, 114], [430, 124], [378, 152]],
      [[518, 130], [560, 138], [602, 154]],
      [[528, 114], [584, 126], [636, 154]],
    ], 6.5);
  } else if (kind === 'hair_bowl') {
    // Flush bold bowl-cut with crisp straight horizontal bangs
    fillTopCap([
      [0, 272], [210, 268], [306, 240], [346, 190], [386, 168],
      [512, 164], [638, 168], [678, 190], [718, 240], [814, 268], [1024, 272],
    ]);
    drawStrands([
      [[454, 118], [450, 150]],
      [[512, 114], [512, 148]],
      [[570, 118], [574, 150]],
    ], 5.6);
  } else if (kind === 'hair_sidepart') {
    // Flush sleek asymmetrical side-parted hair with comb-over strands & neat sideburns
    fillTopCap([
      [0, 310], [170, 304], [256, 286], [310, 278], [346, 258], [366, 200],
      [402, 166], [434, 132], [434, 132], [488, 158], [568, 164], [632, 174],
      [664, 210], [682, 258], [718, 280], [774, 288], [858, 304], [1024, 310],
    ]);
    drawStrands([
      [[448, 128], [518, 132], [592, 148]],
      [[458, 110], [542, 118], [624, 146]],
      [[422, 130], [394, 142], [368, 162]],
    ], 6.4);
  } else if (kind === 'hair_bun' || kind === 'hair_ponytail') {
    // Sleek pulled-back scalp flush inside head contour (3D bun/ponytail emerges cleanly from crown/back)
    fillTopCap([
      [0, 306], [180, 298], [270, 274], [326, 250], [358, 196],
      [410, 156], [512, 148], [614, 156], [666, 196], [698, 250],
      [754, 274], [844, 298], [1024, 306],
    ]);
    const dirY = kind === 'hair_bun' ? 78 : 112;
    drawStrands([
      [[428, 140], [456, 108], [484, dirY]],
      [[596, 140], [568, 108], [540, dirY]],
      [[356, 212], [386, 166], [428, 118]],
      [[668, 212], [638, 166], [596, 118]],
    ], 5.2);
  } else if (kind === 'hair_long') {
    // Center-parted flush forehead hairline feeding seamlessly into 3D side/back curtains
    fillTopCap([
      [0, 336], [190, 332], [290, 302], [344, 244], [372, 184],
      [422, 156], [474, 148], [512, 124], [512, 124], [550, 148],
      [602, 156], [652, 184], [680, 244], [734, 302], [834, 332], [1024, 336],
    ]);
    drawStrands([
      [[502, 118], [448, 130], [392, 160]],
      [[522, 118], [576, 130], [632, 160]],
    ], 5.4);
  } else if (kind === 'hair_mullet') {
    // Textured short forehead bangs + high-cropped sides + low back nape leading into 3D mullet tail
    fillTopCap([
      [0, 332], [176, 326], [254, 296], [296, 240], [336, 198], [384, 162],
      [430, 146], [458, 166], [492, 142], [526, 166], [562, 144], [596, 164],
      [640, 162], [688, 198], [728, 240], [770, 296], [848, 326], [1024, 332],
    ]);
    drawStrands([
      [[448, 112], [470, 138]],
      [[512, 108], [524, 140]],
      [[574, 114], [562, 138]],
    ], 5.2);
  } else if (kind === 'hair_spiky') {
    // Jagged spiky forehead bangs + neat tapered sides (3D spikes burst cleanly from crown)
    fillTopCap([
      [0, 302], [180, 296], [280, 274], [336, 242], [364, 190],
      [402, 158], [434, 138], [462, 166], [498, 134], [534, 166],
      [568, 138], [604, 164], [656, 190], [688, 242], [744, 274],
      [844, 296], [1024, 302],
    ]);
  } else if (kind === 'hair_curly') {
    // Bubbly scalloped hairline flush behind the outer 3D curly puff ring
    fillTopCap([
      [0, 316], [180, 308], [280, 278], [338, 236], [368, 184],
      [414, 162], [446, 146], [480, 162], [512, 144], [544, 162],
      [578, 146], [610, 162], [656, 184], [686, 236], [744, 278],
      [844, 308], [1024, 316],
    ]);
  } else if (kind === 'hair_balding' || kind === 'hair_balding_white') {
    // Exposed smooth bald crown; horseshoe fringe painted cleanly around sides & back with ink outline
    const drawBand = (topPts, botPts) => {
      ctx.save();
      ctx.beginPath();
      traceSmoothLine(ctx, topPts);
      ctx.lineTo(botPts[botPts.length - 1][0], botPts[botPts.length - 1][1]);
      traceSmoothLine(ctx, [...botPts].reverse(), false);
      ctx.closePath();
      ctx.fillStyle = hCol;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    };
    // Left half wrapping from back seam (0) to left temple (346)
    drawBand(
      [[0, 212], [120, 216], [230, 224], [312, 220], [346, 238]],
      [[0, 326], [140, 322], [248, 306], [318, 292], [346, 266]],
    );
    // Right half wrapping from right temple (678) to back seam (1024)
    drawBand(
      [[678, 238], [712, 220], [794, 224], [904, 216], [1024, 212]],
      [[678, 266], [706, 292], [776, 306], [884, 322], [1024, 326]],
    );
    // Cover the vertical internal seam lines at x=0 and x=1024 cleanly
    ctx.fillStyle = hCol;
    ctx.fillRect(0, 218, 14, 102);
    ctx.fillRect(1010, 218, 14, 102);
    drawStrands([
      [[240, 258], [286, 250], [326, 254]],
      [[784, 258], [738, 250], [698, 254]],
    ], 5.0);
  }
}

/** Paint a 1024x512 equirectangular head face texture reusing toon.ts drawFace() verbatim + flush painted hair. */
function paintHeadCanvas(ctx, T, outfit, faceOpts) {
  if (!ctx) return;
  const baseSkin = outfit.skin || DEFAULT_SKIN;
  const blush = faceOpts.blush || 0;
  const skin = blush > 0.01 ? mixHex(baseSkin, '#e84a48', Math.min(0.45, blush * 0.45)) : baseSkin;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 1024, 512);

  paintHairOnHead(ctx, outfit);

  if (T && typeof T.Pen === 'function' && typeof T.drawFace === 'function') {
    const p = new T.Pen(ctx);
    const hasBrim = !!outfit.hat && !isHairStyle(outfit.hat) && outfit.hat !== 'bonnet' && outfit.hat !== 'cap' && outfit.hat !== 'crown';
    // At equator of 1024x512 sphere UV, pixel aspect is 1:1. Bold W=355 makes eyes, brows & mouths read cleanly in vertical shots.
    T.drawFace(p, 512, 272, 355, {
      expr: faceOpts.expr || 'neutral',
      facing: faceOpts.facing || 0,
      look: faceOpts.look || 0,
      lookY: faceOpts.lookY || 0,
      pupilScale: faceOpts.pupilScale ?? 1,
      mouthOpen: faceOpts.mouthOpen || 0,
      browL: faceOpts.browL,
      browR: faceOpts.browR,
      sweat: faceOpts.sweat,
      faceStyle: faceOpts.faceStyle || outfit.faceStyle || 'expressive',
      blink: faceOpts.blink || false,
      brim: hasBrim,
      skin,
      moustache: outfit.beard ? outfit.beard : outfit.moustache,
      brows: outfit.brows,
      blush,
      fakeStache: faceOpts.fakeStache || 0,
      stout: outfit.build === 'stout',
    });
  }
}

/** Build a true 3D sculpted hat / hair mesh attached to headPivot (casts real 3D shadows!). */
export function buildHat3D(outfit, renderMode = 'A', headR = 0.30) {
  const kind = outfit.hat;
  if (!kind) return null;
  const g = new THREE.Group();
  const mat = (col, opts) => makeActorMat(col, renderMode, opts);
  const col = outfit.hatCol || outfit.cap || outfit.hair || '#3a3538';
  const bandCol = outfit.hatBand || '#e0a938';

  if (kind === 'fedora') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.54, 0.032, 24), mat(col));
    brim.scale.set(1.02, 1, 1.12);
    brim.position.set(0, headR * 0.56, 0.02);
    g.add(brim);
    const crown = shadowMesh(new THREE.CylinderGeometry(headR * 0.78, headR * 0.98, headR * 0.72, 24), mat(col));
    crown.scale.set(0.95, 1, 1.06);
    crown.position.set(0, headR * 0.92, 0.0);
    g.add(crown);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.99, headR * 1.01, headR * 0.16, 24), mat(bandCol));
    band.scale.set(0.95, 1, 1.06);
    band.position.set(0, headR * 0.66, 0.0);
    g.add(band);
    g.rotation.x = -0.08;
  } else if (kind === 'bowler') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.22, headR * 1.26, 0.030, 24), mat(col));
    brim.scale.set(1.0, 1, 1.06);
    brim.position.set(0, headR * 0.56, 0.01);
    g.add(brim);
    const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.22, 0.022, 8, 24), mat(col));
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.0, 1.06, 1.0);
    rim.position.set(0, headR * 0.585, 0.01);
    g.add(rim);
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 0.94, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), mat(col));
    dome.scale.set(0.98, 0.96, 1.04);
    dome.position.set(0, headR * 0.56, 0);
    g.add(dome);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.955, headR * 0.975, headR * 0.14, 24), mat(bandCol));
    band.scale.set(0.98, 1, 1.04);
    band.position.set(0, headR * 0.65, 0);
    g.add(band);
  } else if (kind === 'flatcap') {
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mat(col));
    dome.scale.set(1.04, 0.55, 1.18);
    dome.position.set(0, headR * 0.52, -0.01);
    g.add(dome);
    const visor = shadowMesh(new THREE.CylinderGeometry(headR * 0.72, headR * 0.78, 0.028, 16), mat(mixHex(col, INK, 0.25)));
    visor.scale.set(1.0, 1, 0.85);
    visor.position.set(0, headR * 0.54, headR * 0.72);
    visor.rotation.x = 0.14;
    g.add(visor);
    const btn = shadowMesh(new THREE.SphereGeometry(0.028, 10, 8), mat(mixHex(col, INK, 0.2)));
    btn.position.set(0, headR * 1.09, -0.02);
    g.add(btn);
  } else if (kind === 'cap') {
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.05, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54), mat(col));
    dome.position.set(0, headR * 0.22, 0);
    g.add(dome);
    const bill = shadowMesh(new THREE.CylinderGeometry(headR * 0.68, headR * 0.74, 0.026, 16), mat(mixHex(col, INK, 0.22)));
    bill.scale.set(1.0, 1, 0.92);
    bill.position.set(0, headR * 0.34, headR * 0.82);
    bill.rotation.x = 0.16;
    g.add(bill);
    const btn = shadowMesh(new THREE.SphereGeometry(0.026, 8, 8), mat(bandCol));
    btn.position.set(0, headR * 1.26, 0);
    g.add(btn);
  } else if (kind === 'tophat') {
    const brim = shadowMesh(new THREE.CylinderGeometry(headR * 1.48, headR * 1.52, 0.032, 24), mat(col));
    brim.position.set(0, headR * 0.58, 0);
    g.add(brim);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.02, headR * 0.90, headR * 1.48, 24), mat(col));
    cyl.position.set(0, headR * 1.32, 0);
    g.add(cyl);
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.93, headR * 0.92, headR * 0.22, 24), mat(bandCol));
    band.position.set(0, headR * 0.72, 0);
    g.add(band);
  } else if (kind === 'shako' || kind === 'shako_tall') {
    const tall = kind === 'shako_tall';
    const h = headR * (tall ? 1.45 : 1.18);
    const cyl = shadowMesh(new THREE.CylinderGeometry(headR * 1.02, headR * 0.92, h, 22), mat('#3a3d47'));
    cyl.position.set(0, headR * 0.56 + h * 0.5, 0);
    g.add(cyl);
    const peak = shadowMesh(new THREE.CylinderGeometry(headR * 0.62, headR * 0.70, 0.025, 16), mat('#18191e'));
    peak.position.set(0, headR * 0.56, headR * 0.65);
    peak.rotation.x = 0.24;
    g.add(peak);
    const badge = shadowMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12), mat(tall ? '#e8c45a' : '#c9ccd2', { shiny: true }));
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, headR * 0.56 + h * 0.5, headR * 0.96);
    g.add(badge);
    const tuft = shadowMesh(new THREE.SphereGeometry(0.06, 12, 10), mat('#2b7a4b'));
    tuft.position.set(0, headR * 0.56 + h + 0.05, 0);
    g.add(tuft);
  } else if (kind === 'beret') {
    const disc = shadowMesh(new THREE.SphereGeometry(headR * 1.18, 22, 12), mat(col));
    disc.scale.set(1.06, 0.34, 1.06);
    disc.position.set(0.03, headR * 0.84, -0.02);
    disc.rotation.z = -0.18;
    g.add(disc);
    const stem = shadowMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.07, 8), mat(col));
    stem.position.set(0.05, headR * 1.24, -0.02);
    g.add(stem);
  } else if (kind === 'bonnet') {
    const hood = shadowMesh(new THREE.SphereGeometry(headR * 1.16, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.72), mat(outfit.hatCol || '#e9cf8f'));
    hood.rotation.x = -0.45;
    hood.position.set(0, headR * 0.14, -0.06);
    g.add(hood);
  } else if (kind === 'helmet') {
    const metal = mat(outfit.hatCol || '#aeb8c4', { shiny: true });
    const dome = shadowMesh(new THREE.SphereGeometry(headR * 1.08, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), metal);
    dome.position.set(0, headR * 0.20, 0);
    g.add(dome);
    const rim = shadowMesh(new THREE.TorusGeometry(headR * 1.06, 0.026, 8, 24), mat(bandCol, { shiny: true }));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, headR * 0.24, 0);
    g.add(rim);
    if (outfit.crest !== false) {
      const crest = shadowMesh(new THREE.BoxGeometry(0.06, headR * 0.65, headR * 1.55), mat(outfit.crestCol || '#c23028'));
      crest.position.set(0, headR * 1.32, -0.02);
      g.add(crest);
    }
  } else if (kind === 'hair' || kind === 'hair_bowl' || kind === 'hair_sidepart') {
    // Flush RicksClips-style hair painted directly onto headTex for a pure egg silhouette (zero helmet overhang)
    return null;
  } else if (kind === 'hair_bun') {
    // Flush scalp painted on headTex; only the top bun + tie extend outside the head contour
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const tieMat = mat(outfit.hatBand || '#d94c54', { liftK: 1.05, shadeFloor: 0.60 });
    const bun = shadowMesh(new THREE.SphereGeometry(headR * 0.44, 18, 14), hMat);
    bun.scale.set(1.04, 0.92, 1.04);
    bun.position.set(0, headR * 1.14, -headR * 0.08);
    g.add(bun);
    const tie = shadowMesh(new THREE.TorusGeometry(headR * 0.28, headR * 0.058, 8, 18), tieMat);
    tie.rotation.x = Math.PI / 2 - 0.10;
    tie.position.set(0, headR * 0.88, -headR * 0.06);
    g.add(tie);
  } else if (kind === 'hair_long') {
    // Flush parted scalp painted on headTex; 3D drape hangs cleanly from temples/back to shoulders
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    for (const side of [-1, 1]) {
      const lock = shadowMesh(new THREE.CapsuleGeometry(headR * 0.27, headR * 0.96, 8, 14), hMat);
      lock.position.set(side * headR * 0.84, -headR * 0.34, -headR * 0.18);
      lock.rotation.z = side * 0.09;
      g.add(lock);
      const midBack = shadowMesh(new THREE.CapsuleGeometry(headR * 0.34, headR * 0.94, 8, 14), hMat);
      midBack.position.set(side * headR * 0.56, -headR * 0.38, -headR * 0.52);
      midBack.rotation.z = side * 0.05;
      g.add(midBack);
    }
    const backCurtain = shadowMesh(new THREE.CapsuleGeometry(headR * 0.64, headR * 0.94, 10, 16), hMat);
    backCurtain.scale.set(1.16, 1.0, 0.54);
    backCurtain.position.set(0, -headR * 0.40, -headR * 0.62);
    g.add(backCurtain);
  } else if (kind === 'hair_ponytail') {
    // Flush swept scalp painted on headTex; only hair-tie + high arching ponytail extend behind head
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const tieMat = mat(outfit.hatBand || '#d94c54', { liftK: 1.05, shadeFloor: 0.60 });
    const tie = shadowMesh(new THREE.TorusGeometry(headR * 0.18, headR * 0.06, 8, 16), tieMat);
    tie.rotation.x = 0.65;
    tie.position.set(0, headR * 0.62, -headR * 0.84);
    g.add(tie);
    const tailSegs = [
      [0, 0.74, -1.10, 0.29, 0.29, 0.36, 0.42],
      [0, 0.50, -1.42, 0.31, 0.43, 0.31, 0.18],
      [0, 0.02, -1.52, 0.29, 0.46, 0.27, -0.06],
      [0, -0.42, -1.44, 0.20, 0.32, 0.19, -0.22],
    ];
    for (const [tx, ty, tz, rx, ry, rz, rotX] of tailSegs) {
      const seg = shadowMesh(new THREE.SphereGeometry(headR, 14, 10), hMat);
      seg.scale.set(rx, ry, rz);
      seg.position.set(headR * tx, headR * ty, headR * tz);
      seg.rotation.x = rotX;
      g.add(seg);
    }
  } else if (kind === 'hair_spiky') {
    // Flush jagged hairline painted on headTex; only the bold cartoon spikes emerge from the crown
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const spikes = [
      [0.04, 1.12, 0.22, 0.34, 0.90, 0.32, -0.10],
      [-0.44, 1.00, 0.12, 0.31, 0.82, 0.18, 0.50],
      [0.46, 0.98, 0.10, 0.31, 0.82, 0.16, -0.52],
      [-0.08, 1.16, -0.22, 0.34, 0.88, -0.26, 0.12],
      [0.44, 0.86, -0.36, 0.28, 0.76, -0.44, -0.58],
      [-0.46, 0.84, -0.34, 0.28, 0.76, -0.42, 0.60],
      [0.0, 0.68, -0.78, 0.30, 0.72, -0.90, 0.0],
    ];
    for (const [sx, sy, sz, sr, sh, rx, rz] of spikes) {
      const cone = shadowMesh(new THREE.ConeGeometry(headR * sr, headR * sh, 7), hMat);
      cone.position.set(headR * sx, headR * sy, headR * sz);
      cone.rotation.set(rx, 0, rz);
      g.add(cone);
    }
  } else if (kind === 'hair_curly') {
    // Flush scalloped scalp painted on headTex; outer lush curly puff cloud frames the head
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const puffs = [
      [0, 1.08, 0.04, 0.44],
      [-0.56, 0.94, 0.20, 0.42], [0.56, 0.94, 0.20, 0.42],
      [-0.24, 0.88, 0.58, 0.32], [0.24, 0.88, 0.58, 0.32],
      [-0.66, 0.68, 0.46, 0.31], [0.66, 0.68, 0.46, 0.31],
      [-0.94, 0.42, 0.02, 0.36], [0.94, 0.42, 0.02, 0.36],
      [-0.90, 0.04, -0.32, 0.34], [0.90, 0.04, -0.32, 0.34],
      [-0.54, 0.84, -0.54, 0.42], [0.54, 0.84, -0.54, 0.42],
      [0, 0.72, -0.80, 0.44], [0, 0.22, -0.90, 0.40],
      [-0.54, 0.22, -0.74, 0.36], [0.54, 0.22, -0.74, 0.36],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const p = shadowMesh(new THREE.SphereGeometry(headR * pr, 12, 10), hMat);
      p.position.set(headR * px, headR * py, headR * pz);
      g.add(p);
    }
  } else if (kind === 'hair_balding' || kind === 'hair_balding_white') {
    // Flush horseshoe fringe painted on headTex + subtle tucked temple puffs so front silhouette reads instantly
    const isWhite = kind === 'hair_balding_white';
    const hCol = outfit.hair || (isWhite ? DEFAULT_WHITE_HAIR : '#4d3826');
    const hMat = mat(hCol, { liftK: 1.05, shadeFloor: isWhite ? 0.74 : 0.70 });
    const k = isWhite ? 1.12 : 0.96;
    for (const side of [-1, 1]) {
      const puff = shadowMesh(new THREE.SphereGeometry(headR, 12, 10), hMat);
      puff.scale.set(0.20 * k, 0.25 * k, 0.26 * k);
      puff.position.set(side * headR * 0.94, headR * 0.04, -headR * 0.04);
      g.add(puff);
    }
  } else if (kind === 'hair_mullet') {
    // Flush feathered short bangs & back nape on headTex; 3D crown tufts + long flared back mullet tail
    const hMat = mat(outfit.hair || '#4d3826', { liftK: 1.05, shadeFloor: 0.70 });
    const topTufts = [
      [0.0,   1.02, 0.16, 0.28, 0.50, 0.26, -0.06],
      [-0.36, 0.94, 0.12, 0.24, 0.44, 0.20, 0.36],
      [0.36,  0.94, 0.12, 0.24, 0.44, 0.20, -0.36],
    ];
    for (const [tx, ty, tz, tr, th, rx, rz] of topTufts) {
      const tuft = shadowMesh(new THREE.ConeGeometry(headR * tr, headR * th, 7), hMat);
      tuft.position.set(headR * tx, headR * ty, headR * tz);
      tuft.rotation.set(rx, 0, rz);
      g.add(tuft);
    }
    const backLocks = [
      [0.0,   -0.44, -0.78, 0.42, 1.22, 0.16, 0.0],
      [-0.48, -0.42, -0.66, 0.34, 1.16, 0.18, 0.20],
      [0.48,  -0.42, -0.66, 0.34, 1.16, 0.18, -0.20],
      [-0.84, -0.52, -0.44, 0.26, 0.98, 0.20, 0.36],
      [0.84,  -0.52, -0.44, 0.26, 0.98, 0.20, -0.36],
    ];
    for (const [lx, ly, lz, lr, lh, rx, rz] of backLocks) {
      const lock = shadowMesh(new THREE.CapsuleGeometry(headR * lr, headR * lh, 8, 12), hMat);
      lock.position.set(headR * lx, headR * ly, headR * lz);
      lock.rotation.set(rx, 0, rz);
      g.add(lock);
    }
  } else if (kind === 'crown') {
    const cMat = mat(outfit.hatCol || '#f2c138', { shiny: true });
    const gemMat = mat(outfit.hatBand || '#d9382e', { shiny: true });
    const band = shadowMesh(new THREE.CylinderGeometry(headR * 0.88, headR * 0.80, headR * 0.30, 18), cMat);
    band.position.set(0, headR * 0.74, 0);
    g.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = shadowMesh(new THREE.ConeGeometry(headR * 0.18, headR * 0.44, 4), cMat);
      spike.position.set(Math.sin(a) * headR * 0.74, headR * 1.04, Math.cos(a) * headR * 0.74);
      g.add(spike);
      const gem = shadowMesh(new THREE.SphereGeometry(headR * 0.08, 10, 8), gemMat);
      gem.position.set(Math.sin(a) * headR * 0.86, headR * 0.74, Math.cos(a) * headR * 0.86);
      g.add(gem);
    }
  }

  return g;
}

/** Build a built-in 3D hand-held prop attached to handSocket (or usable standalone in world.js). */
export function buildProp3D(kind, renderMode = 'A') {
  if (!kind) return null;
  if (kind.isObject3D) return kind;
  const g = new THREE.Group();
  const mat = (col, opts) => makeActorMat(col, renderMode, opts);
  const wood = mat('#b3743b');
  const steel = mat('#cfd9e3', { shiny: true });
  const darkSteel = mat('#6f7b87', { shiny: true });
  const gold = mat('#f5c542', { shiny: true });

  // Convention in handSocket: forearm extends along -Y from elbow to fist, so -Y points OUTWARD past the fist
  // (pointing UP when arm is raised 'up'/'wave' and FORWARD when 'reach'/'point').
  switch (kind) {
    case 'shovel': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.85, 8), wood);
      shaft.position.set(0, -0.22, 0);
      g.add(shaft);
      const grip = shadowMesh(new THREE.TorusGeometry(0.052, 0.016, 6, 12), mat('#784c24'));
      grip.position.set(0, 0.24, 0);
      g.add(grip);
      const blade = shadowMesh(new THREE.BoxGeometry(0.24, 0.30, 0.032), steel);
      blade.position.set(0, -0.72, 0.01);
      g.add(blade);
      const tip = shadowMesh(new THREE.ConeGeometry(0.12, 0.12, 4), steel);
      tip.rotation.x = Math.PI;
      tip.scale.set(1.4, 1, 0.2);
      tip.position.set(0, -0.92, 0.01);
      g.add(tip);
      g.rotation.x = -0.18;
      break;
    }
    case 'pickaxe': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.82, 8), wood);
      shaft.position.set(0, -0.26, 0);
      g.add(shaft);
      const head = shadowMesh(new THREE.BoxGeometry(0.10, 0.09, 0.44), darkSteel);
      head.position.set(0, -0.64, 0);
      g.add(head);
      for (const sz of [-1, 1]) {
        const tip = shadowMesh(new THREE.ConeGeometry(0.048, 0.24, 6), steel);
        tip.rotation.x = sz * (Math.PI / 2 - 0.18);
        tip.position.set(0, -0.61, sz * 0.32);
        g.add(tip);
      }
      g.rotation.x = -0.22;
      break;
    }
    case 'broken_pickaxe': {
      const stub = shadowMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.56, 8), wood);
      stub.position.set(0, -0.18, 0);
      g.add(stub);
      const spl = shadowMesh(new THREE.ConeGeometry(0.024, 0.10, 5), mat('#d9a870'));
      spl.rotation.x = Math.PI;
      spl.position.set(0, -0.50, 0);
      g.add(spl);
      break;
    }
    case 'coin': {
      const c = shadowMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 18), gold);
      c.rotation.x = Math.PI / 2;
      c.position.set(0, -0.08, 0.04);
      g.add(c);
      break;
    }
    case 'goldnugget': {
      const n = shadowMesh(new THREE.DodecahedronGeometry(0.14, 0), mat('#ffdb47', { emissive: '#ffaa14', emissiveIntensity: 1.4 }));
      n.scale.set(1.15, 0.88, 1.0);
      n.position.set(0, -0.08, 0.06);
      g.add(n);
      break;
    }
    case 'moneybag': {
      const sack = shadowMesh(new THREE.SphereGeometry(0.18, 14, 12), mat('#e3c68f'));
      sack.scale.set(1.0, 1.15, 0.9);
      sack.position.set(0, -0.18, 0.04);
      g.add(sack);
      const neck = shadowMesh(new THREE.TorusGeometry(0.07, 0.02, 6, 12), mat('#8a5e32'));
      neck.rotation.x = Math.PI / 2;
      neck.position.set(0, -0.02, 0.04);
      g.add(neck);
      const frill = shadowMesh(new THREE.ConeGeometry(0.09, 0.08, 10), mat('#e3c68f'));
      frill.rotation.x = Math.PI;
      frill.position.set(0, 0.03, 0.04);
      g.add(frill);
      break;
    }
    case 'lantern': {
      const body = shadowMesh(new THREE.CylinderGeometry(0.09, 0.08, 0.22, 8), mat('#fff6cc', { emissive: '#ffb238', emissiveIntensity: 3.0 }));
      body.position.set(0, -0.18, 0.04);
      g.add(body);
      const cap = shadowMesh(new THREE.ConeGeometry(0.12, 0.08, 8), darkSteel);
      cap.position.set(0, -0.05, 0.04);
      g.add(cap);
      const base = shadowMesh(new THREE.CylinderGeometry(0.10, 0.10, 0.04, 8), darkSteel);
      base.position.set(0, -0.30, 0.04);
      g.add(base);
      break;
    }
    case 'sword': {
      const grip = shadowMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), mat('#5a3922'));
      g.add(grip);
      const guard = shadowMesh(new THREE.BoxGeometry(0.22, 0.035, 0.045), gold);
      guard.position.set(0, -0.10, 0);
      g.add(guard);
      const blade = shadowMesh(new THREE.BoxGeometry(0.065, 0.72, 0.022), steel);
      blade.position.set(0, -0.48, 0);
      g.add(blade);
      const tip = shadowMesh(new THREE.ConeGeometry(0.036, 0.14, 4), steel);
      tip.rotation.x = Math.PI;
      tip.position.set(0, -0.90, 0);
      g.add(tip);
      break;
    }
    case 'rifle': {
      const stock = shadowMesh(new THREE.BoxGeometry(0.055, 0.52, 0.09), wood);
      stock.position.set(0, -0.12, 0);
      g.add(stock);
      const barrel = shadowMesh(new THREE.CylinderGeometry(0.02, 0.022, 0.95, 8), darkSteel);
      barrel.position.set(0, -0.62, 0.01);
      g.add(barrel);
      break;
    }
    case 'hammer': {
      const shaft = shadowMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.48, 8), wood);
      shaft.position.set(0, -0.20, 0);
      g.add(shaft);
      const head = shadowMesh(new THREE.BoxGeometry(0.11, 0.10, 0.22), darkSteel);
      head.position.set(0, -0.44, 0);
      g.add(head);
      break;
    }
    case 'cup': {
      const mug = shadowMesh(new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), mat('#f2ece0'));
      mug.position.set(0, 0.04, 0.05);
      g.add(mug);
      const hdl = shadowMesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), mat('#f2ece0'));
      hdl.rotation.y = Math.PI / 2;
      hdl.position.set(0, 0.04, 0.12);
      g.add(hdl);
      break;
    }
    case 'book': {
      const cov = shadowMesh(new THREE.BoxGeometry(0.24, 0.30, 0.055), mat('#7d2b2b'));
      cov.position.set(0, 0.08, 0.05);
      g.add(cov);
      const pages = shadowMesh(new THREE.BoxGeometry(0.22, 0.28, 0.042), mat('#faf3e0'));
      pages.position.set(0.012, 0.08, 0.05);
      g.add(pages);
      break;
    }
    default:
      return null;
  }
  return g;
}

/** Procedural 3D Bean-Head character instance with cached face/torso textures, 3D noodle or sleeved limbs, and always-on cartoon outlines. */
export class Actor3D {
  constructor(outfit = {}, { T = null, renderMode = 'A', outline = false } = {}) {
    this.T = T;
    this.renderMode = renderMode;
    this.outfit = outfit;
    this.build = BUILDS[outfit.build] || BUILDS.adult;
    this.limbStyle = outfit.limbStyle || 'noodle'; // 'noodle' (RicksClips curved dark 3D line) | 'tube' (sleeved 3D cylinders)
    this.root = new THREE.Group();
    this.faceKey = '';
    this._propKeyL = '';
    this._propKeyR = '';

    const B = this.build;
    const isNoodle = this.limbStyle === 'noodle';
    const mat = (col, opts) => makeActorMat(col, renderMode, opts);
    const inkLimbMat = new THREE.MeshBasicMaterial({ color: '#1b1420' });

    // ---- Torso canvas texture ----
    const torsoCvs = paintTorsoCanvas(outfit);
    this.torsoTex = new THREE.CanvasTexture(torsoCvs);
    this.torsoTex.colorSpace = THREE.SRGBColorSpace;
    this.torsoTex.anisotropy = 4;

    // ---- Face canvas texture (reuses toon.ts drawFace!) ----
    const { canvas: headCvs, ctx: headCtx } = makeCanvas(1024, 512);
    this.headCanvas = headCvs;
    this.headCtx = headCtx;
    this.headTex = new THREE.CanvasTexture(headCvs);
    this.headTex.colorSpace = THREE.SRGBColorSpace;
    this.headTex.anisotropy = 4;

    // ---- Legs & feet (sole planted cleanly at y = 0) ----
    const legCol = mixHex(outfit.pants || '#3d4440', INK, 0.45);
    const bootCol = outfit.boots || INK;
    const legMat = mat(legCol);
    const bootMat = mat(bootCol);
    this.hipY = B.legLen + 0.04;
    this.thighLen = B.legLen * 0.50;
    this.shinLen = B.legLen * 0.46;

    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * (B.torsoR * 0.48), this.hipY, 0);
      this.root.add(hip);
      const knee = new THREE.Group();
      knee.position.y = -this.thighLen;
      hip.add(knee);
      const foot = new THREE.Group();
      foot.position.y = -this.shinLen;
      knee.add(foot);

      let tubeMesh = null;
      if (isNoodle) {
        // Thin curved 3D ink leg on NOINK (casts real 3D shadow without double-thickening in InkPass)
        tubeMesh = shadowMesh(new THREE.BufferGeometry(), inkLimbMat, true, false);
        tubeMesh.layers.set(NOINK);
        this.root.add(tubeMesh);
        // Short clean 3D stick-foot line pointing slightly forward-outward
        const sFoot = shadowMesh(new THREE.CapsuleGeometry(0.021, 0.13, 6, 8), inkLimbMat, true, false);
        sFoot.rotation.set(Math.PI / 2, 0, -side * 0.24);
        sFoot.position.set(side * 0.02, -0.012, 0.055);
        sFoot.layers.set(NOINK);
        foot.add(sFoot);
      } else {
        const thigh = shadowMesh(new THREE.CylinderGeometry(0.042, 0.038, this.thighLen, 10), legMat);
        thigh.position.y = -this.thighLen / 2;
        hip.add(thigh);
        knee.add(shadowMesh(new THREE.SphereGeometry(0.039, 10, 8), legMat));
        const shin = shadowMesh(new THREE.CylinderGeometry(0.038, 0.035, this.shinLen, 10), legMat);
        shin.position.y = -this.shinLen / 2;
        knee.add(shin);
        const boot = shadowMesh(new THREE.SphereGeometry(0.068, 12, 10), bootMat);
        boot.scale.set(0.82, 0.55, 1.48);
        boot.position.set(0, -0.005, 0.042);
        foot.add(boot);
      }
      return { side, hip, knee, foot, tubeMesh, tubeKey: '' };
    };
    this.legL = makeLeg(-1);
    this.legR = makeLeg(1);

    // ---- Body pivot (rotates around hipY for lean/sway/bob) ----
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, this.hipY, 0);
    this.root.add(this.bodyPivot);

    const torsoGeo = new THREE.CapsuleGeometry(B.torsoR, B.torsoH, 10, 24);
    const torsoMat = mat('#ffffff', { map: this.torsoTex, liftK: 0.85, shadeFloor: 0.48 });
    this.torsoMesh = shadowMesh(torsoGeo, torsoMat);
    const torsoCenterY = B.torsoR + B.torsoH * 0.5 - 0.05;
    this.torsoMesh.position.y = torsoCenterY;
    this.torsoMesh.scale.set(B.torsoSx, 1.0, B.torsoSz);
    // Rotate +PI so u=0.5 faces +Z (chest) with seam hidden at -Z (back).
    this.torsoMesh.rotation.y = Math.PI;
    this.bodyPivot.add(this.torsoMesh);

    if (outfit.dress) {
      const skirt = shadowMesh(new THREE.CylinderGeometry(B.torsoR * 0.92, B.torsoR * 1.48, B.legLen * 0.78, 22), mat(outfit.dress));
      skirt.position.y = -B.legLen * 0.28;
      this.bodyPivot.add(skirt);
    }
    if (outfit.cape) {
      const cape = shadowMesh(new THREE.CylinderGeometry(B.torsoR * 0.85, B.torsoR * 1.35, B.torsoH + B.legLen * 0.85, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76), mat(outfit.cape, { side: THREE.DoubleSide }));
      cape.position.set(0, torsoCenterY - B.legLen * 0.34, -0.05);
      this.bodyPivot.add(cape);
      this.cape = cape;
    }

    // ---- Jointed 3D Arms + Hand Sockets ----
    const armCol = mixHex(outfit.jacket || '#3f6fb5', INK, outfit.skinHands ? 0.14 : 0.42);
    const armMat = mat(armCol);
    const handMat = isNoodle
      ? (outfit.skinHands ? mat(outfit.skin || DEFAULT_SKIN) : inkLimbMat)
      : mat(outfit.skinHands ? (outfit.skin || DEFAULT_SKIN) : INK);
    const shoulderY = torsoCenterY + B.torsoH * 0.42 + B.torsoR * 0.35;
    this._shoulderBaseY = shoulderY;
    const shoulderX = B.torsoR * B.torsoSx * (isNoodle ? 0.86 : 0.92);

    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * shoulderX, shoulderY, 0);
      this.bodyPivot.add(shoulder);
      const elbow = new THREE.Group();
      elbow.position.y = -B.armUpper;
      shoulder.add(elbow);
      const socket = new THREE.Group();
      socket.position.y = -B.armFore;
      elbow.add(socket);

      let tubeMesh = null;
      if (isNoodle) {
        tubeMesh = shadowMesh(new THREE.BufferGeometry(), inkLimbMat, true, false);
        tubeMesh.layers.set(NOINK);
        this.bodyPivot.add(tubeMesh);
        const hand = shadowMesh(new THREE.SphereGeometry(outfit.skinHands ? 0.048 : 0.036, 12, 10), handMat, true, false);
        hand.position.y = -B.armFore;
        if (!outfit.skinHands) hand.layers.set(NOINK);
        elbow.add(hand);
      } else {
        shoulder.add(shadowMesh(new THREE.SphereGeometry(0.044, 10, 8), armMat));
        const upper = shadowMesh(new THREE.CylinderGeometry(0.038, 0.035, B.armUpper, 10), armMat);
        upper.position.y = -B.armUpper / 2;
        shoulder.add(upper);
        elbow.add(shadowMesh(new THREE.SphereGeometry(0.036, 10, 8), armMat));
        const fore = shadowMesh(new THREE.CylinderGeometry(0.035, 0.032, B.armFore, 10), armMat);
        fore.position.y = -B.armFore / 2;
        elbow.add(fore);
        const hand = shadowMesh(new THREE.SphereGeometry(0.056, 12, 10), handMat);
        hand.position.y = -B.armFore;
        elbow.add(hand);
      }
      return { side, shoulder, elbow, socket, propObj: null, tubeMesh, tubeKey: '' };
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);

    // ---- 3D Bean Head + Hat + Optional Beard ----
    this.headPivot = new THREE.Group();
    const neckY = torsoCenterY + B.torsoH * 0.5 + B.torsoR * 0.88;
    this.headPivot.position.set(0, neckY, 0);
    this.bodyPivot.add(this.headPivot);

    const headGeo = makeBeanHeadGeo(B.headR);
    const headMat = mat('#ffffff', { map: this.headTex, liftK: 1.05, shadeFloor: 0.70 });
    this.headMesh = shadowMesh(headGeo, headMat);
    this.headMesh.position.y = B.headR * 0.88;
    this.headMesh.scale.set(B.headSx, B.headSy, B.headSz);
    // Rotate -PI/2 so u=0.5 faces +Z (front face, zero mirroring) and UV seam sits at -Z back.
    this.headMesh.rotation.y = -Math.PI / 2;
    this.headPivot.add(this.headMesh);

    if (outfit.beard) {
      const beard = shadowMesh(new THREE.SphereGeometry(B.headR * 0.62, 14, 12), mat(outfit.beard));
      beard.scale.set(0.95, 1.15, 0.65);
      beard.position.set(0, B.headR * 0.25, B.headR * 0.68);
      this.headPivot.add(beard);
      this.beardMesh = beard;
    }

    this._hatBaseY = B.headR * 0.94;
    this.hatGroup = buildHat3D(outfit, renderMode, B.headR);
    if (this.hatGroup) {
      this.hatGroup.position.y = this._hatBaseY;
      this.headPivot.add(this.hatGroup);
    }

    // Always-on uniform normal-extruded cartoon outline in Mode B (where world InkPass is OFF), or when outline=true.
    const wantShell = outline || (renderMode === 'B' && outfit.outline !== false);
    if (wantShell) {
      attachOutlineShell(this.headMesh, 0.017);
      attachOutlineShell(this.torsoMesh, 0.016);
      if (this.beardMesh) attachOutlineShell(this.beardMesh, 0.012);
      if (this.hatGroup) {
        const hatMeshes = [];
        this.hatGroup.traverse((o) => { if (o.isMesh) hatMeshes.push(o); });
        for (const hm of hatMeshes) attachOutlineShell(hm, 0.012);
      }
    }

    // Paint initial neutral face and build initial noodle tubes
    this.setFace({ expr: 'neutral' });
    this.applyState({});
  }

  setFace(opts = {}) {
    const bKey = (v) => (Array.isArray(v) ? `${Math.round((v[0] || 0) * 5)},${Math.round((v[1] || 0) * 5)}` : v == null ? '' : Math.round(v * 5));
    const key = [
      opts.expr || 'neutral',
      opts.facing || 0,
      Math.round((opts.look || 0) * 10),
      Math.round((opts.lookY || 0) * 10),
      Math.round((opts.pupilScale ?? 1) * 10),
      Math.round((opts.mouthOpen || 0) * 10),
      bKey(opts.browL),
      bKey(opts.browR),
      opts.sweat == null ? '' : Math.round(opts.sweat),
      opts.faceStyle || this.outfit.faceStyle || 'expressive',
      opts.blink === true ? 2 : opts.blink ? 1 : 0,
      Math.round((opts.blush || 0) * 10),
      Math.round((opts.fakeStache || 0) * 10),
    ].join('|');
    if (key === this.faceKey) return;
    this.faceKey = key;
    paintHeadCanvas(this.headCtx, this.T, this.outfit, opts);
    this.headTex.needsUpdate = true;
  }

  _updateNoodleArm(arm) {
    if (!arm.tubeMesh) return;
    arm.tubeMesh.visible = arm.shoulder.visible;
    if (!arm.shoulder.visible) return;
    const p0 = arm.shoulder.position;
    _q1.setFromEuler(arm.shoulder.rotation);
    _v1.set(0, -this.build.armUpper, 0).applyQuaternion(_q1).add(p0);
    _q2.setFromEuler(arm.elbow.rotation).premultiply(_q1);
    _v2.set(0, -this.build.armFore, 0).applyQuaternion(_q2).add(_v1);
    const key = [
      Math.round(p0.y * 200),
      Math.round(_v1.x * 200), Math.round(_v1.y * 200), Math.round(_v1.z * 200),
      Math.round(_v2.x * 200), Math.round(_v2.y * 200), Math.round(_v2.z * 200),
    ].join(',');
    updateNoodleTube(arm, p0, _v1, _v2, 0.022, key);
  }

  _updateNoodleLeg(leg) {
    if (!leg.tubeMesh) return;
    const p0 = leg.hip.position;
    _q1.setFromEuler(leg.hip.rotation);
    _v1.set(0, -this.thighLen, 0).applyQuaternion(_q1).add(p0);
    _q2.setFromEuler(leg.knee.rotation).premultiply(_q1);
    _v2.set(0, -this.shinLen, 0).applyQuaternion(_q2).add(_v1);
    const key = [
      Math.round(_v1.x * 200), Math.round(_v1.y * 200), Math.round(_v1.z * 200),
      Math.round(_v2.x * 200), Math.round(_v2.y * 200), Math.round(_v2.z * 200),
    ].join(',');
    updateNoodleTube(leg, p0, _v1, _v2, 0.024, key);
  }

  _poseArm(arm, poseSpec, walkSw = 0, wavePhase = 0) {
    if (poseSpec === 'none' || poseSpec === false) {
      arm.shoulder.visible = false;
      if (arm.tubeMesh) arm.tubeMesh.visible = false;
      return;
    }
    arm.shoulder.visible = true;
    const s = arm.side;
    if (Array.isArray(poseSpec)) {
      // Custom 3D joint angles: [shoulderPitch, shoulderRoll, shoulderYaw, elbowBend, elbowRoll?]
      const [sp = 0, sr = 0.14, sy = 0, eb = 0.15, er = 0] = poseSpec;
      arm.shoulder.rotation.set(-sp, s * sy, s * sr);
      arm.elbow.rotation.set(-eb, 0, s * er);
      this._updateNoodleArm(arm);
      return;
    }
    const p = ARM_POSES[poseSpec] || ARM_POSES.hang;
    if (p.hidden) {
      arm.shoulder.visible = false;
      if (arm.tubeMesh) arm.tubeMesh.visible = false;
      return;
    }
    const sp = p.sp + (poseSpec === 'hang' || !poseSpec ? walkSw * s : 0);
    const wave = p.waveAmp ? Math.sin(wavePhase) * p.waveAmp : 0;
    arm.shoulder.rotation.set(-sp, s * (p.sy || 0), s * (p.sr || 0));
    arm.elbow.rotation.set(-(p.eb || 0), 0, s * ((p.er || 0) + wave));
    this._updateNoodleArm(arm);
  }

  _syncProp(arm, propSpec, isRight) {
    const key = propSpec && propSpec.isObject3D ? propSpec.uuid : String(propSpec || '');
    const cur = isRight ? this._propKeyR : this._propKeyL;
    if (key === cur) return;
    if (arm.propObj) {
      arm.socket.remove(arm.propObj);
      arm.propObj = null;
    }
    if (isRight) this._propKeyR = key; else this._propKeyL = key;
    if (!propSpec) return;
    const obj = buildProp3D(propSpec, this.renderMode);
    if (obj) {
      arm.propObj = obj;
      arm.socket.add(obj);
    }
  }

  /** Apply declarative frame state to the 3D character rig. */
  applyState(st = {}) {
    const s = st.s ?? 1;
    this.root.visible = st.visible !== false;
    this.root.position.set(st.x ?? 0, (st.y ?? 0) + (st.jumpY || 0), st.z ?? 0);
    this.root.scale.setScalar(s);
    this.root.rotation.set(st.pitch ?? 0, st.yaw ?? 0, st.roll ?? 0);

    const mode = st.mode || 'stand';
    const ph = st.walkPhase ?? st.phase ?? 0;
    const stride = st.stride ?? (mode === 'march' ? 0.65 : mode === 'stroll' ? 0.42 : 0);
    const two = Math.PI * 2;
    let bodyDrop = 0;

    if (mode === 'sit' || st.sit) {
      bodyDrop = -this.build.legLen * 0.42;
      this.legL.hip.rotation.set(-1.52, 0, -0.06);
      this.legR.hip.rotation.set(-1.52, 0, 0.06);
      this.legL.knee.rotation.set(1.48, 0, 0);
      this.legR.knee.rotation.set(1.48, 0, 0);
    } else if (stride > 0.001) {
      const aL = Math.sin(two * ph) * stride;
      const aR = Math.sin(two * (ph + 0.5)) * stride;
      const kL = Math.max(0, -Math.cos(two * ph)) * stride * 0.9;
      const kR = Math.max(0, -Math.cos(two * (ph + 0.5))) * stride * 0.9;
      this.legL.hip.rotation.set(-aL, 0, 0);
      this.legR.hip.rotation.set(-aR, 0, 0);
      this.legL.knee.rotation.set(kL, 0, 0);
      this.legR.knee.rotation.set(kR, 0, 0);
      bodyDrop = Math.abs(Math.sin(two * ph)) * 0.04;
    } else {
      const stance = st.stance || 'normal';
      if (stance === 'wide') {
        bodyDrop = -0.045;
        this.legL.hip.rotation.set(-0.24, 0, -0.22);
        this.legR.hip.rotation.set(-0.24, 0, 0.22);
        this.legL.knee.rotation.set(0.32, 0, 0);
        this.legR.knee.rotation.set(0.32, 0, 0);
      } else if (stance === 'lungeL') {
        bodyDrop = -0.11;
        this.legL.hip.rotation.set(-0.68, 0, -0.18);
        this.legL.knee.rotation.set(0.78, 0, 0);
        this.legR.hip.rotation.set(0.46, 0, 0.14);
        this.legR.knee.rotation.set(0.18, 0, 0);
      } else if (stance === 'lungeR') {
        bodyDrop = -0.11;
        this.legR.hip.rotation.set(-0.68, 0, 0.18);
        this.legR.knee.rotation.set(0.78, 0, 0);
        this.legL.hip.rotation.set(0.46, 0, -0.14);
        this.legL.knee.rotation.set(0.18, 0, 0);
      } else if (stance === 'cower') {
        bodyDrop = -0.14;
        this.legL.hip.rotation.set(-0.52, 0, 0.10);
        this.legR.hip.rotation.set(-0.52, 0, -0.10);
        this.legL.knee.rotation.set(0.88, 0, 0);
        this.legR.knee.rotation.set(0.88, 0, 0);
      } else if (stance === 'jump') {
        bodyDrop = 0.04;
        this.legL.hip.rotation.set(-0.42, 0, -0.16);
        this.legR.hip.rotation.set(0.35, 0, 0.16);
        this.legL.knee.rotation.set(0.65, 0, 0);
        this.legR.knee.rotation.set(0.55, 0, 0);
      } else {
        this.legL.hip.rotation.set(0, 0, -0.05);
        this.legR.hip.rotation.set(0, 0, 0.05);
        this.legL.knee.rotation.set(0, 0, 0);
        this.legR.knee.rotation.set(0, 0, 0);
      }
    }
    this._updateNoodleLeg(this.legL);
    this._updateNoodleLeg(this.legR);

    const bob = st.bob || 0;
    this.bodyPivot.position.y = this.hipY + bodyDrop + bob;
    const sway = stride > 0.001 ? Math.sin(two * ph) * 0.05 : 0;
    this.bodyPivot.rotation.set(st.bodyPitch ?? 0, st.bodyYaw ?? 0, (st.bodyTilt ?? st.tilt ?? 0) + sway);

    const sq = Math.max(-0.35, Math.min(0.35, st.squash || 0));
    this.bodyPivot.scale.set(1 + sq * 0.55, 1 - sq, 1 + sq * 0.55);

    this.headPivot.rotation.set(
      st.headPitch ?? 0,
      st.headYaw ?? 0,
      st.headTilt ?? 0,
    );
    const hsq = Math.max(-0.30, Math.min(0.30, st.headSquash || 0));
    this.headPivot.scale.set(1 + hsq * 0.5, 1 - hsq, 1 + hsq * 0.5);

    if (this.hatGroup) {
      const isHair = isHairStyle(this.outfit.hat);
      this.hatGroup.position.y = this._hatBaseY + (isHair ? 0 : (st.hatPop || 0));
      this.hatGroup.rotation.z = isHair ? 0 : (st.hatTilt || 0);
    }

    const shL = Math.max(-0.06, Math.min(0.12, st.shrugL ?? st.shrug ?? 0));
    const shR = Math.max(-0.06, Math.min(0.12, st.shrugR ?? st.shrug ?? 0));
    this.armL.shoulder.position.y = this._shoulderBaseY + shL;
    this.armR.shoulder.position.y = this._shoulderBaseY + shR;

    const walkSw = stride > 0.001 ? Math.sin(two * ph) * stride * 0.75 : 0;
    const wavePh = st.wave ?? ph * 6;
    this._poseArm(this.armL, st.armL ?? st.L ?? 'hang', walkSw, wavePh);
    this._poseArm(this.armR, st.armR ?? st.R ?? 'hang', walkSw, wavePh);

    this._syncProp(this.armL, st.propL, false);
    this._syncProp(this.armR, st.propR ?? st.prop, true);

    if (this.cape) {
      this.cape.rotation.x = 0.08 + Math.abs(walkSw) * 0.25 + Math.max(0, -(st.bodyPitch || 0) * 0.4);
    }

    this.setFace({
      expr: st.expr,
      facing: st.facing,
      look: st.look,
      lookY: st.lookY,
      pupilScale: st.pupilScale,
      mouthOpen: st.mouthOpen,
      browL: st.browL,
      browR: st.browR,
      sweat: st.sweat,
      faceStyle: st.faceStyle,
      blink: st.blink,
      blush: st.blush,
      fakeStache: st.fakeStache,
    });
  }

  dispose() {
    this.torsoTex.dispose();
    this.headTex.dispose();
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material?.dispose();
      }
    });
  }
}

/** Keyed pool of Actor3D rigs so characters persist cleanly across frames with zero per-frame allocations. */
export class Actor3DPool {
  constructor(scene, { T = null, renderMode = 'A' } = {}) {
    this.scene = scene;
    this.T = T;
    this.renderMode = renderMode;
    this.actors = new Map();
  }

  beginFrame() {
    for (const { rig } of this.actors.values()) rig.root.visible = false;
  }

  update(spec) {
    const id = spec.id || `_a3d_${this.actors.size}`;
    const outfitKey = spec.outfitKey || JSON.stringify(spec.outfit || {});
    let entry = this.actors.get(id);
    if (!entry || entry.outfitKey !== outfitKey) {
      if (entry) {
        this.scene.remove(entry.rig.root);
        entry.rig.dispose();
      }
      const rig = new Actor3D(spec.outfit || {}, {
        T: this.T,
        renderMode: this.renderMode,
        outline: Boolean(spec.outline),
      });
      this.scene.add(rig.root);
      entry = { rig, outfitKey };
      this.actors.set(id, entry);
    }
    entry.rig.applyState(spec);
    return entry.rig;
  }

  dispose() {
    for (const { rig } of this.actors.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.actors.clear();
  }
}
