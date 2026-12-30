"""Wind- and melt-carved seracs, crevasse wall panels and falling blocks. Units: metres."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
reset()
def carve(d, p, seed, k=1.):
    flute = ridged(p*V(1,.13,1), .78/k, 3, .5, seed+1)
    c1, _ = worley(p*V(1,.72,1)+.25*noise(p, .8/k, seed)[..., None], 1.25/k, seed)
    cup = smooth(.0, .62, c1)
    beds = np.sin((p[..., 1]*4.6/k + 1.3*fbm(p, .5/k, 3, .5, seed+6))*2.2)
    d = d - k*(.17*flute + .05*(cup-.6) + .016*beds)
    return d - k*(.045*fbm(p, 3.6/k, 4, .52, seed+2) + .013*ridged(p, 9/k, 3, .5, seed+3))
def serac(seed, w, h, lean, peaks):
    rng = np.random.default_rng(seed)
    cols = []
    for i in range(peaks):
        a = 2*np.pi*i/peaks+rng.uniform(-.5,.5); r = 0 if i == 0 else w*rng.uniform(.38,.62)
        cols.append((r*math.cos(a), r*math.sin(a)*.8, h*(1 if i == 0 else rng.uniform(.5,.86)), w*(.60 if i == 0 else rng.uniform(.34,.48)), rng.uniform(-.2,.2)+lean, rng.uniform(-.16,.16)))
    planes = [(lambda n: n/np.linalg.norm(n))(V(rng.normal(), rng.uniform(-.1,.5), rng.normal())) for _ in range(5)]
    def f(p):
        d = np.full(p.shape[:-1], 1e3, F)
        for x, z, t, r, lx, lz in cols:
            v = np.clip(p[..., 1]/t, -.3, 1.4); rr = r*(1.12-.62*smooth(.0, 1., v)**1.3)
            q = np.stack([(p[...,0]-x-lx*p[...,1]), (p[...,2]-z-lz*p[...,1])], -1)
            tilt = t + .34*q[...,0] - .22*q[...,1]
            col = np.linalg.norm(q*V(1,1.16), axis=-1)-rr
            d = smin(d, smax(col, p[..., 1]-tilt, .55), .5)
        for n in planes: d = smax(d, (p-V(0,h*.42,0))@n - w*.84, .16)
        return carve(d, p, seed)
    return f
def tint(p, n, d_seed, k=1., top=None):
    curv = fbm(p*V(1,.3,1), 1.3/k, 4, .5, d_seed+30); fine = fbm(p, 7/k, 4, .55, d_seed+31)
    c = lerp3(srgb('#6f9fb8'), srgb('#b3cfdb'), smooth(-.45, .5, curv))
    c1, _ = worley(p*V(1,.72,1)+.25*noise(p, .8/k, d_seed)[..., None], 1.25/k, d_seed)
    c = lerp3(c, srgb('#dcebf1'), smooth(.40, .8, c1)*.30)
    c = lerp3(c, srgb('#477f9f'), smooth(.12, .5, -fbm(p, 2.3/k, 4, .5, d_seed+33))*.42)
    band = np.exp(-((np.abs(np.sin((p[...,1]*1.05/k+.9*fbm(p,.35/k,3,.5,d_seed+6))*2.2)))/.05)**2)
    c = lerp3(c, srgb('#6f7f87'), band*.32)
    snow = smooth(.42, .74, n[:, 1]+.20*fine+.10*curv)
    c = lerp3(c, srgb('#f2f6fb'), snow); bubbles = smooth(.35,.6,fbm(p, 26/k, 3, .5, d_seed+35)); c = lerp3(c, srgb('#e8f5fb'), bubbles*.24*(1-snow))
    return c*(1+.09*fine[..., None]), np.clip(.34+.48*snow+.10*fine, .12, .92), snow
parts = []
for name, seed, w, h, lean, n, tris in [('serac_a',4,2.1,5.6,.05,4,3400),('serac_b',19,2.9,4.1,-.06,5,3400),('serac_c',31,1.5,6.6,.12,3,2800),('serac_d',58,3.5,2.9,.02,5,3000)]:
    f = serac(seed, w, h, lean, n); e = w*1.75
    hi = sculpt(name+'_h', lambda p, f=f: np.maximum(f(p), -.8-p[..., 1]), (-e-.4,-.85,-e), (e+1.2,h*1.28,e), .046)
    p, nn = g_points(hi), g_normals(hi); c, r, s = tint(p, nn, seed); paint(hi, c, r, 0, 1-s)
    parts.append((name, hi, low_from(hi, tris, name+'_l')))
# Crevasse wall: 7 m panels, face toward +z, lip at y=0, seamless in x. Snow cornice and icicles hang over the lip.
W = 7.
def wall(p, seed=77):
    a = p[..., 0]*2*np.pi/W; q = np.stack([np.cos(a)*W/(2*np.pi), p[..., 1], np.sin(a)*W/(2*np.pi)+p[..., 2]*.0], -1)
    n1 = fbm(q*V(1,.18,1), .95, 4, .5, seed); n2 = fbm(q, 1.6, 4, .55, seed+3)
    c1, _ = worley(q*V(1,.6,1), 1.1, seed+5)
    y = p[..., 1]
    # Clean calving planes between soft vertical flutes, with annual layers standing slightly proud.
    flute = ridged(q*V(1,.10,1), .62, 3, .5, seed+12); c2, _ = worley(q*V(1,.42,1), .52, seed+15); plates = smooth(.1,.75,c2) - .55*flute
    face = p[..., 2] - (-.10 + .52*n1 + .13*n2 + .05*smooth(0,.65,c1) + .20*plates + .34*smooth(-1,-8.5,y) + .020*np.sin(y*9+4*n1))
    lip = .16+.11*fbm(q*V(1,0,1), .8, 3, .5, seed+9)
    snow = smax(p[..., 2] - (.42+.30*fbm(q*V(1,0,1), 1.1, 3, .5, seed+8) - 1.5*np.clip(-y-.30,0,9)), y-lip-.05*n2, .30)
    snow = smax(snow, -y-1.0, .1)
    ice = np.maximum(face, y+.05)
    drips = np.full(y.shape, 1e3, F); rng = np.random.default_rng(seed)
    for i in range(24):
        x0 = (i+.5+rng.uniform(-.4,.4))*W/24-W/2; L = rng.uniform(.25, 1.75)**1.15; z0 = rng.uniform(.10,.34)
        for dx in (0, W, -W): drips = np.minimum(drips, capsule(p, (x0+dx,-.25,z0), (x0+dx+.02,-.25-L,z0+.02), .062+.016*L, .006)+.012*np.sin(y*21+i))
    d = smin(smin(ice, drips, .11), snow, .10)
    return np.maximum(d, -.75-p[..., 2]), snow, q
hi = sculpt('wall_h', lambda p: np.maximum(np.maximum(wall(p)[0], np.abs(p[..., 0])-W/2), -8.8-p[..., 1]), (-W/2-.1,-8.9,-.85), (W/2+.1,.62,1.55), .044)
p, nn = g_points(hi), g_normals(hi); d, sn, q = wall(p); c, r, s = tint(q*V(1,1,1), nn, 77)
deep = smooth(-1.2,-8, p[:, 1]); c = lerp3(c, c*V(.36,.60,.82), deep*.85); is_snow = smooth(.02,-.02, sn-d-.02)
c = lerp3(c, srgb('#f3f6fb'), is_snow); paint(hi, c, mix(r, .9, is_snow), 0, 1-np.maximum(s, is_snow))
parts.append(('ice_wall', hi, low_from(hi, 5200, 'wall_l')))
for name, seed in (('ice_chunk_a', 91), ('ice_chunk_b', 97)):
    rng = np.random.default_rng(seed); P = [(lambda n: n/np.linalg.norm(n))(rng.normal(size=3)).astype(F) for _ in range(12)]; O = rng.uniform(.45,.85,12)
    def f(p, P=P, O=O, seed=seed):
        d = np.linalg.norm(p, axis=-1)-.95
        for n, o in zip(P, O): d = smax(d, p@n-F(o), .04)
        return d-.045*fbm(p, 2.4, 4, .5, seed)
    hi = sculpt(name+'_h', f, (-1.1,)*3, (1.1,)*3, .03); p, nn = g_points(hi), g_normals(hi); c, r, s = tint(p, nn, seed, .4)
    paint(hi, c, r, 0, 1-s); parts.append((name, hi, low_from(hi, 360, name+'_l')))
bake_set('ice', parts, 2048, extrude=.16, ao=.62, ao_distance=1.3, quality=84, spread=16)
