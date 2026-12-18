"""Convert NASA PDS MEGT90N000CB.IMG to a north-up, indexed colour PNG."""
import hashlib
from pathlib import Path
import struct
import sys
import zlib

raw = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(raw).hexdigest() != '25f16fb7aaf857898dcf98bc4f841341a24f8b9f7e98453ca083bc45d897ca2c':
    raise SystemExit('Expected the PDS meg004/megt90n000cb.img topography grid')

# Equal display intervals between legend ticks, finer steps around the areoid.
ticks = [-9000, -4000, 0, 4000, 10000, 22000]
colors = ['28204e', '345296', '267fba', '38b5ba', '9edaa3', 'f4cd74',
          'df7540', 'b9413d', '883658', 'cd83a3', 'fff4dc']
palette = bytearray()
for a, b in zip(colors, colors[1:]):
    for i in range(12):
        palette.extend(((12-i)*x + i*y + 6)//12 for x, y in zip(bytes.fromhex(a), bytes.fromhex(b)))
palette.extend(bytes.fromhex(colors[-1]))
lut = {}
for i, (a, b) in enumerate(zip(ticks, ticks[1:])):
    for h in range(a, b+1):
        lut[h] = 24*i + ((h-a)*24 + (b-a)//2)//(b-a)

# Cell centres start at 89.875 N, 0.125 E. Move the seam without mirroring.
rows = bytearray()
for line in struct.iter_unpack('>1440h', raw):
    rows.append(0)  # PNG filter None
    rows.extend(lut[h] for h in line[720:] + line[:720])


def chunk(tag, data):
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))


png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1440, 720, 8, 3, 0, 0, 0))
       + chunk(b'PLTE', palette) + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))
out = Path(__file__).resolve().parents[1] / 'public/textures/solar/mars-mola.png'
out.write_bytes(png)
print(len(png), hashlib.sha256(png).hexdigest(), out)
