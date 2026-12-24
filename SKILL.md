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
- **Cast (Hero vs. Skeptic)**: 1 concrete protagonist doing the weird action + 1 skeptic (boss, foreman, admiral, neighbor, king).
- **Hook line**: first spoken sentence in **present tense** — the protagonist doing an absurd physical action right now (never *"In 1917..."* or *"Did you know..."*).
- **The twist** in one line.
- **Why it animates well**: 2–3 big visual moments.
- **True or legend**: documented history, disputed account, or folklore (verify facts with web search before presenting anything as true).

### Stage 2b: Choose Visual Mode & Packaging (MANDATORY after user picks a topic)
Immediately after the user selects a topic, ask one concise `AskUserQuestion` (or plain text) offering the two visual modes with a tailored recommendation based on the story's setting:
1. **Mode Visual Original (`RENDER_MODE = 'A'` — Toon Inked):** Classic hand-painted 3D toon world (`paint.js` HD + `twoTone` + `InkPass` everywhere). Best for bright comedy, fables, and comic-book stories.
2. **Mode Hybrid PBR (`RENDER_MODE = 'D'` Outdoor / `RENDER_MODE = 'B'` Indoor):** Real CC0 1K PBR textures — **15 built-in packs** covering both rustic/historical/nature (`brick`, `cobble`, `dirt`, `grass`, `metal`, `rock`, `wood`) and bright/city/interior (`wood_white`, `wood_light`, `plaster`, `concrete`, `asphalt`, `marble`, `roof`, `metal_clean`), plus on-demand `python fetch_pbr.py --list` — on large surfaces so 3D characters pop out sharply:
   - Recommend **Mode D (Outdoor Selective Hybrid)** for historical streets, nature, castles, ruins, survival, or world-fact exteriors (PBR surfaces on `NOINK` with zero scribbles; trees/roofs/cartoon props keep `twoTone` + `InkPass` with automatic depth occlusion).
   - Recommend **Mode B (Indoor / Dark / Candlelit Hybrid)** for caves, dark rooms, workshops, bunkers, or night interiors (`InkPass` OFF, up to 3–4 non-shadow `PointLight`s, HDR Bloom, ACES Filmic, faster render).

At the same time confirm packaging defaults if not yet stated: **Subtitles** (`active-baris` default / `punch-1-3` / `punch-pop` / none) and **Watermark** — if `kit/channel.json` has an empty `watermarkText: ""`, explicitly ask the user for their channel handle (or confirm OFF) so they never accidentally get a watermark-free video when they expected one. Record the chosen `renderMode` in `work/PLAN.md`, `web/story.js`, and `meta.json`.

## Stage 3: Script (after topic & mode are chosen)
Default voice: **Character-Driven Storytelling (RicksClips style)** — third-person **present tense** glued to **1 concrete protagonist** + **1 skeptic**, never a dry macro/textbook history summary (unless the user explicitly asks for documentary style). Write spoken narration only (~3.7 words/s: 20 s ≈ 75 words, 30 s ≈ 110, 60 s ≈ 220):
1. **Action Hook (sentence 1, zero setup, present tense)**: Open mid-action on 1 specific person doing something absurd (*"A painter climbs a British warship and covers it in giant zebra stripes."* / *"Pria ini mengaduk semen, lalu menembok jendela kamarnya sendiri sampai gelap total."*). Never open with a year, *"Did you know..."*, or *"Tahun XXXX, masyarakat..."*.
2. **Brief Context + Skeptic Micro-Dialogue (1–2 lines)**: Give the stakes in 1 crisp line, then have the skeptic (boss, admiral, foreman, neighbor) stare and drop **1 short quoted quip** (3–8 words: *"Mate, you can see that thing from space."* / *"Bang, kamu mau tinggal di gua?"*).
3. **Stubborn Escalation / Mini-Demo (2–3 beats)**: The protagonist ignores them, doubles down with concrete physical details, or runs a tiny live test — include 1 deadpan exaggeration or disbelief reaction (optional second micro-quip like *"Wait, what?"* / *"Lho, kok bisa?"*).
4. **Pivot + Simple Explanation (Analogy Optional)**: Bridge with *"You see,"* / *"Well,"* / *"Begini,"* / *"Masalahnya,"* and reveal the real reason in plain language (zero textbook jargon). Use a **kid-simple everyday analogy** (*"like throwing a ball to a friend who's running"*) **ONLY** when explaining an abstract physics or engineering mechanism; **never force** an analogy or modern cutaway when the historical/human motive is already obvious on its own.
5. **Real-World Payoff + Ironic Closer**: Cut back to the real outcome in action and land a short, deadpan punchline on the final word (*"Nobody's laughing at the stripes anymore."* / *"Sejak hari itu, nggak ada lagi yang ketawa."*).

