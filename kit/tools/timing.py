#!/usr/bin/env python3
"""Word timings & aligned subtitles for a voiceover -> words.json + phrases.json + subtitles.json.

Usage:
  python timing.py <audio> [script.txt|SCRIPT.md] [--out work] [--lang id|en] [--model small] [--prepare]

1. Optional --prepare: converts source audio to 48 kHz mono 24-bit voice.wav, trims silence edges,
   adds clean 0.08 s lead + 0.35 s tail padding, and pads to an exact 30 fps frame boundary.
2. If faster-whisper or openai-whisper is importable, transcribes with word timestamps (passing the
   script as initial_prompt when provided for higher proper-noun accuracy).
3. Otherwise falls back to silence-detected speech segments + syllable DP alignment against the script.
4. Always generates work/subtitles.json via align_words.py (normalizing Indonesian numbers/units and
   fixing Whisper misspellings) while keeping legacy work/words.json array + work/phrases.json intact.
"""
from __future__ import annotations

import argparse
import functools
import json
import os
import re
import subprocess
import sys
import wave
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from align_words import align_words, parse_script_lines

SR = 48000
FPS = 30


def syll(w: str) -> int:
    w = re.sub(r"[^a-z]", "", w.lower())
    if not w:
        return 1
    if w.isdigit():
        return 2
    v = re.findall(r"[aeiouy]+", w)
    n = len(v)
    if w.endswith("e") and n > 1 and not w.endswith("le"):
        n -= 1
    return max(1, n)


def duration(path: str) -> float:
    return float(
        subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
            capture_output=True, text=True, check=True,
        ).stdout
    )


def prepare_voice_wav(src_audio: str, dst_wav: str) -> tuple[str, int, float]:
    """Convert to 48 kHz mono 24-bit WAV, trim edge silence, pad to exact 30 fps frame count."""
    tmp_wav = dst_wav + ".tmp16.wav"
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", src_audio, "-ac", "1", "-ar", str(SR), "-c:a", "pcm_s16le", tmp_wav],
            check=True,
        )
        with wave.open(tmp_wav, "rb") as w:
            raw = w.readframes(w.getnframes())
        x = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)

    nz = np.flatnonzero(np.abs(x) > 0.008)
    i0 = max(0, int(nz[0]) - int(0.02 * SR)) if len(nz) else 0
    i1 = min(len(x), int(nz[-1]) + int(0.04 * SR)) if len(nz) else len(x)
    full = np.concatenate([np.zeros(int(0.08 * SR)), x[i0:i1], np.zeros(int(0.35 * SR))])

    total_frames = int(np.ceil((len(full) / SR) * FPS))
    target_samples = int(round((total_frames / FPS) * SR))
    full = np.pad(full, (0, max(0, target_samples - len(full))))[:target_samples]

    s24 = np.round(np.clip(full, -0.999, 0.999) * 8388607.0).astype("<i4")
    with wave.open(dst_wav, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(3)
        w.setframerate(SR)
        w.writeframes(s24.view(np.uint8).reshape(-1, 4)[:, :3].tobytes())

    dur = round(total_frames / FPS, 3)
    print(f"prepared {dst_wav} ({dur:.3f}s, {total_frames}f @ 48kHz 24-bit)")
    return dst_wav, total_frames, dur


def speech_segments(path: str, db: int = -35, mind: float = 0.12):
    err = subprocess.run(
        ["ffmpeg", "-i", path, "-af", f"silencedetect=n={db}dB:d={mind}", "-f", "null", "-"],
        capture_output=True, text=True,
    ).stderr
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", err)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", err)]
    D = duration(path)
    segs, cur = [], 0.0
    for s, e in zip(starts, ends + [D] * (len(starts) - len(ends))):
        if s - cur > 0.08:
            segs.append([cur, s])
        cur = e
    if D - cur > 0.08:
        segs.append([cur, D])
    return segs, D


def _needs_whisper_retry(words: list[dict], script_text: str | None) -> bool:
    """Detect Whisper hallucination loops / leading skips (e.g. 0-19s dropped on ID small + long prompt)."""
    if not words:
        return True
    if words[0]["s"] > 3.0:
        return True
    if script_text:
        expected = len(script_text.split())
        if expected >= 6 and len(words) < expected * 0.60:
            return True
    return False


