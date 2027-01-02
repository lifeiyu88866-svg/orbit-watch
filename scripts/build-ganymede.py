"""Reproject only the unlabeled raster streams of the USGS/IAU Ganymede, Io and Callisto sheets."""
import hashlib
import io
from pathlib import Path
import sys

import numpy as np
from PIL import Image

pdf = Path(sys.argv[1]).read_bytes()
digest = hashlib.sha256(pdf).hexdigest()
if digest == '240fdb41e32b8be10f82886b910af4ae80fd393052080c2cfd092c3b869e6b52':
    body = 'ganymede'
    streams = [(140738, 1034944), (1175891, 249248), (1425348, 329202)]  # objects 32–34
elif digest == '4e4e77074e944608713c276f3ca3dedb9d1d081364261ef91090d16687e8ea3f':
    body = 'io'
    streams = [(305331, 528793), (834320, 123574), (958090, 140614)]  # objects 36–38
elif digest == '19be1e73f153c8eb11c8f03a3a77f1bce4101a69fb3325fd1f8a210e8d4fff91':
    body = 'callisto'
    streams = [(459918, 447080), (339434, 120287), (247274, 91963)]  # 44 belt, 43 north, 42 south
else:
    raise SystemExit('Expected Gazetteer gany_15ppi.pdf, io_comp_color.pdf or callisto_comp.pdf')


def read(start, size):
    return np.asarray(Image.open(io.BytesIO(pdf[start:start+size])))


belt, north, south = (read(*pair) for pair in streams)
h, w = belt.shape[:2]
rim = north.shape[0] / 2
width = 2048
# Average 4 x 4 bilinear samples per output pixel. East increases rightwards.
step = 2*np.pi / (4*width)
lon = (np.arange(4*width) + .5)*step - np.pi
sin_lon, cos_lon = np.sin(lon), np.cos(lon)


def sample(lat, cap):
    if not cap:
        a = belt
        x = (w-1)/2 + lon*w/(2*np.pi)
        y = (h-1)/2 - np.arcsinh(np.tan(lat))*w/(2*np.pi)
    else:
        a = north if lat > 0 else south
        r = rim*np.tan(np.pi/4 - abs(lat)/2)/np.tan(np.deg2rad(17.5))
        x = rim - .5 + r*sin_lon
        y = rim - .5 + np.sign(lat)*r*cos_lon
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    t, u = x-i, y-j
    if a.ndim == 3:
        t, u = t[:, None], np.expand_dims(u, -1)
    def row(k):
        return (1-t)*a[k, i] + t*a[k, (i+1) % a.shape[1]]
    return (1-u)*row(j) + u*row(j+1)


# Both projections cover the join. Reject a flipped or misregistered cap.
join = np.deg2rad(56)
for lat in (join, -join):
    strip, cap = sample(lat, False), sample(lat, True)
    if body == 'callisto':
        # Compare the grainy scans at output longitude resolution.
        strip, cap = (a.reshape(width, 4).mean(axis=1) for a in (strip, cap))
    if not np.corrcoef(strip.ravel(), cap.ravel())[0, 1] > .97:
        raise SystemExit('Polar overlap mismatch')

def project(lat):
    # Crossfade only the measured overlap to soften Callisto's exposure step.
    if body == 'callisto' and 55.5 < np.rad2deg(abs(lat)) < 56.5:
        t = np.rad2deg(abs(lat)) - 55.5
        return (1-t)*sample(lat, False) + t*sample(lat, True)
    return sample(lat, abs(lat) > join)


latitudes = np.pi/2 - (np.arange(2*width)+.5)*step
rows = [project(lat) for lat in latitudes]
pixels = np.rint(np.reshape(rows, (width//2, 4, width, 4, *belt.shape[2:])).mean(axis=(1, 3))).astype('uint8')
out = Path(f'public/textures/solar/{body}.webp')
Image.fromarray(pixels).save(out, quality=94 if body == 'io' else 91, method=6)
print(out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())
