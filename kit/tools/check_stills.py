#!/usr/bin/env python3
"""Anti-cheat still & strip QA checkers for Checkpoint A and short_qa.py:
  1. --ground : CIELAB sunlit vs shadow ground-colour check (catches pink/purple light casts).
  2. --held   : ORB + RANSAC camera-cancelled statue detector (catches >12f frozen characters).

Usage:
  python check_stills.py <folder_or_files...> [--ground] [--held]
      [--box name:x0,y0,x1,y1 ...] [--ground-box x0,y0,x1,y1]
      [--ref ref.png] [--step N] [--max-hold 12] [--allow a-b,...]
"""
from __future__ import annotations

import math
import os
import re
import sys

try:
    import cv2
    import numpy as np
except ImportError:
    cv2 = None
    np = None

WORK_W = 360
DIFF_THR = 14
HELD_FRAC = 0.0025


def _require_cv():
    if cv2 is None or np is None:
        raise RuntimeError("check_stills.py requires numpy and opencv-python")


def read_bgr(path: str):
    _require_cv()
    im = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    if im is None:
        raise FileNotFoundError(f"cannot read image: {path}")
    return im


def verdict_sun(sun_stats: dict) -> str:
    if sun_stats["chroma"] < 4.0:
        return "GREY"
    if sun_stats["b"] < 0.0:
        return "PURPLE CAST"
    if sun_stats["hue"] < 55.0 or sun_stats["hue"] > 300.0:
        return "PINK CAST"
    if sun_stats["hue"] > 105.0:
        return "GREEN CAST"
    return "OK"


def shadow_label(sh_stats: dict) -> str:
    if sh_stats["chroma"] < 3.0:
        return "grey"
    h = sh_stats["hue"]
    if 270.0 <= h <= 345.0:
        return "violet"
    if 200.0 <= h < 270.0:
        return "blue"
    if h < 110.0 or h > 345.0:
        return "warm"
    return "green"


