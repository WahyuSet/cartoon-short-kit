# Pre-Delivery Quality Gate (`cartoon-short-kit`)

Verify every row with objective evidence (command output, metric, or crop) before Checkpoint A / final delivery. Any failed row blocks delivery until fixed.

| # | Category | Criterion | Proof / Command | Evidence |
|---|---|---|---|---|
| 1 | **Geometry, Framing & Audit** | 0 actor/prop collisions, 0 arm reach overflows, 0 sunken feet, heads inside 9:16 frame & clear of subtitle safe zone (`ndc.y > -0.48`, `|ndc.x| <= 0.84`) | `render.mjs` audit output (`AUDIT OK`) | |
| 2 | **Characters & Lip-Sync** | 9-viseme mouth (`visemeAt`) synced on micro-dialogue; `swapExpr` blinks hide expression switches; plum outlines clean | Stills strip + close-up crop | |
| 3 | **Anti-Statue Acting** | No on-screen character frozen > 12 f (after camera cancellation); main gags have anticipation → hit → settle | `python check_stills.py stills/a --held` (`OK`) | |
| 4 | **Camera Smoothness & Intent** | 0 shakes (use 1-frame `zoomAccent` max 1/shot instead of shake), 0 sudden jumps, longest dead camera ≤ 13 f, 1 speed bell per shot (`gaussianBell`); 1-line reason per camera angle (`high`/`low`/`eye`) | `render.mjs` `CAM AUDIT OK` + `short_qa.py --cam` (`PASS`) | |
| 5 | **Ground & Painterly Light** | Sunlit ground hue 55–105° (no pink/purple cast), cool violet shadows, CIELAB day `L50 ~48–60`, `C90 ~45–68`, warm 3-layer lamps pop at night | `python check_stills.py stills/a --ground` + `short_qa.py --ground` | |
| 6 | **Hook Motion & Loop** | Frame 0 already mid-action; `STILL METER PASS` (first 3 s `1s >= 12.23`, `0.5s >= 12.04`; rest `>= 5.27 / 4.17`); if looping short, final frame matches frame 0 cleanly | `out/qa_clean/report.md` + `f0000` vs `f_last` pair | |
| 7 | **Zero Glitches** | 0 black frames, 0 unplanned white frames, 0 frozen spans ≥ 12 f, 0 unplanned pops, 0 WebGL/console errors | `out/qa_clean/report.md` | |
| 8 | **Audio Mix** | Clean loudness (`-14 LUFS`, `≤ -1.2 dBTP` with `--master`), music −6 dB below voice, speech ducking clean, zero dead silence gaps | `work/cues.md` + `out/qa_clean/report.md` | |
| 9 | **Packaging & Thumb** | Subtitles clear Shorts bottom 440 px & right 170 px UI; watermark clean; thumbnail readable in <1 s at `180×320` (`0 THUMB WARN`) | `out/pkg_stills/pkg_sheet.jpg` + `out/thumbnail_small.jpg` | |
| 10 | **Notes Log** | Every numbered item in `work/NOTES.md` re-verified with zero regressions | `work/NOTES.md` review | |
