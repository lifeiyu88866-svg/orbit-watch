"""Build the three original exterior illustrations; Python 3.10+, NumPy, Pillow.

No downloads, Blender, third-party geometry, or scene-dependent transforms.
Coordinates are metres, Y up. See docs/models-observation.md for provenance.
"""
from collections import defaultdict
from io import BytesIO
import json
import math
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'public' / 'models'
X, Y, Z = np.eye(3)
V = lambda *xyz: np.array(xyz, dtype=float)
TAU = 2 * math.pi

# Original textures. The small secondary foil facets break up specular highlights
# even on devices where environment maps are disabled.
def texture(name):
    rng = np.random.default_rng(901)
    if name == 'blanket':
        image = Image.new('RGB', (256, 256))
        draw = ImageDraw.Draw(image)
        pts = [(a * 10 + int(rng.integers(-4, 5)), b * 10 + int(rng.integers(-4, 5)))
               for b in range(-1, 28) for a in range(-1, 28)]
        for j in range(28):
            for i in range(28):
                k = j * 29 + i
                for tri in [(k, k+1, k+29), (k+1, k+29, k+30)]:
                    grey = int(rng.integers(158, 249))
                    draw.polygon([pts[t] for t in tri], fill=(grey, grey, grey))
        for n in [1, 127, 254]:
            draw.line((0, n, 255, n), fill=(135, 135, 135), width=2)
            draw.line((n, 0, n, 255), fill=(148, 148, 148), width=2)
    else:
        image = Image.new('RGB', (512, 512), (116, 129, 155))
        draw = ImageDraw.Draw(image)
        for y in range(0, 512, 32):
            for x in range(0, 512, 32):
                n = int(rng.integers(-7, 8))
                rgb = (34+n, 46+n, 103+n) if name == 'blue' else (39+n, 62+n, 109+n)
                draw.rounded_rectangle((x+1, y+1, x+31, y+31), 3, fill=rgb)
                for line in [9, 23]:
                    draw.line((x+line, y+2, x+line, y+30), fill=(93, 107, 154))
        for y in [0, 128, 256, 384, 510]:
            draw.line((0, y, 511, y), fill=(206, 193, 155), width=2)
    buf = BytesIO()
    image.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


# Albedo swatches are sRGB, converted once to the linear factors used by glTF.
MATERIALS = {
    'Silver blanket': ('f4f5f4', .45, .50, 'blanket'),
    'Gold blanket': ('ffba51', .46, .49, 'blanket'),
    'Carbon blanket': ('60616b', .29, .51, 'blanket'),
    'Anodized frame': ('b8c5d6', .55, .38, None),
    'White thermal control': ('f5f3e9', .08, .62, None),
    'Shadow': ('141b28', .14, .72, None),
    'Blue optic': ('19476a', .44, .16, None),
    'Weather cells': ('ffffff', .17, .44, 'weather'),
    'Land cells': ('ffffff', .16, .41, 'blue'),
    'Array reverse': ('b69055', .27, .67, 'blanket'),
    'Ceramic': ('d7d8d7', .10, .74, None),
    'Charcoal': ('50545c', .25, .59, None),
    'Copper': ('b57441', .35, .47, None),
}
S, G, C, A, W, K, B, WC, LC, R, T, H, U = MATERIALS


def unit(v):
    return v / np.linalg.norm(v)


def basis(normal):
    u = unit(np.cross(Y if abs(normal[1]) < .95 else Z, normal))
    return u, np.cross(normal, u)


