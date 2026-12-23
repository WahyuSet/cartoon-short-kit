# Design Spec — Fase 1 (Poin 1–3): Visual Engine v2, Optional Hybrid PBR & Core Asset Sync

**Tanggal:** 2026-12-22  
**Workspace:** `g:\Project\reacmora\cartoon-short-kit` (`cartoon-short-kit`, Vanilla Three.js r160 + Playwright + Python)  
**Referensi Sumber:** `G:\Project\cartoon-3d-short` (`src/videos/bridge/*`, `src/shared/{pbr,motion}.ts`, `scripts/fetch_pbr.py`, `Docs/specs/2026-12-22-*.md`)  
**Cakupan Fase 1:** Poin 1 (Visual Engine v2 + Modular Split + 2K), Poin 2 (Optional Hybrid PBR Modes D & B), Poin 3 (Sinkronisasi `toon.ts`, `paint.js` HD, `build.js`, `motion.js`)  
**Pasangan Fase 2:** [2026-12-22-phase2-packaging-qa-audio-design.md](./2026-12-22-phase2-packaging-qa-audio-design.md)

---

## 1. Intent & Why

`cartoon-short-kit` memiliki fondasi eksekusi yang sangat unggul: **nol React, nol Remotion, nol Webpack bundle** (langsung buka `index.html` via Playwright multi-worker GPU `d3d11` + fallback CPU SwiftShader, `POST /_frame` pipelining, `RESUME=1`, dan `h264_nvenc`). Namun mesin visual di `kit/engine/` saat ini masih versi v1:
- Dunia memakai `MeshToonMaterial` + gradient map abu-abu 2-step (bayangan kusam, tanpa cool violet tint, tanpa bounce hangat, tanpa preset `night`).
- Karakter 2D memakai `MeshBasicMaterial` unlit (terlihat seperti stiker tempelan, tidak menerima bayangan real maupun golden inner rim).
- Pass tinta (`inkScene`) memakai 16-tap `(ds - d)/d` dengan `px = 2.5` hardcoded (rentan garis palsu di lantai miring, tidak anti-aliased, dan tipis saat naik ke 2K).
- DOF hanya 1-pass 48-tap tanpa *near-field foreground gather*, belum ada **HDR Bloom**, dan color grade masih linear (`sat`/`gain`/`lift`).
- Setiap short baru menyalin lalu mengedit `main.js` secara monolitik (`shorts/internet-mati-7-hari/web/main.js` membengkak hingga 52 KB), sehingga peningkatan engine tidak mengalir bersih ke proyek baru.
- Belum ada pilihan **Hybrid PBR (Mode D Outdoor / Mode B Indoor)**, dan `kit/vendor/toon.ts` (55 KB) serta `kit/engine/paint.js` (11 KB) masih tertinggal dari perpustakaan `cartoon-3d-short`.

**Fase 1** mengangkat kualitas visual dan aset inti `cartoon-short-kit` hingga setara `cartoon-3d-short` **sambil tetap 100% Vanilla Three.js + Playwright tanpa menambah dependensi npm/bundler apa pun**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Modular Core Engine Split (`kit/engine/`):** Memisahkan file engine inti (tidak diedit per short) dari file cerita per short (`world.js`, `story.js`, `cast_extra.js` opsional).
2. **Visual Engine v2 (Pure Three.js r160, Zero `postprocessing` Package):**
   - `twoTone()` shading untuk dunia + `untone()` + 5-stop sky gradient + **sun camera-relative** beku per shot + preset `day`, `golden`, `night`.
   - `cardShade()` untuk karakter 2D (shadow-receiving dengan bright floor, side-gradient ke matahari, inner warm golden rim mati otomatis di `night`) + `blobMaterial()` multiply.
   - `InkPass` v2 berbasis layer `NOINK = 3` + `THREE.DepthTexture` + signed 2nd-difference `1/z` (0 false floor lines) + continuous sub-pixel coverage + 3×3 tent AA + gamma-space blend + fog-tinted ink + `pxScale = H / 1920`.
   - Post-chain lengkap: **2-pass Thin-Lens DOF** (`pre` 16-tap + `main` 64-tap + 32-tap near-field) → **HDR Bloom** (threshold `1.0`, ADD blend, MIP scale terkunci ke basis 1080×1920) → **GLSL Tone Mapping** (`NEUTRAL` untuk Mode A/D, `ACES_FILMIC` untuk Mode B) → **7-Knot Monotone Hermite Grade + 3-Way Split Tone + Vignette + Flash + Crossfade (`XFADE`)**.
   - **Dukungan 2K Vertikal (`1440×2560`, `SCALE=1.3333333333333333`)** di `render.mjs` & `core.js`.
