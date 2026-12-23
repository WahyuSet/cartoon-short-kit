# Fase 1 (Poin 1–3): Visual Engine v2, Optional Hybrid PBR & Core Asset Sync — Implementation Plan

> **For agentic workers:** Execute this plan task-by-task in order. Steps use checkbox (`- [ ]`) syntax for live progress tracking (`[ ]` -> `[/]` -> `[x]`). Run each task's verification checkpoint before moving to the next task. Do **not** touch `shorts/eiffel-1925/` or `shorts/internet-mati-7-hari/`.

**Goal:** Upgrade `g:\Project\reacmora\cartoon-short-kit` with a modular Vanilla Three.js r160 Visual Engine v2 (`twoTone`, `cardShade`, `InkPass` v2, 2-pass `LensBlur`, HDR Mipmap Bloom, GLSL Khronos PBR-Neutral / ACES Filmic tone mapping, 7-knot Color Grade, `night` mood, camera-relative sun, `XFADE`, and 2K `1440×2560` output), optional **Hybrid PBR Modes (Mode D Outdoor & Mode B Indoor)** (`pbr.js`, 6 CC0 1K starter packs ≤ 15 MB served zero-copy, `fetch_pbr.py`), and upgraded core assets (`toon.ts`, HD `paint.js`, `build.js`, `motion.js`) — keeping **zero React, zero Remotion, zero Webpack/Vite bundler, and zero new npm/pip dependencies**.

**Architecture:**
- `kit/engine/` is split cleanly into reusable **core engine modules** (`core.js`, `lights.js`, `shade.js`, `cardshade.js`, `ink.js`, `post.js`, `pbr.js`, `build.js`, `paint.js`, `motion.js`) that never need per-short edits, while each short only authors `web/world.js`, `web/story.js` (exporting `RENDER_MODE = 'A' | 'D' | 'B'`), and optional `web/cast_extra.js`.
- `post.js` + `ink.js` implement the complete multi-pass pipeline in pure Three.js r160 (`rtColor` MSAA 4 + non-MSAA alpha-tested `rtMainDepth` `DepthTexture` shared by `InkPass` and `LensBlur`, avoiding WebGL2 MSAA depth-sampling errors; GLSL PBR-Neutral tone mapping since Three.js r160 predates `THREE.NeutralToneMapping`).
- `render.mjs` adds `SCALE` support (`0.5` preview, `1` 1080p, `1.3333333333333333` 2K) and serves `/pbr/*` directly from `<project>/web/pbr/` with zero-copy fallback to `<kit>/vendor/pbr/`.
- `kit/example/soldier/` is migrated cleanly to `world.js` + `story.js` as the living golden reference for Mode A, plus an isolated temporary smoke test validates Mode D, Mode B, `night`, and 2K parity.

**Tech Stack:** Vanilla ES Modules (browser), Three.js r160 (`kit/vendor/three.module.js`), Node.js v22.19 (`node:module` `stripTypeScriptTypes`, `node:test`, Playwright Chromium), Python 3.11 stdlib + `Pillow`.

