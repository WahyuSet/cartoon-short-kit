# Design Spec — Fase 2 (Poin 4–6): 2-Pass Packaging Pipeline, QA & Skill Guardrails, Stereo Audio DSP & Tests

**Tanggal:** 2026-12-22  
**Workspace:** `g:\Project\reacmora\cartoon-short-kit` (`cartoon-short-kit`, Vanilla Three.js + Playwright + Python + ffmpeg)  
**Referensi Sumber:** `G:\Project\cartoon-3d-short` (`src/shared/{channel,subtitleTypes,Subtitles,Watermark,Thumbnail}.*`, `scripts/{align_words,prepare_voice,contact_sheet,short_qa,sbs_sheet}.py`, `scripts/{package-short,render-thumb,make-youtube}.mjs`, `claude-animated-shorts/templates/audio/{dsp,instruments,mix}.py`, `claude-animated-shorts/SKILL.md`, `tests/*`)  
**Cakupan Fase 2:** Poin 4 (2-Pass Packaging: **Subtitle, Watermark, Thumbnail 9:16 + 180×320, Metadata Upload YouTube**), Poin 5 (QA Mendalam, Contact Sheet, & Workflow Guardrails `SKILL.md` termasuk **Pilihan Mode Hybrid PBR vs Original**), Poin 6 (Audio DSP Stereo/Reverb/Ducking + Automated Unit Tests)  
**Prasyarat:** [2026-12-22-phase1-visual-engine-pbr-assets-design.md](./2026-12-22-phase1-visual-engine-pbr-assets-design.md)

---

## 1. Intent & Why

Setelah Fase 1 mengangkat kualitas mesin render 3D ke level produksi 2K + Hybrid PBR, masih ada celah besar antara **output MP4 polos** dan **paket publikasi YouTube Shorts siap upload**:
1. Saat ini `finish.ps1` berhenti di satu file MP4 tanpa **subtitle tersinkron**, **watermark channel**, **thumbnail 9:16**, maupun **paket metadata upload YouTube** (judul, deskripsi, hashtag, tags, pinned comment).
2. `timing.py` menyimpan token Whisper mentah tanpa koreksi terhadap naskah (`SCRIPT.md`), sehingga salah eja STT (mis. `"sayang bara"` alih-alih `"sayembara"`, `"baktruk"` alih-alih `"bak truk"`) atau angka ejaan panjang Indonesia lolos ke subtitle.
3. `sheet.py` (9 baris) tidak memberi nomor frame dan mengurutkan secara alfabetis (rawan salah urut bila tanpa zero-padding); QA di `finish.ps1` hanya cek `freezedetect`/`blackdetect` tanpa deteksi **pop frames**, unplanned white frames, statistik luma/saturasi per shot, maupun audio `silencedetect`.
4. `SKILL.md` masih menuliskan *"Do everything from here without stopping"* (belum ada **Checkpoint A** dan **Checkpoint B**, belum ada **tawaran pilihan Mode Visual Original vs Hybrid PBR** setelah user memilih ide topik, dan belum memuat *Look Targets* terukur & *Readability Traps*).
5. Audio masih **mono** tanpa panning spasial, reverb, atau ducking berbasis timestamp kata; dan repo belum memiliki unit test otomatis.

**Fase 2** melengkapi seluruh alur produksi end-to-end tersebut menggunakan stack yang **sudah ada di repo** (Playwright Chromium + Node 22 + Python 3.11 `numpy`/`PIL`/`scipy` + `ffmpeg`) — **tanpa memasang Remotion atau framework berat tambahan**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Complete 2-Pass Packaging Pipeline (Poin 4 — Zero Remotion):**
   - **Normalisasi & Alignment Subtitle (`align_words.py` + upgrade `timing.py`):** Koreksi token Whisper terhadap `script.txt` / `SCRIPT.md` + peringkasan angka & satuan Indonesia (`1932`, `20 ribu`, `50 km/jam`), tetap mempertahankan fallback silence-DP bila Whisper absen.
   - **Subtitles (2 Gaya) & Watermark Safe-Zone (`package.mjs` + `overlay.html` + `subtitle_chunks.mjs`):** Selalu menjaga master 3D bersih (`out/<slug>_clean.mp4`) di Pass 1, lalu menempelkan subtitle (`active-baris` / `punch-1-3`) & watermark polos halus pada Pass 2 via Playwright + `ffmpeg overlay` dalam hitungan puluhan detik **tanpa re-render 3D**.
   - **Dual-Mode 9:16 Thumbnail (`thumb.mjs` + `thumb.html`):** Mendukung latar `3d-frame` (frame hero 3D) maupun `image` (`thumb_bg.png` / ilustrasi AI), menghasilkan `out/thumbnail.jpg` (1080×1920) + **`out/thumbnail_small.jpg` (180×320)** untuk uji baca 1 detik di HP.
   - **Metadata Upload YouTube (`make-youtube.mjs` + `YOUTUBE.md`):** Validasi otomatis (judul ≤ 100 karakter, 0 em-dash `—`, ≥ 3 hashtag, ≥ 6 search tags, deskripsi faktual, pinned comment) → ekspor siap copy-paste `out/youtube.txt`.
