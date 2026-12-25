// Hand-painted Canvas2D textures (deterministic, cached).
// *HD painters return cached THREE.CanvasTexture; helper tex() wraps HTMLCanvasElement or clones a Texture with repeat.
import * as THREE from './lib/three.module.js';
import { NOINK } from './ink.js';

export const rng = (seed) => {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
};

const cv = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
};

const cache = new Map();
export const ctex = (key, w, h, draw) => {
  let t = cache.get(key);
  if (!t) {
    const [c, g] = cv(w, h);
    draw(g, rng(key.length * 131 + key.charCodeAt(0)));
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    cache.set(key, t);
  }
  return t;
};

/** Clone a texture with its own repeat (never mutating cached textures). */
export const rep = (t, x, y) => {
  const c = t.clone();
  c.repeat.set(x, y);
  c.needsUpdate = true;
  return c;
};

/** Wrap a Canvas (or clone a Texture) into a repeating sRGB CanvasTexture. */
export const tex = (c, rx = 1, ry = 1) => {
  if (c && c.isTexture) return rx === 1 && ry === 1 ? c : rep(c, rx, ry);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
const INKL = 'rgba(40,30,40,0.85)';
const _jc = new THREE.Color(), _hsl = { h: 0, s: 0, l: 0 };

/** Per-tile HSL jitter: lightness x(1+-dv), hue +-dh deg, sat x(1+-ds) -> hex (breaks tile repetition). */
export const jit = (r, hex, dv = 0.1, dh = 5, ds = 0.15) => {
  _jc.set(hex).getHSL(_hsl);
  const k = (a) => 1 + (r() * 2 - 1) * a;
  _jc.setHSL((_hsl.h + ((r() * 2 - 1) * dh) / 360 + 1) % 1, Math.min(1, _hsl.s * k(ds)), Math.min(0.97, _hsl.l * k(dv)));
  return '#' + _jc.getHexString();
};

const dim = (hex, k) => {
  _jc.set(hex).getHSL(_hsl);
  _jc.setHSL(_hsl.h, _hsl.s, Math.min(0.92, _hsl.l * k));
  return '#' + _jc.getHexString();
};

const brickCol = (r) => {
  const c = jit(r, pick(r, ['#c0583a', '#b44f35', '#c8643f', '#a94a33', '#cf6e45', '#b9603f']), 0.24, 6, 0.15);
  const u = r();
  return u < 0.12 ? dim(c, 0.68) : u > 0.9 ? dim(c, 1.22) : c;
};

const U = (r, a, b) => a + (b - a) * r();
const TAU = Math.PI * 2;
const hsla = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

const wrapX = (W, x, w, fn) => {
  fn(x);
  if (x + w > W) fn(x - W);
  if (x < 0) fn(x + W);
};

const wrap2 = (W, H, x, y, rad, fn) => {
  for (const ox of [0, -W, W]) for (const oy of [0, -H, H]) {
    const X = x + ox, Y = y + oy;
    if (X + rad > 0 && X - rad < W && Y + rad > 0 && Y - rad < H) fn(X, Y);
  }
};

const rr = (g, x, y, w, h, k) => {
  k = Math.max(0, Math.min(k, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k);
  g.closePath();
};

const blotch = (g, x, y, rad, sx, rgb, a) => {
  g.save(); g.translate(x, y); g.scale(sx, 1);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(-rad, -rad, rad * 2, rad * 2);
  g.restore();
};

const grain = (g, r, W, x, y, len, amp, lw, col) => {
  const n = Math.max(2, Math.round(len / 180));
  const dy = Array.from({ length: n + 1 }, () => (r() - 0.5) * 2 * amp);
  wrapX(W, x, len, (xx) => {
    g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round';
    g.beginPath(); g.moveTo(xx, y + dy[0]);
    for (let i = 1; i <= n; i++) {
      const x1 = xx + (len * i) / n;
      g.quadraticCurveTo(x1 - len / n / 2, y + (dy[i - 1] + dy[i]) / 2 + (i % 2 ? 0.3 : -0.3) * amp, x1, y + dy[i]);
    }
    g.stroke();
  });
};

const nail = (g, x, y, rad, col = '#3a2212') => {
  g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,240,215,0.55)'; g.beginPath(); g.arc(x - rad * 0.32, y - rad * 0.32, rad * 0.36, 0, TAU); g.fill();
};

// ---------------- Standard 512px textures (cached CanvasTexture) ----------------
export const grass = () => ctex('grass', 512, 512, (g, r) => {
  g.fillStyle = '#79b950'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) { g.fillStyle = pick(r, ['rgba(96,160,60,.35)', 'rgba(140,205,95,.3)']); g.beginPath(); g.ellipse(r() * 512, r() * 512, 30 + r() * 60, 18 + r() * 30, r() * 3, 0, 7); g.fill(); }
  g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = r() * 512, y = r() * 512, l = 5 + r() * 8;
    g.strokeStyle = pick(r, ['#5f9c3d', '#8fcc5f', '#6aa844', '#9ad46a']); g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - l); g.stroke();
  }
  for (let i = 0; i < 30; i++) { g.fillStyle = pick(r, ['#fff7d0', '#ffe066', '#ffb3c8']); g.beginPath(); g.arc(r() * 512, r() * 512, 3, 0, 7); g.fill(); }
});

export const cobble = () => ctex('cobble', 512, 512, (g, r) => {
  g.fillStyle = '#8f7b5c'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const cx = x * 32 + 16 + (y % 2) * 16 + (r() - 0.5) * 6, cy = y * 32 + 16 + (r() - 0.5) * 6;
    g.fillStyle = pick(r, ['#cbb68f', '#bfa982', '#d6c39c', '#b49f79']);
    g.strokeStyle = 'rgba(70,55,40,.8)'; g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(cx % 512, cy, 13 + r() * 2, 12 + r() * 2, r(), 0, 7); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse((cx % 512) - 4, cy - 4, 5, 3, 0, 0, 7); g.fill();
  }
});

export const stone = (key = 'stone', cols = ['#cbbfa6', '#bdb197', '#d4c8ae', '#b3a88f']) => ctex(String(key), 512, 512, (g, r) => {
  g.fillStyle = '#5d5446'; g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    let x = row % 2 ? -60 : 0;
    while (x < 512) {
      const w = 90 + r() * 70;
      g.fillStyle = pick(r, cols);
      g.fillRect(x + 3, row * 64 + 3, w - 6, 58);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, row * 64 + 3, w - 6, 8);
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let k = 0; k < 6; k++) g.fillRect(x + 6 + r() * (w - 16), row * 64 + 10 + r() * 44, 4, 3);
      x += w;
    }
  }
});

export const planks = () => ctex('planks', 512, 512, (g, r) => {
  for (let i = 0; i < 16; i++) {
    g.fillStyle = pick(r, ['#c68a52', '#b97c46', '#d39a5f', '#bf8550']);
    g.fillRect(0, i * 32, 512, 32);
    g.strokeStyle = 'rgba(120,70,35,.35)'; g.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) { const y = i * 32 + 6 + r() * 20; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + 4, 340, y - 4, 512, y + (r() - 0.5) * 4); g.stroke(); }
    g.fillStyle = '#4a2f1c'; g.fillRect(0, i * 32, 512, 3);
    const cut = r() * 512; g.fillRect(cut, i * 32, 3, 32);
    g.fillStyle = '#3b2618'; for (const x of [20, 492]) { g.beginPath(); g.arc(x, i * 32 + 16, 2.5, 0, 7); g.fill(); }
  }
});

export const beam = () => ctex('beam', 256, 256, (g, r) => {
  g.fillStyle = '#a8743f'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(85,48,20,.16)'; g.lineWidth = 2.5;
  for (let i = 0; i < 22; i++) { const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(90, y + 5, 170, y - 5, 256, y); g.stroke(); }
});

export const water = () => ctex('water', 512, 512, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#3d92da'); gr.addColorStop(0.5, '#3487d0'); gr.addColorStop(1, '#3d92da');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const x = r() * 512, y = r() * 512, l = 30 + r() * 70;
    g.strokeStyle = pick(r, ['rgba(140,205,245,.55)', 'rgba(110,185,240,.5)', 'rgba(220,245,255,.55)']); g.lineWidth = 3 + r() * 3;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 6, x + l, y); g.stroke();
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(r() * 512, r() * 512, 6 + r() * 8, 2); }
});

export const bed = () => ctex('bed', 512, 512, (g, r) => {
  g.fillStyle = '#a88f62'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { g.fillStyle = pick(r, ['#8f7a52', '#bca37a', '#9c8a66', '#7d6c4c']); g.beginPath(); g.ellipse(r() * 512, r() * 512, 4 + r() * 9, 3 + r() * 6, r() * 3, 0, 7); g.fill(); }
});

export const roof = (col = '#8c3b28') => ctex('roof' + col, 512, 512, (g, r) => {
  g.fillStyle = '#3b2a2a'; g.fillRect(0, 0, 512, 512);
  const base = new THREE.Color(typeof col === 'string' ? col : '#8c3b28');
  for (let row = 0; row < 16; row++) for (let i = -1; i < 9; i++) {
    const x = i * 64 + (row % 2) * 32, y = row * 32, c = base.clone().offsetHSL(0, 0, (r() - 0.5) * 0.08);
    g.fillStyle = `#${c.getHexString()}`; g.strokeStyle = INKL; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + 62, y); g.lineTo(x + 62, y + 22); g.quadraticCurveTo(x + 32, y + 36, x + 2, y + 22); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 6, y + 3, 50, 5);
  }
});

export const brick = () => ctex('brick', 512, 512, (g, r) => {
  g.fillStyle = '#e6d3b3'; g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) for (let i = 0; i < 8; i++) {
    const c = brickCol(r);
    const x = i * 64 + (row % 2) * 32 + 2, y = row * 32 + 2;
    for (const ox of [0, -512]) {
      g.fillStyle = c; g.fillRect(x + ox, y, 60, 28);
      g.fillStyle = 'rgba(255,235,210,0.16)'; g.fillRect(x + ox + 2, y, 56, 3);
      g.fillStyle = 'rgba(70,30,20,0.14)'; g.fillRect(x + ox + 2, y + 25, 56, 3);
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = r() * 512, y = r() * 512, rad = 30 + r() * 70;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      g.save(); g.translate(x + ox, y + oy); g.scale(1.3, 1);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      gr.addColorStop(0, 'rgba(70,45,35,0.13)'); gr.addColorStop(1, 'rgba(70,45,35,0)');
      g.fillStyle = gr; g.fillRect(-rad, -rad, 2 * rad, 2 * rad); g.restore();
    }
  }
});

export const chainTex = () => ctex('chain', 128, 512, (g) => {
  g.fillStyle = '#2c2f36'; g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 8; i++) {
    g.strokeStyle = '#565c66'; g.lineWidth = 14;
    g.beginPath(); g.ellipse(64, i * 64 + 32, 34, 26, 0, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(64, i * 64 + 32, 34, 26, 0, 3.6, 5.4); g.stroke();
  }
});