3. **Optional Hybrid PBR Modes (Mode D Outdoor & Mode B Indoor):**
   - Port `pbr.js` (pure Three.js), 6 starter pack CC0 1K di `kit/vendor/pbr/` (`rock`, `dirt`, `cobble`, `wood`, `brick`, `metal`, total ≤ 15 MB) yang di-serve langsung oleh `render.mjs` tanpa disalin ke setiap folder short, dan `kit/tools/fetch_pbr.py`.
   - **Pilihan User saat Pembuatan Video:** `RENDER_MODE = "A" | "D" | "B"` dipilih secara eksplisit oleh user **setelah pemilihan ide/topik** (Mode Visual Original vs Mode Hybrid PBR), bukan dipaksakan otomatis.
4. **Core Asset & Geometry Sync:**
   - Upgrade `kit/vendor/toon.ts` ke versi terpadu (21 ekspresi, 16 pose `L`/`R`, `skinHands`, `blush`, `fakeStache`, outfit modular, 5 topi baru, 10 comic FX).
   - Upgrade `kit/engine/paint.js` dengan `ctex()`, `jit()`, `rep()`, dan 25+ tekstur HD 1K–2K + `mossyOverlay` + `cloudHD` (`day`/`golden`/`night`).
   - Tambah `kit/engine/build.js` (`boxGeo`, `tbox`, `strut`, `Batch` static merger, sight-line ray culler).
   - Lengkapi `kit/engine/motion.js` (`lerpDof`, `dist3`, `deg`, guard edge-case).

### Non-Goals
- Tidak menambahkan React, Remotion, `@react-three/fiber`, `postprocessing` npm package, atau bundler (Vite/Webpack).
- Tidak mengubah atau merusak proyek lama di `shorts/eiffel-1925/` dan `shorts/internet-mati-7-hari/` (keduanya memiliki salinan `web/` mandiri).
- Tidak memporting pipeline packaging (subtitle/watermark/thumbnail/YouTube), `short_qa.py`, maupun audio stereo pada Fase 1 (semuanya dikerjakan di Fase 2).
- Tidak menambahkan mode PBR Mode C (`twoTonePbr` shader patch) — eksperimen `cartoon-3d-short` membuktikan Mode D + Mode B lebih bersih dan stabil.

### Anti-Goals (Kegagalan Meski Kode Berjalan)
1. **Crash `NeutralToneMapping` di Three.js r160:** Verifikasi codebase menunjukkan `kit/vendor/three.module.js` adalah **Three.js r160** yang **belum** memiliki `THREE.NeutralToneMapping` (baru hadir di r162). Tone mapping PBR-Neutral **wajib** diimplementasikan langsung di GLSL `post.js` (menggunakan formula Khronos PBR-Neutral yang identik dengan `untone()` di `shade.js`).
2. **Hilangnya Langit & Karakter 2D di Mode B (Indoor):** Saat `InkPass` OFF, kamera Three.js secara default hanya merender layer `0`. `core.js` / `applyPbrScene()` **wajib** selalu memanggil `camera.layers.enable(NOINK)` (`3`).
3. **Bug UV Ganda pada `tbox()` / `boxGeo()` dengan PBR:** Karena `tbox()` dan `boxGeo()` sudah menskalakan UV ke satuan meter, `pbrMat()` **wajib** memakai default `rx = 1, ry = 1` dan meng-clone tekstur saat `rx !== 1 || ry !== 1` agar cache tidak termutasi.
4. **Ketidaksinkronan Satuan `Cam.roll`:** `cartoon-short-kit` memakai **derajat** pada `Cam.roll` (contoh `roll: -4` di `story.js`, dikonversi via `deg(C.roll)` di `core.js`). Kontrak satuan derajat ini harus dijaga konsisten di `motion.js`, `core.js`, dan `kit/example/soldier/story.js` agar tidak pernah memutar kamera terbalik.
5. **Bloat Salinan Tekstur PBR:** `setup.ps1`/`setup.sh` **tidak boleh** menyalin folder 10 MB `kit/vendor/pbr/` ke setiap folder short; `render.mjs` cukup memetakan URL `/pbr/*` langsung ke `kit/vendor/pbr/` (dengan fallback folder lokal `web/pbr/` bila short memakai tekstur custom hasil `fetch_pbr.py`).
6. **PointLight Shadow Collapse:** Mode B dilarang mengaktifkan `castShadow = true` pada `PointLight` (6× cube shadow map menghancurkan FPS); maksimal 1 `DirectionalLight` pembuat bayangan + hingga 3–4 `PointLight` non-shadow.