2. **QA, Contact Sheet & `SKILL.md` Guardrails (Poin 5):**
   - Upgrade `kit/tools/sheet.py` (natural numeric sorting + badge kuning-hitam `f<N>`).
   - Tambah `kit/tools/short_qa.py` (QA frame-by-frame 30 fps: pop frames, white/black/freeze, per-shot luma/sat, silences, LRA/True Peak, 2s contact sheets) dan `kit/tools/sbs_sheet.py` (side-by-side comparison).
   - Upgrade `SKILL.md`:
     - **Wajib menawarkan pilihan Mode Visual Original (Mode A) vs Mode Hybrid PBR (Mode D Outdoor / Mode B Indoor)** tepat setelah user memilih topik/ide (atau di Stage 1 Intake).
     - **Mandatory Preview Checkpoints:** Checkpoint A (sebelum full 3D render) & Checkpoint B (sebelum final packaged render).
     - **Measured Look Targets**, **Readability Traps**, dukungan penuh Bahasa Indonesia & Inggris, dan dokumentasi Step Packaging (Subtitle, Watermark, Thumbnail, Metadata YouTube).
3. **Stereo Audio DSP & Automated Unit Tests (Poin 6):**
   - Port modul reusable `kit/tools/dsp.py` & `kit/tools/instruments.py` (stereo `pan`, convolution reverb `make_ir`/`convolve_st`, filter Butterworth, `modal`, `true_peak`, 24-bit stereo WAV).
   - Upgrade `kit/tools/mix.py`: mendukung stem stereo, opsional `--duck work/words.json` (`-3 dB` speech-keyed ducking yang mekar di jeda), `--true-peak` 4× oversampled limiter, `--report work/cues.md`, stem caching helper, sambil tetap **100% backward-compatible** dengan mode flat `-6 dB` gated-RMS lama.
   - Tambahkan suite unit test ringan di `tests/` berbasis `node --test` dan `python -m unittest` (nol framework eksternal).

### Non-Goals
- Tidak melakukan auto-upload via YouTube Data API (OAuth/kuota di luar cakupan).
- Tidak membangun GUI editor interaktif untuk drag-and-drop subtitle/watermark.
- Tidak mewajibkan `scipy` untuk mode dasar `mix.py` (mode dasar tetap berjalan hanya dengan `numpy` + `ffmpeg`; fitur filter/reverb/4× oversampling memanfaatkan `scipy` yang sudah terpasang di environment ini).

### Anti-Goals (Kegagalan Meski Kode Berjalan)
1. **Subtitle / Watermark Tertutup UI YouTube Shorts:** Overlay wajib mematuhi safe zone 1080×1920 (`bottom: 470px`, `paddingRight: 190px`, watermark `top: 210px, left: 56px`).
2. **Placeholder Watermark Terbakar ke Video:** Jika `watermarkText` kosong `""`, `<Watermark>` wajib tidak merender apa pun (tidak pernah menulis `"@yourhandle"` ke MP4 final).
3. **Re-render 3D Hanya untuk Koreksi Subtitle:** Pass 1 (`_clean.mp4`) dan Pass 2 (`_final.mp4`) wajib terpisah mutlak.
4. **Salah Eja STT Lolos ke Layar:** `align_words.py` wajib menjadi tahap baku saat naskah tersedia; timestamp anomali (`e <= s` atau overlap) diperbaiki deterministik.
5. **Subtitle Terkena Blur/Ink WebGL:** Subtitle & watermark dirender di lapisan DOM/HTML 2D terpisah pada Pass 2, bukan di dalam scene WebGL Three.js.
6. **Agen Memilih Mode PBR Tanpa Persetujuan User:** Setelah user memilih topik, agen tidak boleh diam-diam memutuskan Mode A atau Hybrid PBR tanpa menawarkan pilihannya dulu kepada user.

---

