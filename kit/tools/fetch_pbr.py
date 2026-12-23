#!/usr/bin/env python3
"""Fetch a verified CC0 PBR texture set (diff, nor, rough JPGs) from Poly Haven API.

Usage:
    python fetch_pbr.py <local_name> <polyhaven_slug> [--out web/pbr] [--res 1k]
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

VALID_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
API_URL = "https://api.polyhaven.com/files/{slug}"
USER_AGENT = "cartoon-short-kit-pbr-fetcher/1.0 (https://polyhaven.com)"
REQUIRED_MAPS = (
    ("diff.jpg", "Diffuse"),
    ("nor.jpg", "nor_gl"),
    ("rough.jpg", "Rough"),
)
MIN_FILE_BYTES = 1024

# Verified Poly Haven CC0 slugs for quick 1-arg fetching (python fetch_pbr.py <preset>)
PRESETS = {
    "grass": "grass_ground",
    "sand": "coast_sand_01",
    "snow": "snow_02",
    "white_bricks": "white_bricks",
    "slate_roof": "red_slate_roof_tiles_01",
    "grey_roof": "grey_roof_tiles_02",
    "blue_plaster": "blue_plaster_wall",
    "dark_wood": "dark_wooden_planks",
    "oak": "oak_wood_planks",
    "laminate": "laminate_floor_02",
    "pavement": "brick_pavement_02",
    "bark": "knotted_pine_bark",
}


def validate_token(value: str, label: str) -> str:
    if not VALID_NAME.match(value):
        raise ValueError(
            f"Invalid {label} {value!r}: must match ^[a-z0-9][a-z0-9_-]*$ (no paths, spaces, or uppercase)"
        )
    return value


def fetch_json(url: str, timeout: int = 25) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path, timeout: int = 30) -> int:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp, dest.open("wb") as fh:
        shutil.copyfileobj(resp, fh)
    size = dest.stat().st_size
    if size < MIN_FILE_BYTES:
        raise RuntimeError(f"Downloaded file too small ({size} bytes): {url}")
    return size


def resolve_urls(payload: dict, slug: str, res: str) -> list[tuple[str, str]]:
    urls: list[tuple[str, str]] = []
    missing: list[str] = []
    for filename, api_key in REQUIRED_MAPS:
        url = payload.get(api_key, {}).get(res, {}).get("jpg", {}).get("url")
        if not url:
            missing.append(f"{api_key}.{res}.jpg")
        else:
            urls.append((filename, url))
    if missing:
        raise RuntimeError(f"Poly Haven asset '{slug}' is missing required map(s): {', '.join(missing)}")
    return urls


def fetch_pack(local_name: str, slug: str, out_root: Path, res: str = "1k") -> int:
    validate_token(local_name, "local_name")
    validate_token(slug, "polyhaven_slug")
    if res not in ("1k", "2k"):
        raise ValueError(f"Unsupported resolution {res!r}: expected '1k' or '2k'")

    payload = fetch_json(API_URL.format(slug=slug))
    urls = resolve_urls(payload, slug, res)

    out_root.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix=f".tmp_{local_name}_", dir=out_root))
    dest_dir = out_root / local_name
    total_bytes = 0
    try:
        for filename, url in urls:
            total_bytes += download_file(url, tmp_dir / filename)
        if dest_dir.exists():
            shutil.rmtree(dest_dir)
        tmp_dir.rename(dest_dir)
    except Exception:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        raise

    return total_bytes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fetch a CC0 PBR texture pack (diff/nor/rough JPGs) from Poly Haven."
    )
    parser.add_argument("local_name", nargs="?", help="Destination folder name (or preset name from --list)")
    parser.add_argument("polyhaven_slug", nargs="?", help="Poly Haven texture slug (optional if local_name is in --list)")
    parser.add_argument("--out", default="web/pbr", help="Root directory for PBR packs (default: web/pbr)")
    parser.add_argument("--res", default="1k", choices=("1k", "2k"), help="Texture resolution (default: 1k)")
    parser.add_argument("--list", action="store_true", help="List built-in verified Poly Haven presets")
    args = parser.parse_args(argv)

    if args.list:
        for k, v in sorted(PRESETS.items()):
            print(f"{k:14s} -> {v}")
        return 0

    if not args.local_name:
        parser.error("local_name is required (or pass --list)")
    slug = args.polyhaven_slug or PRESETS.get(args.local_name)
    if not slug:
        parser.error(f"unknown preset '{args.local_name}': provide a Poly Haven slug or run --list")

    try:
        out_root = Path(args.out)
        total_bytes = fetch_pack(args.local_name, slug, out_root, args.res)
    except (ValueError, RuntimeError, urllib.error.URLError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    dest_dir = Path(args.out) / args.local_name
    print(f"{args.local_name} ({slug}, {args.res}): {total_bytes / 1024:.1f} KB -> {dest_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
