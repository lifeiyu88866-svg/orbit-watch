"""Generate four original, metre-scale civil spacecraft illustrations.

Run from anywhere with Python 3.10+, numpy and Pillow. No external textures,
network, or Blender needed. Geometry is Y up; lit array faces point toward +Z.
See docs/models-comms.md for references and the interpretation of dimensions.
"""
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from math import sin, cos, pi, sqrt
import struct, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / 'public' / 'models'
TAU = 2*pi

def texture(kind):
    if kind == 'pv':
        # One atlas per panel: inset clipped cells and thin bus bars.
        im = Image.new('RGB', (512, 512), (99, 119, 146))
        draw = ImageDraw.Draw(im)
        for j in range(8):
            for i in range(6):
                x, y, w, h = i*85+2, j*64+2, 82, 60
                k = ((17*i+13*j) % 5)*3
                draw.polygon([(x+5,y),(x+w-5,y),(x+w,y+5),(x+w,y+h-5),
                              (x+w-5,y+h),(x+5,y+h),(x,y+h-5),(x,y+5)],
                             fill=(20+k,39+k,78+2*k))
                for v in range(5,h-2,4):
                    draw.line((x+3,y+v,x+w-3,y+v),fill=(43+k,66+k,116+k))
                for u in (17,41,65):
                    draw.line((x+u,y+1,x+u,y+h-1),fill=(115,135,171))
        draw.rectangle((0,0,511,511),outline=(187,192,188),width=3)
    elif kind == 'mesh':
        im = Image.new('RGBA', (512,512), (163,103,35,0))
        draw = ImageDraw.Draw(im)
        for n in range(-512,1024,10):
            draw.line((n,0,n+512,512),fill=(222,164,74,255),width=2)
            draw.line((n,0,n-512,512),fill=(178,111,34,255),width=2)
    elif kind == 'foil':
        rng = np.random.default_rng(48)
        # Folded thermal-blanket relief: deterministic triangulated luminance.
        im = Image.new('L', (256,256))
        draw = ImageDraw.Draw(im)
        grid = {(i,j):(i*16+int(rng.integers(-6,7)), j*16+int(rng.integers(-6,7)))
                for i in range(-1,18) for j in range(-1,18)}
        for j in range(-1,17):
            for i in range(-1,17):
                a,b,c,d = grid[i,j], grid[i+1,j], grid[i+1,j+1], grid[i,j+1]
                draw.polygon([a,b,c], fill=int(rng.integers(126,249)))
                draw.polygon([a,c,d], fill=int(rng.integers(106,242)))
        im = im.filter(ImageFilter.GaussianBlur(1.4)).convert('RGB')
    buf=BytesIO(); im.save(buf,format='PNG',optimize=True)
    return buf.getvalue()

# Display-referred hex converted to linear factors for glTF.
MATS = {
  'Aluminium': ('b6c3cf',.5,.33), 'Edge': ('e3ecf0',.36,.3),
  'Graphite': ('303b4d',.27,.5), 'Carbon': ('161f2b',.15,.5),
  'Ceramic': ('ebebdf',.07,.56), 'Gold': ('d79845',.58,.34),
  'Kapton': ('ffbf56',.41,.46,'foil'), 'Silver blanket': ('e0e7e7',.42,.44,'foil'),
  'Cells': ('ffffff',.16,.3,'pv'), 'Woven mesh': ('ffffff',.25,.48,'mesh'),
  'Lens': ('285477',.4,.16), 'Amber': ('b66224',.36,.41),
}
def unit(a):
    a=np.array(a,float);return a/np.linalg.norm(a)