## 3. Architecture & File Map (Fase 2)

```text
g:\Project\reacmora\cartoon-short-kit\
  Docs\specs\
    2026-12-22-phase2-packaging-qa-audio-design.md   # Dokumen ini
  SKILL.md                                           # [EDIT] Mode Choice prompt, Checkpoints A & B, Packaging pipeline, Look Targets, Readability Traps, ID/EN
  kit\
    channel.json                                     # [BARU] Default konfigurasi channel (watermark, gaya subtitle, warna aksen, font)
    tools\
      timing.py            # [EDIT] Tambah trim/48kHz 24-bit frame-exact (--prepare), --lang/--model, auto-panggil align_words.py
      align_words.py       # [BARU] Normalisasi angka/satuan ID & sequence alignment naskah -> subtitles[]
      subtitle_chunks.mjs  # [BARU] Pure JS chunker (active-baris & punch-1-3), activeChunkAt, resolveWatermarkText
      overlay.html         # [BARU] Template HTML/CSS untuk Pass 2 Subtitles + Watermark (100% paritas stills & full video)
      package.mjs          # [BARU] Pass 2 packager: --stills preview + full video sparse-state Playwright -> ffmpeg overlay + mix.wav mux
      thumb.html           # [BARU] Template HTML/CSS Thumbnail 9:16 (scrim, badge, 2-line hook)
      thumb.mjs            # [BARU] Dual-mode thumbnail renderer (3d-frame | image) -> thumbnail.jpg + thumbnail_small.jpg
      make-youtube.mjs     # [BARU] Validator YOUTUBE.md & exporter out/youtube.txt (pure Node stdlib)
      sheet.py             # [EDIT] Upgrade ke natural numeric sorting + badge f<N> + gutter rapi (paritas contact_sheet.py)
      short_qa.py          # [BARU] QA frame-by-frame 30fps (pop/white/black/freeze, per-shot stats, silences, LRA, 2s sheets)
      sbs_sheet.py         # [BARU] Side-by-side visual comparison sheet
      dsp.py               # [BARU] Reusable stereo DSP & reverb library (pan, make_ir, convolve_st, lp/hp/bp, modal, true_peak, write_wav)
      instruments.py       # [BARU] Reusable synthesized instrument bank untuk audio.py
      mix.py               # [EDIT] Tambah dukungan stereo, --duck words.json, --true-peak limiter, --report cues.md, stem cache
      finish.ps1           # [EDIT] Output out/<slug>_clean.mp4, panggil short_qa.py, support input resolusi 1080p/2K
      finish.sh            # [EDIT] Paritas penuh dengan finish.ps1
      setup.ps1            # [EDIT] Copy channel.json/meta.json template & tools baru (tanpa bloat)
      setup.sh             # [EDIT] Paritas penuh dengan setup.ps1
  tests\
    test_motion.mjs        # [BARU] Unit test kit/engine/motion.js (Fase 1 + Fase 2 regression)
    test_pbr.mjs           # [BARU] Unit test kit/engine/pbr.js + kontrak PBR_LAYER===NOINK + budget <=15MB
    test_subtitles.mjs     # [BARU] Unit test subtitle_chunks.mjs (active-baris, punch-1-3, silence gaps, watermark)
    test_make_youtube.mjs  # [BARU] Unit test make-youtube.mjs (em-dash ban, <=100 char, tags/hashtags)
    test_align_words.py    # [BARU] Unit test align_words.py (angka ID, split/merge Whisper tokens, 0 overlap)
    test_mix.py            # [BARU] Unit test mix.py (rasio -6dB, stereo, ducking, anti-clipping)
```

---

## 4. Detailed Module Specifications

### 4.1 Poin 4 — Complete 2-Pass Packaging Pipeline (Subtitle, Watermark, Thumbnail, Metadata)

#### A. Safe Zones YouTube Shorts (Basis 1080×1920, Skala Proporsional ke 2K 1440×2560)

| Zona | Koordinat (Basis 1080×1920) | Tujuan |
|---|---|---|
| Top Unsafe | `y: 0..190` | Menghindari status bar HP, tombol back & search Shorts |
| Bottom Unsafe | `y: 1480..1920` | Menghindari handle channel, judul, bar audio, tombol Subscribe |
| Right Unsafe | `x: 910..1080`, `y: 940..1620` | Menghindari kolom Like, Dislike, Comment, Share, Remix |
| **Safe Subtitle Band** | `bottom: 470px`, `paddingLeft: 90px`, `paddingRight: 190px`, `maxWidth: 800px` | Jelas di atas UI bawah & bersih dari ikon kanan |
| **Safe Watermark Band** | `top: 210px, left: 56px` (default `top-left`) atau `top: 205px` tengah (`top-center`) | Teks polos halus (`28px`, `opacity: 0.52`), tanpa pill/badge |
| **Thumbnail Hook Band** | `y: 118..440`, `left/right: 44px` + top dark scrim `38%` | Terbaca utuh dalam 1 detik di ukuran feed `180×320`, tidak menutupi wajah karakter |

