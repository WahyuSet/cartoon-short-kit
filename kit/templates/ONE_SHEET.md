# One Sheet: [Short Title]

- **Story in one line:** [Hero] has to [do absurd physical action] or [consequence].
- **Hook line (present tense, frame 0 mid-action):** "He / Pria ini [verb] ..."
- **Cast:** Protagonist `[name]` + Skeptic `[name]`
- **Render Mode & Light Style:** `RENDER_MODE = 'A' | 'D' | 'B'` · `LIGHT_STYLE = 'bright' | 'painterly'`
- **Length:** `[20-60]` s · **Words:** `[N]` · **Timing source:** `work/words.json` (`Motion.createWordClock`)

| # | Words (from – to) | Zone / Place | What we see (one clear focus) | Gag / beat on word (`clk.W`) | Camera (one bell + angle reason) | Who reacts (+frames) |
|---|---|---|---|---|---|---|
| 1 | "He ..." – "..." | | Frame 0 already mid-action: | `"[word]"` | `gaussianBell` wide → close (`15%→45%` figure); high/eye angle reason | |
| 2 | | | | | | |
| 3 | | | | | | |
| ... | | | | | | |
| N | | | | (Optional loop: final frame matches f0) | Smooth pull-back reveal on key noun | |

**Rules:**
- Anchor every gag and camera reveal to spoken words in `work/words.json` (`clk.W('word')`), never hardcoded seconds.
- One speed bell per camera move (`Motion.gaussianBell` + `Motion.sampleBell`), never frozen > 13 f, zero camera shake (max one 1-frame `Motion.zoomAccent` on a real impact).
- Write a 1-line reason for every angle choice (`high` = show situation in place, `low` = physical feat/threat, `eye` = reaction).