export const facade = (key, wm, hm, o) =>
  ctex('fac' + key, Math.round(wm * 48), Math.round(hm * 48), (g, r) => {
    const W = Math.round(wm * 48), H = Math.round(hm * 48);
    if (o.brick) { g.fillStyle = g.createPattern(brick().image, 'repeat'); g.fillRect(0, 0, W, H); }
    else {
      g.fillStyle = o.wall; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.05)`; g.beginPath(); g.ellipse(r() * W, r() * H, 20 + r() * 40, 10 + r() * 20, 0, 0, 7); g.fill(); }
    }
    const floors = Math.max(1, Math.floor(hm / 2.8));
    if (o.timber) {
      g.fillStyle = '#5b3a24';
      g.fillRect(0, 0, 10, H); g.fillRect(W - 10, 0, 10, H); g.fillRect(0, 0, W, 10);
      for (let fl = 1; fl < floors; fl++) g.fillRect(0, H - fl * 2.8 * 48 - 5, W, 10);
    }
    g.fillStyle = 'rgba(60,45,40,.35)'; g.fillRect(0, H - 22, W, 22);
    const nWin = Math.max(1, Math.floor(wm / 2.2));
    for (let fl = 0; fl < floors; fl++) for (let i = 0; i < nWin; i++) {
      const cx = ((i + 0.5) * W) / nWin, by = H - fl * 2.8 * 48 - 0.9 * 48;
      if (o.door && fl === 0 && i === Math.floor(nWin / 2)) {
        const dw = 1.1 * 48, dh = 2.1 * 48;
        g.fillStyle = '#7a4a2c'; g.strokeStyle = INKL; g.lineWidth = 3;
        g.beginPath(); g.moveTo(cx - dw / 2, H); g.lineTo(cx - dw / 2, H - dh + dw / 2); g.arc(cx, H - dh + dw / 2, dw / 2, Math.PI, 0); g.lineTo(cx + dw / 2, H); g.fill(); g.stroke();
        g.fillStyle = '#e8c45a'; g.beginPath(); g.arc(cx + dw / 3, H - dh / 2, 3.5, 0, 7); g.fill();
        continue;
      }
      const ww = 0.9 * 48, wh = 1.3 * 48, x0 = cx - ww / 2, y0 = by - wh;
      g.fillStyle = o.shutter; g.strokeStyle = INKL; g.lineWidth = 2.5;
      for (const sx of [x0 - ww / 2 - 2, x0 + ww + 2]) { g.fillRect(sx, y0, ww / 2, wh); g.strokeRect(sx, y0, ww / 2, wh); }
      g.fillStyle = '#f4efe2'; g.fillRect(x0 - 4, y0 - 4, ww + 8, wh + 8);
      const gg = g.createLinearGradient(x0, y0, x0 + ww, y0 + wh); gg.addColorStop(0, '#8fd0f5'); gg.addColorStop(1, '#3f7fc0');
      g.fillStyle = gg; g.fillRect(x0, y0, ww, wh);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(x0 + 6, y0 + wh * 0.55); g.lineTo(x0 + ww * 0.55, y0 + 6); g.lineTo(x0 + ww * 0.75, y0 + 6); g.lineTo(x0 + 6, y0 + wh * 0.8); g.fill();
      g.fillStyle = '#f4efe2'; g.fillRect(cx - 2, y0, 4, wh); g.fillRect(x0, y0 + wh / 2 - 2, ww, 4);
      g.strokeRect(x0 - 4, y0 - 4, ww + 8, wh + 8);
      g.fillStyle = '#e6dccb'; g.fillRect(x0 - 8, by, ww + 16, 7); g.strokeRect(x0 - 8, by, ww + 16, 7);
    }
  });

// ---------------- HD painters (1K–2K studio library) ----------------
export const planksHD = () => ctex('planksHD', 2048, 2048, (g, r) => {
  const S = 2048, B = 256, GAP = 12;
  const fills = ['#c99669', '#c18e64', '#d19f6e', '#bb8961', '#c69466', '#c79b6f'];
  for (let i = 0; i < 8; i++) {
    const y = i * B;
    g.save(); g.beginPath(); g.rect(0, y, S, B); g.clip();
    g.fillStyle = jit(r, pick(r, fills), 0.05, 3, 0.08); g.fillRect(0, y, S, B);
    for (let k = 0; k < 5; k++) {
      const x = U(r, 0, S), rad = U(r, 120, 260), light = r() > 0.5;
      wrapX(S, x - rad * 3, rad * 6, (xx) => blotch(g, xx + rad * 3, y + B / 2, rad, 3, light ? '255,236,200' : '110,60,25', light ? 0.12 : 0.1));
    }
    for (let k = 0; k < 18; k++) {
      const light = r() < 0.25;
      grain(g, r, S, U(r, 0, S), y + U(r, 16, B - 16), U(r, 500, 1600), U(r, 2, 8), U(r, 2, 4),
        light ? 'rgba(255,232,195,0.2)' : 'rgba(95,48,18,0.3)');
    }
    for (let k = 0; k < 4; k++)
      grain(g, r, S, U(r, 0, S), y + U(r, 30, B - 30), U(r, 900, 1900), U(r, 4, 10), 3.5, 'rgba(70,32,10,0.4)');
    if (r() < 0.35) {
      const kx = U(r, 120, S - 120), ky = y + U(r, 70, B - 70), rx = U(r, 14, 24), ry = rx * U(r, 0.45, 0.6);
      g.strokeStyle = 'rgba(140,82,36,0.20)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(kx, ky, rx * 2.3, ry * 1.9, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(150,88,38,0.30)'; g.beginPath(); g.ellipse(kx, ky, rx, ry, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(105,55,22,0.55)'; g.lineWidth = 2.5; g.stroke();
    }
    for (let k = 0; k < 3; k++) blotch(g, U(r, 100, S - 100), y + U(r, 40, B - 40), U(r, 40, 110), 1.6, '120,70,30', 0.06);
    g.fillStyle = 'rgba(255,238,200,0.35)'; g.fillRect(0, y + GAP / 2 + 1, S, 3);
    const sh = g.createLinearGradient(0, y + B - GAP / 2 - 18, 0, y + B - GAP / 2);
    sh.addColorStop(0, 'rgba(80,35,10,0)'); sh.addColorStop(1, 'rgba(80,35,10,0.24)');
    g.fillStyle = sh; g.fillRect(0, y + B - GAP / 2 - 18, S, 18);
    const jx = U(r, 90, S - 90);
    g.fillStyle = '#24110a'; g.fillRect(jx - 3, y, 7, B);
    g.fillStyle = 'rgba(255,238,200,0.30)'; g.fillRect(jx + 4, y, 2, B);
    for (const nx of [jx - 24, jx + 24]) for (const f of [0.28, 0.72]) nail(g, nx, y + B * f, 5, '#22140c');
    for (const nx of [512, 1536]) for (const f of [0.3, 0.7]) nail(g, nx + U(r, -3, 3), y + B * f, 5, '#22140c');
    g.restore();
  }
  for (let i = 0; i <= 8; i++) {
    g.fillStyle = 'rgba(40,18,8,0.6)'; g.fillRect(0, i * B - GAP / 2 - 3, S, GAP + 6);
    g.fillStyle = '#1c0c05'; g.fillRect(0, i * B - GAP / 2, S, GAP);
  }
});

export const beamHD = () => ctex('beamHD', 1024, 512, (g, r) => {
  const W = 1024, H = 512, T = H / 7;
  for (let k = 0; k < 7; k++) {
    const y = k * T;
    g.save(); g.beginPath(); g.rect(0, y, W, T); g.clip();
    g.fillStyle = pick(r, ['#a8743f', '#9e6b39', '#b07a44']); g.fillRect(0, y, W, T);
    for (let i = 0; i < 6; i++) {
      const light = r() < 0.3;
      grain(g, r, W, U(r, 0, W), y + U(r, 8, T - 8), U(r, 250, 700), U(r, 1.5, 4), U(r, 1.5, 3), light ? 'rgba(255,232,190,0.12)' : 'rgba(85,48,20,0.16)');
    }
    g.fillStyle = 'rgba(255,235,195,0.30)'; g.fillRect(0, y + 3, W, 3);
    const sh = g.createLinearGradient(0, y + T - 12, 0, y + T);
    sh.addColorStop(0, 'rgba(60,28,8,0)'); sh.addColorStop(1, 'rgba(60,28,8,0.26)');
    g.fillStyle = sh; g.fillRect(0, y + T - 12, W, 12);
    const jx = U(r, 120, W - 120);
    g.fillStyle = '#4a2510'; g.fillRect(jx - 2, y, 4, T);
    for (const bx of [jx - 30, jx + 30]) nail(g, bx, y + T / 2, 7, '#2f2a2a');
    g.restore();
    g.fillStyle = '#4a2510'; g.fillRect(0, y - 1.5, W, 3);
  }
});

const STONE_PAL = {
  stoneHD: { cols: ['#d6c4a8', '#cbb89c', '#decfb5', '#c2ae91', '#d0bea2'], mortar: '#a08e76' },
  towerHD: { cols: ['#d6c4a8', '#cbb89c', '#decfb5', '#c2ae91', '#d0bea2'], mortar: '#a08e76' },
  tstoneHD: { cols: ['#e2d5bc', '#d7c8ac', '#e9dec9', '#ccbca1'], mortar: '#a69881' },
  wallHD: { cols: ['#c3b198', '#b8a68b', '#cdbda3', '#af9c83', '#beac94'], mortar: '#887762' },
  copeHD: { cols: ['#e5d9c1', '#dbcdb5', '#ebe1ce', '#d3c4ac'], mortar: '#a99982' },
};
const STONE_BIG = new Set(['towerHD', 'tstoneHD', 'wallHD', 'stoneHD']);

export const stoneHD = (key = 'stoneHD', cols = ['#ddd0bf', '#d3c5b3', '#e5d9c9', '#cabba8'], mortar = '#a39584') => {
  const pal = STONE_PAL[key];
  if (pal) { cols = pal.cols; mortar = pal.mortar; }
  const S = STONE_BIG.has(key) ? 2048 : 1024;
  const t = ctex(key, S, S, (g, r) => {
    const RH = 128, J = 7;
    g.fillStyle = mortar; g.fillRect(0, 0, S, S);
    for (let row = 0; row < S / RH; row++) {
      const y = row * RH, ws = [];
      let sum = 0;
      while (sum < S) { const w = U(r, 200, 360); ws.push(w); sum += w; }
      const k = S / sum;
      let x = (row % 2) * 140 + U(r, 0, 60);
      for (const w0 of ws) {
        const w = w0 * k, col = jit(r, pick(r, cols), 0.1, 5, 0.18), dl = U(r, -1, 1);
        const sp = Array.from({ length: 16 }, () => [r(), r(), U(r, 1, 2.2), r() < 0.6 ? 1 : 0]);
        const crack = r() < 0.15 ? Array.from({ length: 4 }, () => [r(), r()]) : null;
        wrapX(S, x % S, w, (xx) => {
          const X = xx + J / 2, Y = y + J / 2, BW = w - J, BH = RH - J;
          rr(g, X, Y, BW, BH, 5); g.fillStyle = col; g.fill();
          g.fillStyle = dl > 0 ? `rgba(255,252,245,${0.07 * dl})` : `rgba(70,55,45,${-0.06 * dl})`; g.fill();
          g.fillStyle = 'rgba(255,252,245,0.22)'; g.fillRect(X + 3, Y, BW - 6, 6);
          g.fillStyle = 'rgba(255,252,245,0.10)'; g.fillRect(X, Y + 4, 4, BH - 8);
          g.fillStyle = 'rgba(70,55,45,0.14)'; g.fillRect(X + 3, Y + BH - 5, BW - 6, 5);
          for (const [u, v, s, dark] of sp) {
            g.fillStyle = dark ? 'rgba(95,82,72,0.38)' : 'rgba(255,255,255,0.35)';
            g.beginPath(); g.arc(X + 6 + u * (BW - 12), Y + 8 + v * (BH - 16), s, 0, TAU); g.fill();
          }
          if (crack) {
            g.strokeStyle = 'rgba(110,90,70,0.45)'; g.lineWidth = 1.2; g.beginPath();
            crack.forEach(([u, v], i) => { const px = X + 10 + u * (BW - 20), py = Y + 10 + v * (BH - 20); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
            g.stroke();
          }
        });
        x += w;
      }
    }
    const n = (S / 1024) ** 2;
    for (let i = 0; i < 14 * n; i++) {
      const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 50, 170), dark = r() < 0.75;
      wrap2(S, S, x, y, rad * 1.4, (xx, yy) => blotch(g, xx, yy, rad, 1.4, dark ? '105,82,55' : '255,246,225', dark ? U(r, 0.07, 0.13) : 0.09));
    }
    for (let i = 0; i < 8 * n; i++) {
      const x = U(r, 0, S), y = U(r, 0, S * 0.8), w = U(r, 8, 26), h = U(r, 90, 300);
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, 'rgba(95,75,52,0.14)'); gr.addColorStop(1, 'rgba(95,75,52,0)');
      wrapX(S, x, w, (xx) => { g.fillStyle = gr; g.fillRect(xx, y, w, h); });
    }
    for (let i = 0; i < 160 * n; i++) {
      const x = U(r, 0, S), y = U(r, 0, S), s = U(r, 1.2, 3), d = r() < 0.65;
      g.fillStyle = d ? 'rgba(90,70,50,0.32)' : 'rgba(255,248,230,0.35)';
      g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
    }
  });
  t.repeat.set(1024 / S, 1024 / S);
  return t;
};

export const cobbleHD = () => {
  const t = ctex('cobbleHD', 2048, 2048, (g, r) => {
    const S = 2048, N = 48, CH = S / N, J = 5;
    g.fillStyle = '#867967'; g.fillRect(0, 0, S, S);
    const cols = ['#c4b6a0', '#b8aa93', '#cdc1ab', '#af9f88', '#c7baa3', '#bdb19b', '#b8ad9c'];
    for (let row = 0; row < N; row++) {
      const y = row * CH, ws = [];
      let sum = 0;
      while (sum < S) { const w = U(r, 48, 72); ws.push(w); sum += w; }
      const k = S / sum;
      let x = U(r, 0, 60);
      for (const w0 of ws) {
        const w = w0 * k, col = jit(r, pick(r, cols), 0.1, 6, 0.2), dy = U(r, -1.5, 1.5), rad = U(r, 7, 12);
        const sp = Array.from({ length: 3 }, () => [r(), r(), r() < 0.5 ? 1 : 0]);
        wrapX(S, x % S, w, (xx) => {
          const X = xx + J / 2, Y = y + J / 2 + dy, W = w - J, H = CH - J;
          rr(g, X, Y, W, H, rad); g.fillStyle = col; g.fill();
          g.save(); rr(g, X, Y, W, H, rad); g.clip();
          const gr = g.createLinearGradient(X, Y, X + W * 0.6, Y + H);
          gr.addColorStop(0, 'rgba(255,250,240,0.20)'); gr.addColorStop(0.5, 'rgba(255,250,240,0)'); gr.addColorStop(1, 'rgba(70,58,45,0.16)');
          g.fillStyle = gr; g.fillRect(X, Y, W, H);
          g.restore();
          for (const [u, v, d] of sp) {
            g.fillStyle = d ? 'rgba(90,80,68,0.35)' : 'rgba(255,255,255,0.3)';
            g.beginPath(); g.arc(X + 5 + u * (W - 10), Y + 5 + v * (H - 10), 1.4, 0, TAU); g.fill();
          }
        });
        x += w;
      }
    }
    for (let i = 0; i < 40; i++) {
      const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 60, 220), d = r() < 0.7;
      wrap2(S, S, x, y, rad * 1.3, (xx, yy) => blotch(g, xx, yy, rad, 1.3, d ? '90,70,48' : '255,244,220', d ? U(r, 0.06, 0.12) : 0.1));
    }
    for (let i = 0; i < 260; i++) {
      const x = U(r, 0, S), y = U(r, 0, S), rx = U(r, 2, 5), d = r() < 0.4;
      wrap2(S, S, x, y, 8, (xx, yy) => {
        g.fillStyle = d ? 'rgba(95,78,58,0.55)' : pick(r, ['rgba(245,232,205,0.8)', 'rgba(230,214,185,0.8)']);
        g.beginPath(); g.ellipse(xx, yy, rx, rx * 0.75, 0, 0, TAU); g.fill();
      });
    }
  });
  t.repeat.set(0.5, 0.5);
  return t;
};

export const roofHD = (col = '#9b442d', slate = false) => ctex('roofHD' + col + (slate ? '_s' : ''), 1024, 1024, (g, r) => {
  const S = 1024, C = 64, TW = slate ? 52 : 77;
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  for (let row = 0; row < S / C; row++) {
    const y = row * C, off = (row % 2) * TW / 2 + U(r, -6, 6);
    const n = Math.ceil(S / TW) + 1;
    for (let i = 0; i < n; i++) {
      const x = i * TW - off, tone = U(r, -1, 1);
      const fill = tone > 0 ? `rgba(255,240,225,${0.10 * tone})` : `rgba(60,25,20,${-0.10 * tone})`;
      wrapX(S, x, TW, (xx) => {
        g.fillStyle = fill; g.fillRect(xx, y, TW, C);
        const gr = g.createLinearGradient(xx, 0, xx + TW, 0);
        gr.addColorStop(0, 'rgba(255,240,225,0.12)'); gr.addColorStop(0.55, 'rgba(255,240,225,0)'); gr.addColorStop(1, slate ? 'rgba(20,25,35,0.10)' : 'rgba(60,25,20,0.12)');
        g.fillStyle = gr; g.fillRect(xx, y, TW, C);
        g.fillStyle = slate ? 'rgba(20,25,35,0.25)' : 'rgba(60,25,20,0.22)'; g.fillRect(xx, y, 2, C);
      });
    }
    g.fillStyle = slate ? 'rgba(220,230,245,0.18)' : 'rgba(255,235,220,0.22)'; g.fillRect(0, y + C - 9, S, 3);
    g.fillStyle = slate ? 'rgba(15,20,30,0.32)' : 'rgba(55,22,18,0.32)'; g.fillRect(0, y + C - 5, S, 5);
  }
  for (let i = 0; i < 18; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 40, 120);
    wrap2(S, S, x, y, rad * 1.5, (xx, yy) => blotch(g, xx, yy, rad, 1.5, '70,60,40', 0.08));
  }
});

export const grassHD = () => ctex('grassHD', 1024, 1024, (g, r) => {
  const S = 1024;
  g.fillStyle = '#73b23d'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 120, 320), light = r() > 0.5;
    wrap2(S, S, x, y, rad * 1.4, (xx, yy) => blotch(g, xx, yy, rad, 1.4, light ? '140,198,80' : '92,154,48', 0.35));
  }
  g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 1400; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), h = U(r, 7, 16), lean = U(r, -3, 3), light = r() < 0.4;
    wrap2(S, S, x, y, 20, (xx, yy) => {
      g.strokeStyle = light ? 'rgba(165,218,98,0.35)' : 'rgba(78,138,38,0.45)';
      g.beginPath(); g.moveTo(xx - 3 + lean, yy - h); g.lineTo(xx, yy); g.lineTo(xx + 3 + lean, yy - h * 0.8); g.stroke();
    });
  }
  for (let i = 0; i < 12; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), c = pick(r, ['#f7f3e8', '#f4d24a', '#f3a9bb', '#f7f3e8']);
    wrap2(S, S, x, y, 8, (xx, yy) => {
      g.fillStyle = c; g.beginPath(); g.arc(xx, yy, 3.5, 0, TAU); g.fill();
      g.fillStyle = 'rgba(240,190,60,0.9)'; g.beginPath(); g.arc(xx, yy, 1.3, 0, TAU); g.fill();
    });
  }
});

export const facadeHD = (key, wm, hm, o) => {
  const PX = Math.min(72, 2048 / Math.max(wm, hm));
  const W = Math.round(wm * PX), H = Math.round(hm * PX), m = (v) => v * PX;
  return ctex('facHD' + key, W, H, (g, r) => {
    if (o.brick) {
      g.fillStyle = '#e9d3b4'; g.fillRect(0, 0, W, H);
      const bw = m(0.25), bh = m(0.085);
      for (let y = 0, row = 0; y < H; y += bh, row++) for (let x = -(row % 2) * bw / 2; x < W; x += bw) {
        g.fillStyle = brickCol(r);
        g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
      const n = Math.round((wm * hm) / 12) + 3;
      for (let i = 0; i < n; i++) blotch(g, U(r, 0, W), U(r, 0, H), m(U(r, 0.4, 1.4)), 1.4, '70,40,30', U(r, 0.06, 0.12));
    } else {
      g.fillStyle = o.wall; g.fillRect(0, 0, W, H);
      const n = Math.round((wm * hm) / 3) + 6;
      for (let i = 0; i < n; i++) {
        const light = r() > 0.5;
        blotch(g, U(r, 0, W), U(r, 0, H), m(U(r, 0.4, 1.5)), 1.5, light ? '255,255,255' : '120,90,60', light ? 0.07 : 0.05);
      }
      for (let i = 0; i < 4; i++) {
        let x = U(r, 0, W), y = U(r, 0, H * 0.8);
        g.strokeStyle = 'rgba(120,100,80,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += m(U(r, -0.08, 0.08)); y += m(U(r, 0.04, 0.12)); g.lineTo(x, y); }
        g.stroke();
      }
    }
    const floors = Math.max(1, Math.floor(hm / 2.8));
    const nWin = Math.max(1, Math.floor(wm / 2.2));
    g.fillStyle = 'rgba(70,55,45,0.28)'; g.fillRect(0, H - m(0.45), W, m(0.45));
    g.fillStyle = 'rgba(70,55,45,0.35)'; g.fillRect(0, H - m(0.45), W, 2);
    const timberBeam = (x, y, w, h) => {
      g.fillStyle = '#6e4a30'; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(40,25,15,0.5)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle = 'rgba(255,230,200,0.22)'; g.fillRect(x + 2, y + 2, w - 4, 2);
    };
    if (o.timber) {
      const t = m(0.18);
      timberBeam(0, 0, t, H); timberBeam(W - t, 0, t, H); timberBeam(0, 0, W, t);
      for (let fl = 1; fl < floors; fl++) timberBeam(0, H - m(fl * 2.8) - t / 2, W, t);
      for (let i = 1; i < nWin; i++) timberBeam((i * W) / nWin - t / 2, 0, t, H - m(2.8));
    }
    const door = (cx) => {
      const dw = m(1.1), dh = m(2.1);
      const path = (k) => {
        g.beginPath(); g.moveTo(cx - dw / 2 - k, H); g.lineTo(cx - dw / 2 - k, H - dh + dw / 2);
        g.arc(cx, H - dh + dw / 2, dw / 2 + k, Math.PI, 0); g.lineTo(cx + dw / 2 + k, H); g.closePath();
      };
      path(m(0.1)); g.fillStyle = '#e9e2d4'; g.fill(); g.strokeStyle = 'rgba(60,45,40,0.6)'; g.lineWidth = 1.5; g.stroke();
      path(0); g.fillStyle = '#7a4a2c'; g.fill();
      g.save(); path(0); g.clip();
      for (let x = cx - dw / 2 + m(0.14); x < cx + dw / 2; x += m(0.14)) {
        g.fillStyle = 'rgba(40,20,10,0.45)'; g.fillRect(x - 1, H - dh, 2, dh);
        g.fillStyle = 'rgba(255,225,190,0.15)'; g.fillRect(x + 1, H - dh, 2, dh);
      }
      g.restore();
      path(0); g.strokeStyle = 'rgba(40,25,15,0.7)'; g.lineWidth = 2; g.stroke();
      nail(g, cx + dw / 3, H - dh / 2, m(0.035), '#d9b04a');
    };
    for (let fl = 0; fl < floors; fl++) for (let i = 0; i < nWin; i++) {
      const cx = ((i + 0.5) * W) / nWin, by = H - m(fl * 2.8 + 0.9);
      if (o.door && fl === 0 && i === Math.floor(nWin / 2)) { door(cx); continue; }
      const ww = m(0.85), wh = m(1.25), x0 = cx - ww / 2, y0 = by - wh, tr = m(0.08), sw = m(0.45);
      for (const sx of [x0 - tr - sw - m(0.02), x0 + ww + tr + m(0.02)]) {
        g.fillStyle = o.shutter; g.fillRect(sx, y0, sw, wh);
        const lw = Math.max(1.5, m(0.012));
        for (let ly = y0 + m(0.06); ly < y0 + wh - m(0.04); ly += m(0.06)) {
          g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(sx + m(0.04), ly, sw - m(0.08), lw);
          g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(sx + m(0.04), ly + lw, sw - m(0.08), 1);
        }
        g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = m(0.03); g.strokeRect(sx + m(0.015), y0 + m(0.015), sw - m(0.03), wh - m(0.03));
        g.strokeStyle = 'rgba(40,30,40,0.55)'; g.lineWidth = 1.5; g.strokeRect(sx, y0, sw, wh);
      }
      g.fillStyle = '#f7f2e8'; g.fillRect(x0 - tr, y0 - tr, ww + 2 * tr, wh + 2 * tr);
      const gl = g.createLinearGradient(0, y0, 0, y0 + wh);
      gl.addColorStop(0, '#8d9cdb'); gl.addColorStop(1, '#5761a8');
      g.fillStyle = gl; g.fillRect(x0, y0, ww, wh);
      if (r() < 0.35) {
        g.fillStyle = pick(r, ['#f5c4c8', '#f3e3c6', '#d7e6cf']);
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + ww * 0.42, y0); g.lineTo(x0, y0 + wh * 0.75); g.fill();
        g.beginPath(); g.moveTo(x0 + ww, y0); g.lineTo(x0 + ww * 0.58, y0); g.lineTo(x0 + ww, y0 + wh * 0.75); g.fill();
      }
      g.save(); g.beginPath(); g.rect(x0, y0, ww, wh); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      for (const [a, b] of [[0.3, m(0.07)], [0.58, m(0.035)]]) {
        g.save(); g.translate(x0 + ww * a, y0 + wh * 0.5); g.rotate(Math.PI / 4); g.fillRect(-b / 2, -wh, b, wh * 2); g.restore();
      }
      g.restore();
      g.fillStyle = '#f7f2e8'; g.fillRect(cx - m(0.02), y0, m(0.04), wh); g.fillRect(x0, y0 + wh * 0.45 - m(0.02), ww, m(0.04));
      g.strokeStyle = 'rgba(60,45,40,0.6)'; g.lineWidth = 1.5; g.strokeRect(x0 - tr, y0 - tr, ww + 2 * tr, wh + 2 * tr);
      g.strokeStyle = 'rgba(60,45,40,0.45)'; g.strokeRect(x0, y0, ww, wh);
      g.fillStyle = '#ebe3d4'; g.fillRect(x0 - tr - m(0.06), by + tr, ww + 2 * tr + m(0.12), m(0.07));
      g.fillStyle = 'rgba(60,45,40,0.35)'; g.fillRect(x0 - tr - m(0.06), by + tr + m(0.07), ww + 2 * tr + m(0.12), m(0.03));
    }
  });
};

export const waterMarks = (key, nCrest, nGlint) => ctex('waterMarks' + key, 1024, 1024, (g, r) => {
  const S = 1024;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let i = 0; i < nCrest; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), w = U(r, 18, 44), sag = w * U(r, 0.3, 0.45), lw = U(r, 3, 5), a = U(r, 0, Math.PI);
    wrap2(S, S, x, y, w, (xx, yy) => {
      g.save(); g.translate(xx, yy); g.rotate(a);
      const arc = (dy, col, k) => {
        g.strokeStyle = col; g.lineWidth = lw * k;
        g.beginPath(); g.moveTo(-w / 2, dy); g.quadraticCurveTo(0, dy - sag * 2, w / 2, dy); g.stroke();
      };
      arc(0, 'rgb(255,0,0)', 1);
      arc(lw * 1.5, 'rgb(0,255,0)', 0.9);
      g.restore();
    });
  }
  for (let i = 0; i < nGlint; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), len = U(r, 40, 140), lw = U(r, 1.2, 2.4), a = U(r, 0, Math.PI);
    wrap2(S, S, x, y, len, (xx, yy) => {
      g.save(); g.translate(xx, yy); g.rotate(a); g.strokeStyle = 'rgb(0,0,255)'; g.lineWidth = lw;
      g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke(); g.restore();
    });
  }
  g.globalCompositeOperation = 'source-over';
});
export const waterNear = () => waterMarks('near', 28, 5);
export const waterFar = () => waterMarks('far', 220, 30);

export const CLOUD_DAY = { lit: '#fbf8f1', mid: '#e1e5f3', shade: '#c3cbe9' };
export const CLOUD_GOLD = { lit: '#ffd2a8', mid: '#f2a08f', shade: '#a98fc4' };
export const CLOUD_NIGHT = { lit: '#4b5e82', mid: '#334263', shade: '#202b45' };

export const cloudHD = (seed, pal = CLOUD_DAY) => ctex(`cloudHD_${pal.lit}_${seed}`, 1024, 512, (g) => {
  const r = rng(seed * 7919 + 17);
  const W = 1024, H = 512, base = 400;
  const n = 6 + Math.floor(r() * 4), lobes = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, rad = (60 + 110 * Math.sin(Math.PI * t) ** 0.8) * U(r, 0.75, 1.15);
    lobes.push({ x: 150 + t * 724 + U(r, -30, 30), y: base - rad * U(r, 0.35, 0.65), r: rad });
  }
  for (let i = 0; i < Math.floor(n / 2); i++) {
    const t = U(r, 0.25, 0.75), rad = U(r, 60, 110);
    lobes.push({ x: 150 + t * 724, y: base - 150 - rad * U(r, 0.3, 0.7), r: rad });
  }
  const layer = (dx, dy, k, col, blur) => {
    g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = col; g.beginPath();
    for (const l of lobes) { const x = l.x + dx * l.r, y = l.y + dy * l.r; g.moveTo(x + l.r * k, y); g.arc(x, y, l.r * k, 0, TAU); }
    g.fill(); g.restore();
  };
  layer(0, 0, 1.0, pal.shade, 6);
  layer(-0.04, -0.12, 0.9, pal.mid, 8);
  layer(-0.1, -0.26, 0.72, pal.lit, 10);
  g.globalCompositeOperation = 'destination-in';
  const m = g.createLinearGradient(0, base - 18, 0, base + 6);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
});

export const chainHD = () => ctex('chainHD', 256, 1024, (g) => {
  const F = 64, P = 128;
  g.fillStyle = '#4a5160'; g.fillRect(0, 0, 256, 1024);
  for (let f = 0; f < 4; f++) {
    const cx = f * F + F / 2;
    for (let i = 0; i < 1024 / P; i++) {
      const cy = i * P + P / 2;
      if (i % 2 === 0) {
        g.lineWidth = 15; g.strokeStyle = '#8a93a3'; g.beginPath(); g.ellipse(cx, cy, 22, 58, 0, 0, TAU); g.stroke();
        g.lineWidth = 2.5; g.strokeStyle = '#3a404d';
        for (const d of [-7.5, 7.5]) { g.beginPath(); g.ellipse(cx, cy, 22 + d, 58 + d, 0, 0, TAU); g.stroke(); }
        g.lineWidth = 5; g.strokeStyle = '#e4e6ea'; g.beginPath(); g.ellipse(cx, cy, 22, 58, 0, Math.PI * 1.05, Math.PI * 1.55); g.stroke();
        g.fillStyle = '#fbfaf4'; g.beginPath(); g.arc(cx - 15, cy - 40, 2.5, 0, TAU); g.fill();
      } else {
        rr(g, cx - 8, cy - 62, 16, 124, 8); g.fillStyle = '#7d8696'; g.fill();
        g.strokeStyle = '#3a404d'; g.lineWidth = 2.5; g.stroke();
        g.fillStyle = '#d9dce3'; g.fillRect(cx - 5, cy - 52, 3, 104);
      }
    }
  }
});

// ---------------- Extended HD procedural textures ----------------
export const mossyOverlay = (g, w, h, r, amt = 1) => {
  const sc = w / 512;
  for (let i = 0; i < Math.round(420 * amt); i++) {
    const y = h * (0.4 + 0.6 * Math.pow(r(), 0.5));
    g.fillStyle = hsla(90 + r() * 30, 40, 28 + r() * 16, 0.85);
    g.beginPath(); g.ellipse(r() * w, y, (4 + r() * 10) * sc, (3 + r() * 6) * sc, 0, 0, TAU); g.fill();
  }
  for (let s = 0; s < Math.round(8 * amt); s++) {
    let x = r() * w, y = h;
    for (let k = 0; k < 40; k++) {
      x += (r() - 0.5) * 18 * sc; y -= (8 + r() * 6) * sc;
      g.fillStyle = hsla(100 + r() * 20, 45, 30 + r() * 15);
      g.beginPath(); g.ellipse(x, y, 7 * sc, 5 * sc, r() * 3, 0, TAU); g.fill();
      g.strokeStyle = '#1d2b14'; g.lineWidth = 1.5 * sc; g.stroke();
    }
  }
};

export const rustIronHD = (seed = 14) => ctex(`rustIronHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 13), S = 1024;
  g.fillStyle = '#6e4e3a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = hsla(22 + r() * 14, 34 + r() * 18, 28 + r() * 14, 0.5);
    g.beginPath(); g.ellipse(r() * S, r() * S, 32 + r() * 88, 20 + r() * 56, r() * 3, 0, TAU); g.fill();
  }
  for (let i = 0; i < 130; i++) {
    const x = r() * S, y = r() * S, h = 48 + r() * 180;
    g.fillStyle = hsla(18 + r() * 10, 62, 34 + r() * 12, 0.65);
    g.beginPath(); g.ellipse(x, y + h / 2, 8 + r() * 18, h / 2, 0, 0, TAU); g.fill();
  }
  for (let x = 0; x < S; x += 128) {
    g.fillStyle = 'rgba(28,18,12,0.58)'; g.fillRect(x, 0, 7, S);
    for (let y = 32; y < S; y += 64) {
      g.fillStyle = '#2d1e15'; g.beginPath(); g.arc(x + 24, y, 8, 0, TAU); g.arc(x + 104, y, 8, 0, TAU); g.fill();
      g.fillStyle = '#a47858'; g.beginPath(); g.arc(x + 22, y - 2, 4, 0, TAU); g.arc(x + 102, y - 2, 4, 0, TAU); g.fill();
    }
  }
});

