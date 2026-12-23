#!/usr/bin/env python3
"""Normalize spoken Indonesian/English script lines and align them to word timestamps.

Usage:
  python align_words.py <script_path> <words_json> [--out work/subtitles.json] [--duration <sec>]

Accepts both array-format words.json ([{w, s, e}, ...]) and object-format ({words: [...], duration: ...}).
Supports both plain script.txt and structured SCRIPT.md (with optional # Headings / Facts: bullets).
"""
from __future__ import annotations

import argparse
import difflib
import json
import os
import re
import sys

UNITS = {
    "nol": 0, "satu": 1, "dua": 2, "tiga": 3, "empat": 4,
    "lima": 5, "enam": 6, "tujuh": 7, "delapan": 8, "sembilan": 9,
}
NUM_WORDS = set(UNITS) | {"sepuluh", "sebelas", "belas", "puluh", "seratus", "ratus", "seribu", "ribu"}
COUNTER_NEXT = {
    "bulan", "tahun", "hari", "jam", "menit", "detik", "ekor", "meter",
    "kilometer", "km/jam", "persen", "ribu", "juta", "miliar", "triliun",
}


def _split_punct(word: str):
    m = re.match(r"^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$", word)
    return (m.group(1), m.group(2), m.group(3)) if m else ("", word, "")


def _parse_id_number(words: list[str]) -> int:
    # Colloquial Indonesian spoken years: "sembilan belas dua lima" -> 1925
    if "ratus" not in words and "ribu" not in words and "seratus" not in words and "seribu" not in words:
        split = 1 if len(words) >= 2 and words[0] == "sebelas" else (2 if len(words) >= 3 and words[1] == "belas" else 0)
        if split:
            head = _parse_id_number(words[:split])
            tail_w = words[split:]
            if len(tail_w) == 2 and tail_w[0] in UNITS and tail_w[1] in UNITS:
                return head * 100 + UNITS[tail_w[0]] * 10 + UNITS[tail_w[1]]
            return head * 100 + _parse_id_number(tail_w)
    total = 0
    cur = 0
    for w in words:
        if w in UNITS:
            cur += UNITS[w]
        elif w == "sepuluh":
            cur += 10
        elif w == "sebelas":
            cur += 11
        elif w == "belas":
            total += cur + 10
            cur = 0
        elif w == "puluh":
            total += (cur if cur else 1) * 10
            cur = 0
        elif w == "seratus":
            total += 100
        elif w == "ratus":
            total += (cur if cur else 1) * 100
            cur = 0
        elif w == "seribu":
            total += 1000
        elif w == "ribu":
            total += (cur if cur else 1) * 1000
            cur = 0
    return total + cur


def normalize_script_line(line: str) -> list[str]:
    """Convert spoken Indonesian number & unit phrases into compact display tokens."""
    text = re.sub(r"\bkilometer\s+per\s+jam\b", "km/jam", line, flags=re.IGNORECASE)
    raw = text.split()
    out: list[str] = []
    i = 0
    n = len(raw)
    while i < n:
        pre, core, post = _split_punct(raw[i])
        low = core.lower()
        if low in NUM_WORDS:
            j = i
            run_words = []
            last_post = ""
            while j < n:
                p0, c0, p1 = _split_punct(raw[j])
                if j > i and p0:
                    break
                if c0.lower() not in NUM_WORDS:
                    break
                run_words.append(c0.lower())
                last_post = p1
                j += 1
                if p1:
                    break
            if len(run_words) >= 2 and run_words[-1] == "ribu":
                val = _parse_id_number(run_words[:-1])
                out.append(f"{pre}{val}")
                out.append(f"ribu{last_post}")
            elif len(run_words) == 1 and run_words[0] == "seribu":
                out.append(f"{pre}1.000{last_post}")
            elif len(run_words) >= 2 or run_words[0] in ("sepuluh", "sebelas", "seratus"):
                val = _parse_id_number(run_words)
                out.append(f"{pre}{val}{last_post}")
            else:
                nxt = _split_punct(raw[j])[1].lower() if j < n else ""
                if nxt in COUNTER_NEXT and run_words[0] in UNITS:
                    out.append(f"{pre}{UNITS[run_words[0]]}{last_post}")
                else:
                    out.append(raw[i])
            i = j
            continue
        out.append(raw[i])
        i += 1
    return out


def _norm_key(tok: str) -> str:
    return re.sub(r"[^a-z0-9]", "", tok.lower())