#### B. Konfigurasi Terpusat (`kit/channel.json` & `<short>/meta.json`)
- **`kit/channel.json`:**
  ```json
  {
    "watermarkText": "",
    "watermarkPosition": "top-left",
    "watermarkOpacity": 0.52,
    "subtitleStyle": "active-baris",
    "accentColor": "#ffe047",
    "inkColor": "#1f1424",
    "textColor": "#ffffff",
    "fontFamily": "\"Montserrat\", \"Segoe UI Black\", \"Arial Black\", \"Trebuchet MS\", sans-serif"
  }
  ```
- **`<short>/meta.json`** (override per proyek):
  ```json
  {
    "slug": "nama-short",
    "outputName": "Judul_Short",
    "renderMode": "A",
    "scale": 1.3333333333333333,
    "bgMode": "3d-frame",
    "heroFrame": 120,
    "bgImage": null,
    "titleLines": ["BARIS HOOK SATU", "BARIS AKSEN?!"],
    "accentLine": 2,
    "badge": "TAHUN / LOKASI",
    "showSubtitles": true,
    "subtitleStyle": "active-baris",
    "showWatermark": true,
    "watermarkText": null,
    "watermarkPosition": "top-left"
  }
  ```
  *(Jika `watermarkText` pada `meta.json` adalah `null`/tidak diisi, mewarisi `kit/channel.json`. Jika hasil akhirnya kosong `""`, watermark otomatis tidak dirender.)*

#### C. Voice Prep & Subtitle Alignment (`timing.py` + `align_words.py`)
- **`align_words.py`:** Port penuh dari `cartoon-3d-short/scripts/align_words.py` (stdlib Python `difflib`):
  - Normalisasi angka & unit lisan Indonesia (`seribu sembilan ratus dua puluh lima` / `sembilan belas dua lima` → `1925`, `dua puluh ribu` → `20 ribu`, `kilometer per jam` → `km/jam`).
  - Menjajarkan token naskah bersih ke timestamp `faster_whisper`, menggabungkan token terpecah (`sayang` + `bara` → `sayembara`) dan memecah token menempel (`baktruk,` → `bak` + `truk,`) secara proporsional.
  - Menjamin 0 timestamp negatif (`e > s`) dan 0 overlap antar-token.
- **Upgrade `timing.py`:**
  - CLI tetap backward-compatible: `python timing.py voice.mp3 [script.txt] [--out work] [--lang id|en] [--model small] [--prepare]`.
  - Opsi `--prepare`: mengonversi audio eksternal ke `voice.wav` (48 kHz mono 24-bit, trim hening ujung dengan padding bersih `0.08s` awal / `0.35s` akhir, panjang pas kelipatan frame 30 fps) seperti `prepare_voice.py`.
  - Mengumpankan teks naskah sebagai `initial_prompt` ke `faster_whisper` (meningkatkan akurasi kata serapan/nama tokoh), lalu otomatis memanggil `align_words.py` untuk menulis array `subtitles` di `work/words.json` **tanpa mengubah format `words` dan `phrases.json`** (sehingga skrip lama tetap jalan).
  - Jika Whisper tidak tersedia, fallback silence-DP lama tetap bekerja dan tetap menghasilkan struktur `subtitles[]` yang valid.

#### D. Pass 2 Packager Tanpa Remotion (`subtitle_chunks.mjs` + `overlay.html` + `package.mjs`)
- **`subtitle_chunks.mjs`:** Port murni ES module dari `subtitleTypes.ts`:
  - `active-baris`: maks 5 kata / 24 karakter, break di tanda baca akhir kalimat (atau koma jika ≥ 2 kata), font `56px` + stroke `10px`, kata aktif berwarna `#ffe047` + scale pop linear `1.0 → 1.07` selama 3 frame.
  - `punch-1-3`: maks 3 kata / 16 karakter, font `68px` + stroke `12px`, hard-swap.
  - Jeda sunyi `> 0.35s` menghilangkan subtitle bersih.