export const wornMetalHD = (seed = 19) => ctex(`wornMetalHD_${seed}`, 512, 512, (g) => {
  const r = rng(seed * 997 + 19), S = 512;
  g.fillStyle = '#c4ccd4'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 3 ? 'rgba(95,102,110,0.32)' : 'rgba(255,255,255,0.4)';
    g.beginPath(); g.ellipse(r() * S, r() * S, 20 + r() * 48, 10 + r() * 28, r() * 3, 0, TAU); g.fill();
  }
  for (let i = 0; i < 16; i++) {
    g.fillStyle = 'rgba(155,74,36,0.58)';
    g.beginPath(); g.ellipse(r() * S, r() * S, 12 + r() * 24, 8 + r() * 16, r() * 3, 0, TAU); g.fill();
  }
});

export const cobbleBoldHD = (seed = 11, hue = 34, sat = 12, lig = 64) => ctex(`cobbleBoldHD_${seed}_${hue}_${sat}_${lig}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 11), S = 1024, bh = 64, bw = 96;
  g.fillStyle = '#474038'; g.fillRect(0, 0, S, S);
  for (let row = 0; row < S / bh; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col <= S / bw + 1; col++) {
      const x = col * bw + off, y = row * bh, L = lig - 8 + r() * 16;
      rr(g, x + 4, y + 4, bw - 8, bh - 8, 14);
      g.fillStyle = hsla(hue + r() * 10 - 5, sat + r() * 6, L); g.fill();
      g.fillStyle = hsla(hue, sat, L + 9, 0.45); g.fillRect(x + 12, y + 8, bw - 28, 8);
      g.fillStyle = hsla(hue, sat, L - 12, 0.35); g.fillRect(x + 12, y + bh - 16, bw - 24, 6);
    }
  }
});

export const parquetHD = (seed = 15) => ctex(`parquetHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 15), S = 1024, w = 128, h = 32;
  g.fillStyle = '#7c4f2b'; g.fillRect(0, 0, S, S);
  for (let row = 0; row < S / h; row++) {
    for (let col = -1; col <= S / w + 1; col++) {
      const x = col * w + (row % 2) * (w / 2), y = row * h, L = 34 + r() * 10;
      g.fillStyle = hsla(28 + r() * 6, 48, L); g.fillRect(x + 2, y + 2, w - 4, h - 4);
      g.fillStyle = 'rgba(42,22,10,0.48)'; g.fillRect(x, y + h - 2, w, 2); g.fillRect(x + w - 2, y, 2, h);
    }
  }
});