---

## 3. Verifikasi Kompatibilitas Three.js r160 (Terverifikasi)

Pemeriksaan langsung terhadap `kit/vendor/three.module.js` (r160) memastikan kontrak shader berikut valid:

| Fitur / Chunk Three.js r160 | Status | Implikasi Desain |
|---|---|---|
| `ShaderChunk.lights_fragment_begin` (`directLight.color *= ... getShadow( directionalShadowMap[ i ] ... vDirectionalShadowCoord[ i ] ) : 1.0;`) | **Cocok 100%** | `LFB` di `shade.js` & `cardshade.js` berjalan identik tanpa modifikasi |
| `MeshLambertMaterial` (`vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;`) & `vMapUv` | **Cocok 100%** | `cardShade()` berjalan identik di r160 |
| `THREE.DepthTexture` (`UnsignedIntType`) | **Tersedia** | `InkPass` v2 dan `LensBlur` dapat membaca hardware depth buffer langsung |
| `THREE.PMREMGenerator` | **Tersedia** | `makePbrEnv()` prosedural berjalan tanpa file `.hdr` |
| `THREE.NeutralToneMapping` | **Tidak ada di r160** | Diimplementasikan langsung dalam GLSL pada final pass `post.js` (Khronos PBR-Neutral + `ACESFilmic`) |

---

## 4. Architecture & File Map (Fase 1)

```text
g:\Project\reacmora\cartoon-short-kit\
  Docs\specs\
    2026-12-22-phase1-visual-engine-pbr-assets-design.md   # Dokumen ini
  kit\
    engine\
      index.html          # [EDIT] Memuat core.js; mendukung ?scale= & #debug hash
      core.js             # [BARU] Bootstrap renderer, sky 5-stop, lights, Card pool, renderFrame(f), XFADE, RENDER_MODE router
      lights.js           # [BARU] LIGHTS & LOOK (day | golden | night), sunDirForShot() camera-relative
      shade.js            # [BARU] TONE, CHAR, LFB, twoTone(), untone()
      cardshade.js        # [BARU] cardShade() + inner golden rim + blobMaterial()
      ink.js              # [BARU] Pure Three.js InkPass v2 (NOINK=3, 2nd-diff 1/z, tent AA, pxScale) + noInkFallback()
      post.js             # [BARU] 2-pass LensBlur + HDR Mipmap Bloom + GLSL Neutral/ACES ToneMap + 7-knot Grade + Flash
      pbr.js              # [BARU] Optional Hybrid PBR toolkit (PBR_LAYER=3, loadPbrPack, pbrMat, markPbr, makePbrEnv, applyPbrScene)
      build.js            # [BARU] add(), boxGeo(), tbox(), strut(), Batch static merger, sightLines() culler
      paint.js            # [EDIT] Upgrade ke library HD 1K-2K + ctex() cache + jit() + rep() + mossyOverlay + cloudHD
      motion.js           # [EDIT] Tambah deg(), dist3(), lerpDof(), dur kick opsional, edge-case guards
      roman.js            # [KEEP] Era-specific helper opsional (tetap kompatibel dengan example/soldier)
      main.js             # [EDIT] Thin compatibility shim -> import './core.js' (menjaga kompatibilitas setup/index lama)
    example\soldier\
      world.js            # [BARU] Dunia jembatan Romawi dipisah bersih dari core engine
      story.js            # [EDIT] Tambah export RENDER_MODE = 'A' & kompatibilitas API baru
    vendor\
      three.module.js     # [KEEP] Three.js r160
      toon.ts             # [EDIT] Sync dari cartoon-3d-short/src/videos/bridge/toon.ts (73 KB terpadu)
      pbr\                # [BARU] 6 starter pack 1K CC0 (~10 MB total, <= 15 MB)
        ATTRIBUTION.md
        rock\{diff,nor,rough}.jpg
        dirt\{diff,nor,rough}.jpg
        cobble\{diff,nor,rough}.jpg
        wood\{diff,nor,rough}.jpg
        brick\{diff,nor,rough}.jpg
        metal\{diff,nor,rough}.jpg
    tools\
      render.mjs          # [EDIT] Tambah env SCALE (0.5 / 1 / 1.3333333333333333), route /pbr/* zero-copy ke kit/vendor/pbr
      fetch_pbr.py        # [BARU] CLI stdlib Python unduh pack 1K CC0 tambahan dari Poly Haven API
      setup.ps1           # [EDIT] Copy modular engine + example world.js, strip toon.ts tanpa wajib concat roman.js
      setup.sh            # [EDIT] Paritas penuh dengan setup.ps1
```

---