- **Mekanisme Render Pass 2 Ultra-Cepat (Sparse-State Caching + `ffmpeg` Overlay):**
  - **Mode Stills Preview (`node package.mjs --stills 40,220,580,920`):**
    - Playwright membuka `overlay.html` (viewport `1080×1920`, CSS `zoom`/transform mengikuti skala), menampilkan frame latar (dari `frames/fXXXX.jpg` atau diekstrak dari `out/<slug>_clean.mp4`) + subtitle & watermark pada frame terkait → simpan ke `out/pkg_stills/p_fXXXX.jpg` untuk review **Checkpoint B** (~2–4 detik).
  - **Mode Full Video (`node package.mjs [--style ...] [--watermark ...] [--no-subtitles] [--no-watermark] [--scale ...]`):**
    1. Membaca dimensi `(W, H)` dan `nb_frames` dari `out/<slug>_clean.mp4` via `ffprobe` (otomatis cocok 1080×1920 maupun 2K 1440×2560).
    2. Menghitung state visual overlay untuk setiap frame `0..N-1` (`stateKey = chunkIndex + activeWordIdx + popStep`), lalu mengekstrak **hanya state unik** (~100–550 state unik untuk video 60 detik, jauh lebih kecil dari 1800 frame!).
    3. Playwright merender setiap state unik **satu kali saja** di `overlay.html` dengan latar transparan (`omitBackground: true`) → simpan buffer PNG transparan di RAM/cache Map (`stateKey -> Buffer`).
    4. Menjalankan 1 proses `ffmpeg` dengan input 0 = `out/<slug>_clean.mp4`, input 1 = pipe `image2pipe -vcodec png -framerate 30 -i pipe:0`, input 2 = `mix.wav`, filter `[0:v][1:v]overlay=0:0:shortest=1`, encode `h264_nvenc` (auto-fallback `libx264 -crf 15`), audio `-c:a aac -b:a 256k -movflags +faststart` → `out/<outputName>_final.mp4` (atau `_final_2K.mp4`).
    5. Loop `f = 0..N-1` hanya menuliskan ulang buffer PNG dari Map ke stdin `ffmpeg` (zero re-render DOM untuk frame identik!).
  - **Keunggulan:** Tipografi HTML/CSS 100% identik antara `--stills` dan video final, nol Remotion, nol file temporer besar, durasi packaging 60 detik 2K hanya ~15–35 detik.

#### E. Dual-Mode 9:16 Thumbnail Generator (`thumb.html` + `thumb.mjs`)
- CLI: `node thumb.mjs [--bg path/to/image.png] [--frame 120]` (membaca `meta.json` dan `channel.json`).
- **Mode Latar:**
  - `bgMode: "3d-frame"` (default): memakai `frames/f<heroFrame>.jpg` jika sudah ada, atau mengekstrak frame dari `out/<slug>_clean.mp4` via `ffmpeg`, atau merender 1 frame via `render.mjs`.
  - `bgMode: "image"`: memakai `thumb_bg.png` / path di `meta.json` / `--bg` (mendukung ilustrasi AI dari `image-generator`).
- **Layout `thumb.html`:** Identik dengan `Thumbnail.tsx` — latar `object-fit: cover`, scrim gelap `38%` atas (`rgba(20,12,24,0.74) → 0`), pita `badge` faktual opsional (`AUSTRALIA 1932`, bukan klise "VIRAL"), 2 baris judul all-caps auto-fit (`58px..104px`, `white-space: nowrap`, stroke `12px #1f1424`, baris aksen `#ffe047`).
- **Output:**
  - `out/thumbnail.jpg` (`1080×1920`, JPEG quality 94).
  - `out/thumbnail_small.jpg` (`180×320`, resize `Image.LANCZOS` via Python Pillow / Canvas) untuk uji keterbacaan 1 detik di layar HP.

#### F. Metadata Upload YouTube (`YOUTUBE.md` + `make-youtube.mjs`)
- Port langsung dari `cartoon-3d-short/scripts/make-youtube.mjs` (murni Node `fs`/`path`).
- Struktur `YOUTUBE.md` di folder short:
  - `## Titles`: 3–5 opsi judul (masing-masing `<= 100` karakter): paradoks langsung, fokus angka kontras, pertanyaan singkat.
  - `## Description`: 2–3 paragraf padat berbasis fakta terverifikasi di naskah, bahasa natural, **dilarang mengandung em-dash (`—`)**.
  - `## Hashtags`: minimal 3 hashtag (mis. `#Shorts #SejarahUnik #...`).
  - `## Tags`: minimal 6 frasa pencarian koma-terpisah.
  - `## Pinned Comment`: 1 pertanyaan ringan pemicu diskusi.
