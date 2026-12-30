"""Hand tools. The shaft runs on the local y axis and the grip is centred on the origin."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
reset()
parts = []
# ---- technical ice axe ----
SHAFT = curve([(0,-.215,0), (0,-.09,0), (0,.06,0), (.002,.17,-.004), (.004,.262,-.010)], 24)
TOP = V(.004,.285,-.010)
PICK = [(-.020,.030),(.030,.030),(.080,.027),(.128,.012),(.170,-.016),(.196,-.050),(.190,-.050),(.176,-.035),
        (.169,-.041),(.160,-.022),(.151,-.029),(.142,-.011),(.132,-.019),(.122,-.003),(.111,-.011),(.100,.001),(.070,.000),(.030,-.016),(-.020,-.016)]
ADZE = [(.016,.028),(-.030,.030),(-.070,.020),(-.112,-.006),(-.119,-.014),(-.108,-.012),(-.074,.001),(-.034,.004),(.016,-.012)]
HEAD = [(-.034,.034),(.040,.036),(.052,.022),(.044,-.016),(.022,-.052),(-.022,-.052),(-.036,-.014)]
def axe(p):
    q = p - TOP; x, y, z = q[..., 0], q[..., 1], q[..., 2]
    # Blade lies in the y/z plane: the pick faces forward.
    u = -z
    shaft, t = polyline(p, SHAFT, 0)
    ox = .0125 + .0012*smooth(.55, 1, t)
    shaft = shaft - ox
    grip = np.where((p[..., 1] < .072), polyline(p, SHAFT, 0)[0] - (.0158 + .0013*np.sin(p[..., 1]*780)), 1)
    collar = np.maximum(polyline(p, SHAFT, 0)[0]-.0172, np.abs(p[..., 1]-.079)-.0075)
    pommel = np.maximum(polyline(p, SHAFT, 0)[0]-.0192, np.abs(p[..., 1]+.205)-.013)
    spike = capsule(p, (0,-.21,0), (0,-.282,0), .0095, .0012)
    thin = .0033 - .0018*smooth(.08, .19, u)
    pick = extrude(polygon2(u, y, PICK), x, 1, 0)
    pick = np.maximum(pick, np.abs(x)-thin)
    d2 = polygon2(u, y, ADZE); width = .004 + .021*smooth(.035, .11, -u)
    adze = np.maximum(d2, np.abs(x)-width)
    head = extrude(polygon2(u, y, HEAD), x, .0138, .0055)
    holes = np.minimum(np.hypot(u-.076, y-.013), np.hypot(u-.102, y-.006)) - .0055
    pick = np.maximum(pick, -holes)
    bolts = np.minimum(np.hypot(u+.004, y-.014)-.0070, np.hypot(u-.024, y-.012)-.0070)
    bolt = np.maximum(bolts, np.abs(x)-.0165); recess = np.maximum(bolts+.0038, .0142-np.abs(x))
    bolt = np.maximum(bolt, -recess)
    band = np.maximum(polyline(p, SHAFT, 0)[0]-.0142, np.abs(p[..., 1]-.185)-.006)
    return dict(shaft=shaft, grip=grip, collar=collar, pommel=pommel, spike=spike, pick=pick, adze=adze, head=head, bolt=bolt, band=band)
AX = ['shaft','grip','collar','pommel','spike','pick','adze','head','bolt','band']
def axe_d(p): 
    q = axe(p); return np.min(np.stack([q[k] for k in AX], -1), -1)
def colour(p, d, table, seed=0):
    names = list(table); who = np.argmin(np.stack([d[k] for k in names], -1), -1)
    cols = np.array([srgb(table[k][0]) for k in names]); r = np.array([table[k][1] for k in names], F); m = np.array([table[k][2] for k in names], F)
    c = cols[who]; rough = r[who]; metal = m[who]
    scratch = ridged(p*V(1,.12,1), 210, 3, .6, seed+1); chips = fbm(p, 55, 4, .6, seed+2)
    painted = metal < .5
    worn = smooth(.34, .56, chips)*painted
    c = c*(1+.16*fbm(p, 90, 3, .5, seed+3)[..., None]+.10*scratch[..., None])
    c = lerp3(c, c*.45, worn*.45); rough = rough + .12*chips - .10*smooth(.4, .8, scratch)*(~painted)
    return c, np.clip(rough, .16, .95), metal, who, names
hi = sculpt('axe_h', axe_d, (-.034,-.29,-.215), (.040,.335,.125), .00085)
p = g_points(hi); d = axe(p)
c, r, m, who, names = colour(p, d, dict(shaft=('#d9571a',.42,0), grip=('#1a1c20',.82,0), collar=('#c9ced0',.32,1), pommel=('#14161a',.7,0),
    spike=('#9aa4a9',.34,1), pick=('#aeb8bd',.30,1), adze=('#aeb8bd',.34,1), head=('#1e2a3c',.42,0), bolt=('#c7cdd0',.26,1), band=('#f1ead6',.5,0)))
edge = smooth(.10, .19, -(p-TOP)[:, 2])*(who == names.index('pick')); c = lerp3(c, srgb('#e9edee'), edge*.6)
paint(hi, c, r, m, 0); parts.append(('ice_axe', hi, low_from(hi, 5200, 'axe_l')))

# ---- trekking pole ----
def pole(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; r = np.hypot(x, z)
    handle = np.maximum(np.hypot(x*1.12, z*.93) - (.0165 + .0018*np.sin(y*150+.6) + .0035*smooth(.045,.075,y)), np.maximum(-.115-y, y-.086))
    knob = ellipsoid(p, (0,.083,.002), (.0235,.017,.0255))
    foam = np.maximum(r-(.0135+.0006*np.sin(y*900)), np.maximum(-.265-y, y+.112))
    upper = np.maximum(r-.0092, np.maximum(-.60-y, y+.1))
    lower = np.maximum(r-.0074, np.maximum(-1.02-y, y+.5))
    lock = np.minimum(np.maximum(r-.0145, np.abs(y+.585)-.017), box(p, (.013,-.585,0), (.007,.013,.006), .002))
    band = np.maximum(r-.0098, np.abs(y+.36)-.026)
    tip = capsule(p, (0,-1.02,0), (0,-1.075,0), .0072, .0016)
    basket = np.maximum(np.abs(np.hypot(r-.036, y+.965)-.0)-.0042, -1)
    spokes = np.maximum(np.minimum(np.abs(x), np.abs(z))-.0032, np.maximum(np.abs(y+.965)-.0030, r-.036))
    A = curve([(0,.066,.022),(.012,.030,.045),(.016,-.045,.056),(.004,-.105,.040),(-.006,-.055,.050),(-.006,.028,.044),(0,.066,.022)], 30)
    strap = polyline(p, A, 0)[0]; strap = np.maximum(strap-.0062, np.abs(x-.004)-.013)
    return dict(handle=handle, knob=knob, foam=foam, upper=upper, lower=lower, lock=lock, band=band, tip=tip, basket=np.minimum(basket, spokes), strap=strap)
def pole_d(p): return np.min(np.stack(list(pole(p).values()), -1), -1)
hi = sculpt('pole_h', pole_d, (-.052,-1.08,-.052), (.052,.105,.066), .00105)
p = g_points(hi)
c, r, m, *_ = colour(p, pole(p), dict(handle=('#a2764a',.86,0), knob=('#16181c',.6,0), foam=('#191b1f',.92,0), upper=('#2b3036',.34,1), lower=('#aab3b8',.3,1),
    lock=('#1a1d21',.5,0), band=('#e0581a',.42,0), tip=('#c4cbcf',.3,1), basket=('#16181c',.7,0), strap=('#20242b',.86,0)), 50)
paint(hi, c, r, m, 0); parts.append(('pole', hi, low_from(hi, 3400, 'pole_l')))

# ---- expedition watch. Face looks along +z, strap wraps the y axis of the wrist ----
def watch(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; r = np.hypot(x, y)
    case = extrude(r-.0300, z-.0045, .0080, .0025)
    lugs = np.maximum(np.maximum(np.abs(x)-.017, np.abs(y)-.0375), np.abs(z-.001)-.0052)
    bezel = np.maximum(np.maximum(r-.0288, .0232-r), np.abs(z-.0140)-.0026)
    ang = np.arctan2(y, x); teeth = .0007*np.sign(np.sin(ang*30))
    bezel = bezel - teeth*(r > .0272)
    glass = extrude(r-.0236, z-.0118, .0010, .0004)
    crown = np.minimum(np.maximum(np.hypot(y, z-.005)-.0046, np.abs(x-.0335)-.0032),
        np.minimum(np.maximum(np.hypot(y-.0135, z-.005)-.0034, np.abs(x-.0300)-.0028), np.maximum(np.hypot(y+.0135, z-.005)-.0034, np.abs(x-.0300)-.0028)))
    # strap around a wrist of radius .056 whose axis is x
    w = np.hypot(y/1.0, z+.052); strap = np.maximum(np.abs(w-.0555)-.0024, np.abs(x)-.0125)
    return dict(case=np.minimum(case, lugs), bezel=bezel, glass=glass, crown=crown, strap=strap)
def watch_d(p): return np.min(np.stack(list(watch(p).values()), -1), -1)
hi = sculpt('watch_h', watch_d, (-.034,-.064,-.114), (.041,.064,.021), .00062)
p = g_points(hi); d = watch(p)
c, r, m, who, names = colour(p, d, dict(case=('#30363d',.4,1), bezel=('#1b1f25',.36,1), glass=('#0b1119',.12,0), crown=('#c56a24',.36,1), strap=('#17191d',.86,0)), 90)
face = (who == names.index('glass')) & (p[:, 2] > .0122)
R = np.hypot(p[:, 0], p[:, 1]); A = np.arctan2(p[:, 0], p[:, 1])
def tick(count, a, b, w): 
    s = np.abs((A*count/(2*np.pi)+.5) % 1 - .5)*2*np.pi/count*R; return (s < w) & (R > a) & (R < b)
def hand(angle, n, w, back=.004):
    ux, uy = math.sin(angle), math.cos(angle); t = p[:, 0]*ux+p[:, 1]*uy; s = np.abs(p[:, 0]*uy-p[:, 1]*ux)
    return (t > -back) & (t < n) & (s < w*(1-.55*np.clip(t/n, 0, 1)))
def put(mask, col): c[face & mask] = srgb(col)
put(tick(60, .0205, .0222, .00028), '#aeb9c0'); put(tick(12, .0180, .0222, .00075), '#f2f4ee'); put(tick(4, .0165, .0222, .0012), '#ffb04a')
sub = np.hypot(p[:, 0], p[:, 1]+.0092); put((sub < .0056) & (sub > .0050), '#66737c'); put((sub < .0050) & (np.abs(p[:, 0]) < .0004) & (p[:, 1] > -.0092), '#ff7a2e')
put(hand(-1.05, .0125, .0013), '#f4f4ec'); put(hand(.62, .0185, .0010), '#f4f4ec'); put(hand(2.4, .0195, .0004, .006), '#ff6a1f'); put(R < .0014, '#d9dfe2')
top = (who == names.index('bezel')) & (p[:, 2] > .0158)
c[top & (np.abs((A*12/(2*np.pi)+.5) % 1-.5) < .05)] = srgb('#dfe5e6'); c[top & (np.abs(A) < .10)] = srgb('#ff7a2e')
paint(hi, c, r, m, 0); parts.append(('watch', hi, low_from(hi, 3000, 'watch_l')))
bake_set('tools', parts, 2048, extrude=.0035, ao=.7, ao_distance=.02, quality=88, spread=.5)