## 5. Detailed Module Specifications

### 5.1 Poin 1 — Visual Engine v2 & Modular Core Split

#### A. Kontrak Pemisahan `core.js` vs `world.js` & `story.js`
Setiap short baru hanya perlu menulis `web/world.js` dan `web/story.js` (plus `web/cast_extra.js` hanya bila butuh properti/helm khusus di luar `toon.ts`):
- **`story.js` exports:**
  - `RENDER_MODE`: `'A' | 'D' | 'B'` (default `'A'` jika tidak diekspor).
  - `TOTAL`, `SHOTS` (tiap shot memiliki `{ id, a, b, light: 'day'|'golden'|'night', sunAz?, sunEl?, ... }`), `XFADE` (opsional, array `[fStart, fEnd, fromShotId, toShotId]` untuk crossfade antar tempat), `FLASH_AT` (opsional).
  - `shotAt(f)`, `camAt(f)` (mengembalikan `{ pos, look, fov, roll, shadowAt?, flash? }` dengan `roll` dalam **derajat**), `dofAt(f)` (`{ focus, cInf, near? }`), `worldAt(f)`, `actorsAt(f, T)`, `fxAt(f, T)`.
- **`world.js` export:**
  - `export async function createWorld(ctx)` (boleh sync atau async untuk `loadPbrPack`), menerima `{ THREE, scene, renderer, camera, T, P, B, Shade, PBR, NOINK, renderMode }`, dan mengembalikan `{ update(f, state, lightPreset, shot), shadowTarget?(f, cam), dispose?() }`.
- **`core.js` tanggung jawab:**
  1. Membaca `scale` dari URL `?scale=...` (default `1`, 2K = `1.3333333333333333`). Menghitung `W = Math.round(1080 * scale)`, `H = Math.round(1920 * scale)`, `pxScale = H / 1920`.
  2. Inisialisasi `WebGLRenderer` (`antialias: false`, `preserveDrawingBuffer: true`, `PCFSoftShadowMap`, `NoToneMapping` karena tone mapping dilakukan di `post.js`), 5-stop Sky Dome (di layer `NOINK`), `DirectionalLight` (shadow map `2048×2048`), `HemisphereLight`, dan `Card` pool ber-`cardShade()` + `blobMaterial()` (semua di layer `NOINK`).
  3. Mengaktifkan `camera.layers.enable(NOINK)` sejak awal (menjamin Mode B tidak pernah kehilangan langit/karakter).
  4. Memanggil `await createWorld(ctx)` sebelum men-set `window.ready = true` (sehingga `render.mjs` otomatis menunggu tekstur PBR selesai termuat tanpa race condition!).
  5. Mengelola **camera-relative sun frozen per shot**: untuk setiap `shot.id`, arah matahari dihitung sekali dari kamera frame awal shot (`az` relatif terhadap sumbu pandang kamera, `el` elevasi) kecuali `shot.sunAz` / `shot.sunEl` di-override, lalu di-cache per `shot.id` agar bayangan tidak berputar aneh saat kamera bergeser.
  6. Menjalankan `noInkFallback(scene)` secara idempoten sebelum pass render.
  7. Mendukung **XFADE**: saat frame jatuh di dalam rentang crossfade `[a, b]`, merender state shot lama ke buffer A dan state shot baru ke buffer B lalu mem-blend secara halus di pass akhir.

#### B. `lights.js` & `shade.js` & `cardshade.js`
- **`lights.js`**: Memporting persis `LIGHTS` (`day`, `golden`, `night`) dan `LOOK` (`day`, `golden`, `night` — 5-stop sky, water, cloud, bounce, sat) dari `cartoon-3d-short/src/videos/bridge/lights.ts`.
  - Kontrak `night`: `charTint: [0.78, 0.86, 1.0]` menjaga `1.0 - uCharTint.b === 0.0` sehingga inner golden rim di `cardshade.js` otomatis OFF.
- **`shade.js`**: Memporting `TONE`, `CHAR`, `LFB`, `twoTone(mat, liftK = 1)`, dan `untone(target)` dari `shade.ts`.
  - Material dunia memakai `twoTone(new THREE.MeshLambertMaterial(...))` (atau `MeshPhongMaterial` untuk logam ber-specular).
  - Sky, fog, dan air menggunakan `untone()` agar warna terukur di layar tetap akurat setelah kurva PBR-Neutral tone mapping.
- **`cardshade.js`**: Memporting `cardShade(MeshLambertMaterial)`, `CARD_K`, dan `blobMaterial(map)`.
  - Setiap frame `core.js` memperbarui `CARD_K.uPx.value = H / 1920` agar lebar inner golden rim (~2 px @ 1080p) ikut terskala akurat di 2K.