- CLI: `node make-youtube.mjs` → validasi ketat (exit non-zero bila ada pelanggaran) dan ekspor teks siap tempel ke `out/youtube.txt`.

---

### 4.2 Poin 5 — QA Tooling, Contact Sheet & `SKILL.md` Guardrails

#### A. `kit/tools/sheet.py` (Upgrade Contact Sheet)
- Mengganti skrip 9 baris lama dengan fitur penuh `contact_sheet.py`:
  - CLI kompatibel mundur: `python sheet.py <dir_or_glob> <out.jpg> [cols]` sekaligus mendukung flag modern `--cols 7 --w 270 --no-labels`.
  - **Natural numeric frame sort** (mengekstrak angka terakhir stem file: `f38` selalu sebelum `f176`).
  - Badge label kuning `#ffe047` di atas kotak hitam `#000000` di pojok kiri atas tiap tile (`f38`, `f176`, dst.) agar user mudah menunjuk nomor frame saat revisi di Checkpoint A.
  - Latar `#18161c`, spasi 4 px, `Image.LANCZOS`, menjaga rasio aspek.

#### B. `kit/tools/short_qa.py` & `kit/tools/sbs_sheet.py`
- **`short_qa.py`:** Port langsung dari `cartoon-3d-short/scripts/short_qa.py` (memakai `numpy`, `PIL`, `ffmpeg`/`ffprobe` yang sudah menjadi syarat kit):
  - Menerima `python short_qa.py <video.mp4> <outdir> [work/shots.json]`.
  - Memeriksa **setiap frame** di 30 fps: `SPECS`, `LOUDNESS` (`I`, `LRA`, `True Peak`), `SILENCES` (`-45 dB`, `>= 0.3s`), `black` (`mean < 0.04`), `unplanned white` (`mean > 0.93` di luar `FLASH_AT`), `frozen spans >= 12f`, **`POPS`** (`diff > 3x local median + 1.0` di luar cut/xfade terencana), statistik median per-shot (`luma mean/std/p2/p98/sat`), dan 2-second labeled contact sheets (`sheet_0000.jpg`).
  - Menulis `report.md` + `perframe.npz`.
  - Terintegrasi otomatis di `finish.ps1` / `finish.sh` (untuk `_clean.mp4` → `out/qa_clean/`) dan `package.mjs` (untuk `_final.mp4` → `out/qa_final/`).
- **`sbs_sheet.py`:** Port langsung dari `cartoon-3d-short/scripts/sbs_sheet.py` untuk perbandingan visual berdampingan (mis. Mode A vs Mode D, atau sebelum vs sesudah perbaikan).

#### C. Pembaruan `SKILL.md` (Alur Kerja Sutradara & Guardrails)
Memperbarui `g:\Project\reacmora\cartoon-short-kit\SKILL.md` dengan aturan baku berikut:
1. **Dukungan Bahasa (ID & EN):** Naskah, alignment (`align_words.py`), subtitle, dan `YOUTUBE.md` mengikuti bahasa permintaan user (Bahasa Indonesia atau Inggris).
2. **Stage 2 → 3 (dan Stage 1 Intake) — Pilihan Mode Visual (WAJIB Ditanyakan ke User):**
   - Tepat setelah user memilih 1 dari 10 ide topik (atau saat user menyerahkan naskah/voiceover di Intake), agen **wajib menanyakan pilihan mode visual** lewat `AskUserQuestion` (atau teks singkat):
     - **Mode Visual Original (Mode A — Toon Inked):** Gaya kartun 3D klasik penuh tekstur *hand-painted* dan garis tinta hitam di seluruh dunia.
     - **Mode Hybrid PBR (Mode D Outdoor / Mode B Indoor):** Permukaan lingkungan besar (jalan, batu, tanah, kayu, bata, logam) memakai tekstur PBR 1K CC0 nyata agar karakter 2D makin menonjol; agen menyertakan rekomendasi spesifik (Mode D untuk outdoor/sejarah/kota, Mode B untuk gua/ruangan/malam berlilin).
   - Sekalian konfirmasi opsi packaging bila belum disebutkan (subtitle `active-baris` vs `punch-1-3` vs tanpa subtitle, watermark channel).