def _pick_better_words(first: list[dict], retry: list[dict], script_text: str | None) -> list[dict]:
    if not retry:
        return first
    if not first:
        return retry
    expected = len(script_text.split()) if script_text else 0

    def score(ws: list[dict]) -> float:
        early = 0.25 if ws[0]["s"] <= 3.0 else 0.0
        if expected > 0:
            cov = min(len(ws), expected) / expected
            bloat = max(0.0, (len(ws) - expected * 1.4) / expected) * 0.5
            return cov + early - bloat
        return early + min(1.0, len(ws) / 100.0)

    return retry if score(retry) > score(first) else first


def whisper_words(path: str, model: str = "small", lang: str | None = None, prompt: str | None = None):
    try:
        from faster_whisper import WhisperModel
        m = WhisperModel(model, device="cpu", compute_type="int8")

        def run_fw(use_vad: bool, use_prompt: bool, cond_prev: bool) -> list[dict]:
            kw = {
                "word_timestamps": True,
                "vad_filter": use_vad,
                "condition_on_previous_text": cond_prev,
            }
            if lang:
                kw["language"] = lang
            if use_prompt and prompt:
                kw["initial_prompt"] = prompt
            segs, _ = m.transcribe(path, **kw)
            return [
                {"w": w.word.strip(), "s": round(float(w.start), 3), "e": round(float(w.end), 3)}
                for s in segs for w in (s.words or []) if w.word.strip()
            ]

        words = run_fw(use_vad=False, use_prompt=True, cond_prev=True)
        if _needs_whisper_retry(words, prompt):
            first_s = words[0]["s"] if words else -1.0
            print(
                f"whisper pass 1 suspect (words={len(words)}, first_s={first_s:.2f}s); "
                "retrying with vad_filter=True, condition_on_previous_text=False, no initial_prompt",
                file=sys.stderr,
            )
            try:
                retry = run_fw(use_vad=True, use_prompt=False, cond_prev=False)
            except Exception:
                retry = run_fw(use_vad=False, use_prompt=False, cond_prev=False)
            words = _pick_better_words(words, retry, prompt)
        return words
    except Exception:
        pass
    try:
        import whisper
        m = whisper.load_model(model)

        def run_oai(use_prompt: bool, cond_prev: bool) -> list[dict]:
            kw = {"word_timestamps": True, "condition_on_previous_text": cond_prev}
            if lang:
                kw["language"] = lang
            if use_prompt and prompt:
                kw["initial_prompt"] = prompt
            r = m.transcribe(path, **kw)
            return [
                {"w": w["word"].strip(), "s": round(float(w["start"]), 3), "e": round(float(w["end"]), 3)}
                for s in r["segments"] for w in s.get("words", []) if w.get("word", "").strip()
            ]

        words = run_oai(use_prompt=True, cond_prev=True)
        if _needs_whisper_retry(words, prompt):
            retry = run_oai(use_prompt=False, cond_prev=False)
            words = _pick_better_words(words, retry, prompt)
        return words
    except Exception:
        return None