Write tight conversational prose (English or Indonesian), contractions, **7–14 words per sentence**, zero encyclopedic/AI clichés (no *"Tahukah kamu"*, *"Fakta menariknya"*, *"Bukan tanpa alasan"*, *"In a world where..."*). Include **1–2 short quoted micro-dialogues** per script so characters actually speak and react on screen (single VO with a quick tone shift works cleanly with `timing.py` & `align_words.py`). Write numbers as spoken words (so TTS pronounces them cleanly; `align_words.py` automatically compacts Indonesian numbers like `1932`, `20 ribu`, `50 km/jam` for screen subtitles). Never describe what the viewer already sees. Return the copyable script + word count + estimated length + cast (**Protagonist + Skeptic**) + one-paragraph visual plan + recording/delivery tips, and ask for the voiceover upload.

## Stage 4: Build the video (after voiceover is uploaded)

### 4.0 Scaffold project from kit
- Windows PowerShell: `powershell -ExecutionPolicy Bypass -File kit/tools/setup.ps1 shorts/<slug>`
- Linux/macOS Bash: `bash kit/tools/setup.sh shorts/<slug>`

Copies modular engine (`web/core.js`, `actor3d.js`, `lights.js`, `shade.js`, `cardshade.js`, `ink.js`, `post.js`, `pbr.js`, `gltf.js`, `build.js`, `paint.js`, `motion.js`), vendored Three.js r160 + `GLTFLoader.js`, stripped `toon.ts` → `web/toon.js`, all tools, starter `meta.json`, and writes `.kitroot` so `/pbr/*` (`kit/vendor/pbr/`, 15 CC0 1K packs ~23 MB), `/assets/*` (`kit/vendor/assets/`), and `kit/channel.json` are served **zero-copy** without duplicating textures or `.glb` models per short.
- Requirements: Node 22.6+, Python 3 with `numpy`, `Pillow`, `scipy`, `faster-whisper` (optional fallback DP exists), `ffmpeg`/`ffprobe`, Playwright Chromium.

### 4.1 Timing & Subtitle Alignment
- Raw/untrimmed external TTS: `python timing.py raw_voice.mp3 script.txt --out work --prepare --lang id` (converts to frame-exact 48 kHz 24-bit `voice.wav`, transcribes with Whisper + `initial_prompt`, writes `work/words.json`, `work/phrases.json`, and normalized `work/subtitles.json`).
- Already-prepared audio: `python timing.py voice.wav script.txt --out work [--lang id|en]`.
- Re-align subtitles only after script typo edit: `python align_words.py script.txt work/words.json`.
- Verify `work/phrases.json` & `work/subtitles.json` (0 overlaps, clean numbers/spelling). `TOTAL = frames30`.

