# Direction Sheet — Gag Choreography (Write BEFORE Animating)

Use this table for every hero gag or punchline beat before coding `web/story.js`.
Anchor timing directly to spoken words via `const clk = Motion.createWordClock(words)` (`clk.W('word')`, `clk.at('word', -5)`).

- **Gag / Beat:** [Describe the physical action & comic contrast in one line]
- **Word Anchor (`W`):** `clk.W("...")` (frame `___`)
- **Reason in Scene:** [Why the character moves, turns, or reacts — cut any motion without a reason]
- **Loop Note (if opening/closing beat):** [How final frame returns to frame 0 pose & camera]

| Frames / Offset | Who / Camera | Beat Phase | Pose, Face (`expr` / `viseme` / `swapExpr`), FX | Why |
|---|---|---|---|---|
| `W - 26 .. W - 6` | Hero | Setup / Living Hold | Subtle `idleRicks` + eye-dart (`lookDart`) + prop already in motion | Threat or task is readable immediately |
| `W - 5 .. W - 1` | Hero | Anticipation (4–6 f) | Pull back opposite to strike (`bodyCurve`, `squash: +0.15`, `armR` wind-up) | Prepares viewer's eye before the fast hit |
| `W .. W + 2` | Hero + Prop | Fast Action (1–2 f) | Snap strike/reveal (`M.easeOut`), optional `shockwave` or `fxImpactRing` | Speed sells impact & comedy timing |
| `W + 2 .. W + 10` | Hero / Prop | Overshoot & Settle (6–10 f) | `M.back` / `reactPop` wobble + `hatPop` settle | Physical weight & follow-through |
| `W + 6 .. W + 15` | Skeptic | Chain Reaction (+6–9 f) | `swapExpr('neutral', 'shock', t)` (flips inside blink) + recoil | Secondary character sells the punchline |
| `W + 16+` | Camera / Cast | Tag / Complicity | Smooth `pushCam` / `orbitCam` (`0.2–0.4%/f`) + deadpan glance to lens | Keeps motion alive (`check_stills.py --held` OK) |

**Timing Rule:** Slow before → fast during (1–2 f) → overshoot & wobble after → secondary reaction 6–9 f later. Never freeze any character > 12 frames (`check_stills.py --held`).