#### C. `ink.js` (Pure Three.js InkPass v2)
Memporting algoritma lengkap `cartoon-3d-short/src/videos/bridge/ink.ts` menjadi class ES module tanpa ketergantungan `postprocessing`:
- Export `NOINK = 3` dan `noInkFallback(root)`.
- Target internal:
  - `rtNormal`: `HalfFloatType`, `NearestFilter`, + `THREE.DepthTexture(W, H, THREE.UnsignedIntType)` — merender **hanya layer `0`** (`camera.layers.disable(NOINK)`) dengan `scene.overrideMaterial = normalMat` (tetap menghormati `alphaTest` cutout via `onBeforeRender`).
  - `rtMask`: `UnsignedByteType` menyimpan `(inkCoverage, fogFactor)`.
- Shader `MASK_FRAG`:
  - Membaca `tMainDepth` (depth buffer dari pass warna utama yang berisi karakter `NOINK` dan objek PBR Mode D): bila `zm < zc * 0.985 - 0.03`, kembalikan `0.0` → **garis dunia teroklusi rapi di belakang karakter dan permukaan PBR Mode D**.
  - `RMAX = 9` (cukup untuk `5.1 px × 1.333 = 6.8 px` di 2K).
  - Signed 2nd difference `1/z`: `s = (1/z1 + 1/z2 - 2*Wc) / Wc` (nol mutlak pada bidang datar di sudut grazing).
  - Crease angle `35°..50°`, `concaveGain = 0.7`, log-distance width `5.1 px (6 m) → 3.3 px (90 m)` × `pxScale`, fade `150→450 m`.
- Shader `COMP_FRAG`: 3×3 tent filter AA (1-2-1), fog-tinted ink (`fogInk = 0.3`), blend dalam display gamma (`pow(..., 1/2.2)` → `pow(..., 2.2)`).
- Mode debug dipertahankan: `#e` → mask only, `#nd` → world normals.

#### D. `post.js` (2-Pass DOF + HDR Bloom + GLSL ToneMap + 7-Knot Grade)
Semua dirangkai dalam `PostPipeline` murni Three.js (`HalfFloatType` render targets, MSAA 4 di `rtColor` + resolve depth):
1. **Pass A (Main Scene Color + Depth):** Render `scene` ke `rtColor` (`samples: 4` untuk warna, plus non-MSAA depth target `rtMainDepth` — catatan WebGL2: di Three.js r160, `WebGLRenderTarget` dengan `samples > 0` tidak selalu bisa men-sample `depthTexture` langsung di WebGL2; oleh karena itu `PostPipeline` merender `rtColor` MSAA 4 untuk warna tajam dan menyalin/merender pass depth ringan `rtMainDepth` non-MSAA dengan `MeshDepthMaterial` + alphaTest untuk `tMainDepth` yang dipakai bersama oleh `InkPass` dan `LensBlur`!).
2. **Pass B (InkPass — Aktif di Mode A & D, Dilewati di Mode B):** Menulis hasil tinta ke `rtInk`.
3. **Pass C (2-Pass Thin-Lens DOF):**
   - `pre` (16-tap, `spread = 0.287`) → `rtDofPre`
   - `main` (64-tap Vogel disc, `spread = 0.958` + 32-tap near-field gather `maxCoC = 24`, `nearScale = 1.2`) → `rtDofMain`
   - Bypass otomatis bila `cInf < 0.25`. Semua radius dikali `H / 1920`.
4. **Pass D (HDR Mipmap Bloom):**
   - Prefilter threshold `1.0` (`luminanceSmoothing = 0.2`) ke chain 5–6 level yang resolusi basisnya dikunci proporsional terhadap `540×960` (agar ukuran pendar glow sama di 0.5×, 1080p, dan 2K), downsample Kawase/box + upsample tent, lalu **ADD blend** (`intensity = 0.5`) ke `rtDofMain`.
   - Emissive glow (matahari golden, lampu LED server, api lilin Mode B) dengan nilai `> 1.0` memancar alami tanpa membuat objek terang normal menjadi berkabut.
5. **Pass E (Final Composite → Screen):**
   - **Tone Mapping GLSL:**
     - Mode A & D: **Khronos PBR-Neutral** (identik dengan `neutral()` di `shade.js`: toe `-0.04`, shoulder `0.76`).
     - Mode B: **ACES Filmic** (kontras dramatis untuk ruangan gelap/lilin).
   - **7-Knot Monotone Hermite Color Grade** (`GRADE_DAY2`, `GRADE_GOLDEN2`, `GRADE_NIGHT`, 3-zone saturation, 3-way zero-luma split tone, vignette, `gradeAmount`: `1.0` Mode A, `0.85` Mode D, `0.0` atau opsional Mode B).
   - **White Flash** (`C.flash`) & linear-to-sRGB output encoding (`gradeEncode`).

