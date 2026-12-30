"""Expedition dome tent, equipment and the base camp stone. Authored in game axes."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
reset()
ASPHALT = '#1a1e25'
def place(P):  # game axes to Blender
    P = np.asarray(P, F); return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)
def tube_mesh(pts, r, k=12):
    pts = np.asarray(pts, float); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    up = np.array([.31,.92,.24]); A = np.cross(T, up); A /= np.linalg.norm(A, axis=1)[:, None]; B = np.cross(T, A)
    a = np.linspace(0, 2*np.pi, k, endpoint=False); r = np.broadcast_to(np.asarray(r, float), (len(pts),))[:, None, None]
    return pts[:, None] + r*(np.cos(a)[None, :, None]*A[:, None]+np.sin(a)[None, :, None]*B[:, None])
def join(obs, name):
    select(obs, obs[0]); 
    if len(obs) > 1: bpy.ops.object.join()
    obs[0].name = name; return obs[0]
class Kit:
    """High and low meshes built together so thin hardware keeps its shape."""
    def __init__(s): s.hi, s.lo = [], []
    def surface(s, P, c, rough, metal=0, mask=0, step=(4,4), closed=False, seed=1, relief=True):
        P = np.asarray(P, F); hi = grid_surface('h', place(P), closed); p = P.reshape(-1, 3)
        c = np.broadcast_to(np.asarray(c, F).reshape(-1, 3) if np.ndim(c) > 1 else srgb(c)[None], p.shape).copy()
        c *= 1+.12*fbm(p, 34, 3, .5, seed)[..., None]; paint(hi, c, np.asarray(rough, F).reshape(-1) if np.ndim(rough) else rough, metal, np.asarray(mask, F).reshape(-1) if np.ndim(mask) else mask); s.hi.append(hi)
        r = list(range(0, P.shape[0], step[0])); u = list(range(0, P.shape[1], step[1]))
        if r[-1] != P.shape[0]-1: r.append(P.shape[0]-1)
        if not closed and u[-1] != P.shape[1]-1: u.append(P.shape[1]-1)
        s.lo.append(grid_surface('l', place(P[r][:, u]), closed))
    def tube(s, pts, r, c, rough=.5, metal=0, k=12, low=(3,6)):
        P = tube_mesh(pts, r, k); hi = grid_surface('h', place(P), True); paint(hi, np.broadcast_to(srgb(c), (P.size//3, 3)), rough, metal); s.hi.append(hi)
        i = list(range(0, len(P), low[0])); i += [len(P)-1] if i[-1] != len(P)-1 else []
        s.lo.append(grid_surface('l', place(P[i][:, ::max(1, k//low[1])]), True))
    def sdf(s, fn, lo, hi_, h, tris, colour_fn):
        o = sculpt('h', fn, lo, hi_, h); p = g_points(o); c, r, m, k = colour_fn(p, g_normals(o)); paint(o, c, r, m, k); s.hi.append(o); s.lo.append(low_from(o, tris, 'l'))
    def done(s, name): return (name, join(s.hi, name+'_h'), join(s.lo, name+'_l'))

# ---- dome tent. Tint mask marks the coloured fly; a dark lower skirt collects blown snow ----
t = Kit(); H, RX, RZ, SEC = 1.72, 2.05, 1.85, 8
def dome(a, b):
    """a: heading, b: 0 floor to 1 crown. Fabric hangs slack between the eight poles."""
    s = np.abs(np.sin(a*SEC/2)); e = b*np.pi/2
    slack = s**1.35*np.sin(np.pi*np.clip(b, 0, 1))**.75
    r = np.cos(e)**.86*(1-.075*slack)
    x, z = np.sin(a)*r*RX, np.cos(a)*r*RZ; y = np.sin(e)**.92*H*(1-.022*slack)
    q = np.stack([x, y, z], -1)
    fold = .017*fbm(q*V(1,.5,1), 3.3, 4, .5, 3)+.0065*ridged(q*V(1,.42,1), 9, 3, .5, 5)*(.4+s)
    gather = .011*np.exp(-(s/.16)**2)*np.sin(b*92+3*noise(q, 4))
    return q*(1+(fold+gather)[..., None]/np.maximum(np.linalg.norm(q, axis=-1), .2)[..., None])
na, nb = 640, 200
A, B = np.meshgrid(np.linspace(0, 2*np.pi, na, endpoint=False), np.linspace(0, 1, nb))
P = dome(A, B); s = np.abs(np.sin(A*SEC/2)); q = P
skirt = 1-smooth(.215, .222, B+.0*A); sect = np.floor(A/(2*np.pi)*SEC+0.5) % SEC
seam = np.exp(-(s/.035)**2)
snowy = np.clip(smooth(.18, .55, fbm(q, 2.6, 5, .6, 9)+.55*smooth(.75, 1., B)-.15)*.8 + smooth(.09,.0,B)*smooth(-.4,.3,fbm(q, 4, 3, .5, 12)), 0, 1)
ripstop = 1+.045*(np.sin(A*620)*np.sin(B*560))
c = np.ones(P.shape, F)*.80*ripstop[..., None]*(1+.10*fbm(q, 6, 4, .55, 8)[..., None])
c = c*(1-.34*seam[..., None]); c = lerp3(c, srgb(ASPHALT), skirt); band = np.exp(-((B-.235)/.007)**2); c = lerp3(c, srgb('#e9e4d2'), band*.9)
c = lerp3(c, srgb('#eef3f8'), snowy)
t.surface(P, c, .62+.25*snowy, 0, (1-skirt)*(1-snowy)*(1-band), (11, 16), True)
for i in range(SEC):
    a = 2*np.pi*i/SEC; b = np.linspace(.0, .985, 70); pole = dome(np.full(70, a), b)*1.016
    t.tube(pole, .0155, '#20242b', .45, 0, 10, (7, 5))
    for j in range(5, 64, 9): t.tube(pole[j:j+3]*1.004, .027, '#e8e3d2' if j % 2 else '#d9621f', .7, 0, 10, (2, 5))
    foot = pole[0]; out = np.array([foot[0]*1.34, -.02, foot[2]*1.34]); mid = pole[26]
    t.tube(np.linspace(mid, out, 12)+np.array([0,-.05,0])*np.sin(np.linspace(0,np.pi,12))[:, None], .0045, '#e9a52e', .8, 0, 6, (4, 3))
    t.tube([out+[0,.14,0], out+[0,0,0], out*[1.03,1,1.03]+[0,-.16,0]], .012, '#aab4b9', .35, 1, 8, (1, 5))
# Vestibule: an arched hood with a mesh door and zip.
def hood(u, v):
    w = .74*(1-.10*v); a = (u-.5)*np.pi*.98; x = np.sin(a)*w; y = np.maximum(np.cos(a), 0)**.62*(1.18-.30*v)
    z = 1.34 + .98*v + .30*(1-np.clip(y/1.18,0,1))*(1-v); return np.stack([x, y, z], -1)
U, W2 = np.meshgrid(np.linspace(0,1,150), np.linspace(0,1,70)); P = hood(U, W2); P[..., 1] += .012*np.sin(W2*30+U*11)*np.sin(U*np.pi)+.012*fbm(P, 7, 3)
sn = smooth(.12,.5,fbm(P, 3.2, 4, .6, 31)+.35*smooth(.9,1.2,P[...,1])); c = np.ones(P.shape, F)*.78*(1+.1*fbm(P, 9, 3)[..., None]); c = lerp3(c, srgb('#eef3f8'), sn)
t.surface(P, c, .66, 0, 1-sn, (10, 11)); edge = hood(np.linspace(0,1,60), np.ones(60)); t.tube(edge, .021, '#1b1f26', .6, 0, 10, (5, 5)); t.tube(hood(np.linspace(0,1,60), np.zeros(60)+.03)*[1.012,1.012,1], .017, '#e8e3d2', .7, 0, 8, (6,4))
D, E = np.meshgrid(np.linspace(-1,1,90), np.linspace(0,1,90)); top = np.maximum(np.cos(np.arcsin(np.clip(D,-1,1))),0)**.62*.88
P = np.stack([D*.666, E*top, 2.30-.055*np.sin(E*np.pi)*np.cos(D*1.5)+.01*fbm(np.stack([D,E*2,D*0],-1).astype(F), 5, 3)], -1)
mesh_c = np.where((np.abs(np.sin(D*170))*np.abs(np.sin(E*200)) > .42)[..., None], srgb('#2a3038'), srgb('#0b0e13'))
win = (np.abs(np.abs(D)-.42) < .20) & (np.abs(E-.60) < .15); mesh_c = np.where(win[..., None], srgb('#ffd27a'), mesh_c); mesh_c = np.where((win & ((np.abs(np.abs(D)-.42) > .185) | (np.abs(E-.60) > .135)))[..., None], srgb('#c9853a'), mesh_c)
t.surface(P, mesh_c, .75, 0, 0, (9, 9)); z = np.linspace(.02,.86,50); t.tube(np.stack([z*0, z, 2.325-.055*np.sin(z/.88*np.pi)], -1), .009, '#d9d5c4', .4, .8, 8, (7,4))
parts = [t.done('tent')]

# ---- monument stone. Text plate is added at runtime so it stays crisp ----
def stele(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    d = box(p, (0,1.30,0), (.62-.05*0,1.22,.17), .035); d = smax(d, (np.abs(x)-.60+.035*y), .05); d = smax(d, y-2.42-.05*fbm(p, 2.2, 3, .5, 4)+.10*np.abs(x), .05)
    base = box(p, (0,.05,0), (.92,.16,.42), .05); step_ = box(p, (0,.19,0), (.76,.09,.30), .03)
    d = np.minimum(np.minimum(d, base), step_); c1, c2 = worley(p, 3.1, 8)
    return d - .010*fbm(p, 5, 5, .55, 5) - .004*ridged(p, 24, 3, .5, 6) + .010*(1-smooth(0,.05,c2-c1))*smooth(.1,.4,fbm(p,1.6,3,.5,3))
def stele_c(p, n):
    g = fbm(p, 18, 5, .6, 7); c = lerp3(srgb('#4d4a49'), srgb('#6d6862'), smooth(-.4,.5,fbm(p, 2.4, 4, .5, 2)))*(1+.3*g[..., None]); sp = smooth(.45,.6,noise(p, 130, 3)); c = lerp3(c, srgb('#b7b2a8'), sp*.4)
    sn = smooth(.35,.75,n[:,1]+.35*g); return lerp3(c, srgb('#eef3f8'), sn), .72+.1*g, 0, 0
k = Kit(); k.sdf(stele, (-1.05,-.15,-.52), (1.05,2.6,.52), .0095, 2200, stele_c); parts.append(k.done('monument'))

# ---- hard expedition case ----
def case(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    low = box(p, (0,.17,0), (.41,.165,.24), .035); lid = box(p, (0,.385,0), (.425,.062,.255), .035)
    rib = np.minimum(np.abs(np.abs(x)-.20), 9)-.022; ribs = np.maximum(rib, np.minimum(low, lid)-.013); gap = np.abs(y-.331)-.006
    latch = np.minimum(box(np.stack([np.abs(x), y, z], -1), (.20,.335,.262), (.034,.050,.014), .005), 9)
    pull = np.maximum(np.abs(np.hypot((z)/1., (y-.22)*1.5)-.075)-.012, np.abs(np.abs(x)-.432)-.013)
    body = np.maximum(np.minimum(low, lid), -np.maximum(gap, -.02-np.maximum(low, lid)*0-9)); plate = box(p, (0,.19,.241), (.12,.055,.004), .002)
    return dict(body=np.minimum(body, ribs), latch=latch, pull=pull, plate=plate, corner=np.maximum(np.minimum(low, lid)-.007, .60-np.abs(x)-np.abs(z)))
def case_d(p): return np.min(np.stack(list(case(p).values()), -1), -1)-.0016*fbm(p, 14, 4)
def case_c(p, n):
    d = case(p); K = list(d); w = np.argmin(np.stack([d[k] for k in K], -1), -1); g = fbm(p, 11, 5, .6, 21); sc = ridged(p*V(1,.2,1), 60, 3, .6, 2)
    c = np.array([V(.8,.8,.8), srgb('#b9c2c6'), srgb('#1a1d22'), srgb('#e6e1cf'), srgb('#23272e')])[w]; m = np.array([0,1,0,0,0.])[w]; r = np.array([.55,.35,.8,.7,.6])[w]
    chip = smooth(.38,.6,g)*(w == 0); c = c*(1+.14*g[..., None]); c = lerp3(c, srgb('#3a3834'), chip*.7); c = lerp3(c, c*1.35, smooth(.6,.9,sc)*.3)
    bars = (w == 3) & (np.sin(p[:,0]*260+3*np.sin(p[:,0]*90)) > .1) & (np.abs(p[:,1]-.185) < .022); c[bars] = srgb('#17191d')
    sn = smooth(.42,.8,n[:,1]+.5*fbm(p, 5, 4, .6, 40)-.25); c = lerp3(c, srgb('#eef3f8'), sn); return c, r+.2*sn, m*(1-sn), (w == 0)*(1-chip*.7)*(1-sn)
k = Kit(); k.sdf(case_d, (-.47,-.02,-.29), (.47,.47,.31), .0050, 1100, case_c); parts.append(k.done('case'))
# ---- oxygen rack ----
def rack(p):
    d = np.full(p.shape[:-1], 1e3, F); neck = d.copy(); band = d.copy(); valve = d.copy()
    for i in range(3):
        for j in range(2):
            x, z = (i-1)*.172, (j-.5)*.172; r = np.hypot(p[...,0]-x, p[...,2]-z); y = p[...,1]
            d = np.minimum(d, capsule(p, (x,.10,z), (x,.50,z), .074)); neck = np.minimum(neck, np.maximum(r-.030, np.maximum(.55-y, y-.625)))
            band = np.minimum(band, np.maximum(r-.0765, np.abs(y-.40)-.030)); valve = np.minimum(valve, np.minimum(np.maximum(np.abs(r-.030)-.010, np.abs(y-.655)-.010), box(p, (x+.03,.605,z), (.036,.013,.013), .004)))
    fr = np.full(d.shape, 1e3, F)
    for y in (.04,.30): fr = np.minimum(fr, np.maximum(np.abs(box(p, (0,y,0), (.29,.014,.20), .01)*0+np.maximum(np.abs(p[...,0])-.275, np.abs(p[...,2])-.19))-.010, np.abs(p[...,1]-y)-.014))
    return dict(b=d, neck=neck, band=band, valve=valve, fr=fr)
def rack_c(p, n):
    d = rack(p); w = np.argmin(np.stack(list(d.values()), -1), -1); g = fbm(p, 16, 4, .6, 3)
    c = np.array([srgb('#1f7f98'), srgb('#c9d0d2'), srgb('#e9c33a'), srgb('#c23a1e'), srgb('#a9b2b6')])[w]*(1+.2*g[..., None]); m = np.array([0.,1,0,0,1])[w]; r = np.array([.34,.3,.5,.5,.4])[w]
    sn = smooth(.5,.85,n[:,1]+.3*g); return lerp3(c, srgb('#eef3f8'), sn), r+.3*sn, m*(1-sn), 0
k = Kit(); k.sdf(lambda p: np.min(np.stack(list(rack(p).values()), -1), -1), (-.32,-.01,-.23), (.32,.70,.23), .0048, 2400, rack_c); parts.append(k.done('oxygen'))
# ---- cairn of balanced stones ----
rng = np.random.default_rng(5); C = []; y = 0
for i in range(8):
    r = .40-.036*i; h = .085+rng.uniform(-.015,.02); C.append((rng.uniform(-.03,.03), y+h, rng.uniform(-.03,.03), r*rng.uniform(.9,1.1), h, r*rng.uniform(.75,.95), rng.uniform(0,3))); y += h*1.86
def cairn(p):
    d = np.full(p.shape[:-1], 1e3, F)
    for i, (x, yy, z, a, b, c, t) in enumerate(C):
        q = (p-V(x, yy, z)); q = np.stack([q[...,0]*math.cos(t)+q[...,2]*math.sin(t), q[...,1]+.06*q[...,0], q[...,2]*math.cos(t)-q[...,0]*math.sin(t)], -1)/V(a,b,c)
        d = np.minimum(d, ((np.sum(np.abs(q)**3.2, -1)**(1/3.2))-1)*b*.9)
    return d-.010*fbm(p, 6, 4, .55, 4)-.003*ridged(p, 22, 3)
def cairn_c(p, n):
    k = _hash(np.floor(p[:,1]/.165).astype(np.int64), np.zeros(len(p), np.int64), np.zeros(len(p), np.int64), 4); g = fbm(p, 13, 5, .6, 7)
    c = lerp3(srgb('#847564'), srgb('#5f5a55'), k)*(1+.35*g[..., None]); sn = smooth(.45,.8,n[:,1]+.4*g); return lerp3(c, srgb('#eef3f8'), sn), .85, 0, 0
from sculpt import _hash
k = Kit(); k.sdf(cairn, (-.5,-.06,-.5), (.5,1.5,.5), .0085, 1500, cairn_c); parts.append(k.done('cairn'))
bake_set('camp', parts, 2048, extrude=.02, ao=.7, ao_distance=.3, quality=86, spread=6, double=True)