3. **Mandatory Preview Checkpoints (Mengganti *"Do everything without stopping"*):**
   - **Checkpoint A (Sebelum Pass 1 Full 3D Render):** Setelah merender stills contact sheet bernomor (`stills/sheet_a.jpg`) + audio mix (`mix.wav`), **STOP dan tunggu persetujuan user** terhadap framing, pencahayaan, karakter, mode visual, dan audio sebelum menjalankan full render 3D (kecuali user secara eksplisit meminta *skip preview* / unattended).
   - **Checkpoint B (Sebelum Pass 2 Full Packaged Render):** Setelah menghasilkan `out/pkg_stills/`, `out/thumbnail.jpg`, `out/thumbnail_small.jpg`, dan `out/youtube.txt`, **STOP dan tunggu persetujuan user** sebelum merender video final ber-overlay.
4. **Measured Look Targets & Readability Traps:**
   - Menambahkan angka target terukur dari `STYLE_BIBLE.md` (day median luma ~0.57, non-ink p5 ~0.23, world ink 5.1→3.3 px, hold creep 0.15–0.35%/f, 2K export `1440×2560`).
   - Menambahkan daftar **Readability Traps** terverifikasi (tanda/sign wajib unlit agar tidak menjadi abu-biru kena side-sun, ayunan wajib 2 tali ke papan lebar, tidak ada prop `< 2 m` dari lensa, tidak ada semak terpotong di tepi frame menjadi "bola hijau", inner golden rim saja bukan offset copy, ketinggian kamera ~2.5 m saat ada pagar/balkon, tidak ada flat hold ≥ 12 frame).
5. **Step 4.9 — Packaging, Thumbnail & Metadata YouTube:** Mendokumentasikan perintah baku `meta.json`, `YOUTUBE.md`, `node make-youtube.mjs`, `node thumb.mjs`, `node package.mjs --stills ...`, lalu `node package.mjs` + `short_qa.py`.

---

### 4.3 Poin 6 — Stereo Audio DSP & Automated Unit Tests

#### A. Reusable Audio DSP & Instruments (`kit/tools/dsp.py`, `kit/tools/instruments.py`)
- Port langsung dari `cartoon-3d-short/claude-animated-shorts/templates/audio/dsp.py` & `instruments.py` ke `kit/tools/` (memanfaatkan `numpy` + `scipy` yang sudah terverifikasi tersedia di Python 3.11 lokal).
- Memberikan fungsi standar yang bisa langsung di-`import` oleh `audio.py` setiap short:
  - Stereo & spasial: `pan(x, p)`, `st(x)`, `make_ir(dur, rt60, predelay)`, `convolve_st(x, ir)`.
  - Filter & sintesis: Butterworth `lp`, `hp`, `bp`, `colored`, `smooth_noise`, `fades`, `modal`.
  - Pengukuran & I/O: `read_wav`, `write_wav` (24-bit stereo 48 kHz), `integrated` (LUFS), `momentary`, `lra`, `true_peak`.
  - Helper stem cache (`cached(name, fn)` di `_cache/*.npy`) agar tweak 1 SFX tidak perlu merender ulang seluruh musik.

#### B. Upgrade `kit/tools/mix.py` (Backward-Compatible + Stereo/Ducking)
- **Kompatibilitas Penuh CLI Lama:** `python mix.py voice.mp3 music.wav sfx.wav [out.wav]` tetap berjalan persis seperti aturan lama (gated-RMS music -6.02 dB vs voice, SFX -6.02 dB dengan peak cap 0.7× voice peak, nol ducking bila flag tidak dipasang).
- **Upgrade Opsional untuk Kualitas Studio:**
  - **Stereo Preservation:** Otomatis mendeteksi apakah `music.wav` / `sfx.wav` stereo; bila ya, mempertahankan kanal stereo penuh (suara narator ditempatkan di center `L=R`), output `mix_raw.wav` 24-bit stereo 48 kHz.
  - **`--duck <work/words.json>` (opsional):** Mengaktifkan smooth speech-keyed ducking (`--duck-db -3.0`, attack `70 ms`, release `450 ms`, pre `80 ms`, post `120 ms`) berbasis timestamp kata sehingga musik merunduk halus saat narator bicara dan mekar alami saat jeda kalimat.
  - **`--master` / `--lufs -14.0` / `--ceil -1.2` (opsional):** Menerapkan gain linear + **4× oversampled look-ahead true-peak limiter** (via `scipy.signal.resample_poly` + `ndimage.minimum_filter1d`) langsung ke `mix.wav` 24-bit stereo.
  - **`--report work/cues.md` (opsional):** Mencetak tabel loudness terukur (voice, music, SFX, final integrated LUFS, LRA, true peak).