def align_words(script_lines: list[str], raw_words: list[dict], duration: float) -> list[dict]:
    """Align normalized script display tokens onto word-level timestamps with 0 overlap."""
    targets: list[tuple[str, int]] = []
    for li, line in enumerate(script_lines):
        for tok in normalize_script_line(line):
            targets.append((tok, li))

    if not targets:
        return []
    if duration <= 0:
        duration = max((float(w.get("e", 0.0)) for w in raw_words), default=max(0.5, len(targets) * 0.25))
    if not raw_words:
        step = duration / len(targets)
        return [
            {"t": tok, "s": round(i * step, 3), "e": round((i + 1) * step, 3), "line": li}
            for i, (tok, li) in enumerate(targets)
        ]

    t_keys = [_norm_key(tok) for tok, _ in targets]
    r_keys = [_norm_key(w.get("w", w.get("t", ""))) for w in raw_words]
    sm = difflib.SequenceMatcher(None, t_keys, r_keys, autojunk=False)

    aligned: list[dict] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                tok, li = targets[i1 + k]
                rw = raw_words[j1 + k]
                aligned.append({"t": tok, "s": float(rw["s"]), "e": float(rw["e"]), "line": li})
        elif tag == "replace":
            span_s = float(raw_words[j1]["s"])
            span_e = float(raw_words[j2 - 1]["e"])
            if span_e <= span_s:
                span_e = span_s + 0.06 * (i2 - i1)
            weights = [max(1, len(t_keys[k])) for k in range(i1, i2)]
            w_sum = sum(weights)
            cur = span_s
            for idx_w, k in enumerate(range(i1, i2)):
                tok, li = targets[k]
                dt = (span_e - span_s) * (weights[idx_w] / w_sum)
                nxt = span_e if idx_w == len(weights) - 1 else cur + dt
                aligned.append({"t": tok, "s": cur, "e": nxt, "line": li})
                cur = nxt
        elif tag == "delete":
            prev_e = aligned[-1]["e"] if aligned else 0.0
            next_s = float(raw_words[j1]["s"]) if j1 < len(raw_words) else duration
            if next_s <= prev_e:
                next_s = min(duration, prev_e + 0.06 * (i2 - i1))
            step = (next_s - prev_e) / max(1, i2 - i1)
            for idx_w, k in enumerate(range(i1, i2)):
                tok, li = targets[k]
                aligned.append({
                    "t": tok,
                    "s": prev_e + idx_w * step,
                    "e": prev_e + (idx_w + 1) * step,
                    "line": li,
                })

    # Enforce strict monotonic non-overlapping bounds inside [0.0, duration]
    n_tok = len(aligned)
    min_dur = min(0.04, duration / max(1, n_tok))
    for i, item in enumerate(aligned):
        s = max(0.0, float(item["s"]))
        if i > 0 and s < aligned[i - 1]["e"]:
            s = aligned[i - 1]["e"]
        e = max(s + min_dur, float(item["e"]))
        item["s"] = s
        item["e"] = e
    limit = duration
    for i in range(n_tok - 1, -1, -1):
        e = min(aligned[i]["e"], limit)
        s = min(aligned[i]["s"], e - min_dur)
        if s < 0.0:
            s = 0.0
        aligned[i]["s"] = s
        aligned[i]["e"] = e
        limit = s
    for i, item in enumerate(aligned):
        s = round(item["s"], 3)
        if i > 0 and s < aligned[i - 1]["e"]:
            s = aligned[i - 1]["e"]
        e = round(min(duration, max(s + 0.001, item["e"])), 3)
        item["s"] = s
        item["e"] = e
    return aligned


def parse_script_lines(script_path: str) -> list[str]:
    """Extract clean narration lines from plain script.txt OR structured SCRIPT.md."""
    with open(script_path, encoding="utf-8-sig") as f:
        raw_lines = f.read().splitlines()
    has_md_header = any(
        ln.strip().startswith("#") or ln.strip().lower().startswith(("facts:", "sources:"))
        for ln in raw_lines[:10]
    )
    narration: list[str] = []
    skip_meta = False
    for ln in raw_lines:
        s = ln.strip()
        if not s:
            skip_meta = False
            continue
        if has_md_header:
            if s.startswith("#"):
                continue
            if s.lower().startswith(("facts:", "sources:")):
                skip_meta = True
                continue
            if skip_meta or s.startswith("- ") or s.startswith("* "):
                continue
        narration.append(s)
    return narration


def load_raw_words(words_path: str) -> tuple[list[dict], float | None]:
    with open(words_path, encoding="utf-8-sig") as f:
        data = json.load(f)
    if isinstance(data, list):
        dur = None
        phr_path = os.path.join(os.path.dirname(os.path.abspath(words_path)), "phrases.json")
        if os.path.exists(phr_path):
            try:
                phr = json.load(open(phr_path, encoding="utf-8-sig"))
                if isinstance(phr, dict) and phr.get("duration"):
                    dur = float(phr["duration"])
            except Exception:
                pass
        return data, dur
    if isinstance(data, dict):
        return data.get("words", []), (float(data["duration"]) if data.get("duration") else None)
    raise ValueError(f"Unsupported words.json format in {words_path}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Align clean script display tokens to word timestamps -> subtitles.json")
    ap.add_argument("script_path", help="Path to script.txt or SCRIPT.md")
    ap.add_argument("words_json", help="Path to work/words.json")
    ap.add_argument("--out", default=None, help="Output path (default: <words_dir>/subtitles.json)")
    ap.add_argument("--duration", type=float, default=None, help="Override total audio duration in seconds")
    args = ap.parse_args(argv)

    if not os.path.exists(args.script_path):
        print(f"ERROR: missing script file: {args.script_path}", file=sys.stderr)
        return 1
    if not os.path.exists(args.words_json):
        print(f"ERROR: missing words.json: {args.words_json}", file=sys.stderr)
        return 1

    script_lines = parse_script_lines(args.script_path)
    if not script_lines:
        print(f"ERROR: no narration lines parsed from {args.script_path}", file=sys.stderr)
        return 1

    raw_words, inferred_dur = load_raw_words(args.words_json)
    duration = args.duration or inferred_dur or (max((float(w["e"]) for w in raw_words), default=0.0) + 0.1)
    subs = align_words(script_lines, raw_words, duration)

    out_path = args.out or os.path.join(os.path.dirname(os.path.abspath(args.words_json)), "subtitles.json")
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    payload = {
        "fps": 30,
        "frames": int(round(duration * 30)),
        "duration": round(duration, 3),
        "script_lines": script_lines,
        "subtitles": subs,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
    print(f"Aligned {len(raw_words)} raw -> {len(subs)} subtitle tokens ({duration:.3f}s) -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