**Spec:** [2026-12-22-phase1-visual-engine-pbr-assets-design.md](file:///g:/Project/reacmora/cartoon-short-kit/Docs/specs/2026-12-22-phase1-visual-engine-pbr-assets-design.md)

---

## Global Constraints

- **Zero new dependencies:** No React, Remotion, `postprocessing` npm package, `three/examples/jsm` imports, or extra pip libraries. Geometry merging in `build.js` uses a self-contained ~35-line `mergeGeos()` helper (no `BufferGeometryUtils.js` needed).
- **Three.js r160 Verified Compatibility:**
  - `LFB` (`lights_fragment_begin`) and `cardShade` (`outgoingLight`, `vMapUv`) chunks are verified 100% present in `kit/vendor/three.module.js` (r160).
  - `THREE.NeutralToneMapping` does **not** exist in r160 -> tone mapping (`NEUTRAL` for Mode A/D, `ACES_FILMIC` for Mode B) MUST live in GLSL inside `kit/engine/post.js`.
  - WebGL2 cannot sample an MSAA `WebGLRenderTarget`'s `depthTexture` directly -> `post.js` renders `rtColor` (`samples: 4`) for color AND a lightweight non-MSAA `rtMainDepth` (`samples: 0`, `THREE.DepthTexture`, honoring alphaTest cutouts) for `InkPass` + `LensBlur`.
- **Unit & API Contracts:**
  - `Cam.roll` stays in **degrees** across `motion.js`, `core.js`, and `story.js` (`core.js` converts via `deg(C.roll)`).
  - `dofAt(f)` accepts **both** `cInf` and legacy lowercase `cinf` (`D.cInf ?? D.cinf ?? 0`) so existing & new stories work identically.
  - `PBR_LAYER === NOINK === 3`.
- **Existing Shorts Untouched:** Never modify files under `shorts/eiffel-1925/` or `shorts/internet-mati-7-hari/`.
- **Disk Budget & Zero-Copy PBR:** Total size of `kit/vendor/pbr/` MUST stay **≤ 15 MB** (1K JPGs only). `setup.ps1` / `setup.sh` MUST NOT copy `kit/vendor/pbr/` into each project folder; `render.mjs` serves `/pbr/*` directly from `kit/vendor/pbr/`.
- **Windows PowerShell 5.1:** All verification commands run cleanly in PowerShell 5.1 (no bash `&&` chaining).

---

## Review Focus (Pinned Risk Contracts)

1. **WebGL2 MSAA Depth Readback Safety:** `InkPass` and `LensBlur` must never sample a multisampled depth texture. Verify 0 WebGL errors on both GPU (`d3d11`) and CPU (`swiftshader`). -> *Pinned in Task 4, Task 5, Task 9.*
2. **Mode B `NOINK` Camera Visibility:** When `InkPass` is OFF (Mode B), `core.js` / `applyPbrScene()` MUST call `camera.layers.enable(NOINK)` so sky, clouds, and 2D `toon.ts` characters remain visible. -> *Pinned in Task 6, Task 7, Task 9.*
3. **`night` Rim Light Shutoff:** `LIGHTS.night.charTint[2] === 1.0` keeps `1.0 - uCharTint.b === 0.0` in `cardshade.js` so orange golden rim never leaks into night shots. -> *Pinned in Task 3, Task 9.*
4. **Resolution Parity (`pxScale = H / 1920`):** Ink width (`5.1 -> 3.3 px`, `RMAX = 9`), `CARD_K.uPx`, DOF `cInf`, and Bloom base MIP chain (`540×960` proportional) MUST scale identically at `0.5×`, `1.0×`, and `1.3333×` (2K). -> *Pinned in Task 4, Task 5, Task 7, Task 9.*
5. **No Double-UV Distortion or Cache Mutation on PBR:** `pbrMat()` defaults to `rx = 1, ry = 1` for `tbox()`/`boxGeo()` and clones textures via `cloneRep()` whenever `rx !== 1 || ry !== 1`. -> *Pinned in Task 6, Task 9.*
6. **Zero-Regressions on `kit/example/soldier` & Setup Scripts:** Running `setup.ps1` into a fresh temp directory must produce a working renderable project on first try with Node 22 `stripTypeScriptTypes`. -> *Pinned in Task 8, Task 9.*

---

## File Map

| Path | Action | Responsibility |
|---|---|---|
| `kit/vendor/toon.ts` | Modify (Sync) | Sync upgraded 73 KB `toon.ts` from `cartoon-3d-short` (21 `FACE`, 16 `L`/`R` `ArmPose`, `skinHands`, `blush`, `fakeStache`, modular `Outfit`, 5 hats, 10 comic FX) |
| `kit/engine/motion.js` | Modify | Add `deg()`, `dist3()`, `lerpDof()`, configurable kick `dur`, safe guards for `ramp`/`spline`/`camFromKeys` (preserving degree `roll` contract) |
| `kit/engine/paint.js` | Modify | Upgrade to HD 1K–2K Canvas2D library (`ctex`, `jit`, `rep`, 25+ HD textures, `mossyOverlay`, `cloudHD` day/gold/night) while keeping legacy soldier aliases |
| `kit/engine/build.js` | Create | Geometry toolkit: `add`, `boxGeo`, `tbox`, `strut`, self-contained `mergeGeos`/`Batch` merger, `sightLines` & `hitsSightLine` culler |
| `kit/engine/lights.js` | Create | Studio-calibrated `LIGHTS` & `LOOK` (`day`, `golden`, `night`) + camera-relative `sunDirForShot()` |
| `kit/engine/shade.js` | Create | `TONE`, `CHAR`, `LFB` (r160 verified), `twoTone(mat, liftK)`, `untone(target)` |
| `kit/engine/cardshade.js` | Create | `cardShade(MeshLambertMaterial)` (shadows + side gradient + inner golden rim) + `blobMaterial(map)` multiply |
| `kit/engine/ink.js` | Create | Pure Three.js `InkPass` v2 (`NOINK = 3`, layer 0 normal/depth, signed 2nd-diff `1/z`, tent AA, gamma blend, fog tint, `pxScale`) + `noInkFallback()` |
| `kit/engine/post.js` | Create | Pure Three.js `PostPipeline`: MSAA `rtColor` + `rtMainDepth` → optional `InkPass` → 2-pass `LensBlur` → HDR Mipmap Bloom → GLSL PBR-Neutral/ACES ToneMap → 7-knot Grade + Flash + XFADE |
| `kit/engine/pbr.js` | Create | Pure Three.js Hybrid PBR helper (`PBR_LAYER = 3`, `PBR_PACKS`, `loadPbrSet`, `loadPbrPack`, `pbrMat`, `markPbr`, `makePbrEnv`, `applyPbrScene`, `disposePbrSet`) |
| `kit/vendor/pbr/*` | Create | 6 CC0 1K starter packs (`rock`, `dirt`, `cobble`, `wood`, `brick`, `metal`, 18 JPGs, ~9.8 MB ≤ 15 MB) + `ATTRIBUTION.md` |
| `kit/tools/fetch_pbr.py` | Create | Python stdlib CLI to fetch extra 1K/2K CC0 Poly Haven packs with path-traversal validation & atomic writes |
| `kit/engine/core.js` | Create | Modular runtime: `?scale=` sizing, 5-stop sky + sun disc/halo, lights, `Card` pool, `RENDER_MODE` (`A`/`D`/`B`) routing, async `createWorld(ctx)`, `window.renderFrame(f)` |
| `kit/engine/main.js` | Modify | Thin compatibility entry (`import './core.js';`) |
| `kit/engine/index.html` | Modify | Load `core.js` (or `main.js`), responsive canvas sizing for `SCALE`, preserve `#nd`/`#e` + `window.err` |
| `kit/tools/render.mjs` | Modify | Add `SCALE` env (0.5 / 1 / 1.3333333333333333), zero-copy `/pbr/*` route to `kit/vendor/pbr/` (with `<web>/pbr/` override), preserve GPU/CPU multi-worker + `RESUME=1` |
| `kit/example/soldier/world.js` | Create | Extracted Roman bridge world using modular `createWorld(ctx)`, `twoTone`, `tbox`, `Batch` |
| `kit/example/soldier/story.js` | Modify | Export `RENDER_MODE = 'A'`, align with studio `lights.js` overrides & `cardShade` (no manual flat-tint hack) |
| `kit/tools/setup.ps1` & `setup.sh` | Modify | Copy modular engine + `world.js` + `fetch_pbr.py`, strip upgraded `toon.ts`, optional `cast_extra.js`/`roman.js` concat, never copy `vendor/pbr/` |

---

## Execution Tasks

### Task 1: Core Asset Sync — Upgraded `toon.ts` & `motion.js`

**Files:**
- Modify: `kit/vendor/toon.ts`
- Modify: `kit/engine/motion.js`

**Interfaces:**
- `kit/vendor/toon.ts`: Full exports matching `G:\Project\cartoon-3d-short\src\videos\bridge\toon.ts` (`bodyFront` with `L`/`R` `ArmPose`, `skinHands`, `bob`, `blush`, `fakeStache`, `swirl`, `reachLift`; 21 `FACE` keys; modular `Outfit`; 5 new `hatOn` styles; 10 `fx*` helpers).
- `kit/engine/motion.js`: Exports `deg`, `clamp`, `lerp`, `lerp3`, `ramp`, `dist3`, `lerpDof`, `M`, `spline`, `camFromKeys`, `idle`, `blinkAt`, `walk`, `q`.

- [x] **Step 1: Sync `kit/vendor/toon.ts` from `G:\Project\cartoon-3d-short\src\videos\bridge\toon.ts`**
  - Copy `G:\Project\cartoon-3d-short\src\videos\bridge\toon.ts` directly to `kit/vendor/toon.ts` (preserving UTF-8 without BOM).
  - Verify `kit/engine/roman.js` still appends cleanly after stripped `toonbase.js` (check for any duplicate top-level identifier collisions such as `FACE.snore` — note `roman.js` assigns `FACE.snore = ...` which safely overwrites a property, not `const` redeclaration).

- [x] **Step 2: Upgrade `kit/engine/motion.js`**
  - Add `deg(d) = (d * Math.PI) / 180`, `dist3(a, b)`, and `lerpDof(a, b, t)` (supporting both `cInf` and `cinf`: reads `a.cInf ?? a.cinf ?? 0` and outputs `{ focus, cInf, cinf }` so both naming styles work).
  - Harden edge cases:
    - `ramp(f, a, b)`: if `b === a`, return `f >= b ? 1 : 0`.
    - `spline(pts, u)`: handle `pts.length === 0` (`[0,0,0]`), `1` (`[...pts[0]]`), `2` (`lerp3(pts[0], pts[1], clamp(u))`).
    - `camFromKeys(K, f, { creep = 0.0012, kicks = [] })`: guard `K.length === 0` and `K.length === 1`, support per-kick `k.dur ?? 7`, and document explicitly in JSDoc that `Cam.roll` is in **degrees**.

- [x] **Step 3: Verify Task 1**
  ```powershell
  node -e "const m=require('node:module'),fs=require('fs'); const js=m.stripTypeScriptTypes(fs.readFileSync('kit/vendor/toon.ts','utf8'),{mode:'transform'}); console.log('toon bytes:', js.length, 'fxSparkle:', js.includes('fxSparkle'), 'fedora:', js.includes('fedora'));"
  node --input-type=module -e "import * as mo from './kit/engine/motion.js'; console.assert(Math.abs(mo.deg(180)-Math.PI)<1e-9); console.assert(mo.ramp(5,5,5)===1); console.assert(mo.spline([[1,2,3]],0.5)[0]===1); console.assert(mo.M.back(0.6)>1); console.assert(mo.M.anticip(0.1)<0); console.assert(mo.lerpDof({focus:4,cInf:10},{focus:8,cInf:2},0.5).focus===6); console.log('motion OK');"
  ```
  Expected: Both commands exit 0 with `toon bytes: ... fxSparkle: true fedora: true` and `motion OK`.

---

### Task 2: HD Procedural Texture Library (`paint.js`) & Geometry Toolkit (`build.js`)

**Files:**
- Modify: `kit/engine/paint.js`
- Create: `kit/engine/build.js`

**Interfaces:**
- `kit/engine/paint.js`: Exports `rng`, `tex`, `ctex`, `rep`, `jit`, `grass`, `cobble`, `stone`, `planks`, `beam`, `water`, `bed`, `roof`, `brick`, `facade`, `planksHD`, `beamHD`, `stoneHD`, `cobbleHD`, `cobbleBoldHD`, `roofHD`, `slateRoofHD`, `grassHD`, `facadeHD`, `waterNear`, `waterFar`, `CLOUD_DAY`, `CLOUD_GOLD`, `CLOUD_NIGHT`, `cloudHD`, `mossyOverlay`, `rustIronHD`, `wornMetalHD`, `parquetHD`, `wainscotHD`, `marbleHD`, `rottenWoodHD`, `plasterHD`, `dirtHD`, plus legacy soldier helpers (`rotten`, `mossy`, `dirt`, `plaster`, `marble`, `banner`, `helmetInside`, `radial`) so nothing in `example/soldier` breaks.
- `kit/engine/build.js`: Exports `V`, `add`, `quad`, `tri`, `boxGeo`, `tbox`, `strut`, `mergeGeos`, `Batch`, `sightLines`, `hitsSightLine`.

- [x] **Step 1: Upgrade `kit/engine/paint.js`**
  - Port `ctex()`, `rep()`, `jit()`, and all HD texture generators from `G:\Project\cartoon-3d-short\src\videos\bridge\paint.ts` into clean Vanilla ES Module JS (importing `THREE` from `./lib/three.module.js`).
  - Keep existing canvas-returning functions (`rotten`, `mossy`, `banner`, `helmetInside`, `radial`, `tex`) intact alongside the new `CanvasTexture`-returning `*HD` functions (document clearly in header comment: `*HD` returns cached `THREE.CanvasTexture`, while legacy helpers return `HTMLCanvasElement` for `tex()`).

- [x] **Step 2: Create `kit/engine/build.js`**
  - Implement `V(x, y, z)`, `add(geo, mat, x, y, z, parent, opts)`, `quad(...)`, `tri(...)`, `boxGeo(min, max, tile, bottom)`, `tbox(w, h, d, tile = 2)`, and `strut(a, b, radius, mat, parent, tile = 2)` (matching `cartoon-3d-short/src/videos/bridge/build.ts`).
  - Implement self-contained `mergeGeos(geos)` (converts indexed geometries to non-indexed if mixed, concatenates `position`, `normal`, `uv` `Float32Array` attributes cleanly, returns single `THREE.BufferGeometry`) — zero external `BufferGeometryUtils.js` dependency.
  - Implement `Batch` class (`add(geo, mat, castShadow = true)` + `build(parent)` → emits 1 merged `THREE.Mesh` per material).
  - Implement `sightLines(shots, camAt, step = 2)` and `hitsSightLine(box3, rays)` (5-ray frustum check `[0,0], [-0.6,0], [0.6,0], [0,0.6], [0,-0.4]` using `THREE.Ray.intersectBox`) so buildings/trees blocking a shot camera can be culled deterministically.

- [x] **Step 3: Verify Task 2**
  ```powershell
  node --input-type=module -e "import fs from 'fs'; for (const f of ['kit/engine/paint.js','kit/engine/build.js']) { const s=fs.readFileSync(f,'utf8'); console.log(f, s.length, 'bytes'); }"
  ```
  - Also run a quick Node check against `build.js` by temporarily resolving `three.module.js` (or verifying `tbox`/`strut`/`mergeGeos`/`Batch` geometry vertex counts in Task 9 browser smoke test and unit check).

---

### Task 3: Lighting Presets & Custom Shaders (`lights.js`, `shade.js`, `cardshade.js`)

**Files:**
- Create: `kit/engine/lights.js`
- Create: `kit/engine/shade.js`
- Create: `kit/engine/cardshade.js`

**Interfaces:**
- `kit/engine/lights.js`: Exports `LIGHTS` (`day`, `golden`, `night`), `LOOK` (`day`, `golden`, `night`), `sunDirForShot(camPos, camLook, azDeg, elDeg, outVec)`.
- `kit/engine/shade.js`: Exports `TONE`, `CHAR`, `LFB`, `twoTone(mat, liftK = 1)`, `untone(target, outColor?)`.
- `kit/engine/cardshade.js`: Exports `GRAD_K`, `GRAD_KB`, `TINT_K`, `CARD_K`, `cardShade(mat)`, `blobMaterial(map)`.

- [x] **Step 1: Create `kit/engine/lights.js`**
  - Port `LIGHTS` (`day`, `golden`, `night`) and `LOOK` (`day`, `golden`, `night` — 5-stop sky, water, cloud, bounce, sat) verbatim from `G:\Project\cartoon-3d-short\src\videos\bridge\lights.ts`.
  - Add `sunDirForShot(camPos, camLook, azDeg, elDeg, out = new THREE.Vector3())`: computes horizontal forward vector from `camLook - camPos`, rotates horizontally by `azDeg` (`0 = backlight straight ahead`, `+90 = screen right`, `180 = behind camera`), applies elevation `elDeg`, returns normalized unit vector pointing toward the sun.
  - Ensure `LIGHTS.night.charTint` is `[0.78, 0.86, 1.0]` (`b === 1.0` strictly disables warm golden rim in `cardshade.js`).

- [x] **Step 2: Create `kit/engine/shade.js`**
  - Port `TONE`, `CHAR`, `LFB`, `twoTone(mat, liftK = 1)`, and `untone(target, out)` from `G:\Project\cartoon-3d-short\src\videos\bridge\shade.ts`.
  - Keep the startup assertion `if (!LFB.includes("directLight.color *= sunVis")) throw new Error(...)` so any future Three.js upgrade fails loudly instead of silently breaking shadows.

- [x] **Step 3: Create `kit/engine/cardshade.js`**
  - Port `GRAD_K`, `GRAD_KB`, `TINT_K`, `CARD_K`, `cardShade(MeshLambertMaterial)`, and `blobMaterial(map)` (`CustomBlending`, `ZeroFactor`, `SrcColorFactor`, `polygonOffset`) from `G:\Project\cartoon-3d-short\src\videos\bridge\cardshade.ts`.
  - Confirm `cardShade` patches `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;` (verified exact match in Three.js r160).

- [x] **Step 4: Verify Task 3 (syntax + Three.js r160 chunk assertion)**
  ```powershell
  node --input-type=module -e "import * as THREE from './kit/vendor/three.module.js'; const lfb = THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]', 'sunVis = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]').replace('vDirectionalShadowCoord[ i ] ) : 1.0;', 'vDirectionalShadowCoord[ i ] ) : 1.0;\n\tdirectLight.color *= sunVis;'); if(!lfb.includes('directLight.color *= sunVis')) throw new Error('LFB mismatch'); console.log('r160 LFB chunk OK');"
  ```
  Expected: `r160 LFB chunk OK`.

---

### Task 4: Pure Three.js `InkPass` v2 (`kit/engine/ink.js`)

**Files:**
- Create: `kit/engine/ink.js`

**Interfaces:**
- `export const NOINK = 3;`
- `export class InkPass` with `constructor(scene, camera, options)`, `debug` (`0 | 1 | 2`), `set(options)`, `setSize(w, h)`, `render(renderer, inputTexture, mainDepthTexture, outputTarget)`, `dispose()`.
- `export function noInkFallback(root)`

- [x] **Step 1: Implement `kit/engine/ink.js` without `postprocessing` package**
  - Port `DEF`, `NORMAL_VERT`, `NORMAL_FRAG`, `MASK_FRAG`, `COMP_FRAG`, and `noInkFallback()` from `G:\Project\cartoon-3d-short\src\videos\bridge\ink.ts`.
  - Key mechanics preserved 1:1:
    - `rt` (`HalfFloatType`, `NearestFilter`, `depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType)`): renders **layer `0` ONLY** (`cam.layers.disable(NOINK)`) with `scene.overrideMaterial = normalMat` (`onBeforeRender` preserves `alphaTest` cutouts!).
    - `maskRT` (`UnsignedByteType`, `NearestFilter`): evaluates signed 2nd-difference of `1/z` (`RMAX = 9`), continuous sub-pixel coverage, crease angle `35°..50°` with `concaveGain = 0.7`, log-distance width `5.1 -> 3.3 px` scaled by `pxScale = height / 1920`, occlusion against `tMainDepth` (`zm < zc * 0.985 - 0.03`), and fog factor `fogK`.
    - `compMat`: 3×3 1-2-1 tent AA filter, fog-tinted ink (`fogInk = 0.3`), gamma-space blending (`pow(..., 1/2.2)` → `pow(..., 2.2)`), writes directly to `outputTarget` (`rtInk`) — saving 1 redundant full-screen copy pass compared to `postprocessing` in-place copy!
    - Debug views: `debug = 1` (mask only, mapped to `#e`), `debug = 2` (world normals, mapped to `#nd`).

- [x] **Step 2: Verify Task 4 (module structure & syntax check)**
  - Confirm `NOINK === 3`, all uniform names match GLSL declarations, and zero imports from `postprocessing` exist.

---

### Task 5: Pure Three.js Post Pipeline (`kit/engine/post.js`)

**Files:**
- Create: `kit/engine/post.js`

**Interfaces:**
- `export const GRADE_DAY`, `GRADE_GOLDEN`, `GRADE_NIGHT`, `GRADES`, `monoTangents`, `tintRGB`
- `export class PostPipeline`:
  - `constructor(renderer, scene, camera, { width, height, mode = 'A', inkOptions })`
  - `setSize(w, h)`
  - `setMode(mode)` (`'A' | 'D' | 'B'`)
  - `render(opts)`: `{ lightMode, dof: { focus, cInf, near }, flash, gradeAmount, debug }` → renders full pipeline to screen (or optional target for `XFADE` blending).
  - `renderCrossfade(renderA, renderB, alpha)`: renders shot A and shot B into two HalfFloat targets and composites smoothly to screen.
  - `dispose()`

- [x] **Step 1: Implement Main Scene Color (MSAA 4) + Non-MSAA `rtMainDepth` pass**
  - Create `rtColor` (`samples: 4`, `HalfFloatType`, `depthBuffer: true`) for crisp anti-aliased rendering.
  - Create `rtMainDepth` (`samples: 0`, `UnsignedByteType`, `NearestFilter`, `depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType)`).
  - Implement a lightweight `depthOverrideMat` (`ShaderMaterial` with `colorWrite: false`, `side: DoubleSide`, `onBeforeRender` honoring `alphaTest` cutout maps from both world meshes and 2D character `Card` meshes!). Render full scene (layers `0` + `NOINK`, excluding sky/clouds/blobs where `depthWrite === false` via `userData.depthSkip`) to `rtMainDepth` with fog & shadows temporarily disabled.
  - Why: Guarantees WebGL2-safe, alpha-accurate hardware `DepthTexture` readable by both `InkPass` (`tMainDepth`) and 2-pass `LensBlur` on both D3D11 GPU and SwiftShader CPU.

- [x] **Step 2: Implement 2-Pass Thin-Lens DOF (`LensBlur`)**
  - Port `frag` from `G:\Project\cartoon-3d-short\src\videos\bridge\lensblur.ts` using `#include <packing>` + `perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar)`.
  - Pass C1 (`PRE`): 16-tap, `SPREAD = 0.287`, `NEAR_TAPS = 0`, `ROT = 0.61` → `rtDofPre`.
  - Pass C2 (`MAIN`): 64-tap Vogel disc, `SPREAD = 0.958`, `NEAR_TAPS = 32`, `maxCoC = 24`, `nearScale = 1.2` → `rtDofMain`.
  - Short-circuit bypass (zero extra sampling cost) when `cInf < 0.25`.

- [x] **Step 3: Implement Resolution-Independent HDR Mipmap Bloom**
  - Threshold prefilter shader (`luminanceThreshold = 1.0`, `luminanceSmoothing = 0.2`) into a 5-level HalfFloat mip chain whose level-0 dimensions are locked proportionally to `(Math.round(540 * (W / H) / 0.5625), 960)` — specifically `540×960` at 9:16 regardless of whether render is `540×960`, `1080×1920`, or `1440×2560`.
  - Dual Kawase / 13-tap downsample + 9-tap tent upsample chain, then additive combine (`bloomIntensity = 0.5`) in the final composite shader (zero extra fullscreen pass needed!).

- [x] **Step 4: Implement Final Composite Shader (GLSL ToneMap + 7-Knot Grade + Flash + sRGB Output)**
  - Add bloom (`c += bloomTex * bloomIntensity`).
  - Tone map in GLSL via `uniform int uToneMode`:
    - `0` (Mode A & Mode D): **Khronos PBR-Neutral** (exact match to `shade.js` `neutral()`: `x = min(r,g,b)`, `off = x < 0.08 ? x - 6.25*x*x : 0.04`, `S = 0.76`, `d = 1 - S`, desaturation blend `g = 1 - 1 / (0.15 * (peak - np) + 1)`).
    - `1` (Mode B Indoor/Dark): **ACES Filmic** (Narkowicz / Three.js RRT+ODT curve).
  - Encode linear → sRGB (`gradeEncode`), apply **7-knot monotone cubic Hermite curve** (`GRADE_DAY2`, `GRADE_GOLDEN2`, `GRADE_NIGHT` from `grade.ts`), 3-zone saturation (`wS`/`wM`/`wH`), 3-way zero-luma split tone (`tintS`/`tintM`/`tintH`), elliptical vignette (`gradeVig`), blend by `gradeAmount` (`1.0` Mode A, `0.85` Mode D, `0.0` Mode B), mix white flash (`uFlash`), output sRGB directly (`gl_FragColor = vec4(c, 1.0)` with `toneMapped: false`).
  - Add crossfade blend shader for `XFADE` frames (`mix(frameA, frameB, alpha)`).

- [x] **Step 5: Verify Task 5**
  - Verify `GRADE_DAY2`, `GRADE_GOLDEN2`, `GRADE_NIGHT` and `monoTangents` produce finite monotone tangents in Node; full WebGL shader compile check runs in Task 9.

---

### Task 6: Optional Hybrid PBR Toolkit, Starter Packs & Poly Haven Fetcher

**Files:**
- Create: `kit/engine/pbr.js`
- Create: `kit/tools/fetch_pbr.py`
- Create: `kit/vendor/pbr/{rock,dirt,cobble,wood,brick,metal}/{diff,nor,rough}.jpg`
- Create: `kit/vendor/pbr/ATTRIBUTION.md`

**Interfaces:**
- `kit/engine/pbr.js`: Exports `PBR_LAYER = 3`, `PBR_PACKS`, `loadPbrSet`, `loadPbrPack`, `pbrMat`, `markPbr`, `makePbrEnv`, `applyPbrScene`, `disposePbrSet`.
- `kit/tools/fetch_pbr.py`: CLI `python fetch_pbr.py <local_name> <polyhaven_slug> [--out web/pbr] [--res 1k]`.

- [x] **Step 1: Create `kit/engine/pbr.js`**
  - Port `G:\Project\cartoon-3d-short\src\shared\pbr.ts` cleanly to ES Module JS (`import * as THREE from './lib/three.module.js'`).
  - Default `resolveUrl = (relPath) => '/' + relPath.replace(/^\/+/, '')` so `loadPbrPack(['cobble', 'rock', 'wood'])` loads `/pbr/cobble/diff.jpg` seamlessly from `render.mjs`'s zero-copy `/pbr/*` route.
  - Keep `PBR_LAYER = 3` (matching `NOINK`), default `rx = 1, ry = 1` in `pbrMat()`, `cloneRep()` anti-mutation, 4 procedural PMREM moods (`day`, `golden`, `night`, `cave`), and mandatory `cam.layers.enable(PBR_LAYER)` inside `applyPbrScene()`.

- [x] **Step 2: Create `kit/tools/fetch_pbr.py`**
  - Port `G:\Project\cartoon-3d-short\scripts\fetch_pbr.py` (Python 3 stdlib only, regex `^[a-z0-9][a-z0-9_-]*$` anti-traversal, atomic temp-dir staging, default `--out web/pbr`, `--res 1k`).

- [x] **Step 3: Populate 6 Verified 1K CC0 Starter Packs in `kit/vendor/pbr/`**
  - Copy the 6 verified CC0 1K packs (`brick`, `cobble`, `dirt`, `metal`, `rock`, `wood` — 18 JPGs, ~9.83 MB total) from `G:\Project\cartoon-3d-short\public\pbr\` (or fetch via `kit/tools/fetch_pbr.py --out kit/vendor/pbr` if unavailable).
  - Create `kit/vendor/pbr/ATTRIBUTION.md` listing the 6 Poly Haven slugs (`red_brick`, `cobblestone_floor_01`, `brown_mud_dry`, `rusty_metal_02`, `rock_face`, `weathered_brown_planks`), CC0 1.0 license, sizes, and `python fetch_pbr.py` refresh command.

- [x] **Step 4: Verify Task 6**
  ```powershell
  python kit/tools/fetch_pbr.py --help
  python kit/tools/fetch_pbr.py ../evil rock_face
  if ($LASTEXITCODE -eq 0) { throw "Expected path traversal to fail" }
  $bytes = (Get-ChildItem kit/vendor/pbr -Recurse -File -Filter *.jpg | Measure-Object -Property Length -Sum).Sum
  $mb = [math]::Round($bytes / 1MB, 2)
  Write-Host "PBR JPGs count=$((Get-ChildItem kit/vendor/pbr -Recurse -File -Filter *.jpg).Count) total=${mb}MB"
  if ($mb -gt 15) { throw "PBR starter pack exceeded 15 MB budget" }
  ```
  Expected: `--help` exits 0, `../evil` fails non-zero, 18 JPGs total `~9.83 MB ≤ 15 MB`.

---

### Task 7: Modular Runtime (`core.js`, `index.html`, `main.js`) & `render.mjs` 2K + `/pbr/*`

**Files:**
- Create: `kit/engine/core.js`
- Modify: `kit/engine/main.js`
- Modify: `kit/engine/index.html`
- Modify: `kit/tools/render.mjs`

**Interfaces:**
- `core.js`: Imports `./world.js` (`createWorld`) and `./story.js` (`TOTAL`, `SHOTS`, `shotAt`, `camAt`, `dofAt`, `worldAt`, `actorsAt`, `fxAt`, optional `RENDER_MODE`, `lightFor`, `XFADE`, `FLASH_AT`), exposes `window.renderFrame(f)`, `window.TOTAL`, `window.ready = true`, `window.RENDER_MODE`.
- `render.mjs`: Adds `SCALE` env (default `1`; `0.5` stills, `1.3333333333333333` 2K) and `/pbr/*` zero-copy static serving.

- [x] **Step 1: Create `kit/engine/core.js`**
  - Read `?scale=` from `window.location.search` (default `1`), compute `W = Math.round(1080 * scale)`, `H = Math.round(1920 * scale)`, resize `<canvas id="c">` and `WebGLRenderer(W, H)`.
  - Resolve `const renderMode = story.RENDER_MODE || 'A'` (`'A' | 'D' | 'B'`).
  - Set up 5-stop Sky Dome (layer `NOINK`, `depthWrite: false`, `userData.depthSkip = true`, using `untone(LOOK[mode].sky.c[i])`), optional golden sun disc/halo sprites (layer `NOINK`), `HemisphereLight`, `DirectionalLight` (`2048×2048` PCFSoftShadowMap), and `THREE.Fog` (`untone(L.fog)`).
  - Build `Card` pool using `cardShade(new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide }))` on layer `NOINK`, with `customDepthMaterial` (alphaTest `0.5`) and `blobMaterial(blobTex)` (`userData.depthSkip = true`, layer `NOINK`). Update `CARD_K.uPx.value = H / 1920` per frame.
  - Camera-relative sun cache per `shot.id`: compute once from the first frame of each shot via `sunDirForShot(...)` unless overridden by `shot.sunAz` / `shot.sunEl` or legacy `L.worldSun`. Sync `TONE` and `CHAR` uniforms every frame from `LIGHTS[mode]` + `LOOK[mode]`.
  - Mode-specific wiring:
    - **Mode A:** `PostPipeline({ mode: 'A' })`, `gradeAmount = 1.0`.
    - **Mode D:** `PostPipeline({ mode: 'D' })`, `gradeAmount = 0.85`, auto-create & cache `makePbrEnv(renderer, lightMode)` and call `applyPbrScene(scene, camera, env)`, boost `HemisphereLight` (`~1.1`) and `DirectionalLight` (`~2.6`) for PBR surfaces (which does not affect `twoTone` since `twoTone` zeroes `indirectDiffuse`).
    - **Mode B:** `PostPipeline({ mode: 'B' })` (`InkPass` OFF, `ACES_FILMIC`, `gradeAmount = 0`), auto-create `makePbrEnv(renderer, lightMode === 'night' ? 'night' : 'cave')`, call `applyPbrScene(scene, camera, env)` (enables `NOINK`!).
  - Call `const worldCtrl = await createWorld(ctx)` before setting `window.ready = true` so async PBR texture loads finish before frame 0 renders!
  - Support `XFADE` crossfades when `story.XFADE` contains `[a, b, fromId, toId]` overlapping `f`.
  - Accept both `D.cInf` and `D.cinf` from `dofAt(f)`, and convert `C.roll` (degrees) via `deg(C.roll || 0)`.
  - Always run `noInkFallback(scene)` before rendering so any user-created sprites/cards/no-depth meshes are guaranteed safe.

- [x] **Step 2: Update `kit/engine/main.js` and `kit/engine/index.html`**
  - Replace `kit/engine/main.js` with a clean 2-line shim `import './core.js';` (keeps any old tooling pointing at `main.js` working).
  - Update `kit/engine/index.html` to catch `unhandledrejection` too (important now that `createWorld` is `async`!) into `window.err` so `render.mjs` never hangs on an async load failure.

- [x] **Step 3: Upgrade `kit/tools/render.mjs`**
  - Read `const scale = Number(process.env.SCALE || '1');` (validate finite `> 0`), compute `vw = Math.round(1080 * scale)`, `vh = Math.round(1920 * scale)`.
  - Pass viewport `{ width: vw, height: vh }` and open `${baseUrl}/index.html?scale=${scale}${process.env.HASH || ''}`.
  - Add `/pbr/` static handler in the local HTTP server:
    1. Check `<root>/pbr/<subpath>` first (project-specific extra textures).
    2. Fallback to `<KIT_PBR_DIR>/<subpath>` (auto-resolved via `process.env.PBR_DIR`, `path.resolve(import.meta.dirname, '../vendor/pbr')`, or walking up to find `kit/vendor/pbr`).
    3. Enforce strict `path.resolve` prefix check (anti path-traversal).
  - Log `scale=${scale} (${vw}x${vh}) backend=${mode} renderer="${glInfo}"`.

- [x] **Step 4: Verify Task 7**
  ```powershell
  node --check kit/tools/render.mjs
  ```
  Expected: Exits 0 with zero syntax errors.

---

### Task 8: Migrate Reference Example (`kit/example/soldier`) & Setup Scripts

**Files:**
- Create: `kit/example/soldier/world.js`
- Modify: `kit/example/soldier/story.js`
- Modify: `kit/tools/setup.ps1`
- Modify: `kit/tools/setup.sh`

- [x] **Step 1: Extract `kit/example/soldier/world.js` from old `kit/engine/main.js`**
  - Move the Roman river, banks, road, stone abutments, wooden bridge deck/piles/braces/fungus/railings, gate, waving SPQR banner, guard hut, hill + collapsing temple, village houses, cypress/pine trees, hills/mountains, painted clouds, 3D carved helmet prop, and `worldState(S, f)` into `export function createWorld(ctx)`.
  - Replace old `MeshToonMaterial` calls with `Shade.twoTone(new THREE.MeshLambertMaterial(...))`, use `P.*HD` textures (plus legacy `banner`, `helmetInside`, `rotten`, `mossy`), and use `B.tbox` / `B.add` from `build.js`.
  - Keep `water` with `userData.ndSkip` or custom flat normal / `twoTone`-compatible water shader + `NOINK` clouds so visuals look noticeably richer than v1 while preserving every camera/actor coordinate of "The Soldier Who Never Left".

- [x] **Step 2: Update `kit/example/soldier/story.js`**
  - Add `export const RENDER_MODE = 'A';`.
  - Keep `TOTAL`, `SHOTS`, `shotAt`, `camAt`, `dofAt`, `worldAt`, `actorsAt`, `fxAt`, and `lightFor` (returning per-shot `shadowExt` overrides cleanly while letting `lights.js` drive the calibrated day/golden palette). Remove hardcoded flat `tint: '#ffe2c8'` overrides on actors since `cardShade` now tints and rim-lights cards dynamically from `LIGHTS`.

- [x] **Step 3: Update `kit/tools/setup.ps1` & `kit/tools/setup.sh`**
  - Copy all modular `kit/engine/*.js` + `index.html`, `kit/example/soldier/world.js`, `kit/example/soldier/story.js`, `kit/example/soldier/audio.py`, and `kit/tools/{render.mjs,timing.py,mix.py,sheet.py,fetch_pbr.py,finish.ps1,finish.sh}`.
  - Strip `kit/vendor/toon.ts` -> `web/toonbase.js`.
  - Build `web/toon.js`: if `web/roman.js` (example) or `web/cast_extra.js` exists, concatenate `toonbase.js + extra`; otherwise copy `toonbase.js` directly as `web/toon.js` (so new shorts using upgraded `toon.ts` work out-of-the-box without needing `roman.js`!).
  - Do **NOT** copy `kit/vendor/pbr/` (served zero-copy by `render.mjs`). Set `PBR_DIR` discovery cleanly in `render.mjs`.

- [x] **Step 4: Verify Task 8**
  - Run `setup.ps1` into a scratch directory (e.g. `C:\Users\WS\.gemini\antigravity\brain\1cfe5af9-8825-41bd-b0f9-9561f4629df1\scratch\test-soldier`) and verify all files copy cleanly, `web/toon.js` is created without errors, and `web/pbr/` was NOT copied.

---

### Task 9: Phase 1 Verification — Multi-Mode & Multi-Scale Visual Smoke Renders

**Files:**
- Temporary scratch test project under artifact `scratch/` (deleted or kept outside repo — never pollutes `cartoon-short-kit/shorts/`).

- [x] **Step 1: Render Mode A ("Soldier") Stills at `0.5×`, `1.0×`, and `2K (1.3333×)` + Debug `#e` / `#nd`**
  - In the scratch `test-soldier` directory, render key frames (`5` day hook MCU, `185` golden temple collapse + rim light, `380` carved helmet CU, `520` under-bridge rotten piles):
    ```powershell
    $env:SCALE="0.5"; node render.mjs stills/s05 "5,185,380,520"
    $env:SCALE="1"; node render.mjs stills/s10 "5,185"
    $env:SCALE="1.3333333333333333"; node render.mjs stills/s2k "5"
    $env:SCALE="0.5"; $env:HASH="#e"; node render.mjs stills/dbg_e "5,185"
    Remove-Item Env:HASH, Env:SCALE -ErrorAction SilentlyContinue
    ```
  - Inspect rendered stills with `read_file` to verify:
    - Crisp anti-aliased black ink on world geometry (`#e` shows zero false floor lines & zero ink over character cards).
    - Characters receive directional shadow + side shading + warm inner golden rim at frame `185` (not flat pasted stickers, no outer picture-frame halo).
    - Identical line width & blur proportion across `540×960`, `1080×1920`, and `1440×2560` (2K).
    - 0 console/page WebGL errors.

- [x] **Step 2: Render Mode D (Outdoor Hybrid PBR), Mode B (Indoor/Dark PBR + PointLights + Bloom), and `night` Mood Smoke Test**
  - In a tiny scratch project (`scratch/test-pbr-modes`), build a minimal 3-shot test scene:
    - Frame `0` (**Mode D, `day`**): `pbr.cobble` road + `pbr.rock` cliff (`markPbr` on `NOINK`) + inked `twoTone` cartoon tree & house (`layer 0`) + upgraded `toon.ts` character (`fedora`, `smirk`, `L: 'point'`, `R: 'hip'`, `fxSparkle`).
    - Frame `1` (**Mode D, `night`**): Verify cool moonlight, zero orange rim leak on character, readable non-ink shadows.
    - Frame `2` (**Mode B, `cave`**): `InkPass` OFF, `pbr.rock`/`pbr.wood`/`pbr.dirt` walls/floor, 1 shadow `DirectionalLight` + 2 non-shadow warm `PointLight`s + HDR emissive lantern (`emissiveIntensity: 3.5`) + 2D character (`NOINK`).
  - Render via `node render.mjs stills/pbr "0,1,2"` and inspect all 3 frames via `read_file`:
    - Mode D: zero ink scribbles on cobblestone/rock PBR; cartoon tree behind rock cleanly depth-occluded; character pops sharply.
    - `night`: clean blue-slate atmosphere, zero golden rim artifact.
    - Mode B: character & cave visible (`NOINK` enabled), lantern blooms cleanly via HDR Bloom + ACES Filmic, 0 WebGL errors.

- [x] **Step 3: CPU SwiftShader Fallback Sanity Check**
  ```powershell
  $env:RENDER_BACKEND="cpu"; $env:SCALE="0.5"; node render.mjs stills/cpu "5"
  Remove-Item Env:RENDER_BACKEND, Env:SCALE -ErrorAction SilentlyContinue
  ```
  Expected: Compiles and renders cleanly on SwiftShader CPU with zero shader compilation errors.

---

### Task 10: Regression Check on Existing Shorts & Phase 1 Wrap-Up

- [x] **Step 1: Verify Zero Modification to Existing Shorts**
  - Confirm `shorts/eiffel-1925/` and `shorts/internet-mati-7-hari/` are untouched (check file timestamps / hashes or render 1 frame from `shorts/internet-mati-7-hari` to confirm it still renders cleanly as before).

- [x] **Step 2: Final File Inventory & Cleanup**
  - Remove any temporary debug files inside the repo workspace.
  - Verify `kit/vendor/pbr/` total size `≤ 15 MB`.
  - Report Phase 1 completion summary (including visual inspection proof of Mode A, Mode D, Mode B, `night`, and 2K) before proceeding to **Fase 2 Plan & Implementation**.