class Scene:
    def __init__(self,name):
        self.name=name
        self.groups=defaultdict(lambda:defaultdict(lambda:[[],[],[],[]]))
        self.group='Platform'

    def face(self,m,points,normal=None,uv=None):
        v,n,t,f=self.groups[self.group][m]
        ix=len(v)
        a=np.asarray(points,float)
        if normal is None:
            normal=unit(np.cross(a[1]-a[0],a[2]-a[0]))
        v.extend(a); n.extend([normal]*len(a))
        t.extend(uv if uv is not None else [(0,1),(1,1),(1,0),(0,0)][:len(a)])
        f.extend([ix,ix+1,ix+2])
        if len(a)==4:f.extend([ix,ix+2,ix+3])

    def box(self,p,d,m):
        x,y,z=p; a,b,c=[i/2 for i in d]
        v=[(x+u*a,y+v*b,z+w*c) for w in (-1,1) for v in (-1,1) for u in (-1,1)]
        for idx in [(4,5,7,6),(1,0,2,3),(0,4,6,2),(5,1,3,7),(6,7,3,2),(0,1,5,4)]:
            self.face(m,[v[i] for i in idx])

    def plane(self,x,y,z,w,h,m):
        self.face(m,[(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)])

    def rod(self,p,q,r,m,N=8,r2=None,caps=True):
        p=np.asarray(p); q=np.asarray(q); ax=unit(q-p)
        u=unit(np.cross(ax,(0,0,1) if abs(ax[2])<.9 else (0,1,0)))
        v=np.cross(ax,u); r2=r if r2 is None else r2
        def vec(i):return u*cos(TAU*i/N)+v*sin(TAU*i/N)
        for i in range(N):
            a,b=vec(i),vec(i+1)
            self.face(m,[p+r*a,p+r*b,q+r2*b,q+r2*a])
            if caps:
                self.face(m,[p,p+r*b,p+r*a],-ax)
                self.face(m,[q,q+r2*a,q+r2*b],ax)

    def disc(self,x,y,z,r,h,m,N=24):
        self.rod((x,y,z-h/2),(x,y,z+h/2),r,m,N)

    def export(self,key):
        data = bytearray()
        doc={'asset':{'version':'2.0','generator':'Orbit Watch civil exterior studies 1.0'},
             'scene':0,'scenes':[{'name':self.name,'nodes':[]}],'nodes':[], 'meshes':[],
             'materials':[], 'accessors':[], 'bufferViews':[], 'textures':[], 'images':[]}
        def view(raw,target=None):
            data.extend(b'\0'*(-len(data)%4))
            d={'buffer':0,'byteOffset':len(data),'byteLength':len(raw)}
            if target:d['target']=target
            doc['bufferViews'].append(d);data.extend(raw)
            return len(doc['bufferViews'])-1

        def acc(a,kind,indices=False):
            a=np.asarray(a,dtype='<u2' if indices else '<f4')
            assert np.isfinite(a).all()
            d={'bufferView':view(a.tobytes(),34963 if indices else 34962),
               'componentType':5123 if indices else 5126,'count':len(a),'type':kind}
            if kind=='VEC3':
                d.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
            doc['accessors'].append(d);return len(doc['accessors'])-1

        mats={}; textures={}; bounds=[]; tris=0
        for group,geo in self.groups.items():
            prim=[]
            for m,(v,n,uv,idx) in geo.items():
                assert len(v)<=65535 and max(idx)<len(v)
                if m not in mats:
                    col,metal,rough,*tex=MATS[m]
                    pbr={'baseColorFactor':[(int(col[i:i+2],16)/255)**2.2 for i in (0,2,4)]+[1],
                         'metallicFactor':metal,'roughnessFactor':rough}
                    mat={'name':m,'pbrMetallicRoughness':pbr}
                    if tex:
                        kind=tex[0]
                        if kind not in textures:
                            textures[kind]=len(doc['textures'])
                            doc['images'].append({'bufferView':view(texture(kind)),'mimeType':'image/png','name':kind})
                            doc['textures'].append({'source':len(doc['images'])-1})
                        pbr['baseColorTexture']={'index':textures[kind]}
                        if kind=='mesh':mat.update(alphaMode='MASK',alphaCutoff=.25,doubleSided=True)
                    if m=='Cells':mat['doubleSided']=True
                    mats[m]=len(doc['materials']); doc['materials'].append(mat)
                attrs={'POSITION':acc(v,'VEC3'),'NORMAL':acc(n,'VEC3')}
                if len(MATS[m])>3:attrs['TEXCOORD_0']=acc(uv,'VEC2')
                prim.append({'attributes':attrs, 'indices':acc(idx,'SCALAR',True),'material':mats[m]})
                bounds.extend(v);tris+=len(idx)//3
            doc['scenes'][0]['nodes'].append(len(doc['nodes']))
            doc['nodes'].append({'name':group,'mesh':len(doc['meshes'])})
            doc['meshes'].append({'name':group,'primitives':prim})
        data.extend(b'\0'*(-len(data)%4))
        doc['buffers']=[{'byteLength':len(data)}]
        raw=json.dumps(doc,separators=(',',':')).encode()
        raw+=b' '*(-len(raw)%4)
        # Header plus JSON/BIN chunk headers (little-endian).
        out=struct.pack('<4sIII4s',b'glTF',2,28+len(raw)+len(data),len(raw),b'JSON')+raw+struct.pack('<I4s',len(data),b'BIN\0')+data
        (OUT/(key+'.glb')).write_bytes(out)
        print(key, 'm:',np.round(np.ptp(bounds,axis=0),5),'triangles:',tris,'bytes:',len(out))

