// Our own flat 2D cartoon cast (riflemen, officer, townsfolk, kid, parent) + 2D effects, drawn on a canvas.
// Construction v2 (characters.md, our own cast): superellipse heads (pointed crown 1.75 / full jaw 2.3, chin taper,
// seeded side bulge + tilt), bean torsos, single-stroke limbs with ink-dot hands, a thick-thin plum outline weighted
// away from the light, soft painted crescents, deadpan lidded eyes, no blush, no catchlights.
// Design space 600 x 1000 units (soles at y = 975); the canvas transform scales it.
export const INK = "#241726";
export const SKIN = "#ffe2c2";
const WHITE = "#ffffff";
const MOUTH = "#5a1e28";
const TONGUE = "#e86e78";
type C3 = [number, number, number];
const SH_SKIN: C3 = [0.96, 0.86, 0.84]; // measured shadow/lit ratio on skin heads
const SH_CLOTH: C3 = [0.64, 0.66, 0.74]; // torsos: lit side -> far side ~0.65
const SH_FELT: C3 = [0.62, 0.62, 0.7];

export type Build = "adult" | "stout" | "kid";
export type ArmPose =
  | "none" | "hang" | "hip" | "point" | "two" | "thumb" | "up" | "wave"
  | "chin" | "cross" | "cheek" | "cover" | "whisper" | "slide"
  | "belly" | "temple" | "reach";
export type Outfit = {
  jacket: string; pants: string; boots: string; hat?: string | null; belt?: string | null; buttons?: string; rifle?: boolean;
  sash?: string; sword?: boolean; moustache?: string; skin?: string; head?: number; cap?: string; hair?: string; dress?: string;
  build?: Build;
  // Modular suit / period / classic layers (all optional, backward-compatible)
  vest?: string; shirt?: string; tie?: string; lapels?: boolean | string; pocSq?: string; coatHem?: boolean;
  officialSash?: boolean | [string, string, string];
  cape?: string; apron?: string; toga?: string; beard?: string; brows?: string;
  hatCol?: string; hatBand?: string;
};
type P2 = [number, number];