### 4.2 Shot Plan (`work/PLAN.md` before 3D code)
Header notes `Render Mode: A | D | B` and `Resolution: 2K 1440x2560 (default)` (or `1080p` if requested). One row per shot: `frames | words | zone | light (day|golden|night) | shot size | camera move | rack-focus DOF | acting/props/FX | SFX`.
- Frame 0 is already the hook image. Illustrate every sentence literally; props carry the jokes (*show, don't tell* — avoid giant yellow exposition signs).
- **Verified Reference Shot Scale & Spacious 9:16 Framing (`FOV 48–54°` Sweet-Spot):** Remember that in `9:16` vertical, a narrow `38–40°` vertical FOV has only a `22–23°` horizontal cone (making rooms & streets feel like cramped closets!). Default to **`fov: 48–54°` for FS, WS, and Indoor shots** (`42–46°` for MS/CU) so characters stay bold and expressive on phones **while** floors, ceilings, architecture, misty horizons, and clouds breathe wide around them! Target shot mix:
  - **~30% Full Shot (FS, `d = 4.8–6.6 m`, `fov 48–53°`):** Full body + long noodle legs (`1.4 HH`) clearly visible (`45–60%` of frame height, `head top y ≈ 0.34–0.42`) with wide perspective room/street depth behind them.
  - **~20% Medium Shot (MS, `d = 3.6–5.0 m`, `fov 44–50°`):** Waist-up / knees-up with open sightlines to a deep room, corridor, or sky behind (`head width ~24–36%` of frame width, clear of bottom 440 px subtitle zone & top 210 px header).
  - **~25% Pure Prop Insert / Top-Down 90° (`d = 1.4–2.6 m`):** Dedicated object/action shot **without faces filling the frame** (top-down table/bowl, gold pan, scale needle, oven hearth, dynamite, measuring tape).
  - **~15–20% Wide Scale / High-Angle Corner (`d = 8–18 m`, `fov 48–56°`, 2–4× per video):** Shows characters at `20–35%` frame height under towering cliffs/forests/bridges/high ceilings (`head top y ≈ 0.45–0.58`) to anchor massive world scale!
  - **~5–10% Close-Up (CU, `d = 2.6–3.4 m`, max 1–2 shots/video):** Reserved strictly for peak deadpan shock/punchline; **never let a head exceed ~45% of frame width** except 1 deliberate extreme beat.
- **Mandatory Angle Diversity Quota (check in `PLAN.md` before coding):** Never put >40% of shots at the same eye-level "behind a counter/table" framing. Every short MUST include at least: **1 Wide / High-Angle Corner** (floor + full room/street), **1 Full-Body Walk / Stand FS** (noodle legs visible), **1–2 Pure Prop Inserts / Top-Down 90°** (unobstructed prop), and **≥2 Foreground-Framed Depth shots** (blurred foreground prop/shoulder/doorframe at `cInf 8–14`, matching reference's 20% foreground-blur rate).
- **Beat-to-Camera Grammar (syncs with Stage 3 beats):**
  - *Action Hook (detik 0):* **3/4 Action MS or FS (`3.5–5.0 m`)** showing protagonist + prop + 3D environment (optionally cut to a **Pure Prop Insert** on beat 1).
  - *Skeptic Micro-Dialogue:* **180° eye-line matched MS / OTS (`3.2–4.4 m`, blurred foreground shoulder/prop, `cInf 10–12`)** — keep head ~28–38% frame width so `talkAnim` & eyes pop while room depth stays alive.
  - *Escalation / Mini-Demo:* Alternate **Pure Prop Insert / Top-Down**, **Full-Body `camTrack`**, **High-Angle Corner**, and 1 glided push-in (`14–24 f`) or CU (`2.6–3.4 m`) on peak disbelief.
  - *Pivot / Context Reveal:* **Wide / High-Angle Establishing** or **smooth glide / crane / whip-pan** into the historical/context set (stay inside the story's era — only cut to an analogy set if abstract physics/engineering needs it).
  - *Payoff + Ironic Closer:* **FS / Wide Contrast Reveal** of the real outcome → **Calm MS push-in (`0.2–0.4%/f`)** on the closing deadpan line.
- **3D depth & height rule:** Keep median camera height ~`0.8 × character height` (~80% eye-level, ~12% high/corner, ~8% low/top-down). **Never** shoot perpendicular/flat against walls, shop counters, or facades — always angle cameras 25°–55° obliquely so vanishing-point lines and parallax read strongly in 3D!
- Light moods: `day` (oblique 3/4 sun `az 58 / el 36`, crisp cast shadows + SSAO + subtle cool rim), `golden` (backlit low sun `az 12 / el 9`, warm orange rim), `night` (cool moonlight + crisp blue rim + warm local lanterns).

### 4.3 World (`web/world.js`) — Core Engine Files Stay Untouched
Author ONLY `web/world.js` (`export async function createWorld(ctx)`) and `web/story.js`. Do not edit `core.js`, `actor3d.js`, `shade.js`, `ink.js`, `post.js`, `pbr.js`, or `gltf.js`.
- **Spacious 3D World Scale (Anti-Cramped Architecture & Horizon Rules):**
  - **Outdoor worlds:** Build wide roads/plazas (`10–16 m` wide, extending `35–80 m` toward a vanishing point) lined with multi-building rows or tall trees/cliffs (`8–25 m` tall — 2–5× character height!). Always add **`B.horizonHills3D({ center, rings, parent })`** (3-ring undulating valley/mountain horizon on `NOINK` with calibrated aerial perspective — **never** use green `SphereGeometry` beach-ball hills!) and **`B.clouds3D({ center, count, parent })`** (3-tone puffy RicksClips cloud deck calibrated right in the visible `10–26°` eye-level sky window; tint dynamically per mood via `cloudMesh.material.color.set(K.cloud.lit)`).
  - **Indoor worlds:** Never box characters into tiny `4×4 m` closets with a wall `1.5 m` behind their backs! Build **high ceilings (`4.0–5.5 m`, visible in wide shots!)**, **spacious rooms (`10–16 m` deep)** with `≥4–8 m` of open sightline/corridor depth behind characters, staggered foreground/midground props or characters, and large windows/doorways revealing exterior scenery or deeper adjoining corridors.
- **Sculpted 3D Geometry, `.glb` Hero Assets & GPU Instancing (No Flat Primitives!):**
  - **Complex sets & hero props (`.glb`):** Place `.glb`/`.gltf` models in `web/assets/` (or shared `kit/vendor/assets/`) and load in one line via `await ctx.loadGLB('/assets/prop.glb', { normalizeHeight: 1.2, stylized: true, noInk: true, outline: false, parent: scene })` (or `ctx.loadGLBPack(...)`). Passing `stylized: true` automatically converts glossy Blender/downloaded PBR materials into RicksClips-style matte painted surfaces (`norm <= 0.45`, `rough >= 0.78`, low metalness).
  - **GPU-Instanced Foliage & Scatter (1–3 draw calls):** Use `B.scatterProps3D(geo, mat, placements, { noInk, parent })` for pebbles, rocks, props, or crowds; use **`B.scatterWildGrass3D(placements, { height, plumes, parent })`** (curved 3D grass blades with root→tip shading + slender reed spikes, 1 draw call — default for Mode D & Mode A tall/wild meadows!) and **`B.scatterFlowers3D(placements, { height, bloomSize, palette, parent })`** (3D stems, basal leaves, 7-petal cupped blooms & golden pollen centers in 3 draw calls — far richer than flat 2D `scatterTufts3D` stickers!).
  - Use `B.building3D(opts)` for cottages/shops/houses (stepped stone plinth, protruding timber posts/beams, recessed 3D windows with sills & angled shutters, 3D doorway + step, gabled overhang roof with rafter tails, chimney) — never plain boxes with flat painted windows.
  - Use `B.cliffRock3D(w, h, d, opts)` for cliffs and boulders (stratified organic rock facets) — never vertical rectangular cubes.
  - Use **`B.broadleafTree3D(opts)`** (flared organic bark trunk + forked boughs + billowing Ghibli leaf-sprig crown; tint via `shadeColor`/`midColor`/`litColor`/`tipColor` for summer green, autumn gold, or cherry blossoms) and **`B.coniferTree3D(opts)`** (flared bark trunk + lush feathery alpine pine boughs) as the **default trees for Mode D** (pass `trunkMat: pbrMat(pbr.wood, { stylized: true, color: '#a88462', rough: 0.96, env: 0.36 })` for rich matte PBR bark!). Use `B.storyTree3D(opts)` / `B.pineTree3D(opts)` / `B.leafyTree3D(opts)` when building purely stylized Mode A cartoon worlds — never bare smooth cones or plain spheres. Add window/hearth god-rays with `B.lightShaft3D(P.lightBeamTex(), opts)`.
  - Use `B.bevelBox(w, h, d, bevel, tile)` for hero counters, crates, steps, pedestals, and sign frames so edges catch highlights and SSAO creases.
  - **Precision Spatial Anchors, Surface Grounding & Anti-Collision (never guess prop/hand coordinates!):**
    - Attach named grip points directly onto props in `world.js`: `ctx.addAnchor(peelGroup, 'peel_L', [0, 0.01, 0.62])`, then lock character hands in `story.js` via `armTargetL: { anchor: 'peel_L' }` (moves & rotates automatically with the prop!).
    - Ground props flush on any table/floor/platform with `ctx.placeOn(mesh, surfaceMeshOrY, x, z)` (uses world `Box3` so props never float or sink inside counters).
    - Register solid furniture/floor props via `ctx.addCollider('counter', counterMesh)` so actors can auto-clear with `clear: true` in `actorsAt()` and Checkpoint A stills automatically audit collisions & arm reach!
    - For world props carried or handed off between table and hand, return `afterActors(f, W_, ctx) { ctx.followHand(mesh, ctx.handWorld('baker', 'R'), { offset, rot }); }` from `createWorld(ctx)`.
  - Use `B.sightLines` / `B.hitsSightLine` to cull camera-blocking buildings/trees.
- **Mode A (Visual Original — Stylized 3D Toon):** Build with `Shade.twoTone(new THREE.MeshLambertMaterial({ map: P.<texHD>() }))`, HD `paint.js` library — including the hand-painted RicksClips pack (`planksRicksHD`, `stoneRicksHD`, `clapboardRicksHD`, `roofRicksHD`, `grassRicksHD`, `waterRicksHD`, `windowGlassRicksHD`, `fireRicksTex`) alongside the bright pack (`stoneTileBrightHD`, `grassBrightHD`, `woodHoneyHD`, `plasterBrightHD`) and classic HD pack. `LIGHT_STYLE` supports `'bright'` (default sunlit cartoon), **`'ricks'`** (oblique day `az 62/el 46`, backlit golden `az 8/el 8` with long violet shadows, deep twilight night, zero muddy SSAO), and `'classic'` (deeper moody contrast).
- **Mode D (Outdoor Selective Hybrid PBR):** `const pbr = await PBR.loadPbrPack([...])` — pick textures matching the story's mood & era:
  - **City / Bright / Modern / Clean Interiors / Outdoor Decks:** `wood_light` (default for bright outdoor wooden decks, bridges, planks — never tint dark `pbr.wood` brown for large outdoor floors!), `wood_white`, `plaster` (tint cleanly to any wall colour), `concrete`, `asphalt`, `marble`, `roof`, `metal_clean`.
  - **Rustic / Historical / Nature:** `grass` (lush CC0 meadow grass — tint `#c6f28a`, `env: 0.62` for vibrant sunlit lawns/hills!), `wood` (dark weathered accent beams/trims only), `brick`, `cobble`, `dirt` (lift with warm light tint `#e8d5b8` so paths stay bright), `rock`, `metal` (rusty iron).
  - Fetch niche extras into `<project>/web/pbr/` in 1 command: `python fetch_pbr.py --list` then `python fetch_pbr.py sand` (or `python fetch_pbr.py <name> <polyhaven_slug>`).
  Put large surfaces (`pbrMat(pbr.xxx)` — pass `{ stylized: true, env: 0.62 }` for bright matte RicksClips surfaces without noisy normal maps or plastic sheen) on `NOINK` with `PBR.markPbr(mesh)`. Keep `LIGHT_STYLE = 'bright'` defaults untouched (`pbrHemiI: 1.04` day / `0.90` golden, `env: 0.58–0.66`, `aoStrength: 0.24–0.30`) — **never** clamp `pbrHemiI <= 0.75` or `env <= 0.50` in `'bright'`/`'ricks'` Mode D (those dark values are for `LIGHT_STYLE = 'classic'` only!). Keep nearby buildings/trees natural and cohesive using `B.building3D`, `B.broadleafTree3D`, and `B.coniferTree3D` (on `NOINK`) so styles harmonize instead of clashing with PBR terrain.
- **Mode B (Indoor / Dark / Candlelit Hybrid — Stylized Matte PBR + Flat-Cel Characters):** Use `pbrMat(set, { stylized: true })` or `loadGLB(..., { stylized: true })` for matte walls/floors/props; `InkPass` is automatically OFF, tone mapping switches to `ACES_FILMIC`. With `LIGHT_STYLE = 'ricks'`, characters automatically use **Flat-Cel 2D shading** (`flatCel: true`) so they read like crisp 2D cartoons inside a cozy 3D matte set instead of glossy 3D balls/pills. Keep SSAO gentle (`0.24–0.32` stylized, `0.48–0.52` dark moody), use **max 1** shadow-casting `DirectionalLight` + up to **3–4** non-shadow `PointLight`s (`castShadow = false`) + HDR emissives (`emissiveIntensity: 2.0–4.5`) for Bloom.
- **PBR Gotchas:** Keep default `rx = 1, ry = 1` in `pbrMat()` for `tbox()`/`boxGeo()`/`bevelBox()`/`cliffRock3D()` (pass explicit `rx`/`ry` only on `PlaneGeometry`/spheres). Never enable `castShadow` on `PointLight`s. Keep `kit/vendor/pbr/` ≤ 30 MB (1K JPGs only).

### 4.4 Cast & FX (`web/actor3d.js`, `web/toon.js`, `web/story.js`)
**Default for all new shorts: Expressive 3D Bean-Head Characters (`actor3d.js` + 2-Bone Analytical IK + Flat-Cel Option)!**
- In `actorsAt(f, T, shotId)`, return declarative 3D actor objects with `outfit` (auto-pooled by `id` in `core.js`, 3.5 HH tall slim RicksClips proportions, bright flat-toon heads with `shadeFloor: 0.86` in Mode A/D or automatic **Flat-Cel 2D shader** in Mode B + `LIGHT_STYLE = 'ricks'` / `outfit.flatCel: true`, bold view-space `BackSide` outlines via `outline: 'shell'` or Mode B default, and real 3D cast shadows):
  `{ id: 'seller', x, y, z, jumpY, yaw, s, outfit, expr, blink, look, lookY, pupilScale, mouthOpen, browL, browR, sweat, headYaw, headPitch, headTilt, bodyPitch, bodyYaw, bodyTilt, bodyDrop, bob, squash, headSquash, hatPop, hatTilt, shrug, shrugL, shrugR, stance: 'normal'|'wide'|'lungeL'|'lungeR'|'cower'|'jump', armL, armR, armTargetL, armTargetR, footL, footR, legBendL, legBendR, propL, propR, mode: 'stand'|'march'|'stroll'|'sit', walkPhase, stepLen, wave, blush, fakeStache }`.
- **Smooth Analytical 2-Bone Leg & Arm IK:**
  - **Foot-planted zero-skate walking:** Drive `mode: 'march'|'stroll'` with `Motion.walkCycle(f, f0, speed, stepLen, 30)` → `{ dist, walkPhase, stepLen }`; stance feet stay locked to ground with zero skating + bouncy contact bob & forward lean.
  - **Explicit foot IK + Bendy-Bone curves:** Pass `footL` / `footR` (`[x, y, z]` in character-local space) + `bodyDrop` for seated poses or ledges, plus optional `legBendL` / `legBendR` (`[dx, dy, dz]`) for smooth Blender Bendy-Bone curved noodle legs.
  - **Hand target IK & Anatomy Metrics:** Pass `armTargetL` / `armTargetR` as `{ anchor: 'grip_name', offset?, pole? }`, `{ world: [x, y, z], pole? }`, or local `[x, y, z]` — `solveArmIK` and curved noodle arms automatically route outside the torso ellipsoid to prevent chest-clipping. Use `Actor3D.getActorMetrics(outfit, s)` (or `worldApi.metrics` passed as 4th arg to `actorsAt`) for exact `neckY`, `eyeY`, `shoulderY`, `torsoRadius`, and `reach` (zero height/pillory/seat guessing!). For static held props, fine-tune alignment via `propOffsetL/R`, `propRotL/R`, and `propScaleL/R`; pass `clear: true` to push actors cleanly outside registered colliders.
- **Faces, Outfits & Outlines:** Defaults to crisp classic deadpan `faceStyle: 'classic'` (or `faceStyle: 'expressive'` for sclera/glancing pupils); 31 `FACE` presets including `smug`, `suspicious`, `panic`, `awkward`, `furious`, `determined`, `cringe`, `excited`, `sad`, `scheming`. Supports `outfit.limbStyle = 'noodle'` (default curved 3D dark-ink limbs) or `'tube'`, `outfit.inkCol` (default `#2d1f1d` warm espresso in `flatCel`, `#241726` plum otherwise), `outfit.outline = 'shell'` (pure Solidify shell on `NOINK`), `Actor3D.attachOutlineShell(mesh, width, color)` for cartoon props, 12 sculpted 3D hats (`beanie`, `fedora`, `bowler`, `flatcap`, `cap`, `tophat`, `shako`, `shako_tall`, `beret`, `bonnet`, `helmet`, `crown`), **11 hair styles** that now **combine cleanly with any hat** via `outfit.hairStyle` (e.g., `{ hat: 'cap', hairStyle: 'hair_ponytail' | 'hair_long' | 'hair_curly' | 'hair_mullet', hair: '#4a3220' }`, glued to the scalp during `hatPop` with zero crown poke-through!), automatic natural under-hat hair (explicit opt-out via `hair: false` / `'bald'`) with `bangs: 'wavy' | 'side' | 'part' | 'straight' | 'short'`, sweater `vCollar` & `ribHem`, 3D `beard`/`cape`/`dress`, 23 `ARM_POSES` + `blendArm(poseA, poseB, t, M.back)`, and 12 built-in 3D held props (or custom `THREE.Object3D`).
- Legacy 2D billboard cards (`{ key, x, y, z, draw: (p) => T.bodyFront(...) }`) remain supported automatically for backward compatibility.
- 12 reusable `600x600` comic FX cards (`square: true` in `fxAt`): `fxSparkle`, `fxQuestion`, `fxSweat`, `fxCoin`, `fxBill`, `fxZ`, `fxDust`, `fxSteam`, `fxLeaf`, `fxDrip`, plus `fxImpactRing` and `fxSparks` for strikes/clashes.
- `story.js` exports `RENDER_MODE`, `LIGHT_STYLE` (`'bright'` default | `'ricks'` | `'classic'`), `TOTAL`, `SHOTS`, `XFADE` (optional), `FLASH_AT` (optional), `SSAO_OPTIONS` (optional), `shotAt`, `camAt` (`roll` in **degrees**), `dofAt`, `lightFor` (optional overrides, including per-frame `satMul` `0..1+` and `Lights.lerpLight('day', 'golden', t, lightStyle)`), `worldAt`, `actorsAt`, `fxAt`.

### 4.5 Motion, Character-Driven Camera & Beat-by-Beat Acting (`web/motion.js`, `web/post.js`)
- **Verified Reference Camera Rhythm & Transitions:** Keep the camera subtly alive without dizzying nonstop drone orbits:
  - **Symmetric Glides & Steady Push-Ins:** Reference cameras glide smoothly (`M.smooth`, `18–35 f` for within-shot reframes) and keep a subtle forward push-in during quiet holds (`0.14–0.35%/f`, rising to `~0.6%/f` over `20–35 f` on emphasis words); reserve fast push-ins (`12–16 f`, `ease: 'easeOut'`) for 1 peak shock beat.
  - **Crisp Hard Cuts:** Use clean hard cuts for large reframes (> half a frame width), *action ↔ reaction*, OTS reverse-shots on micro-dialogues, and pure prop inserts so comedy timing lands on the exact frame.
  - **Whip-Pans, Cranes & Crossfades (sparingly, ~1–2/video):** Save fast **whip-pans (`ease: 'whip'` / `'expoInOut'`, `12–22 f`, `fovKick: 6..12`, `bank: ±4..8°`)**, **crane pull-outs**, **FPV dives (`ease: 'dive'`)**, or **6–8 f `XFADE` dissolves** for major location shifts, time jumps, or Pivot/Payoff scale reveals. `post.js` automatically applies deterministic depth-reprojection **camera motion blur** (0 blur on calm holds/drifts, crisp streaks during fast whips/dives; tune via `export const MOTION_BLUR = false | { shutter, strength, maxBlur }`).
- `camFromKeys(keys, f, { creep, kicks })`: supports `path`, `lookPath`, `fovKick`, `bank`, speed-ramp easings (`smooth`, `easeOut`, `whip`, `expoInOut`, `dive`), anti-freeze `creep`, and 7-frame decaying impact `kicks`. Use `camTrack(targetPos, offset)` + `lerpCam(a, b, t)` to smoothly glide into and out of moving-subject tracking shots.
- `lerpDof(a, b, M.smooth(ramp(...)))` for smooth focus racks (~14 f).
- **Beat-by-beat acting rule (never freeze 1 expression for a whole 4–6 s shot!):**
  - Change expression, eye dart (`lookDart`), or gesture every **0.5–1.2 s (15–36 frames)** aligned to spoken beats using `beatSwitch(f, beats)` + `blendArm(prev.armR, cur.armR, t)` (zero 1-frame teleport snaps!).
  - Every on-screen 3D character runs `idleRicks(f, seed)` (calm RicksClips hold with micro weight shift) or `idle3D(f, seed)` + `blinkAt(f, seed)` (additive to shot acting, never overwritten to zero).
  - Use `walkCycle(f, f0, speed, stepLen, 30)` for foot-planted IK walking, `reactPop(f, f0)` for surprises/impacts (automatic anticipation dip → stretch + jump + `hatPop` → spring settle), `lungeAnim(f, f0)` for strikes/pushes (`stance: 'lungeR'` + `fxImpactRing`/`fxSparks`), `laughAnim(f, seed)` for laughs, and `talkAnim(f, speaking, seed, words)` for lively `mouthOpen` lip beats — especially on quoted **micro-dialogues** where the skeptic or protagonist delivers a quip directly on camera. Use `walk()` + `q()` for legacy 2D cards.

### 4.6 Look Check + Sound + **Checkpoint A (MANDATORY PAUSE)**
1. Render fast stills at `SCALE=0.5` across shot middles, transitions, and key actions (automatically runs `window.auditFrame()` on ≤60 stills and prints `AUDIT OK` or `AUDIT WARN` for any actor/obstacle collision or arm reach overflow):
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
- **Colour & Light:** Default `LIGHT_STYLE = 'bright'` balances crisp saturated cartoon colors without overexposure (target day median luma ~0.50–0.58, `<5%` pixels >0.95): day front-3/4 sun (`az 136 / el 48`), vibrant azure sky `#197ad4` → `#9fd8fa`, cool indigo cast shadows (`shade [0.44, 0.47, 0.62]`), clean SSAO (`0.30`). Set **`LIGHT_STYLE = 'ricks'`** for the RicksClips3000 look: oblique day (`az 62 / el 46`), backlit golden (`az 8 / el 8` + violet shadows + `actorShadow: true`), deep twilight night (`charTint.b = 1.0`), `aoStrength: 0` outdoor, and automatic **Flat-Cel 2D character shading** (`litTint <= 0.95`, strictly below Bloom threshold `1.0` so white faces never glow!) paired with matte stylized PBR sets (`stylized: true`, `norm <= 0.45`, `rough >= 0.84`) in Mode B. Set `LIGHT_STYLE = 'classic'` for deeper moody contrast.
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
- **Flat perpendicular walls / muddy Mode D fill:** Never frame a shop counter or building straight-on parallel to the image plane (reads like a 2D stage backdrop) — angle cameras 3/4 obliquely. For Mode D brightness, keep `'bright'`/`'ricks'` `pbrHemiI: 0.96–1.10` (`0.84–0.94` golden) and `env: 0.58–0.66`, and use `pbr.wood_light` (not dark `pbr.wood`) for large sunlit decks/floors so outdoor scenes stay bright and vibrant.
- **Cramped head-fill / table monotony:** Never frame >40% of shots tightly (`2.3–3.2 m`) behind a counter so legs disappear and heads eat >45% frame width — enforce the FS, High-Angle Corner, Foreground-Blur, and Pure Prop Insert quotas.
- **Double brows on 3D actors:** Do not set `outfit.brows` on `actor3d.js` outfits (expression presets already draw full animated brows; `outfit.brows` stacks two extra thick ovals on top).
- **Static holds:** Any hold without camera `creep` or living character `idle()` triggers `frozen spans >= 12f` in `short_qa.py`.
