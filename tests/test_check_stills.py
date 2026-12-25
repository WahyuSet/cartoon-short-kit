import os
import sys
import tempfile
import numpy as np
import cv2

TOOLS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "kit", "tools"))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

import check_stills
import short_qa


def _make_ground_img(sun_bgr, shadow_bgr, h=320, w=180):
    img = np.zeros((h, w, 3), dtype=np.uint8)
    # Sky top 60%
    img[: int(h * 0.6), :] = (230, 165, 95)
    # Sunlit ground + shadow patch in bottom 38%
    img[int(h * 0.6) :, :] = sun_bgr
    img[int(h * 0.78) : int(h * 0.94), int(w * 0.15) : int(w * 0.65)] = shadow_bgr
    return img


def test_ground_colour_detects_ok_pink_purple_grey_and_ref():
    # Warm golden sand sunlit (RGB ~215, 185, 115 -> BGR 115, 185, 215) + cool violet shadow (RGB ~110, 95, 145 -> BGR 145, 95, 110)
    ok_img = _make_ground_img((115, 185, 215), (145, 95, 110))
    m_ok = check_stills.measure_ground_colour(ok_img)
    assert m_ok["ok"] is True
    assert m_ok["verdict"] == "OK"
    assert m_ok["shadow_label"] == "violet"

    # Pink cast sunlit ground (RGB ~225, 155, 165 -> BGR 165, 155, 225)
    pink_img = _make_ground_img((165, 155, 225), (140, 100, 110))
    m_pink = check_stills.measure_ground_colour(pink_img)
    assert m_pink["ok"] is False
    assert m_pink["verdict"] == "PINK CAST"

    # Purple cast sunlit ground (RGB ~175, 140, 215 -> BGR 215, 140, 175)
    purple_img = _make_ground_img((215, 140, 175), (145, 95, 110))
    m_purple = check_stills.measure_ground_colour(purple_img)
    assert m_purple["ok"] is False
    assert m_purple["verdict"] == "PURPLE CAST"

    # Neutral flat grey sunlit ground
    grey_img = _make_ground_img((165, 165, 165), (90, 90, 90))
    m_grey = check_stills.measure_ground_colour(grey_img)
    assert m_grey["ok"] is False
    assert m_grey["verdict"] == "GREY"

    # Reference comparison allows intentionally rosy floor matching ref, flags off-ref
    m_ref_match = check_stills.measure_ground_colour(pink_img, ref_stats=m_pink)
    assert m_ref_match["ok"] is True
    m_ref_off = check_stills.measure_ground_colour(ok_img, ref_stats=m_pink)
    assert m_ref_off["ok"] is False


