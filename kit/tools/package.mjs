// Fast zero-Remotion Pass 2 packager: composites safe-zone Subtitles + Watermark onto clean 3D master MP4
// using sparse-state Playwright PNG caching piped into a single ffmpeg overlay + mix.wav mux pass.
// Usage:
//   node package.mjs [--stills 40,220,580] [--style active-baris|punch-1-3|punch-pop] [--watermark "handle"]
//                    [--no-subtitles] [--no-watermark] [--in out/foo_clean.mp4] [--out out/foo_final.mp4] [--no-qa]
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SUBTITLE_STYLES, buildChunks, overlayStateAt, resolveWatermarkText } from './subtitle_chunks.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flagVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
};
const hasFlag = (name) => args.includes(name);

if (hasFlag('--help') || hasFlag('-h')) {
  console.log(`Usage: node package.mjs [--stills f1,f2,...] [--style ${SUBTITLE_STYLES.join('|')}] [--watermark text] [--no-subtitles] [--no-watermark] [--in clean.mp4] [--out final.mp4] [--no-qa]`);
  process.exit(0);
}

const loadJsonIfExists = (p) => (p && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) : null);

const findChannelConfig = () => {
  const cands = [path.resolve('channel.json')];
  if (fs.existsSync(path.resolve('.kitroot'))) {
    const kr = fs.readFileSync(path.resolve('.kitroot'), 'utf8').trim();
    cands.push(path.join(kr, 'channel.json'));
  }
  cands.push(path.resolve(__dirname, '..', 'channel.json'));
  for (const p of cands) {
    const d = loadJsonIfExists(p);
    if (d) return d;
  }
  return {
    watermarkText: '',
    watermarkPosition: 'top-left',
    watermarkOpacity: 0.52,
    subtitleStyle: 'active-baris',
    accentColor: '#ffe047',
    inkColor: '#1f1424',
    textColor: '#ffffff',
    fontFamily: '"Montserrat", "Segoe UI Black", "Arial Black", "Trebuchet MS", sans-serif',
  };
};

const findCleanVideo = (meta) => {
  const explicit = flagVal('--in');
  if (explicit) return path.resolve(explicit);
  if (meta.outputName) {
    const c1 = path.resolve('out', `${meta.outputName}_clean.mp4`);
    if (fs.existsSync(c1)) return c1;
    const c2 = path.resolve('out', `${meta.outputName.replace(/ /g, '-')}_clean.mp4`);
    if (fs.existsSync(c2)) return c2;
  }
  const outDir = path.resolve('out');
  if (fs.existsSync(outDir)) {
    const files = fs.readdirSync(outDir).filter((f) => f.endsWith('_clean.mp4'));
    if (files.length) return path.join(outDir, files[0]);
    const mp4s = fs.readdirSync(outDir).filter((f) => f.endsWith('.mp4') && !f.includes('_final'));
    if (mp4s.length) return path.join(outDir, mp4s[0]);
  }
  return null;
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

const channel = findChannelConfig();
const meta = loadJsonIfExists(path.resolve(flagVal('--meta') || 'meta.json')) || {};
const stillsArg = flagVal('--stills');
const isStills = Boolean(stillsArg);

const showSubtitles = hasFlag('--no-subtitles') ? false : (meta.showSubtitles ?? true);
const showWatermark = hasFlag('--no-watermark') ? false : (meta.showWatermark ?? true);
const subtitleStyle = flagVal('--style') || meta.subtitleStyle || channel.subtitleStyle || 'active-baris';
if (!SUBTITLE_STYLES.includes(subtitleStyle)) {
  console.error(`ERROR: invalid subtitleStyle '${subtitleStyle}' (expected ${SUBTITLE_STYLES.join(', ')})`);
  process.exit(1);
}
const rawWm = flagVal('--watermark') ?? (meta.watermarkText !== null && meta.watermarkText !== undefined ? meta.watermarkText : channel.watermarkText);
const watermarkText = showWatermark ? resolveWatermarkText(rawWm) : null;
const watermarkPosition = flagVal('--watermark-pos') || meta.watermarkPosition || channel.watermarkPosition || 'top-left';

const overlayCfg = {
  showSubtitles,
  subtitleStyle,
  showWatermark: Boolean(watermarkText),
  watermarkText,
  watermarkPosition,
  watermarkOpacity: meta.watermarkOpacity ?? channel.watermarkOpacity ?? 0.52,
  accentColor: meta.accentColor || channel.accentColor || '#ffe047',
  inkColor: meta.inkColor || channel.inkColor || '#1f1424',
  textColor: meta.textColor || channel.textColor || '#ffffff',
  fontFamily: meta.fontFamily || channel.fontFamily || '"Montserrat", "Segoe UI Black", "Arial Black", sans-serif',
};

// Load subtitle tokens
let subtitles = [];
if (showSubtitles) {
  const subFile = loadJsonIfExists(path.resolve('work', 'subtitles.json'));
  const wordsFile = loadJsonIfExists(path.resolve('work', 'words.json'));
  if (subFile && Array.isArray(subFile.subtitles)) subtitles = subFile.subtitles;
  else if (wordsFile && Array.isArray(wordsFile.subtitles)) subtitles = wordsFile.subtitles;
  else if (Array.isArray(wordsFile)) subtitles = wordsFile.map((w) => ({ t: w.w, s: w.s, e: w.e, line: 0 }));
  else {
    console.error('ERROR: missing work/subtitles.json (run timing.py or align_words.py first, or pass --no-subtitles)');
    process.exit(1);
  }
}
const chunks = buildChunks(subtitles, subtitleStyle);

const cleanVideo = findCleanVideo(meta);
if (!isStills && (!cleanVideo || !fs.existsSync(cleanVideo))) {
  console.error('ERROR: missing clean master MP4 (run finish.ps1/finish.sh first or pass --in <path>)');
  process.exit(1);
}

const mixPath = path.resolve(flagVal('--audio') || 'mix.wav');
if (!isStills && !fs.existsSync(mixPath)) {
  console.error(`ERROR: missing audio mix: ${mixPath}`);
  process.exit(1);
}

// Probe clean video dimensions & frame count
let vidW = 1080, vidH = 1920, fps = 30, nbFrames = 0;
if (cleanVideo && fs.existsSync(cleanVideo)) {
  const pr = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,r_frame_rate,nb_frames:format=duration',
    '-of', 'json', cleanVideo,
  ], { encoding: 'utf8' });
  if (pr.status !== 0) { console.error('ERROR: ffprobe failed on', cleanVideo); process.exit(1); }
  const info = JSON.parse(pr.stdout);
  const vs = info.streams[0];
  vidW = Number(vs.width) || 1080;
  vidH = Number(vs.height) || 1920;
  const [rn, rd = 1] = String(vs.r_frame_rate || '30/1').split('/').map(Number);
  fps = rd ? rn / rd : 30;
  nbFrames = Number(vs.nb_frames) || Math.round(Number(info.format.duration) * fps);
}