---

### 5.2 Poin 2 — Optional Hybrid PBR Modes (Mode D & Mode B) & User Choice

#### Matriks Pemilihan Mode Render

| Aspek | Mode A — Visual Original *(Toon Inked)* | Mode D — Hybrid PBR Outdoor *(Selective)* | Mode B — Hybrid PBR Indoor / Dark |
|---|---|---|---|
| **Rekomendasi Cerita** | Komedi cepat, fabel hewan, gaya buku komik cerah | Sejarah outdoor, jalan kota/desa, tebing, kastil, survival, fakta dunia | Gua, ruangan lilin, bengkel, bunker, kabin kayu, adegan malam intim |
| **Permukaan Besar** *(jalan, batu, tanah, kayu, bata, logam)* | `paint.js` HD + `twoTone` (layer `0`) | `pbrMat()` PBR murni + `markPbr()` (layer `NOINK = 3`, tanpa `twoTone` & tanpa `InkPass`) | `pbrMat()` PBR murni |
| **Pohon, Bukit, Atap, Prop Kartun** | `build.js` + `twoTone` (layer `0`, ber-`InkPass`) | Tetap `build.js` + `twoTone` (layer `0`, ber-`InkPass`, teroklusi otomatis di belakang PBR) | `MeshStandardMaterial` / PBR |
| **Karakter 2D & Comic FX** | `toon.ts` + `cardShade` (layer `NOINK`) | `toon.ts` + `cardShade` (layer `NOINK`) | `toon.ts` + `cardShade` (layer `NOINK`) |
| **`InkPass`** | **ON** | **ON** (layer `0` saja) | **OFF** (lebih cepat!) |
| **Lighting & Env** | `LIGHTS[mode]` | `LIGHTS[mode]` + `HemisphereLight (~1.1)` + front-side `DirectionalLight (~2.6)` + `makePbrEnv(renderer, mood)` | Maks 1 shadow `DirectionalLight` + maks 3–4 non-shadow `PointLight` + `makePbrEnv(renderer, 'cave'\|'night')` |
| **Post Chain** | `Ink → DOF → Bloom → NEUTRAL → Grade(1.0)` | `Ink → DOF → Bloom → NEUTRAL → Grade(0.85)` | `DOF → Bloom → ACES_FILMIC` |

#### Kontrak Pemilihan Mode oleh User (Workflow Hook)
Mode Hybrid PBR **bukan pengganti paksa**, melainkan **pilihan eksplisit user saat pembuatan video**:
- Tepat setelah user memilih ide/topik di **Stage 2** (atau saat **Stage 1 Intake** jika user langsung membawa naskah/voiceover), agen **wajib menawarkan 2 pilihan gaya visual** sebelum lanjut menulis `PLAN.md` / kode dunia:
  1. **Mode Visual Original (Mode A — Toon Inked):** Gaya kartun 3D klasik dengan tekstur *hand-painted* dan garis tinta hitam menyeluruh.
  2. **Mode Hybrid PBR:** Permukaan lingkungan besar memakai tekstur PBR 1K CC0 nyata (batu/jalan/kayu/tanah/bata/logam) sehingga karakter 2D lebih *pop out* — agen sekaligus merekomendasikan **Mode D (Outdoor)** atau **Mode B (Indoor/Dark)** sesuai setting cerita yang dipilih.
- Pilihan user disimpan di `work/PLAN.md` (`Render Mode: A | D | B`), `web/story.js` (`export const RENDER_MODE = '...'`), dan `meta.json` (Fase 2). *(Detail naskah prompt SKILL didokumentasikan penuh di Fase 2 `SKILL.md`.)*

#### Modul `kit/engine/pbr.js`, `kit/vendor/pbr/` & `kit/tools/fetch_pbr.py`
- **`kit/engine/pbr.js`:** Port langsung dari `cartoon-3d-short/src/shared/pbr.ts` ke ES module JS:
  - `PBR_LAYER = 3` (wajib sama dengan `NOINK = 3` di `ink.js`).
  - `PBR_PACKS = ['rock', 'dirt', 'cobble', 'wood', 'brick', 'metal']`.
  - `loadPbrSet(name, resolveUrl = (p) => '/' + p)`, `loadPbrPack(names, resolveUrl)`, `pbrMat(set, opts)` (default `rx = 1, ry = 1`, `cloneRep` anti-mutasi cache), `markPbr(obj)`, `makePbrEnv(renderer, mood)` (`day | golden | night | cave`), `applyPbrScene(scene, cam, env)`, `disposePbrSet(set)`.