def _make_panning_strip(acting: bool):
    rng = np.random.default_rng(42)
    # Smooth geometric scenery (bricks, stones, circles) so ORB tracks camera pan cleanly without 1px white-noise aliasing
    canvas_h, canvas_w = 720, 540
    bg = np.full((canvas_h, canvas_w), 155, dtype=np.uint8)
    for _ in range(110):
        x, y = int(rng.integers(24, canvas_w - 24)), int(rng.integers(24, canvas_h - 24))
        r = int(rng.integers(10, 28))
        col = int(rng.integers(40, 230))
        cv2.circle(bg, (x, y), r, col, -1)
        cv2.rectangle(bg, (x - r, y - r // 2), (x + r, y + r // 2), 255 - col, 2)

    frames = []
    fnums = [i * 3 for i in range(8)]  # 0, 3, 6, ..., 21 (21f span > 12f max_hold)
    w, h = 360, 640
    for idx in range(len(fnums)):
        ox = 40 + idx * 5
        oy = 20 + idx * 2
        frame = bg[oy : oy + h, ox : ox + w].copy()
        # Character anchored at world coords (240, 360) -> moves opposite to camera pan
        cx = 240 - ox
        cy = 360 - oy
        cv2.circle(frame, (cx, cy - 36), 28, 245, -1)
        cv2.circle(frame, (cx, cy - 36), 28, 15, 3)
        cv2.rectangle(frame, (cx - 22, cy - 8), (cx + 22, cy + 64), 180, -1)
        if acting:
            ang = idx * 0.85
            ax = int(cx + 56 * np.cos(ang))
            ay = int(cy + 12 - 46 * np.sin(ang))
            cv2.line(frame, (cx + 20, cy + 6), (ax, ay), 10, 7)
            cv2.circle(frame, (ax, ay), 11, 250, -1)
        frames.append(frame)
    return frames, fnums


def test_held_pose_cancels_camera_pan_and_flags_statue_vs_acting():
    statue_frames, fnums = _make_panning_strip(acting=False)
    res_statue = check_stills.check_held_pose(statue_frames, fnums, max_hold=12)
    assert res_statue["ok"] is False
    assert res_statue["statues"] >= 1

    # Allowing the span suppresses statue failure
    res_allowed = check_stills.check_held_pose(statue_frames, fnums, max_hold=12, allow=[(0, 21)])
    assert res_allowed["ok"] is True

    # Acting character on identical panning background passes
    acting_frames, fnums = _make_panning_strip(acting=True)
    res_act = check_stills.check_held_pose(acting_frames, fnums, max_hold=12)
    assert res_act["ok"] is True
    assert res_act["statues"] == 0


def test_cli_and_short_qa_ground_advisory():
    with tempfile.TemporaryDirectory() as td:
        ok_p = os.path.join(td, "f0000.png")
        pink_p = os.path.join(td, "f0005.png")
        cv2.imwrite(ok_p, _make_ground_img((115, 185, 215), (145, 95, 110)))
        cv2.imwrite(pink_p, _make_ground_img((165, 155, 225), (140, 100, 110)))
        assert check_stills.main([ok_p, "--ground"]) == 0
        assert check_stills.main([pink_p, "--ground"]) == 1

    rgb_ok = _make_ground_img((115, 185, 215), (145, 95, 110))[:, :, ::-1]
    rgb_pink = _make_ground_img((165, 155, 225), (140, 100, 110))[:, :, ::-1]
    frames_rgb = np.stack([rgb_ok, rgb_ok, rgb_pink, rgb_pink], axis=0)
    lines = short_qa._check_ground_advisory(frames_rgb, [{"id": "s0", "a": 0, "b": 2}, {"id": "s1", "a": 2, "b": 4}], 4)
    assert any("WARN" in l for l in lines)
    assert any("PINK CAST" in l for l in lines)


def test_short_qa_still_motion_meter_and_freeze_cap():
    # 4 seconds at 30 fps = 120 frames, 180x320 RGB
    n, h, w = 120, 320, 180
    # 1. Completely frozen frames must fail every window (<MED in first 3s, LOW after)
    frozen = np.full((n, h, w, 3), 120, dtype=np.uint8)
    res_frozen = short_qa._check_still_motion(frozen, fps=30.0)
    assert res_frozen["ok"] is False
    assert res_frozen["fails"] > 0
    assert any("<MED" in l for l in res_frozen["lines"])
    assert any("LOW" in l for l in res_frozen["lines"])

    # Exempting full range via freeze_ranges silences failures
    res_frz = short_qa._check_still_motion(frozen, fps=30.0, freeze_ranges=[(0, 120)])
    assert res_frz["ok"] is True

    # 2. Single massive hard cut inside an otherwise frozen 0.5s window is capped at 30.0 -> mean 30/7 = 4.28 < 12.04 (<MED)
    cut_only = frozen.copy()
    cut_only[8:] = 250
    res_cut = short_qa._check_still_motion(cut_only, fps=30.0)
    assert res_cut["cuts"] >= 1
    assert res_cut["w05"][0]["val"] < 5.0
    assert res_cut["w05"][0]["tag"] == "<MED"

    # 3. Actively moving bold pattern across every frame passes all 1s and 0.5s windows
    active = np.empty((n, h, w, 3), dtype=np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    for f in range(n):
        wave = (np.sin((xx + f * 7) * 0.14) * np.cos((yy - f * 5) * 0.11) * 90 + 128).astype(np.uint8)
        active[f, :, :, 0] = wave
        active[f, :, :, 1] = wave
        active[f, :, :, 2] = wave
    res_act = short_qa._check_still_motion(active, fps=30.0)
    assert res_act["ok"] is True
    assert res_act["fails"] == 0


def test_short_qa_per_shot_cam_allows_one_accent_per_shot():
    # Build a 2-shot 120-frame video (540x960) with smooth pan and ONE 1-frame +2.2% zoom accent in EACH shot.
    rng = np.random.default_rng(7)
    ch, cw = 1280, 900
    bg1 = np.full((ch, cw, 3), 140, dtype=np.uint8)
    bg2 = np.full((ch, cw, 3), 145, dtype=np.uint8)
    for bg in (bg1, bg2):
        for _ in range(260):
            x, y = int(rng.integers(30, cw - 30)), int(rng.integers(30, ch - 30))
            r = int(rng.integers(12, 34))
            col = tuple(int(v) for v in rng.integers(30, 235, size=3))
            cv2.circle(bg, (x, y), r, col, -1)
            cv2.rectangle(bg, (x - r, y - r // 2), (x + r, y + r // 2), (20, 20, 20), 2)

    vw, vh = 540, 960
    with tempfile.TemporaryDirectory() as td:
        vid_path = os.path.join(td, "two_shots.mp4")
        writer = cv2.VideoWriter(vid_path, cv2.VideoWriter_fourcc(*"mp4v"), 30.0, (vw, vh))
        assert writer.isOpened()
        for f in range(120):
            bg = bg1 if f < 60 else bg2
            local = f if f < 60 else f - 60
            # Single bell drift (never dead, single speed peak)
            ox = 80.0 + 90.0 * (0.5 - 0.5 * np.cos(np.pi * local / 59.0)) + local * 0.5
            oy = 90.0 + local * 0.8
            zoom = 1.022 if local == 25 else 1.0
            cx, cy = ox + vw * 0.5, oy + vh * 0.5
            mat = np.float32([
                [zoom, 0.0, vw * 0.5 - zoom * cx],
                [0.0, zoom, vh * 0.5 - zoom * cy],
            ])
            frame = cv2.warpAffine(bg, mat, (vw, vh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            writer.write(frame)
        writer.release()

        shots = [{"id": "s1", "a": 0, "b": 59}, {"id": "s2", "a": 60, "b": 119}]
        lines = short_qa._check_camera_smoothness(vid_path, shots=shots)
        header = lines[0]
        assert "PASS" in header, f"Expected per-shot PASS with 1 accent per shot, got: {lines}"
        assert "accents 2" in header, f"Expected 2 accents counted (1 per shot), got: {header}"
        assert "sudden zooms 0" in header, f"Expected 0 bad sudden zooms, got: {header}"
