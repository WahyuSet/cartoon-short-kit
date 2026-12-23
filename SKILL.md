---
name: cartoon-audio-short
description: Make a 2K vertical animated cartoon short (1440x2560 default, 1080p optional, Vanilla Three.js + Playwright, zero Remotion). Offers 10 ideas, lets the user pick Original Toon vs Hybrid PBR visual mode, writes an EN/ID script, turns voiceover into a clean 3D master + packaged MP4 (safe-zone subtitles, watermark, 9:16 thumbnail, YouTube metadata), with synthesized stereo/mono music and SFX. Use for any cartoon short or animated story video request.
---

# Cartoon short: idea → visual mode → script → voiceover → clean 3D master → packaged MP4 + YouTube pack

The look: **procedural 3D bean-head cartoon characters** (`actor3d.js` — 3D egg-sphere heads with crisp 2D cartoon expressions, 3D capsule torsos, sculpted 3D hats, curved 3D dark-ink noodle limbs + 3D held props, and always-on 360° cartoon outlines in Mode A/D/B) inside a richly sculpted 3D world with `twoTone` lighting + rim light, **half-res edge-aware SSAO**, anti-aliased `InkPass` v2 outlines (or optional **Hybrid PBR** surfaces), HD painted textures, 2-pass thin-lens DOF, HDR Mipmap Bloom, 7-knot colour grade, and gliding 3/4 cameras. Output is 30 fps **2K vertical `1440x2560`** by default (`SCALE=0.5` for fast preview, `SCALE=1` for 1080p override), zero Remotion and zero bundler. (Legacy 2D `Card` actors remain 100% supported for backward compatibility.)

## Rules
- Stories, characters, and shots are always original. Never recreate another creator's video shot for shot.
- Language follows the user's request (**English or Indonesian** supported end-to-end: script, `align_words.py` number compaction, subtitles, thumbnail copy, `YOUTUBE.md`).
- No real, named living people as characters, and no brand mascots or logos.
- **2-Pass Clean Master Rule:** Always render a clean 3D master (`out/<Title>_clean.mp4`) in Pass 1 with no overlays baked into WebGL. Apply optional burned-in subtitles and plain-text watermark in Pass 2 (`package.mjs`). Diegetic 3D text (carved message, street sign, newspaper) is fine, must read non-mirrored, and should use an unlit material so side-sun lighting does not turn it grey-blue.
- Never edit or re-time the voice. Every visual reaction lands 0–3 frames before its word.
- **Audio levels:** Default `mix.py` locks music to **50% of voice gated RMS (−6.02 dB)** and SFX to 50% with peaks capped at 0.7× voice peak. Optional studio mode adds stereo imaging (`dsp.py`/`instruments.py`), speech-keyed `--duck work/words.json` (−3 dB under speech, blooming in pauses), and `--master` (4× oversampled true-peak limiter to −14 LUFS / ≤ −1.2 dBTP). Always mix with `mix.py`, never by hand.
- **Mandatory Visual Mode Choice:** Never silently pick Mode A vs Hybrid PBR — always offer the choice to the user after topic selection (or at Intake if they already bring a script/voiceover).
- **Mandatory Preview Checkpoints:** Pause and wait for user approval at **Checkpoint A** (after stills contact sheet + audio mix, before Pass 1 full 3D render) and **Checkpoint B** (after `pkg_stills/`, `thumbnail.jpg` + `thumbnail_small.jpg`, and `out/youtube.txt`, before Pass 2 full packaged render), unless the user explicitly asks to skip previews and render straight through.

## Stage 1: Intake (always first)
If an audio file is already attached, ask for the script text (if not provided) **and** ask the user's preferred **Visual Mode** (Original Toon vs Hybrid PBR) + packaging options (subtitle style, watermark handle), then jump to Stage 4.
Otherwise ask one `AskUserQuestion` (or plain text): **"Where are you starting from?"**
- **Voiceover ready**: ask for the upload + script text + Visual Mode choice + packaging options → go to Stage 4.
- **I have a script, need the voiceover**: ask Visual Mode choice, tighten script per Stage 3, give recording tips → wait for VO → go to Stage 4.
- **Need video ideas and a script**: ask target length (default 20–30 s; 45–70 s allowed) → go to Stage 2.

