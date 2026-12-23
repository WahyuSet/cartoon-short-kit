#!/usr/bin/env python3
"""Natural-sorted labeled contact sheet grid for Checkpoint A still previews.

Usage:
  python sheet.py <input_dir_or_glob> <output.jpg> [cols] [--cols 7] [--w 270] [--no-labels]
"""
from __future__ import annotations

import argparse
import glob
import os
import re
import sys
from PIL import Image, ImageDraw

IMG_EXTS = {".jpg", ".jpeg", ".png"}


def natural_frame_key(path: str):
    stem = os.path.splitext(os.path.basename(path))[0]
    nums = re.findall(r"\d+", stem)
    return (0, int(nums[-1]), stem.lower()) if nums else (1, 0, stem.lower())


def frame_label(path: str) -> str:
    stem = os.path.splitext(os.path.basename(path))[0]
    nums = re.findall(r"\d+", stem)
    return f"f{int(nums[-1])}" if nums else stem


def collect_images(src: str, out_path: str) -> list[str]:
    out_abs = os.path.normcase(os.path.abspath(out_path))
    if os.path.isdir(src):
        paths = [
            os.path.join(src, name)
            for name in os.listdir(src)
            if os.path.splitext(name)[1].lower() in IMG_EXTS
        ]
    else:
        paths = [p for p in glob.glob(src) if os.path.splitext(p)[1].lower() in IMG_EXTS]
    filtered = [p for p in paths if os.path.isfile(p) and os.path.normcase(os.path.abspath(p)) != out_abs]
    return sorted(filtered, key=natural_frame_key)


def build_sheet(paths: list[str], out_path: str, cols: int = 7, tile_w: int = 270, labels: bool = True) -> tuple[int, int]:
    if not paths:
        raise ValueError("No input images found.")
    cols = max(1, min(cols, len(paths)))
    rows = (len(paths) + cols - 1) // cols
    pad = 4

    with Image.open(paths[0]) as first:
        tile_h = max(1, round(tile_w * first.height / max(1, first.width)))

    sheet_w = cols * tile_w + (cols + 1) * pad
    sheet_h = rows * tile_h + (rows + 1) * pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), "#18161c")
    draw = ImageDraw.Draw(sheet)

    for idx, p in enumerate(paths):
        with Image.open(p) as im:
            tile = im.convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
        x = pad + (idx % cols) * (tile_w + pad)
        y = pad + (idx // cols) * (tile_h + pad)
        sheet.paste(tile, (x, y))
        if labels:
            lbl = frame_label(p)
            bw = max(36, len(lbl) * 7 + 10)
            draw.rectangle([x, y, x + bw, y + 18], fill="#000000")
            draw.text((x + 5, y + 3), lbl, fill="#ffe047")

    out_dir = os.path.dirname(os.path.abspath(out_path))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    sheet.save(out_path, quality=88)
    return sheet.size


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build a natural-sorted labeled contact sheet from still frames.")
    ap.add_argument("src", help="Directory or glob pattern of input stills")
    ap.add_argument("out", help="Output JPEG path")
    ap.add_argument("pos_cols", nargs="?", type=int, default=None, help="Optional legacy positional cols count")
    ap.add_argument("--cols", type=int, default=None, help="Columns per row (default: 7)")
    ap.add_argument("--w", type=int, default=270, help="Tile width in px (default: 270)")
    ap.add_argument("--no-labels", action="store_true", help="Disable frame number badges")
    args = ap.parse_args(argv)

    cols = args.cols if args.cols is not None else (args.pos_cols if args.pos_cols is not None else 7)
    paths = collect_images(args.src, args.out)
    if not paths:
        print(f"ERROR: no images matched '{args.src}'", file=sys.stderr)
        return 1

    size = build_sheet(paths, args.out, cols=cols, tile_w=args.w, labels=not args.no_labels)
    order = ", ".join(frame_label(p) for p in paths)
    print(f"SHEET_OK {args.out} ({len(paths)} frames, {size[0]}x{size[1]}) [{order}]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