export const wainscotHD = (seed = 16) => ctex(`wainscotHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 16), S = 1024;
  g.fillStyle = '#eee3c9'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 48; i++) {
    g.fillStyle = hsla(40, 30, 82 + r() * 8, 0.35);
    g.beginPath(); g.ellipse(r() * S, r() * S, 48 + r() * 80, 28 + r() * 48, 0, 0, TAU); g.fill();
  }
  g.strokeStyle = '#c89b44'; g.lineWidth = 12;
  g.strokeRect(48, 48, 416, 560); g.strokeRect(560, 48, 416, 560);
  g.fillStyle = '#d4c39e'; g.fillRect(0, 680, S, 344);
  g.fillStyle = '#b98f3f'; g.fillRect(0, 672, S, 20);
  g.strokeStyle = '#a8946e'; g.lineWidth = 10;
  g.strokeRect(48, 732, 416, 244); g.strokeRect(560, 732, 416, 244);
});

export const slateRoofHD = (seed = 13) => ctex(`slateRoofHD_${seed}`, 512, 512, (g) => {
  const r = rng(seed * 997 + 13), S = 512;
  g.fillStyle = '#364354'; g.fillRect(0, 0, S, S);
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 10; col++) {
      const x = col * 52 + (row % 2) * 26 - 16, y = row * 32;
      g.fillStyle = hsla(212 + r() * 8 - 4, 22, 27 + r() * 9); g.fillRect(x, y, 48, 30);
      g.fillStyle = 'rgba(18,22,28,0.55)'; g.fillRect(x, y + 28, 48, 4);
      g.fillStyle = 'rgba(170,195,220,0.14)'; g.fillRect(x + 4, y + 4, 40, 6);
    }
  }
});

export const marbleHD = (seed = 10) => ctex(`marbleHD_${seed}`, 512, 1024, (g) => {
  const r = rng(seed * 997 + 10);
  g.fillStyle = '#efe7d6'; g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(160,140,110,0.25)'; g.fillRect(i * 64 + 4, 0, 12, 1024); }
  for (let k = 0; k < 14; k++) {
    g.strokeStyle = 'rgba(150,140,130,0.35)'; g.lineWidth = 3;
    g.beginPath(); let x = r() * 512, y = 0; g.moveTo(x, y);
    while (y < 1024) { x += r() * 60 - 30; y += 40 + r() * 60; g.lineTo(x, y); }
    g.stroke();
  }
});

export const rottenWoodHD = (seed = 3) => ctex(`rottenWoodHD_${seed}`, 512, 1024, (g) => {
  const r = rng(seed * 997 + 3);
  const gr = g.createLinearGradient(0, 0, 0, 1024);
  gr.addColorStop(0, '#6b4a2e'); gr.addColorStop(0.45, '#4f3722'); gr.addColorStop(0.8, '#33281c'); gr.addColorStop(1, '#22231a');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 1024);
  for (let k = 0; k < 60; k++) {
    g.strokeStyle = `rgba(20,12,6,${0.3 + r() * 0.4})`; g.lineWidth = 2 + r() * 5;
    const x = r() * 512; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 20, 300, x - 20, 700, x + r() * 20 - 10, 1024); g.stroke();
  }
  for (let i = 0; i < 240; i++) {
    const y = 650 + Math.pow(r(), 0.6) * 374;
    g.fillStyle = hsla(85 + r() * 25, 45, 26 + r() * 14, 0.85);
    g.beginPath(); g.ellipse(r() * 512, y, 8 + r() * 24, 4 + r() * 9, 0, 0, TAU); g.fill();
  }
  for (let i = 0; i < 10; i++) {
    const x = r() * 512, y = 200 + r() * 740, w = 18 + r() * 44, h = 24 + r() * 58;
    g.fillStyle = '#120c08'; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, TAU); g.fill();
    g.strokeStyle = '#8a6a48'; g.lineWidth = 5; g.beginPath(); g.ellipse(x - 3, y - 3, w, h, 0, 3.6, 5.6); g.stroke();
    g.strokeStyle = '#120c08'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + 12, y - h - 50 - r() * 60); g.moveTo(x, y + h); g.lineTo(x - 10, y + h + 35 + r() * 50); g.stroke();
  }
  for (let i = 0; i < 45; i++) {
    g.fillStyle = `rgba(226,214,180,${0.5 + r() * 0.4})`;
    g.beginPath(); g.ellipse(r() * 512, 150 + r() * 700, 4 + r() * 8, 3 + r() * 5, 0, 0, TAU); g.fill();
  }
});

export const plasterHD = (seed = 8, hue = 40) => ctex(`plasterHD_${seed}_${hue}`, 512, 512, (g) => {
  const r = rng(seed * 997 + 8), S = 512;
  g.fillStyle = hsla(hue, 40, 86); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 48; i++) {
    g.fillStyle = hsla(hue, 30, 76 + r() * 8, 0.5);
    g.beginPath(); g.ellipse(r() * S, r() * S, 20 + r() * 60, 12 + r() * 32, 0, 0, TAU); g.fill();
  }
  g.fillStyle = hsla(hue, 20, 60, 0.45); g.fillRect(0, S - 40, S, 40);
});

export const dirtHD = (seed = 7) => ctex(`dirtHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 7), S = 1024;
  g.fillStyle = '#a88a62'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    g.fillStyle = hsla(30 + r() * 10, 25, 40 + r() * 25, 0.6);
    g.beginPath(); g.ellipse(r() * S, r() * S, 6 + r() * 28, 4 + r() * 16, r() * 3, 0, TAU); g.fill();
  }
});

