# Shared SFX Sample Library (Zero-Copy)

Drop CC0 / royalty-free `.wav` (or `.mp3`/`.ogg`/`.flac`) Foley and cartoon SFX files here, e.g.:
- `pop.wav`, `ding.wav`, `click.wav`, `whoosh.wav`, `thud.wav`, `coin.wav`, `boing.wav`, `sparkle.wav`

`kit/tools/dsp.py` resolves sample names automatically via `.kitroot` with zero file duplication per short:
1. Project-local override: `<short>/sfx/<name>.wav`
2. Shared kit library: `kit/vendor/sfx/<name>.wav`

## Usage in `audio.py`
```python
import dsp

sfx = np.zeros((2, dsp.ns(DUR)))
dsp.place_sfx(sfx, "pop", 1.25, gain=0.8, pitch=1.05)
dsp.place_sfx(sfx, "whoosh", 3.90, gain_db=-2.0, pan_pos=0.25)
```

`dsp.load_sfx()` automatically resamples any sample rate to 48 kHz stereo and caches disk reads across repeated hits.
Keep files short and clean (CC0 / Pixabay / Freesound CC0); record attributions below when adding third-party packs.
