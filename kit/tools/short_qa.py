#!/usr/bin/env python3
"""Frame-by-frame QA of a rendered vertical short (every frame at 30 fps):
specs, loudness (I/LRA/Peak), silences, per-frame luma/saturation/CIELAB/motion,
hook motion windows (0.5 s / 1 s), black/unplanned-white/frozen/pop detection,
per-shot colour medians, optional --cam optical-flow smoothness check,
optional --ground CIELAB ground-cast advisory, and 2 s labeled contact sheets.

Usage:
  python short_qa.py <video.mp4> <outdir> [shots.json] [--cam] [--ground] [--freeze "f0-f1,..."]
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw

try:
    import cv2
except ImportError:
    cv2 = None


def _parse_fps(rate_str: str) -> float:
    try:
        if "/" in str(rate_str):
            num, den = str(rate_str).split("/", 1)
            return float(num) / max(1e-6, float(den))
        return float(rate_str)
    except Exception:
        return 30.0


def _compute_cielab_stats(frames_rgb: np.ndarray) -> dict[str, np.ndarray] | None:
    if cv2 is None or len(frames_rgb) == 0:
        return None
    n = len(frames_rgb)
    l50 = np.zeros(n, np.float32)
    l05 = np.zeros(n, np.float32)
    l95 = np.zeros(n, np.float32)
    c90 = np.zeros(n, np.float32)
    scale_l = 100.0 / 255.0
    for i in range(n):
        lab = cv2.cvtColor(frames_rgb[i], cv2.COLOR_RGB2LAB)
        l_ch = lab[:, :, 0].astype(np.float32) * scale_l
        a_ch = lab[:, :, 1].astype(np.float32) - 128.0
        b_ch = lab[:, :, 2].astype(np.float32) - 128.0
        chroma = np.hypot(a_ch, b_ch)
        l05[i], l50[i], l95[i] = np.percentile(l_ch, (5, 50, 95))
        c90[i] = float(np.percentile(chroma, 90))
    return {"L50": l50, "L05": l05, "L95": l95, "C90": c90}


STILL_REF = {"videos": 29, "p10_1s": 5.27, "med_1s": 12.23, "p10_05s": 4.17, "med_05s": 12.04}
STILL_CAP = 30.0


def _check_still_motion(frames_rgb: np.ndarray, fps: float = 30.0, freeze_ranges=()) -> dict:
    """Calibrated 15 fps, 135x240 greyscale motion meter (reference 29-hook thresholds) with hard-cut cap."""
    n = len(frames_rgb)
    if n < 2:
        return {"ok": True, "fails": 0, "cuts": 0, "w1": [], "w05": [], "lines": ["STILL METER skipped (<2 frames)"]}

    target_fps = 15.0
    if fps > target_fps + 0.5:
        count = max(2, int(round(n * target_fps / fps)))
        idxs = [min(n - 1, int(round(k * fps / target_fps))) for k in range(count)]
        # Preserve strictly increasing indices when video is very short.
        idxs = sorted(set(idxs))
        eff_fps = target_fps
    else:
        idxs = list(range(n))
        eff_fps = max(1.0, float(fps))

    tw, th = 135, 240
    grey_frames = np.empty((len(idxs), th, tw), dtype=np.float32)
    for out_i, src_i in enumerate(idxs):
        fr = frames_rgb[src_i]
        g = (
            fr[:, :, 0].astype(np.float32) * 0.299
            + fr[:, :, 1].astype(np.float32) * 0.587
            + fr[:, :, 2].astype(np.float32) * 0.114
        )
        if cv2 is not None:
            grey_frames[out_i] = cv2.resize(g, (tw, th), interpolation=cv2.INTER_AREA)
        else:
            pil_g = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8)).resize((tw, th), Image.BOX)
            grey_frames[out_i] = np.asarray(pil_g, dtype=np.float32)

    raw_d = np.abs(grey_frames[1:] - grey_frames[:-1]).mean(axis=(1, 2))
    cuts = int((raw_d > STILL_CAP).sum())
    d = np.minimum(raw_d, STILL_CAP)

    frz_sec = [(float(a) / max(1.0, fps), float(b) / max(1.0, fps)) for a, b in (freeze_ranges or [])]
    w1_n = max(1, int(round(eff_fps)))
    w05_n = max(1, int(eff_fps // 2))

    def eval_windows(win_n: int, p10: float, med: float):
        entries = []
        low = 0
        for i in range(0, len(d) - win_n + 1, win_n):
            val = float(d[i : i + win_n].mean())
            ta = i / eff_fps
            tb = (i + win_n) / eff_fps
            ex = any(
                ta < e1 and tb > e0 and (min(tb, e1) - max(ta, e0)) >= 0.5 * (tb - ta)
                for e0, e1 in frz_sec
            )
            lim = med if ta < 3.0 else p10
            tag = "" if (val >= lim or ex) else ("<MED" if ta < 3.0 else "LOW")
            if tag:
                low += 1
            entries.append({"t0": ta, "t1": tb, "val": val, "tag": tag, "frozen": ex})
        return entries, low

    w1, bad1 = eval_windows(w1_n, STILL_REF["p10_1s"], STILL_REF["med_1s"])
    w05, bad05 = eval_windows(w05_n, STILL_REF["p10_05s"], STILL_REF["med_05s"])
    bad = bad1 + bad05
    verdict = "PASS" if bad == 0 else f"WARN ({bad} low windows)"
    fmt = lambda arr: " ".join(
        f"{e['t0']:.1f}:{e['val']:.1f}{e['tag']}{'(frz)' if e['frozen'] else ''}" for e in arr
    ) or "none"
    lines = [
        f"STILL METER {verdict} | cuts {cuts} | ref 1s p10={STILL_REF['p10_1s']} med={STILL_REF['med_1s']} | 0.5s p10={STILL_REF['p10_05s']} med={STILL_REF['med_05s']}",
        f"  1 s  : {fmt(w1)}",
        f"  0.5 s: {fmt(w05)}",
    ]
    return {"ok": bad == 0, "fails": bad, "cuts": cuts, "w1": w1, "w05": w05, "lines": lines}


def _check_camera_smoothness(vid: str, shots: list[dict] | None = None) -> list[str]:
    if cv2 is None:
        return ["CAMERA (--cam) skipped (opencv-python not installed)"]
    cap = cv2.VideoCapture(vid)
    ok, fr = cap.read()
    if not ok:
        cap.release()
        return [f"CAMERA (--cam) error: cannot read {vid}"]
    sw = 540
    scale_k = 1080.0 / sw
    shot_cut_idx = {int(s["a"]) - 1 for s in (shots or []) if int(s.get("a", 0)) > 0}

    def to_grey(frame):
        g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        h, w = g.shape
        return cv2.resize(g, (sw, max(1, int(h * sw / w))), interpolation=cv2.INTER_AREA)

    prev = to_grey(fr)
    trans, zoom, cuts = [], [], []
    step_idx = 0
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        cur = to_grey(fr)
        t = (0.0, 0.0)
        z = 0.0
        cut = (step_idx in shot_cut_idx) or (float(np.abs(cur.astype(np.float32) - prev).mean()) > 30.0)
        if not cut:
            pts = cv2.goodFeaturesToTrack(prev, 600, 0.01, 7)
            if pts is not None and len(pts) > 20:
                nx, st, _ = cv2.calcOpticalFlowPyrLK(prev, cur, pts, None, winSize=(21, 21), maxLevel=3)
                m = st.ravel() == 1
                if int(m.sum()) > 20:
                    mat, _ = cv2.estimateAffinePartial2D(pts[m], nx[m], method=cv2.RANSAC, ransacReprojThreshold=1.0)
                    if mat is not None:
                        h = prev.shape[0]
                        c = np.array([sw / 2.0, h / 2.0, 1.0])
                        d = mat @ c - c[:2]
                        t = (float(d[0]) * scale_k, float(d[1]) * scale_k)
                        z = (float(np.hypot(mat[0, 0], mat[1, 0])) - 1.0) * 100.0
        trans.append(t)
        zoom.append(z)
        cuts.append(cut)
        prev = cur
        step_idx += 1
    cap.release()

    if not trans:
        return ["CAMERA (--cam) insufficient frames (<2)"]

    T = np.array(trans, np.float32)
    Z = np.array(zoom, np.float32)
    CUT = np.array(cuts, bool)
    n = len(T)
    speed = np.hypot(T[:, 0], T[:, 1]) + np.abs(Z) / 100.0 * 540.0
    dead = speed < 0.3
    longest, cur_run = 0, 0
    for i in range(n):
        if dead[i] and not CUT[i]:
            cur_run += 1
            if cur_run > longest:
                longest = cur_run
        else:
            cur_run = 0

    shakes = []
    for k in range(1, n - 1):
        if CUT[k] or CUT[k + 1]:
            continue
        v0, v1 = T[k - 1], T[k]
        acc = float(np.hypot(*(v1 - v0)))
        if acc > 4.0 and float(np.dot(v0, v1)) < 0 and min(float(np.hypot(*v0)), float(np.hypot(*v1))) > 1.0:
            shakes.append(k + 1)

    jumps = [k + 1 for k in range(1, n) if abs(float(Z[k] - Z[k - 1])) > 0.9 and not CUT[k] and not CUT[k - 1]]
    # Partition video into cut-bounded shots so each shot gets up to 1 impact zoom accent and isolated move bells.
    cut_bounds = sorted({0, n + 1} | {k + 1 for k in range(n) if CUT[k]})
    shot_spans = [(cut_bounds[i], cut_bounds[i + 1]) for i in range(len(cut_bounds) - 1)]
    zoom_bad = []
    accents_used = []
    sp = speed.copy()
    for fa, fb in shot_spans:
        s_jumps = [k for k in jumps if fa <= k < fb]
        s_accents = [k for k in s_jumps if (k + 1) in s_jumps and (k - 1) not in s_jumps]
        allowed = s_accents[:1]
        accents_used.extend(allowed)
        zoom_bad.extend(k for k in s_jumps if not any(a_ <= k <= a_ + 2 for a_ in allowed))
        for a_ in allowed:
            lo = max(fa, a_ - 2)
            hi = min(min(n - 1, fb - 1), a_ + 1)
            sp[max(fa, a_ - 1) : min(fb, a_ + 2)] = (sp[lo] + sp[hi]) / 2.0

    moves = []
    for fa, fb in shot_spans:
        seg_start = max(0, fa)
        seg_end = min(n, fb - 1 if fb <= n else n)
        if seg_end - seg_start < 8:
            continue
        sub = sp[seg_start:seg_end]
        sm = np.convolve(sub, np.ones(9) / 9.0, mode="same")
        moving = sm > 1.5
        i = 0
        while i < len(sm):
            if moving[i]:
                j = i
                while j + 1 < len(sm) and moving[j + 1]:
                    j += 1
                if j - i >= 8:
                    seg = sm[i : j + 1]
                    top = float(seg.max())
                    peaks = sum(
                        1 for q in range(1, len(seg) - 1)
                        if seg[q] >= seg[q - 1] and seg[q] > seg[q + 1] and seg[q] > 0.6 * top
                    )
                    moves.append((seg_start + i + 1, seg_start + j + 1, peaks))
                i = j + 1
            else:
                i += 1
    multi = [m for m in moves if m[2] > 1]
    still_pct = 100.0 * float((speed < 1.5).mean())
    flags = []
    if shakes:
        flags.append(f"{len(shakes)} shakes")
    if zoom_bad:
        flags.append(f"{len(zoom_bad)} sudden zooms")
    if longest > 13:
        flags.append(f"dead camera {longest}f (>13f)")
    if multi:
        flags.append(f"{len(multi)} multi-peak moves")
    verdict = "PASS" if not flags else "WARN: " + "; ".join(flags)
    return [
        f"CAMERA (--cam) {verdict} | still {still_pct:.0f}% | longest dead {longest}f (max 13) | shakes {len(shakes)} {shakes[:10]} | sudden zooms {len(zoom_bad)} | accents {len(accents_used)}",
        "  cam moves: " + (", ".join(f"f{s}-{e}({p}pk)" for s, e, p in moves[:16]) or "none"),
    ]


def _check_ground_advisory(frames_rgb: np.ndarray, shots: list[dict], n: int) -> list[str]:
    if cv2 is None or len(frames_rgb) == 0:
        return ["GROUND (--ground) skipped (opencv-python not installed)"]
    tools_dir = os.path.dirname(os.path.abspath(__file__))
    if tools_dir not in sys.path:
        sys.path.insert(0, tools_dir)
    from check_stills import measure_ground_colour

    lines = []
    warns = 0
    for s in shots or [{"id": 0, "a": 0, "b": n}]:
        a, b = s["a"], min(s["b"], n)
        if a >= b:
            continue
        mid = (a + b) // 2
        bgr = frames_rgb[mid][:, :, ::-1]
        m = measure_ground_colour(bgr)
        sun, sh = m["sun"], m["shadow"]
        if not m["ok"]:
            warns += 1
        lines.append(
            f"  shot {str(s['id']):>8} f{mid:04d}: sun hue {sun['hue']:5.1f} C {sun['chroma']:4.1f} {m['verdict']} | "
            f"shadow hue {sh['hue']:5.1f} ({m['shadow_label']})"
        )
    verdict = "PASS" if warns == 0 else f"WARN ({warns} shot(s) outside sand/gold 55-105 deg)"
    return [f"GROUND (--ground) {verdict}"] + lines


def main():
    raw_argv = sys.argv[1:]
    args = []
    check_cam = False
    check_ground = False
    freeze_ranges = []
    idx = 0
    while idx < len(raw_argv):
        tok = raw_argv[idx]
        if tok == "--cam":
            check_cam = True
            idx += 1
        elif tok == "--ground":
            check_ground = True
            idx += 1
        elif tok == "--freeze" and idx + 1 < len(raw_argv):
            for span in raw_argv[idx + 1].split(","):
                if "-" in span:
                    a_s, b_s = span.split("-", 1)
                    freeze_ranges.append((int(a_s), int(b_s)))
            idx += 2
        else:
            args.append(tok)
            idx += 1
    if len(args) < 2:
        print('Usage: python short_qa.py <video.mp4> <outdir> [shots.json] [--cam] [--ground] [--freeze "f0-f1,..."]', file=sys.stderr)
        sys.exit(1)

    vid, out = args[0], args[1]
    meta = json.load(open(args[2], encoding="utf-8-sig")) if len(args) > 2 and os.path.exists(args[2]) else {}
    shots = meta.get("shots", []) if isinstance(meta, dict) else meta
    planned = set()
    if isinstance(meta, dict):
        for span in meta.get("freeze", []):
            if isinstance(span, (list, tuple)) and len(span) == 2:
                freeze_ranges.append((int(span[0]), int(span[1])))
        fl = meta.get("flash")
        fl_list = [fl] if (isinstance(fl, list) and fl and isinstance(fl[0], int)) else (fl or [])
        for a, b in meta.get("xfade", []) + meta.get("planned", []) + fl_list:
            planned.update(range(a - 1, b + 1))
    for s in shots:
        planned.update((s["a"] - 1, s["a"]))

    os.makedirs(out, exist_ok=True)
    run = lambda *a: subprocess.run(a, capture_output=True, text=True)
    R = []

    pr = json.loads(
        run(
            "ffprobe", "-v", "error",
            "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration",
            "-of", "json", vid,
        ).stdout
    )
    v = next(s for s in pr["streams"] if s["codec_type"] == "video")
    fps = _parse_fps(v.get("r_frame_rate", "30/1"))
    au = [s for s in pr["streams"] if s["codec_type"] == "audio"]
    R.append(
        f"SPECS {v['width']}x{v['height']} {v['r_frame_rate']} fps, {v.get('nb_frames')} frames, {float(pr['format']['duration']):.3f} s; audio: "
        + (", ".join(f"{s['codec_name']} {s['sample_rate']} Hz {s['channels']}ch" for s in au) if au else "NONE")
    )
    if au:
        e = run("ffmpeg", "-i", vid, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-").stderr
        tail = e[e.rfind("Summary:"):]
        I = [l.strip() for l in tail.splitlines() if l.strip().startswith(("I:", "LRA:", "Peak:"))]
        R.append("LOUDNESS " + " | ".join(I))
        e = run("ffmpeg", "-i", vid, "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-").stderr
        R.append("SILENCES " + ("; ".join(l.split("] ")[-1] for l in e.splitlines() if "silence_" in l) or "none"))

    W, H = 180, 320
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", vid, "-vf", f"scale={W}:{H}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True,
    ).stdout
    F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    n = len(F)
    f32 = F.astype(np.float32) / 255
    luma = f32 @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    mx, mn = f32.max(-1), f32.min(-1)
    sat = np.where(mx > 0.06, (mx - mn) / np.maximum(mx, 1e-6), 0)
    L = luma.reshape(n, -1)
    stats = {
        "mean": L.mean(1),
        "std": L.std(1),
        "p2": np.percentile(L, 2, 1),
        "p98": np.percentile(L, 98, 1),
        "sat": sat.reshape(n, -1).mean(1),
    }
    lab_stats = _compute_cielab_stats(F)
    if lab_stats:
        stats.update(lab_stats)

    diff = np.abs(np.diff(F.astype(np.int16), axis=0)).mean(axis=(1, 2, 3)) if n > 1 else np.zeros(0, np.float32)
    med = np.array([np.median(diff[max(0, i - 8):i + 9]) for i in range(len(diff))]) if len(diff) else np.zeros(0, np.float32)
    pops = [i + 1 for i in range(len(diff)) if diff[i] > 3 * med[i] + 1.0 and (i + 1) not in planned]
    black = [i for i in range(n) if stats["mean"][i] < 0.04]
    white = [i for i in range(n) if stats["mean"][i] > 0.93 and i not in planned]
    frozen, run_start = [], None
    for i in range(len(diff)):
        if diff[i] < 0.02:
            run_start = i if run_start is None else run_start
        else:
            if run_start is not None and i - run_start >= 12:
                frozen.append((run_start, i))
            run_start = None
    if run_start is not None and len(diff) - run_start >= 12:
        frozen.append((run_start, len(diff)))

    R.append(f"FRAMES {n}; black {black[:20]}; unplanned white {white[:20]}; frozen spans >=12f {frozen[:20]}")
    R.append(f"POPS (unplanned frame-diff spikes > 3x local median): {pops[:40]}")
    if len(diff):
        R.append(f"MOTION mean diff {diff.mean():.2f}; frames with diff<0.3 (held): {int((diff < 0.3).sum())} ({(diff < 0.3).mean() * 100:.0f}%)")
        w1 = max(1, int(round(fps)))
        w05 = max(1, int(round(fps * 0.5)))
        hook_end = min(len(diff), w1 * 3)
        wins_1s = [float(diff[i:min(i + w1, hook_end)].mean()) for i in range(0, hook_end, w1)]
        wins_05s = [float(diff[i:min(i + w05, hook_end)].mean()) for i in range(0, hook_end, w05)]
        min05 = min(wins_05s) if wins_05s else 0.0
        warn = " WARN(quiet 0.5s hook window)" if min05 < 0.35 else ""
        R.append(
            "HOOK MOTION (first 3s) 1s=["
            + ", ".join(f"{x:.2f}" for x in wins_1s)
            + "] | 0.5s=["
            + ", ".join(f"{x:.2f}" for x in wins_05s)
            + f"] | min_0.5s={min05:.2f}{warn}"
        )
        R.extend(_check_still_motion(F, fps=fps, freeze_ranges=freeze_ranges)["lines"])

    if lab_stats:
        R.append(
            "CIELAB (medians) "
            f"L50 {np.median(lab_stats['L50']):.1f} | "
            f"L05 {np.median(lab_stats['L05']):.1f} | "
            f"L95 {np.median(lab_stats['L95']):.1f} | "
            f"C90 {np.median(lab_stats['C90']):.1f}"
        )
    else:
        R.append("CIELAB skipped (opencv-python not installed)")

    if check_cam:
        R.extend(_check_camera_smoothness(vid, shots=shots))

    if check_ground:
        R.extend(_check_ground_advisory(F, shots, n))

    if lab_stats:
        R.append("\nPER SHOT  (luma mean / std / p2 / p98 / sat | LAB L50 / C90, medians over the shot)")
    else:
        R.append("\nPER SHOT  (luma mean / std / p2 / p98 / saturation mean, medians over the shot)")
    for s in shots or [{"id": 0, "a": 0, "b": n}]:
        a, b = s["a"], min(s["b"], n)
        if a >= b:
            continue
        base_str = " / ".join(f"{np.median(stats[k][a:b]):.3f}" for k in ("mean", "std", "p2", "p98", "sat"))
        if lab_stats:
            lab_str = f" | L50 {np.median(lab_stats['L50'][a:b]):.1f} / C90 {np.median(lab_stats['C90'][a:b]):.1f}"
        else:
            lab_str = ""
        R.append(f"  shot {str(s['id']):>8} f{a}-{b - 1}: {base_str}{lab_str}")
    np.savez(os.path.join(out, "perframe.npz"), diff=diff, **stats)

    cw, ch = 108, 192
    for k in range(0, n, 60):
        S = Image.new("RGB", (cw * 10, ch * 6), "black")
        d = ImageDraw.Draw(S)
        for j in range(min(60, n - k)):
            x, y = (j % 10) * cw, (j // 10) * ch
            S.paste(Image.fromarray(F[k + j]).resize((cw, ch)), (x, y))
            d.rectangle([x, y, x + 34, y + 12], fill="black")
            d.text((x + 2, y + 1), str(k + j), fill="yellow")
        S.save(os.path.join(out, f"sheet_{k:04d}.jpg"), quality=85)

    report_path = os.path.join(out, "report.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(R) + "\n")
    print("\n".join(R))


if __name__ == "__main__":
    main()