## Stage 2: 10 video ideas → Visual Mode Choice
Give exactly 10 numbered ideas in one reply and ask the user to reply with a number (or "more"). Each idea gets:
- **Title** (5–8 words, curiosity-driven).
- **Hook line**: first spoken sentence, a paradox stated as fact.
- **The twist** in one line.
- **Why it animates well**: 2–3 big visual moments.
- **True or legend**: documented history, disputed account, or folklore (verify facts with web search before presenting anything as true).

### Stage 2b: Choose Visual Mode & Packaging (MANDATORY after user picks a topic)
Immediately after the user selects a topic, ask one concise `AskUserQuestion` (or plain text) offering the two visual modes with a tailored recommendation based on the story's setting:
1. **Mode Visual Original (`RENDER_MODE = 'A'` — Toon Inked):** Classic hand-painted 3D toon world (`paint.js` HD + `twoTone` + `InkPass` everywhere). Best for bright comedy, fables, and comic-book stories.
2. **Mode Hybrid PBR (`RENDER_MODE = 'D'` Outdoor / `RENDER_MODE = 'B'` Indoor):** Real CC0 1K PBR textures — **14 built-in packs** covering both rustic/historical (`brick`, `cobble`, `dirt`, `metal`, `rock`, `wood`) and bright/city/interior (`wood_white`, `wood_light`, `plaster`, `concrete`, `asphalt`, `marble`, `roof`, `metal_clean`), plus on-demand `python fetch_pbr.py --list` — on large surfaces so 3D characters pop out sharply:
   - Recommend **Mode D (Outdoor Selective Hybrid)** for historical streets, nature, castles, ruins, survival, or world-fact exteriors (PBR surfaces on `NOINK` with zero scribbles; trees/roofs/cartoon props keep `twoTone` + `InkPass` with automatic depth occlusion).
   - Recommend **Mode B (Indoor / Dark / Candlelit Hybrid)** for caves, dark rooms, workshops, bunkers, or night interiors (`InkPass` OFF, up to 3–4 non-shadow `PointLight`s, HDR Bloom, ACES Filmic, faster render).

At the same time confirm packaging defaults if not yet stated: **Subtitles** (`active-baris` default / `punch-1-3` / `punch-pop` / none) and **Watermark** — if `kit/channel.json` has an empty `watermarkText: ""`, explicitly ask the user for their channel handle (or confirm OFF) so they never accidentally get a watermark-free video when they expected one. Record the chosen `renderMode` in `work/PLAN.md`, `web/story.js`, and `meta.json`.

## Stage 3: Script (after topic & mode are chosen)
Write spoken narration only (~3.7 words/s: 20 s ≈ 75 words, 30 s ≈ 110, 60 s ≈ 220):
1. **Hook** (sentence 1, no setup): the absurd fact.
2. **Setting** (1–2 lines): when, where, who, concrete detail.
3. **Escalation** (2–4 beats, each bigger): others doubt/mock + one exaggeration joke.
4. **Mystery / pivot**: "But when..." / "You see," / "Begini," introducing the real mechanism or everyday analogy.
5. **Twist / payoff**: short, ironic, lands on the final word.

Write plain spoken prose (English or Indonesian), contractions, 8–15 words per sentence, numbers written as spoken words (so TTS pronounces them cleanly; `align_words.py` automatically compacts Indonesian numbers like `1932`, `20 ribu`, `50 km/jam` for screen subtitles). Never describe what the viewer already sees. Return the copyable script + word count + estimated length + one-paragraph visual plan + recording tips, and ask for the voiceover upload.

## Stage 4: Build the video (after voiceover is uploaded)

### 4.0 Scaffold project from kit
- Windows PowerShell: `powershell -ExecutionPolicy Bypass -File kit/tools/setup.ps1 shorts/<slug>`
- Linux/macOS Bash: `bash kit/tools/setup.sh shorts/<slug>`

