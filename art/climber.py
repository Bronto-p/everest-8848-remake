"""High-altitude climber as rigid, overlapping segments that the game articulates.

Segment pivots match src/scene/climber.ts: torso at the hips, hood at the neck, upper arm at the
shoulder (hanging down), forearm at the elbow, thigh at the hip and shin at the knee.
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
reset()
WEB, SOFT, METAL, GOLD = '#191d24', '#2a2f38', '#bfc8cc', '#e0a32c'
def clothes(p, seed):
    return -.0042*fbm(p*V(1,1.5,1), 12, 4, .55, seed)-.0018*ridged(p*V(1,1.6,1), 30, 3, .5, seed+7)
def baffled(p, prof, pitch, puff=.010, seed=1, phase=0., squash=1.):
    """Quilted tube around y. prof: [(y, rx, rz, cx, cz)] interpolated smoothly."""
    prof = sorted(prof); Y = [a[0] for a in prof]; y = p[..., 1]
    I = [np.interp(y, Y, [a[k] for a in prof]).astype(F) for k in range(1, 5)]
    x, z = p[..., 0]-I[2], p[..., 2]-I[3]; rx, rz = I[0], I[1]
    k0 = np.sqrt((x/rx)**2+(z/rz)**2); R = np.minimum(rx, rz); a = np.arctan2(x, z)
    f = (y+.006*np.sin(a*3+seed))/pitch+phase; w = np.floor(f); f = f-w
    b = np.sin(np.pi*f)**.45; near = np.exp(-(np.minimum(f, 1-f)/.16)**2)
    gather = np.sin(a*15+w*2.3+2*noise(p, 21, seed))*.5+np.sin(a*27+w*4.1)*.3
    d = (k0-1)*R*.96 - puff*(b-.45) - .0028*near*gather + clothes(p, seed)
    return smax(d, np.maximum(Y[0]-y, y-Y[-1]), .03), np.minimum(f, 1-f)
def strap(p, pts, wide, thick, face):
    """Flat webbing along a curve. face: outward direction function."""
    d, t = polyline(p, curve(pts, 26), 0); n = face
    off = np.abs(p@V(*n)-0*d) if False else 0
    return d-wide, t
class Body:
    def __init__(s): s.items = []
    def add(s, d, c, rough=.75, metal=0., mask=0., seam=None): s.items.append((d, c, rough, metal, mask, seam)); return s
    def dist(s): return np.min(np.stack([i[0] for i in s.items], -1), -1)
    def paint(s, p, n, ob, seed=3, snow=.5):
        w = np.argmin(np.stack([i[0] for i in s.items], -1), -1); g = fbm(p, 26, 4, .55, seed); big = fbm(p, 7, 4, .55, seed+5)
        c = np.array([srgb(i[1]) for i in s.items])[w]; r = np.array([i[2] for i in s.items], F)[w]; m = np.array([i[3] for i in s.items], F)[w]; k = np.array([i[4] for i in s.items], F)[w]
        for j, i in enumerate(s.items):
            if i[5] is not None: c = np.where((w == j)[:, None], c*(1-.45*(1-smooth(.015, .055, i[5])))[..., None], c)
        weave = np.sin(p[:,0]*1500)*np.sin(p[:,1]*1500); c = c*(1+.16*g[..., None]+.10*big[..., None]+.05*weave[..., None]*(k > 0)[..., None])
        sn = smooth(.42, .78, n[:, 1]+.55*fbm(p, 16, 5, .62, seed+9))*snow; c = lerp3(c, srgb('#e9f0f6'), sn)
        paint(ob, c, np.clip(r+.08*g+.15*sn, .1, .95), m*(1-sn), k*(1-sn))
parts = []
def make(name, build, lo, hi, h, tris, snow=.5):
    o = sculpt(name+'_h', lambda p: build(p).dist(), lo, hi, h); p = g_points(o); build(p).paint(p, g_normals(o), o, 3, snow)
    parts.append((name, o, low_from(o, tris, name+'_l')))
def flat(p, d, pts, wide, thick):
    """Webbing pressed on a surface d: a band following a path projected on the body."""
    dist, t = polyline(p, curve(pts, 30), 0)
    return smax(np.abs(d-thick*.5)-thick, dist-wide, .003)

# ---- torso, harness and chest hardware ----
TORSO = [(-.10,.180,.150,0,.0),(.03,.196,.158,0,0),(.16,.190,.152,0,-.006),(.30,.208,.158,0,-.014),(.43,.226,.160,0,-.018),(.54,.212,.146,0,-.018),(.615,.130,.115,0,-.02),(.66,.095,.095,0,-.02)]
def torso(p):
    d, f = baffled(p, TORSO, .083, .013, 3); ax = np.abs(p[..., 0]); m = np.stack([ax, p[..., 1], p[..., 2]], -1); x, y, z = p[..., 0], p[..., 1], p[..., 2]
    b = Body().add(d, '#cccccc', .62, 0, 1, f)
    collar = np.abs(np.hypot(x, (z+.03)*1.05)-(.105+.03*(y-.6)))-.021; collar = smax(collar, np.abs(y-.655)-.055, .02)+clothes(p, 9); b.add(collar, '#cccccc', .62, 0, 1)
    zipd = np.maximum(np.abs(x)-.0062, np.maximum(np.abs(d)-.006, np.maximum(z+.02, .02-y))); b.add(np.maximum(np.abs(x)-.017, np.maximum(np.abs(d)-.003, z+.02)), WEB, .8).add(zipd, METAL, .35, 1)
    belt = np.maximum(np.abs(d-.002)-.007, np.abs(y-.035)-.030); b.add(belt, WEB, .82); b.add(np.maximum(np.abs(d-.0075)-.003, np.abs(y-.035)-.0085), '#d8571b', .7)
    # shoulder straps over the pack and a sternum strap
    pts = [(.150,.20,.14),(.158,.44,.13),(.150,.585,.05),(.142,.592,-.05),(.137,.50,-.17),(.142,.37,-.175),(.175,.25,-.13),(.205,.14,-.03)]
    sh = flat(m, d, pts, .031, .011); b.add(sh, SOFT, .85); b.add(flat(m, d-.012, pts, .012, .003), '#aeb6ba', .7)
    b.add(smax(np.abs(d-.016)-.004, smax(np.abs(y-.405)-.0115, np.maximum(ax-.14, z), .002), .002), WEB, .8)
    buckle = box(p, (0,.405,-.206), (.026,.019,.008), .004); b.add(np.maximum(buckle, -box(p, (0,.405,-.213), (.013,.009,.01), .002)), '#dfe4e2', .4, .8)
    for yy, xx in ((.33,.147),(.455,.139)):
        bb = box(m, (xx,yy,-.196), (.021,.0135,.006), .003); b.add(np.maximum(bb, -box(m, (xx,yy,-.203), (.012,.006,.007), .001)), METAL, .32, 1)
    # leg loops, belay loop and gear racks with carabiners
    b.add(flat(m, d, [(.03,.02,-.16),(.10,-.05,-.155),(.17,-.085,-.06),(.18,-.08,.06)], .021, .009), WEB, .82)
    b.add(polyline(p, [(0,.055,-.172),(0,.01,-.196),(0,-.045,-.176)], 0)[0]-.0105, '#d8571b', .7)
    for s in (-1, 1):
        loop = curve([(s*.075,.02,-.165),(s*.12,-.055,-.165),(s*.185,-.055,-.095),(s*.205,.02,-.045)], 16); b.add(polyline(p, loop, 0)[0]-.0062, '#d8571b' if s > 0 else '#e6e1cf', .6)
        for j, (t, col) in enumerate(((5, METAL), (8, '#d9571a'), (11, GOLD))):
            c = loop[t]; q = p-V(*c)-V(0,-.040,0); e = euler(0, .5*j+.3, .12*s*j); q = q@e.astype(F); ring = np.hypot(np.hypot(q[...,0]*1.55, q[...,1]*.86)-.036, q[...,2])
            b.add(ring-.0045, col, .3, 1)
    b.add(box(p, (.115,.485,-.196), (.026,.050,.018), .006), '#15181d', .55).add(capsule(p, (.128,.53,-.196), (.133,.655,-.188), .0055, .0035), '#15181d', .5).add(box(p, (.115,.502,-.214), (.017,.013,.003), .001), '#7fd8c0', .3)
    b.add(box(p, (-.118,.27,-.187), (.045,.030,.004), .002), '#e6e1cf', .8).add(box(p, (-.118,.27,-.190), (.030,.004,.004), .001), '#c0381c', .8)
    return b
make('torso', torso, (-.27,-.16,-.25), (.27,.72,.20), .0036, 5200, .28)

# ---- hood, helmet, goggles, oxygen mask. Pivot at the neck ----
def head(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; ax = np.abs(x); m = np.stack([ax, y, z], -1); b = Body()
    hood = ellipsoid(p, (0,.055,.012), (.133,.168,.146)); hood = smin(hood, ellipsoid(p, (0,-.055,.018), (.118,.09,.118)), .06)
    f = np.abs(np.sin((y+.02)*36)); hood = hood-.006*f**.4+clothes(p, 12); opening = ellipsoid(p, (0,.022,-.170), (.118,.112,.125)); hood = smax(hood, -opening, .018); b.add(hood, '#cccccc', .62, 0, 1, f*.5)
    ruff = np.abs(ellipsoid(p, (0,.020,-.115), (.104,.124,.08)))-.013; ruff = smax(ruff, np.abs(z+.112)-.017, .012)-.004*fbm(p*V(1,1,.4), 70, 2); b.add(ruff, '#23262c', .95)
    b.add(ellipsoid(p, (0,.012,-.055), (.092,.112,.098)), '#1b1e24', .9)
    he = ellipsoid(p, (0,.088,.002), (.142,.128,.166)); shell = np.maximum(np.abs(he)-.0055, .094+.06*z-y); ridge = .0065*np.exp(-((ax-.045)/.013)**2)*smooth(.07,.16,y); shell = shell-ridge
    vents = np.full(x.shape, 1., F)
    for cx, cy, cz, tilt in ((.030,.205,-.055,.3),(.030,.214,.020,0),(.082,.180,-.045,.3),(.084,.186,.030,0),(.055,.188,.095,-.4)):
        q = (m-V(cx,cy,cz)); vents = np.minimum(vents, np.linalg.norm(q/V(.0105,.05,.026), axis=-1)-1)
    b.add(np.maximum(shell, -vents*.01), '#f0ede2', .34); b.add(np.maximum(np.abs(he-.001)-.0065, np.abs(y-.104-.06*z)-.007), '#d8571b', .4)
    b.add(smax(he+.008, .098-y, .01), '#101216', .9)
    # headlamp
    b.add(np.maximum(np.abs(he-.0075)-.003, np.abs(y-.134)-.012), '#15181d', .8); b.add(box(p, (0,.134,-.168), (.036,.022,.016), .008), '#202329', .5)
    lens = np.maximum(np.hypot(x, y-.134)-.0165, np.abs(z+.185)-.006); b.add(lens, '#fff3cf', .15).add(np.maximum(np.abs(np.hypot(x, y-.134)-.0185)-.0028, np.abs(z+.186)-.0085), METAL, .3, 1)
    # goggles
    gr = ellipsoid(p, (0,.038,-.080), (.119,.062,.098)); nose = ellipsoid(p, (0,-.022,-.172), (.024,.028,.05)); fr = smax(np.maximum(gr, z+.078), -nose, .01); b.add(fr, '#14171c', .55)
    glass = smax(np.maximum(ellipsoid(p, (0,.039,-.080), (.108,.052,.108)), z+.098), -nose-.003, .006); b.add(glass, '#c8551c', .06, .55)
    b.add(np.maximum(np.abs(ellipsoid(p, (0,.05,.012), (.143,.17,.156)))-.0035, np.maximum(np.abs(y-.030)-.0165, .0-z-.095)), '#d8571b', .75)
    # oxygen mask with twin filters
    mk = smin(ellipsoid(p, (0,-.062,-.134), (.055,.050,.064)), ellipsoid(p, (0,-.012,-.152), (.024,.036,.034)), .022); b.add(mk, '#2a2f36', .5)
    port = np.maximum(np.hypot(x, y+.062)-.0245, np.abs(z+.196)-.016)-.0012*np.sin(np.arctan2(y+.062, x)*18); b.add(port, '#14171b', .5).add(np.maximum(np.abs(np.hypot(x, y+.062)-.021)-.003, np.abs(z+.213)-.003), GOLD, .35, 1)
    q = (m-V(.058,-.050,-.150))@euler(0,-.75,0).astype(F); b.add(np.maximum(np.hypot(q[...,0], q[...,1])-.021, np.abs(q[...,2])-.013), '#343a42', .45)
    b.add(polyline(m, curve([(.045,-.03,-.13),(.088,-.005,-.09),(.112,.012,-.03)], 12), 0)[0]-.0075, '#15181d', .8)
    b.add(polyline(m, curve([(.120,.06,.0),(.105,-.03,-.03),(.055,-.095,-.075),(0,-.110,-.085)], 14), 0)[0]-.0055, '#d8571b', .8)
    hose = curve([(0,-.075,-.205),(.012,-.135,-.215),(.045,-.185,-.200)], 14); d, t = polyline(p, hose, 0); b.add(d-(.0150+.0020*np.sin(t*95)), '#22262d', .6)
    return b
make('head', head, (-.18,-.22,-.245), (.18,.26,.20), .0027, 5600, .55)

# ---- expedition pack ----
def pack(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; ax = np.abs(x); m = np.stack([ax, y, z], -1); b = Body(); fold = clothes(p*V(1,1,1), 22)*1.4
    main = box(p, (0,.30,.245), (.172-.0,.285,.110), .060)-.012*np.sin(np.clip((y-.02)/.56, 0, 1)*np.pi)+fold; b.add(main, '#22577f', .72)
    front = box(p, (0,.235,.362), (.122,.150,.036), .030)+fold; b.add(front, '#1b3d58', .74); b.add(np.maximum(np.abs(box(p, (0,.31,.392), (.105,.012,.012), .004))-.001, -1), '#e0581a', .6)
    lid = box(p, (0,.615,.235), (.180,.062,.135), .052)-.006*np.sin(x*24)*np.sin(z*20)+fold; b.add(lid, '#1b2027', .75); b.add(np.maximum(np.abs(lid-.002)-.0045, np.abs(y-.600)-.0055), '#e0581a', .5)
    side = box(m, (.186,.15,.235), (.028,.115,.075), .024)+fold; b.add(side, '#1b2027', .8)
    for xx in (.085,):
        s1 = np.maximum(np.abs(smin(smin(main, front, .03), lid, .03)-.004)-.0045, np.maximum(np.abs(ax-xx)-.0125, .06-z)); b.add(s1, WEB, .85)
    for yy in (.155,.445): b.add(np.maximum(np.abs(smin(main, front, .03)-.003)-.004, np.abs(y-yy)-.010), WEB, .85)
    for yy, zz in ((.445,.367),(.555,.372),(.155,.408)):
        q = box(m, (.085,yy,zz), (.020,.0145,.007), .003); b.add(np.maximum(q, -box(m, (.085,yy,zz+.007), (.011,.0065,.008), .001)), METAL, .32, 1)
    # rolled mat, rope coil, bottle and shovel shaft
    r = np.hypot(y-.735, z-.235); a = np.arctan2(y-.735, z-.235); mat = np.maximum(r-(.066+.0022*np.sin(a*2+r*300)), ax-.215)
    b.add(mat, '#d3742a', .85); b.add(np.maximum(np.abs(r-.0675)-.0035, np.abs(ax-.115)-.014), WEB, .8)
    spiral = np.maximum(np.maximum(np.abs(((r*70+a/(2*np.pi)) % 1)-.5)-.16, np.abs(ax-.2155)*200-.4)*.012, r-.062); b.add(spiral, '#7a3c14', .9)
    q = p-V(-.216,.36,.27); rr = np.hypot(q[...,1]*.62, q[...,2]*1.1); coil = np.hypot(rr-.098, q[...,0]*.62)-.022; tw = np.sin(np.arctan2(q[...,1], q[...,2])*44+q[...,0]*160); b.add(coil-.0032*tw, '#e5b02f', .8)
    b.add(np.maximum(np.abs(coil)-.0065, np.abs(q[...,1]-.03)-.016)-.004, '#c8451c', .8)
    bt = capsule(p, (.224,.22,.245), (.224,.44,.245), .046); b.add(bt, '#1f86a3', .32); b.add(np.maximum(np.hypot(x-.224, z-.245)-.0475, np.abs(y-.36)-.018), '#eac53d', .45)
    b.add(np.maximum(np.hypot(x-.224, z-.245)-.017, np.abs(y-.505)-.030), METAL, .3, 1).add(np.maximum(np.abs(np.hypot(x-.224, z-.245)-.022)-.006, np.abs(y-.532)-.006), '#c0381c', .5)
    hose = curve([(.224,.51,.245),(.250,.60,.190),(.205,.655,.060),(.150,.600,-.080),(.105,.520,-.185),(.050,.535,-.225)], 30); d, t = polyline(p, hose, 0); b.add(d-(.0128+.0020*np.sin(t*260)), '#22262d', .6)
    b.add(polyline(p, curve([(-.03,.67,.18),(-.026,.708,.16),(.026,.708,.16),(.03,.67,.18)], 12), 0)[0]-.0075, WEB, .8)
    return b
make('pack', pack, (-.29,-.02,-.26), (.29,.83,.43), .0040, 6200, .5)

# ---- limbs. Left ones are mirrored in the game ----
def upper_arm(p):
    d, f = baffled(p, [(-.335,.070,.074,0,0),(-.25,.082,.086,0,0),(-.12,.092,.096,0,0),(0,.102,.104,-.004,0),(.075,.086,.090,-.02,0),(.118,.040,.045,-.035,0)], .076, .010, 5)
    b = Body().add(d, '#cccccc', .62, 0, 1, f); b.add(np.maximum(np.abs(d-.002)-.004, np.maximum(np.abs(p[...,1]+.09)-.040, np.maximum(np.abs(p[...,2])-.036, .02-p[...,0]))), '#1b2027', .8)
    b.add(np.maximum(np.abs(d-.004)-.004, np.maximum(np.abs(p[...,1]+.082)-.010, np.maximum(np.abs(p[...,2])-.027, .02-p[...,0]))), '#e8e3d2', .6); return b
make('upper_arm', upper_arm, (-.14,-.36,-.13), (.13,.15,.13), .0034, 1500, .35)
def forearm(p):
    d, f = baffled(p, [(-.262,.052,.054,0,0),(-.20,.062,.066,0,0),(-.09,.076,.080,0,0),(.0,.081,.086,0,0),(.050,.062,.066,0,0)], .066, .009, 8); b = Body().add(d, '#cccccc', .62, 0, 1, f)
    y = p[...,1]; r = np.hypot(p[...,0], p[...,2]); b.add(smax(r-.0555-.0015*np.sin(y*300), np.abs(y+.268)-.028, .008)+clothes(p, 4)*.5, WEB, .85); b.add(np.maximum(np.abs(r-.0575)-.004, np.abs(y+.262)-.0085), '#d8571b', .7); return b
make('forearm', forearm, (-.11,-.31,-.11), (.11,.07,.11), .0032, 1200, .3)
def thigh(p):
    d, f = baffled(p, [(-.47,.080,.088,0,0),(-.38,.094,.104,0,-.004),(-.22,.108,.120,0,0),(-.06,.116,.130,0,.006),(.05,.112,.126,-.006,.004),(.10,.070,.080,-.02,0)], .088, .010, 13); y = p[...,1]; b = Body()
    b.add(d, '#262b33', .78, 0, 0, f); pad = smax(np.abs(d-.004)-.009, ellipsoid(p, (0,-.41,-.09), (.075,.088,.06)), .012); b.add(pad, '#14171c', .7)
    b.add(np.maximum(np.abs(d-.003)-.007, np.maximum(np.abs(y+.20)-.070, np.maximum(np.abs(p[...,2])-.055, .02-p[...,0]))), '#1a1e25', .8); b.add(np.maximum(np.abs(d-.009)-.004, np.maximum(np.abs(y+.145)-.008, np.maximum(np.abs(p[...,2])-.052, .02-p[...,0]))), '#d8571b', .6)
    b.add(np.maximum(np.abs(d-.004)-.006, np.abs(y+.035)-.020), WEB, .82); return b
make('thigh', thigh, (-.15,-.50,-.16), (.16,.13,.16), .0038, 1500, .2)
def shin(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; b = Body()
    d, f = baffled(p, [(-.24,.085,.095,0,.004),(-.12,.092,.102,0,.008),(0,.088,.094,0,0),(.05,.066,.070,0,0)], .078, .009, 17); b.add(d, '#262b33', .78, 0, 0, f)
    g, _ = baffled(p, [(-.375,.078,.092,0,0),(-.30,.090,.106,0,.004),(-.20,.103,.118,0,.010),(-.165,.106,.121,0,.010)], .9, .0, 21); b.add(g, '#1b2027', .82); b.add(np.maximum(np.abs(g-.002)-.005, np.abs(y+.182)-.011), '#d8571b', .7); b.add(np.maximum(np.abs(x)-.012, np.maximum(np.abs(g)-.006, z)), '#353b45', .7)
    # double boot
    foot = smin(ellipsoid(p, (0,-.468,-.075), (.056,.052,.128)), ellipsoid(p, (0,-.440,.020), (.054,.075,.068)), .05); foot = smax(foot, -.520-y, .012); shaft = np.maximum(np.hypot(x, (z-.012)*.92)-.066, np.maximum(-.46-y, y+.35)); foot = smin(foot, shaft, .035)+clothes(p, 30)*.5
    b.add(foot, '#e2a11f', .55); rand = np.maximum(foot-.0045, y+.478); b.add(rand, '#15181d', .7); sole = np.maximum(np.maximum(ellipsoid(p*V(1,0,1), (0,0,-.050), (.063,1,.160))*.8, np.abs(y+.527)-.013), -np.maximum(np.abs((z*28) % 1-.5)-.17, y+.527)*.02); b.add(sole, '#0f1114', .85)
    b.add(np.maximum(np.maximum(np.abs(foot-.002)-.0045, np.abs(x)-.026), np.maximum(z+.03, -.47-y)), '#1b2027', .8)
    for j in range(4): b.add(polyline(p, curve([(-.030,-.400-.014*j,-.045-.026*j),(0,-.393-.014*j,-.062-.028*j),(.030,-.400-.014*j,-.045-.026*j)], 8), 0)[0]-.0038, '#ece7d8', .8)
    # crampon frame, straps and twelve points
    fr = np.maximum(np.abs(np.hypot(x*2.35, (z+.05))-.150)-.007, np.abs(y+.541)-.006); b.add(fr, METAL, .32, 1)
    for s in (-1, 1):
        for zz, sp in ((-.178,.030),(-.125,.056),(-.062,.062),(.012,.058),(.062,.046)): b.add(capsule(p, (s*sp,-.540,zz), (s*(sp+.006),-.585,zz-.006), .0088, .0016), METAL, .32, 1)
        b.add(capsule(p, (s*.022,-.538,-.196), (s*.028,-.566,-.243), .0085, .0018), METAL, .32, 1)
    b.add(np.maximum(np.abs(foot-.004)-.0035, np.abs((z+.150)+.35*(y+.47))-.0085), '#1a1d22', .8); b.add(np.maximum(np.abs(foot-.004)-.0035, np.abs((y+.425)-.25*z)-.0085), '#1a1d22', .8)
    return b
make('shin', shin, (-.13,-.60,-.26), (.13,.08,.16), .0034, 4200, .5)
import hand
hand.WRIST[:] = [.074, .050, .098]
o = sculpt('hand_h', hand.shape, (-.062,-.075,-.068), (.125,.112,.150), .0017); hand.finish(o); parts.append(('hand', o, low_from(o, 1500, 'hand_l')))
bake_set('climber', parts, 2048, extrude=.007, ao=.78, ao_distance=.10, quality=88, spread=1.3)
