// usage: node render.mjs <outdir> <frames: "a-b" or "1,2,3"> [step] [quality]
// env: SCALE=1.3333333333333333 default (2K 1440x2560; reads meta.json scale if present; 0.5 preview, 1 for 1080p), RENDER_BACKEND=gpu|cpu, WORKERS=N, RESUME=1, HASH=#nd|#e, PBR_DIR=..., CHROME_PATH=...
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const [,, outdir, spec, step = '1', qual = '0.96'] = process.argv;
if (!outdir || !spec) {
  console.error('Usage: node render.mjs <outdir> <frames: "a-b" or "1,2,3"> [step] [quality]');
  process.exit(1);
}

const readMetaScale = () => {
  try {
    const m = JSON.parse(fs.readFileSync(path.resolve('meta.json'), 'utf8').replace(/^\uFEFF/, ''));
    const s = Number(m.scale);
    if (Number.isFinite(s) && s > 0) return s;
  } catch {}
  return null;
};
const scale = process.env.SCALE !== undefined && process.env.SCALE !== ''
  ? Number(process.env.SCALE)
  : (readMetaScale() ?? (4 / 3));
if (!Number.isFinite(scale) || scale <= 0) {
  console.error(`Invalid SCALE="${process.env.SCALE}"`);
  process.exit(1);
}
const vw = Math.round(1080 * scale);
const vh = Math.round(1920 * scale);

fs.mkdirSync(outdir, { recursive: true });
let frames = [];
for (const part of spec.split(',')) {
  if (part.includes('-')) {
    const [a, b] = part.split('-').map(Number);
    for (let f = a; f <= b; f += +step) frames.push(f);
  } else frames.push(+part);
}
if (process.env.RESUME) {
  frames = frames.filter((f) => !fs.existsSync(path.join(outdir, `f${String(f).padStart(4, '0')}.jpg`)));
}
if (!frames.length) { console.log('done 0 frames (all cached)'); process.exit(0); }

const root = process.env.WEB ? path.resolve(process.env.WEB) : path.resolve('web');
const workDir = path.resolve('work');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const findSharedPbrDir = () => {
  if (process.env.PBR_DIR && fs.existsSync(process.env.PBR_DIR)) return path.resolve(process.env.PBR_DIR);
  const kitRootFile = path.resolve('.kitroot');
  if (fs.existsSync(kitRootFile)) {
    const kr = fs.readFileSync(kitRootFile, 'utf8').trim();
    const cand = path.join(kr, 'vendor', 'pbr');
    if (fs.existsSync(cand)) return path.resolve(cand);
  }
  const sibling = path.resolve(__dirname, '..', 'vendor', 'pbr');
  if (fs.existsSync(sibling)) return sibling;
  let cur = process.cwd();
  for (let i = 0; i < 6; i++) {
    const cand = path.join(cur, 'kit', 'vendor', 'pbr');
    if (fs.existsSync(cand)) return path.resolve(cand);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
};
const sharedPbrDir = findSharedPbrDir();
const sharedAssetsDir = sharedPbrDir ? path.resolve(sharedPbrDir, '..', 'assets') : null;

const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
};

const safeResolve = (baseDir, relPath) => {
  const full = path.resolve(baseDir, '.' + (relPath.startsWith('/') ? relPath : '/' + relPath));
  if (!full.startsWith(baseDir + path.sep) && full !== baseDir) return null;
  return full;
};