def dp_align(script: str, segs: list[list[float]]):
    raw = re.findall(r"[^,.;:!?]+[,.;:!?\"”']*", script.replace("\n", " "))
    phrases = [p.strip() for p in raw if p.strip()]
    P, S = len(phrases), len(segs)
    syl = [sum(syll(w) for w in p.split()) for p in phrases]
    tot_syl = max(1, sum(syl))
    tot_dur = max(0.1, sum(e - s for s, e in segs))
    rate = tot_syl / tot_dur
    INF = 1e9

    @functools.lru_cache(None)
    def best(i: int, j: int):
        if i == P and j == S:
            return (0.0, ())
        if i == P or j == S:
            return (INF, ())
        out = (INF, ())
        for k in range(i + 1, min(P, i + 4) + 1):
            for l in range(j + 1, min(S, j + 3) + 1):
                if k - i > 1 and l - j > 1:
                    continue
                d = segs[l - 1][1] - segs[j][0]
                s_ = sum(syl[i:k]) / rate
                cost = (d - s_) ** 2 / max(d, 0.3)
                cost += sum(0.35 for m in range(i, k - 1) if re.search(r"[.!?][\"”']?$", phrases[m]))
                cost += sum(1.5 * (segs[m + 1][0] - segs[m][1]) for m in range(j, l - 1))
                sub = best(k, l)
                if sub[0] + cost < out[0]:
                    out = (sub[0] + cost, ((i, k, j, l),) + sub[1])
        return out

    cost, plan = best(0, 0)
    words, phr = [], []
    for i, k, j, l in plan:
        a, b = segs[j][0], segs[l - 1][1]
        text = " ".join(phrases[i:k])
        ws = text.split()
        sy = [syll(w) for w in ws]
        T = max(1, sum(sy))
        t = a
        phr.append({"text": text, "s": round(a, 3), "e": round(b, 3)})
        for w, s_ in zip(ws, sy):
            d = (b - a) * s_ / T
            words.append({"w": w, "s": round(t, 3), "e": round(t + d, 3)})
            t += d
    return words, phr, cost


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Extract word timings and aligned subtitles from a voiceover.")
    ap.add_argument("audio", help="Input voiceover (.mp3/.wav)")
    ap.add_argument("script", nargs="?", default=None, help="Optional script.txt or SCRIPT.md (or inline text)")
    ap.add_argument("--out", default="work", help="Output directory (default: work)")
    ap.add_argument("--lang", default=None, help="Optional Whisper language code (e.g. id, en)")
    ap.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "small"), help="Whisper model size (default: small)")
    ap.add_argument("--prepare", action="store_true", help="Convert & pad audio into frame-exact 48kHz 24-bit voice.wav")
    ap.add_argument("--voice-out", default="voice.wav", help="Output WAV path for --prepare (default: voice.wav)")
    args = ap.parse_args(argv)

    os.makedirs(args.out, exist_ok=True)
    audio_path = args.audio
    if args.prepare:
        audio_path, _, _ = prepare_voice_wav(args.audio, args.voice_out)

    script_lines: list[str] = []
    script_text: str | None = None
    if args.script:
        if os.path.exists(args.script):
            script_lines = parse_script_lines(args.script)
            script_text = " ".join(script_lines)
        else:
            script_lines = [ln.strip() for ln in args.script.splitlines() if ln.strip()]
            script_text = " ".join(script_lines)

    words = whisper_words(audio_path, model=args.model, lang=args.lang, prompt=script_text)
    segs, D = speech_segments(audio_path)

    if words:
        phr, cur = [], []
        for w in words:
            cur.append(w)
            if re.search(r"[,.;:!?]$", w["w"]):
                phr.append({"text": " ".join(x["w"] for x in cur), "s": cur[0]["s"], "e": cur[-1]["e"]})
                cur = []
        if cur:
            phr.append({"text": " ".join(x["w"] for x in cur), "s": cur[0]["s"], "e": cur[-1]["e"]})
        src = f"whisper ({args.model})"
    elif script_text:
        words, phr, cost = dp_align(script_text, segs)
        src = f"silence-align (cost {cost:.2f})"
    else:
        print("NO_ASR: no whisper available and no script given. Ask the user for the script text (or install faster-whisper).", file=sys.stderr)
        return 2

    frames30 = int(round(D * FPS))
    with open(os.path.join(args.out, "words.json"), "w", encoding="utf-8") as f:
        json.dump(words, f, indent=1, ensure_ascii=False)
    with open(os.path.join(args.out, "phrases.json"), "w", encoding="utf-8") as f:
        json.dump({"duration": D, "frames30": frames30, "source": src, "segments": segs, "phrases": phr}, f, indent=1, ensure_ascii=False)

    # Always emit normalized subtitles.json (align to script when present; else wrap raw words)
    if script_lines:
        subs = align_words(script_lines, words, D)
    else:
        subs = [{"t": w["w"], "s": w["s"], "e": w["e"], "line": 0} for w in words]
    sub_payload = {
        "fps": FPS,
        "frames": frames30,
        "duration": round(D, 3),
        "source": src,
        "script_lines": script_lines,
        "subtitles": subs,
    }
    with open(os.path.join(args.out, "subtitles.json"), "w", encoding="utf-8") as f:
        json.dump(sub_payload, f, indent=2, ensure_ascii=False)

    print(f"source={src} duration={D:.2f}s frames={frames30} words={len(words)} subtitles={len(subs)}")
    for p in phr:
        print(f"{p['s']:6.2f}-{p['e']:6.2f}  f{int(p['s']*FPS):4d}-{int(p['e']*FPS):4d}  {p['text']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
