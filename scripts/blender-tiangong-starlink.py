"""Rebuild two illustrated spacecraft in metres. Blender 4.3:
blender --background --factory-startup --python scripts/blender-tiangong-starlink.py
Sources, coordinate conventions and limitations: docs/models-tiangong-starlink.md.
"""
import math, os, tempfile, zlib, struct
from pathlib import Path
import bpy
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[1] / "public" / "models"
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
O = V((0, 0, 0))
TAU = math.tau
sin, cos = math.sin, math.cos
materials = {}
groups = {}

def material(key, rgb, metal=0.12, rough=0.44):
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    node = m.node_tree.nodes.get('Principled BSDF')
    linear = tuple(((value / 255 + .055) / 1.055) ** 2.4 for value in rgb)
    node.inputs['Base Color'].default_value = (*linear, 1.)
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    materials[key] = m
    return m

def pv_texture(key, steel):
    # Original repeatable texture: busbars, gaps and clipped-corner cells.
    m = material(key, (255,255,255), .29, .30)
    size = 512
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t+d))
    out = bytearray()
    for y in range(size):
        out.append(0)
        for x in range(size):
            u, v = x % 32, y % 32
            t = (5 * (x//32) + 13 * (y//32)) % 11
            col = (24+t, 44+t, 64+t) if steel else (31+t, 51+t, 102+t*2)
            if u == 0 or v == 0: col = (56,67,74) if steel else (93,94,114)
            if min(u,32-u) + min(v,32-v) < 4: col = (9,17,29)
            if u in (8,24): col = (64,81,92) if steel else (75,94,141)
            if x%128 < 2 or y%256 < 2: col = (118,134,135) if steel else (177,144,83)
            out.extend(col)
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))
           + chunk(b'IDAT',zlib.compress(bytes(out),9)) + chunk(b'IEND',b''))
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / (key+'.png')
        f.write_bytes(png)
        img = bpy.data.images.load(str(f))
        img.pack()
    tex = m.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = img
    m.node_tree.links.new(tex.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])

def group(name):
    global current
    current = groups.setdefault(name, [[], [], [], [], []])

def face(points, mat, smooth=False, uv=None):
    verts, faces, names, shades, coords = current
    offset = len(verts)
    verts.extend(points)
    faces.append(list(range(offset, len(verts))))
    names.append(mat)
    shades.append(smooth)
    coords.extend(uv or [(0., 0.)]*len(points))

