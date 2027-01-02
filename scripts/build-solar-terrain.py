"""Bake global DEM derivatives. Requires NumPy and Pillow; source data stays outside Git.

Usage: python scripts/build-solar-terrain.py MOLA.img Mercury-west.tif Mercury-east.tif
Mercury inputs: Int16 GeoTIFF conversions of GMT's two signed 05m JP2 tiles.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

SIZE = (2048, 1024)
ROOT = Path(__file__).resolve().parents[1] / "public" / "textures" / "solar"


def bake(body, samples, metre_range, radius):
    w, h = SIZE
    metres = np.array(Image.fromarray(samples.astype(np.float32)).resize(SIZE, Image.Resampling.BOX))
    lo, hi = metre_range
    if not np.isfinite(metres).all() or metres.min() < lo or metres.max() > hi:
        raise ValueError(f"Unexpected {body} elevation range: {metres.min()}, {metres.max()}")
    # Preserve more than eight bits: WebP must round-trip the RG bytes exactly.
    # Geometry samples a coarser grid; per-pixel lighting keeps full-resolution slopes.
    geometric = np.asarray(Image.fromarray(metres).resize((768, 384), Image.Resampling.BOX))
    code = np.rint((geometric - lo) / (hi - lo) * 65535).astype(np.uint16)
    rgb = np.stack((code >> 8, code & 255, np.zeros_like(code)), axis=-1).astype(np.uint8)
    height_file = ROOT / f"{body}-elevation.webp"
    Image.fromarray(rgb).save(height_file, lossless=True, method=6)
    if not np.array_equal(rgb, np.asarray(Image.open(height_file).convert("RGB"))):
        raise ValueError("Elevation packing did not survive encoding.")

    phi = (0.5 - (np.arange(h) + .5) / h) * np.pi
    # UV's right axis is east and UV's up axis is north. Longitude wraps.
    # Fade east-west slope within 1.5 degrees of the axis singularities.
    coslat = np.cos(phi)
    fade = np.clip(coslat / np.sin(np.deg2rad(1.5)), 0, 1)
    east_step = radius * (2 * np.pi / w) * np.maximum(coslat, .018)
    north_step = radius * np.pi / h
    east = (np.roll(metres, -1, axis=1) - np.roll(metres, 1, axis=1)) / 2
    north = (np.pad(metres, ((1, 1), (0, 0)), mode="edge")[:-2] -
             np.pad(metres, ((1, 1), (0, 0)), mode="edge")[2:]) / 2
    nx = -east * fade[:, None] / east_step[:, None]
    ny = -north / north_step
    n = np.stack((nx, ny, np.ones_like(nx)), axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    rgb = np.rint((n * .5 + .5) * 255).astype(np.uint8)
    Image.fromarray(rgb).save(ROOT / f"{body}-slopes.webp", lossless=True, method=6)
    print(body, f"{metres.min():.0f} to {metres.max():.0f} m", f"{w} × {h}")


if __name__ == "__main__":
    mars = np.fromfile(sys.argv[1], dtype=">i2").reshape(2880, 5760)
    # Archive starts at 0°E; the visible mosaic and Three UVs start at 180°W.
    bake("mars", np.roll(mars, mars.shape[1] // 2, axis=1), (-9000, 22000), 3396200)
    halves = [np.asarray(Image.open(file)) for file in sys.argv[2:4]]
    if len(halves) != 2 or any(x.shape != (2160, 2160) for x in halves):
        raise ValueError("Expected GMT's 05m west/east pixel-registered signed tiles.")
    bake("mercury", np.hstack(halves) * .5, (-6000, 5500), 2439700)