def wings(s,span,base,height,count,arm,depth=0):
    for sign in (-1,1):
        s.group='Port solar array' if sign<0 else 'Starboard solar array'
        armend=base+arm; w=(span/2-armend)/count
        k=min(w,height)/42
        s.rod((sign*base,0,depth),(sign*armend,0,depth),k*1.8,'Graphite',12)
        for j in (-1,1):
            s.rod((sign*(base+arm*.14),0,depth),(sign*armend,j*height*.37,depth),k*.50,'Aluminium',6)
        for i in range(count):
            x=sign*(armend+w*(i+.5))
            s.box((x,0,depth),(w-1.2*k,height,1.2*k),'Aluminium')
            for face in (-1,1):
                s.plane(x,0,depth+face*.65*k,w-2.4*k,height-1.3*k,'Cells')
            for j in (-1,1):
                s.box((x,j*(height*.5-.38*k),depth),(w-1.2*k,k*.7,k*1.65),'Graphite')
                s.box((sign*(armend+w*i),j*height*.26,depth),(k*1.7,k*2.3,k*1.55),'Gold')
            for j in (-1,1):
                s.box((x+j*w/6,0,depth+k*.71),(k*.27,height-k*1.4,k*.12),'Edge')
        # flush end cap to match the documented deployed span
        s.box((sign*(span/2-k*.3),0,depth),(k*.6,height,1.2*k),'Graphite')

def bus(s,w,h,d,main):
    s.group='Bus • structural rails and thermal blankets'
    s.box((0,0,0),(w*.99,h*.99,d*.99),main)
    k=min(w,h,d)/30
    for x in (-1,1):
        for y in (-1,1):
            s.box((x*(w-k)/2,y*(h-k)/2,0),(k,k,d),'Edge')
            s.box((x*(w-k)/2,0,y*(d-k)/2),(k,h,k),'Aluminium')
            s.box((0,y*(h-k)/2,x*(d-k)/2),(w,k,k),'Aluminium')
        for j in (-.31,0,.31):
            s.box((x*w*.5,h*j,0),(k*.45,h*.27,d*.79),'Graphite')
            for i in range(5):
                s.box((x*(w/2+k*.32),h*(j+(i-2)*.048),0),(k*.32,h*.032,d*.74),'Aluminium')
    for j in (-1,1):
        s.box((0,0,j*d*.50),(w*.90,h*.91,k*.63),'Graphite')
        for y in (-1,1):
            s.box((0,y*h*.226,j*(d*.50+k*.43)),(w*.86,h*.436,k*.28),main)
        for x in (-1,1):
            for y in (-1,1):
                s.disc(x*w*.41,y*h*.418,j*(d*.5+k*.75),k*.73,k*.53,'Edge',10)

def dish(s,x,y,z,r,shade='Ceramic',mesh=False):
    # shallow concave reflector, rings and splayed ribs, facing +Z
    def pt(u,a):return (x+r*u*cos(a), y+r*u*sin(a), z+r*.25*u*u)
    def uv(p): return ((p[0]-x)/(2*r)+.5,(p[1]-y)/(2*r)+.5)
    N=48
    for i in range(N):
        a=TAU*i/N;b=TAU*(i+1)/N
        for j in range(6):
            u,v=j/6,(j+1)/6
            ps=[pt(u,a),pt(v,a),pt(v,b)]
            if j:ps.append(pt(u,b))
            s.face('Woven mesh' if mesh else shade,ps,uv=[uv(p) for p in ps])
            if not mesh:s.face('Graphite',list(reversed(ps)))
        for level in ([.5,1] if mesh else [1]):
            s.rod(pt(level,a),pt(level,b),r*(.012 if level==1 else .005),'Gold' if mesh else 'Aluminium',5,caps=False)
        if i%3==0:
            for k in range(3):
                s.rod(pt(k/3,a),pt((k+1)/3,a),r*.006,'Gold' if mesh else 'Aluminium',5,caps=False)
        if mesh:
            btm=lambda t:(x+r*cos(t),y+r*sin(t),z+.135*r)
            s.rod(btm(a),btm(b),r*.009,'Aluminium',5,caps=False)
            s.rod(btm(a),pt(1,b),r*.006,'Edge',5,caps=False)
            if i%2==0:s.rod(btm(a),pt(1,a),r*.007,'Gold',5,caps=False)
    s.disc(x,y,z,r*.098,r*.09,'Graphite',16)
    if not mesh:
        tip=(x,y,z+r*.66)
        for i in range(3):
            s.rod(pt(.8,TAU*i/3),tip,r*.015,'Aluminium',6)
        s.disc(x,y,z+r*.65,r*.082,r*.14,'Gold',16)