// ---------------- Bright Stylized Cartoon HD textures ----------------
export const stoneTileBrightHD = (seed = 1) => ctex(`stoneTileBrightHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 101), S = 1024, rows = 8, rh = S / rows, gap = 7;
  const cols = ['#d6bc8c', '#cdb280', '#dec698', '#c6aa78', '#d2b886'];
  g.fillStyle = '#927b5b'; g.fillRect(0, 0, S, S);
  for (let row = 0; row < rows; row++) {
    const y = row * rh, n = 4 + (row % 2), off = (row % 2) * (S / (n * 2));
    const tw = S / n;
    for (let col = -1; col <= n; col++) {
      const x = col * tw + off, c = jit(r, pick(r, cols), 0.06, 3, 0.08);
      wrapX(S, (x + S) % S, tw, (xx) => {
        rr(g, xx + gap / 2, y + gap / 2, tw - gap, rh - gap, 8);
        g.fillStyle = c; g.fill();
        g.fillStyle = 'rgba(255,248,228,0.26)'; g.fillRect(xx + gap / 2 + 6, y + gap / 2 + 2, tw - gap - 12, 6);
        g.fillStyle = 'rgba(115,88,58,0.20)'; g.fillRect(xx + gap / 2 + 6, y + rh - gap / 2 - 6, tw - gap - 12, 5);
      });
    }
  }
  for (let i = 0; i < 18; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 50, 140), warm = r() > 0.45;
    wrap2(S, S, x, y, rad, (xx, yy) => blotch(g, xx, yy, rad, 1.3, warm ? '255,244,216' : '135,108,76', 0.07));
  }
});

export const grassBrightHD = (seed = 1) => ctex(`grassBrightHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 202), S = 1024;
  g.fillStyle = '#56b830'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), rad = U(r, 110, 280), hi = r() > 0.42;
    wrap2(S, S, x, y, rad * 1.4, (xx, yy) => blotch(g, xx, yy, rad, 1.4, hi ? '118,214,68' : '64,154,36', 0.34));
  }
  g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 1200; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), h = U(r, 8, 17), lean = U(r, -3, 3), hi = r() < 0.45;
    wrap2(S, S, x, y, 22, (xx, yy) => {
      g.strokeStyle = hi ? 'rgba(148,228,84,0.50)' : 'rgba(54,126,28,0.45)';
      g.beginPath(); g.moveTo(xx - 3 + lean, yy - h); g.lineTo(xx, yy); g.lineTo(xx + 3 + lean, yy - h * 0.8); g.stroke();
    });
  }
  for (let i = 0; i < 24; i++) {
    const x = U(r, 0, S), y = U(r, 0, S), c = pick(r, ['#fffdf2', '#ffe04d', '#ff5b4a', '#5ab8ff']);
    wrap2(S, S, x, y, 10, (xx, yy) => {
      g.fillStyle = c; g.beginPath(); g.arc(xx, yy, 4.5, 0, TAU); g.fill();
      g.fillStyle = '#ffd038'; g.beginPath(); g.arc(xx, yy, 1.8, 0, TAU); g.fill();
    });
  }
});