let saved = 0;
const srv = http.createServer((q, s) => {
  const url = new URL(q.url, 'http://localhost');
  if (q.method === 'POST' && url.pathname === '/_frame') {
    const fStr = url.searchParams.get('f') || '';
    if (!/^\d+$/.test(fStr)) { s.writeHead(400); return s.end(); }
    const dst = path.join(outdir, `f${fStr.padStart(4, '0')}.jpg`);
    const ws = fs.createWriteStream(dst);
    q.pipe(ws);
    ws.on('finish', () => { saved++; s.writeHead(204); s.end(); });
    ws.on('error', () => { s.writeHead(500); s.end(); });
    return;
  }
  const rel = decodeURIComponent(url.pathname);
  if (rel === '/favicon.ico') { s.writeHead(204); return s.end(); }

  let p = safeResolve(root, rel);
  if (!p) { s.writeHead(403); return s.end(); }

  // Zero-copy /pbr/* & /assets/* routes: project web/ overrides kit/vendor/.
  if ((!fs.existsSync(p) || fs.statSync(p).isDirectory()) && rel.startsWith('/pbr/') && sharedPbrDir) {
    const pbrSub = rel.slice('/pbr'.length);
    const shared = safeResolve(sharedPbrDir, pbrSub);
    if (!shared) { s.writeHead(403); return s.end(); }
    p = shared;
  } else if ((!fs.existsSync(p) || fs.statSync(p).isDirectory()) && rel.startsWith('/assets/') && sharedAssetsDir && fs.existsSync(sharedAssetsDir)) {
    const assetSub = rel.slice('/assets'.length);
    const shared = safeResolve(sharedAssetsDir, assetSub);
    if (!shared) { s.writeHead(403); return s.end(); }
    p = shared;
  } else if ((!fs.existsSync(p) || fs.statSync(p).isDirectory()) && rel.startsWith('/work/') && fs.existsSync(workDir)) {
    const workSub = rel.slice('/work'.length);
    const localWork = safeResolve(workDir, workSub);
    if (!localWork) { s.writeHead(403); return s.end(); }
    p = localWork;
  }

  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(s);
}).listen(0);
await new Promise((r) => srv.on('listening', r));
const baseUrl = `http://localhost:${srv.address().port}`;

const findChrome = () => {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')
    : path.join(process.env.HOME || '', '.cache', 'ms-playwright');
  if (fs.existsSync(cache)) {
    const dirs = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    const rels = ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'];
    for (const d of dirs) for (const r of rels) { const exe = path.join(cache, d, r); if (fs.existsSync(exe)) return exe; }
  }
  try { const exe = chromium.executablePath(); if (exe && fs.existsSync(exe)) return exe; } catch {}
  return undefined;
};

const executablePath = findChrome();
const cpuArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const gpuArgs = process.platform === 'win32'
  ? ['--headless=new', '--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist']
  : ['--headless=new', '--ignore-gpu-blocklist'];

const launchBrowser = async (mode) => {
  const args = mode === 'gpu' ? gpuArgs : cpuArgs;
  const opts = executablePath ? { headless: true, executablePath, args } : { headless: true, args };
  return chromium.launch(opts);
};

const openPage = async (b) => {
  const pg = await b.newPage({ viewport: { width: vw, height: vh } });
  pg.on('console', (m) => console.log('PAGE', m.text()));
  pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.goto(`${baseUrl}/index.html?scale=${scale}${process.env.HASH || ''}`);
  await pg.waitForFunction(() => window.ready || window.err, null, { timeout: 180000 });
  const err = await pg.evaluate(() => window.err);
  if (err) throw new Error('page error: ' + err);
  return pg;
};

const wantCpu = (process.env.RENDER_BACKEND || 'gpu').toLowerCase() === 'cpu';
let mode = wantCpu ? 'cpu' : 'gpu';
let b, firstPg;
try {
  b = await launchBrowser(mode);
  firstPg = await openPage(b);
} catch (e) {
  if (b) await b.close().catch(() => {});
  if (mode === 'cpu') throw e;
  console.log('GPU init failed, falling back to CPU SwiftShader:', e.message.split('\n')[0]);
  mode = 'cpu';
  b = await launchBrowser('cpu');
  firstPg = await openPage(b);
}

const info = await firstPg.evaluate(() => {
  const gl = document.getElementById('c')?.getContext('webgl2') || document.getElementById('c')?.getContext('webgl');
  let renderer = 'unknown';
  if (gl) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }
  return { renderer, renderMode: window.RENDER_MODE || 'A' };
});
console.log(`scale=${scale} (${vw}x${vh}) mode=${info.renderMode} backend=${mode} renderer="${info.renderer}"`);

