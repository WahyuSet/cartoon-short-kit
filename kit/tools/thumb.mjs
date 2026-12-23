// Dual-mode 9:16 thumbnail renderer (3d-frame OR external/AI image) -> out/thumbnail.jpg (1080x1920) + out/thumbnail_small.jpg (180x320).
// Usage: node thumb.mjs [--bg path/to/image.png] [--frame 120] [--meta meta.json] [--out out]
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flagVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node thumb.mjs [--bg path/to/image.png] [--frame 120] [--meta meta.json] [--out out]');
  process.exit(0);
}

const loadJsonIfExists = (p) => (p && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) : null);

const findChannelConfig = () => {
  const cands = [path.resolve('channel.json')];
  if (fs.existsSync(path.resolve('.kitroot'))) {
    cands.push(path.join(fs.readFileSync(path.resolve('.kitroot'), 'utf8').trim(), 'channel.json'));
  }
  cands.push(path.resolve(__dirname, '..', 'channel.json'));
  for (const p of cands) { const d = loadJsonIfExists(p); if (d) return d; }
  return {
    accentColor: '#ffe047',
    inkColor: '#1f1424',
    textColor: '#ffffff',
    fontFamily: '"Montserrat", "Segoe UI Black", "Arial Black", "Trebuchet MS", sans-serif',
  };
};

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

const metaPath = path.resolve(flagVal('--meta') || 'meta.json');
const meta = loadJsonIfExists(metaPath);
if (!meta) {
  console.error(`ERROR: missing ${metaPath}`);
  process.exit(1);
}
if (!Array.isArray(meta.titleLines) || meta.titleLines.length === 0 || meta.titleLines.length > 2) {
  console.error(`ERROR: ${metaPath} must define 1-2 titleLines`);
  process.exit(1);
}

const channel = findChannelConfig();
const outDir = path.resolve(flagVal('--out') || 'out');
fs.mkdirSync(outDir, { recursive: true });

const bgOverride = flagVal('--bg');
const frameOverride = flagVal('--frame') !== undefined ? Number(flagVal('--frame')) : undefined;
const bgMode = bgOverride ? 'image' : (meta.bgMode || '3d-frame');
if (bgMode !== '3d-frame' && bgMode !== 'image') {
  console.error(`ERROR: invalid bgMode '${bgMode}' (expected '3d-frame' or 'image')`);
  process.exit(1);
}

let bgFile = null;
let cleanupTemp = false;
if (bgMode === 'image') {
  const cand = bgOverride || meta.bgImage || 'thumb_bg.png';
  bgFile = path.resolve(cand);
  if (!fs.existsSync(bgFile)) {
    console.error(`ERROR: missing thumbnail background image: ${bgFile}`);
    process.exit(1);
  }
} else {
  const heroFrame = frameOverride ?? meta.heroFrame ?? 0;
  if (!Number.isInteger(heroFrame) || heroFrame < 0) {
    console.error(`ERROR: invalid heroFrame '${heroFrame}'`);
    process.exit(1);
  }
  const fName = `f${String(heroFrame).padStart(4, '0')}.jpg`;
  const frameInDir = path.resolve('frames', fName);
  if (fs.existsSync(frameInDir)) {
    bgFile = frameInDir;
  } else {
    // Try extracting from clean MP4
    const cleanCand = fs.existsSync(outDir)
      ? fs.readdirSync(outDir).find((f) => f.endsWith('_clean.mp4'))
      : null;
    if (cleanCand) {
      bgFile = path.join(outDir, '_thumb_bg.jpg');
      cleanupTemp = true;
      const ex = spawnSync('ffmpeg', [
        '-v', 'error', '-y', '-i', path.join(outDir, cleanCand),
        '-vf', `select=eq(n\\,${heroFrame})`, '-vframes', '1', '-q:v', '2', bgFile,
      ], { encoding: 'utf8' });
      if (ex.status !== 0 || !fs.existsSync(bgFile)) bgFile = null;
    }
    if (!bgFile) {
      const renderScript = fs.existsSync(path.resolve('render.mjs')) ? path.resolve('render.mjs') : path.join(__dirname, 'render.mjs');
      const tmpDir = path.join(outDir, '_thumb_tmp');
      const rn = spawnSync('node', [renderScript, tmpDir, String(heroFrame)], { stdio: 'inherit', env: { ...process.env, SCALE: '1' } });
      const rendered = path.join(tmpDir, fName);
      if (rn.status !== 0 || !fs.existsSync(rendered)) {
        console.error(`ERROR: failed to render heroFrame ${heroFrame}`);
        process.exit(1);
      }
      bgFile = path.join(outDir, '_thumb_bg.jpg');
      fs.copyFileSync(rendered, bgFile);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      cleanupTemp = true;
    }
  }
}

const thumbHtmlPath = fs.existsSync(path.resolve('thumb.html'))
  ? path.resolve('thumb.html')
  : path.join(__dirname, 'thumb.html');
const ext = path.extname(bgFile).toLowerCase();
const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

const srv = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/thumb.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(thumbHtmlPath).pipe(res);
    return;
  }
  if (url.pathname.startsWith('/bg')) {
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(bgFile).pipe(res);
    return;
  }
  res.writeHead(404); res.end();
}).listen(0, '127.0.0.1');
await once(srv, 'listening');
const baseUrl = `http://127.0.0.1:${srv.address().port}`;

const executablePath = findChrome();
const browser = await chromium.launch(executablePath ? { headless: true, executablePath } : { headless: true });

try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto(`${baseUrl}/thumb.html`);
  await page.evaluate((cfg) => window.renderThumb(cfg), {
    bgUrl: `${baseUrl}/bg${ext}`,
    titleLines: meta.titleLines,
    accentLine: meta.accentLine ?? 2,
    badge: meta.badge || '',
    accentColor: meta.accentColor || channel.accentColor || '#ffe047',
    inkColor: meta.inkColor || channel.inkColor || '#1f1424',
    textColor: meta.textColor || channel.textColor || '#ffffff',
    fontFamily: meta.fontFamily || channel.fontFamily || '"Montserrat", "Segoe UI Black", "Arial Black", sans-serif',
  });

  const thumbOut = path.join(outDir, 'thumbnail.jpg');
  const smallOut = path.join(outDir, 'thumbnail_small.jpg');
  await page.screenshot({ path: thumbOut, type: 'jpeg', quality: 94 });

  // 1-second mobile feed readability preview (180x320)
  const py = spawnSync('python', [
    '-c',
    'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((180,320), Image.LANCZOS).save(sys.argv[2], quality=90)',
    thumbOut,
    smallOut,
  ], { encoding: 'utf8' });
  if (py.status !== 0) {
    console.error('WARNING: failed to generate thumbnail_small.jpg:', py.stderr);
  }
  console.log(`THUMB_OK (${bgMode}) -> ${thumbOut} + ${smallOut}`);
} finally {
  await browser.close();
  srv.close();
  if (cleanupTemp && bgFile && fs.existsSync(bgFile)) fs.rmSync(bgFile, { force: true });
}