export const woodHoneyHD = (seed = 1) => ctex(`woodHoneyHD_${seed}`, 1024, 1024, (g) => {
  const r = rng(seed * 997 + 303), S = 1024, B = 128, GAP = 6;
  const fills = ['#b57a3c', '#c28644', '#a97034', '#bc8140', '#b2783a'];
  for (let i = 0; i < 8; i++) {
    const y = i * B;
    g.save(); g.beginPath(); g.rect(0, y, S, B); g.clip();
    g.fillStyle = jit(r, pick(r, fills), 0.05, 3, 0.08); g.fillRect(0, y, S, B);
    for (let k = 0; k < 10; k++) {
      const hi = r() < 0.35;
      grain(g, r, S, U(r, 0, S), y + U(r, 12, B - 12), U(r, 320, 880), U(r, 1.5, 5), U(r, 1.5, 3),
        hi ? 'rgba(245,216,168,0.24)' : 'rgba(105,58,24,0.28)');
    }
    g.fillStyle = 'rgba(250,226,184,0.28)'; g.fillRect(0, y + GAP / 2 + 1, S, 3);
    g.fillStyle = 'rgba(85,48,20,0.22)'; g.fillRect(0, y + B - GAP / 2 - 6, S, 6);
    const jx = U(r, 90, S - 90);
    g.fillStyle = '#5c381b'; g.fillRect(jx - 2, y, 4, B);
    for (const nx of [jx - 18, jx + 18]) nail(g, nx, y + B * 0.5, 4, '#4e3018');
    g.restore();
    g.fillStyle = '#5c381b'; g.fillRect(0, y - GAP / 2, S, GAP);
  }
});

export const plasterBrightHD = (seed = 1, col = '#efe4cc') => ctex(`plasterBrightHD_${seed}_${col}`, 512, 512, (g) => {
  const r = rng(seed * 997 + 404), S = 512;
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 36; i++) {
    const hi = r() > 0.45;
    wrap2(S, S, U(r, 0, S), U(r, 0, S), 64, (xx, yy) =>
      blotch(g, xx, yy, U(r, 24, 62), 1.4, hi ? '255,252,242' : '175,152,126', 0.08));
  }
});

/** Clone any texture or canvas and layer moss + ivy onto it -> CanvasTexture. */
export const mossy = (src, seed = 5, amt = 1) => {
  const img = src && src.isTexture ? src.image : src;
  const [c, g] = cv(img.width, img.height);
  g.drawImage(img, 0, 0);
  mossyOverlay(g, c.width, c.height, rng(seed * 997 + 5), amt);
  return tex(c, 1, 1);
};

// ---------------- Legacy example/soldier & utility painters ----------------
export function banner() {
  const [c, g] = cv(256, 512);
  g.fillStyle = '#b8282b'; g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#8a1c22'; for (let i = 0; i < 5; i++) g.fillRect(20 + i * 50, 0, 12, 512);
  g.strokeStyle = '#e6b84a'; g.lineWidth = 12; g.strokeRect(14, 14, 228, 484);
  g.fillStyle = '#e6b84a'; g.font = 'bold 66px DejaVu Serif, serif'; g.textAlign = 'center'; g.fillText('SPQR', 128, 300);
  g.lineWidth = 9; g.beginPath(); g.arc(128, 180, 60, 0.4, Math.PI - 0.4, true); g.stroke();
  for (let i = 0; i < 9; i++) { const a = Math.PI + 0.35 + i * 0.3; g.beginPath(); g.ellipse(128 + Math.cos(a) * 60, 180 + Math.sin(a) * 60, 10, 5, a, 0, 7); g.fill(); }
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(i * 32, 512); g.lineTo(i * 32 + 16, 470); g.lineTo(i * 32 + 32, 512); g.fillStyle = '#000'; g.globalCompositeOperation = 'destination-out'; g.fill(); g.globalCompositeOperation = 'source-over'; }
  return c;
}