Copies modular engine (`web/core.js`, `actor3d.js`, `lights.js`, `shade.js`, `cardshade.js`, `ink.js`, `post.js`, `pbr.js`, `build.js`, `paint.js`, `motion.js`), vendored Three.js r160, stripped `toon.ts` → `web/toon.js`, all tools, starter `meta.json`, and writes `.kitroot` so `/pbr/*` (`kit/vendor/pbr/`, 14 CC0 1K packs ~22 MB) and `kit/channel.json` are served **zero-copy** without duplicating textures per short.
- Requirements: Node 22.6+, Python 3 with `numpy`, `Pillow`, `scipy`, `faster-whisper` (optional fallback DP exists), `ffmpeg`/`ffprobe`, Playwright Chromium.

### 4.1 Timing & Subtitle Alignment
- Raw/untrimmed external TTS: `python timing.py raw_voice.mp3 script.txt --out work --prepare --lang id` (converts to frame-exact 48 kHz 24-bit `voice.wav`, transcribes with Whisper + `initial_prompt`, writes `work/words.json`, `work/phrases.json`, and normalized `work/subtitles.json`).
- Already-prepared audio: `python timing.py voice.wav script.txt --out work [--lang id|en]`.
- Re-align subtitles only after script typo edit: `python align_words.py script.txt work/words.json`.
- Verify `work/phrases.json` & `work/subtitles.json` (0 overlaps, clean numbers/spelling). `TOTAL = frames30`.