def build_cube():
    s=Scene('3U CubeSat • representative exterior')
    s.box((0,0,0),(.092,.327,.092),'Graphite')
    for u in (-1,1):
        for v in (-1,1):
            s.box((u*.046,0,v*.046),(.008,.340,.008),'Edge')
            for j in (-1,1):
                s.box((0,u*.161,v*.045),(.092,.006,.008),'Aluminium')
        for j in (-.105,0,.105):
            s.box((0,j,u*.0465),(.080,.097,.002),'Gold')
            s.plane(0,j,u*.0477,.077,.094,'Cells')
            s.face('Cells',[(u*.0468,j-.047,-.039),(u*.0468,j+.047,-.039),
                            (u*.0468,j+.047,.039),(u*.0468,j-.047,.039)])
        for j in range(-6,7):
            s.disc(u*.046,j*.025,.0501,.0015,.0004,'Graphite',8)
    for sign in (-1,1):
        s.group='End plate '+str(sign)
        s.box((0,sign*.164,0),(.086,.004,.086),'Kapton')
        s.box((0,sign*.166,0),(.062,.003,.062),'Carbon')
        s.rod((0,sign*.167,0),(0,sign*.169,0),.023,'Ceramic',24)
    s.export('cubesat')

def build_nav():
    s=Scene('Galileo first-generation inspired navigation satellite')
    bus(s,1.2,2.7,1.1,'Silver blanket')
    wings(s,13,.6,1.47,3,.61)
    s.group='Navigation deck'
    s.disc(0,.46,.61,.518,.085,'Graphite',40)
    s.disc(0,.46,.675,.482,.055,'Ceramic',40)
    for i in range(12):
        t=TAU*i/12
        s.disc(.448*cos(t),.46+.448*sin(t),.708,.019,.018,'Aluminium',8)
    s.disc(-.21,-.49,.655,.232,.15,'Gold')
    s.disc(-.21,-.49,.744,.194,.045,'Ceramic')
    s.box((.28,-.55,.627),(.3,.44,.09),'Carbon')
    for i in range(3):
        for j in range(4):
            s.disc(.28+(i-1)*.081,-.55+(j-1.5)*.087,.685,.036,.032,'Lens',10)
    for j in (-1,1):
        s.disc(j*.302,-1,.638,.115,.147,'Aluminium')
        s.disc(j*.302,-1,.718,.087,.053,'Gold')
    s.export('navsat')

def build_telecom():
    s=Scene('Alphasat-inspired geostationary communications satellite')
    bus(s,3.0,6.75,2.91,'Kapton')
    wings(s,40,1.5,3.06,5,1.15,-.56)
    s.group='Payload face'
    for x in (-.68,.68):
        for y in (-1.88,-.42,.97):
            s.box((x,y,1.59),(1.16,1.28,.14),'Silver blanket')
            for i in range(6):
                s.box((x,y+(i-2.5)*.182,1.67),(.94,.079,.051),'Aluminium')
    for i in (-1,0,1):
        for j in (-1,0,1):
            s.disc(.44*i,2.43+j*.42,1.74,.18,.54,'Graphite',12)
            s.disc(.44*i,2.43+j*.42,2.035,.148,.08,'Gold',12)
    s.group='Deployable reflector • mesh and perimeter truss'
    dish(s,0,10.5,1.5,5.5,mesh=True)
    s.group='Reflector boom'
    for u in (-1,1):
        s.rod((u*1.25,2.73,-1),(u*1.1,5.45,1.82),.095,'Aluminium')
        s.rod((u*1.25,2.73,-1),(0,8.82,1.7),.08,'Graphite')
        s.rod((u*1.1,5.45,1.82),(0,8.82,1.7),.06,'Aluminium')
    s.rod((0,8.82,1.7),(0,10.5,1.4),.1,'Aluminium')
    s.export('comsat')

def build_relay():
    s=Scene('TDRS KLM-inspired civil data relay satellite')
    bus(s,2.5,2.5,2.5,'Kapton')
    wings(s,21,1.25,2.53,3,.95,-.19)
    s.group='Relay face'
    s.box((0,0,1.39),(1.86,1.91,.16),'Aluminium')
    s.box((0,0,1.49),(1.77,1.83,.10),'Carbon')
    for i in range(-3,4):
        for j in range(-3,4):
            if abs(i)+abs(j)<=5:
                s.disc(.238*i,.24*j,1.585,.086,.125,'Gold',10)
                s.disc(.238*i,.24*j,1.65,.062,.015,'Graphite',10)
    for sign in (-1,1):
        s.group='Reflector '+('A' if sign==1 else 'B')
        cy=sign*4.524
        for j in (-1,1):
            s.rod((j*.97,sign*1.05,-.65),(j*.36,cy,.99),.075,'Aluminium')
            s.rod((j*.97,sign*1.05,.81),(j*.36,cy,.99),.068,'Graphite')
        s.rod((0,cy,.88),(0,cy,1.3),.34,'Gold')
        dish(s,0,cy,1.3,2.249,'Silver blanket')
    s.export('relay')

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    build_cube();build_nav();build_telecom();build_relay()
