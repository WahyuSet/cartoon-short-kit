# Fase 2 (Poin 4–6): 2-Pass Packaging Pipeline, QA & Skill Guardrails, Stereo Audio DSP & Unit Tests — Implementation Plan

> **For agentic workers:** Execute this plan task-by-task in order. Steps use checkbox (`- [ ]`) syntax for tracking (`[ ]` -> `[/]` -> `[x]`). Run every task's verification checkpoint before moving to the next task. Do **not** modify files inside `shorts/eiffel-1925/` or `shorts/internet-mati-7-hari/` (read-only dry-run tests must output strictly to artifact `scratch/`).

**Goal:** Complete the end-to-end production pipeline for `g:\Project\reacmora\cartoon-short-kit` with:
1. **Poin 4 — 2-Pass Packaging Pipeline (Zero Remotion):** Indonesian/English subtitle normalization & Whisper alignment (`align_words.py` + `timing.py`), YouTube Shorts safe-zone Subtitle (2 styles: `active-baris` & `punch-1-3`) + plain-text Watermark compositor (`package.mjs` + `overlay.html` + `subtitle_chunks.mjs` via sparse-state Playwright PNG pipe + `ffmpeg`), dual-mode 9:16 Thumbnail generator (`thumb.mjs` + `thumb.html` → `thumbnail.jpg` 1080×1920 + `thumbnail_small.jpg` 180×320), and YouTube upload metadata validator/exporter (`make-youtube.mjs` → `youtube.txt`).
2. **Poin 5 — QA Tooling, Contact Sheet & `SKILL.md` Guardrails:** Natural-sorted labeled contact sheet (`sheet.py`), frame-by-frame 30 fps QA (`short_qa.py`) + side-by-side comparison (`sbs_sheet.py`), updated `finish.ps1`/`finish.sh` & `setup.ps1`/`setup.sh`, and an upgraded `SKILL.md` enforcing **explicit user choice between Mode Visual Original (Mode A) vs Mode Hybrid PBR (Mode D/B) after topic selection**, **Mandatory Preview Checkpoints A & B**, *Look Targets*, *Readability Traps*, and full packaging workflow.
3. **Poin 6 — Stereo Audio DSP & Automated Unit Tests:** Reusable `dsp.py` + `instruments.py`, backward-compatible stereo/ducking/true-peak upgrade to `mix.py`, and 6 automated test suites in `tests/` (`node --test` + `python -m unittest`).

**Architecture:**
- **100% Zero-Remotion / Zero-Bundler Packaging:** All Pass 2 overlays (`overlay.html`) and thumbnails (`thumb.html`) render in the already-installed Playwright Chromium using a `1080×1920` CSS design viewport with `deviceScaleFactor = W / 1080` (automatically producing exact crisp `1440×2560` vector typography at 2K without CSS scale hacks). `package.mjs` computes unique overlay states per frame (`chunkIdx + activeWordIdx + popStep`), renders each unique state **once** as a transparent PNG in memory, and streams frame buffers directly into one `ffmpeg` `image2pipe` overlay+mux pass (`h264_nvenc` with auto-fallback `libx264`).
- **Backward-Compatible Timing Contract:** `timing.py` keeps `work/words.json` as the legacy raw array `[{w, s, e}, ...]` AND writes normalized display tokens to `work/subtitles.json` (`{ fps, frames, duration, script_lines, subtitles: [{t, s, e, line}, ...] }`). Both `align_words.py` and `package.mjs` also gracefully accept object-shaped `words.json` containing `.subtitles`.
- **Stereo Audio + Zero-Breaking `mix.py`:** Default `python mix.py voice music sfx` preserves the exact `-6.02 dB` gated-RMS flat mix while upgrading to stereo when stereo stems are supplied; optional flags `--duck work/words.json`, `--master`, and `--report work/cues.md` unlock speech-keyed ducking and 4× oversampled true-peak limiting.

**Tech Stack:** Node.js v22.19 (`node:test`, `node:assert/strict`, Playwright Chromium), Python 3.11 (`numpy`, `Pillow`, `scipy`, `faster_whisper`, `unittest`, stdlib `difflib`), `ffmpeg` / `ffprobe`.

