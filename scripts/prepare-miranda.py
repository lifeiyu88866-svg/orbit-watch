"""Reproject the left Voyager 2 photomosaic of USGS I-1920. See docs/SOLAR_ATLAS.md."""
from hashlib import sha256
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

source = Path(sys.argv[1])
assert sha256(source.read_bytes()).hexdigest() == '141a3e2a503425b33d843c176f5bb761dcbdec2225510e8bfe7d6f3f82d7f166'
im = Image.open(source)
# Inset from the observed footprint on the left panel, not a brightness threshold.
mask = Image.new('1', im.size)
ImageDraw.Draw(mask).polygon([
    (1214, 550), (1283, 569), (1488, 553), (1559, 557), (1645, 600),
    (1676, 586), (1657, 505), (1709, 495), (1821, 602), (1919, 555),
    (1945, 557), (1938, 676), (1983, 707), (1985, 814), (2059, 876),
    (2131, 817), (2355, 990), (2571, 1095), (2674, 1252), (2816, 1417),
    (2847, 1595), (2757, 1781), (2557, 2045), (2445, 2255), (2309, 2340),
    (2124, 2467), (1814, 2579), (1631, 2545), (1512, 2521), (1369, 2505),
    (1197, 2569), (1062, 2557), (1016, 2495), (889, 2416), (819, 2311),
    (694, 2310), (570, 2255), (545, 2080), (513, 1830), (531, 1587),
    (527, 1320), (634, 1080), (736, 1040), (775, 946), (916, 886),
    (969, 815), (1071, 714), (1214, 643)
], 1)
box = 400, 400, 2900, 2700
inside = np.asarray(mask.crop(box))
gray = np.asarray(im.crop(box).convert('L'))
# Inverse of the scanned graticule fit, in equatorial radii.
j, i = np.ogrid[400:2700, 400:2900]
d = (j - 1693.1 - .62 * (i - 1563.7) / 1332.7) / (1325 - .62 * 2.4 / 1332.7)
s = (i - 1563.7 - 2.4*d) / 1332.7
r = np.hypot(s, d)
ink = (abs(s) < .0021) | (abs(d) < .0021)
for a in np.deg2rad([30, 60, 120, 150]):
    ink |= (r > .265) & (abs(s*np.cos(a) + d*np.sin(a)) < .0022)
for radius in np.tan(np.deg2rad([15, 30])):
    ink |= abs(r - radius) < .002
    ink |= (abs(abs(d) - radius) < .012) & (i >= 1491) & (i <= 1551)
for tick in np.tan(np.deg2rad([5, 10, 20, 25, 35, 40])):
    ink |= (abs(r - tick) < .003) & ((abs(s) < .016) | (abs(d) < .016))

# South polar stereographic, east positive clockwise from top.
lon = np.deg2rad((np.arange(2048) + .5)*360/2048 - 180)
r = np.tan(np.pi*(np.arange(512)[::-1, None] + .5)/2048)
s, d = r*np.sin(lon), -r*np.cos(lon)
x = np.rint(1563.7 + 1332.7*s + 2.4*d).astype(int) - 400
y = np.rint(1693.1 + .62*s + 1325*d).astype(int) - 400
# Index guard only. All four crop margins are outside the footprint.
x, y = x.clip(5, 2494), y.clip(5, 2294)

# Area sample only unprinted photograph pixels. No extrapolation past coverage.

def sample(a):
    c = a.cumsum(0, dtype=np.int32).cumsum(1, dtype=np.int32)
    def area(h):
        return c[y+h,x+h] - c[y-h-1,x+h] - c[y+h,x-h-1] + c[y-h-1,x-h-1]
    return area(2), area(4)


clean = inside & ~ink
n5, n9 = sample(clean)
v5, v9 = sample(gray*clean)
n = np.where(n5 >= 8, n5, n9)
v = np.where(n5 >= 8, v5, v9)
use = inside[y, x] & (n > 0)
rgb = np.full((1024, 2048, 3), [40, 56, 72], dtype=np.uint8)
rgb[512:][use] = ((v + n//2)[use] // n[use])[:, None]
assert use.sum() == 890668
Image.fromarray(rgb).save('public/textures/solar/miranda.webp', lossless=True, method=6)