const defaultWorkers = mode === 'gpu' ? 2 : 1;
const numWorkers = Math.max(1, Math.min(frames.length, +(process.env.WORKERS || defaultWorkers)));
const pages = [firstPg];
for (let i = 1; i < numWorkers; i++) pages.push(await openPage(b));

// Contiguous chunks per worker preserve each tab's Card texture cache locality across consecutive frames.
const chunks = Array.from({ length: numWorkers }, (_, i) => {
  const a = Math.floor((i * frames.length) / numWorkers);
  const z = Math.floor(((i + 1) * frames.length) / numWorkers);
  return frames.slice(a, z);
});

const runAudit = process.env.AUDIT === '1' || (process.env.AUDIT !== '0' && frames.length <= 60);
let auditFailed = false;
if (runAudit) {
  const camAudit = await firstPg.evaluate(() => (typeof window.auditCameras === 'function' ? window.auditCameras() : null));
  if (camAudit && Array.isArray(camAudit.reports) && camAudit.reports.length) {
    if (camAudit.ok) {
      console.log(`CAM AUDIT OK (${camAudit.reports.length} shots: 0 shakes, 0 jumps, <=1 peak/shot)`);
    } else {
      auditFailed = true;
      for (const msg of camAudit.failures.slice(0, 20)) console.log(`CAM AUDIT WARN: ${msg}`);
    }
  }
}

const t0 = Date.now();
const workerAudits = await Promise.all(pages.map((pg, idx) => pg.evaluate(async ([list, q, doAudit]) => {
  if (window.location.hash === '#nd') window.DEBUG_ND = 1;
  if (window.location.hash === '#e') window.DEBUG_E = 1;
  const c = document.getElementById('c');
  const inflight = [];
  const warns = [];
  for (const f of list) {
    window.renderFrame(f);
    if (doAudit && typeof window.auditFrame === 'function') {
      const a = window.auditFrame();
      if (a && (a.collisions?.length || a.reachOverflows?.length || a.framing?.length || a.footSinks?.length)) {
        warns.push({ f, ...a });
      }
    }
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    const req = fetch(`/_frame?f=${f}`, { method: 'POST', body: blob }).then((r) => {
      if (!r.ok) throw new Error(`save frame ${f} HTTP ${r.status}`);
    });
    inflight.push(req);
    if (inflight.length >= 4) await inflight.shift();
  }
  await Promise.all(inflight);
  return warns;
}, [chunks[idx], +qual, runAudit])));

if (runAudit) {
  const warns = workerAudits.flat().sort((a, b) => a.f - b.f);
  if (warns.length) {
    auditFailed = true;
    for (const w of warns) {
      const parts = [
        ...(w.collisions || []).map((c) => `collide ${c.actor}<->${c.obstacle} (${c.overlap}m)`),
        ...(w.reachOverflows || []).map((r) => `reach ${r.id}.${r.side} (+${r.excess.toFixed(2)}m)`),
        ...(w.framing || []).map((fr) => `frame ${fr.actor} [${fr.reason}] ndc=(${fr.ndcX},${fr.ndcY})`),
        ...(w.footSinks || []).map((fs) => `footSink ${fs.actor} (-${fs.depth}m @ y=${fs.y})`),
      ];
      console.log(`AUDIT WARN f${String(w.f).padStart(4, '0')}: ${parts.join('; ')}`);
    }
  } else {
    console.log('AUDIT OK: 0 collisions, 0 reach overflows, 0 framing issues, 0 foot sinks');
  }
  if (auditFailed && process.env.AUDIT_STRICT === '1') {
    process.exitCode = 1;
  }
}

const dt = (Date.now() - t0) / 1000;
console.log(`done ${saved} frames (${numWorkers}w) in ${dt.toFixed(2)}s, ${(dt / frames.length).toFixed(3)} s/frame`);
await b.close();
srv.close();