#### C. Automated Unit Test Suite (`tests/`)
Menggunakan bawaan `node --test` (Node 22) dan `python -m unittest` tanpa dependensi test runner eksternal:
1. **`tests/test_motion.mjs`:** Easing curves (`smooth`, `easeOut`, `back` overshoot `> 1`, `anticip` wind-up `< 0`, `spring`), `spline()` 1/2/3+ titik, `camFromKeys()` (`path`, `creep`, `kicks`, satuan derajat), `idle()`, `blinkAt()`, `walk()`, `lerpDof()`, `dist3()`, `deg()`.
2. **`tests/test_pbr.mjs`:** `PBR_LAYER === NOINK === 3`, kelengkapan 6 starter pack `kit/vendor/pbr/<name>/{diff,nor,rough}.jpg` dengan total `<= 15 MB`, `markPbr()`, `applyPbrScene()` mengaktifkan `PBR_LAYER`, dan `pbrMat()` tidak memutasi `.repeat` tekstur sumber.
3. **`tests/test_subtitles.mjs`:** `buildChunks()` untuk `active-baris` dan `punch-1-3`, jeda sunyi `> 0.35s` mengembalikan `null` di `activeChunkAt()`, dan `resolveWatermarkText()` menolak string kosong/spasi.
4. **`tests/test_make_youtube.mjs`:** Menolak em-dash (`—`), menolak judul `> 100` karakter, menolak `< 3` hashtag atau `< 6` tags, dan memverifikasi format keluaran `youtube.txt`.
5. **`tests/test_align_words.py`:** Normalisasi angka & tahun lisan Indonesia (`sembilan belas dua lima` → `1925`, `dua puluh ribu` → `20 ribu`, `kilometer per jam` → `km/jam`), penggabungan token Whisper terpecah, pemecahan token menempel, dan 0 overlap/durasi negatif.
6. **`tests/test_mix.py`:** Akurasi rasio gated-RMS `-6.02 dB`, preservasi kanal stereo (L != R saat input stereo), penurunan level saat `--duck`, dan true-peak `<= -1.0 dBTP`.

---

## 5. Verification & QA Plan (Fase 2)

1. **Automated Test Suite (Seluruhnya Wajib Hijau):**
   - `node --test tests/test_motion.mjs tests/test_pbr.mjs tests/test_subtitles.mjs tests/test_make_youtube.mjs`
   - `python -m unittest tests/test_align_words.py tests/test_mix.py`
2. **End-to-End Packaging Dry-Run (Menggunakan Short Eksisting sebagai Uji Non-Destruktif):**
   - Uji `align_words.py` terhadap `shorts/internet-mati-7-hari/script.txt` + `work/words.json` → verifikasi angka & istilah Indonesia rapi, 0 overlap.
   - Uji `package.mjs --stills` (gaya `active-baris` dan `punch-1-3`) + verifikasi visual bahwa subtitle berada di dalam safe zone (`bottom: 470px`, bebas kolom kanan `190px`) dan watermark halus di `top: 210px, left: 56px` (dan hilang total saat kosong).
   - Uji `thumb.mjs` untuk kedua mode (`3d-frame` & `image`) → verifikasi dimensi `thumbnail.jpg` (`1080×1920`) dan keterbacaan `thumbnail_small.jpg` (`180×320`).
   - Uji `make-youtube.mjs` → verifikasi ekspor `youtube.txt`.
3. **QA & Sheet Check:**
   - Jalankan `python kit/tools/sheet.py` pada folder stills acak → pastikan urutan frame numerik natural dan badge `f<N>` terbaca.
   - Jalankan `python kit/tools/short_qa.py` pada video uji → pastikan `report.md` dan `sheet_0000.jpg` terbentuk lengkap tanpa error.
4. **Audio Stereo & Ducking Check:**
   - Uji `mix.py` dalam mode lama (mono `-6 dB`) dan mode baru (stereo + `--duck` + `--master`) → cek output `ffprobe` (48 kHz stereo) dan `ebur128` (`-14 LUFS`, True Peak `<= -1.0 dBTP`).
5. **Audit `SKILL.md`:**
   - Pastikan alur Intake/Stage 2 → **Tawaran Mode Visual Original vs Hybrid PBR** → Stage 3 → Stage 4 → **Checkpoint A** → Pass 1 Clean 3D → **Checkpoint B** → Pass 2 Packaging + Thumbnail + `youtube.txt` konsisten 100% dengan CLI yang dibangun di Fase 1 dan Fase 2.