const overlayHtmlPath = fs.existsSync(path.resolve('overlay.html'))
  ? path.resolve('overlay.html')
  : path.join(__dirname, 'overlay.html');
if (!fs.existsSync(overlayHtmlPath)) {
  console.error(`ERROR: missing overlay.html at ${overlayHtmlPath}`);
  process.exit(1);
}

const tempBgFiles = new Map();
const srv = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/overlay.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(overlayHtmlPath).pipe(res);
    return;
  }
  if (url.pathname.startsWith('/bg/')) {
    const key = url.pathname.slice(4);
    const p = tempBgFiles.get(key);
    if (p && fs.existsSync(p)) {
      const ext = path.extname(p).toLowerCase();
      res.writeHead(200, { 'Content-Type': ext === '.png' ? 'image/png' : 'image/jpeg' });
      fs.createReadStream(p).pipe(res);
      return;
    }
  }
  res.writeHead(404); res.end();
}).listen(0, '127.0.0.1');
await once(srv, 'listening');
const baseUrl = `http://127.0.0.1:${srv.address().port}`;

const executablePath = findChrome();
const browser = await chromium.launch(executablePath ? { headless: true, executablePath } : { headless: true });

try {
  const dpr = isStills ? 1 : vidW / 1080;
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: dpr });
  await page.goto(`${baseUrl}/overlay.html`);
  await page.evaluate((cfg) => window.initOverlay(cfg), overlayCfg);

  if (isStills) {
    const outDir = path.resolve('out', 'pkg_stills');
    fs.mkdirSync(outDir, { recursive: true });
    for (const f of fs.readdirSync(outDir)) if (/^p_f\d+\.jpg$/i.test(f)) fs.rmSync(path.join(outDir, f), { force: true });
    const frames = stillsArg.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 0);
    if (!frames.length) { console.error('ERROR: invalid --stills list'); process.exit(1); }

    const extracted = [];
    for (const f of frames) {
      let bgPath = path.resolve('frames', `f${String(f).padStart(4, '0')}.jpg`);
      if (!fs.existsSync(bgPath) && cleanVideo && fs.existsSync(cleanVideo)) {
        bgPath = path.join(outDir, `_bg_${f}.jpg`);
        const ex = spawnSync('ffmpeg', [
          '-v', 'error', '-y', '-i', cleanVideo,
          '-vf', `select=eq(n\\,${f})`, '-vframes', '1', '-q:v', '2', bgPath,
        ], { encoding: 'utf8' });
        if (ex.status !== 0 || !fs.existsSync(bgPath)) {
          console.error(`ERROR: failed extracting frame ${f} from ${cleanVideo}`);
          process.exit(1);
        }
        extracted.push(bgPath);
      }
      if (!fs.existsSync(bgPath)) {
        console.error(`ERROR: missing frame ${f} in frames/ and no clean video found`);
        process.exit(1);
      }
      const key = `f${f}.jpg`;
      tempBgFiles.set(key, bgPath);
      const st = overlayStateAt(chunks, f, fps, subtitleStyle);
      await page.evaluate(([s, u]) => window.setOverlayState(s, u), [st, `${baseUrl}/bg/${key}`]);
      const dst = path.join(outDir, `p_f${String(f).padStart(4, '0')}.jpg`);
      await page.screenshot({ path: dst, type: 'jpeg', quality: 92 });
      console.log('PKG_STILL', dst, `state=${st.key}`);
    }
    for (const p of extracted) fs.rmSync(p, { force: true });

    const sheetScript = fs.existsSync(path.resolve('sheet.py')) ? path.resolve('sheet.py') : path.join(__dirname, 'sheet.py');
    if (fs.existsSync(sheetScript)) {
      spawnSync('python', [sheetScript, outDir, path.join(outDir, 'pkg_sheet.jpg'), '--cols', String(Math.min(4, frames.length))], { stdio: 'inherit' });
    }
  } else {
    // Full Pass 2 sparse-state rendering
    const t0 = Date.now();
    const frameStates = new Array(nbFrames);
    const uniqueStates = new Map();
    for (let f = 0; f < nbFrames; f++) {
      const st = overlayStateAt(chunks, f, fps, subtitleStyle);
      frameStates[f] = st.key;
      if (!uniqueStates.has(st.key)) uniqueStates.set(st.key, st);
    }
    console.log(`Packaging ${nbFrames} frames (${vidW}x${vidH} @ ${fps}fps): ${uniqueStates.size} unique overlay states (${subtitleStyle}, wm=${watermarkText || 'OFF'})`);

    const pngCache = new Map();
    for (const [key, st] of uniqueStates.entries()) {
      await page.evaluate((s) => window.setOverlayState(s, null), st);
      const buf = await page.screenshot({ type: 'png', omitBackground: true });
      pngCache.set(key, buf);
    }
    const tSnap = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`Rendered ${pngCache.size} overlay PNGs in ${tSnap}s`);

    const baseName = (meta.outputName || path.basename(cleanVideo, '.mp4').replace(/_clean$/, '')).replace(/ /g, '-');
    const suffix = vidH >= 2160 ? '_final_2K.mp4' : '_final.mp4';
    const outFinal = path.resolve(flagVal('--out') || path.join('out', `${baseName}${suffix}`));
    fs.mkdirSync(path.dirname(outFinal), { recursive: true });

    const runOverlayEncode = async (useGpu) => {
      const vArgs = useGpu
        ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '17', '-b:v', '0']
        : ['-c:v', 'libx264', '-preset', 'slow', '-crf', '15'];
      const ffArgs = [
        '-v', 'error', '-y',
        '-i', cleanVideo,
        '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', 'pipe:0',
        '-i', mixPath,
        '-filter_complex', `[1:v]scale=${vidW}:${vidH}:flags=lanczos[ov];[0:v][ov]overlay=0:0:shortest=1[v]`,
        '-map', '[v]', '-map', '2:a:0',
        ...vArgs,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '256k',
        '-shortest', '-movflags', '+faststart',
        outFinal,
      ];
      const proc = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      const exitP = once(proc, 'close');
      let broken = false;
      proc.stdin.on('error', () => { broken = true; });
      for (let f = 0; f < nbFrames && !broken; f++) {
        const buf = pngCache.get(frameStates[f]);
        if (!proc.stdin.write(buf)) await once(proc.stdin, 'drain');
      }
      if (!broken) proc.stdin.end();
      const [code] = await exitP;
      return { ok: code === 0, stderr };
    };

    let encOk = false;
    if (process.env.VIDEO_ENCODER !== 'cpu') {
      const res = await runOverlayEncode(true);
      if (res.ok) { encOk = true; console.log('video encoder: h264_nvenc (GPU)'); }
    }
    if (!encOk) {
      console.log('video encoder: libx264 (CPU)');
      const res = await runOverlayEncode(false);
      if (!res.ok) {
        console.error('ERROR: ffmpeg overlay encode failed:\n', res.stderr);
        process.exit(1);
      }
    }

    const dt = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`PACKAGE_OK ${outFinal} in ${dt}s`);

    if (!hasFlag('--no-qa')) {
      const qaScript = fs.existsSync(path.resolve('short_qa.py')) ? path.resolve('short_qa.py') : path.join(__dirname, 'short_qa.py');
      if (fs.existsSync(qaScript)) {
        const qaArgs = [qaScript, outFinal, path.resolve('out', 'qa_final')];
        const shotsJson = path.resolve('work', 'shots.json');
        if (fs.existsSync(shotsJson)) qaArgs.push(shotsJson);
        spawnSync('python', qaArgs, { stdio: 'inherit' });
      }
    }
  }
} finally {
  await browser.close();
  srv.close();
}
