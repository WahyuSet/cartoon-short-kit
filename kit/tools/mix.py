#!/usr/bin/env python3
"""Gated-RMS stereo-aware mixer with optional speech-keyed ducking and 4x oversampled true-peak mastering.

Usage:
  python mix.py <voice> <music.wav> <sfx.wav> [out.wav]
                [--duck work/words.json] [--duck-db -3.0]
                [--master] [--lufs -14.0] [--ceil -1.2]
                [--report work/cues.md] [--mono]

Default (legacy-compatible):
  - Music gated RMS = 50% of voice gated RMS (-6.02 dB).
  - SFX gated RMS = 50% of voice gated RMS, with peaks capped at 0.7x voice peak.
  - Preserves stereo imaging (24-bit stereo 48 kHz) whenever music or sfx is stereo.
  - Zero ducking or compression unless --duck / --master are passed.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import wave
import numpy as np

SR = 48000
TARGET_RATIO = 0.5  # -6.02 dB
SFX_PEAK_CAP = 0.7


def probe_channels(path: str) -> int:
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", path],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        return max(1, int(out))
    except Exception:
        return 1


def load_audio(path: str, channels: int = 1, n_samples: int | None = None) -> np.ndarray:
    """Load audio via ffmpeg as float64 shaped (channels, N)."""
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True, check=True,
    ).stdout
    data = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    if channels > 1:
        n_read = len(data) // channels
        arr = data[: n_read * channels].reshape(n_read, channels).T.copy()
    else:
        arr = data.reshape(1, -1).copy()
    if n_samples is not None:
        out = np.zeros((channels, n_samples), dtype=np.float64)
        k = min(n_samples, arr.shape[1])
        out[:, :k] = arr[:, :k]
        return out
    return arr


def gated_rms(x: np.ndarray, frame_ms: int = 50, rel_gate: float = 0.1) -> float:
    mono = x.mean(axis=0) if x.ndim == 2 else x
    hop = max(1, int(SR * frame_ms / 1000))
    n_frames = len(mono) // hop
    if n_frames == 0:
        return float(np.sqrt(np.mean(mono * mono))) if len(mono) else 0.0
    frames = mono[: n_frames * hop].reshape(n_frames, hop)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    peak_rms = float(np.max(rms)) if len(rms) else 0.0
    if peak_rms <= 1e-9:
        return 0.0
    active = rms[rms >= peak_rms * rel_gate]
    if len(active) == 0:
        return float(np.sqrt(np.mean(rms * rms)))
    return float(np.sqrt(np.mean(active * active)))


def db(ratio: float) -> float:
    return 20.0 * float(np.log10(max(ratio, 1e-12)))


def load_speech_spans(words_path: str, merge: float = 0.3) -> list[list[float]]:
    with open(words_path, encoding="utf-8-sig") as f:
        data = json.load(f)
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        items = data.get("words") or data.get("subtitles") or []
    else:
        items = []
    spans: list[list[float]] = []
    for w in items:
        s, e = float(w["s"]), float(w["e"])
        if spans and s - spans[-1][1] < merge:
            spans[-1][1] = max(spans[-1][1], e)
        else:
            spans.append([s, e])
    return spans


def duck_envelope(
    n_samples: int,
    spans: list[list[float]],
    depth_db: float = -3.0,
    pre: float = 0.08,
    post: float = 0.12,
    att: float = 0.07,
    rel: float = 0.45,
) -> np.ndarray:
    """Smooth speech-keyed linear gain multiplier dipping by depth_db during speech spans."""
    dur = n_samples / SR
    ctrl = 1000
    nc = int(dur * ctrl) + 2
    va = np.zeros(nc, dtype=np.float64)
    for s, e in spans:
        a = max(0, int((s - pre) * ctrl))
        b = min(nc, int((e + post) * ctrl))
        if b > a:
            va[a:b] = 1.0
    ka = 1.0 - np.exp(-1.0 / max(1e-4, att * ctrl))
    kr = 1.0 - np.exp(-1.0 / max(1e-4, rel * ctrl))
    env = np.zeros(nc, dtype=np.float64)
    e = 0.0
    for i in range(nc):
        tgt = va[i]
        e += (tgt - e) * (ka if tgt > e else kr)
        env[i] = e
    db_curve = np.interp(np.arange(n_samples) / SR, np.arange(nc) / ctrl, depth_db * env)
    return 10.0 ** (db_curve / 20.0)


def true_peak_limiter(x: np.ndarray, ceil_db: float = -1.2, look: float = 0.003, rel: float = 0.08) -> np.ndarray:
    """4x-oversampled look-ahead true-peak limiter (requires scipy)."""
    from scipy import ndimage, signal

    if x.ndim == 1:
        x = x[None, :]
    c = 10.0 ** (ceil_db / 20.0)
    n = x.shape[1]
    up = np.abs(signal.resample_poly(x, 4, 1, axis=-1)).max(0)
    pk = np.pad(up, (0, max(0, 4 * n - len(up))))[: 4 * n].reshape(n, 4).max(1)
    gr = np.minimum(1.0, c / np.maximum(pk, 1e-12))
    la = max(1, int(round(look * SR)))
    g1 = ndimage.minimum_filter1d(gr, 2 * la + 1, mode="nearest")
    g2 = g1.copy()
    idx = np.flatnonzero(g1 < 1.0)
    if len(idx):
        kr = 1.0 - np.exp(-1.0 / (rel * SR))
        gap = int(round(rel * 8 * SR))
        brk = np.flatnonzero(np.diff(idx) > gap)
        starts = np.concatenate([[idx[0]], idx[brk + 1]])
        ends = np.concatenate([idx[brk], [idx[-1]]])
        for a, b_ in zip(starts, ends):
            e_idx = min(n, int(b_) + gap)
            seg = g1[a:e_idx]
            out = np.empty(len(seg), dtype=np.float64)
            g = 1.0
            for k in range(len(seg)):
                g = min(seg[k], g + (1.0 - g) * kr)
                out[k] = g
            g2[a:e_idx] = out
    g3 = np.minimum(ndimage.uniform_filter1d(g2, 2 * la + 1, mode="nearest"), 1.0)
    return x * g3[None, :]


def write_pcm(path: str, x: np.ndarray, bits: int = 24):
    """Write (ch, N) float64 audio to 16-bit or 24-bit 48 kHz WAV."""
    if x.ndim == 1:
        x = x[None, :]
    ch, n = x.shape
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    if bits == 24:
        q = np.clip(np.round(x.T * 8388607.0), -8388608, 8388607).astype("<i4")
        data = np.ascontiguousarray(q).view(np.uint8).reshape(n, ch, 4)[:, :, :3].tobytes()
        sw = 3
    else:
        q = np.clip(np.round(x.T * 32767.0), -32768, 32767).astype("<i2")
        data = np.ascontiguousarray(q).tobytes()
        sw = 2
    with wave.open(path, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(sw)
        w.setframerate(SR)
        w.writeframes(data)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Gated-RMS stereo-aware audio mixer with optional ducking and mastering.")
    ap.add_argument("voice", help="Voiceover audio (.mp3/.wav)")
    ap.add_argument("music", help="Music stem (.wav)")
    ap.add_argument("sfx", help="SFX stem (.wav)")
    ap.add_argument("out", nargs="?", default=None, help="Output WAV path (default: mix.wav with --master else mix_raw.wav)")
    ap.add_argument("--duck", default=None, help="Path to work/words.json or subtitles.json for speech-keyed music ducking")
    ap.add_argument("--duck-db", type=float, default=-3.0, help="Music duck depth in dB during speech (default: -3.0)")
    ap.add_argument("--master", action="store_true", help="Apply linear LUFS gain + 4x oversampled true-peak limiter")
    ap.add_argument("--lufs", type=float, default=-14.0, help="Target integrated LUFS for --master (default: -14.0)")
    ap.add_argument("--ceil", type=float, default=-1.2, help="True-peak ceiling in dBTP for --master (default: -1.2)")
    ap.add_argument("--report", default=None, help="Write loudness report markdown (e.g. work/cues.md)")
    ap.add_argument("--mono", action="store_true", help="Force legacy 16-bit mono output")
    args = ap.parse_args(argv)

    out_path = args.out or ("mix.wav" if args.master else "mix_raw.wav")
    voice_1 = load_audio(args.voice, 1)
    n = voice_1.shape[1]
    if n == 0:
        print("Empty voice track.", file=sys.stderr)
        return 1

    m_ch = probe_channels(args.music)
    s_ch = probe_channels(args.sfx)
    is_stereo = (not args.mono) and (m_ch >= 2 or s_ch >= 2 or args.master)
    out_ch = 2 if is_stereo else 1

    voice = np.vstack([voice_1[0], voice_1[0]]) if is_stereo else voice_1
    music = load_audio(args.music, out_ch, n)
    sfx = load_audio(args.sfx, out_ch, n)

    v_rms = gated_rms(voice)
    v_peak = float(np.max(np.abs(voice)))
    m_rms = gated_rms(music)
    s_rms = gated_rms(sfx)
    s_peak = float(np.max(np.abs(sfx)))

    m_gain = (TARGET_RATIO * v_rms / m_rms) if m_rms > 1e-9 else 0.0
    s_gain = (TARGET_RATIO * v_rms / s_rms) if s_rms > 1e-9 else 0.0
    if s_peak * s_gain > SFX_PEAK_CAP * v_peak and s_peak > 1e-9:
        s_gain = (SFX_PEAK_CAP * v_peak) / s_peak

    music_s = music * m_gain
    if args.duck:
        spans = load_speech_spans(args.duck)
        duck_curve = duck_envelope(n, spans, depth_db=args.duck_db)
        music_s = music_s * duck_curve[None, :]
    sfx_s = sfx * s_gain
    mix = voice + music_s + sfx_s

    extra_lines = []
    if args.master:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import dsp

        cur_lufs = dsp.integrated(mix)
        master_gain_db = (args.lufs - cur_lufs) if np.isfinite(cur_lufs) else 0.0
        mix = mix * (10.0 ** (master_gain_db / 20.0))
        mix = true_peak_limiter(mix, ceil_db=args.ceil)
        fin_lufs = dsp.integrated(mix)
        fin_lra = dsp.lra(mix)
        fin_tp = dsp.true_peak(mix)
        write_pcm(out_path, mix, bits=24)
        extra_lines.append(
            f"master={master_gain_db:+.2f}dB -> integrated={fin_lufs:.2f} LUFS | LRA={fin_lra:.2f} LU | true_peak={fin_tp:.2f} dBTP"
        )
    else:
        mix_peak = float(np.max(np.abs(mix)))
        headroom_gain = (0.98 / mix_peak) if mix_peak > 0.98 else 1.0
        mix *= headroom_gain
        write_pcm(out_path, mix, bits=24 if is_stereo else 16)
        extra_lines.append(f"headroom_gain={db(headroom_gain):+.2f}dB")

    m_final_rms = gated_rms(music_s)
    s_final_rms = gated_rms(sfx_s)
    s_final_peak = float(np.max(np.abs(sfx_s)))
    lines = [
        f"out={out_path} ch={out_ch} dur={n / SR:.2f}s " + " ".join(extra_lines),
        f"voice rms={db(v_rms):.1f}dBFS peak={db(v_peak):.1f}dBFS",
        f"music vs voice={db(m_final_rms / max(v_rms, 1e-9)):+.2f}dB (target -6.02dB{f', duck {args.duck_db:+.1f}dB' if args.duck else ''})",
        f"sfx   vs voice={db(s_final_rms / max(v_rms, 1e-9)):+.2f}dB peak/voice_peak={s_final_peak / max(v_peak, 1e-9):.2f}x (cap {SFX_PEAK_CAP:.2f}x)",
    ]
    for ln in lines:
        print(ln)

    if args.report:
        os.makedirs(os.path.dirname(os.path.abspath(args.report)), exist_ok=True)
        with open(args.report, "w", encoding="utf-8") as f:
            f.write("# Audio Mix Report\n\n" + "\n".join(f"- {ln}" for ln in lines) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