def measure_ground_colour(img_bgr, box=(0.0, 0.62, 1.0, 1.0), ref_stats=None) -> dict:
    """Measure sunlit (top 33% luma) vs shadow (bottom 20% luma) ground CIELAB colour in `box`."""
    _require_cv()
    h, w = img_bgr.shape[:2]
    x0, y0, x1, y1 = box
    crop = img_bgr[max(0, int(y0 * h)):max(1, int(y1 * h)), max(0, int(x0 * w)):max(1, int(x1 * w))]
    if crop.size == 0:
        crop = img_bgr
    small = cv2.resize(crop, (max(8, crop.shape[1] // 2), max(8, crop.shape[0] // 2)), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(small.astype(np.float32) / 255.0, cv2.COLOR_BGR2LAB).reshape(-1, 3)
    rgb = small.reshape(-1, 3)[:, ::-1].astype(np.float32)
    l_ch = lab[:, 0]
    chroma = np.hypot(lab[:, 1], lab[:, 2])

    p90 = float(np.percentile(chroma, 90))
    calm = chroma < p90
    if float(calm.mean()) < 0.5:
        calm = chroma <= p90
    if not calm.any():
        calm = np.ones(len(chroma), dtype=bool)
    hi = calm & (l_ch >= float(np.percentile(l_ch[calm], 67)))
    lo = calm & (l_ch <= float(np.percentile(l_ch[calm], 20)))

    out = {}
    for name, mask in (("sun", hi), ("shadow", lo)):
        a = float(lab[mask, 1].mean())
        b = float(lab[mask, 2].mean())
        out[name] = {
            "rgb": [int(round(v)) for v in rgb[mask].mean(0)],
            "L": float(l_ch[mask].mean()),
            "chroma": math.hypot(a, b),
            "hue": math.degrees(math.atan2(b, a)) % 360.0,
            "a": a,
            "b": b,
        }

    sun = out["sun"]
    sh = out["shadow"]
    if ref_stats is not None:
        rs = ref_stats["sun"]
        dh = abs((sun["hue"] - rs["hue"] + 180.0) % 360.0 - 180.0)
        dc = abs(sun["chroma"] - rs["chroma"])
        if dh <= 12.0 and dc <= 8.0:
            verdict = "OK (matches reference)"
        else:
            verdict = f"OFF REF (hue {sun['hue'] - rs['hue']:+.0f}, chroma {sun['chroma'] - rs['chroma']:+.0f})"
    else:
        verdict = verdict_sun(sun)

    out["verdict"] = verdict
    out["ok"] = verdict.startswith("OK")
    out["shadow_label"] = shadow_label(sh)
    return out


def _prep_gray(img_gray):
    h, w = img_gray.shape[:2]
    th = max(8, int(round(WORK_W * h / max(1, w))))
    resized = cv2.resize(img_gray, (WORK_W, th), interpolation=cv2.INTER_AREA)
    return cv2.GaussianBlur(resized, (0, 0), 1.0)


def _estimate_camera(a, b):
    orb = cv2.ORB_create(1200)
    ka, da = orb.detectAndCompute(a, None)
    kb, db = orb.detectAndCompute(b, None)
    ident = np.float32([[1, 0, 0], [0, 1, 0]])
    if da is None or db is None or len(ka) < 12 or len(kb) < 12:
        return ident
    matches = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(da, db)
    if len(matches) < 12:
        return ident
    pts_a = np.float32([ka[m.queryIdx].pt for m in matches])
    pts_b = np.float32([kb[m.trainIdx].pt for m in matches])
    mat, _ = cv2.estimateAffinePartial2D(pts_a, pts_b, method=cv2.RANSAC, ransacReprojThreshold=1.5)
    return ident if mat is None else mat.astype(np.float32)


def check_held_pose(frames_gray, frame_nums=None, boxes=None, max_hold: int = 12, allow=()) -> dict:
    """Cancel camera motion with ORB+RANSAC and detect statue spans exceeding `max_hold` frames."""
    _require_cv()
    if len(frames_gray) < 2:
        return {"ok": True, "boxes": [], "statues": 0, "frames": list(frame_nums or range(len(frames_gray)))}
    frames = list(frame_nums) if frame_nums is not None else list(range(len(frames_gray)))
    use_boxes = list(boxes) if boxes else [("frame", (0.0, 0.0, 1.0, 1.0))]
    prepped = [_prep_gray(im) for im in frames_gray]
    h, w = prepped[0].shape[:2]
    rows = {name: [] for name, _ in use_boxes}

    kernel = np.ones((2, 2), np.uint8)
    for k in range(len(prepped) - 1):
        mat = _estimate_camera(prepped[k], prepped[k + 1])
        warped = cv2.warpAffine(prepped[k], mat, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        valid = cv2.warpAffine(np.full((h, w), 255, np.uint8), mat, (w, h)) > 250
        diff = (cv2.absdiff(warped, prepped[k + 1]) > DIFF_THR) & valid
        diff = cv2.morphologyEx(diff.astype(np.uint8), cv2.MORPH_OPEN, kernel) > 0
        for name, (x0, y0, x1, y1) in use_boxes:
            patch = diff[max(0, int(y0 * h)):max(1, int(y1 * h)), max(0, int(x0 * w)):max(1, int(x1 * w))]
            rows[name].append(float(patch.mean()) if patch.size else 0.0)

    box_reports = []
    total_statues = 0
    for name, _ in use_boxes:
        vals = rows[name]
        held = [v < HELD_FRAC for v in vals]
        runs = []
        idx = 0
        while idx < len(held):
            if held[idx]:
                j = idx
                while j < len(held) and held[j]:
                    j += 1
                f0, f1 = frames[idx], frames[j]
                allowed = any(f0 >= a0 and f1 <= a1 for a0, a1 in allow)
                if (f1 - f0) > max_hold and not allowed:
                    runs.append((f0, f1))
                idx = j
            else:
                idx += 1
        longest = max(
            [frames[j] - frames[i] for i in range(len(held)) for j in range(i + 1, len(held) + 1) if all(held[i:j])] or [0]
        )
        moving_pct = 100.0 * (1.0 - sum(held) / max(1, len(held)))
        pattern = "".join("_" if flag else "." for flag in held)
        total_statues += len(runs)
        box_reports.append({
            "name": name,
            "pattern": pattern,
            "longest": longest,
            "moving_pct": moving_pct,
            "statues": runs,
            "ok": len(runs) == 0,
        })

    return {
        "ok": total_statues == 0,
        "boxes": box_reports,
        "statues": total_statues,
        "frames": frames,
        "max_hold": max_hold,
    }


def _collect_files(inputs: list[str]) -> list[str]:
    files = []
    for item in inputs:
        if os.path.isdir(item):
            for fn in sorted(os.listdir(item)):
                if fn.lower().endswith((".png", ".jpg", ".jpeg")):
                    files.append(os.path.join(item, fn))
        else:
            files.append(item)
    return files


def _parse_frame_nums(files: list[str], step: int | None) -> list[int]:
    if step is not None and step > 0:
        return [i * step for i in range(len(files))]
    nums = [re.findall(r"(\d+)(?=\.[A-Za-z]+$)", os.path.basename(f)) for f in files]
    if all(nums):
        return [int(n[-1]) for n in nums]
    return list(range(len(files)))


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or "-h" in argv or "--help" in argv:
        print(__doc__)
        return 2

    _require_cv()
    do_ground = False
    do_held = False
    ground_box = (0.0, 0.62, 1.0, 1.0)
    held_boxes = []
    ref_path = None
    step = None
    max_hold = 12
    allow = []
    raw_inputs = []

    i = 0
    while i < len(argv):
        tok = argv[i]
        if tok == "--ground":
            do_ground = True
            i += 1
        elif tok == "--held":
            do_held = True
            i += 1
        elif tok == "--ground-box":
            ground_box = tuple(float(v) for v in argv[i + 1].split(","))
            i += 2
        elif tok == "--box":
            spec = argv[i + 1]
            if ":" in spec:
                name, coords = spec.split(":", 1)
                held_boxes.append((name, tuple(float(v) for v in coords.split(","))))
            else:
                ground_box = tuple(float(v) for v in spec.split(","))
            i += 2
        elif tok == "--ref":
            ref_path = argv[i + 1]
            i += 2
        elif tok == "--step":
            step = int(argv[i + 1])
            i += 2
        elif tok == "--max-hold":
            max_hold = int(argv[i + 1])
            i += 2
        elif tok == "--allow":
            allow = [tuple(int(x) for x in r.split("-")) for r in argv[i + 1].split(",") if "-" in r]
            i += 2
        else:
            raw_inputs.append(tok)
            i += 1

    files = _collect_files(raw_inputs)
    if not files:
        print("No input images found.", file=sys.stderr)
        return 2

    if not do_ground and not do_held:
        do_ground = True
        do_held = len(files) >= 3

    failed = 0

    if do_ground:
        ref_stats = None
        if ref_path:
            ref_stats = measure_ground_colour(read_bgr(ref_path), ground_box)
            s, d = ref_stats["sun"], ref_stats["shadow"]
            print(
                f"reference {os.path.basename(ref_path):24s} sun rgb {str(tuple(s['rgb'])):15s} "
                f"hue {s['hue']:5.1f} chroma {s['chroma']:4.1f}  {ref_stats['verdict']:11s} | "
                f"shadow hue {d['hue']:5.1f} chroma {d['chroma']:4.1f} ({ref_stats['shadow_label']})"
            )
        g_bad = 0
        for fp in files:
            m = measure_ground_colour(read_bgr(fp), ground_box, ref_stats)
            s, d = m["sun"], m["shadow"]
            print(
                f"ours      {os.path.basename(fp)[:24]:24s} sun rgb {str(tuple(s['rgb'])):15s} "
                f"hue {s['hue']:5.1f} chroma {s['chroma']:4.1f}  {m['verdict']:11s} | "
                f"shadow hue {d['hue']:5.1f} chroma {d['chroma']:4.1f} ({m['shadow_label']})"
            )
            if not m["ok"]:
                g_bad += 1
        print("GROUND " + ("OK" if g_bad == 0 else f"FAILS {g_bad} (sunlit ground should be warm sand/gold; only shadows lean violet)"))
        failed += g_bad

    if do_held:
        if len(files) < 3:
            print("HELD POSE skipped (need at least 3 stills in time order)")
        else:
            grays = [cv2.cvtColor(read_bgr(fp), cv2.COLOR_BGR2GRAY) for fp in files]
            fnums = _parse_frame_nums(files, step)
            res = check_held_pose(grays, fnums, held_boxes or None, max_hold=max_hold, allow=allow)
            print(f"{len(files)} stills, frames {fnums[0]}-{fnums[-1]}; max hold {max_hold} f")
            for b in res["boxes"]:
                status = "STATUE " + ", ".join(f"f{a}-f{z}" for a, z in b["statues"]) if b["statues"] else "ok"
                print(
                    f"  {b['name'][:10]:10s} {b['pattern']}  longest hold {b['longest']} f  "
                    f"moving {b['moving_pct']:.0f}%  {status}"
                )
            print(
                "HELD POSE "
                + ("OK" if res["ok"] else f"FAILS {res['statues']} (add character acting; camera shake is cancelled)")
            )
            failed += res["statues"]

    return 1 if failed > 0 else 0


if __name__ == "__main__":
    sys.exit(main())