- **`kit/vendor/pbr/`:** Menyalin 6 starter pack 1K CC0 terverifikasi (~9.8 MB total, batas atas 15 MB) + `ATTRIBUTION.md`: `rock`, `dirt`, `cobble`, `wood`, `brick`, `metal` (`diff.jpg`, `nor.jpg`, `rough.jpg`).
- **Zero-Copy Serving di `render.mjs`:** Permintaan HTTP `/pbr/<pack>/<file>` dicek terlebih dahulu di `<project>/web/pbr/` (jika short mengunduh tekstur tambahan khusus proyek), lalu fallback otomatis ke `<kit>/vendor/pbr/`. Tidak ada penyalinan 10 MB ke setiap folder short!
- **`kit/tools/fetch_pbr.py`:** Port langsung dari `cartoon-3d-short/scripts/fetch_pbr.py` (stdlib Python, default `--out web/pbr` atau `--out <kit>/vendor/pbr`, validasi anti *path traversal*, unduhan atomik via temp dir).

---

### 5.3 Poin 3 — Core Asset & Geometry Sync

#### A. `kit/vendor/toon.ts` (Sync Penuh)
- Menyalin `G:\Project\cartoon-3d-short\src\videos\bridge\toon.ts` (73 KB) menggantikan salinan lama 55 KB di `kit/vendor/toon.ts`.
- Fitur langsung tersedia di semua short baru tanpa boilerplate per-short:
  - **21 `FACE` ekspresi** (termasuk `smirk`, `wink`, `greedy`, `shame`, `squint`, `stubborn`, `snore`).
  - **16 `ArmPose` independen `L`/`R`** di `bodyFront()`, `skinHands`, `bob`, `blush`, `fakeStache`, `swirl`, `reachLift`.
  - **Modular `Outfit`** (`vest`, `shirt`, `tie`, `lapels`, `pocSq`, `coatHem`, `officialSash`, `cape`, `apron`, `toga`, `beard`, `brows`, `hatCol`, `hatBand`).
  - **5 topi baru** di `hatOn()` (`fedora`, `bowler`, `flatcap`, `beret`, `cloche`) yang mengikuti `headTilt`.
  - **10 comic FX 600×600** (`fxSparkle`, `fxQuestion`, `fxSweat`, `fxCoin`, `fxBill`, `fxZ`, `fxDust`, `fxSteam`, `fxLeaf`, `fxDrip`).
- **`setup.ps1` / `setup.sh`:** Men-strip TypeScript types via Node 22 `module.stripTypeScriptTypes` ke `web/toonbase.js`. Bila proyek memiliki `web/cast_extra.js` (atau `web/roman.js` untuk example), otomatis digabung ke `web/toon.js`; bila tidak, `web/toon.js` langsung memakai `web/toonbase.js` bersih.

#### B. `kit/engine/paint.js` (Upgrade HD Library)
- Mengadopsi fungsi inti dari `cartoon-3d-short/src/videos/bridge/paint.ts`:
  - `ctex(key, w, h, draw)` (cached `CanvasTexture`, `anisotropy = 8`, `SRGBColorSpace`), `rep(tex, x, y)` (non-mutating clone), `jit(r, hex, dv, dh, ds)` (HSL per-tile jitter anti-repetisi).
  - Library HD: `planksHD`, `beamHD`, `stoneHD`, `cobbleHD`, `cobbleBoldHD`, `roofHD`, `slateRoofHD`, `grassHD`, `facadeHD`, `rustIronHD`, `wornMetalHD`, `parquetHD`, `wainscotHD`, `marbleHD`, `rottenWoodHD`, `plasterHD`, `dirtHD`, `mossyOverlay`, `waterNear`, `waterFar`, `cloudHD` (`CLOUD_DAY`, `CLOUD_GOLD`, `CLOUD_NIGHT`).
  - Mempertahankan helper lama (`tex`, `radial`, `banner`, `helmetInside`, alias `planks`/`stone`/`grass`/`roof`/`dirt`/`plaster`/`marble`/`rotten`/`mossy`) agar `example/soldier` tetap berjalan tanpa perubahan destruktif.