export function helmetInside() {
  const [c, g] = cv(1024, 1024), r = rng(77);
  const gr = g.createRadialGradient(512, 512, 40, 512, 512, 520); gr.addColorStop(0, '#6d675e'); gr.addColorStop(0.7, '#575148'); gr.addColorStop(1, '#3a352f');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 220; i++) { g.fillStyle = hsla(22 + r() * 12, 55, 28 + r() * 16, 0.35 + r() * 0.4); g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 4 + r() * 26, 3 + r() * 14, r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(30,26,22,${0.2 + r() * 0.3})`; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = r() * 1024, y = r() * 1024; g.moveTo(x, y); g.lineTo(x + r() * 60 - 30, y + r() * 60 - 30); g.stroke(); }
  const lines = ['THE BRIDGE', 'IS NOT', 'SAFE'], ys = [400, 530, 670], sz = [104, 112, 150];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((t, li) => {
    g.font = `bold ${sz[li]}px DejaVu Serif, serif`;
    const w = g.measureText(t).width; let x = 512 - w / 2;
    for (const ch of t) {
      const cw = g.measureText(ch).width, a = (r() - 0.5) * 0.12, dy = (r() - 0.5) * 10;
      g.save(); g.translate(x + cw / 2, ys[li] + dy); g.rotate(a);
      g.fillStyle = '#d6cdbd'; g.fillText(ch, 3, 4);
      g.fillStyle = '#16120f'; g.fillText(ch, 0, 0);
      g.fillStyle = 'rgba(70,60,50,.9)'; g.fillText(ch, -2, -3);
      g.restore(); x += cw;
    }
  });
  g.strokeStyle = '#16120f'; g.lineWidth = 7; g.beginPath(); g.moveTo(330, 765); g.lineTo(700, 760); g.stroke();
  g.strokeStyle = '#cbbfa9'; g.lineWidth = 3; g.beginPath(); g.moveTo(332, 772); g.lineTo(702, 767); g.stroke();
  return c;
}

export function radial(col = '0,0,0', a = 0.55) {
  const [c, g] = cv(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.55, `rgba(${col},${a * 0.6})`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return c;
}

/** Multiply-blend contact shadow texture (white outer -> tinted dark centre for blobMaterial). */
export function contactBlobTex(rgb = [0.62, 0.58, 0.58]) {
  const [c, g] = cv(128, 128);
  const r = Math.round(rgb[0] * 255), grn = Math.round(rgb[1] * 255), b = Math.round(rgb[2] * 255);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, `rgb(${r},${grn},${b})`);
  grad.addColorStop(0.55, `rgb(${Math.round((r + 255) * 0.5)},${Math.round((grn + 255) * 0.5)},${Math.round((b + 255) * 0.5)})`);
  grad.addColorStop(1, 'rgb(255,255,255)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------- RicksClips3000 Hand-Painted Clean Flat Texture Pack ----------------

/** Bright sunlit golden-honey wood planks (L* ~72-76, thin crisp #5a2204 gaps, sunlit bevel lip, subtle nails). */
export const planksRicksHD = (key = 'rc_planks') => ctex(key, 1024, 1024, (g, r) => {
  const boards = 8, bh = 1024 / boards;
  const cols = ['#f3bd65', '#ebae52', '#f7c56e', '#e5a74d', '#f0b75d'];
  g.fillStyle = '#f0b75d'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < boards; i++) {
    const y = i * bh;
    g.fillStyle = cols[i % cols.length]; g.fillRect(0, y, 1024, bh);
    g.fillStyle = 'rgba(255,248,225,0.28)'; g.fillRect(0, y + 3, 1024, 5);
    g.fillStyle = 'rgba(130,65,10,0.16)'; g.fillRect(0, y + bh - 6, 1024, 4);
    g.strokeStyle = 'rgba(145,76,14,0.11)'; g.lineWidth = 2;
    for (let s = 0; s < 3; s++) {
      const sy = y + 18 + r() * (bh - 36);
      g.beginPath(); g.moveTo(0, sy);
      g.bezierCurveTo(340, sy + (r() - 0.5) * 8, 680, sy + (r() - 0.5) * 8, 1024, sy);
      g.stroke();
    }
    g.fillStyle = '#5a2204'; g.fillRect(0, y, 1024, 4.5);
    const jx = Math.floor((0.18 + ((i * 0.37) % 0.65)) * 1024);
    g.fillRect(jx, y, 4, bh);
    g.fillStyle = '#4a1d06';
    for (const nx of [jx - 16, jx + 18]) {
      g.beginPath(); g.arc(nx, y + bh * 0.28, 3.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(nx, y + bh * 0.72, 3.2, 0, Math.PI * 2); g.fill();
    }
  }
});

/** Clean warm limestone blocks (L* 65-73, thin crisp mortar, soft top bevel, subtle speckles). */
export const stoneRicksHD = (key = 'rc_stone', palette = ['#e4d7c8', '#d8cab8', '#ece2d5', '#cfc1b0'], mortar = '#8b7b6e') =>
  ctex(key, 1024, 1024, (g, r) => {
    g.fillStyle = mortar; g.fillRect(0, 0, 1024, 1024);
    const rows = 8, rh = 1024 / rows, cols = 4, bw = 1024 / cols;
    for (let row = 0; row < rows; row++) {
      const off = (row % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + off, y = row * rh;
        g.fillStyle = palette[(row * 5 + c + 12) % palette.length];
        g.fillRect(x + 3.5, y + 3.5, bw - 7, rh - 7);
        g.fillStyle = 'rgba(255,252,245,0.26)'; g.fillRect(x + 4, y + 4, bw - 8, 6);
        g.fillStyle = 'rgba(95,80,70,0.14)'; g.fillRect(x + 4, y + rh - 9, bw - 8, 5);
      }
    }
    for (let i = 0; i < 200; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(255,250,242,0.22)' : 'rgba(105,92,82,0.14)';
      g.fillRect(r() * 1024, r() * 1024, 3, 3);
    }
  });

/** Pastel painted clapboard siding with crisp thin lap lines (aqua/cream/salmon). */
export const clapboardRicksHD = (key = 'rc_aqua', base = '#a4cec8', lineCol = '#689396') =>
  ctex(key, 512, 512, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    const n = 14, h = 512 / n;
    for (let i = 0; i < n; i++) {
      const y = i * h;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)'; g.fillRect(0, y, 512, h);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, y + 2, 512, 3);
      g.fillStyle = lineCol; g.fillRect(0, y, 512, 2.5);
    }
  });

/** Warm clean terracotta/slate roof tiles with soft joints (no heavy black per-tile outline). */
export const roofRicksHD = (key = 'rc_roof', base = '#df8a74', alt = '#cc7762', joint = '#a45746') =>
  ctex(key, 512, 512, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    const rows = 10, cols = 8, rh = 512 / rows, cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + off, y = r * rh;
        g.fillStyle = (r + c) % 3 === 0 ? alt : base; g.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        g.fillStyle = 'rgba(255,235,220,0.18)'; g.fillRect(x + 2, y + 2, cw - 4, 4);
        g.strokeStyle = joint; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x, y + rh - 2); g.quadraticCurveTo(x + cw * 0.5, y + rh + 5, x + cw, y + rh - 2); g.stroke();
      }
    }
  });

/** Vibrant sunlit spring meadow grass with broad clean painterly patches. */
export const grassRicksHD = () => ctex('rc_grass', 1024, 1024, (g, r) => {
  g.fillStyle = '#89c742'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 46; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 80 + r() * 170;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() > 0.45 ? 'rgba(176,226,90,0.34)' : 'rgba(90,164,44,0.28)');
    gr.addColorStop(1, 'rgba(137,199,66,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 320; i++) {
    const x = r() * 1024, y = r() * 1024;
    g.fillStyle = r() > 0.5 ? 'rgba(82,150,36,0.35)' : 'rgba(196,236,112,0.35)';
    g.beginPath(); g.ellipse(x, y, 5 + r() * 9, 2.5 + r() * 3, (r() - 0.5) * 0.5, 0, Math.PI * 2); g.fill();
  }
});

/** Painterly turquoise-cerulean sea with sparse white wave crests. */
export const waterRicksHD = () => ctex('rc_water', 1024, 1024, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 1024);
  gr.addColorStop(0, '#1e69b5'); gr.addColorStop(0.45, '#2092c8'); gr.addColorStop(1, '#2db8d0');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 24; i++) {
    const y = r() * 1024, w = 140 + r() * 260, x = r() * 1024;
    g.fillStyle = r() > 0.5 ? 'rgba(128,236,248,0.24)' : 'rgba(16,68,128,0.18)';
    g.beginPath(); g.ellipse(x, y, w * 0.5, 10 + r() * 14, 0, 0, Math.PI * 2); g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 44; i++) {
    const x = r() * 940 + 40, y = r() * 960 + 30, len = 36 + r() * 72;
    g.strokeStyle = 'rgba(232,252,255,0.82)'; g.lineWidth = 3 + r() * 3;
    g.beginPath(); g.moveTo(x - len * 0.5, y); g.quadraticCurveTo(x, y - 6 - r() * 5, x + len * 0.5, y); g.stroke();
  }
});

/** Blue-violet reflective window glass with clean diagonal glints. */
export const windowGlassRicksHD = () => ctex('rc_glass', 256, 256, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#6e79b2'); gr.addColorStop(1, '#92a2d4');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(230,244,255,0.52)';
  g.beginPath(); g.moveTo(40, 0); g.lineTo(95, 0); g.lineTo(0, 125); g.lineTo(0, 70); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(135, 0); g.lineTo(165, 0); g.lineTo(0, 215); g.lineTo(0, 180); g.closePath(); g.fill();
});

/** Alpha-cutout hand-painted 2D grass blade tuft texture for InstancedMesh meadows. */
export const grassTuftTex = () => ctex('rc_grass_tuft', 128, 128, (g) => {
  g.clearRect(0, 0, 128, 128);
  const blades = [
    [64, 124, 24, 52, 34, 88, '#5ea228'], [64, 124, 42, 26, 48, 72, '#6eb630'],
    [64, 124, 68, 14, 66, 68, '#84cc3e'], [64, 124, 90, 30, 82, 74, '#6eb630'],
    [64, 124, 108, 56, 94, 90, '#589a24'],
  ];
  for (const [x0, y0, tx, ty, cx, cy, col] of blades) {
    g.fillStyle = col; g.strokeStyle = '#366816'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x0 - 8, y0); g.quadraticCurveTo(cx - 5, cy, tx, ty);
    g.quadraticCurveTo(cx + 6, cy + 4, x0 + 8, y0); g.closePath(); g.fill(); g.stroke();
  }
});

/** Alpha-cutout hand-painted wildflower cluster texture for InstancedMesh meadows. */
export const flowerTuftTex = (petalCol = '#e84a3d') => ctex(`rc_fl_${petalCol}`, 128, 128, (g) => {
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = '#4e9122'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(64, 122); g.quadraticCurveTo(58, 86, 64, 52); g.stroke();
  g.beginPath(); g.moveTo(64, 122); g.quadraticCurveTo(38, 92, 30, 68); g.stroke();
  g.beginPath(); g.moveTo(64, 122); g.quadraticCurveTo(90, 94, 98, 72); g.stroke();
  for (const [fx, fy, fr] of [[64, 44, 18], [30, 62, 13], [98, 66, 13]]) {
    g.fillStyle = petalCol; g.strokeStyle = '#2d1c2e'; g.lineWidth = 3;
    g.beginPath(); g.arc(fx, fy, fr, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#fff5b0'; g.beginPath(); g.arc(fx, fy, fr * 0.35, 0, Math.PI * 2); g.fill();
  }
});

/** Soft additive volumetric light-shaft gradient texture (god-rays / window beams / lamp cones). */
export const lightBeamTex = (rgb = '255,210,132', peak = 0.22) => ctex(`rc_beam_${rgb}_${peak}`, 256, 512, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, `rgba(${rgb},${peak})`);
  gr.addColorStop(0.55, `rgba(${rgb},${(peak * 0.44).toFixed(3)})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
  g.globalCompositeOperation = 'destination-in';
  const hx = g.createLinearGradient(0, 0, 256, 0);
  hx.addColorStop(0, 'rgba(255,255,255,0)'); hx.addColorStop(0.28, 'rgba(255,255,255,1)');
  hx.addColorStop(0.72, 'rgba(255,255,255,1)'); hx.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hx; g.fillRect(0, 0, 256, 512);
});

/** Layered painterly cartoon hearth/torch flame sprite texture. */
export const fireRicksTex = () => ctex('rc_fire', 256, 256, (g) => {
  g.clearRect(0, 0, 256, 256);
  const tongue = (cx, by, w, h, col) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(cx - w, by);
    g.bezierCurveTo(cx - w * 1.1, by - h * 0.55, cx - w * 0.25, by - h * 0.85, cx, by - h);
    g.bezierCurveTo(cx + w * 0.25, by - h * 0.85, cx + w * 1.1, by - h * 0.55, cx + w, by);
    g.closePath(); g.fill();
  };
  tongue(128, 240, 96, 175, '#ff5b14'); tongue(82, 240, 56, 130, '#ff6e1c');
  tongue(176, 240, 58, 138, '#ff6e1c'); tongue(128, 240, 66, 136, '#ffa822');
  tongue(128, 240, 38, 86, '#fff088');
});

// ---------------- Painterly Maquette Materials, Halo & Contact Blobs ----------------
const _hasDom = () => typeof document !== 'undefined' && typeof document.createElement === 'function';
const _hexStr = (c) => '#' + c.getHexString();
const _prnd = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const _paintedWoodCache = new Map();
const _paintedStoneCache = new Map();

