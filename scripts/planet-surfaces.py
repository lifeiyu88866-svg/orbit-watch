"""Rebuild normalized planet meshes from ETOPO5 and NASA LOLA. See docs/models-earth-moon.md."""
import sys
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1]).resolve()
EQUATOR_M = 6378137
MOON_M = 1737400
W = int(sys.argv[2]) if len(sys.argv) > 2 else 384
H = W // 2
assert W % 4 == 0 and 64 <= W <= 1024


def sample(data, x, y):
    # Smooth at about half a mesh cell before resampling; wrap across longitude.
    h, w = data.shape
    smooth = gaussian_filter(data.astype('f4'), (0.35*h/H, 0.35*w/W), mode=('nearest', 'wrap'))
    smooth = np.pad(smooth, ((0, 0), (1, 1)), mode='wrap')
    return map_coordinates(smooth, [y, x % w + 1], order=1, mode='nearest').astype('f8')


def surface(name, dest):
    v, u = np.mgrid[0:H+1, 0:W+1]
    u = u/W
    v = 1 - v/H
    lat, lon = (v-.5)*np.pi, (u-.5)*2*np.pi
    dx, dy, dz = np.cos(lat)*np.cos(lon), np.sin(lat), -np.cos(lat)*np.sin(lon)
    if name == 'earth':
        # Grid registration: 0E..359°55'E, 90N..89°55'S. Sea surface stays at zero.
        grid = np.fromfile(SOURCE/'ETOPO5.DAT', dtype='>i2').reshape(2160, 4320)
        assert np.all(grid[0] == -4290)
        height = sample(np.maximum(grid, 0), (u-.5)*4320, (1-v)*2160)
        height[-1, :] = 2810
        flattening = 1/298.257223563
        e2 = flattening*(2-flattening)
        n = EQUATOR_M / np.sqrt(1-e2*dy*dy)
        pos = np.stack(((n+height)*dx, (n*(1-e2)+height)*dy, (n+height)*dz), -1)/EQUATOR_M
        texture = 'earth-day.jpg'
    else:
        # NASA SVS TIFF is unsigned half-metres above a 1,727,400 m radius.
        grid = np.asarray(Image.open(SOURCE/'ldem_16_uint.tif'))
        assert grid.shape == (2880, 5760) and grid.dtype == np.uint16
        radius = 1727400 + 0.5*sample(grid, u*5760-.5, (1-v)*2880-.5)
        # Three.js lookAt makes local +Z face the Earth, so orient the near side there.
        pos = np.stack((-dz, dy, dx), -1)*radius[:, :, None]/EQUATOR_M
        texture = 'moon-nasa.jpg'
    for pole in [0, H]:
        pos[pole, :, 0] = pos[pole, :, 2] = 0
        pos[pole, :, 1] = pos[pole, :-1, 1].mean()
    pos[:, -1] = pos[:, 0]
    # Round at sub-metre precision before meshopt compression; no node scale/translation.
    pos = np.round(pos*(2**23))/(2**23)
    east = np.roll(pos[:, :-1], -1, axis=1) - np.roll(pos[:, :-1], 1, axis=1)
    south = np.gradient(pos[:, :-1], axis=0)
    normals = np.cross(south, east)
    normals[0] = (0, 1, 0)
    normals[-1] = (0, -1, 0)
    normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
    normals = np.concatenate([normals, normals[:, :1]], axis=1)
    assert np.all(np.sum(pos*normals, axis=-1) > 0)
    uv = np.stack([u, v], -1)
    # A coarse, linear-color fallback for untextured standalone rendering.
    im = Image.open(ROOT/'public'/'textures'/texture)
    im.draft('RGB', (2*W, 2*H))
    rgb = np.asarray(im.convert('RGB').resize((2*W, 2*H), Image.Resampling.LANCZOS)).astype('f4')/255
    rgb = np.where(rgb <= 0.04045, rgb/12.92, ((rgb+.055)/1.055)**2.4)
    colors = np.stack([sample(channel, u*(2*W)-.5, (1-v)*(2*H)-.5) for channel in rgb.transpose(2,0,1)], -1)
    colors[0] = colors[0, :-1].mean(axis=0)
    colors[-1] = colors[-1, :-1].mean(axis=0)
    rgba = np.concatenate([colors, np.ones(u.shape+(1,))], axis=-1)
    a = np.arange(u.size).reshape(u.shape)[:-1, :-1].flatten()
    b, c, d = a+W+1, a+W+2, a+1
    triangles = np.stack([np.stack([a,b,c],-1), np.stack([a,c,d],-1)],axis=1)
    indices = triangles.reshape(-1, 3)
    # Remove each collapsed pole triangle, retaining the two different seam UVs.
    indices = indices[(indices[:,1] < H*(W+1)) | (indices[:,2] < H*(W+1))]
    indices = indices[(indices[:,0] >= W) | (indices[:,2] >= W+1)]
    assert len(indices) == 2*(H-1)*W
    xyz = pos.reshape(-1, 3)[indices]
    assert np.all(np.einsum('ij,ij->i', np.cross(xyz[:,1]-xyz[:,0], xyz[:,2]-xyz[:,0]), xyz[:,0]) > 0)
    for label,data,dtype in [('pos',pos,'<f4'),('normal',normals,'<f4'),('uv',np.rint(uv*65535),'<u2'),
                              ('color',np.rint(rgba*255),'u1'),('idx',indices,'<u4')]:
        data.astype(dtype).tofile(dest/label)
    subprocess.run(['node', str(ROOT/'scripts/pack-planet.mjs'), name, str(dest)], cwd=ROOT, check=True)


with TemporaryDirectory() as directory:
    for planet in ['earth', 'moon']:
        surface(planet, Path(directory))