class Shape:
    """Collect triangles by named assembly and material; merge repeated details."""
    def __init__(self, name):
        self.name = name
        self.part = name
        self.groups = defaultdict(lambda: [[], [], [], []])

    def face(self, mat, vertices, normals=None, uv=None):
        pos, norm, tex, idx = self.groups[self.part, mat]
        base = len(pos)
        p = np.asarray(vertices)
        if normals is None:
            n = unit(np.cross(p[1]-p[0], p[2]-p[0]))
            normals = [n] * len(p)
        if uv is None:
            uv = [(0, 0), (1, 0), (1, 1), (0, 1)][:len(p)]
        pos.extend(p)
        norm.extend(normals)
        tex.extend(uv)
        for i in range(1, len(p)-1):
            idx.extend((base, base+i, base+i+1))

    def box(self, material, center, size, frame=None):
        axes = np.array(frame if frame is not None else [X, Y, Z]) * np.asarray(size)[:, None] / 2
        for i in range(3):
            for sign in (1, -1):
                c = center + sign * axes[i]
                a, b = axes[(i+1) % 3], sign * axes[(i+2) % 3]
                self.face(material, [c-a-b, c+a-b, c+a+b, c-a+b])

    def tube(self, mat, start, end, radius, top=None, sides=16, close=True):
        a, b = np.asarray(start), np.asarray(end)
        direction = unit(b-a)
        u, v = basis(direction)
        top = radius if top is None else top
        slope = (radius-top) / np.linalg.norm(b-a)
        def radial(i):
            theta = TAU * i / sides
            return math.cos(theta)*u + math.sin(theta)*v
        for i in range(sides):
            ra, rb = radial(i), radial(i+1)
            lo, hi = a + ra*radius, a + rb*radius
            endlo, endhi = b + ra*top, b + rb*top
            na, nb = unit(ra + slope*direction), unit(rb + slope*direction)
            self.face(mat, [lo, hi, endhi, endlo], [na, nb, nb, na],
                      [(i/sides, 0), ((i+1)/sides, 0), ((i+1)/sides, 1), (i/sides, 1)])
            if close:
                self.face(mat, [a, hi, lo])
                self.face(mat, [b, endlo, endhi])

    def beam(self, mat, start, end, width):
        a, b = np.asarray(start), np.asarray(end)
        d = unit(b-a)
        u, v = basis(d)
        self.box(mat, (a+b)/2, (width, width, np.linalg.norm(b-a)), [u, v, d])

    def export(self, key):
        data = bytearray()
        gl = dict(asset={'generator': 'Orbit Watch civil exterior illustrations', 'version': '2.0'},
                  scene=0, scenes=[{'name': self.name, 'nodes': []}], nodes=[], meshes=[],
                  materials=[], buffers=[], bufferViews=[], accessors=[])
        def view(payload, target=None):
            data.extend(bytes(-len(data) % 4))
            info = dict(buffer=0, byteOffset=len(data), byteLength=len(payload))
            if target:
                info['target'] = target
            gl['bufferViews'].append(info)
            data.extend(payload)
            return len(gl['bufferViews']) - 1
        def accessor(rows, kind, bounds=False):
            indices = kind == 'SCALAR'
            arr = np.asarray(rows, dtype='<u2' if indices else '<f4')
            assert np.isfinite(arr).all()
            info = dict(bufferView=view(arr.tobytes(), 34963 if indices else 34962),
                        componentType=5123 if indices else 5126, count=len(arr), type=kind)
            if bounds:
                info.update(min=arr.min(axis=0).tolist(), max=arr.max(axis=0).tolist())
            gl['accessors'].append(info)
            return len(gl['accessors'])-1
        tex_index = {}
        mat_index = {}
        parts = {}
        tri_count = 0
        allpts = []
        for (group, material), (positions, normals, uv, indices) in self.groups.items():
            color, metal, rough, tex = MATERIALS[material]
            if material not in mat_index:
                rgb = [(int(color[i:i+2], 16)/255)**2.2 for i in (0, 2, 4)]
                pbr = dict(baseColorFactor=rgb+[1], metallicFactor=metal, roughnessFactor=rough)
                if tex:
                    if tex not in tex_index:
                        tex_index[tex] = len(tex_index)
                        image = dict(name=tex, bufferView=view(texture(tex)), mimeType='image/png')
                        gl.setdefault('images', []).append(image)
                        gl.setdefault('textures', []).append(dict(source=tex_index[tex]))
                    pbr['baseColorTexture'] = dict(index=tex_index[tex])
                mat_index[material] = len(gl['materials'])
                gl['materials'].append(dict(name=material, pbrMetallicRoughness=pbr))
            if group not in parts:
                parts[group] = len(gl['meshes'])
                gl['meshes'].append(dict(name=group, primitives=[]))
                gl['scenes'][0]['nodes'].append(len(gl['nodes']))
                gl['nodes'].append(dict(name=group, mesh=parts[group]))
            assert max(indices) < len(positions) < 65536
            assert np.allclose(np.linalg.norm(normals, axis=1), 1)
            attrs = dict(POSITION=accessor(positions, 'VEC3', True), NORMAL=accessor(normals, 'VEC3'))
            if tex:
                attrs['TEXCOORD_0'] = accessor(uv, 'VEC2')
            primitive = dict(attributes=attrs, indices=accessor(indices, 'SCALAR'), material=mat_index[material])
            gl['meshes'][parts[group]]['primitives'].append(primitive)
            tri_count += len(indices)//3
            allpts.append(np.array(positions))
        data.extend(bytes(-len(data) % 4))
        gl['buffers'] = [dict(byteLength=len(data))]
        js = json.dumps(gl, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        blob = struct.pack('<4s4I', b'glTF', 2, 28+len(js)+len(data), len(js), 0x4e4f534a)
        blob += js + struct.pack('<I4s', len(data), b'BIN\0') + bytes(data)
        (OUT / (key + '.glb')).write_bytes(blob)
        print(key, 'metre bounds:', np.ptp(np.vstack(allpts), axis=0).round(3),
              'triangles:', tri_count, 'bytes:', len(blob))


def panel_wing(s, start, end, width, count, mat, y, tilt, gap):
    """Sunlit face + individually bordered subarrays, hinge gaps, and a foil back."""
    s.part = 'Deployable solar wing'
    v = V(0, math.sin(tilt), math.cos(tilt))
    n = np.cross(v, X)
    axes = [X, n, v]
    step = (end-start)/count
    for i in range(count):
        c = V(start+(i+.5)*step, y, 0)
        s.box(A, c, (step-gap, .052, width), axes)
        s.box(R, c-.032*n, (step-gap-.08, .014, width-.08), axes)
        for j in range(3):
            center = c + n*.029 + (j-1)*width*.325*v
            a, b = X*((step-gap)*.5-.035), v*(width*.157)
            s.face(mat, [center-a-b, center-a+b, center+a+b, center+a-b])
        for side in [-1, 1]:
            if i:
                edge = c - X*step/2 + side*v*width*.33
                s.tube(H, edge-v*.06, edge+v*.06, .046, sides=8)
            for f in [-1, 1]:
                pad = c + n*.041 + side*v*width*.322 + f*X*step*.23
                s.box(A, pad, (.1, .024, .08), axes)
                s.box(K, pad + .016*n, (.063, .01, .044), axes)


def optic(s, center, axis, radius):
    for offset, material, size, length in [(0,A,1,.09),(.09,K,.89,.04),(.13,B,.72,.016)]:
        s.tube(material, center + axis*offset, center + axis*(offset+length), radius*size, sides=24)


def weather():
    s = Shape('GOES-R class / civil weather illustration')
    s.part = 'Blanketed instrument bus'
    s.box(C, V(0,-.55,0), (2.1, 3.1, 2.06))
    for side in (-1, 1):
        for j in range(3):
            for i in range(2):
                c = V((i-.5)*1.01, -1.57+j*1.02, side*1.04)
                s.box(S if j==2 else C, c, (.96,.98,.055))
                s.box(A, c + V(0,.41,side*.034), (.87,.023,.025))
        for x in (-1,1):
            s.box(A, V(x*1.05,-.55,side*1.03), (.05,3.16,.046))
        s.box(C, V(side*1.075,-.54,0), (.06,3,1.98))
        s.box(H, V(side*1.12,-1.6,0), (.06,.78,1.36))
        for i in range(6):
            s.box(T, V(side*1.16,-1.92+i*.125,0), (.02,.075,1.26))
    s.box(A, V(0,-2.13,0), (2.2,.1,2.19))
    s.tube(H, V(0,-2.57,0),V(0,-2.1,0), .68,.85, sides=28)
    for i in range(4):
        s.box(S, V(-.75+i*.5,-2.4,.94), (.4,.47,.31))
    s.part = 'Earth-facing optical deck'
    s.box(A,V(0,1.08,0), (2.16,.2,2.08))
    s.box(S,V(-.4,1.89,.18), (1.31,1.4,1.57))
    s.box(C,V(-.44,2.7,.16), (1.27,.23,1.44))
    optic(s,V(-.46,2.81,.2),Y,.43)
    s.box(C,V(.61,1.91,0), (.59,1.41,.66))
    optic(s,V(.61,2.6,0),Y,.24)
    s.box(W,V(.73,1.98,.54), (.82,1.46,.09))
    for zz in (-1,1):
        s.box(C,V(.45,1.47,zz*.86), (.58,.52,.32))
    s.part = 'Antenna wing and side decks'
    s.box(C, V(0,.74,2.18), (.92,.18,2.35))
    for j in range(4):
        z = 1.35+j*.56
        s.box(A,V(0,.84,z), (.88,.04,.51))
        s.box(H,V(0,.89,z), (.79,.07,.44))
    for side in [-1,1]:
        s.beam(A,V(side*.45,-.25,1),V(side*.4,.65,2.45),.055)
    s.box(H,V(.25,-.81,-1.85),(.93,.3,1.72))
    s.tube(A,V(.3,-.75,-2.45),V(.3,-.23,-2.45),.1)
    s.tube(W,V(.3,-.26,-2.45),V(.3,-.02,-2.45),.17,.56,32)
    s.tube(K,V(.3,-.02,-2.45),V(.3,.01,-2.45),.46,sides=32)
    s.part = 'Solar instruments and yoke'
    s.tube(A,V(1,-.42,0),V(1.56,-.42,0),.22)
    for side in [-1,1]:
        s.beam(A,V(1.45,-.42,0),V(3.92,-.42,side*1.26),.075)
        s.beam(A,V(2.8,-.42,side*1.19),V(3.9,-.42,side*1.25),.064)
    s.box(C,V(3.05,-.4,0), (.55,.31,2.43))
    for zz in (-.73,.02,.75):
        s.tube(S,V(3.05,-.25,zz),V(3.05,.09,zz),.18,sides=12)
        optic(s,V(3.05,.09,zz),Y,.16)
    panel_wing(s,3.84,11.01,3.65,5,WC,-.42,.19,.044)
    s.part = 'Magnetometer lattice silhouette'
    a, b = V(-.34,-1.94,-.87), V(-4.14,-8.91,-4.31)
    u, v = basis(unit(b-a))
    rails = [u*.13+v*.13,u*.13-v*.13,-u*.13-v*.13,-u*.13+v*.13]
    for k,r in enumerate(rails):
        s.beam(A,a+r,b+r,.026)
        for j in range(18):
            t = (b-a)/18
            p = a + t*j
            q = p + t
            r2 = rails[(k+1)%4]
            s.beam(H,p+r,p+r2,.019)
            s.beam(A,p+(r if j%2 else r2),q+(r2 if j%2 else r),.018)
    for fraction in (.76,1.0):
        s.box(T, a+(b-a)*fraction, (.38,.37,.37))
    s.export('weather')


def observation():
    s = Shape('Landsat 9 class / Earth observation illustration')
    s.part = 'Octagonal spacecraft bus'
    s.tube(A,V(0,-2.30,0),V(0,-2.12,0),1.12, sides=32)
    s.tube(C,V(0,-2.13,0),V(0,.2,0),1.3,sides=8)
    for i in range(8):
        a = (i+.5)*TAU/8
        v = V(math.cos(a),0,math.sin(a))
        u = np.cross(Y,v)
        center = v*1.205 - Y*.965
        frame = [u,Y,v]
        s.box(A,center,(.95,2.29,.04),frame)
        for j in range(3):
            c = center + Y*(j-1)*.735 + v*.051
            s.box(S if (i+j)%4 else C,c,(.89,.69,.074),frame)
            s.box(A,c+v*.046+u*.375,(.028,.56,.034),frame)
            if (i+j)%3 == 1:
                s.box(W,c+v*.095,(.72,.47,.14),frame)
                for k in range(5):
                    s.box(H,c+v*.171+Y*(k-2)*.075,(.61,.023,.016),frame)
        s.beam(A, center+Y*1.1-u*.49, center-Y*1.11-u*.49,.05)
    s.part = 'Imaging deck, blankets and baffles'
    s.tube(T,V(0,.18,0),V(0,.39,0),1.49, sides=8)
    s.tube(H,V(0,.39,0),V(0,.46,0),1.48, sides=8)
    s.box(S,V(-.42,1.23,.15), (1.36,1.5,1.52))
    s.box(W,V(-.47,1.61,.15), (1.4,.72,1.56))
    s.tube(W,V(-.47,1.94,.15),V(-.47,2.15,.15),.63,.56,24)
    optic(s,V(-.47,2.15,.15),Y,.5)
    s.box(C,V(.76,1.14,.1),(.88,1.32,1.39))
    s.tube(S,V(.76,1.71,.05),V(.76,2,.05),.4,sides=18)
    optic(s,V(.76,2,.05),Y,.32)
    for zz in (-1,1):
        s.box(W,V(.42,.92,zz*1.04),(.94,.89,.08))
        s.beam(A,V(-.95,.4,zz*.9),V(-.15,1.54,zz*.93),.052)
        s.beam(A,V(.41,.42,zz*1.1),V(1.05,1.91,zz*.68),.07)
    s.part = 'Deployed shield'
    a, b = V(-1.18,.4,0),V(-2.38,.4,0)
    s.box(A,(a+b)/2,(1.2,.09,2.2))
    s.box(C,(a+b)/2+Y*.053,(1.16,.02,2.12))
    for zz in [-1,1]:
        s.beam(A,V(-1,-.02,zz*.76),V(-2.3,.36,zz*.95),.042)
    s.part = 'Solar wing root'
    s.tube(A,V(1,-1.81,0),V(1.75,-1.81,0),.18,sides=16)
    s.box(S,V(1.75,-1.81,0),(.53,.19,2.33))
    for zz in [-1,1]:
        s.beam(A,V(1.49,-1.81,0),V(1.97,-1.81,zz*1.05),.064)
    panel_wing(s,1.98,11.78,2.4,4,LC,-1.81,.27,.085)
    s.export('eo')


def remnant():
    # A deliberately fictional, closed, passive shell with visual aging only.
    s = Shape('Generic inert orbital remnant / not a specific vehicle')
    s.part = 'Illustrative spent shell'
    s.tube(T,V(0,-2.94,0),V(0,2.94,0),1.05,sides=48)
    for y in [-2.93,-2.58,-1.31,.03,1.32,2.59,2.93]:
        s.tube(H if abs(y)>2.9 else A,V(0,y-.038,0),V(0,y+.038,0),1.064,sides=48)
    for sign in [-1,1]:
        s.tube(H, V(0,sign*2.98,0),V(0,sign*3,0),1.04,sides=48)
        s.tube(C, V(0,sign*3.001,0),V(0,sign*3.02,0),.91,sides=48)
    s.part = 'Paint and weathering'
    for i in range(16):
        a = TAU*i/16
        v = V(math.cos(a),0,math.sin(a))
        u = np.cross(Y,v)
        s.box(A,v*1.051,(.013,5.8,.01),[u,Y,v])
        if i%2 == 0:
            s.box(H,v*1.053+Y*2.75,(.24,.23,.012),[u,Y,v])
        if i in (3,4,5,12):
            s.box(U,v*1.054-Y*2.76,(.25,.16,.013),[u,Y,v])
    s.export('rocket')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    weather()
    observation()
    remnant()