**Spec:** [2026-12-22-phase2-packaging-qa-audio-design.md](file:///g:/Project/reacmora/cartoon-short-kit/Docs/specs/2026-12-22-phase2-packaging-qa-audio-design.md)  
**Prerequisite (Completed):** [2026-12-22-phase1-visual-engine-pbr-assets-plan.md](file:///g:/Project/reacmora/cartoon-short-kit/Docs/Plans/2026-12-22-phase1-visual-engine-pbr-assets-plan.md)

---

## Global Constraints

- **Zero new dependencies:** Use only Node 22 built-ins, already-linked Playwright Chromium, Python 3.11 + `numpy` + `PIL` + `scipy` + `faster_whisper`, and `ffmpeg`/`ffprobe`.
- **100% backward compatibility:**
  - `shorts/eiffel-1925/` and `shorts/internet-mati-7-hari/` MUST NOT be modified.
  - `python sheet.py <dir> <out.jpg> [cols]` keeps positional CLI compatibility alongside new `--cols`/`--w`/`--no-labels` flags.
  - `python timing.py voice.mp3 [script.txt] --out work` keeps existing outputs (`work/words.json` raw array + `work/phrases.json`) and adds `work/subtitles.json`.
  - `python mix.py voice.mp3 music.wav sfx.wav [out.wav]` preserves exact `-6.02 dB` flat gated-RMS behavior when `--duck` is omitted.
- **Strict 2-Pass Master Separation:** Pass 1 (`finish.ps1`/`finish.sh`) ALWAYS outputs clean 3D master (`out/<Title>_clean.mp4`) without overlays. Pass 2 (`package.mjs`) ALWAYS reads clean master and writes `out/<outputName>_final.mp4` (or `_final_2K.mp4`).
- **Safe Watermark Rule:** `kit/channel.json` defaults `watermarkText` to `""`. When empty or whitespace, `<Watermark>` MUST render nothing (never bake placeholder text).
- **Windows PowerShell 5.1:** All commands use PowerShell 5.1 syntax (`;` + `$LASTEXITCODE`, no bash `&&`).

---

## Review Focus (Pinned Risk Contracts)

1. **`parse_script_lines()` works on BOTH plain `script.txt` AND `SCRIPT.md`:** Plain text scripts have no `Facts:` header or blank separator line; `align_words.py` MUST NOT drop the first paragraph when no markdown header is present. -> *Pinned in Task 1 & Task 8 (`tests/test_align_words.py`).*
2. **YouTube Shorts Safe-Zone Parity (`1080×1920` & 2K `1440×2560`):** `overlay.html` renders with `viewport: 1080×1920` and `deviceScaleFactor = W / 1080`, locking subtitles to `bottom: 470px`, `paddingLeft: 90px`, `paddingRight: 190px`, `maxWidth: 800px` and watermark to `top: 210px, left: 56px` (or `top-center` `top: 205px`). -> *Pinned in Task 3 & Task 9.*
3. **Sparse-State Caching Correctness & Speed:** `package.mjs` must include `chunkIndex + activeWordIdx + popStep (0..3)` in `stateKey` so the 3-frame scale pop (`1.0 -> 1.07`) animates smoothly while static frames reuse cached PNG buffers with zero DOM re-renders. -> *Pinned in Task 3 & Task 9.*
4. **Thumbnail 1-Second Readability & Dual-Mode (`3d-frame` | `image`):** `thumb.mjs` supports both `3d-frame` (existing `frames/fXXXX.jpg` or `ffmpeg` extract from `_clean.mp4` or `render.mjs`) and `image` (`thumb_bg.png` / `--bg`), always emitting `out/thumbnail.jpg` (`1080×1920`) AND `out/thumbnail_small.jpg` (`180×320`). -> *Pinned in Task 4 & Task 9.*
5. **User Mode Choice Prompt in `SKILL.md`:** After selecting a topic in Stage 2 (or during Stage 1 Intake), `SKILL.md` MUST instruct the agent to offer **Mode Visual Original (Mode A)** vs **Mode Hybrid PBR (Mode D Outdoor / Mode B Indoor)** explicitly before planning/coding the world, alongside Mandatory **Checkpoint A** & **Checkpoint B**. -> *Pinned in Task 7.*
6. **Node Test Resolution for `kit/engine/pbr.js`:** `kit/engine/pbr.js` imports `./lib/three.module.js` (browser web-folder convention); `tests/test_pbr.mjs` uses Node 22 `module.registerHooks` (3 lines) to resolve `./lib/three.module.js` -> `kit/vendor/three.module.js` cleanly with zero changes to `kit/engine/pbr.js`. -> *Pinned in Task 8.*

---

## File Map

| Path | Action | Responsibility |
|---|---|---|
| `kit/channel.json` | Create | Centralized default channel packaging config (`watermarkText: ""`, `watermarkPosition`, `watermarkOpacity`, `subtitleStyle`, `accentColor`, `inkColor`, `textColor`, `fontFamily`) |
| `kit/tools/align_words.py` | Create | Indonesian/English number & unit normalizer + `difflib` alignment from raw Whisper/DP timestamps -> `subtitles[]` with 0 overlap/negative duration |
| `kit/tools/timing.py` | Modify | Add `--prepare` (48 kHz 24-bit trim + 30 fps exact frame padding), `--lang`, `--model`, Whisper `initial_prompt`, and auto-write `work/subtitles.json` via `align_words.py` (keeping legacy `words.json` + `phrases.json`) |
| `kit/tools/subtitle_chunks.mjs` | Create | Pure ES module: `buildChunks()` (`active-baris` & `punch-1-3`), `activeChunkAt()`, `activeWordStateAt()`, `resolveWatermarkText()` |
| `kit/tools/overlay.html` | Create | Zero-Remotion HTML/CSS overlay template (Subtitles + Watermark, Shorts safe-zones, used identically by `--stills` and full Pass 2 video) |
| `kit/tools/package.mjs` | Create | Pass 2 packager: `--stills` preview (`out/pkg_stills/`) + full sparse-state Playwright PNG pipe -> `ffmpeg` overlay + `mix.wav` mux -> `_final.mp4` / `_final_2K.mp4` + `short_qa.py` |
| `kit/tools/thumb.html` | Create | 9:16 Thumbnail HTML/CSS template (upper dark scrim, factual badge, 2-line auto-fit headline with plum stroke + accent color) |
| `kit/tools/thumb.mjs` | Create | Dual-mode (`3d-frame` | `image`) thumbnail renderer -> `out/thumbnail.jpg` (1080×1920) + `out/thumbnail_small.jpg` (180×320) |
| `kit/tools/make-youtube.mjs` | Create | Pure Node stdlib validator for `YOUTUBE.md` (`<=100` char titles, 0 em-dash, `>=3` hashtags, `>=6` tags, description, pinned comment) -> `out/youtube.txt` |
| `kit/tools/sheet.py` | Modify | Natural numeric frame sort + yellow/black `f<N>` badge + `#18161c` gutter (backward-compatible positional `[cols]` + `--cols`/`--w`/`--no-labels`) |
| `kit/tools/short_qa.py` | Create | Frame-by-frame 30 fps QA (`SPECS`, `LOUDNESS`, `SILENCES`, black/unplanned white/frozen/pop frames, per-shot luma & sat medians, 2s labeled contact sheets) |
| `kit/tools/sbs_sheet.py` | Create | Side-by-side visual comparison sheet builder |
| `kit/tools/dsp.py` | Create | Reusable stereo DSP & reverb library (`pan`, `st`, `make_ir`, `convolve_st`, `lp`/`hp`/`bp`, `modal`, `true_peak`, BS.1770-4 loudness, 24-bit WAV I/O, stem `cached()`) |
| `kit/tools/instruments.py` | Create | Reusable synthesized instrument bank (brass, glock, vibes, musicbox, whistle, drums, pads, pluck) |
| `kit/tools/mix.py` | Modify | Stereo preservation (24-bit stereo when stereo stems supplied), optional `--duck <words.json>`, optional `--master` (4× oversampled true-peak limiter), optional `--report <cues.md>`, backward-compatible `-6.02 dB` default |
| `kit/tools/finish.ps1` & `finish.sh` | Modify | Output `out/<Title>_clean.mp4` (master bersih 1080p/2K), auto-run `short_qa.py` -> `out/qa_clean/`, skip redundant audio re-master if `mix.wav` already mastered |
| `kit/tools/setup.ps1` & `setup.sh` | Modify | Copy all new tools + starter `meta.json` template, link/reference `kit/channel.json` cleanly via `.kitroot` |
| `SKILL.md` | Modify | Full workflow upgrade: Mode Visual Original vs Hybrid PBR user prompt after topic choice, Mandatory Checkpoints A & B, ID/EN support, Packaging step (Subtitle/Watermark/Thumb/YouTube), Look Targets, Readability Traps |
| `tests/test_*.{mjs,py}` | Create | 6 automated unit test suites (`test_motion.mjs`, `test_pbr.mjs`, `test_subtitles.mjs`, `test_make_youtube.mjs`, `test_align_words.py`, `test_mix.py`) |

---

## Execution Tasks

### Task 1: Channel Config & Voice/Subtitle Alignment (`channel.json`, `align_words.py`, `timing.py`)

**Files:**
- Create: `kit/channel.json`
- Create: `kit/tools/align_words.py`
- Modify: `kit/tools/timing.py`

**Interfaces:**
- `kit/channel.json`: Default channel config (`watermarkText: ""`, `watermarkPosition: "top-left"`, `watermarkOpacity: 0.52`, `subtitleStyle: "active-baris"`, `accentColor: "#ffe047"`, `inkColor: "#1f1424"`, `textColor: "#ffffff"`, `fontFamily`).
- `kit/tools/align_words.py`:
  - Exports `normalize_script_line(line) -> list[str]`, `align_words(script_lines, raw_words, duration) -> list[dict]`, `parse_script_lines(script_path) -> list[str]`.
  - CLI: `python align_words.py <script_path> <words_json> [--out work/subtitles.json] [--duration <sec>]`
- `kit/tools/timing.py`:
  - CLI: `python timing.py <audio> [script.txt|SCRIPT.md] [--out work] [--lang id|en] [--model small] [--prepare]`

- [x] **Step 1: Create `kit/channel.json`**
  - Set `watermarkText: ""` (empty by default so no placeholder text ever burns into videos until user sets their handle), `watermarkPosition: "top-left"`, `watermarkOpacity: 0.52`, `subtitleStyle: "active-baris"`, `accentColor: "#ffe047"`, `inkColor: "#1f1424"`, `textColor: "#ffffff"`, `fontFamily: "\"Montserrat\", \"Segoe UI Black\", \"Arial Black\", \"Trebuchet MS\", sans-serif"`.

- [x] **Step 2: Create `kit/tools/align_words.py`**
  - Port `normalize_script_line`, `_parse_id_number`, and `align_words` from `G:\Project\cartoon-3d-short\scripts\align_words.py` (stdlib `difflib` + `re` + `json`).
  - Upgrade `parse_script_lines(script_path)` so it cleanly supports **both**:
    1. Plain `script.txt` (UTF-8 / UTF-8-BOM, narration lines directly from line 1, splitting multi-sentence paragraphs cleanly or keeping non-empty lines).
    2. Structured `SCRIPT.md` (skips `# Headings`, `Facts:` header block, and `- ` bullet fact lines, returning only spoken narration lines).
  - Support reading BOTH array-format `work/words.json` (`[{w, s, e}, ...]`) and object-format `words.json` (`{ duration, words: [...], ... }`), inferring `duration` from `work/phrases.json` or last word `e` when `--duration` is omitted.
  - Write `work/subtitles.json` (`{ fps: 30, frames, duration, script_lines, subtitles: [{t, s, e, line}, ...] }`).

- [x] **Step 3: Upgrade `kit/tools/timing.py`**
  - Keep full backward compatibility with `python timing.py voice.mp3 [script.txt] [--out work]`.
  - Add `--lang` (optional, e.g. `id` or `en`; auto-detect if omitted), `--model` (default `small` or env `WHISPER_MODEL`), and `--prepare`:
    - When `--prepare` is passed, convert source audio via `ffmpeg` to 48 kHz mono 24-bit `voice.wav`, trim leading/trailing silence (`|x| > 0.008`), add clean `0.08s` lead + `0.35s` tail padding, and pad to exact integer 30 fps frame boundary (matching `prepare_voice.py`).
  - Pass parsed script text as `initial_prompt` to `faster_whisper` when available for better proper-noun accuracy.
  - Keep writing legacy `work/words.json` (array) + `work/phrases.json`, AND automatically invoke `align_words()` (for both Whisper and silence-DP fallback!) to emit `work/subtitles.json`.

- [x] **Step 4: Verify Task 1 (Non-Destructive Dry-Run on `shorts/internet-mati-7-hari`)**
  ```powershell
  python kit/tools/align_words.py shorts/internet-mati-7-hari/script.txt shorts/internet-mati-7-hari/work/words.json --out 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test_subs.json'
  python -c "import json; d=json.load(open(r'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test_subs.json',encoding='utf-8')); s=d['subtitles']; assert len(s)>50; assert all(s[i]['e']>s[i]['s'] for i in range(len(s))); assert all(s[i]['s']>=s[i-1]['e'] for i in range(1,len(s))); print('ALIGN_OK', len(s), 'sample:', [x['t'] for x in s[:12]])"
  ```
  Expected: `ALIGN_OK`, Indonesian numbers compacted (`7 hari`, etc.), 0 overlaps, 0 negative durations.

---

### Task 2: QA Tooling & Contact Sheets (`sheet.py`, `short_qa.py`, `sbs_sheet.py`)

**Files:**
- Modify: `kit/tools/sheet.py`
- Create: `kit/tools/short_qa.py`
- Create: `kit/tools/sbs_sheet.py`

**Interfaces:**
- `sheet.py`: `python sheet.py <dir_or_glob> <out.jpg> [cols] [--cols 7] [--w 270] [--no-labels]`
- `short_qa.py`: `python short_qa.py <video.mp4> <outdir> [work/shots.json]`
- `sbs_sheet.py`: `python sbs_sheet.py <out.jpg> --ours a.jpg ... --ref r.jpg ... [--h 640]`

- [x] **Step 1: Upgrade `kit/tools/sheet.py`**
  - Port `G:\Project\cartoon-3d-short\scripts\contact_sheet.py` (natural numeric sorting via last integer in stem, yellow `#ffe047` on black badge `f<N>`, `#18161c` background + 4 px padding, `Image.LANCZOS`, aspect-preserving resize).
  - Preserve positional optional 3rd arg `[cols]` (if arg 3 is a plain integer like `python sheet.py stills/a stills/sheet_a.jpg 6`) alongside `--cols`, `--w`, `--no-labels` so all existing commands keep working.

- [x] **Step 2: Create `kit/tools/short_qa.py` & `kit/tools/sbs_sheet.py`**
  - Port `G:\Project\cartoon-3d-short\scripts\short_qa.py` cleanly into `kit/tools/short_qa.py` (verifies specs, loudness `I`/`LRA`/`Peak`, `silencedetect`, black frames, unplanned white frames, frozen spans `>= 12f`, `POPS` spikes `> 3×` local median, per-shot luma/sat medians, `perframe.npz`, `report.md`, and 2s 10×6 labeled contact sheets).
  - Port `G:\Project\cartoon-3d-short\scripts\sbs_sheet.py` cleanly into `kit/tools/sbs_sheet.py`.

- [x] **Step 3: Verify Task 2**
  ```powershell
  python kit/tools/sheet.py 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test-soldier\stills\s05' 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test_sheet.jpg' --cols 4
  python kit/tools/sbs_sheet.py 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test_sbs.jpg' --ours 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test-pbr-d\stills\pbr_d\f0000.jpg' --ref 'C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test-pbr-b\stills\pbr_b\f0000.jpg' --h 480
  python -m py_compile kit/tools/sheet.py kit/tools/short_qa.py kit/tools/sbs_sheet.py
  ```
  Expected: `SHEET_OK` with natural frame order `[f5, f185, f380, f520]`, `sbs_sheet.py` outputs image cleanly, 0 compile errors.

---

### Task 3: Pass 2 Overlay Packager — Subtitles & Watermark (`subtitle_chunks.mjs`, `overlay.html`, `package.mjs`)

**Files:**
- Create: `kit/tools/subtitle_chunks.mjs`
- Create: `kit/tools/overlay.html`
- Create: `kit/tools/package.mjs`

**Interfaces:**
- `kit/tools/subtitle_chunks.mjs`: Exports `buildChunks(tokens, style, maxGapSec = 0.35)`, `activeChunkAt(chunks, timeSec, maxGapSec = 0.35)`, `overlayStateAt(chunks, frame, fps, style)` (returns `{ key, chunkIdx, activeIdx, popScale }` for sparse caching), `resolveWatermarkText(text)`.
- `kit/tools/package.mjs`:
  - CLI: `node package.mjs [--in out/clean.mp4] [--stills 40,220,580] [--style active-baris|punch-1-3] [--watermark "handle"] [--no-subtitles] [--no-watermark] [--out out/final.mp4]`
  - Automatically loads `meta.json` (project root) + `channel.json` (project root or `.kitroot/channel.json`) + `work/subtitles.json` (fallback `work/words.json`) + `mix.wav`.

- [x] **Step 1: Create `kit/tools/subtitle_chunks.mjs`**
  - Port `buildChunks`, `activeChunkAt`, `resolveWatermarkText` verbatim from `G:\Project\cartoon-3d-short\src\shared\subtitleTypes.ts` to ES Module JS.
  - Add `overlayStateAt(chunks, frame, fps, style)`:
    - Computes `timeSec = frame / fps`, finds `chunkIdx` via `activeChunkAt`.
    - If no active chunk, returns `{ key: 'empty', chunk: null, activeIdx: -1, popScale: 1 }`.
    - For `punch-1-3`: `key = 'p_' + chunkIdx`, `activeIdx = -1`, `popScale = 1`.
    - For `active-baris`: finds active token index `idx`, quantizes pop step `step = Math.max(0, Math.min(3, Math.round(frame - tok.s * fps)))`, `popScale = 1 + 0.07 * (step / 3)`, `key = 'a_' + chunkIdx + '_' + idx + '_' + step`.

- [x] **Step 2: Create `kit/tools/overlay.html`**
  - Exact visual & safe-zone parity with `Subtitles.tsx` + `Watermark.tsx` on a `1080×1920` root container:
    - Subtitle band: `position: absolute; left: 0; right: 0; bottom: 470px; padding-left: 90px; padding-right: 190px; display: flex; justify-content: center;` with `max-width: 800px`, bold `900`, `56px` (`active-baris`, stroke `10px`) or `68px` (`punch-1-3`, stroke `12px`), `-webkit-text-stroke`, `paint-order: stroke fill`, drop shadow `0 6px 0 <ink>, 0 10px 22px rgba(20,12,24,0.58)`, active word highlighted in `accentColor` (`#ffe047`) + `scale(popScale)`.
    - Watermark band: plain text (no pill/badge), `top: 210px; left: 56px` (`top-left`) or `top: 205px; left: 0; right: 0; text-align: center` (`top-center`), `28px`, `font-weight: 700`, `opacity: 0.52`, subtle shadow `0 2px 6px rgba(20,12,24,0.55)`. Hidden completely when `watermarkText` is null/empty.
  - Exposes `window.initOverlay(cfg)` and `window.setOverlayState(state, bgDataUrl?)` for both `--stills` preview (opaque with background frame) and Pass 2 full video (`background: transparent` with Playwright `omitBackground: true`).

- [x] **Step 3: Create `kit/tools/package.mjs`**
  - Reuse the clean Chrome/Playwright discovery logic from `render.mjs` (respecting `CHROME_PATH`, local `ms-playwright` cache, global Playwright).
  - Resolve input clean video: `--in` > `out/<outputName>_clean.mp4` > first `out/*_clean.mp4` > `out/*.mp4` (excluding `*_final*.mp4`).
  - Read `(W, H, fps, nbFrames)` from clean video via `ffprobe`. Open Playwright page with `viewport: { width: 1080, height: 1920 }, deviceScaleFactor: W / 1080`.
  - **Mode `--stills <f1,f2,...>`:**
    - For each frame `f`, grab background from `frames/fXXXX.jpg` (if present) or extract 1 frame via `ffmpeg` from clean video, call `setOverlayState(state, bgUrl)`, save JPEG to `out/pkg_stills/p_fXXXX.jpg`, and generate a labeled contact sheet `out/pkg_stills/pkg_sheet.jpg` via `sheet.py`!
  - **Mode Full Video (default):**
    - Precompute `frameStates[0..N-1]` via `overlayStateAt()`. Collect unique `state.key` values (~150–550 unique states for a 60 s short).
    - Render each unique state **once** via `page.screenshot({ type: 'png', omitBackground: true })` into a `Map<key, Buffer>`.
    - Spawn 1 `ffmpeg` child process:
      - Input 0: clean video (`-i <clean.mp4>`)
      - Input 1: `-f image2pipe -vcodec png -framerate <fps> -i pipe:0`
      - Input 2: `-i <mix.wav>`
      - Filter: `[0:v][1:v]overlay=0:0:shortest=1[v]` (scale safety guard only if overlay dims differ by rounding)
      - Video codec: try `h264_nvenc -preset p5 -rc vbr -cq 17 -b:v 0` (unless `VIDEO_ENCODER=cpu`), fallback `libx264 -preset slow -crf 15`
      - Audio: `-map [v] -map 2:a:0 -c:a aac -b:a 256k -shortest -movflags +faststart`
      - Stream `frameStates[f]` buffers sequentially with proper backpressure (`!proc.stdin.write(buf)` -> `await once(proc.stdin, 'drain')`), close `stdin`, wait for exit 0.
    - Run `python short_qa.py <outFinal> out/qa_final [work/shots.json]` automatically at the end.

- [x] **Step 4: Verify Task 3**
  ```powershell
  node --check kit/tools/subtitle_chunks.mjs; node --check kit/tools/package.mjs
  ```
  (Full visual `--stills` & MP4 overlay dry-run executes in Task 9.)

---

### Task 4: Dual-Mode 9:16 Thumbnail & YouTube Metadata (`thumb.html`, `thumb.mjs`, `make-youtube.mjs`)

**Files:**
- Create: `kit/tools/thumb.html`
- Create: `kit/tools/thumb.mjs`
- Create: `kit/tools/make-youtube.mjs`

**Interfaces:**
- `thumb.mjs`: `node thumb.mjs [--bg path/to/img.png] [--frame 120] [--meta meta.json] [--out out]`
- `make-youtube.mjs`: Exports `validateYoutubeMarkdown(md)` and `formatYoutubeTxt(parsed)`. CLI: `node make-youtube.mjs [YOUTUBE.md] [out/youtube.txt]`

- [x] **Step 1: Create `kit/tools/thumb.html`**
  - Exact visual parity with `G:\Project\cartoon-3d-short\src\shared\Thumbnail.tsx` (`1080×1920`):
    - Background `<img>` with `object-fit: cover`
    - Top 38% readability scrim (`rgba(20,12,24,0.74) 0% -> 0.36 62% -> 0 100%`)
    - Headline band (`top: 118px; left: 44px; right: 44px`), optional factual `badge` pill, 1–2 lines all-caps auto-sized (`58px..104px`, `white-space: nowrap`, `-webkit-text-stroke: 12px <ink>`, `paint-order: stroke fill`, accent line `#ffe047`).

- [x] **Step 2: Create `kit/tools/thumb.mjs`**
  - Read `meta.json` (`titleLines`, `accentLine`, `badge`, `bgMode: "3d-frame" | "image"`, `heroFrame`, `bgImage`) + `channel.json`.
  - Resolve background:
    - `image` mode (`--bg` or `meta.bgMode === "image"`): load `--bg` / `meta.bgImage` / `thumb_bg.png`.
    - `3d-frame` mode (default): check `frames/f<heroFrame>.jpg` first; else extract frame from `out/*_clean.mp4` via `ffmpeg`; else render 1 frame with `node render.mjs out/_thumb_tmp <heroFrame>`.
  - Serve background + `thumb.html` over ephemeral localhost HTTP server, open in Playwright (`1080×1920`), capture `out/thumbnail.jpg` (JPEG quality 94).
  - Downscale to **`out/thumbnail_small.jpg` (`180×320`)** using Python Pillow (`Image.LANCZOS`, quality 90) for 1-second mobile feed readability verification.

- [x] **Step 3: Create `kit/tools/make-youtube.mjs`**
  - Port `validateYoutubeMarkdown()` and `formatYoutubeTxt()` from `G:\Project\cartoon-3d-short\scripts\make-youtube.mjs` (pure Node stdlib).
  - Default paths suited for `cartoon-short-kit` project root: reads `YOUTUBE.md` (or argv[2]) and writes `out/youtube.txt` (or argv[3]). Also still accepts a slug directory if passed.

- [x] **Step 4: Verify Task 4**
  ```powershell
  node --check kit/tools/thumb.mjs; node --check kit/tools/make-youtube.mjs
  ```

---

### Task 5: Stereo Audio DSP Library & Upgraded `mix.py` (`dsp.py`, `instruments.py`, `mix.py`)

**Files:**
- Create: `kit/tools/dsp.py`
- Create: `kit/tools/instruments.py`
- Modify: `kit/tools/mix.py`

**Interfaces:**
- `kit/tools/dsp.py`: Full reusable DSP bank (`SR`, `TAU`, `ns`, `tt`, `dbg`, `rng`, `lp`, `hp`, `bp`, `peq`, `shelf`, `reson`, `resbank`, `colored`, `smooth_noise`, `fades`, `curve`, `shape`, `phase`, `modal`, `pan`, `st`, `make_ir`, `convolve_st`, `read_wav`, `write_wav`, `integrated`, `momentary`, `short_term`, `lra`, `true_peak`, plus `cached(name, fn, cache_dir="_cache")`).
- `kit/tools/instruments.py`: Synthesized instrument bank importing from `dsp`.
- `kit/tools/mix.py`:
  - Legacy CLI preserved 100%: `python mix.py <voice> <music.wav> <sfx.wav> [out.wav]`
  - New optional flags: `--duck <work/words.json>` (`--duck-db -3.0`), `--master` (`--lufs -14.0`, `--ceil -1.2`), `--report <work/cues.md>`, `--mono`.

- [x] **Step 1: Port `kit/tools/dsp.py` & `kit/tools/instruments.py`**
  - Copy `G:\Project\cartoon-3d-short\claude-animated-shorts\templates\audio\dsp.py` and `instruments.py` into `kit/tools/`.
  - Add compact `cached(name, fn, cache_dir="_cache")` helper to `dsp.py` (`.npy` stem cache so tweaking 1 SFX avoids re-synthesizing music).

- [x] **Step 2: Upgrade `kit/tools/mix.py`**
  - Preserve **exact default behavior** when called as `python mix.py voice.mp3 music.wav sfx.wav [out.wav]`:
    - Music gated-RMS locked to `-6.02 dB` (50%) vs voice; SFX gated-RMS locked to `-6.02 dB` with peak capped at `0.7×` voice peak; zero ducking unless `--duck` is specified.
  - **Stereo Preservation:**
    - Probe/load `music.wav` and `sfx.wav` preserving channels (`(2, N)` stereo or `(1, N)` mono via `ffmpeg` / `wave`). If either stem is stereo (and `--mono` is not set), place mono voice at stereo center (`L = R`), preserve full stereo imaging of music & SFX, and write 24-bit 48 kHz stereo WAV! (If all inputs are mono, still writes clean WAV.)
  - **Optional Speech-Keyed Ducking (`--duck <words_json>`):**
    - Accepts array `work/words.json`, object `words.json`, or `work/subtitles.json`.
    - Computes smooth attack (`70 ms`) / release (`450 ms`) / pre (`80 ms`) / post (`120 ms`) gain curve dipping music by `--duck-db` (default `-3.0 dB`) during speech spans and blooming naturally in sentence gaps.
  - **Optional Master + 4× Oversampled True-Peak Limiter (`--master`):**
    - Measures BS.1770-4 integrated LUFS via `dsp.integrated()`, applies linear gain to `--lufs` (default `-14.0`), runs 4× oversampled look-ahead limiter (`scipy.signal.resample_poly` + `ndimage.minimum_filter1d`) to `--ceil` (default `-1.2 dBTP`), writes 24-bit stereo `mix.wav` (or `out_path`).
  - **Optional Loudness Report (`--report <path>`):** Writes measured voice/music/SFX levels, integrated LUFS, LRA, and True Peak summary.

- [x] **Step 3: Verify Task 5**
  ```powershell
  python -m py_compile kit/tools/dsp.py kit/tools/instruments.py kit/tools/mix.py
  python kit/tools/mix.py --help
  ```
  (Detailed automated assertions run in Task 8 `tests/test_mix.py`.)

---

### Task 6: Update `finish.ps1` / `finish.sh` & `setup.ps1` / `setup.sh`

**Files:**
- Modify: `kit/tools/finish.ps1`
- Modify: `kit/tools/finish.sh`
- Modify: `kit/tools/setup.ps1`
- Modify: `kit/tools/setup.sh`

- [x] **Step 1: Upgrade `kit/tools/finish.ps1` & `kit/tools/finish.sh`**
  - Rename default clean output to `out/<Title>_clean.mp4` (explicitly preserving Pass 1 clean master for Pass 2 `package.mjs`).
  - If `mix_raw.wav` exists, apply `-14.0 LUFS` linear gain + `-1 dBFS` limiter -> `mix.wav` (48 kHz stereo); if `mix.wav` already exists and is newer than `mix_raw.wav` (e.g., produced by `mix.py --master`), reuse `mix.wav` cleanly without double-limiting!
  - Encode `frames/f%04d.jpg` (automatically preserving 1080p or 2K `1440×2560` resolution) + `mix.wav` via `h264_nvenc` (GPU) with auto-fallback `libx264 -crf 16`.
  - Invoke `python short_qa.py <clean.mp4> out/qa_clean [work/shots.json]` for comprehensive frame-by-frame QA (fallback to ffmpeg freeze/black check only if `short_qa.py` is missing).

- [x] **Step 2: Update `kit/tools/setup.ps1` & `kit/tools/setup.sh`**
  - Ensure all new `kit/tools/*.mjs`, `kit/tools/*.py`, `kit/tools/*.html`, `finish.ps1`, `finish.sh` are copied to the new project folder (excluding `setup.ps1`/`setup.sh` itself).
  - Create a starter `meta.json` in the project root (if not present) with sensible defaults (`renderMode: "A"`, `scale: 1.3333333333333333`, `bgMode: "3d-frame"`, `subtitleStyle: "active-baris"`, `showSubtitles: true`, `showWatermark: true`).
  - Keep `.kitroot` so `render.mjs`, `package.mjs`, and `thumb.mjs` resolve `kit/vendor/pbr/` and `kit/channel.json` zero-copy.

- [x] **Step 3: Verify Task 6**
  - Run `setup.ps1` into a fresh scratch folder and verify all new tools (`align_words.py`, `package.mjs`, `overlay.html`, `subtitle_chunks.mjs`, `thumb.mjs`, `thumb.html`, `make-youtube.mjs`, `short_qa.py`, `sbs_sheet.py`, `dsp.py`, `instruments.py`, `meta.json`, `.kitroot`) are present and `web/pbr/` is NOT duplicated.

---

### Task 7: Upgrade `SKILL.md` (Mode Choice Prompt, Checkpoints A & B, Packaging, Look Targets, Readability Traps)

**Files:**
- Modify: `g:\Project\reacmora\cartoon-short-kit\SKILL.md`

- [x] **Step 1: Update `SKILL.md` thoroughly (keeping it concise, actionable, and 100% synced with Fase 1 + Fase 2 CLI)**
  - **Language & Rules:** Support English and Indonesian (matching user's language); clean 3D Pass 1 master first, optional Pass 2 packaging (`Subtitles`, `Watermark`, `Thumbnail`, `YOUTUBE.md`); 2K vertical final (`SCALE=1.3333333333333333` -> `1440×2560`) supported cleanly.
  - **Mandatory User Visual Mode Choice (Stage 2 → Stage 3 & Stage 1 Intake):**
    - Immediately after the user picks an idea/topic (or supplies a script/VO at Intake), **ask the user to choose the render mode** before authoring `PLAN.md` / `world.js`:
      1. **Mode Visual Original (`RENDER_MODE = 'A'` — Toon Inked):** Classic hand-painted 3D toon look (`twoTone` + `InkPass` across the whole world).
      2. **Mode Hybrid PBR (`RENDER_MODE = 'D'` Outdoor Selective / `RENDER_MODE = 'B'` Indoor Dark):** Real CC0 1K PBR textures (`rock`, `dirt`, `cobble`, `wood`, `brick`, `metal`, plus `fetch_pbr.py`) on major surfaces so 2D characters pop — include a tailored recommendation (`D` vs `B`) based on the story's setting.
    - Also confirm packaging preferences if unspecified (subtitle style `active-baris` vs `punch-1-3` vs off; watermark handle).
  - **Stage 4 Architecture & Directing Updates:**
    - Modular workflow: only author `web/world.js` (`createWorld(ctx)`) and `web/story.js` (`RENDER_MODE`, `SHOTS`, `XFADE`, `FLASH_AT`, `camFromKeys`, `lerpDof`); leave core engine files untouched.
    - Document 3 lighting moods (`day`, `golden`, `night`), upgraded `toon.ts` (21 `FACE`, 16 `L`/`R` `ArmPose`, `skinHands`, `blush`, `fakeStache`, modular `Outfit`, 5 hats, 10 comic FX), HD `paint.js`, `build.js` (`tbox`, `strut`, `Batch`, `sightLines`), and Hybrid PBR gotchas (`applyPbrScene`, `rx=1, ry=1` on `tbox`, max 1 shadow light in Mode B, `≤ 15 MB` PBR pack budget).
  - **Mandatory Preview Checkpoints (replace *"Do everything from here without stopping"*):**
    - **Checkpoint A (before Pass 1 full 3D render):** Render stills at `SCALE=0.5`, build labeled contact sheet (`python sheet.py stills/a stills/sheet_a.jpg`), synthesize audio (`mix.wav`), **STOP and present sheet + audio for user approval** before full 3D render (skip only if user explicitly requests unattended end-to-end).
    - **Checkpoint B (before Pass 2 full packaged render):** Author `meta.json` & `YOUTUBE.md`, run `node make-youtube.mjs`, `node thumb.mjs`, and `node package.mjs --stills <f1,f2,f3,f4>`, **STOP and present `pkg_stills/`, `thumbnail.jpg`, `thumbnail_small.jpg`, and `out/youtube.txt` for user approval** before running `node package.mjs`.
  - **Audio Updates:** Document legacy flat `-6 dB` gated-RMS mode + optional stereo `dsp.py`/`instruments.py` + `--duck work/words.json` + `--master` 4× oversampled limiter.
  - **Measured Look Targets & Readability Traps:** Add calibrated numeric targets (`STYLE_BIBLE.md` / Bridge look) and the verified 8-item Readability Traps checklist (unlit signs, 2-rope swings, no props `< 2 m`, no clipped bush blobs, inner rim only, balcony camera height ~2.5 m, no flat holds `>= 12f`, non-mirrored text).

- [x] **Step 2: Verify Task 7**
  - Audit every CLI command mentioned in `SKILL.md` against actual file names & flags in `kit/tools/` to confirm 100% parity.

---

### Task 8: Automated Unit Test Suite (`tests/`)

**Files:**
- Create: `tests/test_motion.mjs`
- Create: `tests/test_pbr.mjs`
- Create: `tests/test_subtitles.mjs`
- Create: `tests/test_make_youtube.mjs`
- Create: `tests/test_align_words.py`
- Create: `tests/test_mix.py`

- [x] **Step 1: Create Node unit tests (`tests/test_{motion,pbr,subtitles,make_youtube}.mjs`)**
  - `tests/test_motion.mjs`: Tests `deg`, `dist3`, `ramp` (`b === a`), `M.smooth/easeOut/back (>1)/anticip (<0)/spring`, `spline` (0/1/2/3+ points & endpoints), `camFromKeys` (degrees `roll`, `path`, monotonic `creep`, `kicks` + custom `dur`), `lerpDof` (`cInf`/`cinf`), `idle`, `blinkAt`, `walk`, `q`.
  - `tests/test_pbr.mjs`: Uses Node 22 `module.registerHooks` (3 lines) to map `./lib/three.module.js` -> `kit/vendor/three.module.js`; asserts `PBR_LAYER === 3` and matches `NOINK = 3` in `kit/engine/ink.js`, verifies all 6 starter packs in `kit/vendor/pbr/` exist (`diff/nor/rough.jpg`) with total `<= 15 MB`, tests `markPbr()`, `applyPbrScene()` enabling `PBR_LAYER`, and `pbrMat()` non-mutating `cloneRep()` isolation.
  - `tests/test_subtitles.mjs`: Tests `buildChunks()` (`active-baris` <=5w/<=24c, `punch-1-3` <=3w/<=16c), `activeChunkAt()` clearing silence gaps `> 0.35s`, `overlayStateAt()` pop steps, and `resolveWatermarkText()` rejecting empty/whitespace.
  - `tests/test_make_youtube.mjs`: Tests valid `YOUTUBE.md` pass + `formatYoutubeTxt()`, rejection of em-dash `—`, title `> 100` chars, `< 3` hashtags, `< 6` tags, and missing Description/Pinned Comment.

- [x] **Step 2: Create Python unit tests (`tests/test_align_words.py` & `tests/test_mix.py`)**
  - `tests/test_align_words.py`: Tests Indonesian number & year compaction (`sembilan belas dua lima` -> `1925`, `dua puluh ribu` -> `20 ribu`, `kilometer per jam` -> `km/jam`), split/merged Whisper token alignment (`sayang` + `bara` -> `sayembara`, `baktruk,` -> `bak` + `truk,`), both plain `script.txt` and `SCRIPT.md` parsing in `parse_script_lines()`, and 0 overlap / 0 negative duration invariant.
  - `tests/test_mix.py`: Generates deterministic synthetic WAV stems in `tempfile.TemporaryDirectory()`, tests:
    1. Legacy flat mode: music gated-RMS within `±0.15 dB` of `-6.02 dB` vs voice, SFX peak `<= 0.7×` voice peak.
    2. Stereo mode: stereo music stem preserves `L != R` separation while voice stays centered.
    3. `--duck`: music RMS drops measurably during speech windows vs silent gaps.
    4. `--master`: integrated loudness lands near target LUFS and `true_peak <= -1.0 dBTP`.

- [x] **Step 3: Run Full Automated Test Suite**
  ```powershell
  node --test tests/test_motion.mjs tests/test_pbr.mjs tests/test_subtitles.mjs tests/test_make_youtube.mjs
  if ($LASTEXITCODE -ne 0) { throw "Node tests failed" }
  python -m unittest tests/test_align_words.py tests/test_mix.py -v
  if ($LASTEXITCODE -ne 0) { throw "Python tests failed" }
  ```
  Expected: 100% tests pass with 0 failures.

---

### Task 9: End-to-End Dry-Run Verification (Packaging, Thumbnail, QA, Stereo Mix) & Regression Check

**Files:**
- Scratch test project under `C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test-phase2` (outside repo, zero pollution).

- [x] **Step 1: End-to-End Dry-Run of Pass 1 Clean -> Pass 2 Packaged + Thumbnail + YouTube + QA**
  - Scaffold `scratch/test-phase2` via `kit/tools/setup.ps1`.
  - Render 15 frames (`0-14`) of Mode A at `SCALE=1` (1080×1920) AND synthesize a 0.5 s voice + stereo music + SFX mix via `mix.py --duck ... --master --report work/cues.md`.
  - Run `finish.ps1 "Demo Short"` -> verify `out/Demo-Short_clean.mp4` + `out/qa_clean/report.md` + `out/qa_clean/sheet_0000.jpg`.
  - Create sample `meta.json` (both `active-baris` and `punch-1-3`, with watermark `"oke,sini"` and empty `""` check) + `YOUTUBE.md` + `work/subtitles.json`.
  - Run `node make-youtube.mjs` -> verify `out/youtube.txt`.
  - Run `node thumb.mjs` (mode `3d-frame` AND mode `image`) -> inspect `out/thumbnail.jpg` (`1080×1920`) and `out/thumbnail_small.jpg` (`180×320`) visually via `read_file`.
  - Run `node package.mjs --stills 2,7,12` (inspect `out/pkg_stills/` visually via `read_file` to verify YouTube Shorts safe zones + crisp typography + subtle watermark).
  - Run `node package.mjs` (full Pass 2 sparse-state pipe + `ffmpeg` overlay + `mix.wav` mux) -> verify `out/*_final.mp4` specs via `ffprobe` (`1080×1920`, 30 fps, 48 kHz stereo AAC) and `out/qa_final/report.md` (0 black/frozen/pop frames).

- [x] **Step 2: Final Repo Hygiene & Regression Check**
  - Confirm `shorts/eiffel-1925/` and `shorts/internet-mati-7-hari/` are completely unmodified.
  - Re-run full automated test suite (`node --test` + `python -m unittest`).
  - Mark Phase 2 plan complete and report final verification evidence.