/** Hand-painted wood planks MeshStandardMaterial (bevel highlights, grain, nails, joint-only bump map, box projection). */
export function paintedWoodMat(o = {}) {
  const M = o.metros ?? 1.8;
  const caja = o.caja !== false;
  let col = null, bump = null;
  if (_hasDom()) {
    const key = JSON.stringify({
      base: o.base || '#cf9354', junta: o.junta || null, px: o.px ?? 1024, metros: M,
      ancho: o.ancho ?? 0.22, largo: o.largo ?? 2.2, variacion: o.variacion ?? 0.07,
      juntaAncho: o.juntaAncho ?? 0.012, canto: o.canto ?? 0.22, veta: o.veta ?? 1,
      clavos: o.clavos !== false, vertical: Boolean(o.vertical), semilla: o.semilla ?? 7,
    });
    let T = _paintedWoodCache.get(key);
    if (!T) {
      const W = o.px ?? 1024, n = Math.max(2, Math.round(M / (o.ancho ?? 0.22))), a = W / n, ppm = W / M;
      const R = _prnd(((o.semilla ?? 7) * 7919) % 2147483646 || 1);
      const [c, g] = cv(W, W);
      const [b, gb] = cv(W, W);
      gb.fillStyle = '#fff'; gb.fillRect(0, 0, W, W);

      const base = new THREE.Color(o.base || '#cf9354');
      const jun = o.junta ? new THREE.Color(o.junta) : base.clone().multiplyScalar(0.26);
      const vari = o.variacion ?? 0.07, jA = Math.max(3, (o.juntaAncho ?? 0.012) * ppm), canto = o.canto ?? 0.22;
      const hsl = { h: 0, s: 0, l: 0 }; base.getHSL(hsl);
      const largo = (o.largo ?? 2.2) * ppm;
      const wrap = (x0, x1, fn) => { fn(x0, x1); fn(x0 - W, x1 - W); fn(x0 + W, x1 + W); };

      for (let i = 0; i < n; i++) {
        const y0 = i * a, cortes = [];
        const m = largo > 0 ? Math.max(1, Math.round(W / largo)) : 0, off = R() * (W / Math.max(1, m));
        if (m) {
          for (let j = 0; j < m; j++) cortes.push(off + (j + (R() - 0.5) * 0.3) * (W / m));
          cortes.push(cortes[0] + W);
        } else {
          cortes.push(0, W);
        }
        for (let k = 0; k < cortes.length - 1; k++) {
          const x0 = cortes[k], x1 = cortes[k + 1];
          const cl = base.clone().setHSL(
            hsl.h + (R() - 0.5) * 0.014,
            hsl.s * (0.93 + 0.12 * R()),
            Math.min(0.9, hsl.l * (1 + (R() - 0.5) * 2 * vari)),
          );
          wrap(x0, x1, (u0, u1) => {
            const gr = g.createLinearGradient(u0, 0, u1, 0);
            gr.addColorStop(0, _hexStr(cl.clone().multiplyScalar(0.96)));
            gr.addColorStop(0.5, _hexStr(cl));
            gr.addColorStop(1, _hexStr(cl.clone().multiplyScalar(1.03)));
            g.fillStyle = gr; g.fillRect(u0, y0, u1 - u0, a);
            g.fillStyle = `rgba(255,242,216,${canto})`; g.fillRect(u0, y0 + jA * 0.5, u1 - u0, Math.max(3, a * 0.075));
            g.fillStyle = `rgba(55,28,12,${canto * 0.48})`; g.fillRect(u0, y0 + a - jA * 0.5 - Math.max(3, a * 0.06), u1 - u0, Math.max(3, a * 0.06));
          });
          const nv = Math.round((o.veta ?? 1) * (2 + R() * 2.2));
          for (let v = 0; v < nv; v++) {
            const yv = y0 + a * (0.2 + 0.6 * R()), amp = a * (0.04 + 0.07 * R()), fase = R() * TAU, lam = (0.45 + 0.55 * R()) * W;
            const s0 = x0 + (x1 - x0) * R() * 0.35, s1 = x1 - (x1 - x0) * R() * 0.25, al = 0.22 + 0.18 * R();
            wrap(s0, s1, (u0, u1) => {
              g.strokeStyle = `rgba(${Math.round(jun.r * 230)},${Math.round(jun.g * 230)},${Math.round(jun.b * 230)},${al})`;
              g.lineWidth = Math.max(1.5, W / 420) * (0.8 + 0.5 * R()); g.lineCap = 'round'; g.beginPath();
              for (let x = u0; x <= u1; x += 8) {
                const y = yv + amp * Math.sin(((x - u0) / lam) * TAU + fase);
                if (x === u0) g.moveTo(x, y); else g.lineTo(x, y);
              }
              g.stroke();
            });
          }
          if (m) wrap(x0, x1, (u0) => {
            g.fillStyle = _hexStr(jun); g.fillRect(u0 - jA * 0.5, y0, jA, a);
            gb.fillStyle = '#000'; gb.fillRect(u0 - jA * 0.5, y0, jA, a);
            g.fillStyle = `rgba(255,240,215,${canto * 0.8})`; g.fillRect(u0 + jA * 0.5, y0, Math.max(2, jA * 0.6), a);
            if (o.clavos !== false) {
              for (const f of [0.28, 0.72]) for (const dx of [-1, 1]) {
                const cx = u0 + dx * Math.max(jA * 2.2, a * 0.14), cy = y0 + a * f, r = Math.max(2.2, a * 0.036);
                g.fillStyle = _hexStr(jun.clone().multiplyScalar(0.8)); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
                g.fillStyle = 'rgba(255,245,225,0.4)'; g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.3, r * 0.35, 0, TAU); g.fill();
              }
            }
          });
        }
        g.fillStyle = _hexStr(jun); g.fillRect(0, y0 - jA * 0.5, W, jA); if (i === 0) g.fillRect(0, W - jA * 0.5, W, jA);
        gb.fillStyle = '#000'; gb.fillRect(0, y0 - jA * 0.5, W, jA); if (i === 0) gb.fillRect(0, W - jA * 0.5, W, jA);
      }
      const [bb, gbb] = cv(W, W);
      gbb.filter = `blur(${Math.max(1, jA * 0.55)}px)`; gbb.drawImage(b, 0, 0);
      const mk = (cnv, srgb) => {
        const t = new THREE.CanvasTexture(cnv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      const tCol = mk(c, true), tBump = mk(bb, false);
      if (o.vertical) { for (const t of [tCol, tBump]) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; } }
      T = { col: tCol, bump: tBump };
      _paintedWoodCache.set(key, T);
    }
    col = T.col;
    bump = T.bump;
  }
  const m = new THREE.MeshStandardMaterial({
    color: col ? '#ffffff' : (o.base || '#cf9354'),
    map: col, bumpMap: bump, bumpScale: o.relieve ?? 0.035,
    roughness: o.rugo ?? 0.80, metalness: 0, envMapIntensity: o.env ?? 0.32,
  });
  if (caja) {
    const U = { uEsc: { value: 1 / M } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uEsc;\n' + sh.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        { vec3 an = abs(normal); vec2 q = an.x > an.y && an.x > an.z ? position.zy : (an.y > an.z ? position.xz : position.xy);
          q *= uEsc;
          #ifdef USE_MAP
            vMapUv = (mapTransform * vec3(q, 1.0)).xy;
          #endif
          #ifdef USE_BUMPMAP
            vBumpMapUv = (bumpMapTransform * vec3(q, 1.0)).xy;
          #endif
        }`,
      );
    };
    m.customProgramCacheKey = () => 'paintedWoodBox';
  }
  return m;
}

/** Hand-painted stone / plaster MeshStandardMaterial (soft horizontal strata + meandering vertical cracks + painted light lip). */
export function paintedStoneMat(o = {}) {
  const M = o.metros ?? 4.5;
  const caja = o.caja !== false;
  let col = null;
  if (_hasDom()) {
    const key = JSON.stringify({
      base: o.base || '#d4c3aa', px: o.px ?? 1024, grietas: o.grietas ?? 14, semilla: o.semilla ?? 3,
    });
    col = _paintedStoneCache.get(key);
    if (!col) {
      const W = o.px ?? 1024, R = _prnd(((o.semilla ?? 3) * 7919) % 2147483646 || 1);
      const base = new THREE.Color(o.base || '#d4c3aa');
      const osc = base.clone().multiplyScalar(0.62);
      const cla = base.clone().lerp(new THREE.Color('#fff1dc'), 0.35);
      const [c, g] = cv(W, W);
      g.fillStyle = _hexStr(base); g.fillRect(0, 0, W, W);
      for (let i = 0; i < 9; i++) {
        const y = R() * W, h = W * (0.03 + 0.08 * R()), k = R() < 0.5 ? osc : cla;
        g.fillStyle = `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${0.12 + 0.1 * R()})`;
        for (const dy of [0, -W, W]) g.fillRect(0, y + dy, W, h);
      }
      const ng = o.grietas ?? 14;
      for (let i = 0; i < ng; i++) {
        const x0 = R() * W, y0 = R() * W, L = W * (0.3 + 0.6 * R()), amp = W * 0.015 * (0.5 + R());
        const w = Math.max(2, W / 300) * (0.7 + 1.3 * R());
        for (const dx of [0, -W, W]) for (const dy of [0, -W, W]) {
          g.lineCap = 'round';
          g.lineWidth = w;
          g.strokeStyle = `rgba(${Math.round(osc.r * 230)},${Math.round(osc.g * 230)},${Math.round(osc.b * 230)},0.55)`;
          g.beginPath();
          for (let y = 0; y <= L; y += 10) {
            const x = x0 + dx + amp * Math.sin(y / (W * 0.07) + i);
            if (y === 0) g.moveTo(x, y0 + dy + y); else g.lineTo(x, y0 + dy + y);
          }
          g.stroke();
          g.lineWidth = w * 0.6;
          g.strokeStyle = `rgba(${Math.round(cla.r * 255)},${Math.round(cla.g * 255)},${Math.round(cla.b * 255)},0.35)`;
          g.beginPath();
          for (let y = 0; y <= L; y += 10) {
            const x = x0 + dx + w * 1.4 + amp * Math.sin(y / (W * 0.07) + i);
            if (y === 0) g.moveTo(x, y0 + dy + y); else g.lineTo(x, y0 + dy + y);
          }
          g.stroke();
        }
      }
      col = new THREE.CanvasTexture(c);
      col.wrapS = col.wrapT = THREE.RepeatWrapping;
      col.anisotropy = 8;
      col.colorSpace = THREE.SRGBColorSpace;
      _paintedStoneCache.set(key, col);
    }
  }
  const m = new THREE.MeshStandardMaterial({
    color: col ? '#ffffff' : (o.base || '#d4c3aa'),
    map: col, roughness: o.rugo ?? 0.90, metalness: 0, envMapIntensity: o.env ?? 0.28,
  });
  if (caja) {
    const U = { uEsc: { value: 1 / M } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uEsc;\n' + sh.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        { vec3 an = abs(normal); vec2 q = an.x > an.y && an.x > an.z ? position.zy : (an.y > an.z ? position.xz : position.xy);
          #ifdef USE_MAP
            vMapUv = q * uEsc;
          #endif
        }`,
      );
    };
    m.customProgramCacheKey = () => 'paintedStoneBox';
  }
  return m;
}

let _haloTexCache = null;
/** Cached soft radial sprite texture for additive lantern/sun/fire halos (use with AdditiveBlending). */
export function texHalo() {
  if (_haloTexCache) return _haloTexCache;
  if (!_hasDom()) return null;
  const [c, g] = cv(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.12, 'rgba(255,255,255,0.62)');
  gr.addColorStop(0.32, 'rgba(255,255,255,0.24)');
  gr.addColorStop(0.65, 'rgba(255,255,255,0.06)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  _haloTexCache = new THREE.CanvasTexture(c);
  _haloTexCache.colorSpace = THREE.SRGBColorSpace;
  return _haloTexCache;
}

let _softBlobTexCache = null;
/** Soft radial contact-shadow decal placed on NOINK with polygonOffset to ground feet, props, and furniture cleanly. */
export function makeContactBlob(parent, x, y, z, rx, rz, opacity = 0.42, color = '#243054') {
  if (!_softBlobTexCache && _hasDom()) {
    const [c, g] = cv(128, 128);
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.32, 'rgba(255,255,255,0.52)');
    gr.addColorStop(0.68, 'rgba(255,255,255,0.16)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    _softBlobTexCache = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    alphaMap: _softBlobTexCache,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * rx, 2 * rz), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y + 0.008, z);
  m.layers.set(NOINK);
  m.userData.depthSkip = true;
  m.renderOrder = 1;
  if (parent) parent.add(m);
  return m;
}