const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const mul = (c: string, m: C3) => {
  const n = parseInt(c.slice(1), 16);
  const ch = (v: number, k: number) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255, m[0])}${ch((n >> 8) & 255, m[1])}${ch(n & 255, m[2])}`;
};
export const shade = (c: string, k: number) => mul(c, [k, k, k]);
export const mix = (a: string, b: string, t: number) => {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};
/** deterministic per-character random in [0, 1) */
const rnd = (seed: number, k: number) => { const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const rotPts = (pts: P2[], a: number, cx: number, cy: number): P2[] =>
  pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
const rotAbout = (q: P2, a: number, c: P2): P2 => rotPts([q], a, c[0], c[1])[0];
const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** smooth curve from a through (near) k to b, as a polyline */
const curve = (a: P2, k: P2, b: P2, n = 10): P2[] => {
  const c: P2 = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2], out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
  }
  return out;
};

export const RIFLEMAN: Outfit = { jacket: "#357650", pants: "#3d4440", boots: INK, hat: "shako", belt: "#f1efe6", buttons: "#d9dde0", rifle: true };
export const OFFICER: Outfit = { ...RIFLEMAN, hat: "shako_tall", buttons: "#e8c45a", sash: "#c0353a", sword: true, moustache: "#4a3020", rifle: false, belt: null, build: "stout" };
export const KID: Outfit = { jacket: "#f08a2c", pants: "#3b5b9a", boots: "#f4f1ea", hat: "cap", cap: "#e2453c", build: "kid" };
export const PARENT: Outfit = { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a" };
export const SKINS = [SKIN, "#f5c9a0", "#ecd0b6", "#c99067"];

export const soldier = (v = 0, extra: Partial<Outfit> = {}): Outfit => {
  const o: Outfit = { ...RIFLEMAN, skin: SKINS[v % 4] };
  if (v % 4 === 1) o.moustache = "#4a3426";
  if (v % 4 === 3) o.moustache = "#2a201a";
  return { ...o, ...extra };
};

export const townsfolk = (v = 0): Outfit => {
  const coats = ["#3f6fb5", "#8c3b4a", "#5d7a3a", "#b5653f", "#2f5f6a", "#7b5ac9"];
  const o: Outfit = { jacket: coats[v % 6], pants: "#3b3f52", boots: "#4a3426", skin: SKINS[v % 4] };
  return v % 2 ? { ...o, hat: "bonnet", dress: ["#d9a441", "#c25a7a", "#5a8fc2"][v % 3] } : { ...o, hat: "tophat" };
};

export class Pen {
  g: CanvasRenderingContext2D;
  ol = 12;
  /** [angle, cx, cy] rotation about (cx, cy), optional post-translation [.., dx, dy] */
  rot: number[] | null = null;
  constructor(g: CanvasRenderingContext2D) { this.g = g; }
  P(x: number, y: number): P2 {
    if (!this.rot) return [x, y];
    const r = this.rot, a = r[0], cx = r[1], cy = r[2], dx = r.length > 3 ? r[3] : 0, dy = r.length > 4 ? r[4] : 0, c = Math.cos(a), s = Math.sin(a);
    return [cx + (x - cx) * c - (y - cy) * s + dx, cy + (x - cx) * s + (y - cy) * c + dy];
  }
  path(pts: P2[], close: boolean) {
    const g = this.g;
    g.beginPath();
    pts.forEach((p, i) => { const [x, y] = this.P(p[0], p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    if (close) g.closePath();
  }
  /** filled shape with an ink outline; fill=null draws the outline only */
  poly(pts: P2[], fill: string | null, ol?: number) {
    const g = this.g, w = ol ?? this.ol;
    this.path(pts, true);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (w) { g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke(); }
  }
  ell(cx: number, cy: number, rx: number, ry: number, fill: string | null, ol?: number, a0 = 0, a1 = 360, rot = 0) {
    this.poly(ellPts(cx, cy, rx, ry, a0, a1, rot), fill, ol);
  }
  /** thick round-capped limb with an ink rim (effects, rope) */
  line(pts: P2[], fill: string, w: number, ink = true) {
    const g = this.g;
    g.lineCap = "round"; g.lineJoin = "round";
    if (ink) { this.path(pts, false); g.strokeStyle = INK; g.lineWidth = w + 2 * this.ol * 0.9; g.stroke(); }
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
  }
  stroke(pts: P2[], w: number, fill = INK) {
    const g = this.g;
    g.lineCap = "round"; g.lineJoin = "round";
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
  }
  arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, fill = INK) {
    const pts: P2[] = [];
    for (let i = 0; i <= 24; i++) pts.push([cx + rx * Math.cos(rad(a0 + ((a1 - a0) * i) / 24)), cy + ry * Math.sin(rad(a0 + ((a1 - a0) * i) / 24))]);
    this.stroke(pts, w, fill);
  }
  dot(cx: number, cy: number, r: number, fill = INK) {
    const [x, y] = this.P(cx, cy);
    this.g.beginPath(); this.g.arc(x, y, r, 0, Math.PI * 2); this.g.fillStyle = fill; this.g.fill();
  }
  /** draw with a closed shape as clip */
  clip(pts: P2[], fn: () => void) { const g = this.g; g.save(); this.path(pts, true); g.clip(); fn(); g.restore(); }
  /** flat fill + soft crescent on the side away from the light (light = canvas angle the light comes FROM).
   *  Radial ramp centred `shift` R toward the light: flat out to ~0.6 R on the far side, full shadow by ~0.8 R. */
  shadedFill(pts: P2[], base: string, shadow: string, light: number, R: number, shift = 0.45, r0 = 1.05, r1 = 1.25) {
    const g = this.g, n = pts.length;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; }
    const [gx, gy] = this.P(cx + Math.cos(light) * shift * R, cy + Math.sin(light) * shift * R);
    const gr = g.createRadialGradient(gx, gy, 0, gx, gy, r1 * R);
    gr.addColorStop(0, base); gr.addColorStop(r0 / r1, base); gr.addColorStop(1, shadow);
    this.path(pts, true); g.fillStyle = gr; g.fill();
  }
  /** broad gradient across a shape along the light: lit edge = base, far edge = shadow (torsos, coats) */
  gradFill(pts: P2[], base: string, shadow: string, light: number, flat = 0.22) {
    const g = this.g, dx = Math.cos(light), dy = Math.sin(light), n = pts.length;
    let cx = 0, cy = 0, lo = Infinity, hi = -Infinity;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; const d = x * dx + y * dy; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    const dc = cx * dx + cy * dy;
    const [ax, ay] = this.P(cx + dx * (hi - dc), cy + dy * (hi - dc)), [bx, by] = this.P(cx + dx * (lo - dc), cy + dy * (lo - dc));
    const gr = g.createLinearGradient(ax, ay, bx, by);
    gr.addColorStop(0, base); gr.addColorStop(flat, base); gr.addColorStop(1, shadow);
    this.path(pts, true); g.fillStyle = gr; g.fill();
  }
  /** thick-thin ink ring: w(θ) = w0 (1 + k cos(θ − thick)), θ from the contour centroid (canvas angles) */
  inkRing(pts: P2[], w0: number, thick: number, k = 0.45, col = INK) {
    const n = pts.length;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; }
    const out: P2[] = [], inn: P2[] = [];
    pts.forEach((q, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      let nx = b[1] - a[1], ny = a[0] - b[0]; // outward normal for clockwise-on-screen contours
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const h = 0.5 * w0 * (1 + k * Math.cos(Math.atan2(q[1] - cy, q[0] - cx) - thick));
      out.push([q[0] + nx * h, q[1] + ny * h]); inn.push([q[0] - nx * h, q[1] - ny * h]);
    });
    const g = this.g;
    const trace = (r: P2[]) => { r.forEach(([x0, y0], i) => { const [x, y] = this.P(x0, y0); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    g.beginPath(); trace(out); trace(inn.reverse());
    g.fillStyle = col; g.fill("evenodd");
  }
  /** flat strap with a thin ink rim (cross belts, sash, rifle, handles) */
  band(pts: P2[], fill: string, w: number, rim: number, cap: CanvasLineCap = "butt") {
    const g = this.g; g.lineCap = cap; g.lineJoin = "round";
    this.path(pts, false); g.strokeStyle = INK; g.lineWidth = w + 2 * rim; g.stroke();
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
    g.lineCap = "round";
  }
}

const ellPts = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = 360, rot = 0, n = 48): P2[] => {
  const r = rad(rot), pts: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n), x = rx * Math.cos(a), y = ry * Math.sin(a);
    pts.push([cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]);
  }
  return pts;
};

const rrect = (x0: number, y0: number, x1: number, y1: number, r: number, n = 8): P2[] => {
  const pts: P2[] = [];
  for (const [cx, cy, a] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]])
    for (let i = 0; i <= n; i++) pts.push([cx + r * Math.cos(rad(a + (90 * i) / n)), cy + r * Math.sin(rad(a + (90 * i) / n))]);
  return pts;
};

/** tapered stroke, thick end at a: brows, moustache halves */
const taper = (p: Pen, a: P2, b: P2, wa: number, wb: number, col = INK) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  p.poly([[a[0] + nx * wa / 2, a[1] + ny * wa / 2], [b[0] + nx * wb / 2, b[1] + ny * wb / 2],
    [b[0] - nx * wb / 2, b[1] - ny * wb / 2], [a[0] - nx * wa / 2, a[1] - ny * wa / 2]], col, 0);
  p.dot(a[0], a[1], wa / 2, col); p.dot(b[0], b[1], wb / 2, col);
};

/** calligraphic tapered brush lens stroke (thick in center, fine pointed tips) */
const lente = (p: Pen, a: P2, ctrl: P2, b: P2, w: number, fill = INK) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  const [ax, ay] = p.P(a[0], a[1]), [bx, by] = p.P(b[0], b[1]);
  const [c1x, c1y] = p.P(ctrl[0] + nx * w, ctrl[1] + ny * w);
  const [c2x, c2y] = p.P(ctrl[0] - nx * w, ctrl[1] - ny * w);
  const [cx, cy] = p.P(ctrl[0], ctrl[1]);
  const g = p.g;
  g.save();
  g.fillStyle = fill; g.strokeStyle = fill; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  g.moveTo(ax, ay); g.quadraticCurveTo(c1x, c1y, bx, by); g.quadraticCurveTo(c2x, c2y, ax, ay);
  g.closePath(); g.fill();
  g.lineWidth = Math.max(0.5, w * 0.45);
  g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(cx, cy, bx, by); g.stroke();
  g.restore();
};

// ---------------- contours ----------------
export type Blob = { a: number; b: number; nTop: number; nBot: number; egg: number; asym: number; rot: number; noise: number; seed: number };

/** superellipse "bean": separate crown / jaw exponents, egg taper (neg = narrower chin), one-side bulge, soft noise.
 *  Points run right -> down -> left -> up (clockwise on screen). */
export const blobPts = (cx: number, cy: number, B: Blob, n = 72): P2[] => {
  const ph = [rnd(B.seed, 11), rnd(B.seed, 12), rnd(B.seed, 13)].map((v) => v * Math.PI * 2);
  const pts: P2[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (s < 0 ? B.nTop : B.nBot);
    let X = Math.sign(c) * Math.abs(c) ** e;
    const Y = Math.sign(s) * Math.abs(s) ** e;
    X *= (1 + B.egg * Y) * (1 + B.asym * Math.sign(X));
    const r = 1 + B.noise * (Math.cos(2 * t + ph[0]) + 0.7 * Math.cos(3 * t + ph[1]) + 0.5 * Math.cos(4 * t + ph[2]));
    const x = B.a * X * r, y = B.b * Y * r;
    pts.push([cx + x * Math.cos(B.rot) - y * Math.sin(B.rot), cy + x * Math.sin(B.rot) + y * Math.cos(B.rot)]);
  }
  return pts;
};

/** measured head: H/W 0.94, slightly pointed crown (1.75), fuller jaw (2.3), chin taper -0.12, 8 % bulge to the facing side */
export const headBlob = (seed: number, a = 118, facing = 0): Blob => ({
  a, b: a * (0.94 + 0.08 * (rnd(seed, 1) - 0.5)),
  nTop: 1.75 + 0.3 * (rnd(seed, 2) - 0.5), nBot: 2.3 + 0.3 * (rnd(seed, 3) - 0.5),
  egg: -0.12 + 0.06 * (rnd(seed, 4) - 0.5),
  asym: (0.06 + 0.04 * rnd(seed, 5)) * (facing || (rnd(seed, 6) < 0.5 ? -1 : 1)),
  rot: rad(8 * (rnd(seed, 7) - 0.5)), noise: 0.008, seed,
});

/** thickest outline direction: away from the light, pulled toward the ground (64 deg measured for upper-left light) */
export const thickAngle = (light: number) => Math.atan2(-Math.sin(light) + 0.8, -Math.cos(light));
const DEF_LIGHT = rad(-120);

// ---------------- faces ----------------
export type Expr = "neutral" | "stern" | "grin" | "laugh" | "whistle" | "nervous" | "shock" | "relief" | "relief_open" | "dazed"
  | "pained" | "smile" | "smile_closed" | "lick"
  | "smirk" | "wink" | "greedy" | "shame" | "squint" | "stubborn" | "snore"
  | "smug" | "suspicious" | "panic" | "awkward" | "furious" | "determined" | "cringe" | "excited" | "sad" | "scheming";
export type EyeK = "dot" | "small" | "lid" | "slit" | "happy" | "dash" | "squeeze" | "shock" | "shockHalf" | "spiral"
  | "wide" | "pinpoint" | "smugLid" | "cringeLid" | "angryLid" | "starry"
  | "blank" | "crimsonRing" | "cuteBig";
type MouthK = "dash" | "frown" | "smirk" | "smile" | "smileWide" | "grin" | "laugh" | "o" | "O" | "wave" | "teeth" | "lick"
  | "grit" | "bigGrin" | "wavyFrown" | "shout";
type BrowSpec = number | [number, number];
type FaceSpec = { eye: [EyeK, EyeK]; brow: [number, number]; browL?: [number, number]; browR?: [number, number]; mouth: MouthK; sweat?: number };
/** eyes [back, front], brows [inner, outer] offsets in u (+ = down), mouth kind */
export const FACE: Record<Expr, FaceSpec> = {
  neutral: { eye: ["lid", "lid"], brow: [0, -1], mouth: "dash" },
  stern: { eye: ["lid", "lid"], brow: [3, -2], mouth: "frown" },
  grin: { eye: ["happy", "happy"], brow: [-3, -3], mouth: "grin" },
  laugh: { eye: ["squeeze", "squeeze"], brow: [-4, -4], mouth: "laugh" },
  whistle: { eye: ["dash", "dash"], brow: [-2, -4], mouth: "o" },
  nervous: { eye: ["small", "small"], brow: [-3, 2], mouth: "wave" },
  shock: { eye: ["shock", "shock"], brow: [-7, -6], mouth: "O" },
  relief: { eye: ["happy", "happy"], brow: [-2, 1], mouth: "smileWide" },
  relief_open: { eye: ["happy", "happy"], brow: [-2, 1], mouth: "grin" },
  dazed: { eye: ["spiral", "spiral"], brow: [-3, 2], mouth: "wave" },
  pained: { eye: ["squeeze", "lid"], brow: [-3, 2], mouth: "teeth" },
  smile: { eye: ["dot", "dot"], brow: [0, -1], mouth: "smirk" },
  smile_closed: { eye: ["happy", "happy"], brow: [0, -1], mouth: "smile" },
  lick: { eye: ["dot", "dot"], brow: [0, -1], mouth: "lick" },
  smirk: { eye: ["lid", "dot"], brow: [2, -4], mouth: "smile" },
  wink: { eye: ["lid", "dash"], brow: [-2, -4], mouth: "grin" },
  greedy: { eye: ["happy", "happy"], brow: [-5, -4], mouth: "grin" },
  shame: { eye: ["squeeze", "squeeze"], brow: [-5, 4], mouth: "wave" },
  squint: { eye: ["slit", "slit"], brow: [3, -2], mouth: "dash" },
  stubborn: { eye: ["lid", "lid"], brow: [4, -3], mouth: "frown" },
  snore: { eye: ["dash", "dash"], brow: [0, -1], mouth: "o" },
  // Expressive v2 presets (sclera + glancing pupils + asymmetric brows + comic mouths)
  smug: { eye: ["smugLid", "smugLid"], brow: [-1, -2], browL: [-4, -2], browR: [2, -3], mouth: "smirk" },
  suspicious: { eye: ["smugLid", "smugLid"], brow: [1, -1], browL: [-5, -3], browR: [3, 0], mouth: "wavyFrown" },
  panic: { eye: ["pinpoint", "pinpoint"], brow: [-6, 1], mouth: "grit", sweat: 2 },
  awkward: { eye: ["pinpoint", "pinpoint"], brow: [-4, 2], mouth: "grit", sweat: 1 },
  furious: { eye: ["angryLid", "angryLid"], brow: [6, -5], mouth: "shout" },
  determined: { eye: ["angryLid", "angryLid"], brow: [5, -4], mouth: "frown" },
  cringe: { eye: ["cringeLid", "cringeLid"], brow: [-2, 2], mouth: "wavyFrown" },
  excited: { eye: ["wide", "wide"], brow: [-5, -5], mouth: "bigGrin" },
  sad: { eye: ["wide", "wide"], brow: [-5, 4], mouth: "frown" },
  scheming: { eye: ["smugLid", "smugLid"], brow: [2, -3], browL: [4, -4], browR: [-4, -2], mouth: "grit" },
};
const EXPRESSIVE_OVERRIDES: Partial<Record<Expr, FaceSpec>> = {
  smirk: { eye: ["smugLid", "smugLid"], brow: [0, -2], browL: [-3, -1], browR: [2, -3], mouth: "smirk" },
  stern: { eye: ["angryLid", "angryLid"], brow: [4, -3], mouth: "frown" },
  stubborn: { eye: ["angryLid", "angryLid"], brow: [5, -3], mouth: "grit" },
  nervous: { eye: ["pinpoint", "pinpoint"], brow: [-4, 3], mouth: "grit", sweat: 1 },
  pained: { eye: ["squeeze", "cringeLid"], brow: [-4, 3], mouth: "grit" },
  greedy: { eye: ["starry", "starry"], brow: [-5, -4], mouth: "bigGrin" },
};
const resolveFaceSpec = (expr: Expr, style?: "classic" | "expressive" | "painterly"): FaceSpec =>
  (style === "expressive" && EXPRESSIVE_OVERRIDES[expr]) || FACE[expr] || FACE.neutral;

const halfLid = (k: EyeK): EyeK => (
  k === "dot" || k === "small" ? "lid"
    : k === "lid" || k === "smugLid" || k === "angryLid" || k === "cringeLid" ? "slit"
      : k === "wide" || k === "pinpoint" || k === "starry" ? "smugLid"
        : k === "shock" ? "shockHalf" : k
);
const eyeKind = (k: EyeK, lid: number): EyeK =>
  lid >= 1 && k !== "happy" && k !== "squeeze" && k !== "spiral" ? "dash" : lid > 0 ? halfLid(k) : k;
const lidOf = (b: boolean | number | undefined) => (b === true ? 1 : Number(b) || 0);

const eye = (
  p: Pen, kind: EyeK, x: number, ey: number, u: number, side: number, look: number, skin: string,
  lookY = 0, pupilScale = 1, brush = false, eyeGlow = 0,
) => {
  const lx = x + look * 3.4 * u, ly = ey + lookY * 2.8 * u, lw = 3.8 * u;
  const ps = clamp(pupilScale || 1, 0.4, 1.6);
  if (eyeGlow > 0.01) {
    const g = p.g, [gx, gy] = p.P(x, ey), r = (18 + 12 * clamp(eyeGlow, 0, 1)) * u;
    const gr = g.createRadialGradient(gx, gy, 1.5 * u, gx, gy, r);
    gr.addColorStop(0, `rgba(255,40,50,${(0.62 * clamp(eyeGlow, 0, 1)).toFixed(3)})`);
    gr.addColorStop(0.45, `rgba(225,16,40,${(0.30 * clamp(eyeGlow, 0, 1)).toFixed(3)})`);
    gr.addColorStop(1, "rgba(200,0,30,0)");
    g.save(); g.fillStyle = gr; g.beginPath(); g.arc(gx, gy, r, 0, Math.PI * 2); g.fill(); g.restore();
  }
  switch (kind) {
    case "dot": p.ell(lx, ly, 3.8 * u * ps, 5.5 * u * ps, INK, 0); break;
    case "small": p.ell(lx, ly, 3 * u * ps, 4.4 * u * ps, INK, 0); break;
    case "lid":
      p.ell(lx, ey - u, 7 * u, 6 * u, INK, 0, 0, 180);
      if (brush) lente(p, [x - 9.4 * u, ey - u], [x, ey - 1.6 * u], [x + 9.4 * u, ey - u], 2.5 * u);
      else p.stroke([[x - 9 * u, ey - u], [x + 9 * u, ey - u]], lw);
      break;
    case "slit":
      p.ell(lx, ey, 7 * u, 2.6 * u, INK, 0, 0, 180);
      if (brush) lente(p, [x - 9.4 * u, ey], [x, ey - 0.5 * u], [x + 9.4 * u, ey], 2.3 * u);
      else p.stroke([[x - 9 * u, ey], [x + 9 * u, ey]], lw);
      break;
    case "happy":
      if (brush) lente(p, [x - 8.8 * u, ey + 2.6 * u], [x, ey - 6.8 * u], [x + 8.8 * u, ey + 2.6 * u], 2.5 * u);
      else p.arc(x, ey + 3 * u, 8.5 * u, 6.2 * u, 200, 340, lw);
      break;
    case "dash":
      if (brush) lente(p, [x - 9.2 * u, ey], [x, ey - 0.5 * u], [x + 9.2 * u, ey], 2.4 * u);
      else p.stroke([[x - 8.5 * u, ey], [x + 8.5 * u, ey]], lw);
      break;
    case "squeeze": p.stroke([[x + 6.5 * u * side, ey - 5.2 * u], [x - 6.5 * u * side, ey], [x + 6.5 * u * side, ey + 5.2 * u]], lw); break;
    case "shock": case "shockHalf":
      p.ell(x, ey, 11 * u, 11 * u, WHITE, 2.6 * u); p.dot(lx - side * 1.2 * u, ly + 1.0 * u, 2.8 * u * ps);
      if (kind === "shockHalf") { p.ell(x, ey, 11 * u, 11 * u, skin, 0, 180, 360); p.stroke([[x - 11 * u, ey], [x + 11 * u, ey]], 2.6 * u); }
      break;
    case "blank":
      p.ell(x, ey, 9.6 * u, 11.0 * u, "#fbfbf4", 2.4 * u);
      break;
    case "crimsonRing": {
      const rx = 10.2 * u, ry = 8.6 * u;
      const px = x + clamp(look, -1, 1) * 2.8 * u, py = ey + clamp(lookY, -1, 1) * 2.2 * u;
      const ov = ellPts(x, ey, rx, ry, 0, 360, 0, 36);
      p.poly(ov, "#fbfbf4", 2.4 * u);
      p.clip(ov, () => {
        const g = p.g, [cx0, cy0] = p.P(px, py);
        g.save();
        g.strokeStyle = "#E0101A"; g.lineWidth = 2.4 * u;
        g.beginPath(); g.arc(cx0, cy0, 4.4 * u * ps, 0, Math.PI * 2); g.stroke();
        g.restore();
        p.dot(px, py, 2.0 * u * ps, INK);
      });
      p.poly(ov, null, 2.4 * u);
      break;
    }
    case "cuteBig": {
      const rx = 12.6 * u, ry = 13.4 * u;
      const ix = x + clamp(look, -1, 1) * 3.4 * u, iy = ey + 1.2 * u + clamp(lookY, -1, 1) * 3.2 * u;
      const ov = ellPts(x, ey, rx, ry, 0, 360, 0, 40);
      p.poly(ov, "#F1FAF6", 2.2 * u);
      p.clip(ov, () => {
        p.dot(ix, iy, 9.8 * u, "#8FD6E4");
        p.dot(ix + clamp(look, -1, 1) * 0.9 * u, iy, 6.2 * u * ps, INK);
        p.dot(ix - 3.6 * u, iy - 4.2 * u, 2.6 * u, WHITE);
        p.dot(ix + 3.6 * u, iy + 3.6 * u, 1.3 * u, WHITE);
      });
      p.poly(ov, null, 2.2 * u);
      break;
    }
    case "wide": case "pinpoint": {
      const rx = 10.2 * u, ry = 11.2 * u;
      const pr = (kind === "pinpoint" ? 2.1 : 3.4) * u * ps;
      const px = x + clamp(look, -1, 1) * 3.8 * u, py = ey + clamp(lookY, -1, 1) * 3.4 * u;
      p.ell(x, ey, rx, ry, WHITE, 2.8 * u);
      p.dot(px, py, pr, INK);
      if (kind === "wide") p.dot(px - 1.1 * u, py - 1.2 * u, 1.15 * u, WHITE);
      break;
    }
    case "smugLid": {
      const rx = 9.8 * u, ry = 8.8 * u, lidY = ey - 1.2 * u;
      const px = x + clamp(look, -1, 1) * 4.0 * u, py = ey + 2.2 * u + clamp(lookY, -1, 1) * 2.0 * u;
      const ov = ellPts(x, ey, rx, ry, 0, 360, 0, 36);
      const ovMask = ellPts(x, ey, rx + 2.6 * u, ry + 2.6 * u, 0, 360, 0, 36);
      p.poly(ov, WHITE, 2.5 * u);
      p.clip(ov, () => {
        p.dot(px, py, 3.3 * u * ps, INK);
        p.dot(px - 0.9 * u, py - 0.9 * u, 1.0 * u, WHITE);
      });
      p.clip(ovMask, () => {
        p.poly([[x - rx - 4 * u, ey - ry - 4 * u], [x + rx + 4 * u, ey - ry - 4 * u], [x + rx + 4 * u, lidY], [x - rx - 4 * u, lidY]], skin, 0);
      });
      p.stroke([[x - rx * 1.12, lidY], [x + rx * 1.12, lidY]], 3.6 * u, INK);
      break;
    }
    case "angryLid": {
      const rx = 9.8 * u, ry = 9.4 * u;
      const yIn = ey + 2.0 * u, yOut = ey - 4.2 * u;
      const xIn = x - side * rx * 1.15, xOut = x + side * rx * 1.15;
      const px = x + clamp(look, -1, 1) * 3.6 * u, py = ey + 2.2 * u + clamp(lookY, -1, 1) * 1.8 * u;
      const ov = ellPts(x, ey, rx, ry, 0, 360, 0, 36);
      const ovMask = ellPts(x, ey, rx + 2.6 * u, ry + 2.6 * u, 0, 360, 0, 36);
      p.poly(ov, WHITE, 2.5 * u);
      p.clip(ov, () => {
        p.dot(px, py, 3.2 * u * ps, INK);
        p.dot(px - 0.8 * u, py - 0.8 * u, 0.95 * u, WHITE);
      });
      p.clip(ovMask, () => {
        p.poly([[xIn, ey - ry - 5 * u], [xOut, ey - ry - 5 * u], [xOut, yOut], [xIn, yIn]], skin, 0);
      });
      p.stroke([[xIn, yIn], [xOut, yOut]], 3.8 * u, INK);
      break;
    }
    case "cringeLid": {
      const rx = 9.8 * u, ry = 9.0 * u, lidY = ey + 2.0 * u;
      const px = x + clamp(look, -1, 1) * 3.8 * u, py = ey - 1.4 * u + clamp(lookY, -1, 1) * 1.8 * u;
      const ov = ellPts(x, ey, rx, ry, 0, 360, 0, 36);
      const ovMask = ellPts(x, ey, rx + 2.6 * u, ry + 2.6 * u, 0, 360, 0, 36);
      p.poly(ov, WHITE, 2.5 * u);
      p.clip(ov, () => {
        p.dot(px, py, 3.1 * u * ps, INK);
      });
      p.clip(ovMask, () => {
        p.poly([[x - rx - 4 * u, lidY], [x + rx + 4 * u, lidY], [x + rx + 4 * u, ey + ry + 4 * u], [x - rx - 4 * u, ey + ry + 4 * u]], skin, 0);
      });
      p.stroke(curve([x - rx * 1.1, lidY + 0.8 * u], [x, lidY - 1.2 * u], [x + rx * 1.1, lidY + 0.8 * u], 10), 3.4 * u, INK);
      break;
    }
    case "starry": {
      const rx = 9.6 * u, ry = 10.8 * u;
      p.ell(x, ey, rx, ry, INK, 2.4 * u);
      const sx = x + clamp(look, -1, 1) * 2.2 * u, sy = ey + clamp(lookY, -1, 1) * 2.0 * u;
      const pts: P2[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4, r = (i % 2 ? 2.0 : 5.6) * u * ps;
        pts.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
      }
      p.poly(pts, "#fff9c4", 0);
      p.dot(sx + 3.4 * u, sy + 4.2 * u, 1.5 * u, WHITE);
      break;
    }
    default: {
      const s: P2[] = [];
      for (let t = 1; t < 15; t++) s.push([x + Math.cos(t * 0.9) * t * 0.55 * u, ey + Math.sin(t * 0.9) * t * 0.55 * u]);
      p.stroke(s, 2.4 * u);
    }
  }
};

type GoldToothOpt = boolean | { side?: -1 | 1; sparkle?: number };

const resolveGoldTooth = (opt?: GoldToothOpt) => {
  if (!opt) return null;
  if (typeof opt === "object") return { side: (opt.side ?? 1) < 0 ? -1 : 1, sparkle: clamp(opt.sparkle ?? 0, 0, 1.5) };
  return { side: 1, sparkle: 0.75 };
};

const fillGoldTooth = (p: Pen, x0: number, y0: number, w: number, h: number, u: number) => {
  const g = p.g;
  const [p0x, p0y] = p.P(x0, y0), [p1x, p1y] = p.P(x0, y0 + h);
  const gr = g.createLinearGradient(p0x, p0y, p1x, p1y);
  gr.addColorStop(0, "#FFF0A8"); gr.addColorStop(0.38, "#F2B92E"); gr.addColorStop(1, "#A8761C");
  p.path([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]], true);
  g.fillStyle = gr; g.fill();
  p.stroke([[x0, y0], [x0, y0 + h]], 1.4 * u);
  p.stroke([[x0 + w, y0], [x0 + w, y0 + h]], 1.4 * u);
};

const drawGoldSparkle = (p: Pen, cx: number, cy: number, u: number, sparkle: number) => {
  if (sparkle <= 0.01) return;
  const R = 8.2 * u * sparkle, pts: P2[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, r = i % 2 ? R * 0.24 : R;
    pts.push([cx + Math.sin(a) * r, cy - Math.cos(a) * r]);
  }
  p.poly(pts, "#FFFBE6", 1.1 * u);
};

/** open "D" mouth with a white teeth band (+ tongue + optional gold tooth) */
const dmouth = (p: Pen, mx: number, y: number, rx: number, ry: number, u: number, tongue = false, goldTooth?: GoldToothOpt) => {
  const gt = resolveGoldTooth(goldTooth);
  p.ell(mx, y, rx, ry, MOUTH, 0, 0, 180);
  const bandH = gt ? 3.8 * u : 3 * u;
  p.clip([[mx - rx, y], [mx + rx, y], [mx + rx, y + bandH], [mx - rx, y + bandH]], () => {
    p.ell(mx, y, rx, ry, WHITE, 0, 0, 180);
    if (gt) {
      const tw = rx * 0.36;
      const gx0 = gt.side > 0 ? mx + rx * 0.20 : mx - rx * 0.56;
      fillGoldTooth(p, gx0, y, tw, bandH, u);
    }
  });
  if (tongue) p.ell(mx + 2 * u, y + 0.62 * ry, 0.4 * rx, 0.28 * ry, TONGUE, 0);
  p.ell(mx, y, rx, ry, null, 3 * u, 0, 180);
  if (gt && gt.sparkle > 0.01) {
    const gx = gt.side > 0 ? mx + rx * 0.38 : mx - rx * 0.38;
    drawGoldSparkle(p, gx, y + bandH * 0.48, u, gt.sparkle);
  }
};

const mouth = (p: Pen, kind: MouthK, mx: number, my: number, u: number, k = 1, mouthOpen = 0, goldTooth?: GoldToothOpt) => {
  const mw = 4 * u;
  const open = clamp(mouthOpen || 0, 0, 1);
  if (open > 0.08 && (kind === "dash" || kind === "smile" || kind === "smirk" || kind === "smileWide")) {
    const w = (kind === "smileWide" ? 12 : 9.5) * u * k;
    dmouth(p, mx, my - 2 * u, w, (3.6 + 8.4 * open) * u, u, open > 0.65, goldTooth);
    return;
  }
  if (open > 0.08 && (kind === "frown" || kind === "wavyFrown")) {
    p.ell(mx, my + u, 8.2 * u * k, (3.4 + 6.8 * open) * u, MOUTH, 3.0 * u);
    return;
  }
  const oScale = open > 0.02 ? (0.55 + 0.65 * open) : 1;
  const gt = resolveGoldTooth(goldTooth);
  switch (kind) {
    case "dash": p.stroke([[mx - 5.5 * u * k, my], [mx + 5.5 * u * k, my - 0.8 * u]], mw); break;
    case "frown": p.arc(mx, my + 3 * u, 6.5 * u * k, 3.5 * u, 200, 340, mw); break;
    case "smirk": p.arc(mx + u, my - 3 * u, 7.5 * u * k, 4.2 * u, 10, 150, mw); break;
    case "smile": p.arc(mx, my - 3 * u, 8.5 * u * k, 4.5 * u, 20, 160, mw); break;
    case "smileWide": p.arc(mx, my - 4 * u, 11.5 * u * k, 6 * u, 15, 165, mw); break;
    case "grin": dmouth(p, mx, my - u, 12 * u * k, 8 * u * oScale, u, false, goldTooth); break;
    case "laugh": dmouth(p, mx, my, 16 * u * k, 11 * u * oScale, u, true, goldTooth); break;
    case "o": p.ell(mx + 4 * u, my, 3.5 * u, 4 * u * oScale, MOUTH, 2.8 * u); break;
    case "O": p.ell(mx, my + 2 * u, 9 * u * k, 11 * u * oScale, MOUTH, 3.2 * u); break;
    case "wave": { const s: P2[] = []; for (let i = 0; i <= 12; i++) s.push([mx - 9 * u * k + i * 1.5 * u * k, my + 1.5 * u * Math.sin(i * 1.3)]); p.stroke(s, 3 * u); break; }
    case "teeth": {
      const tp: P2[] = [[mx - 12 * u * k, my - 4 * u], [mx + 12 * u * k, my - 4 * u], [mx + 11 * u * k, my + 4 * u], [mx - 11 * u * k, my + 4 * u]];
      p.poly(tp, WHITE, 0);
      p.clip(tp, () => {
        if (gt) fillGoldTooth(p, gt.side > 0 ? mx : mx - 6 * u * k, my - 4 * u, 6 * u * k, 8 * u, u);
        for (const j of [-1, 0, 1]) p.stroke([[mx + j * 6 * u * k, my - 4 * u], [mx + j * 6 * u * k, my + 4 * u]], 1.5 * u);
      });
      p.poly(tp, null, 3 * u);
      if (gt && gt.sparkle > 0.01) drawGoldSparkle(p, mx + gt.side * 3 * u * k, my, u, gt.sparkle);
      break;
    }
    case "grit": {
      const rx = 11.8 * u * k, ry = (4.8 + open * 2.2) * u;
      const cap = rrect(mx - rx, my - ry, mx + rx, my + ry, ry * 0.92);
      p.poly(cap, WHITE, 3.0 * u);
      p.clip(cap, () => {
        if (gt) {
          const tw = 4.2 * u * k;
          fillGoldTooth(p, gt.side > 0 ? mx + 0.4 * 5.2 * u * k : mx - 1.2 * 5.2 * u * k, my - ry, tw, ry * (open < 0.35 ? 1.0 : 2.0), u);
        }
        for (const j of [-1.2, -0.4, 0.4, 1.2]) p.stroke([[mx + j * 5.2 * u * k, my - ry], [mx + j * 5.2 * u * k, my + ry]], 1.6 * u);
        if (open < 0.35) p.stroke([[mx - rx, my], [mx + rx, my]], 1.5 * u);
      });
      p.poly(cap, null, 3.0 * u);
      if (gt && gt.sparkle > 0.01) drawGoldSparkle(p, mx + gt.side * 4.2 * u * k, my - ry * 0.35, u, gt.sparkle);
      break;
    }
    case "bigGrin": {
      const rx = 15.2 * u * k, ry = 10.6 * u * oScale;
      const pts = ellPts(mx, my - 2 * u, rx, ry, 0, 180, 0, 28);
      p.poly(pts, WHITE, 0);
      p.clip(pts, () => {
        if (gt) {
          const tw = 0.7 * 5.2 * u * k;
          fillGoldTooth(p, gt.side > 0 ? mx + 0.7 * 5.2 * u * k : mx - 1.4 * 5.2 * u * k, my - 2 * u, tw, ry * 0.46, u);
        }
        for (const j of [-1.4, -0.7, 0, 0.7, 1.4]) p.stroke([[mx + j * 5.2 * u * k, my - 2 * u], [mx + j * 5.2 * u * k, my + ry]], 1.6 * u);
        p.stroke([[mx - rx, my - 2 * u + ry * 0.46], [mx + rx, my - 2 * u + ry * 0.46]], 1.4 * u);
      });
      p.poly(pts, null, 3.2 * u);
      if (gt && gt.sparkle > 0.01) drawGoldSparkle(p, mx + gt.side * 5.5 * u * k, my - 2 * u + ry * 0.24, u, gt.sparkle);
      break;
    }
    case "wavyFrown": {
      const s: P2[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, x = mx + (t * 2 - 1) * 9.5 * u * k;
        const arch = -2.2 * u * (1 - (t * 2 - 1) ** 2);
        s.push([x, my + 2 * u + arch + 1.4 * u * Math.sin(t * Math.PI * 3)]);
      }
      p.stroke(s, 3.4 * u);
      break;
    }
    case "shout": {
      const rx = 14.5 * u * k, ry = (9.5 + 5.0 * open) * u;
      dmouth(p, mx, my - 2.5 * u, rx, ry, u, true, goldTooth);
      break;
    }
    case "lick": p.arc(mx, my - 3 * u, 8 * u * k, 4.5 * u, 20, 160, mw); p.ell(mx + 6 * u * k, my + 3 * u, 3.6 * u, 4.6 * u, TONGUE, 2.4 * u); break;
  }
};

/** 9-viseme syllable mouth set (matches motion.js visemeAt). */
export const VISEMES = ["closed", "M", "F", "L", "A", "E", "I", "O", "U"] as const;
export type Viseme = (typeof VISEMES)[number];

/** Draw one of the 9 syllable viseme mouths; returns false for "closed" so the expression's base mouth draws. */
export const drawVisemeMouth = (p: Pen, viseme: string, mx: number, my: number, u: number, k = 1, goldTooth?: GoldToothOpt): boolean => {
  const v = viseme === "cerrada" ? "closed" : viseme;
  if (!v || v === "closed") return false;
  const gt = resolveGoldTooth(goldTooth);
  switch (v) {
    case "M":
      p.stroke([[mx - 4.8 * u * k, my + 0.4 * u], [mx + 4.8 * u * k, my + 0.4 * u]], 4.4 * u);
      return true;
    case "F": {
      const rx = 8.4 * u * k;
      p.poly([[mx - rx * 0.72, my - 2.6 * u], [mx + rx * 0.72, my - 2.6 * u], [mx + rx * 0.64, my + 1.2 * u], [mx - rx * 0.64, my + 1.2 * u]], WHITE, 2.4 * u);
      p.arc(mx, my + 2.4 * u, rx, 3.0 * u, 195, 345, 3.4 * u);
      return true;
    }
    case "L": {
      const rx = 9.0 * u * k, ry = 7.4 * u;
      p.ell(mx, my - 1.5 * u, rx, ry, MOUTH, 0, 0, 180);
      p.clip([[mx - rx, my - 1.5 * u], [mx + rx, my - 1.5 * u], [mx + rx, my + ry], [mx - rx, my + ry]], () => {
        p.ell(mx, my + 1.2 * u, rx * 0.68, ry * 0.56, TONGUE, 0);
      });
      p.ell(mx, my - 1.5 * u, rx, ry, null, 3.0 * u, 0, 180);
      return true;
    }
    case "A":
      dmouth(p, mx, my - 2.2 * u, 11.4 * u * k, 10.6 * u, u, true, goldTooth);
      return true;
    case "E": {
      const rx = 12.6 * u * k, ry = 4.6 * u;
      const cap = rrect(mx - rx, my - ry, mx + rx, my + ry, ry * 0.85);
      p.poly(cap, WHITE, 0);
      p.clip(cap, () => {
        if (gt) fillGoldTooth(p, gt.side > 0 ? mx + rx * 0.16 : mx - rx * 0.52, my - ry, rx * 0.36, ry, u);
        p.stroke([[mx - rx * 0.7, my], [mx + rx * 0.7, my]], 1.4 * u);
      });
      p.poly(cap, null, 3.0 * u);
      if (gt && gt.sparkle > 0.01) drawGoldSparkle(p, mx + gt.side * rx * 0.34, my - ry * 0.45, u, gt.sparkle);
      return true;
    }
    case "I": {
      const rx = 10.2 * u * k, ry = 3.0 * u;
      const cap = rrect(mx - rx, my - ry, mx + rx, my + ry, ry * 0.85);
      p.poly(cap, WHITE, 2.8 * u);
      return true;
    }
    case "O":
      p.ell(mx, my + 1.2 * u, 6.8 * u * k, 8.6 * u, MOUTH, 3.0 * u);
      return true;
    case "U":
      p.ell(mx, my + 0.8 * u, 4.4 * u * k, 5.0 * u, MOUTH, 2.8 * u);
      return true;
    default:
      return false;
  }
};

type GlassesOpt = boolean | { color?: string; style?: "round" | "half"; chain?: string; offsetY?: number };
type EyepatchOpt = -1 | 1 | { side?: -1 | 1; color?: string };
type CigarOpt = boolean | { side?: -1 | 1; lit?: boolean; phase?: number; style?: "cigar" | "cigarette"; ember?: number; noseSmoke?: number };
export type ScarKind = "cheekScar" | "eyeSlash" | "stitchBridge";
export type ScarOpt = ScarKind | { type: ScarKind; side?: -1 | 1; open?: number; glow?: number };
export type BubblegumOpt = number | { r: number; color?: string };
export type MoustacheStyle = "classic" | "walrus" | "handlebar";

type FaceExtra = {
  lookY?: number; pupilScale?: number; mouthOpen?: number;
  browL?: BrowSpec; browR?: BrowSpec; sweat?: number; faceStyle?: "classic" | "expressive" | "painterly";
  viseme?: string | null; wink?: -1 | 0 | 1;
  glasses?: GlassesOpt; eyepatch?: EyepatchOpt; tongue?: number; cigar?: CigarOpt;
  eyeOverride?: EyeK; eyeGlow?: number; eyeGlowSide?: -1 | 1; brushStroke?: boolean;
  scar?: ScarOpt; hideEye?: -1 | 1; stubble?: number | string; goatee?: string;
  goldTooth?: GoldToothOpt; bubblegum?: BubblegumOpt;
  mouthTilt?: number; mouthOffsetX?: number; mouthOffsetY?: number;
  moustacheStyle?: MoustacheStyle; foreheadStrands?: boolean | string; hairColor?: string;
};

const drawSweatDrops = (p: Pen, cx: number, cy: number, u: number, count: number, facing: number) => {
  const n = Math.min(4, Math.max(0, Math.round(count)));
  const s = facing < 0 ? -1 : 1;
  const slots: [number, number, number][] = [
    [35 * s, -22, 1.0],
    [41 * s, -5, 0.86],
    [-35 * s, -20, 0.92],
    [-41 * s, -3, 0.80],
  ];
  for (let i = 0; i < n; i++) {
    const [dx, dy, sc] = slots[i], x = cx + dx * u, y = cy + dy * u, r = 3.8 * u * sc;
    p.poly([[x, y - r * 1.9], [x + r, y + r * 0.25], [x + r * 0.72, y + r * 1.15], [x, y + r * 1.4], [x - r * 0.72, y + r * 1.15], [x - r, y + r * 0.25]], "#8fd8ff", 2.0 * u * sc);
    p.ell(x - r * 0.26, y + r * 0.35, r * 0.24, r * 0.5, WHITE, 0);
  }
};

const resolveBrow = (base: [number, number], override?: BrowSpec): [number, number] => {
  if (override === undefined || override === null) return base;
  if (Array.isArray(override)) return [override[0] ?? base[0], override[1] ?? base[1]];
  return [base[0] + override, base[1] + override];
};

const drawGlasses = (p: Pen, fx: number, ey: number, ex: number, u: number, opt: GlassesOpt) => {
  const cfg = typeof opt === "object" && opt ? opt : {};
  const col = cfg.color ?? "#2a2428";
  const half = cfg.style === "half";
  const gy = ey + (cfg.offsetY ?? 0) * u;
  const r = 11.4 * u, w = 2.8 * u;
  for (const side of [-1, 1]) {
    const x = fx + side * ex;
    if (half) {
      const pts = ellPts(x, gy + 1.5 * u, r, r * 0.72, 0, 180, 0, 20);
      p.poly(pts, "rgba(230,245,255,0.22)", 0);
      p.stroke(pts, w, col);
      p.stroke([[x - r, gy + 1.5 * u], [x + r, gy + 1.5 * u]], w * 0.9, col);
    } else {
      const pts = ellPts(x, gy, r, r * 0.92, 0, 360, 0, 28);
      p.poly(pts, "rgba(230,245,255,0.18)", 0);
      p.stroke(pts, w, col);
      p.stroke([[x - r * 0.48, gy - r * 0.35], [x - r * 0.22, gy - r * 0.56]], 1.6 * u, WHITE);
    }
    const tx1 = x + side * (r + 14 * u), ty1 = gy - 2.5 * u;
    p.stroke([[x + side * r, gy - (half ? 0 : u)], [tx1, ty1]], w * 0.85, col);
    if (cfg.chain) {
      const bx = fx + side * 12 * u, by = gy + 44 * u;
      const kx = fx + side * 38 * u, ky = gy + 32 * u;
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, s = 1 - t;
        const px = s * s * tx1 + 2 * s * t * kx + t * t * bx;
        const py = s * s * ty1 + 2 * s * t * ky + t * t * by;
        p.dot(px, py, 1.35 * u, INK);
        p.dot(px, py, 0.85 * u, cfg.chain);
      }
    }
  }
  p.arc(fx, gy + (half ? 1.0 * u : -0.5 * u), ex - r + 1.2 * u, 2.2 * u, 200, 340, w * 0.9, col);
};

const drawEyepatch = (p: Pen, fx: number, ey: number, ex: number, u: number, opt: EyepatchOpt) => {
  const side = typeof opt === "number" ? (opt < 0 ? -1 : 1) : ((opt?.side ?? 1) < 0 ? -1 : 1);
  const col = typeof opt === "object" && opt?.color ? opt.color : "#1e1a22";
  const x = fx + side * ex;
  // Diagonal elastic strap across forehead and temple
  p.stroke([[fx - side * 48 * u, ey - 26 * u], [x, ey - 1 * u], [fx + side * 52 * u, ey + 5 * u]], 3.6 * u, col);
  const patch = ellPts(x, ey + 1.2 * u, 12.2 * u, 11.0 * u, 0, 360, side * -8, 28);
  p.poly(patch, col, 2.4 * u);
  p.arc(x - side * 2 * u, ey - 2 * u, 6.2 * u, 4.4 * u, 210, 320, 1.5 * u, "#4c4654");
};

const drawCigar = (p: Pen, mx: number, my: number, cy: number, u: number, opt: CigarOpt) => {
  const cfg = typeof opt === "object" && opt ? opt : {};
  const side = (cfg.side ?? 1) < 0 ? -1 : 1;
  const lit = cfg.lit !== false;
  const ph = cfg.phase ?? 0;
  const cig = cfg.style === "cigarette";
  const ember = lit ? clamp(cfg.ember ?? 0.45, 0, 1) : 0;
  const nose = clamp(cfg.noseSmoke ?? 0, 0, 1);
  const x0 = mx + side * (cig ? 5.5 : 6.5) * u, y0 = my + 1.5 * u;
  const x1 = x0 + side * (cig ? 18.5 : 24) * u, y1 = y0 + (cig ? 3.5 : 5.5) * u;
  const nx = -0.22 * side, ny = 0.97;
  const r0 = (cig ? 1.5 : 2.6) * u, r1 = (cig ? 1.7 : 3.6) * u;
  const bodyPts: P2[] = [
    [x0 - nx * r0, y0 - ny * r0], [x1 - nx * r1, y1 - ny * r1],
    [x1 + nx * r1, y1 + ny * r1], [x0 + nx * r0, y0 + ny * r0],
  ];
  if (cig) {
    p.poly(bodyPts, "#f5f2ed", 1.8 * u);
    const xf = x0 + (x1 - x0) * 0.30, yf = y0 + (y1 - y0) * 0.30;
    p.poly([
      [x0 - nx * r0, y0 - ny * r0], [xf - nx * r0, yf - ny * r0],
      [xf + nx * r0, yf + ny * r0], [x0 + nx * r0, y0 + ny * r0],
    ], "#e6cf9a", 1.2 * u);
    p.stroke([[xf - nx * r0, yf - ny * r0], [xf + nx * r0, yf + ny * r0]], 0.9 * u, "#8a6838");
  } else {
    p.poly(bodyPts, "#7a4728", 2.2 * u);
    // Subtle leaf spiral lines + red-gold band
    for (const frac of [0.50, 0.68, 0.84]) {
      const xs = x0 + (x1 - x0) * frac, ys = y0 + (y1 - y0) * frac;
      p.stroke([[xs - nx * r0 * 0.9, ys - ny * r0 * 0.9], [xs + side * 1.4 * u + nx * r0 * 0.9, ys + ny * r0 * 0.9]], 0.9 * u, "#4a2815");
    }
    const xm = x0 + (x1 - x0) * 0.32, ym = y0 + (y1 - y0) * 0.32;
    p.stroke([[xm - nx * r0 * 1.15, ym - ny * r0 * 1.15], [xm + nx * r0 * 1.15, ym + ny * r0 * 1.15]], 4.0 * u, "#b82a2e");
    p.stroke([[xm - nx * r0 * 1.15, ym - ny * r0 * 1.15], [xm + nx * r0 * 1.15, ym + ny * r0 * 1.15]], 1.8 * u, "#f0c243");
  }
  p.ell(x1, y1, (cig ? 1.8 : 3.2) * u, (cig ? 2.0 : 3.6) * u, lit ? "#b4aea8" : "#5a5552", 1.5 * u);
  if (lit) {
    const g = p.g;
    if (ember > 0.05) {
      const [gx, gy] = p.P(x1 + side * 0.8 * u, y1 + 0.3 * u);
      const gr = g.createRadialGradient(gx, gy, 0.6 * u, gx, gy, (cig ? 7.5 : 11.5) * u * (0.55 + 0.45 * ember));
      gr.addColorStop(0, `rgba(255,155,45,${(0.75 * ember).toFixed(3)})`);
      gr.addColorStop(1, "rgba(255,90,20,0)");
      g.save(); g.fillStyle = gr; g.beginPath(); g.arc(gx, gy, (cig ? 7.5 : 11.5) * u, 0, Math.PI * 2); g.fill(); g.restore();
    }
    p.dot(x1 + side * 1.1 * u, y1 + 0.4 * u, (cig ? 1.5 : 2.3) * u, ember > 0.6 ? "#ff9838" : "#ff6424");
    g.save();
    g.globalAlpha = 0.60;
    const sPts: P2[] = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      sPts.push([x1 + side * (2 + k * 8) * u + Math.sin(ph + k * 5.2) * 3.8 * u * k, y1 - (4 + k * 24) * u]);
    }
    p.stroke(sPts, (cig ? 2.0 : 2.8) * u, "#e8edf2");
    g.restore();
  }
  if (nose > 0.02) {
    const g = p.g;
    g.save();
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const k = (((ph * 0.16 + i / 3) % 1) + 1) % 1;
        const alpha = 0.52 * nose * Math.min(1, k * 5) * (1 - k * 0.82);
        const px = mx + s * (3.5 + k * 14.5) * u;
        const py = cy + (11.5 + k * 12.0 - k * k * 8.0) * u;
        const rad = (2.6 + k * 6.5) * u;
        g.globalAlpha = alpha * 0.55;
        p.dot(px, py, rad * 1.2, "#7e7794");
        g.globalAlpha = alpha;
        p.dot(px, py, rad, "#f4f0ea");
      }
    }
    g.restore();
  }
};

const drawHandlebar = (p: Pen, cx: number, y: number, u: number, scale = 1, col = "#1d1714", ow = 4) => {
  const s = scale * u;
  for (const side of [-1, 1]) {
    const pts: P2[] = [
      [cx, y], [cx + side * 14 * s, y - 5 * s], [cx + side * 29 * s, y + 6 * s],
      [cx + side * 42 * s, y - 2 * s], [cx + side * 46 * s, y - 15 * s], [cx + side * 37 * s, y - 17 * s],
      [cx + side * 34 * s, y - 7 * s], [cx + side * 23 * s, y - 2 * s], [cx + side * 12 * s, y - 11 * s],
      [cx, y - 7 * s],
    ];
    p.poly(pts, col, ow * Math.min(1, Math.max(0.5, scale)));
  }
};

const drawWalrusMoustache = (p: Pen, mx: number, baseY: number, u: number, col: string) => {
  const g = p.g;
  const botCol = mix(col, "#c8bfd8", 0.34);
  for (const sg of [-1, 1]) {
    const pts: P2[] = [
      [mx, baseY - 6.8 * u],
      [mx + sg * 9.5 * u, baseY - 7.8 * u],
      [mx + sg * 18.5 * u, baseY - 4.4 * u],
      [mx + sg * 21.8 * u, baseY + 4.0 * u],
      [mx + sg * 18.4 * u, baseY + 0.6 * u],
      [mx + sg * 15.0 * u, baseY + 3.4 * u],
      [mx + sg * 11.4 * u, baseY - 0.2 * u],
      [mx + sg * 8.0 * u, baseY + 2.4 * u],
      [mx + sg * 4.4 * u, baseY - 0.8 * u],
      [mx, baseY - 0.4 * u],
    ];
    const [g0x, g0y] = p.P(mx, baseY - 7.5 * u), [g1x, g1y] = p.P(mx, baseY + 4.0 * u);
    const gr = g.createLinearGradient(g0x, g0y, g1x, g1y);
    gr.addColorStop(0, col); gr.addColorStop(1, botCol);
    p.path(pts, true);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.0 * u; g.lineJoin = "round"; g.stroke();
    for (const k of [0.28, 0.54, 0.78]) {
      p.stroke([
        [mx + sg * (19.5 * k) * u, baseY - (5.2 - 1.2 * k) * u],
        [mx + sg * (19.5 * k + 1.4) * u, baseY + 0.2 * u],
      ], 0.9 * u, "rgba(48,26,36,0.34)");
    }
  }
};

const drawBubblegum = (p: Pen, mx: number, my: number, u: number, opt: BubblegumOpt) => {
  const rawR = typeof opt === "object" && opt ? opt.r : opt;
  const col = typeof opt === "object" && opt && opt.color ? opt.color : "#F48FB1";
  if (!(rawR > 0.01)) return;
  const r = (rawR <= 1.5 ? rawR * 13.5 : rawR) * u;
  const cy = my + 1.2 * u + r * 0.52;
  p.ell(mx, cy, r, r, col, 2.0 * u);
  p.ell(mx - r * 0.36, cy - r * 0.32, r * 0.22, r * 0.13, "rgba(255,255,255,0.78)", 0, 0, 360, -34);
};

const drawStubble = (p: Pen, mx: number, cy: number, u: number, opt: number | string) => {
  const col = typeof opt === "string" ? opt : "#3a2a24";
  const alpha = typeof opt === "number" ? clamp(opt, 0, 1) * 0.55 : 0.48;
  if (alpha <= 0.01) return;
  const g = p.g;
  g.save(); g.globalAlpha = alpha;
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const ang = -0.35 + t * (Math.PI + 0.70);
    const ring = i % 2 ? 0.88 : 1.0;
    const px = mx + Math.cos(ang) * 23 * ring * u;
    const py = cy + 16 * u + Math.sin(ang) * 19.5 * ring * u;
    if (py < cy + 16 * u) continue;
    p.dot(px, py, (0.85 + (i % 3) * 0.22) * u, col);
  }
  g.restore();
};

const drawGoatee = (p: Pen, mx: number, my: number, u: number, col: string) => {
  const gy = my + 10.5 * u;
  const pts: P2[] = [
    [mx - 7.0 * u, gy - 2.0 * u], [mx, gy - 0.5 * u], [mx + 7.0 * u, gy - 2.0 * u],
    [mx + 5.2 * u, gy + 7.8 * u], [mx, gy + 11.2 * u], [mx - 5.2 * u, gy + 7.8 * u],
  ];
  p.poly(pts, col, 2.0 * u);
  const strCol = mix(col, INK, 0.45);
  for (const s of [-2.4, 0, 2.4]) p.stroke([[mx + s * u, gy + 0.6 * u], [mx + s * 0.6 * u, gy + 8.5 * u]], 1.0 * u, strCol);
};

const drawForeheadStrands = (p: Pen, fx: number, ey: number, u: number, col: string) => {
  lente(p, [fx - 7 * u, ey - 48 * u], [fx - 18 * u, ey - 33 * u], [fx - 12 * u, ey - 24 * u], 3.6 * u, col);
  lente(p, [fx + 14 * u, ey - 48 * u], [fx + 26 * u, ey - 35 * u], [fx + 21 * u, ey - 22 * u], 3.3 * u, col);
  lente(p, [fx + 2 * u, ey - 48 * u], [fx + 5 * u, ey - 37 * u], [fx + 3 * u, ey - 28 * u], 2.6 * u, col);
  lente(p, [fx - 38 * u, ey - 34 * u], [fx - 42 * u, ey - 14 * u], [fx - 38 * u, ey + 2 * u], 3.2 * u, col);
};

const resolveScar = (scar?: ScarOpt) => {
  if (!scar) return null;
  if (typeof scar === "string") return { type: scar, side: (scar === "eyeSlash" ? -1 : 1) as -1 | 1, open: 0, glow: 0 };
  return {
    type: scar.type,
    side: ((scar.side ?? (scar.type === "eyeSlash" ? -1 : 1)) < 0 ? -1 : 1) as -1 | 1,
    open: clamp(scar.open ?? 0, 0, 1),
    glow: clamp(scar.glow ?? 0, 0, 1),
  };
};

const drawEyeSlash = (p: Pen, x: number, ey: number, u: number, side: number, open: number, glow: number) => {
  if (glow > 0.01) {
    const g = p.g, [gx, gy] = p.P(x, ey), r = (18 + 12 * glow) * u;
    const gr = g.createRadialGradient(gx, gy, 1.5 * u, gx, gy, r);
    gr.addColorStop(0, `rgba(255,40,50,${(0.62 * glow).toFixed(3)})`);
    gr.addColorStop(0.45, `rgba(225,16,40,${(0.30 * glow).toFixed(3)})`);
    gr.addColorStop(1, "rgba(200,0,30,0)");
    g.save(); g.fillStyle = gr; g.beginPath(); g.arc(gx, gy, r, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // Vertical slash scar passing behind eye
  lente(p, [x + side * 4.5 * u, ey - 22 * u], [x + side * 1.5 * u, ey - 1 * u], [x + side * 1.2 * u, ey + 20 * u], 1.4 * u, "#3a1a20");
  if (open < 0.06) {
    // Closed curved eyelid
    lente(p, [x - 9.2 * u, ey - 1.2 * u], [x, ey + 3.6 * u], [x + 9.2 * u, ey - 0.5 * u], 2.6 * u);
  } else {
    // Opened crimson eye over the slash
    p.ell(x, ey + 0.4 * u, 6.8 * u, 7.6 * u * open, "#D9141E", 0, 0, 180);
    lente(p, [x - 9.6 * u, ey], [x, ey - 0.8 * u], [x + 9.6 * u, ey], 2.8 * u);
  }
};

const drawCheekScar = (p: Pen, x: number, ey: number, u: number, side: number) => {
  const sx = x + side * 4.5 * u, sy = ey + 11.2 * u;
  p.stroke(curve([sx - 4.8 * u, sy - 0.4 * u], [sx + 0.2 * u, sy + 2.4 * u], [sx + 4.8 * u, sy - 0.8 * u], 10), 1.6 * u, "#2a1410");
  for (const [dx, dy, ang] of [[-1.8, 0.9, 0.24], [2.0, 0.7, -0.24]]) {
    const cx0 = sx + dx * u, cy0 = sy + dy * u, h = 2.0 * u;
    p.stroke([[cx0 - h * Math.sin(ang), cy0 - h * Math.cos(ang)], [cx0 + h * Math.sin(ang), cy0 + h * Math.cos(ang)]], 1.3 * u, "#2a1410");
  }
};

const drawStitchBridge = (p: Pen, fx: number, ey: number, ex: number, u: number) => {
  const w = 38 * u, y0 = ey + 10.5 * u, ya = y0 + 2.8 * u, yb = y0 - 2.8 * u, yc = y0 + 2.2 * u;
  const pts: P2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, s = 1 - t;
    pts.push([fx - w + 2 * w * t, s * s * ya + 2 * s * t * yb + t * t * yc]);
  }
  p.stroke(pts, 1.5 * u, "#3a1a20");
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12, s = 1 - t;
    const px = fx - w + 2 * w * t;
    const py = s * s * ya + 2 * s * t * yb + t * t * yc;
    const tx = 2 * w, ty = 2 * s * (yb - ya) + 2 * t * (yc - yb), tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl, ny = tx / tl, h = (1.6 + 0.35 * (i % 3)) * u;
    p.stroke([[px - nx * h, py - ny * h], [px + nx * h, py + ny * h]], 1.15 * u, "#3a1a20");
  }
  // Subtle forehead furrow + under-eye bags
  const g = p.g;
  g.save(); g.globalAlpha = 0.72;
  for (const s of [-1, 1]) {
    p.stroke(curve([fx + s * 2.4 * u, ey - 14.5 * u], [fx + s * 1.4 * u, ey - 11.5 * u], [fx + s * 2.6 * u, ey - 8.2 * u], 6), 1.1 * u);
    p.stroke(curve([fx + s * (ex - 6.8 * u), ey + 6.4 * u], [fx + s * ex, ey + 8.0 * u], [fx + s * (ex + 7.0 * u), ey + 5.8 * u], 6), 1.1 * u);
  }
  g.restore();
};

/** face v2 (front / 3-4). u = 1 % of the head path width W. Supports sclera eyes, lookY, pupilScale, asymmetric brows, mouthOpen, sweat, visemes, scars, and comic accessories. */
const faceFront = (p: Pen, cx: number, cy: number, W: number, expr: Expr, facing: number, look: number, lid: number, brim: boolean,
  skin: string, moustache?: string, stout = false, extra: FaceExtra = {}) => {
  const u = W / 100, F = resolveFaceSpec(expr, extra.faceStyle), fx = cx + 7 * u * facing;
  const brush = extra.brushStroke ?? (extra.faceStyle === "painterly");
  const baseEye = extra.eyeOverride;
  const effEye0 = baseEye || F.eye[0];
  const wideEye = effEye0 === "shock" || effEye0 === "wide" || effEye0 === "pinpoint" || effEye0 === "smugLid" || effEye0 === "angryLid" || effEye0 === "cringeLid" || effEye0 === "starry"
    || effEye0 === "blank" || effEye0 === "crimsonRing" || effEye0 === "cuteBig";
  const ex = (wideEye ? 12.6 : 13) * u, ey = cy;
  const lookY = extra.lookY ?? 0, pupilScale = extra.pupilScale ?? 1;
  const winkSide = extra.wink === -1 || extra.wink === 1 ? extra.wink : 0;
  const scar = resolveScar(extra.scar);

  if (extra.stubble) drawStubble(p, cx + 8 * u * facing, cy, u, extra.stubble);

  for (const side of [-1, 1]) {
    if (extra.hideEye === side) continue;
    const x = fx + side * ex;
    if (scar && scar.type === "eyeSlash" && scar.side === side) {
      drawEyeSlash(p, x, ey, u, side, scar.open, scar.glow);
      continue;
    }
    const rawKind = baseEye || F.eye[(facing ? side === facing : side > 0) ? 1 : 0];
    const kind = winkSide === side ? "dash" : eyeKind(rawKind, lid);
    const glowForSide = (extra.eyeGlow ?? 0) > 0.01 && (!extra.eyeGlowSide || extra.eyeGlowSide === side) ? (extra.eyeGlow ?? 0) : 0;
    eye(p, kind, x, ey, u, side, look, skin, lookY, pupilScale, brush, glowForSide);
    const sideBase = (side < 0 ? F.browL : F.browR) || F.brow;
    const [dI, dO] = resolveBrow(sideBase, side < 0 ? extra.browL : extra.browR);
    const by = ey - (brim ? 18 : 21) * u;
    if (kind === "shock" || kind === "shockHalf") p.arc(x, by - 6 * u, 9 * u, 3 * u, 200, 340, 4 * u);
    else if (brush) lente(p, [x - side * 9.0 * u, by + dI * u], [x, by + (dI + dO) * 0.5 * u - 1.4 * u], [x + side * 9.0 * u, by + dO * u], 2.5 * u);
    else taper(p, [x - side * 8.8 * u, by + dI * u], [x + side * 8.8 * u, by + dO * u], 5.4 * u, 2.8 * u);
    if (scar && scar.type === "cheekScar" && scar.side === side) drawCheekScar(p, x, ey, u, side);
  }

  if (scar && scar.type === "stitchBridge") drawStitchBridge(p, fx, ey, ex, u);
  if (extra.foreheadStrands) {
    const strandCol = typeof extra.foreheadStrands === "string" ? extra.foreheadStrands : (extra.hairColor || "#3a2d28");
    drawForeheadStrands(p, fx, ey, u, strandCol);
  }

  const mBaseX = cx + 8 * u * facing;
  const mx = mBaseX + (extra.mouthOffsetX ?? 0) * u;
  const my = cy + 20 * u + (extra.mouthOffsetY ?? 0) * u;
  const mTilt = extra.mouthTilt ?? 0;

  const drawMouthBlock = () => {
    if (!extra.viseme || !drawVisemeMouth(p, extra.viseme, mx, my, u, 1, extra.goldTooth)) {
      mouth(p, F.mouth, mx, my, u, 1, extra.mouthOpen ?? 0, extra.goldTooth);
    }
    if ((extra.tongue ?? 0) > 0.05) {
      const ts = clamp(extra.tongue!, 0, 1);
      const tx = mx + 6.5 * u, ty = my + 2.6 * u;
      p.ell(tx, ty, 3.8 * u * ts, 4.8 * u * ts, TONGUE, 2.2 * u, 0, 360, -18);
      p.stroke([[tx - 0.8 * u * ts, ty - 2.0 * u * ts], [tx + 0.6 * u * ts, ty + 2.4 * u * ts]], 1.2 * u, MOUTH);
    }
    if (extra.bubblegum) drawBubblegum(p, mx, my, u, extra.bubblegum);
  };

  if (Math.abs(mTilt) > 1e-4) {
    const g = p.g, [px, py] = p.P(mx, my);
    g.save(); g.translate(px, py); g.rotate(mTilt); g.translate(-px, -py);
    drawMouthBlock();
    g.restore();
  } else {
    drawMouthBlock();
  }

  if (extra.goatee) drawGoatee(p, mBaseX, my, u, extra.goatee);
  if (moustache) {
    const mStyle = extra.moustacheStyle || "classic";
    if (mStyle === "walrus") drawWalrusMoustache(p, mBaseX, cy + 16.5 * u, u, moustache);
    else if (mStyle === "handlebar") drawHandlebar(p, mBaseX, cy + 16.0 * u, u, 0.56, moustache, 2.2 * u);
    else for (const s of [-1, 1])
      taper(p, [mBaseX + s * 1.5 * u, cy + 12.5 * u], [mBaseX + s * (stout ? 19 : 15) * u, cy + (stout ? 10.5 : 15) * u], stout ? 5.5 * u : 4.5 * u, 1.6 * u, moustache);
  }
  if (extra.eyepatch) drawEyepatch(p, fx, ey, ex, u, extra.eyepatch);
  if (extra.glasses) drawGlasses(p, fx, ey, ex, u, extra.glasses);
  if (extra.cigar) drawCigar(p, mx, my, cy, u, extra.cigar);
  const sweatN = extra.sweat ?? F.sweat ?? (expr === "nervous" ? 1 : 0);
  if (sweatN > 0) drawSweatDrops(p, cx, cy, u, sweatN, facing);
};

/** profile face (facing screen-right): one eye, brow, nose tick, mouth near the front edge; no skin bump nose, no ear */
const faceSide = (p: Pen, hx: number, hy: number, W: number, expr: Expr, lid: number, brim: boolean, skin: string, moustache?: string, stout = false) => {
  const u = W / 100, F = resolveFaceSpec(expr, "classic"), ex = hx + 27 * u, ey = hy;
  const kind = eyeKind(F.eye[1], lid);
  eye(p, kind, ex, ey, u, 1, 0.6, skin);
  const by = ey - (brim ? 17 : 20) * u, [dI, dO] = F.brow;
  if (kind === "shock" || kind === "shockHalf") p.arc(ex, by - 6 * u, 9 * u, 3 * u, 200, 340, 4 * u);
  else taper(p, [ex + 8 * u, by + dI * u], [ex - 7 * u, by - u + dO * u], 5 * u, 2.5 * u);
  p.stroke([[hx + 44 * u, hy + 4 * u], [hx + 47.5 * u, hy + 9 * u], [hx + 43 * u, hy + 10 * u]], 3 * u);
  mouth(p, F.mouth, hx + 33 * u, hy + 21 * u, u, 0.62);
  if (moustache) taper(p, [hx + 41 * u, hy + 13.5 * u], [hx + 25 * u, hy + (stout ? 11.5 : 16) * u], stout ? 5.5 * u : 4.5 * u, 1.6 * u, moustache);
  if (expr === "nervous") p.ell(hx - 30 * u, hy - 24 * u, 3 * u, 5 * u, "#9fd4ff", 2 * u);
};

// ---------------- hats & hair ----------------
const BONNET = "#e9cf8f", BONNET_BRIM = "#d6b46a", WHITE_HAIR = "#e6e8ec";
const isHairHat = (hat?: string | null) => hat === "hair" || (typeof hat === "string" && hat.startsWith("hair_"));
const hairColor = (o: Outfit) => o.hair ?? (o.hat === "hair_balding_white" ? WHITE_HAIR : "#3a3538");
const hairShade = (o: Outfit, col: string) => mul(col, o.hat === "hair_balding_white" ? [0.80, 0.82, 0.88] : SH_FELT);

/** parts of a hat or long hair that sit behind the head (bonnet, long hair, ponytail, mullet, curly halo) */
const hatBehind = (p: Pen, o: Outfit, H: Blob, cx: number, hc: number, light: number, thick: number, ow: number, side: boolean) => {
  const u = (2 * H.a) / 100, col = hairColor(o), sh = hairShade(o, col);
  if (o.hat === "bonnet") {
    const bb = blobPts(cx - (side ? 12 : 0) * (H.a / 50), hc - 0.07 * 2 * H.b, { ...H, a: H.a * 1.17, b: H.b * 1.13, asym: 0, egg: 0.04, seed: H.seed + 3 });
    p.shadedFill(bb, BONNET, mul(BONNET, SH_CLOTH), light, H.a * 1.17);
    p.inkRing(bb, ow * 0.85, thick);
  } else if (o.hat === "hair_long") {
    const pts: P2[] = side
      ? [
        [cx - H.a * 1.06, hc - H.b * 0.45], [cx - H.a * 1.20, hc + H.b * 0.45],
        [cx - H.a * 1.12, hc + H.b * 1.18], [cx - H.a * 0.68, hc + H.b * 1.32],
        [cx - H.a * 0.16, hc + H.b * 1.24], [cx + H.a * 0.24, hc + H.b * 0.85],
        [cx + H.a * 0.32, hc - H.b * 0.48],
      ]
      : [
        [cx - H.a * 1.08, hc - H.b * 0.48], [cx - H.a * 1.22, hc + H.b * 0.35],
        [cx - H.a * 1.18, hc + H.b * 1.06], [cx - H.a * 0.92, hc + H.b * 1.28],
        [cx - H.a * 0.45, hc + H.b * 1.34], [cx + H.a * 0.45, hc + H.b * 1.34],
        [cx + H.a * 0.92, hc + H.b * 1.28], [cx + H.a * 1.18, hc + H.b * 1.06],
        [cx + H.a * 1.22, hc + H.b * 0.35], [cx + H.a * 1.08, hc - H.b * 0.48],
      ];
    p.shadedFill(pts, col, sh, light, H.a * 1.2, 0.35);
    p.poly(pts, null, ow);
  } else if (o.hat === "hair_mullet") {
    // Flared back nape tail peeking past the neck/shoulders
    const pts: P2[] = side
      ? [
        [cx - H.a * 0.72, hc - H.b * 0.25], [cx - H.a * 1.22, hc + H.b * 0.45],
        [cx - H.a * 1.38, hc + H.b * 1.32], [cx - H.a * 0.62, hc + H.b * 1.42],
        [cx - H.a * 0.22, hc + H.b * 1.05], [cx - H.a * 0.15, hc - H.b * 0.15],
      ]
      : [
        [cx - H.a * 0.96, hc + H.b * 0.05], [cx - H.a * 1.28, hc + H.b * 1.26],
        [cx - H.a * 0.78, hc + H.b * 1.38], [cx - H.a * 0.35, hc + H.b * 1.24],
        [cx, hc + H.b * 1.42], [cx + H.a * 0.35, hc + H.b * 1.24],
        [cx + H.a * 0.78, hc + H.b * 1.38], [cx + H.a * 1.28, hc + H.b * 1.26],
        [cx + H.a * 0.96, hc + H.b * 0.05],
      ];
    p.shadedFill(pts, col, sh, light, H.a * 1.2, 0.35);
    p.poly(pts, null, ow);
  } else if (o.hat === "hair_ponytail") {
    const tie = o.hatBand ?? "#d94c54";
    if (side) {
      const tail: P2[] = [
        [cx - H.a * 0.88, hc - H.b * 0.22], [cx - H.a * 1.42, hc - H.b * 0.34],
        [cx - H.a * 1.56, hc + H.b * 0.42], [cx - H.a * 1.32, hc + H.b * 1.15],
        [cx - H.a * 1.02, hc + H.b * 0.82], [cx - H.a * 1.08, hc + H.b * 0.10],
      ];
      p.shadedFill(tail, col, sh, light, H.a * 0.9, 0.35);
      p.poly(tail, null, ow);
      p.ell(cx - H.a * 0.96, hc - H.b * 0.20, 7 * u, 11 * u, tie, ow * 0.65);
    } else {
      const tail: P2[] = [
        [cx + H.a * 0.68, hc - H.b * 0.24], [cx + H.a * 1.26, hc - H.b * 0.04],
        [cx + H.a * 1.38, hc + H.b * 0.88], [cx + H.a * 1.04, hc + H.b * 1.16],
        [cx + H.a * 0.84, hc + H.b * 0.56],
      ];
      p.shadedFill(tail, col, sh, light, H.a * 0.8, 0.35);
      p.poly(tail, null, ow);
      p.ell(cx + H.a * 0.84, hc - H.b * 0.18, 8 * u, 10 * u, tie, ow * 0.65);
    }
  } else if (o.hat === "hair_curly") {
    for (const [dx, dy, r] of [[-0.95, -0.30, 0.36], [0.95, -0.30, 0.36], [-0.98, 0.12, 0.34], [0.98, 0.12, 0.34]]) {
      if (side && dx > 0) continue;
      p.ell(cx + dx * H.a, hc + dy * H.b, r * H.a, r * H.b, col, ow);
    }
  }
};

const hatOn = (p: Pen, o: Outfit, hp: P2[], H: Blob, cx: number, hc: number, light: number, seed: number, facing: number, side: boolean) => {
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, crown = hc - H.b, ow = 0.85 * 5 * u;
  const a = H.rot + rad(4 * (rnd(seed, 20) - 0.5)); // tilt with the head, +-2 deg extra
  const R = (pts: P2[]) => rotPts(pts, a, cx, hc);
  const sag = (yb: number, wb: number): P2[] => {
    const base: P2[] = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; base.push([cx + wb * (2 * t - 1), yb + 3 * u * (1 - (2 * t - 1) ** 2)]); }
    return base;
  };
  if (o.hat === "shako" || o.hat === "shako_tall") {
    const tall = o.hat === "shako_tall", yb = crown + 0.25 * HH, ht = (tall ? 0.66 : 0.56) * HH, wb = 46 * u, wt = 52 * u;
    const body = R([...sag(yb, wb).reverse(), [cx - wt, yb - ht], [cx + wt, yb - ht]]);
    p.shadedFill(body, "#3a3d47", "#24262d", light, wt, 0.4);
    if (tall) p.clip(body, () => p.band(R([[cx - wt - 5 * u, yb - ht + 0.07 * HH], [cx + wt + 5 * u, yb - ht + 0.07 * HH]]), "#e8c45a", 0.06 * HH, 1.5 * u));
    p.poly(body, null, ow);
    const deg = (a * 180) / Math.PI;
    if (side) {
      p.poly(R([[cx + 36 * u, yb - 1 * u], [cx + 60 * u, yb + 8 * u], [cx + 34 * u, yb + 6 * u]]), "#16171b", 2.5 * u);
      const [tx, ty] = R([[cx + 24 * u, yb - ht - 6 * u]])[0];
      p.ell(tx, ty, 7 * u, 7 * u, "#2b7a4b", 2.5 * u);
    } else {
      const [px, py] = R([[cx + 3 * u * facing, yb + 3 * u]])[0];
      p.ell(px, py, 34 * u, 0.045 * HH, "#16171b", 2.5 * u, 0, 180, deg); // peak
      const [bx, by] = R([[cx, yb - 0.45 * ht]])[0];
      p.ell(bx, by, 7 * u, 6 * u, tall ? "#e8c45a" : "#c9ccd2", 2 * u, 0, 360, deg); // badge plate
      p.arc(bx, by, 3.5 * u, 2.8 * u, 200, 500, 1.6 * u);
      const [tx, ty] = R([[cx, yb - ht - 6 * u]])[0];
      p.ell(tx, ty, 7 * u, 7 * u, "#2b7a4b", 2.5 * u); // green tuft
    }
  } else if (o.hat === "cap" || o.hat === "hair") {
    const cut = crown + (o.hat === "cap" ? 0.3 : 0.42) * HH;
    const keep = (x: number, y: number) => y < cut || (side && o.hat === "hair" && x < cx - 6 * u && y < hc + 0.42 * H.b);
    // start the arc at the first kept point after a dropped one, so the kept run is contiguous and the cut closes it
    const n = hp.length, startIdx = Math.max(0, hp.findIndex(([x, y], i) => keep(x, y) && !keep(hp[(i + n - 1) % n][0], hp[(i + n - 1) % n][1])));
    const arc = [...hp.slice(startIdx), ...hp.slice(0, startIdx)].filter(([x, y]) => keep(x, y))
      .map(([x, y]) => [cx + (x - cx) * 1.03, hc + (y - hc) * 1.03] as P2);
    if (arc.length < 3) return;
    if (o.hat === "hair") {
      // Flush RicksClips-style parted hairline with soft curved sideburns & hand-drawn strand lines
      const [x0, y0] = arc[arc.length - 1], [x1, y1] = arc[0];
      const xm = (x0 + x1) * 0.5, ym = (y0 + y1) * 0.5;
      if (!side) {
        arc.push([x0 + (xm - x0) * 0.45, y0 + 2 * u], [xm, ym - 10 * u], [x1 + (xm - x1) * 0.45, y1 + 2 * u]);
      } else {
        for (let i = 1; i < 6; i++) arc.push([x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6 + (i % 2 ? 4 * u : 0)]);
      }
    }
    const col = o.hat === "cap" ? (o.cap ?? "#c0353a") : hairColor(o);
    p.shadedFill(arc, col, mul(col, SH_FELT), light, H.a, 0.35);
    p.poly(arc, null, ow);
    if (o.hat === "hair") {
      const sc = mix(col, INK, 0.5);
      if (side) {
        p.stroke([[cx - 10 * u, cut - 26 * u], [cx - 2 * u, cut - 10 * u]], 1.8 * u, sc);
      } else {
        p.stroke([[cx - 3 * u, cut - 18 * u], [cx - 26 * u, cut - 6 * u]], 2.0 * u, sc);
        p.stroke([[cx + 3 * u, cut - 18 * u], [cx + 26 * u, cut - 6 * u]], 2.0 * u, sc);
      }
    }
    if (o.hat === "cap") {
      const deg = (a * 180) / Math.PI;
      if (side) p.poly(R([[cx + 40 * u, cut - 2 * u], [cx + 74 * u, cut + 4 * u], [cx + 40 * u, cut + 6 * u]]), shade(col, 0.8), ow);
      else {
        const s = facing || (rnd(seed, 21) < 0.5 ? -1 : 1), [px, py] = R([[cx + s * 4 * u, cut + 1.5 * u]])[0];
        p.ell(px, py, 32 * u, 0.06 * HH, shade(col, 0.8), ow, 0, 180, deg);
      }
    }
  } else if (o.hat === "tophat") {
    const yb = crown + 0.22 * HH, ht = 0.8 * HH, wb = 0.31 * W, wt = 0.33 * W, col = "#2e2a36";
    const body = R([...sag(yb, wb).reverse(), [cx - wt, yb - ht], [cx + wt, yb - ht]]);
    p.shadedFill(body, col, mul(col, SH_FELT), light, wt, 0.4);
    p.clip(body, () => p.band(R([[cx - wt - 4 * u, yb - 0.13 * HH], [cx + wt + 4 * u, yb - 0.13 * HH]]), shade(o.jacket, 0.9), 0.14 * HH, 0.8 * u));
    p.poly(body, null, ow);
    const [bx, by] = R([[cx, yb + 1 * u]])[0];
    p.ell(bx, by, 0.45 * W, 0.05 * HH, "#1d1b22", ow, 0, 360, (a * 180) / Math.PI);
  } else if (o.hat === "bonnet") {
    const [bx, by] = R([[cx + (side ? 6 * u : 0), crown + 0.16 * HH]])[0];
    p.arc(bx, by, 0.5 * W, 0.2 * HH, 200, 340, 7 * u, BONNET_BRIM);
    p.arc(bx, by, 0.5 * W + 3.5 * u, 0.2 * HH + 3.5 * u, 200, 340, 1.2 * u);
    const cy = hc + H.b * 0.98;
    p.stroke([[cx - 14 * u, cy - 4 * u], [cx, cy + 2 * u], [cx + 14 * u, cy - 4 * u]], 2 * u, BONNET_BRIM);
  } else if (o.hat === "fedora") {
    const thick = thickAngle(light), topY = hc - H.b * 0.56;
    const col = o.hatCol ?? "#252933", band = o.hatBand ?? "#a8242e";
    const crownPts = R([
      [cx - H.a * 0.82, topY + 6 * u], [cx - H.a * 0.66, topY - H.b * 0.56],
      [cx - H.a * 0.14, topY - H.b * 0.44], [cx + H.a * 0.28, topY - H.b * 0.58],
      [cx + H.a * 0.72, topY - H.b * 0.48], [cx + H.a * 0.84, topY + 6 * u],
    ]);
    p.shadedFill(crownPts, col, mul(col, [0.68, 0.7, 0.78]), light, H.a * 0.8, 0.35);
    p.inkRing(crownPts, ow, thick);
    p.band(R([[cx - H.a * 0.79, topY - 4 * u], [cx + H.a * 0.8, topY - 4 * u]]), band, 12 * u, 1.8 * u);
    const brim = R(ellPts(cx, topY + 8 * u, H.a * 1.28, 12 * u, 0, 360, -2, 32));
    p.shadedFill(brim, col, mul(col, [0.62, 0.64, 0.72]), light, H.a * 1.2, 0.3);
    p.inkRing(brim, ow, thick);
  } else if (o.hat === "bowler") {
    const thick = thickAngle(light), topY = hc - H.b * 0.56;
    const col = o.hatCol ?? "#2f2622", band = o.hatBand ?? "#8c6d42";
    const bp = R(ellPts(cx, topY + 4 * u, H.a * 0.88, H.b * 0.62, 180, 360, 0, 36));
    p.shadedFill(bp, col, mul(col, [0.65, 0.66, 0.74]), light, H.a * 0.8, 0.4);
    p.clip(bp, () => p.stroke(R(ellPts(cx - 18 * u, topY - 0.32 * H.b, 0.24 * H.a, 0.16 * H.b, 200, 300, 0, 14)), 4 * u, "#ffffff44"));
    p.inkRing(bp, ow, thick);
    p.band(R([[cx - H.a * 0.86, topY - 2 * u], [cx + H.a * 0.86, topY - 2 * u]]), band, 9 * u, 1.6 * u);
    const brim = R(ellPts(cx, topY + 6 * u, H.a * 1.18, 10 * u, 0, 360, 0, 28));
    p.shadedFill(brim, col, mul(col, [0.6, 0.6, 0.68]), light, H.a, 0.25);
    p.inkRing(brim, ow * 0.95, thick);
  } else if (o.hat === "flatcap") {
    const thick = thickAngle(light), topY = hc - H.b * 0.56;
    const col = o.hatCol ?? "#635141";
    const cp = R(ellPts(cx + 8 * u, topY - 4 * u, H.a * 1.05, H.b * 0.42, 175, 365, -4, 30));
    p.shadedFill(cp, col, mul(col, [0.66, 0.66, 0.72]), light, H.a, 0.35);
    p.inkRing(cp, ow, thick);
    p.band(R([[cx - H.a * 0.85, topY + 6 * u], [cx + H.a * 1.15, topY + 2 * u]]), mul(col, [0.75, 0.75, 0.75]), 11 * u, 2 * u);
  } else if (o.hat === "beret") {
    const thick = thickAngle(light), topY = hc - H.b * 0.56;
    const col = o.hatCol ?? "#2b303a";
    const cp = R(ellPts(cx - 10 * u, topY - 8 * u, H.a * 1.08, H.b * 0.4, 0, 360, -9, 32));
    p.shadedFill(cp, col, mul(col, [0.65, 0.65, 0.72]), light, H.a, 0.35);
    p.inkRing(cp, ow * 0.95, thick);
    const [dx, dy] = R([[cx - 10 * u, topY - H.b * 0.46]])[0];
    p.dot(dx, dy, 5 * u, col);
  } else if (o.hat === "cloche") {
    const thick = thickAngle(light), topY = hc - H.b * 0.56;
    const col = o.hatCol ?? "#7d2d3d", band = o.hatBand ?? "#f2d89b";
    const cp = R(ellPts(cx, topY + 18 * u, H.a * 1.12, H.b * 0.8, 175, 365, 0, 36));
    p.shadedFill(cp, col, mul(col, [0.65, 0.65, 0.72]), light, H.a, 0.35);
    p.inkRing(cp, ow, thick);
    p.band(R([[cx - H.a * 1.08, topY + 8 * u], [cx + H.a * 1.08, topY + 8 * u]]), band, 9 * u, 1.5 * u);
  } else if (isHairHat(o.hat) && o.hat !== "hair") {
    const col = hairColor(o), sh = hairShade(o, col);
    const scalpArc = (cutFrac: number, backDrop = 0.0): P2[] => {
      const cut = crown + cutFrac * HH;
      const keep = (x: number, y: number) => y < cut || (side && backDrop > 0 && x < cx - 6 * u && y < hc + backDrop * H.b);
      const n = hp.length, startIdx = Math.max(0, hp.findIndex(([x, y], i) => keep(x, y) && !keep(hp[(i + n - 1) % n][0], hp[(i + n - 1) % n][1])));
      return [...hp.slice(startIdx), ...hp.slice(0, startIdx)]
        .filter(([x, y]) => keep(x, y))
        .map(([x, y]) => [cx + (x - cx) * 1.04, hc + (y - hc) * 1.04] as P2);
    };
    if (o.hat === "hair_bowl") {
      const arc = scalpArc(0.40, 0.25);
      if (arc.length >= 3) { p.shadedFill(arc, col, sh, light, H.a, 0.35); p.poly(arc, null, ow); }
    } else if (o.hat === "hair_bun") {
      const [bx, by] = R([[cx - (side ? 10 * u : 0), crown - 0.14 * HH]])[0];
      p.ell(bx, by, 0.24 * W, 0.21 * HH, col, ow);
      p.ell(bx, by + 0.15 * HH, 0.14 * W, 0.05 * HH, o.hatBand ?? "#c94a52", ow * 0.6);
      const arc = scalpArc(0.32, 0.35);
      if (arc.length >= 3) { p.shadedFill(arc, col, sh, light, H.a, 0.35); p.poly(arc, null, ow); }
    } else if (o.hat === "hair_long" || o.hat === "hair_ponytail") {
      const arc = scalpArc(0.35, 0.40);
      if (arc.length >= 3) { p.shadedFill(arc, col, sh, light, H.a, 0.35); p.poly(arc, null, ow); }
    } else if (o.hat === "hair_spiky") {
      const cut = crown + 0.34 * HH;
      const pts = R([
        [cx - H.a * 1.02, cut], [cx - H.a * 0.96, crown + 0.05 * HH],
        [cx - H.a * 1.06, crown - 0.24 * HH], [cx - H.a * 0.52, crown - 0.04 * HH],
        [cx - H.a * 0.42, crown - 0.40 * HH], [cx - H.a * 0.04, crown - 0.08 * HH],
        [cx + H.a * 0.12, crown - 0.44 * HH], [cx + H.a * 0.42, crown - 0.06 * HH],
        [cx + H.a * 0.78, crown - 0.32 * HH], [cx + H.a * 0.96, crown + 0.04 * HH],
        [cx + H.a * 1.02, cut],
      ]);
      p.shadedFill(pts, col, sh, light, H.a, 0.35);
      p.poly(pts, null, ow);
    } else if (o.hat === "hair_curly") {
      const puffs: [number, number, number][] = [
        [-0.80, -0.68, 0.34], [-0.40, -0.94, 0.38], [0.02, -1.04, 0.40],
        [0.44, -0.92, 0.38], [0.82, -0.66, 0.34], [-0.52, -0.62, 0.30], [0.52, -0.62, 0.30], [0.0, -0.66, 0.30],
      ];
      for (const [px, py, pr] of puffs) {
        const [x, y] = R([[cx + px * H.a, hc + py * H.b]])[0];
        p.ell(x, y, pr * H.a, pr * H.b, col, ow);
      }
    } else if (o.hat === "hair_sidepart") {
      const arc = scalpArc(0.32, 0.34);
      if (arc.length >= 3) { p.shadedFill(arc, col, sh, light, H.a, 0.35); p.poly(arc, null, ow); }
      const s = side ? 1 : (facing || 1);
      const [wx, wy] = R([[cx - s * 0.18 * H.a, crown + 0.14 * HH]])[0];
      p.ell(wx, wy, 0.56 * H.a, 0.20 * HH, col, ow * 0.85, 0, 360, s * -8);
      p.stroke(R([[cx + s * 0.34 * H.a, crown + 0.04 * HH], [cx + s * 0.28 * H.a, crown + 0.28 * HH]]), 2.4 * u);
    } else if (o.hat === "hair_balding" || o.hat === "hair_balding_white") {
      const k = o.hat === "hair_balding_white" ? 1.15 : 1.0;
      const tufts: [number, number][] = side
        ? [[-0.92, -0.10], [-0.98, 0.12], [-0.74, 0.16], [-0.46, 0.02]]
        : [[-0.98, -0.08], [-1.02, 0.12], [0.98, -0.08], [1.02, 0.12]];
      for (const [tx, ty] of tufts) {
        const [x, y] = R([[cx + tx * H.a, hc + ty * H.b]])[0];
        p.ell(x, y, 0.22 * k * H.a, 0.24 * k * H.b, col, ow * 0.85);
      }
    } else if (o.hat === "hair_mullet") {
      const arc = scalpArc(0.34, 0.45);
      if (arc.length >= 3) { p.shadedFill(arc, col, sh, light, H.a, 0.35); p.poly(arc, null, ow); }
      for (const [tx, ty] of [[-0.36, -0.82], [0.02, -0.90], [0.38, -0.80]]) {
        const [x, y] = R([[cx + tx * H.a, hc + ty * H.b]])[0];
        p.ell(x, y, 0.24 * H.a, 0.16 * H.b, col, ow * 0.8);
      }
    }
  }
};

// ---------------- bodies ----------------
export type Arms = [P2[], P2[]];
/** held prop; for the hammer the number is the strike 0 (raised) .. 1 (struck) */
export type Prop = null | "icecream" | "shako" | ["hammer", number];

const BUILD: Record<Build, { a: number; torso: number; legs: number; tw: number }> = {
  adult: { a: 118, torso: 1.1, legs: 1.4, tw: 0.8 },
  stout: { a: 118, torso: 1.15, legs: 1.32, tw: 0.92 },
  kid: { a: 112, torso: 0.85, legs: 1.0, tw: 0.72 },
};

export type FrontOpts = {
  phase?: number; expr?: Expr; mode?: "march" | "stroll" | "stand" | "sit" | "fall"; look?: number; blink?: boolean | number; lift?: number;
  prop?: Prop; tilt?: number; headTilt?: number; wave?: number; noArms?: boolean;
  /** canvas angle the key light comes FROM (painted crescent + thick outline side) */
  light?: number; facing?: -1 | 0 | 1; seed?: number;
  /** independent left/right arm poses (opt-in; omit both to keep original mode/prop arms) */
  L?: ArmPose; R?: ArmPose;
  /** double-stroke outlined arms with skin-coloured hands and fingers */
  skinHands?: boolean;
  /** additive vertical idle bob in HH units (matches motion.ts idle().bob) */
  bob?: number;
  /** 0..1 rosy blush for embarrassment/flustered beats */
  blush?: number;
  /** 0..1+ animated fake handlebar moustache scale (supports M.back overshoot) */
  fakeStache?: number;
  /** phase for temple cuckoo swirl and lift (0..1) for reach pose */
  swirl?: number; reachLift?: number;
};

export type FaceOnlyOpts = {
  expr?: Expr; facing?: number; look?: number; lookY?: number; pupilScale?: number; mouthOpen?: number;
  browL?: BrowSpec; browR?: BrowSpec; sweat?: number; faceStyle?: "classic" | "expressive" | "painterly";
  blink?: boolean | number; brim?: boolean;
  skin?: string; moustache?: string; brows?: string; blush?: number; fakeStache?: number; stout?: boolean;
  viseme?: string | null; wink?: -1 | 0 | 1;
  glasses?: GlassesOpt; eyepatch?: EyepatchOpt; tongue?: number; cigar?: CigarOpt;
  eyeOverride?: EyeK; eyeGlow?: number; eyeGlowSide?: -1 | 1; brushStroke?: boolean;
  scar?: ScarOpt; hideEye?: -1 | 1; stubble?: number | string; goatee?: string;
  goldTooth?: GoldToothOpt; bubblegum?: BubblegumOpt;
  mouthTilt?: number; mouthOffsetX?: number; mouthOffsetY?: number;
  moustacheStyle?: MoustacheStyle; foreheadStrands?: boolean | string; hairColor?: string;
};

/** Ready-to-use dramatic / comedic face presets (preserves the 31 base FACE presets untouched). */
export const FACE_COMBOS: Record<string, FaceOnlyOpts> = {
  terrorBlank: { expr: "shock", eyeOverride: "blank", sweat: 2, browL: [-7, -5], browR: [-7, -5] },
  glareRed: { expr: "furious", eyeOverride: "crimsonRing", eyeGlow: 0.85, brushStroke: true },
  puppyBeg: { expr: "sad", eyeOverride: "cuteBig", lookY: -0.25, browL: [-6, 4], browR: [-6, 4] },
  smugGoldTooth: { expr: "grin", faceStyle: "expressive", goldTooth: { side: 1, sparkle: 0.9 }, browL: [-4, -2], browR: [2, -3] },
  focusedTongue: { expr: "determined", tongue: 0.85, look: 0.4, browL: [4, -3], browR: [4, -3] },
  bubblegumBored: { expr: "neutral", faceStyle: "classic", bubblegum: { r: 0.85, color: "#F48FB1" }, browL: [1, 0], browR: [1, 0] },
  officerDuck: { expr: "stern", moustacheStyle: "walrus", mouthOffsetY: 5.5, brushStroke: true },
};

/** Reusable 2D face renderer (31 FACE expressions + 9 visemes + sclera/anime eyes + scars + comic accessories) for 3D bean-head textures. */
export const drawFace = (p: Pen, cx: number, cy: number, W: number, opts: FaceOnlyOpts = {}) => {
  const u = W / 100, facing = opts.facing ?? 0;
  const skin = opts.skin ?? SKIN;
  const expr: Expr = opts.expr && FACE[opts.expr] ? opts.expr : "neutral";
  if ((opts.blush ?? 0) > 0.05) {
    const g = p.g; g.save(); g.globalAlpha = Math.min(0.85, opts.blush!);
    for (const s of [-1, 1]) p.ell(cx + s * 30 * u, cy + 12 * u, 16 * u, 9 * u, "#d92f32", 0);
    g.restore();
  }
  faceFront(p, cx, cy, W, expr, facing, opts.look ?? 0, lidOf(opts.blink), !!opts.brim, skin, opts.moustache, !!opts.stout, {
    lookY: opts.lookY,
    pupilScale: opts.pupilScale,
    mouthOpen: opts.mouthOpen,
    browL: opts.browL,
    browR: opts.browR,
    sweat: opts.sweat,
    faceStyle: opts.faceStyle,
    viseme: opts.viseme,
    wink: opts.wink,
    glasses: opts.glasses,
    eyepatch: opts.eyepatch,
    tongue: opts.tongue,
    cigar: opts.cigar,
    eyeOverride: opts.eyeOverride,
    eyeGlow: opts.eyeGlow,
    eyeGlowSide: opts.eyeGlowSide,
    brushStroke: opts.brushStroke,
    scar: opts.scar,
    hideEye: opts.hideEye,
    stubble: opts.stubble,
    goatee: opts.goatee,
    goldTooth: opts.goldTooth,
    bubblegum: opts.bubblegum,
    mouthTilt: opts.mouthTilt,
    mouthOffsetX: opts.mouthOffsetX,
    mouthOffsetY: opts.mouthOffsetY,
    moustacheStyle: opts.moustacheStyle,
    foreheadStrands: opts.foreheadStrands,
    hairColor: opts.hairColor,
  });
  if (opts.brows) for (const s of [-1, 1]) p.ell(cx + 7 * u * facing + s * 14 * u, cy - 20 * u, 11 * u, 5 * u, opts.brows, 2 * u);
  if ((opts.fakeStache ?? 0) > 0.02) drawHandlebar(p, cx + 6 * u * facing, cy + 17 * u, u, opts.fakeStache!, "#1b1615", 2.8 * u);
};

const footStroke = (p: Pen, a: P2, b: P2, w: number, col: string) => {
  if (col !== INK) p.stroke([a, b], w + 3, INK);
  p.stroke([a, b], w, col);
};

export const bodyFront = (p: Pen, o: Outfit, opts: FrontOpts) => {
  const {
    phase = 0, expr = "neutral", mode = "march", look = 0, blink = false, lift = 60, prop = null, tilt = 0, headTilt = 0,
    wave, noArms = false, light = DEF_LIGHT, facing = 0, seed = 1,
    L, R, skinHands = false, bob: extraBob = 0, blush = 0, fakeStache = 0, swirl = 0, reachLift = 0,
  } = opts;
  const Bd = BUILD[o.build ?? "adult"], baseSkin = o.skin ?? SKIN, two = Math.PI * 2, lid = lidOf(blink);
  const skin = blush > 0.01 ? mix(baseSkin, "#e84a48", Math.min(0.68, blush * 0.68)) : baseSkin;
  const H = headBlob(seed, Bd.a, facing), W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const tall = (1 + Bd.torso + Bd.legs) * HH, sole = 975;
  // body bob 5 % (march) / 3 % (stroll) of the height, lowest at contact (phase 0 and 0.5)
  const modeBob = mode === "march" ? 0.025 * tall * Math.cos(2 * two * phase) : mode === "stroll" ? 0.015 * tall * Math.cos(2 * two * phase) : 0;
  const torsoBot = (mode === "sit" ? sole - 0.2 * HH : sole - Bd.legs * HH + modeBob) - extraBob * HH;
  const chin = torsoBot - Bd.torso * HH, hc = chin - H.b, crown = hc - H.b, hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light), ow = 5 * u;
  const legCol = mix(o.pants, INK, 0.55), armCol = mix(o.jacket, INK, skinHands ? 0.18 : 0.5), footCol = o.boots;
  const legW = 5.8 * u, footW = 7.5 * u;
  // ---- cape behind legs (when worn) ----
  p.rot = null;
  if (o.cape) {
    const cp: P2[] = [
      [300 - 0.48 * W, chin + 0.08 * HH], [300 + 0.48 * W, chin + 0.08 * HH],
      [300 + 0.62 * W, sole - 0.55 * HH], [300 + 0.2 * W, sole - 0.45 * HH],
      [300 - 0.2 * W, sole - 0.5 * HH], [300 - 0.62 * W, sole - 0.55 * HH],
    ];
    p.gradFill(cp, o.cape, mul(o.cape, [0.6, 0.6, 0.7]), light);
    p.inkRing(cp, ow * 0.8, thick);
  }
  // ---- legs + feet (not rotated) ----
  if (mode === "sit") {
    for (const side of [-1, 1]) {
      const h: P2 = [300 + side * 15 * u, hipY], k: P2 = [300 + side * 36 * u, hipY + 0.2 * HH], f: P2 = [300 + side * 44 * u, sole - 8 * u];
      p.stroke(curve(h, k, f), legW, legCol);
      footStroke(p, [f[0] - side * 2 * u, f[1]], [f[0] + side * 12 * u, f[1] - 5 * u], footW, footCol);
    }
  } else if (mode === "fall") {
    const legs: [P2, P2, P2][] = [
      [[300 - 15 * u, hipY], [300 - 46 * u, hipY + 0.5 * HH], [300 - 70 * u, hipY + 0.72 * HH]],
      [[300 + 15 * u, hipY], [300 + 50 * u, hipY + 0.45 * HH], [300 + 76 * u, hipY + 0.22 * HH]],
    ];
    legs.forEach(([h, k, f], i) => {
      p.stroke(curve(h, k, f), legW, legCol);
      footStroke(p, f, [f[0] + (i ? 14 : -14) * u, f[1] + (i ? -6 : 4) * u], footW, footCol);
    });
  } else if (o.dress) {
    for (const side of [-1, 1]) {
      const fx = 300 + side * 12 * u, fy = sole - 4 * u;
      p.stroke([[fx, sole - 0.4 * HH], [fx + side * u, fy]], legW, legCol);
      footStroke(p, [fx - side * 3 * u, fy], [fx + side * 12 * u, fy + u], footW, footCol);
    }
  } else {
    const Lh = mode === "march" ? lift * 1.25 : mode === "stroll" ? lift * 0.55 : 0;
    for (const [side, ph] of [[-1, 0], [1, 0.5]] as const) {
      const up = Math.max(0, Math.sin(two * (phase + ph))) * Lh;
      const hx = 300 + side * 15 * u, fx = 300 + side * 22 * u, fy = sole - 4 * u - up;
      const k: P2 = [(hx + fx) / 2 + side * (1.5 * u + up * 0.16), (hipY + fy) / 2 - up * 0.08];
      p.stroke(curve([hx, hipY], k, [fx, fy]), legW, legCol);
      footStroke(p, [fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u], footW, footCol);
    }
  }
  // ---- upper body: rotates about the hips (tilt + a small weight-shift sway on every step) ----
  const sway = mode === "march" ? 1.6 * Math.sin(two * phase) : mode === "stroll" ? 1.0 * Math.sin(two * phase) : 0;
  const A = tilt + sway;
  p.rot = A ? [rad(A), 300, hipY] : null;
  const dress = !!o.dress && mode !== "sit" && mode !== "fall";
  const T: Blob = { a: ((Bd.tw / 2) * W) / 1.06, b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.6, egg: o.build === "stout" ? 0.17 : 0.12,
    asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 3 * u * facing, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const sh = (side: number): P2 => [tcx + side * 0.85 * T.a, chin + 0.12 * HH];
  const hang = (side: number, fwd: number): [P2, P2, P2] => {
    const S = sh(side), ex = tcx + side * (1.12 * T.a + 4 * u);
    const hx = ex + side * 3 * u - side * 6 * u * Math.max(0, fwd) + side * 4 * u * Math.max(0, -fwd);
    return [S, [ex, S[1] + 0.48 * HH], [hx, chin + 1.04 * HH - Math.abs(fwd) * 9 * u]];
  };
  const sw = mode === "march" || mode === "stroll" ? Math.sin(two * phase) : 0;
  // rifle at the order: butt by the right hip, held by the hanging right hand, muzzle past the crown
  const R0: P2 = [300 + 47 * u, torsoBot + 0.12 * HH], R1: P2 = [300 + 64 * u, crown - 0.32 * HH];
  const rifle = !!o.rifle && (mode === "march" || mode === "stand" || mode === "stroll");
  type Arm = { pts: [P2, P2, P2]; front: boolean; finger?: boolean; two?: boolean; thumb?: boolean; swirl?: boolean };
  const poseArm = (side: number, pose: ArmPose): Arm => {
    const s = sh(side), X = (k: number) => tcx + side * (T.a * 1.08 + k * u);
    switch (pose) {
      case "point": return { pts: [s, [X(28), s[1] - 0.02 * HH], [X(64), s[1] - 0.12 * HH]], front: false, finger: true };
      case "two": return { pts: [s, [X(24), s[1] - 0.1 * HH], [X(38), s[1] - 0.45 * HH]], front: true, two: true };
      case "thumb": return { pts: [s, [X(22), s[1] + 0.14 * HH], [X(46), s[1] - 0.08 * HH]], front: true, thumb: true };
      case "up": return { pts: [s, [X(14), s[1] - 0.3 * HH], [X(22), s[1] - 0.72 * HH]], front: false };
      case "wave": return { pts: [s, [X(16), s[1] - 0.2 * HH], [X(30 + 10 * Math.sin(wave ?? 0)), s[1] - 0.62 * HH]], front: false };
      case "hip": return { pts: [s, [X(24), s[1] + 0.28 * HH], [tcx + side * T.a * 0.92, torsoBot - 0.28 * HH]], front: false };
      case "chin": return { pts: [s, [X(18), s[1] + 0.16 * HH], [300 + side * 0.26 * H.a, chin - 0.02 * HH]], front: true };
      case "cross": return { pts: [s, [X(2), s[1] + 0.36 * HH], [tcx - side * 0.44 * T.a, s[1] + 0.3 * HH]], front: true };
      case "cheek": return { pts: [s, [X(16), s[1] + 0.06 * HH], [300 + side * 0.56 * H.a, hc + 0.14 * H.b]], front: true };
      case "cover": return { pts: [s, [X(18), s[1] - 0.04 * HH], [300 + side * 0.24 * H.a, hc + 0.04 * H.b]], front: true };
      case "whisper": return { pts: [s, [X(22), s[1] + 0.08 * HH], [300 + side * 0.36 * H.a, hc + 0.18 * H.b]], front: true };
      case "slide": return { pts: [s, [X(26), s[1] + 0.22 * HH], [X(56), s[1] + 0.42 * HH]], front: true };
      case "belly": return { pts: [s, [X(8), s[1] + 0.45 * HH], [tcx + side * 0.25 * T.a, torsoBot - 0.35 * HH]], front: true };
      case "temple": return { pts: [s, [X(26), s[1] + 0.05 * HH], [300 + side * (H.a + 16 * u), hc - 0.1 * HH]], front: false, swirl: true };
      case "reach": { const lf = reachLift * 0.62 * HH; return { pts: [s, [X(42), s[1] - 0.12 * HH - lf * 0.6], [X(82), s[1] - 0.5 * HH - lf]], front: false }; }
      default: return { pts: [s, [X(4), s[1] + 0.48 * HH], [X(3), chin + 1.04 * HH]], front: false };
    }
  };
  const arms: Arm[] = [];
  if (L !== undefined || R !== undefined) {
    if (L !== "none") arms.push(poseArm(-1, L ?? "hang"));
    if (R !== "none") arms.push(poseArm(1, R ?? "hang"));
  } else if (mode === "sit") {
    for (const side of [-1, 1]) arms.push({ pts: [sh(side), [tcx + side * (1.1 * T.a + 6 * u), sh(side)[1] + 0.4 * HH], [tcx + side * (1.2 * T.a + 10 * u), torsoBot + 0.04 * HH]], front: false });
  } else if (mode === "fall") {
    for (const side of [-1, 1]) arms.push({ pts: [sh(side), [tcx + side * (1.15 * T.a + 12 * u), sh(side)[1] - 0.25 * HH], [tcx + side * (1.3 * T.a + 24 * u), sh(side)[1] - 0.68 * HH]], front: false });
  } else {
    arms.push({ pts: prop === "shako" ? hang(-1, 0) : hang(-1, -sw), front: false });
    if (rifle) {
      const G = lerp2(R0, R1, 0.1);
      arms.push({ pts: [sh(1), [tcx + 1.12 * T.a + 5 * u, sh(1)[1] + 0.45 * HH], G], front: false });
    } else if (wave !== undefined) {
      const S = sh(1);
      arms.push({ pts: [S, [tcx + 1.1 * T.a + 10 * u + 3 * u * wave, S[1] - 0.22 * HH], [tcx + 1.18 * T.a + 16 * u + 12 * u * wave, S[1] - 0.6 * HH]], front: false });
    } else if (prop === "icecream") {
      const S = sh(1);
      arms.push({ pts: [S, [tcx + 1.05 * T.a + 4 * u, S[1] + 0.45 * HH], [tcx + 0.5 * T.a, S[1] + 0.4 * HH]], front: true });
    } else if (Array.isArray(prop)) {
      const S = sh(1), k = clamp(prop[1], 0, 1);
      const E = lerp2([tcx + 1.1 * T.a + 10 * u, S[1] - 0.15 * HH], [tcx + 1.2 * T.a + 10 * u, S[1] + 0.3 * HH], k);
      const Hd = lerp2([tcx + 1.15 * T.a + 14 * u, S[1] - 0.55 * HH], [tcx + 1.45 * T.a + 22 * u, S[1] + 0.35 * HH], k);
      arms.push({ pts: [S, E, Hd], front: true });
    } else arms.push({ pts: hang(1, sw), front: false });
  }
  const drawArm = (a: Arm) => {
    const pts = curve(a.pts[0], a.pts[1], a.pts[2]);
    if (skinHands) p.stroke(pts, 6.8 * u, INK);
    p.stroke(pts, 5.2 * u, armCol);
    const [hx, hy] = a.pts[2];
    p.dot(hx, hy, (skinHands ? 5.8 : 5.5) * u, skinHands ? baseSkin : INK);
    const fCol = skinHands ? baseSkin : INK;
    if (a.finger) {
      const dx = a.pts[2][0] - a.pts[1][0], dy = a.pts[2][1] - a.pts[1][1], l = Math.hypot(dx, dy) || 1;
      if (skinHands) p.stroke([[hx, hy], [hx + (dx / l) * 15 * u, hy + (dy / l) * 15 * u]], 3.6 * u, INK);
      p.stroke([[hx, hy], [hx + (dx / l) * 15 * u, hy + (dy / l) * 15 * u]], 2.6 * u, fCol);
    }
    if (a.two) {
      for (const [dx, dy] of [[-8, -18], [8, -19]] as const) {
        const ox = dx < 0 ? -3 : 3;
        if (skinHands) p.stroke([[hx + ox * u, hy], [hx + dx * u, hy + dy * u]], 3.2 * u, INK);
        p.stroke([[hx + ox * u, hy], [hx + dx * u, hy + dy * u]], 2.1 * u, fCol);
      }
    }
    if (a.thumb) {
      const sx = Math.sign(hx - 300) || 1;
      if (skinHands) p.stroke([[hx, hy], [hx + sx * 4 * u, hy - 15 * u]], 3.2 * u, INK);
      p.stroke([[hx, hy], [hx + sx * 4 * u, hy - 15 * u]], 2.2 * u, fCol);
    }
  };
  // behind the body: rifle, sword, arms
  if (rifle) {
    p.band([R0, R1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([lerp2(R0, R1, 0.6), R1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  if (o.sword && mode !== "sit") {
    const s0: P2 = [tcx - 0.75 * T.a, torsoBot - 0.2 * HH];
    p.band([s0, [s0[0] - Math.sin(rad(25)) * 0.8 * HH, s0[1] + Math.cos(rad(25)) * 0.8 * HH]], "#c9ccd2", 3 * u, 1.2 * u, "round");
  }
  if (!noArms) for (const a of arms) if (!a.front) drawArm(a);
  // torso / dress: shaded fill -> clothing clipped to it -> thick-thin ink ring
  if (dress) {
    const D: Blob = { a: 0.5 * W * 0.98, b: 0.5 * ((sole - 0.35 * HH) - (chin - 0.2 * HH)), nTop: 2.0, nBot: 3.0, egg: 0.35, asym: 0.03 * facing, rot: 0, noise: 0.006, seed: seed + 9 };
    const dp = blobPts(300, sole - 0.35 * HH - D.b, D);
    p.gradFill(dp, o.dress!, mul(o.dress!, SH_CLOTH), light);
    p.inkRing(dp, ow, thick);
    const Sw: Blob = { a: 0.37 * W, b: 0.3 * HH, nTop: 2.2, nBot: 2.4, egg: 0.1, asym: 0, rot: 0, noise: 0.006, seed: seed + 8 };
    const sp = blobPts(300, chin + 0.12 * HH, Sw);
    p.gradFill(sp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.inkRing(sp, ow * 0.9, thick);
  } else {
    if (o.coatHem) {
      const sk: P2[] = [[tcx - 0.95 * T.a, torsoBot - 0.2 * HH], [tcx + 0.95 * T.a, torsoBot - 0.2 * HH], [tcx + 1.0 * T.a, torsoBot + 0.22 * HH], [tcx - 1.0 * T.a, torsoBot + 0.22 * HH]];
      p.gradFill(sk, o.jacket, mul(o.jacket, SH_CLOTH), light);
      p.poly(sk, null, ow * 0.8);
    }
    p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.clip(tp, () => {
      if (o.vest) p.poly([[tcx - 0.34 * T.a, chin - 0.1 * HH], [tcx + 0.34 * T.a, chin - 0.1 * HH], [tcx, torsoBot - 0.1 * HH]], o.vest, 1.5 * u);
      if (o.shirt) p.poly([[tcx - 0.24 * T.a, chin - 0.1 * HH], [tcx + 0.24 * T.a, chin - 0.1 * HH], [tcx, chin + 0.42 * HH]], o.shirt, 1.2 * u);
      if (o.tie) p.poly([[tcx - 5 * u, chin + 0.02 * HH], [tcx + 5 * u, chin + 0.02 * HH], [tcx + 7 * u, chin + 0.42 * HH], [tcx, chin + 0.54 * HH], [tcx - 7 * u, chin + 0.42 * HH]], o.tie, 1.5 * u);
      if (o.lapels) {
        const lapCol = typeof o.lapels === "string" ? o.lapels : mul(o.jacket, [0.82, 0.82, 0.88]);
        for (const s of [-1, 1]) p.poly([[tcx + s * 0.22 * T.a, chin - 0.05 * HH], [tcx + s * 0.52 * T.a, chin + 0.12 * HH], [tcx + s * 0.18 * T.a, chin + 0.5 * HH]], lapCol, 1.6 * u);
      }
      if (o.pocSq) p.poly([[tcx + 0.42 * T.a, chin + 0.34 * HH], [tcx + 0.62 * T.a, chin + 0.26 * HH], [tcx + 0.66 * T.a, chin + 0.36 * HH]], o.pocSq, 1.4 * u);
      if (o.toga) p.band([[tcx - 1.0 * T.a, chin - 0.1 * HH], [tcx + 1.1 * T.a, torsoBot - 0.1 * HH]], o.toga, 0.16 * HH, 1.6 * u);
      if (o.apron) {
        p.band([[tcx - 1.4 * T.a, torsoBot - 0.24 * HH], [tcx + 1.4 * T.a, torsoBot - 0.24 * HH]], "#5a3b2a", 0.05 * HH, 1.2 * u);
        p.poly([[tcx - 0.55 * T.a, torsoBot - 0.2 * HH], [tcx + 0.55 * T.a, torsoBot - 0.2 * HH], [tcx + 0.6 * T.a, torsoBot + 0.2 * HH], [tcx - 0.6 * T.a, torsoBot + 0.2 * HH]], o.apron, 1.6 * u);
      }
      if (o.officialSash) {
        const [c1, c2, c3] = Array.isArray(o.officialSash) ? o.officialSash : ["#1f4788", "#f4f1ea", "#c22d30"];
        p.band([[tcx - 0.92 * T.a, chin + 0.02 * HH], [tcx + 0.92 * T.a, torsoBot - 0.12 * HH]], c1, 0.14 * HH, 1.4 * u);
        p.band([[tcx - 0.92 * T.a, chin + 0.06 * HH], [tcx + 0.92 * T.a, torsoBot - 0.08 * HH]], c2, 0.05 * HH, 0);
        p.band([[tcx - 0.92 * T.a, chin + 0.1 * HH], [tcx + 0.92 * T.a, torsoBot - 0.04 * HH]], c3, 0.05 * HH, 0);
        p.ell(tcx - 0.42 * T.a, chin + 0.26 * HH, 12 * u, 12 * u, "#e8b83a", 2.2 * u);
      }
      if (o.belt) {
        for (const s of [-1, 1]) p.band([[tcx - s * 0.75 * T.a, chin - 0.05 * HH], [tcx + s * 0.8 * T.a, torsoBot - 0.1 * HH]], o.belt!, 5.5 * u, 1.8 * u);
        const xc = tcx + 0.025 * T.a, yc = chin - 0.05 * HH + (torsoBot - 0.1 * HH - (chin - 0.05 * HH)) * (0.75 / 1.55);
        p.poly([[xc - 3.5 * u, yc - 3.5 * u], [xc + 3.5 * u, yc - 3.5 * u], [xc + 3.5 * u, yc + 3.5 * u], [xc - 3.5 * u, yc + 3.5 * u]], "#d9dde0", 1.5 * u);
      }
      if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
      if (o.tie) {
        for (let i = 0; i < 3; i++) p.dot(tcx, torsoBot - (0.36 - i * 0.11) * HH, 2.5 * u, o.buttons ?? "#1d1b1e");
      } else if (!o.apron) {
        for (let i = 0; i < 4; i++) {
          const y = chin + 0.12 * HH + i * 0.2 * HH;
          if (o.sash && Math.abs(y - (torsoBot - 0.32 * HH)) < 0.08 * HH) continue;
          p.dot(tcx + 2 * u * facing, y, 2.2 * u + 0.8 * u, INK); p.dot(tcx + 2 * u * facing, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7));
        }
      }
    });
    if (o.sash) { const s = facing || 1; p.poly([[tcx + s * 0.55 * T.a, torsoBot - 0.3 * HH], [tcx + s * 0.75 * T.a, torsoBot + 0.05 * HH], [tcx + s * 0.45 * T.a, torsoBot + 0.02 * HH]], o.sash, 1.6 * u); }
    p.inkRing(tp, ow, thick);
  }
  // in front of the body: hands holding props
  if (!noArms) for (const a of arms) if (a.front) {
    drawArm(a);
    const [hx, hy] = a.pts[2];
    if (prop === "icecream") {
      p.poly([[hx - 8 * u, hy - 12 * u], [hx + 8 * u, hy - 12 * u], [hx, hy + 7 * u]], "#e0a35a", 1.8 * u);
      p.ell(hx, hy - 19 * u, 11 * u, 10 * u, "#f7c6d9", 2.2 * u);
      p.dot(hx, hy, 5.5 * u);
    } else if (Array.isArray(prop)) {
      const ang = rad(-70 + 105 * clamp(prop[1], 0, 1));
      const Rh = (pts: P2[]) => rotPts(pts, ang, hx, hy);
      p.band(Rh([[hx, hy + 12 * u], [hx, hy - 44 * u]]), "#8a5a34", 5 * u, 1.5 * u, "round");
      p.poly(Rh([[hx - 12 * u, hy - 58 * u], [hx + 20 * u, hy - 58 * u], [hx + 20 * u, hy - 42 * u], [hx - 12 * u, hy - 42 * u]]), "#7d848c", 2.2 * u);
      p.dot(hx, hy, 5.5 * u);
    }
  }
  if (prop === "shako" && arms.length > 0) { // carried by the left hand
    const [hx, hy] = arms[0].pts[2];
    p.poly([[hx - 14 * u, hy + 3 * u], [hx + 14 * u, hy + 3 * u], [hx + 16 * u, hy + 30 * u], [hx - 16 * u, hy + 30 * u]], "#3a3d47", 2.2 * u);
    p.ell(hx, hy + 31 * u, 3.5 * u, 3.5 * u, "#2b7a4b", 1.5 * u);
    p.dot(hx, hy, 5.5 * u);
  }
  const swirlArm = arms.find((a) => a.swirl);
  if (swirlArm) {
    const [hx, hy] = swirlArm.pts[2], pts: P2[] = [];
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 4 + swirl, r = (4 + i * 0.7) * u;
      pts.push([hx + Math.cos(t) * r, hy - 40 * u + Math.sin(t) * r]);
    }
    p.stroke(pts, 3 * u, WHITE); p.stroke(pts, 1.4 * u, INK);
  }
  // ---- head: rotates with the body, plus its own tilt about the chin ----
  const Ah = A + headTilt, [cpx, cpy] = rotAbout([300, chin], rad(A), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  hatBehind(p, o, H, 300, hc, light, thick, ow, false);
  const hp = blobPts(300, hc, H);
  if (o.hair && o.hat && !isHairHat(o.hat)) {
    const hb = blobPts(300, hc - 0.04 * HH, { ...H, a: H.a * 1.03, b: H.b * 1.04 });
    p.poly(hb, o.hair, 0);
  }
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  if (blush > 0.05) {
    const g = p.g; g.save(); g.globalAlpha = Math.min(0.85, blush);
    for (const s of [-1, 1]) p.ell(300 + s * 30 * u, hc + 12 * u, 16 * u, 9 * u, "#d92f32", 0);
    g.restore();
  }
  if (o.beard) {
    const bd = blobPts(300 + 6 * u * facing, hc + 0.85 * H.b, { a: 0.62 * H.a, b: 0.75 * H.b, nTop: 2.4, nBot: 1.6, egg: -0.35, asym: 0, rot: 0, noise: 0.02, seed: seed + 4 });
    p.shadedFill(bd, o.beard, mul(o.beard, [0.86, 0.86, 0.92]), light, 0.6 * H.a, 0.3);
    p.clip(bd, () => { for (let i = -3; i <= 3; i++) p.stroke([[300 + i * 9 * u, hc + 0.45 * H.b], [300 + i * 7 * u, hc + 1.35 * H.b]], 1.2 * u, "#c9c4bb"); });
    p.inkRing(bd, ow * 0.8, thick);
  }
  hatOn(p, o, hp, H, 300, hc, light, seed, facing, false);
  const brim = !!o.hat && !isHairHat(o.hat) && o.hat !== "bonnet" && o.hat !== "cap";
  faceFront(p, 300, hc, W, expr, facing, look, lid, brim, skin, o.beard ? o.beard : o.moustache, o.build === "stout");
  if (o.brows) for (const s of [-1, 1]) p.ell(300 + 7 * u * facing + s * 14 * u, hc - 20 * u, 11 * u, 5 * u, o.brows, 2 * u);
  if (o.beard && (expr === "shock" || expr === "snore")) p.ell(300 + 8 * u * facing, hc + 22 * u, 6 * u, 7 * u, MOUTH, 2 * u);
  if (fakeStache > 0.02) drawHandlebar(p, 300 + 6 * u * facing, hc + 17 * u, u, fakeStache, "#1b1615", 2.8 * u);
  p.rot = null;
};

export type SideOpts = {
  phase?: number; expr?: Expr; mode?: "march" | "stand" | "swing" | "push"; blink?: boolean | number; stomp?: number; pose?: number;
  /** step length as a multiple of 0.8 m (370 units): matches 1.6 m/s at 2 steps/s; scale by the view's foreshortening */
  stride?: number; light?: number; seed?: number;
  /** push mode: where the hands land at pose 1, in final canvas units (e.g. the swing kid's back) */
  hand?: [number, number];
};

/** two-bone leg, knee bending forward (+x) */
const ik = (hip: P2, ank: P2, l1: number, l2: number): P2 => {
  const dx = ank[0] - hip[0], dy = ank[1] - hip[1], d = clamp(Math.hypot(dx, dy), 1, l1 + l2 - 0.01);
  const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), k = Math.atan2(dy, dx) - A;
  return [hip[0] + l1 * Math.cos(k), hip[1] + l1 * Math.sin(k)];
};

/** hip height of the seated kid in `swing` mode (design units); swingKid seats the torso bottom on the plank */
const SWING_HIP = 733;

/** side view facing screen-right; march footfalls land at phase 0 (near foot) and 0.5 (far foot), like the front view.
 *  The stance foot is planted: it slides back at exactly the walking speed while the hip rises and falls over it. */
export const bodySide = (p: Pen, o: Outfit, opts: SideOpts) => {
  const { phase = 0, expr = "neutral", mode = "march", blink = false, stomp = 1, pose = 0, stride = 1, light = DEF_LIGHT, seed = 1 } = opts;
  const Bd = BUILD[o.build ?? "adult"], skin = o.skin ?? SKIN, two = Math.PI * 2, lid = lidOf(blink);
  const H: Blob = { ...headBlob(seed, Bd.a, 1), asym: 0.12, rot: rad(3 + 3 * (rnd(seed, 7) - 0.5)) };
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, sole = 975, ankY = sole - 4 * u;
  const thick = thickAngle(light), ow = 5 * u;
  const legLen = (Bd.legs + 0.12) * HH - 4 * u, l1 = legLen / 2, l2 = legLen / 2;
  const nearCol = mix(o.pants, INK, 0.55), farCol = mix(o.pants, INK, 0.75), footCol = o.boots;
  type LegS = { ank: P2; pitch: number; near: boolean };
  const legs: LegS[] = [];
  let hipY = ankY - legLen * 0.995, lean = 0, nearFwd = 0;
  if (mode === "march") {
    const S = 370 * stride, liftH = Math.max(22, 40 + 70 * (stomp - 1));
    const st = (ph: number) => {
      const c = (((phase + ph) % 1) + 1) % 1;
      if (c < 0.5) { const s = c / 0.5; return { x: S / 2 - S * s, h: 0, stance: true, s }; }
      const s = (c - 0.5) / 0.5; // swing: cycloid in world space, so the foot leaves and lands at zero ground speed
      return { x: -S / 2 + S * s - (S / Math.PI) * Math.sin(2 * Math.PI * s), h: liftH * Math.sin(Math.PI * s), stance: false, s };
    };
    const nL = st(0), fL = st(0.5), stance = nL.stance ? nL : fL;
    const Leff = legLen * (1 - 0.035 * Math.sin(Math.PI * stance.s));
    hipY = ankY - Math.sqrt(Math.max(1, Leff * Leff - stance.x * stance.x));
    for (const [L, near] of [[fL, false], [nL, true]] as const)
      legs.push({ ank: [300 + L.x, ankY - L.h], pitch: L.stance ? 0 : rad(35 * Math.sin(Math.PI * L.s) * (1 - 1.6 * L.s)), near });
    lean = 4 + 3 * Math.cos(2 * two * phase); // 7 deg at contact, 1 deg at passing
    nearFwd = nL.x / (S / 2);
  } else if (mode === "push") {
    hipY = ankY - 0.87 * legLen;
    legs.push({ ank: [300 - 0.5 * legLen, ankY], pitch: rad(-8), near: false }, { ank: [300 + 0.32 * legLen, ankY], pitch: 0, near: true });
    lean = 14 * pose;
  } else if (mode === "swing") {
    hipY = SWING_HIP;
    const a = rad(60 * pose);
    for (const [dx, near] of [[-6, false], [0, true]] as const) {
      const knee: P2 = [300 + l1 * 0.98 + dx * u, hipY + 6 * u];
      legs.push({ ank: [knee[0] + l2 * Math.sin(a), knee[1] + l2 * Math.cos(a)], pitch: -a * 0.5, near });
    }
  } else {
    legs.push({ ank: [300 - 4 * u, ankY], pitch: 0, near: false }, { ank: [300 + 4 * u, ankY], pitch: 0, near: true });
  }
  const torsoBot = hipY + 0.12 * HH, chin = torsoBot - Bd.torso * HH, hc = chin - H.b, crown = hc - H.b, hip: P2 = [300, hipY];
  p.rot = null;
  for (const L of legs) {
    const knee = mode === "swing" ? ([300 + l1 * 0.98 + (L.near ? 0 : -6 * u), hipY + 6 * u] as P2) : ik(hip, L.ank, l1, l2);
    const hp0: P2 = [300 + (L.near ? 0 : -5 * u), hipY];
    p.stroke([hp0, knee, L.ank], 5.8 * u, L.near ? nearCol : farCol);
    const c = Math.cos(L.pitch), s = Math.sin(L.pitch);
    footStroke(p, [L.ank[0] - 3 * u * c, L.ank[1] - 3 * u * s], [L.ank[0] + 13 * u * c, L.ank[1] + 13 * u * s + 0.5 * u],
      7.5 * u, L.near ? footCol : footCol === INK ? INK : shade(footCol, 0.82));
  }
  // ---- upper body leans about the hip ----
  p.rot = lean ? [rad(lean), 300, hipY] : null;
  const T: Blob = { a: (o.build === "stout" ? 0.36 : 0.31) * W, b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.5, egg: 0.1, asym: 0.06,
    rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 2 * u, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const armCol = mix(o.jacket, INK, 0.5), farArm = mix(o.jacket, INK, 0.68);
  const S: P2 = [tcx + 0.05 * T.a, chin + 0.14 * HH], aLen = 0.95 * HH;
  const swingArm = (ang: number): [P2, P2, P2] => {
    const e: P2 = [S[0] + Math.sin(ang) * aLen * 0.5, S[1] + Math.cos(ang) * aLen * 0.5], a2 = ang + rad(16) * Math.sign(ang || 1);
    return [S, e, [e[0] + Math.sin(a2) * aLen * 0.5, e[1] + Math.cos(a2) * aLen * 0.5]];
  };
  const rifle = !!o.rifle && (mode === "march" || mode === "stand");
  const B0: P2 = [tcx + 0.72 * T.a, chin + 0.58 * HH], B1: P2 = [tcx - 0.95 * T.a - 22 * u, crown - 0.4 * HH];
  let near: [P2, P2, P2], far: [P2, P2, P2] | null;
  if (mode === "swing") { near = [S, [S[0] + 12 * u, S[1] - 0.16 * HH], [300 + 6 * u, chin - 0.3 * HH]]; far = [S, [S[0] + 8 * u, S[1] - 0.18 * HH], [300 + 2 * u, chin - 0.36 * HH]]; }
  else if (mode === "push") {
    const reach = 0.55 * HH + 0.45 * HH * pose;
    let hN: P2 = [S[0] + reach, S[1] + 0.06 * HH];
    if (opts.hand) {
      // target is in final canvas units; the arm is drawn inside the lean rotation, so undo it
      const th = -rad(lean), dx = opts.hand[0] - 300, dy = opts.hand[1] - hipY;
      const tg: P2 = [300 + dx * Math.cos(th) - dy * Math.sin(th), hipY + dx * Math.sin(th) + dy * Math.cos(th)];
      hN = [hN[0] + (tg[0] - hN[0]) * pose, hN[1] + (tg[1] - hN[1]) * pose];
    }
    near = [S, [(S[0] + hN[0]) / 2, (S[1] + hN[1]) / 2 + 0.06 * HH], hN];
    far = [S, [(S[0] + hN[0]) / 2 - 4 * u, (S[1] + hN[1]) / 2 - 0.02 * HH], [hN[0] - 6 * u, hN[1] - 0.08 * HH]];
  } else if (rifle) { near = [S, [S[0] - 4 * u, S[1] + 0.42 * HH], B0]; far = mode === "march" ? swingArm(rad(30) * nearFwd) : swingArm(0); }
  else { near = swingArm(rad(-30) * nearFwd); far = mode === "march" ? swingArm(rad(30) * nearFwd) : null; }
  if (far) { p.stroke(curve(far[0], far[1], far[2]), 5.2 * u, farArm); p.dot(far[2][0], far[2][1], 5.5 * u); }
  p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
  p.clip(tp, () => {
    if (o.belt) p.band([[tcx - 0.65 * T.a, chin - 0.05 * HH], [tcx + 0.75 * T.a, torsoBot - 0.1 * HH]], o.belt!, 5.5 * u, 1.8 * u);
    if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
    if (!o.dress) for (let i = 0; i < 3; i++) { const y = chin + 0.16 * HH + i * 0.24 * HH; p.dot(tcx + 0.8 * T.a, y, 3 * u, INK); p.dot(tcx + 0.8 * T.a, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7)); }
  });
  p.inkRing(tp, ow, thick);
  if (rifle) {
    p.band([B0, B1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([lerp2(B0, B1, 0.6), B1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  p.stroke(curve(near[0], near[1], near[2]), 5.2 * u, armCol); p.dot(near[2][0], near[2][1], 5.5 * u);
  // ---- head ----
  const hx = 300 + 4 * u;
  hatBehind(p, o, H, hx, hc, light, thick, ow, true);
  const hp = blobPts(hx, hc, H);
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  hatOn(p, o, hp, H, hx, hc, light, seed, 1, true);
  const brim = !!o.hat && !isHairHat(o.hat) && o.hat !== "bonnet" && o.hat !== "cap";
  faceSide(p, hx, hc, W, expr, lid, brim, skin, o.moustache, o.build === "stout");
  p.rot = null;
};

/** rope + seat + seated kid on a 700 x 2300 canvas; the pivot is design (350, 20); kid drawn at 0.92 scale */
export const swingKid = (p: Pen, o: Outfit, kick: number, expr: Expr, light = DEF_LIGHT, blink: number = 0) => {
  const rope = 1830, k = 1.1, HH = 2 * headBlob(5, BUILD[o.build ?? "adult"].a, 1).b;
  // two ropes from the pivot to the ends of a wide plank, the kid framed between them: a single rope behind the kid
  // ended at the cap and read as a hanging. Far rope behind the kid, near rope drawn over (clear of the face).
  const seat = rope + 18, x0 = 150, x1 = 550;
  p.line([[350, 20], [x0 + 16, seat + 4]], "#a07a4c", 10);
  p.poly(rrect(x0, seat, x1, seat + 36, 10), "#b5653f", 9);
  const g = p.g;
  g.save();
  g.translate(350 - 300 * k, rope + 18 - (SWING_HIP + 0.12 * HH) * k);
  g.scale(k, k);
  bodySide(new Pen(g), o, { expr, mode: "swing", pose: kick, light, seed: 5, blink });
  g.restore();
  p.line([[350, 20], [x1 - 16, seat + 4]], "#a07a4c", 10);
};

// ---------------- effects ----------------
export const fxNote = (p: Pen, kind: number, col = "#1f2a44") => {
  p.ell(70, 200, 46, 34, col, 8, 0, 360, -20);
  p.stroke([[110, 190], [110, 40]], 14);
  if (kind === 0) p.poly([[110, 40], [170, 70], [170, 110], [110, 82]], col, 8);
  else {
    p.ell(150, 170, 40, 30, col, 8, 0, 360, -20);
    p.stroke([[186, 160], [186, 20]], 14);
    p.poly([[110, 40], [186, 20], [186, 50], [110, 70]], col, 8);
  }
};

/** spark / impact star on a 500 x 500 canvas; t in 0..1 */
export const fxBurst = (p: Pen, t: number, col = "#fff3b0", rays = 10, r0 = 40, r1 = 230) => {
  const c = 250, e = 1 - (1 - t) ** 3;
  for (let i = 0; i < rays; i++) {
    const a = rad((i * 360) / rays + 7 * (i % 2)), ra = r0 + (r1 - r0) * e * (0.75 + 0.25 * (i % 2));
    p.poly([[c + r0 * 0.5 * Math.cos(a + 0.18), c + r0 * 0.5 * Math.sin(a + 0.18)], [c + ra * Math.cos(a), c + ra * Math.sin(a)],
      [c + r0 * 0.5 * Math.cos(a - 0.18), c + r0 * 0.5 * Math.sin(a - 0.18)]], col, Math.max(3, 8 * (1 - t)));
  }
  if (t < 0.5) p.ell(c, c, r0 * (1.4 - t), r0 * (1.4 - t), WHITE, 8);
};

/** water splash crown on an 800 x 800 canvas; t in 0..1 */
export const fxSplash = (p: Pen, t: number) => {
  const c = 400, size = 800, rise = Math.sin(Math.min(1, t * 1.3) * Math.PI);
  const blue = "#bfe8ff", deep = "#6cc0f0";
  if (rise > 0.02) {
    const pts: P2[] = [];
    for (let i = 0; i < 19; i++) {
      const h = (i % 2 ? 260 : 130) * rise * (0.7 + 0.3 * Math.sin(i * 1.7));
      pts.push([c - 330 + (660 * i) / 18, size - 120 - h]);
    }
    p.poly([...pts, [c + 330, size - 90], [c - 330, size - 90]], blue, 10);
    p.ell(c, size - 100, 360, 46, deep, 10);
  }
  for (let i = 0; i < 8; i++) {
    const a = rad(200 + i * 18), d = 120 + 380 * t, y = size - 160 + d * Math.sin(a) + 520 * t * t, r = 26 * (1 - t) + 6;
    if (t > 0.08 && y < size - 40) p.ell(c + d * Math.cos(a), y, r, r * 1.25, blue, 7);
  }
};

/** dust puff on a 300 x 300 canvas; t in 0..1 */
export const fxPuff = (p: Pen, t: number) => {
  for (let i = 0; i < 5; i++) {
    const a = rad(160 + i * 55), d = 40 + 70 * t, r = (34 + 20 * (i % 2)) * (1 - 0.6 * t);
    p.ell(150 + d * Math.cos(a), 180 + d * 0.45 * Math.sin(a), r, r * 0.8, `rgba(238,225,205,${(1 - t).toFixed(3)})`, 0);
  }
};

/** circling stars on a 420 x 210 canvas */
export const fxStars = (p: Pen, t: number) => {
  for (let i = 0; i < 4; i++) {
    const a = t * Math.PI * 2 + (i * Math.PI) / 2, x = 210 + 150 * Math.cos(a), y = 110 + 40 * Math.sin(a), pts: P2[] = [];
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 14 : 34, b = rad(k * 36 - 90); pts.push([x + r * Math.cos(b), y + r * Math.sin(b)]); }
    p.poly(pts, "#ffd84a", 6);
  }
};

/** three jittering strain ticks on a 300 x 300 canvas */
export const fxCreak = (p: Pen, t: number) => {
  const j = 6 * Math.sin(t * 40);
  for (const a of [-30, 0, 30]) {
    const b = rad(a - 90);
    p.stroke([[150 + 70 * Math.cos(b) + j, 230 + 70 * Math.sin(b)], [150 + 100 * Math.cos(b) + 10 + j, 230 + 100 * Math.sin(b)],
      [150 + 130 * Math.cos(b) + j, 230 + 130 * Math.sin(b)]], 10);
  }
};

/** flat water ring (drawn top-down) on a 600 x 600 canvas; t in 0..1 */
export const fxRing = (p: Pen, t: number) => {
  // thin light water rings (white crest, pale blue trailing rings), thinning as they spread
  const g = p.g;
  for (let k = 0; k < 3; k++) {
    const u = t - k * 0.22;
    if (u <= 0 || u >= 1) continue;
    g.beginPath(); g.ellipse(300, 300, 60 + 230 * u, 60 + 230 * u, 0, 0, Math.PI * 2);
    g.strokeStyle = k === 0 ? "#f6fcff" : "#cfe8fa"; g.lineWidth = 9 * (1 - u) + 3; g.stroke();
  }
};

/** text-free sign on a 700 x 520 canvas: "no marching in step on the bridge". A bridge (deck + arch + piers), four
 *  identical pairs of marching legs in the same stride (in step), a bold red X over all of it. */
export const fxSign = (p: Pen) => {
  const g = p.g, RED = "#d42f2f";
  p.poly(rrect(14, 14, 686, 506, 40), "#f6ecd2", 0);
  p.poly(rrect(14, 14, 686, 506, 40), null, 14);
  // bridge: deck, stone arch underneath, two piers
  p.poly(rrect(70, 352, 630, 384, 8), "#8a5a3a", 9);
  g.beginPath(); g.moveTo(112, 470); g.quadraticCurveTo(350, 300, 588, 470);
  g.strokeStyle = INK; g.lineWidth = 16; g.lineCap = "round"; g.stroke();
  for (const x of [88, 612]) p.poly(rrect(x - 16, 384, x + 16, 470, 4), "#8a5a3a", 9);
  // four identical soldiers' legs mid-stride: same leg forward on every one = in step
  for (const x of [150, 278, 406, 534]) {
    p.poly(rrect(x - 30, 150, x + 30, 214, 14), "#357650", 9);                  // coat hem
    p.stroke([[x - 8, 210], [x + 34, 262], [x + 46, 338]], 15, INK);           // front leg
    p.stroke([[x + 6, 210], [x - 12, 274], [x - 36, 336]], 15, INK);           // back leg
    p.poly(rrect(x + 30, 330, x + 74, 350, 9), INK, 0);                          // boots point forward
    p.poly(rrect(x - 52, 328, x - 8, 348, 9), INK, 0);
  }
  // big red X
  for (const [a, b] of [[[96, 70], [604, 452]], [[604, 70], [96, 452]]] as [[number, number], [number, number]][]) {
    p.stroke([a, b], 58, "#ffffff");
    p.stroke([a, b], 42, RED);
  }
};

/** soft cartoon cloud on a 600 x 300 canvas */
export const fxCloud = (p: Pen, seed: number) => {
  const blobs: [number, number, number][] = [[150, 190, 80], [250, 150, 105], [360, 160, 95], [450, 195, 70], [300, 210, 90]];
  for (const [x, y, r] of blobs) p.ell(x + ((seed * 37) % 20) - 10, y, r, r * 0.8, "#ffffff", 0);
  p.ell(300, 235, 230, 40, "#ffffff", 0);
};

/** cast shadow on a 128 x 256 canvas: dark soft contact pool at the feet (y 205) and a softer tail that runs up the
 *  canvas = away from the sun, fading with distance; multiply colour (sRGB-encoded linear ratio), white = no change */
export const fxShadow = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 256);
  g.save(); g.filter = "blur(9px)";
  const lg = g.createLinearGradient(0, 205, 0, 22);
  lg.addColorStop(0, mix(col, WHITE, 0.08)); lg.addColorStop(0.55, mix(col, WHITE, 0.3)); lg.addColorStop(1, mix(col, WHITE, 0.85));
  g.fillStyle = lg;
  g.beginPath(); g.moveTo(40, 205); g.bezierCurveTo(36, 120, 46, 50, 64, 30); g.bezierCurveTo(82, 50, 92, 120, 88, 205); g.closePath(); g.fill();
  g.fillStyle = col; g.beginPath(); g.ellipse(64, 205, 30, 17, 0, 0, Math.PI * 2); g.fill();
  g.restore();
};

/** tight contact shadow right under the feet on a 128 x 128 canvas: dark core, short fall-off (multiply colour) */
export const fxContact = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, k] of [[0, 0], [0.32, 0.02], [0.5, 0.22], [0.66, 0.58], [0.82, 0.88], [1, 1]] as const) gr.addColorStop(r, mix(col, WHITE, k));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};

/** floating wooden plank, side-on, on a 320 x 110 canvas */
export const fxPlank = (p: Pen) => {
  p.poly(rrect(14, 30, 306, 78, 10), "#a8744a", 9);
  p.line([[40, 46], [150, 44], [270, 50]], "#7d5234", 4);
  p.line([[60, 62], [200, 64], [284, 60]], "#7d5234", 4);
  p.dot(36, 54, 5, INK); p.dot(284, 54, 5, INK);
};

/** floating marching drum (no text) on a 260 x 240 canvas: white shell, red hoops, ink zig-zag cord */
export const fxDrum = (p: Pen) => {
  p.poly(rrect(40, 70, 220, 190, 16), "#f1ece0", 9);
  p.poly(rrect(32, 58, 228, 86, 12), "#c9373a", 8);
  p.poly(rrect(32, 176, 228, 204, 12), "#c9373a", 8);
  p.line([[52, 88], [82, 172], [112, 88], [142, 172], [172, 88], [202, 172]], INK, 6);
  p.ell(130, 58, 98, 18, "#f7f3ea", 8);
};

/** soft ground contact blob on a 128 x 128 canvas, multiply colour (sRGB-encoded linear ratio) in the centre */
export const fxBlob = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 128);
  // soft contact shadow: flat core, then a long smooth (roughly gaussian) fall-off to white = no change
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, k] of [[0, 0], [0.5, 0.04], [0.64, 0.18], [0.76, 0.42], [0.87, 0.72], [0.95, 0.92], [1, 1]] as const) gr.addColorStop(r, mix(col, WHITE, k));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};

// ---------------- reusable 600x600 comic FX cards (centred at 300, 300) ----------------

/** pulsing 4-point comic sparkle on a 600 x 600 canvas */
export const fxSparkle = (p: Pen, t = 0, col = "#ffe97a") => {
  const s = 0.7 + 0.5 * Math.sin(t * Math.PI * 2);
  const r1 = 150 * s, r2 = 38 * s, pts: P2[] = [];
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? r2 : r1; pts.push([300 + Math.cos(a) * r, 300 + Math.sin(a) * r]); }
  p.poly(pts, col, 10);
  p.ell(300, 300, 24 * s, 24 * s, WHITE, 0);
};

/** bold comic question mark on a 600 x 600 canvas */
export const fxQuestion = (p: Pen, col = "#ffd94a") => {
  const g = p.g; g.save(); g.font = "900 320px Arial Black, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 24; g.strokeStyle = INK; g.strokeText("?", 300, 310);
  g.fillStyle = col; g.fillText("?", 300, 310); g.restore();
};

/** embarrassment / tension sweat drop on a 600 x 600 canvas */
export const fxSweat = (p: Pen) => {
  p.poly([[300, 160], [365, 320], [350, 395], [300, 420], [250, 395], [235, 320]], "#7fd0ff", 14);
  p.ell(278, 325, 16, 36, WHITE, 0);
};

/** shiny gold coin on a 600 x 600 canvas */
export const fxCoin = (p: Pen) => {
  p.ell(300, 300, 110, 110, "#f2c13a", 16);
  p.ell(300, 300, 74, 74, "#ffd966", 8);
};

/** banknote bill on a 600 x 600 canvas (custom currency label, e.g. "$", "Fr", "Rp") */
export const fxBill = (p: Pen, label = "$") => {
  p.poly(rrect(130, 190, 470, 390, 18), "#68b662", 14);
  p.poly(rrect(162, 222, 438, 358, 12), "#98d48c", 8);
  p.ell(300, 290, 48, 48, "#569650", 8);
  const g = p.g; g.save(); g.fillStyle = "#f2f8ea"; g.font = "900 58px Arial Black, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label, 300, 292); g.restore();
};

/** floating Z-Z-Z sleep / quiet cue on a 600 x 600 canvas (t in 0..1) */
export const fxZ = (p: Pen, t = 0) => {
  const g = p.g; g.save(); g.font = "900 120px Arial Black, Arial"; g.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const k = (t + i / 3) % 1, x = 220 + i * 70 + Math.sin(k * 6) * 20, y = 500 - k * 380, s = 0.5 + k * 0.7;
    g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha = Math.min(1, (1 - k) * 2.5);
    g.lineWidth = 16; g.strokeStyle = INK; g.strokeText("Z", 0, 0); g.fillStyle = WHITE; g.fillText("Z", 0, 0); g.restore();
  }
  g.restore();
};

/** expanding impact dust cloud on a 600 x 600 canvas (k in 0..1) */
export const fxDust = (p: Pen, k = 0, col = "#e8dcc4") => {
  const g = p.g; g.save(); g.globalAlpha = Math.max(0, 1 - k * k);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, r = 70 + 115 * k; p.ell(300 + Math.cos(a) * r, 320 + Math.sin(a) * r * 0.6, 90 + 45 * k, 75 + 38 * k, col, 12); }
  p.ell(300, 320, 130 + 80 * k, 105 + 60 * k, col, 0);
  g.restore();
};

/** billowing steam puff on a 600 x 600 canvas (k in 0..1) */
export const fxSteam = (p: Pen, k = 0) => {
  const g = p.g; g.save(); g.globalAlpha = Math.max(0, 1 - k * k * 0.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, r = 60 + 110 * k;
    p.ell(300 + Math.cos(a) * r, 300 + Math.sin(a) * r * 0.7, 95 + 55 * k, 85 + 45 * k, "#f4f5f7", 10);
  }
  p.ell(300, 300, 130 + 60 * k, 110 + 50 * k, WHITE, 0);
  g.restore();
};

/** falling leaf on a 600 x 600 canvas */
export const fxLeaf = (p: Pen, col = "#639346") => {
  p.poly([[300, 180], [420, 270], [300, 420], [180, 270]], col, 14);
  p.stroke([[300, 200], [300, 400]], 8);
};

/** falling water drip on a 600 x 600 canvas */
export const fxDrip = (p: Pen) => p.ell(300, 300, 40, 64, "#9fd4ff", 10);

/** expanding shockwave impact ring on a 600 x 600 canvas (t in 0..1) */
export const fxImpactRing = (p: Pen, t = 0.25, col = "#ffffff") => {
  const u = clamp(t, 0, 1), g = p.g;
  const r = 42 + 215 * (1 - (1 - u) ** 3);
  g.save();
  g.globalAlpha = Math.max(0, 1 - u * u);
  g.beginPath(); g.arc(300, 300, r, 0, Math.PI * 2);
  g.strokeStyle = INK; g.lineWidth = Math.max(4, 24 * (1 - u * 0.7)); g.stroke();
  g.strokeStyle = col; g.lineWidth = Math.max(2, 14 * (1 - u * 0.7)); g.stroke();
  if (u < 0.7) {
    g.beginPath(); g.arc(300, 300, r * 0.62, 0, Math.PI * 2);
    g.strokeStyle = col; g.lineWidth = Math.max(2, 8 * (1 - u)); g.stroke();
  }
  g.restore();
};

/** radial metallic clash / strike sparks on a 600 x 600 canvas (t in 0..1) */
export const fxSparks = (p: Pen, t = 0.25, col = "#fff4a8", rays = 9) => {
  const u = clamp(t, 0, 1), g = p.g;
  const e = 1 - (1 - u) ** 2;
  g.save();
  g.globalAlpha = Math.max(0, 1 - u * u);
  g.lineCap = "round";
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + (i % 2 ? 0.16 : -0.1);
    const r0 = 36 + 135 * e * (0.85 + 0.25 * (i % 2));
    const r1 = r0 + (78 + 38 * (i % 3)) * (1 - u * 0.55);
    const pts: P2[] = [[300 + Math.cos(a) * r0, 300 + Math.sin(a) * r0], [300 + Math.cos(a) * r1, 300 + Math.sin(a) * r1]];
    p.stroke(pts, Math.max(6, 18 * (1 - u * 0.5)), INK);
    p.stroke(pts, Math.max(3, 10 * (1 - u * 0.5)), i % 2 ? WHITE : col);
  }
  g.restore();
};