### 4.2 Shot Plan (`work/PLAN.md` before 3D code)
Header notes `Render Mode: A | D | B` and `Resolution: 2K 1440x2560 (default)` (or `1080p` if requested). One row per shot: `frames | words | zone | light (day|golden|night) | shot size | camera move | rack-focus DOF | acting/props/FX | SFX`.
- Frame 0 is already the hook image. Illustrate every sentence literally; props carry the jokes (*show, don't tell* — avoid giant yellow exposition signs).
- **Narrow vertical 9:16 math:** `W_half = d * tan(hfov/2)`, `hfov = 2 * atan(tan(vfov/2) * 0.5625)`. At `fov 40°` and `d = 4 m`, total width is only `±0.8 m` — stage characters **in depth** (foreground prop → close MCU hero at ~4–5 m → bokeh landmark background).
- Vary shot sizes & **3D camera depth angles**: `3/4 hook MCU → high-angle crane reveal → over-the-shoulder two-shot → low-angle hero push-in → prop insert CU → reaction CU → golden twist orbit + roll`. **Never** shoot perpendicular/flat against walls, shop counters, or facades — always angle cameras 25°–55° obliquely so vanishing-point lines and parallax read strongly in 3D!
- Light moods: `day` (oblique 3/4 sun `az 58 / el 36`, crisp cast shadows + SSAO + subtle cool rim), `golden` (backlit low sun `az 12 / el 9`, warm orange rim), `night` (cool moonlight + crisp blue rim + warm local lanterns).

### 4.3 World (`web/world.js`) — Core Engine Files Stay Untouched
Author ONLY `web/world.js` (`export async function createWorld(ctx)`) and `web/story.js`. Do not edit `core.js`, `actor3d.js`, `shade.js`, `ink.js`, `post.js`, or `pbr.js`.
- **Sculpted 3D Geometry First (No Flat Primitives!):**
  - Use `B.building3D(opts)` for cottages/shops/houses (stepped stone plinth, protruding timber posts/beams, recessed 3D windows with sills & angled shutters, 3D doorway + step, gabled overhang roof with rafter tails, chimney) — never plain boxes with flat painted windows.
  - Use `B.cliffRock3D(w, h, d, opts)` for cliffs and boulders (stratified organic rock facets) — never vertical rectangular cubes.
  - Use `B.pineTree3D(opts)` / `B.leafyTree3D(opts)` for organic sculpted trees — never smooth bare cones.
  - Use `B.bevelBox(w, h, d, bevel, tile)` for hero counters, crates, steps, pedestals, and sign frames so edges catch highlights and SSAO creases.
  - Use `B.sightLines` / `B.hitsSightLine` to cull camera-blocking buildings/trees.
- **Mode A (Visual Original — Stylized 3D Toon, Bright Default):** Build with `Shade.twoTone(new THREE.MeshLambertMaterial({ map: P.<texHD>() }))`, HD `paint.js` library — prefer the bright clean cartoon pack (`stoneTileBrightHD`, `grassBrightHD`, `woodHoneyHD`, `plasterBrightHD`) alongside classic HD textures (`planksHD`, `beamHD`, `stoneHD`, `cobbleHD`, `cobbleBoldHD`, `roofHD`, `slateRoofHD`, `grassHD`, `facadeHD`, `rustIronHD`, `wornMetalHD`, `parquetHD`, `wainscotHD`, `marbleHD`, `rottenWoodHD`, `plasterHD`, `dirtHD`, `mossyOverlay`, `cloudHD`). `LIGHT_STYLE = 'bright'` is the default (front-3/4 sunlit faces, clean ~65% shadows, light SSAO `0.24`, luminous indigo nights); export `LIGHT_STYLE = 'classic'` only when a story intentionally wants deeper moody contrast.
- **Mode D (Outdoor Selective Hybrid PBR):** `const pbr = await PBR.loadPbrPack([...])` — pick textures matching the story's mood & era:
  - **City / Bright / Modern / Clean Interiors:** `wood_white`, `wood_light`, `plaster` (tint cleanly to any wall colour), `concrete`, `asphalt`, `marble`, `roof`, `metal_clean`.
  - **Rustic / Historical / Nature:** `wood` (dark weathered planks), `brick`, `cobble`, `dirt`, `rock`, `metal` (rusty iron).
  - Fetch niche extras into `<project>/web/pbr/` in 1 command: `python fetch_pbr.py --list` then `python fetch_pbr.py grass` (or `python fetch_pbr.py <name> <polyhaven_slug>`).
  Put large surfaces (`pbrMat(pbr.xxx)`) on `NOINK` with `PBR.markPbr(mesh)`. Bright preset defaults (`pbrHemiI: 1.05`, `env: 0.62`, `aoStrength: 0.24`) keep bright daylight scenes clean without muddy shadows (in `LIGHT_STYLE = 'classic'`, keep `pbrHemiI <= 0.75` and `env <= 0.50`), and keep nearby buildings/trees sculpted with `B.building3D`/`B.pineTree3D` so styles harmonize instead of clashing.
- **Mode B (Indoor / Dark / Candlelit PBR):** Use `pbrMat()` for walls/floors/props; `InkPass` is automatically OFF, tone mapping switches to `ACES_FILMIC`, SSAO (`0.48–0.52`) grounds dark interiors. Use **max 1** shadow-casting `DirectionalLight` + up to **3–4** non-shadow `PointLight`s (`castShadow = false`) + HDR emissives (`emissiveIntensity: 2.0–5.0`) for Bloom.
- **PBR Gotchas:** Keep default `rx = 1, ry = 1` in `pbrMat()` for `tbox()`/`boxGeo()`/`bevelBox()`/`cliffRock3D()` (pass explicit `rx`/`ry` only on `PlaneGeometry`/spheres). Never enable `castShadow` on `PointLight`s. Keep `kit/vendor/pbr/` ≤ 30 MB (1K JPGs only).

### 4.4 Cast & FX (`web/actor3d.js`, `web/toon.js`, `web/story.js`)
**Default for all new shorts: Expressive 3D Bean-Head Characters (`actor3d.js` + Expressive Face v2)!**
- In `actorsAt(f, T, shotId)`, return declarative 3D actor objects with `outfit` (auto-pooled by `id` in `core.js`, bright-shaded 3D heads with `shadeFloor: 0.78` so faces never go muddy grey, volumetric 3D torso/hat on Layer `0` for 360° `InkPass` outlines + automatic uniform `BackSide` outlines in Mode B + real 3D cast shadows + gentle SSAO):
  `{ id: 'seller', x, y, z, jumpY, yaw, s, outfit, expr, blink, look, lookY, pupilScale, mouthOpen, browL, browR, sweat, headYaw, headPitch, headTilt, bodyPitch, bodyYaw, bodyTilt, bob, squash, headSquash, hatPop, hatTilt, shrug, shrugL, shrugR, stance: 'normal'|'wide'|'lungeL'|'lungeR'|'cower'|'jump', armL, armR, propL, propR, mode: 'stand'|'march'|'stroll'|'sit', walkPhase, wave, blush, fakeStache }`.
- **Expressive Face v2 (31 `FACE` presets):** Defaults to `faceStyle: 'expressive'` (bold sclera + glancing pupils + asymmetric brows). Includes all 21 classic presets plus 10 high-contrast presets: `smug`, `suspicious`, `panic`, `awkward`, `furious`, `determined`, `cringe`, `excited`, `sad`, `scheming`. Combine with `look`/`lookY`, `pupilScale`, `browL`/`browR` overrides, `mouthOpen` (`0..1`), and `sweat` (`0..4` attached drops).
- **Limbs, Stances & Outlines:** Defaults to `outfit.limbStyle = 'noodle'` (curved 3D thin dark-ink Bezier limbs + short 3D stick-feet — clean 3D volume & cast shadows); pass `limbStyle: 'tube'` for sleeved 3D cylindrical limbs + boots. Supports 23 `ARM_POSES` (`hang`, `hip`, `point`, `two`, `thumb`, `up`, `wave`, `chin`, `cross`, `cheek`, `cover`, `whisper`, `slide`, `belly`, `temple`, `reach`, plus `shrug`, `cower`, `thrust`, `guard`, `present`, `raise`), smooth **`blendArm(poseA, poseB, t, M.back)`** pose-to-pose transitions, active leg `stance`s, 11 sculpted 3D hats (`fedora`, `bowler`, `flatcap`, `cap`, `tophat`, `shako`, `shako_tall`, `beret`, `bonnet`, `helmet`, `crown`), **11 hair styles** in both 3D and 2D (`hair`, `hair_bowl`, `hair_bun`, `hair_long`, `hair_ponytail`, `hair_spiky`, `hair_curly`, `hair_sidepart`, `hair_balding`, `hair_balding_white`, `hair_mullet`), 3D `beard`/`cape`/`dress`, and 12 built-in 3D held props (or custom `THREE.Object3D`).
- Legacy 2D billboard cards (`{ key, x, y, z, draw: (p) => T.bodyFront(...) }`) remain supported automatically for backward compatibility.
- 12 reusable `600x600` comic FX cards (`square: true` in `fxAt`): `fxSparkle`, `fxQuestion`, `fxSweat`, `fxCoin`, `fxBill`, `fxZ`, `fxDust`, `fxSteam`, `fxLeaf`, `fxDrip`, plus `fxImpactRing` and `fxSparks` for strikes/clashes.
- `story.js` exports `RENDER_MODE`, `LIGHT_STYLE` (optional `'bright'` default | `'classic'`), `TOTAL`, `SHOTS`, `XFADE` (optional), `FLASH_AT` (optional), `SSAO_OPTIONS` (optional), `shotAt`, `camAt` (`roll` in **degrees**), `dofAt`, `lightFor` (optional overrides, including per-frame `satMul` `0..1+` for grayscale/desaturation shifts and `Lights.lerpLight('day', 'golden', t, lightStyle)` for smooth within-shot lighting, sky, and grade transitions), `worldAt`, `actorsAt`, `fxAt`.

### 4.5 Motion, One-Take Drone Camera & Beat-by-Beat Acting (`web/motion.js`, `web/post.js`)
- **One-Take FPV Drone Flow & Camera Motion Blur:** Connect locations inside one cohesive 3D landscape whenever possible so you can link beats with fast **whip-pans (`ease: 'whip'` / `'expoInOut'`, 12–24 f)**, **crane pull-outs to 90° top-down**, and **FPV dive-bombs (`ease: 'dive'`)** instead of flat hard cuts. `post.js` automatically applies deterministic depth-reprojection **camera motion blur** (0 blur on calm holds/drifts, crisp horizontal/radial streaks during fast whips/dives; disable or tune via `export const MOTION_BLUR = false | { shutter, strength, maxBlur }`).
- **Rhythm rule:** Hold calmly with gentle push-in or `camTrack()` for **1.5–3.5 s** so faces and subtitles read effortlessly, then execute a sharp **0.4–0.8 s** speed-ramp whip/dive (`fovKick: 6..12`, `bank: ±4..8°`) into a contrasting scale (`Tight CU ↔ Tracking ↔ High Bird's-Eye`).
- `camFromKeys(keys, f, { creep, kicks })`: supports `path`, `lookPath`, `fovKick`, `bank`, speed-ramp easings (`smooth`, `easeOut`, `whip`, `expoInOut`, `dive`), anti-freeze `creep`, and 7-frame decaying impact `kicks`. Use `camTrack(targetPos, offset)` + `lerpCam(a, b, t)` to smoothly glide into and out of moving-subject tracking shots.
- `lerpDof(a, b, M.smooth(ramp(...)))` for smooth focus racks (~14 f).
- **Beat-by-beat acting rule (never freeze 1 expression for a whole 4–6 s shot!):**
  - Change expression, eye dart (`lookDart`), or gesture every **0.5–1.2 s (15–36 frames)** aligned to spoken beats using `beatSwitch(f, beats)` + `blendArm(prev.armR, cur.armR, t)` (zero 1-frame teleport snaps!).
  - Every on-screen 3D character runs `idle3D(f, seed)` + `blinkAt(f, seed)` (additive to shot acting, never overwritten to zero).
  - Use `reactPop(f, f0)` for surprises/impacts (automatic anticipation dip → stretch + jump + `hatPop` → spring settle), `lungeAnim(f, f0)` for strikes/pushes (`stance: 'lungeR'` + `fxImpactRing`/`fxSparks`), `laughAnim(f, seed)` for laughs, and `talkAnim(f, speaking, seed, words)` for lively `mouthOpen` lip beats. Use `walk()` for planted steps and `q()` on 2D card cache keys.

### 4.6 Look Check + Sound + **Checkpoint A (MANDATORY PAUSE)**
1. Render fast stills at `SCALE=0.5` across shot middles, transitions, and key actions:
   - PowerShell: `$env:SCALE="0.5"; node render.mjs stills/a "5,40,..."`
   - Build labeled natural-sorted contact sheet: `python sheet.py stills/a stills/sheet_a.jpg --cols 7`
2. Synthesize audio stems (`audio.py` using `dsp.py` + `instruments.py` or external CC0 Foley WAV samples via `dsp.place_sfx(sfx, "pop", t)` resolved zero-copy from `<short>/sfx/` or `kit/vendor/sfx/`) and mix:
   - Standard flat −6 dB: `python mix.py voice.wav music.wav sfx.wav`
   - Studio stereo + speech ducking + 4× true-peak master: `python mix.py voice.wav music.wav sfx.wav mix.wav --duck work/words.json --master --report work/cues.md`
3. **Checkpoint A:** Inspect `stills/sheet_a.jpg` against the Readability Traps below, then **present `stills/sheet_a.jpg` and `mix.wav` to the user and STOP for approval** before running the slow full 3D render (skip only if the user explicitly requested unattended end-to-end rendering).

### 4.7 Pass 1 — Full Clean 3D Render (2K Default) + QA
- 2K vertical (default, `1440x2560`): `node render.mjs frames "0-<N-1>"` (`RESUME=1` resumes after interruption; `RENDER_BACKEND=cpu` forces SwiftShader fallback).
- Optional 1080p override: `$env:SCALE="1"; node render.mjs frames "0-<N-1>"` (Bash: `SCALE=1 node render.mjs frames "0-<N-1>"`).
- Encode clean master + run frame-by-frame QA:
  - PowerShell: `powershell -ExecutionPolicy Bypass -File finish.ps1 "Title"` → `out/<Title>_clean.mp4` + `out/qa_clean/report.md` + 2 s sheets.
  - Bash: `bash finish.sh "Title"`.
- Always preserve `out/<Title>_clean.mp4` untouched. Inspect `out/qa_clean/report.md` (0 black, 0 unplanned white, 0 frozen spans ≥ 12 f, 0 unplanned pops).

### 4.8 Pass 2 — Packaging, Thumbnail, YouTube Metadata + **Checkpoint B (MANDATORY PAUSE)**
1. Author `meta.json` (`outputName`, `renderMode`, `bgMode: "3d-frame" | "image"`, `heroFrame`, `bgImage`, `titleLines` 1–2 punchy lines, `accentLine`, `badge`, `showSubtitles`, `subtitleStyle: "active-baris" | "punch-1-3" | "punch-pop"`, `showWatermark`, `watermarkText`, `watermarkPosition`).
2. Author `YOUTUBE.md` (`## Titles` 3–5 options ≤ 100 chars, `## Description` 2–3 fact-grounded paragraphs with **zero em-dashes `—`**, `## Hashtags` ≥ 3, `## Tags` ≥ 6 comma-separated, `## Pinned Comment`) and validate/export:
   - `node make-youtube.mjs` → `out/youtube.txt`
3. Generate fast previews before full Pass 2 encode:
   - Thumbnail 9:16 + 1-second mobile readability check: `node thumb.mjs` → `out/thumbnail.jpg` (1080×1920) + `out/thumbnail_small.jpg` (180×320). (Pass `--bg thumb_bg.png` for external/AI illustration.)
   - Overlay safe-zone stills: `node package.mjs --stills <hook,mid,climax,end>` → `out/pkg_stills/` + `out/pkg_stills/pkg_sheet.jpg` (verify subtitles clear Shorts bottom 440 px & right 170 px UI; watermark subtle at `top: 210px, left: 56px`, hidden if empty).
4. **Checkpoint B:** Present `out/pkg_stills/pkg_sheet.jpg`, `out/thumbnail.jpg`, `out/thumbnail_small.jpg`, and `out/youtube.txt` to the user and **STOP for approval** (skip only if user opted out).
5. Full Pass 2 composite + audio mux + final QA:
   - `node package.mjs` → `out/<outputName>_final_2K.mp4` + `out/qa_final/report.md`.
   - Deliver the final packaged MP4, `out/thumbnail.jpg`, and `out/youtube.txt`.

## Measured Look Targets (verified reference)
- **Ink:** World lines ~5.1 px near (6 m) → ~3.3 px far (90 m) at 1080w (`pxScale = H / 1920`), `#030303`, creases ×0.8 from 35°, depth jumps from 1%, fog-tinted 0.3 far; character cards on `NOINK` carry their own plum ink (`#241726`).
- **Colour & Light:** Default `LIGHT_STYLE = 'bright'` balances crisp saturated Pixar/cartoon colors without overexposure (target day median luma ~0.50–0.58, `<5%` pixels >0.95): day front-3/4 sun (`az 136 / el 48`), vibrant azure sky `#197ad4` → `#9fd8fa`, cool indigo cast shadows (`shade [0.44, 0.47, 0.62]`), clean SSAO (`0.30`), and character heads with `shadeFloor: 0.70`. Golden: warm front-side sun (`az 116 / el 20`), peach horizon `#ffc882`. Night: rich twilight indigo (`#182248` → `#364678`, `charTint.b = 1.0` keeps golden rim OFF). Set `LIGHT_STYLE = 'classic'` for deeper moody contrast.
- **Depth & Post:** 2-pass `LensBlur` on ~1/3 of screen time (CU 12–16 px, MS 8–12 px, wides 0 px), focus on eyes. Bloom threshold 1.0, intensity 0.5 (locked 540×960 base MIP). No film grain (quadruples file size).
- **Camera & Motion:** Hold creep 0.15–0.35%/f (zero flat holds ≥ 12 f), smootherstep glides 18–45 f, rolls 3–5°, flip-kicks decaying over 7 f.

## Readability Traps (check at Checkpoint A)
- **Swings:** Never draw one rope disappearing behind a kid (reads as a hanging). Always 2 ropes to a wide plank + clearing A-frame (`T.swingKid`).
- **Near-lens blobs:** Props/flotsam `< 2 m` from camera turn into giant cut-off blobs at frame edges; re-check after moving cameras.
- **Edge bushes:** A foreground bush clipped by the frame edge reads as a "green ball" — make foreground props recognizable or remove them.
- **Unlit signs:** Painted 3D signs lit by a side sun go grey-blue and unreadable — use `MeshBasicMaterial` (unlit) and check text isn't mirrored.
- **Golden rim halo:** Never use an offset outer copy — `cardShade` inner rim only (already built into `cardshade.js`).
- **Railings across faces:** Keep camera ~2.5 m up or inside the railing so rails cross legs, not faces/torsos.
- **Narrow vertical frame:** Never spread 3+ characters flat across X — stage them in depth.
- **Flat perpendicular walls / washed-out fill:** Never frame a shop counter or building straight-on parallel to the image plane (reads like a 2D stage backdrop); angle cameras 3/4 obliquely and keep `pbrHemiI <= 0.75`, `env <= 0.50` so cast shadows + SSAO carve real 3D volume.
- **Static holds:** Any hold without camera `creep` or living character `idle()` triggers `frozen spans >= 12f` in `short_qa.py`.
