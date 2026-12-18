"""Reproject only the three grayscale raster streams of the USGS/IAU Ganymede sheet."""
import hashlib
import io
from pathlib import Path
import sys

import numpy as np
from PIL import Image

pdf = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(pdf).hexdigest() != '240fdb41e32b8be10f82886b910af4ae80fd393052080c2cfd092c3b869e6b52':
    raise SystemExit('Expected the 2016 USGS Gazetteer gany_15ppi.pdf')


def read(start, size):
    return np.asarray(Image.open(io.BytesIO(pdf[start:start+size])))


# Unlabeled image objects 32, 33, 34. The PDF's grid and names are separate vectors.
belt, north, south = read(140738, 1034944), read(1175891, 249248), read(1425348, 329202)
width = 2048
# Average 4 x 4 bilinear samples per output pixel. East increases rightwards.
step = 2*np.pi / (4*width)
lon = (np.arange(4*width) + .5)*step - np.pi
sin_lon, cos_lon = np.sin(lon), np.cos(lon)


def sample(lat):
    if abs(lat) <= np.deg2rad(56):
        a = belt
        x = 1628 + lon*3257/(2*np.pi)
        y = 630 - np.arcsinh(np.tan(lat))*3257/(2*np.pi)
    else:
        a = north if lat > 0 else south
        r = 535*np.tan(np.pi/4 - abs(lat)/2)/np.tan(np.deg2rad(17.5))
        x = 534.5 + r*sin_lon
        y = 534.5 + np.sign(lat)*r*cos_lon
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    t, u = x-i, y-j
    def row(k):
        return (1-t)*a[k, i] + t*a[k, (i+1) % a.shape[1]]
    return (1-u)*row(j) + u*row(j+1)


rows = [sample(np.pi/2 - (j+.5)*step) for j in range(2*width)]
pixels = np.rint(np.reshape(rows, (width//2, 4, width, 4)).mean(axis=(1, 3))).astype('uint8')
out = Path('public/textures/solar/ganymede.webp')
Image.fromarray(pixels).save(out, quality=91, method=6)
print(out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())