def box(p, w, d, h, mat, a=X, b=Y, c=Z, topUV=None):
    # a,b,c are a right-handed, orthonormal local basis.
    u, v, t = a*(w*.5), b*(d*.5), c*(h*.5)
    q = [p-u-v-t,p+u-v-t,p+u+v-t,p-u+v-t,p-u-v+t,p+u-v+t,p+u+v+t,p-u+v+t]
    for ids in [(0,3,2,1),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
        face([q[i] for i in ids],mat)
    face(q[4:], topUV[0] if topUV else mat, uv=topUV[1] if topUV else None)

def pipe(p, q, r, mat, n=12, end=None):
    axis = (q-p).normalized()
    a = axis.cross(Z if abs(axis.z)<.95 else Y).normalized()
    b = axis.cross(a)
    dirs = [a*cos(i*TAU/n)+b*sin(i*TAU/n) for i in range(n)]
    lo = [p+e*r for e in dirs]
    hi = [q+e*(r if end is None else end) for e in dirs]
    face(lo[::-1],mat)
    face(hi,mat)
    for i in range(n):
        j=(i+1)%n
        face([lo[i],lo[j],hi[j],hi[i]],mat,True)

def shell(p, axis, start, stop, r, mat='Ivory', end=None, n=36):
    pipe(p+axis*start, p+axis*stop, r, mat, n, end)

def fittings(p, axis, radius, length):
    # Raised insulation seams and handrails on visible quadrants of a drum.
    radial = axis.cross(Z)
    for i in range(8):
        e=Z*cos(i*TAU/8)+radial*sin(i*TAU/8)
        base = p+e*(radius+.005)
        pipe(base,base+axis*length,.024,'Alloy',6)
        if i not in (1, 7, 3, 5): continue
        for k in range(3):
            t0, t1 = length*(k+.13)/3, length*(k+.87)/3
            a,b = base+axis*t0,base+axis*t1
            pipe(a+e*.105,b+e*.105,.021,'Handrail',6)
            for v in (a,b): pipe(v,v+e*.115,.026,'Alloy',6)

def flange(p, axis, r, accent=False):
    shell(p,axis,-.065,.065,r,'Alloy')
    shell(p,axis,-.021,.021,r+.019,'Blue' if accent else 'Graphite')

def hatch(p, axis, r):
    shell(p,axis,0,.14,r,'Alloy')
    shell(p,axis,.14,.165,r*.85,'Graphite')
    shell(p,axis,.165,.185,r*.70,'Ceramic')
    arm = axis.cross(Z if abs(axis.z)<.9 else X).normalized()
    for i in range(8):
        pt = p+axis*.142+(arm*cos(i*TAU/8)+axis.cross(arm)*sin(i*TAU/8))*r*.92
        pipe(pt,pt+axis*.041,.043*r,'Gold',8)

def wing(p, u, v, length, width, boom, friendly, folds, css=True):
    # u points across the blanket; v away from the hinge; w faces the sun.
    w = u.cross(v)
    group(friendly)
    rim='Gold' if css else 'Alloy'
    underside='Blanket' if css else 'Mirror'
    pv='Blue photovoltaic' if css else 'Charcoal photovoltaic'
    edge = .05 if css else .024
    pipe(p-u*.32,p+u*.32,.17 if css else .08,'Alloy')
    if css:
        for sign in (-1,1):
            for side in (-1,1):
                base = p+sign*u*.15+side*w*.12
                tip = p+v*boom+u*sign*width*.31+w*side*.045
                pipe(base,tip,.052,'Alloy',8)
        pipe(p,p+v*boom,.083,'Graphite')
    else:
        for s in (-1,1):
            a=p+s*u*(width*.35)
            pipe(a,a+v*boom,.036,'Graphite')
            pipe(a+v*boom-u*.11,a+v*boom+u*.11,.048,'Alloy')
    p = p+v*boom
    for j in range(folds):
        d = length/folds
        tile = p+v*((j+.5)*d)
        for sign in (-1,1):
            c = tile + u*sign*width*.25
            uv=[(0,0),(1,0),(1,d/(width*.5)),(0,d/(width*.5))]
            box(c,width*.5-edge*1.2,d-edge*.35,edge*.48,underside,u,v,w,(pv,uv))
        if j % 4 == 0:
            box(p+v*(d*j)-w*edge*.55,width,edge*.75,edge*.8,rim,u,v,w)
    for x in (-1, 0, 1):
        box(p+u*x*(width-edge)*.5+v*length*.5,edge,length,edge,rim if x else 'Alloy',u,v,w)
    for d in (0,length):
        box(p+v*d,width,edge*2.,edge*1.6,'Alloy',u,v,w)

def tiangong():
    group('Tianhe / node and ports')
    # Node centred at origin; Tianhe extends toward -Y; the laboratories form the crossbar.
    for i in range(14):
        a,b = (i/14-.5)*math.pi, ((i+1)/14-.5)*math.pi
        shell(O, Y, 1.54*sin(a), 1.54*sin(b), max(.001,1.54*cos(a)),'Ceramic',max(.001,1.54*cos(b)),24)
    for axis in (X,-X,Y,-Z,Z):
        shell(O,axis,1.16,1.615,1.01,'Ivory')
        hatch(axis*1.615,axis,1.03)
    group('Tianhe / core')
    axis=-Y
    for a,b,r,r2,material_name in [
        (1.1,1.85,1.08,1.55,'Alloy'),(1.85,6.55,1.65,1.65,'Ivory'),
        (6.55,7.34,1.65,2.10,'Ceramic'),(7.34,12.2,2.10,2.10,'Ivory'),
        (12.2,12.97,2.10,1.73,'Ceramic'),(12.97,14.2,1.73,1.65,'Alloy'),
        (14.2,14.615,1.65,1.09,'Ivory')]:
        shell(O,axis,a,b,r,material_name,r2)
    hatch(axis*14.615,axis,1.04)
    for a,b,r in [(1.91,6.45,1.65),(7.43,12.1,2.10)]:
        fittings(axis*a,axis,r,b-a)
        for x in (a,(a+b)*.5,b): flange(axis*x,axis,r+.024,x==a)
    for sign in (-1,1):
        box(axis*9.8+Z*2.02+X*sign*.52,.78,3.36,.145,'Ceramic')
        for i in range(11):
            box(axis*(8.34+i*.288)+Z*2.096+X*sign*.52,.72,.029,.013,'Alloy')
        wing(axis*11.92+X*sign*2.05, -Y*sign,X*sign,13.4,5,.71,
             'Tianhe / flexible wing '+('A' if sign>0 else 'B'),12)
        group('Tianhe / core')
    group('Tianhe / external arm')
    joints=[V((.8,-6.1,1.55)),V((1.2,-6.2,2.64)),V((3.11,-3.66,3.34)),
            V((5.9,-2.24,2.6)),V((6.82,-1.06,2.4))]
    for i,(a,b) in enumerate(zip(joints,joints[1:])):
        pipe(a,b,.147,'Ivory')
        pipe(a-Z*.20,a+Z*.20,.264,'Graphite')
        pipe(a+Z*.20,a+Z*.25,.215,'Gold')
    hatch(joints[-1],Z,.24)
    for sign, length, name in [(1,17.90,'Wentian'),(-1,17.88,'Mengtian')]:
        group(name+' / pressure shell')
        axis=sign*X
        base=axis*1.80
        def loc(d): return base+axis*d
        def drum(a,b,r,m='Ivory',r2=None): shell(base,axis,a,b,r,m,r2)
        drum(0,.53,1.01,'Alloy')
        drum(.53,1.44,1.04,'Ceramic',2.10)
        drum(1.44,8.14,2.1)
        fittings(loc(1.55),axis,2.1,6.47)
        for x in (1.53,3.8,6.08,8.04): flange(loc(x),axis,2.125,x==1.53)
        if sign>0:
            drum(8.14,8.68,2.10,'Ceramic',1.69)
            drum(8.68,11.87,1.69,'Ivory')
            flange(loc(8.81),axis,1.72)
            hatch(loc(10.01)+Z*1.46,Z,.88)
            for j in range(3):
                a=loc(8.43+j*1.04)-Y*1.74
                box(a,.92,.42,1.02,'Alloy')
                box(a-Y*.225,.76,.04,.82,'Gold')
            drum(11.87,12.55,1.69,'Ceramic',1.38)
        else:
            drum(8.14,11.96,2.055,'Ivory')
            drum(11.96,12.55,2.055,'Ceramic',1.38)
            for s in (-1,1):
                box(loc(10.11)+s*Y*2.26,3.56,1.33,.19,'Ceramic')
                for i in range(4):
                    box(loc(8.84+i*.82)+s*Y*2.41+Z*.176,.66,.76,.20,'Alloy')
            box(loc(10.0)+Z*2.03,2.39,1.28,.19,'Alloy')
            box(loc(10.0)+Z*2.14,2.19,1.08,.04,'Ceramic')
        group(name+' / resource section')
        drum(12.55,14.39,1.38,'Alloy')
        drum(14.39,14.96,1.38,'Ivory',.48)
        drum(14.96,length,.32,'Graphite')
        for side in (-1,1):
            for z in (-1,1):
                v=Y*(.48*side)+Z*(.48*z)
                pipe(loc(14.65)+v,loc(length-.18)+v,.058,'Alloy',8)
                pipe(loc(14.7)+v,loc(length-.17)+v-Y*(.96*side),.042,'Alloy',8)
        for x in (15.02,16.3,length-.38):
            box(loc(x),.095,1.07,1.07,'Alloy')
        for side in (-1,1):
            wing(loc(length-.49)+side*Y*.45,X*side,Y*side,23,6,4.16,
                 name+' / flexible wing '+('A' if side>0 else 'B'),20)

def starlink():
    group('V2 Mini / low profile bus')
    box(O,4.1,2.70,.274,'Graphite')
    box(Z*.147,4.03,2.62,.026,'Mirror')
    box(-Z*.147,4.03,2.62,.026,'Graphite')
    for sign in (-1,1):
        box(X*sign*2.033,.034,2.7,.32,'Alloy')
        box(Y*sign*1.33,4.1,.04,.32,'Alloy')
        for j in range(7):
            y=(j-3)*.39
            box(X*sign*2.049+Y*y,.009,.273,.188,'Graphite')
        for j in range(7):
            x=(j-3)*.59
            box(Y*sign*1.351+X*x,.422,.012,.149,'Graphite')
    group('V2 Mini / outer surface panels')
    for i in range(4):
        for j in range(3):
            centre=X*((i-1.5)*.983)+Y*((j-1)*.847)
            box(centre+Z*.163,.959,.823,.012,'Blanket' if (i+j)%3==0 else 'Mirror')
            box(centre-Z*.161,.937,.806,.023,'Antenna surface')
            for s in (-1,1):
                box(centre+Z*.172+X*s*.447,.012,.767,.009,'Alloy')
        for s in (-1,1):
            box(X*((i-1.5)*.983)+Y*s*1.29+Z*.182,.147,.046,.035,'Gold')
    for sign in (-1,1):
        wing(Y*sign*1.35,X*sign,Y*sign,12.8,4.1,.148,
             'V2 Mini / solar array '+('A' if sign>0 else 'B'),16,False)

def emit(key, length_note):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.scene.unit_settings.scale_length=1
    root=bpy.data.objects.new(key+' / metres', None)
    root['visualization']=length_note
    bpy.context.collection.objects.link(root)
    for name,(verts,faces,names,shades,coords) in groups.items():
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],faces)
        keys=list(dict.fromkeys(names))
        for k in keys: mesh.materials.append(materials[k])
        uv=mesh.uv_layers.new(name='Cell grid')
        for poly,mat in zip(mesh.polygons,names):
            poly.material_index=keys.index(mat)
        for i,loop in enumerate(mesh.loops): uv.data[i].uv=coords[loop.vertex_index]
        # Keep creases on seams. The facets on round shells are deliberate.
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent=root
    bpy.ops.export_scene.gltf(filepath=str(ROOT/(key+'.glb')),export_format='GLB',
        export_yup=True,export_extras=True,export_animations=False,export_cameras=False,
        export_lights=False,export_texcoords=True,export_normals=True,export_materials='EXPORT')
    groups.clear()

bpy.ops.wm.read_factory_settings(use_empty=True)
material('Ivory',(234,229,214),.09,.55)
material('Ceramic',(193,206,214),.16,.38)
material('Alloy',(141,158,167),.64,.32)
material('Gold',(213,146,59),.51,.38)
material('Graphite',(46,58,70),.36,.39)
material('Blue',(39,86,155),.18,.44)
material('Handrail',(239,167,50),.42,.28)
material('Blanket',(113,127,145),.34,.44)
material('Mirror',(156,180,194),.47,.23)
material('Antenna surface',(70,85,98),.27,.48)
pv_texture('Blue photovoltaic',False)
pv_texture('Charcoal photovoltaic',True)
tiangong()
emit('tiangong','Illustration: original wing positions, three-module T configuration; no visiting vehicles.')
starlink()
emit('starlink','Illustrative V2 Mini F9-2; generic surface subdivisions, not a specific catalog object.')