#### C. `kit/engine/build.js` (Geometry & Culling Helpers)
- `add(geo, mat, x, y, z, parent, opts)`
- `boxGeo(min, max, tile, bottom)` — box axis-aligned untuk static batching.
- `tbox(w, h, d, tile = 2)` — centered `BoxGeometry` dengan UV skala meter per sisi (aman untuk prop berputar & PBR).
- `strut(a, b, radius, mat, parent, tile = 2)` — batang/girder 3D ber-UV skala meter antara dua titik 3D (menara, jembatan, rangka besi).
- `Batch` — menggabungkan geometri statis per material menjadi 1 draw call (menghemat waktu render CPU SwiftShader secara signifikan).
- `sightLines(shots, camAt)` & helper `hitsSightLine(box3, rays)` — menghilangkan bangunan/pohon yang tak sengaja menutupi jalur kamera.

#### D. `kit/engine/motion.js` (Upgrade Toolkit)
- Menambahkan dari `cartoon-3d-short/src/shared/motion.ts`:
  - `deg(d)` (`(d * Math.PI) / 180`),
  - `dist3(a, b)` (jarak akurat untuk `dofAt` focus plane),
  - `lerpDof(a, b, t)` (interpolasi rack-focus halus `{ focus, cInf }`),
  - Guard edge-case: `ramp(f, a, b)` aman bila `b === a`, `spline(pts, u)` aman untuk 0/1/2 titik, `camFromKeys` aman untuk `keys.length <= 1` dan mendukung `k.dur` (default `7` frame).
- **Kontrak Satuan:** `Cam.roll` tetap dalam **derajat** (dikonversi `deg(C.roll)` di `core.js`) agar 100% kompatibel dengan `kit/example/soldier/story.js` dan kebiasaan penulisan `roll: -4` di `cartoon-short-kit`.

---

## 6. Upgrade `render.mjs` (Resolusi 2K & Zero-Copy PBR Route)

Perubahan ringan namun berdampak besar di `kit/tools/render.mjs`:
1. **`SCALE` Environment Variable:**
   - Default `SCALE=1` (`1080×1920`), preview cepat `SCALE=0.5` (`540×960`), final 2K **`SCALE=1.3333333333333333`** (`1440×2560`).
   - Viewport Playwright di-set ke `{ width: Math.round(1080 * scale), height: Math.round(1920 * scale) }` dan URL dibuka dengan `?scale=${scale}`.
2. **Route `/pbr/*` Zero-Copy:**
   - Jika request dimulai dengan `/pbr/`, cek `<web>/pbr/...` lebih dulu; bila tidak ada, layani dari `<KIT_ROOT>/vendor/pbr/...` (dengan guard anti *path traversal*).
3. **Semua Keunggulan Lama Tetap Utuh:** GPU `d3d11` default + SwiftShader auto-fallback, contiguous multi-worker chunking, `POST /_frame` 4-in-flight pipeline, `RESUME=1`, `#nd` & `#e` debug hashes.

---

## 7. Verification & QA Plan (Fase 1)

1. **Verifikasi Kontrak Shader r160:**
   - Buka `kit/example/soldier` (setelah migrasi ke `core.js` + `world.js`) via `render.mjs` → pastikan **0 console/page error WebGL**, shader `twoTone`, `cardShade`, `InkPass`, 2-pass `LensBlur`, `Bloom`, dan `Grade` terkompilasi bersih di GPU `d3d11` maupun fallback SwiftShader.
2. **A/B Visual Check (Mode A, Mode D, Mode B, dan `night`):**
   - Render stills sample pada `SCALE=0.5`, `SCALE=1`, dan `SCALE=1.3333333333333333` (2K):
     - Cek ketebalan garis ink & blur proporsional identik di ketiga skala (`pxScale = H / 1920`).
     - Cek `#e` (ink mask): tidak ada false ink lines pada lantai miring, karakter `NOINK` tidak pernah mendapat kotak outline dunia.
     - Cek `night` mood: tidak ada bocor *golden warm rim* pada karakter, non-ink shadow tetap terbaca.
     - Cek Mode D (permukaan PBR tidak tercoret ink; pohon/prop di belakang PBR teroklusi rapi) dan Mode B (`InkPass` OFF, karakter 2D dan langit tetap tampil, glow HDR memancar).
3. **Verifikasi Asset & CLI:**
   - Jalankan `setup.ps1` ke folder uji sementara → pastikan `toon.js` ter-generate bersih, 0 error Node 22 strip types, dan seluruh 6 pack di `kit/vendor/pbr/` berukuran total **≤ 15 MB**.
   - Uji `python kit/tools/fetch_pbr.py` (penolakan nama tidak valid seperti `../bad` + verifikasi dry/live API Poly Haven).
4. **Regresi Proyek Eksisting:**
   - Pastikan `shorts/eiffel-1925/` dan `shorts/internet-mati-7-hari/` tidak tersentuh dan masih dapat dirender seperti semula.
