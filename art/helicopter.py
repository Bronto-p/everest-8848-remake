"""Light single-engine mountain rescue helicopter, half modelled and mirrored in the game. Authored in game axes, nose at -z."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
import bmesh
reset()
RED, WHITE, COAL, CABIN = '#a3170f', '#d9d8d2', '#15181d', '#4a5058'

# ---- fuselage: superellipse sections from the nose to the tail cone ----
#          z      top    bottom  width  roundness
S = np.array([[-2.66, -.24, -.27, .02, 2.1], [-2.60, -.10, -.37, .24, 2.1], [-2.48, .03, -.47, .45, 2.15], [-2.22, .24, -.57, .68, 2.3],
    [-1.86, .47, -.635, .84, 2.45], [-1.46, .67, -.66, .925, 2.6], [-1.00, .80, -.67, .955, 2.75], [-.40, .85, -.67, .965, 2.85], [.35, .855, -.665, .955, 2.85],
    [.95, .85, -.62, .90, 2.8], [1.50, .82, -.46, .765, 2.6], [2.05, .77, -.22, .565, 2.4], [2.65, .70, .03, .365, 2.2], [3.35, .635, .185, .245, 2.05],
    [4.6, .635, .27, .185, 2.0], [6.0, .66, .36, .145, 2.0], [6.85, .67, .42, .115, 2.0], [7.0, .62, .47, .05, 2.0]])
D = curve(S, 900).astype(F); D = D[np.argsort(D[:, 0])]
C = np.array([[-.78, .72, .10], [-.62, .93, .30], [-.30, 1.10, .43], [.20, 1.195, .47], [.95, 1.22, .465], [1.60, 1.17, .40], [2.20, 1.04, .30], [2.75, .86, .19], [3.15, .70, .06]])
C = curve(C, 400).astype(F); C = C[np.argsort(C[:, 0])]
def tab(T, z, i): return np.interp(z, T[:, 0], T[:, i]).astype(F)
def slope(fn, p, e=.012):
    """True distance needs the lengthwise gradient taken out."""
    d = fn(p); g = (fn(p+V(0, 0, e))-d)/e; return d/np.sqrt(1+np.minimum(g*g, 60))
def _hull(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    t, b, w, n = (tab(D, z, i) for i in (1, 2, 3, 4)); c = b+(t-b)*.44; h = np.where(y > c, t-c, c-b)
    f = ((x/w)**n+(np.abs(y-c)/np.maximum(h, .01))**n)**(1/n)
    return (f-1)*np.minimum(w, h)
def hull(p): z = p[..., 2]; return np.maximum(slope(_hull, p), np.maximum(-2.655-z, z-6.98))
def _cowl(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; t, w = tab(C, z, 1), tab(C, z, 2); b = .45; c = b+(t-b)*.45; h = np.where(y > c, t-c, c-b)
    return ((((x/w)**3.1+(np.abs(y-c)/h)**3.1)**(1/3.1))-1)*np.minimum(w, h)
def cowl(p): z = p[..., 2]; return np.maximum(slope(_cowl, p), np.maximum(-.77-z, z-3.14))

# ---- openings, drawn on the side view (z, y) ----
SCREEN = [(-3.0,-.05),(-1.76,-.11),(-1.40,.60),(-1.36,1.3),(-3.0,1.3)]
CHIN = [(-2.40,-.20),(-1.98,-.22),(-1.94,-.44),(-2.24,-.42)]
FRONT = [(-1.615,-.10),(-.63,-.10),(-.60,.60),(-1.27,.62)]
FRONT_DOOR = [(-1.72,-.57),(-.53,-.57),(-.50,.70),(-1.31,.71)]
SLIDE = [(-.42,-.57),(.80,-.57),(.80,.67),(-.40,.67)]
PANE = [(-.29,-.06),(.66,-.06),(.66,.55),(-.27,.55)]
def out(p, pts, r=.05): return polygon2(p[..., 2], p[..., 1], pts)-0.0 if r == 0 else polygon2(p[..., 2], p[..., 1], [(a, b) for a, b in pts])
def soft(d, r): return d  # corners are rounded by the smooth cuts below
def glazing(p):
    x = np.abs(p[..., 0])
    return np.minimum(np.minimum(np.maximum(out(p, SCREEN), .028-x), np.maximum(out(p, CHIN), .13-x)), np.maximum(out(p, FRONT), .3-x))
def slats(v, n): return np.abs(((v*n) % 1)-.5)*2
def lines(p):
    """Skin joints and access panels as (distance to nearest joint)."""
    y, z = p[..., 1], p[..., 2]; d = np.full(y.shape, 9., F)
    for a in (1.02, 1.62, 2.72, 3.42, 4.30, 5.18, 6.06, 6.62): d = np.minimum(d, np.abs(z-a))
    d = np.minimum(d, np.where(z > 1.0, np.abs(y-(.40+.012*z)), 9)); d = np.minimum(d, np.where((z > -.5) & (z < 1.0), np.abs(y+.615), 9))
    return np.minimum(d, np.minimum(np.abs(out(p, FRONT_DOOR)), np.abs(out(p, SLIDE)-.018)))
def shell(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    skin = smin(hull(p), cowl(p), .07); raw = skin
    fine = np.abs(raw) < .05
    # Joints, rivet rows and the intake and louvre banks.
    j = lines(p); skin = skin+.0055*(1-smooth(.003, .010, j)*1)*(raw > -.03)
    row = np.exp(-((j-.026)/.0055)**2)*smooth(.55, .8, np.sin(z*125)*.5+.5 if True else 0)*smooth(.35, .7, np.maximum(np.sin(y*125), np.sin(z*125))*.5+.5); skin = skin-.0024*row
    intake = np.maximum(np.maximum(np.abs(z-.02)-.30, np.abs(y-.985)-.085), .2-x); louvre = np.maximum(np.maximum(np.abs(z-1.18)-.26, np.abs(y-1.0)-.075), .2-x)
    skin = np.maximum(skin, -np.maximum(intake, -(raw+.055)))
    skin = np.minimum(skin, np.maximum(np.maximum(intake, np.abs(raw+.022)-.014), slats(z+y*.35, 17)*.03-.0125))
    skin = skin+.014*(louvre < 0)*smooth(.35, .75, slats(z-y*.3, 21))
    # The cabin, with a floor and a bulkhead, then the glass and doors cut through.
    wall = hull(p)+.042; room = np.maximum(np.maximum(wall, -.545-y), np.maximum(z-.93, y-.765)); foot = np.maximum(np.maximum(wall, -.545-y), np.maximum(z+1.60, 9*0+(-2.52-z)))
    skin = np.maximum(skin, -np.minimum(room, foot))
    skin = smax(skin, -np.maximum(glazing(p), hull(p)*0-.0-(hull(p)+.16)*1), .012)
    skin = smax(skin, -np.maximum(np.maximum(out(p, SLIDE), .4-x), -(hull(p)+.20)), .010)
    # Raised rubber around the panes, the door rail, and grab handles.
    ring = np.maximum(np.abs(glazing(p)-.017)-.008, np.abs(raw)-.009); skin = np.minimum(skin, ring)
    rail = np.maximum(np.maximum(np.abs(y-.715)-.014, np.abs(z-.74)-1.02), np.abs(raw+.0)-.020); skin = np.minimum(skin, np.where(x > .3, rail, 9))
    return skin
def fittings(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; q = np.stack([x, y, z], -1); far = np.full(x.shape, 9., F); f = {}
    pipe = capsule(q, (0,1.02,1.75), (0,1.41,2.50), .175, .165); bore = capsule(q, (0,1.05,1.80), (0,1.60,2.87), .145, .145); cut = (y-1.41)*.62+(z-2.50)*.78-.0
    f['exhaust'] = np.maximum(np.maximum(pipe, -bore), cut)
    r = np.hypot(x, z); f['mast'] = np.minimum(np.maximum(r-(.25-.30*np.clip(y-1.16, 0, .45)), np.maximum(1.0-y, y-1.50)), np.maximum(r-.052, np.maximum(1.0-y, y-1.90)))
    f['swash'] = np.minimum(np.maximum(r-.20, np.abs(y-1.555)-.020), np.maximum(r-.17, np.abs(y-1.605)-.016))
    f['latch'] = np.minimum(box(q, (.968,.02,-.64), (.018,.020,.065), .008), box(q, (.968,.02,.70), (.030,.020,.060), .008)) if True else far
    f['lamp'] = np.maximum(ball(q, (0,-.60,-1.92), .135), -(y+.60)-.145); f['beacon'] = np.minimum(ellipsoid(q, (0,1.255,1.05), (.055,.060,.055)), ellipsoid(q, (0,1.79,6.80), (.035,.050,.055)))
    f['ant'] = np.minimum(np.maximum(extrude(polygon2(z, y, [(3.0,.66),(3.24,.66),(3.26,1.0),(3.18,1.0)]), x, .008), -9), capsule(q, (0,-.66,.3), (0,-.93,.42), .010))
    f['mirror'] = np.minimum(capsule(q, (.50,-.42,-2.12), (.72,-.38,-2.42), .012), ellipsoid(q, (.74,-.34,-2.45), (.075,.095,.028)))
    f['wiper'] = polyline(q, [(.05,-.03,-2.47),(.20,.14,-2.31),(.32,.33,-2.06)], .014)[0]
    f['handle'] = polyline(q, [(.955,.10,-.455),(1.015,.14,-.455),(1.015,.40,-.455),(.955,.44,-.455)], .013)[0]
    return f
def tail(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; q = np.stack([x, y, z], -1)
    fin = polygon2(z, y, [(5.85,.58),(6.50,1.80),(6.92,1.80),(6.90,.60),(7.10,-.42),(6.80,-.45),(6.22,.42)]); f = extrude(fin+.03, x, .030+.022*smooth(0, .25, -fin), .018)
    s = np.maximum(np.maximum(np.abs(z-(5.24+.06*x))-(.235-.03*x), x-1.10), np.abs(y-.56)-.012-.022*smooth(0, .16, .235-np.abs(z-5.24))); s = smax(s, x-1.09, .02)
    e = extrude(polygon2(z, y, [(5.02,.42),(5.16,.86),(5.56,.86),(5.60,.40)]), x-1.10, .014, .008)
    g = np.maximum(np.hypot(y-.62, z-6.76)-.105, x-.20); hoop = polyline(q, [(0,-.40,6.86),(0,-.60,6.99),(0,-.62,7.12),(0,-.40,7.06)], .014)[0]
    return dict(fin=np.minimum(f, e), stab=s, box=g, hoop=hoop)
def body(p):
    d = shell(p); T = tail(p); d = smin(d, np.minimum(T['fin'], T['stab']), .035); d = np.minimum(d, np.minimum(T['box'], T['hoop']))
    for v in fittings(p).values(): d = np.minimum(d, v)
    return d-.0006*fbm(p, 3, 2)
def livery(k):
    e = .005; c = lerp3(srgb(WHITE), srgb(RED), smooth(-e, e, k)); c = lerp3(c, srgb(COAL), 1-smooth(.030-e, .030+e, np.abs(k+.030)))
    return lerp3(c, srgb('#d8831c'), 1-smooth(.012-e, .012+e, np.abs(k+.088)))
def body_c(p, n):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; g = fbm(p, 5, 5, .6, 3); fine = fbm(p, 42, 3, .6, 9); inside = (hull(p) < -.024) & (z < 1.0)
    # Livery: red over a white belly that sweeps up the boom, split by a dark pinstripe.
    sweep = -.30+.055*(z+2.4)+.62*smooth(.9, 3.4, z)*1.0-.12*smooth(-1.6, -2.6, z); k = y-sweep
    c = livery(k)
    band = (z > 5.95-.45*(y-.6)) & (z < 6.2-.45*(y-.6)) & (y > .3); c[band] = srgb(WHITE)
    tip = (y > 1.52) & (z > 6.2); c[tip] = srgb(WHITE); T = tail(p); c[(T['stab'] < .008) & (x > .86)] = srgb('#d8831c')
    rough = np.full(len(p), .34, F); metal = np.zeros(len(p), F)
    top = smin(hull(p), cowl(p), .07); dark = (y > .83) & (z > -1.35) & (z < -.62) & (x < .55); c[dark] = srgb(COAL); rough[dark] = .6
    seal = (glazing(p) < .030) | (np.abs(out(p, SLIDE)-.018) < .008); c[seal] = srgb('#0c0e11'); rough[seal] = .62
    j = lines(p); c *= (1-.55*np.exp(-(j/.0045)**2)*(~seal))[:, None]
    def fit(m, col, r, me): c[m] = srgb(col); rough[m] = r; metal[m] = me
    grill = (np.abs(z-.02) < .305) & (np.abs(y-.985) < .09) & (x > .25) & (top < -.004); fit(grill, '#191c20', .5, .6)
    vent = (np.abs(z-1.18) < .26) & (np.abs(y-1.0) < .075) & (x > .2) & (top < -.006); fit(vent, '#0d0f12', .7, 0)
    f = fittings(p)
    for key, col, r, me in (('exhaust','#6d5b4e',.42,.9), ('mast','#23272d',.5,.3), ('swash','#9aa1a6',.32,1), ('latch','#1a1d21',.45,.4), ('lamp','#c8ccce',.25,1), ('beacon','#c22a16',.25,0), ('ant','#e4e2da',.5,0), ('mirror','#22262b',.4,.3), ('wiper','#15181c',.6,0), ('handle','#d8831c',.55,0)): fit(f[key] < .004, col, r, me)
    pipe = (y > 1.10+.25*(z < 2.0)) & (z > 1.85) & (z < 2.9) & (x < .19) & (cowl(p) > .012); fit(pipe, '#6d5b4e', .42, .9); fit(pipe & (f['exhaust'] > .004), '#1a1512', .9, 0)
    fit(T['box'] < .004, '#4b5157', .45, .8); fit(T['hoop'] < .004, '#9aa1a6', .4, .9)
    rail = (np.abs(y-.715) < .019) & (np.abs(z-.74) < 1.03) & (x > .5) & (top > .006); fit(rail, '#8d9499', .35, .95)
    # Working aircraft: soot behind the exhaust, dust low down, scuffs at the sill.
    soot = smooth(2.3, 3.0, z)*smooth(5.6, 3.2, z)*smooth(.42, .70, y)*(z < 6); c = lerp3(c, srgb('#241d1a'), np.clip(soot*(.55+.5*g), 0, .7))
    dust = smooth(-.18, -.68, y)*(.35+.65*smooth(-.2, .4, g)); c = lerp3(c, srgb('#8d8474'), np.clip(dust*.34, 0, 1)*(~inside)); rough += .28*dust+.10*np.maximum(fine, 0)
    c *= (1+.05*g+.035*fine)[:, None]
    # Interior: quilted lining, chequer-plate floor.
    lining = 1-.35*np.exp(-(np.minimum(np.abs(((y*3.1+z*3.1) % 1)-.5), np.abs(((y*3.1-z*3.1) % 1)-.5))/.05)**2)
    ci = srgb(CABIN)[None]*lining[:, None]; floor = inside & (y < -.535); plate = (np.sin(x*105)*np.sin(z*105) > .55); ci = np.where(floor[:, None], np.where(plate[:, None], srgb('#6d7479'), srgb('#43484d')), ci); c = np.where(inside[:, None], ci*(1+.2*g[:, None]), c)
    rough = np.where(inside, np.where(floor, .5, .85), rough); metal = np.where(floor, .7, np.where(inside, 0, metal))
    return c, np.clip(rough, .12, 1), metal, 0

# ---- sliding door: the piece missing from the hull, hung outside it ----
def door(p):
    x = np.abs(p[..., 0]); h = hull(p); d = np.maximum(np.maximum(out(p, SLIDE)-.008, .4-x), np.abs(h-.004)-.017)
    d = smax(d, -np.maximum(out(p, PANE), .3-x), .012); ring = np.maximum(np.abs(out(p, PANE)-.014)-.009, np.abs(h-.012)-.017); d = np.minimum(d, np.where(x > .4, ring, 9))
    q = np.stack([x, p[..., 1], p[..., 2]], -1); rib = np.maximum(np.maximum(np.abs(p[..., 1]+.33)-.055, np.abs(p[..., 2]-.19)-.46), np.abs(h-.020)-.007)
    return np.minimum(np.minimum(d, np.where(x > .4, rib, 9)), polyline(q, [(.975,-.02,-.31),(1.035,.02,-.31),(1.035,.20,-.31),(.975,.24,-.31)], .013)[0])
def door_c(p, n):
    y, z = p[:, 1], p[:, 2]; c, r, m, _ = body_c(p, n); g = fbm(p, 5, 4, .6, 3); k = y-(-.30+.055*(z+2.4))
    c = livery(k)
    c *= (1+.06*g)[:, None]; dust = smooth(-.18, -.6, y)*(.4+.6*smooth(-.2, .4, g)); c = lerp3(c, srgb('#8d8474'), dust*.34); inner = hull(p) < -.008; c[inner] = srgb(CABIN)
    rub = out(p, PANE) < .026; c[rub] = srgb('#0c0e11'); h = np.abs(p[:, 0]) > .995; grab = h & (np.abs(z+.31) < .02); c[grab] = srgb('#d8831c')
    return c, np.where(inner | rub, .75, .34+.3*dust), 0, 0

# ---- undercarriage ----
RUN = curve([(1.08,-1.10,-2.12),(1.08,-1.33,-1.96),(1.08,-1.47,-1.66),(1.08,-1.50,-1.2),(1.08,-1.50,.2),(1.08,-1.50,1.62)], 40)
def legs(p):
    d = {}; d['run'] = polyline(p, RUN, .043)[0]; d['arch'] = np.minimum(*[polyline(p, curve([(0,-.70,z),(.50,-.73,z),(.86,-.98,z),(1.08,-1.47,z)], 16), .038)[0] for z in (-.92, .98)])
    d['clamp'] = np.minimum(*[capsule(p, (1.08,-1.50,z-.09), (1.08,-1.50,z+.09), .062) for z in (-.92, .98)]); d['shoe'] = box(p, (1.08,-1.542,.05), (.030,.012,1.15), .006)
    x, z = p[..., 0], p[..., 2]; tread = np.maximum(box(p, (1.06,-1.02,-.02), (.105,.018,1.20), .010), -np.maximum(np.maximum(np.abs(x-1.06)-.080, slats(z, 13)*.038-.013), -9)); d['step'] = tread
    d['strut'] = np.minimum(*[capsule(p, (.80,-.62,z), (1.02,-1.02,z), .017) for z in (-.80, .80)])
    return d
def legs_c(p, n):
    d = legs(p); w = np.argmin(np.stack(list(d.values()), -1), -1); g = fbm(p, 14, 4, .6, 5); c = np.array([srgb(h) for h in ('#1c2025','#1c2025','#80878c','#8c9296','#34393e','#1c2025')])[w]*(1+.25*g[:, None])
    y = p[:, 1]; worn = (w == 0)*smooth(-1.49, -1.535, y); c = lerp3(c, srgb('#a3a8ab'), worn); edge = (w == 4) & (p[:, 0] > 1.145); c[edge] = srgb('#d8831c'); sn = smooth(.55, .9, n[:, 1]+.5*g)*(w < 4); return lerp3(c, srgb('#e9eef3'), sn*.75), np.array([.5,.5,.35,.4,.55,.5])[w]+.3*sn, np.array([.3,.3,1,1,.5,.3])[w]*(1-sn), 0

# ---- cabin furniture ----
def cabin(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; q = np.stack([x, y, z], -1); d = {}
    tilt = euler(x=-.16); puff = .010*np.abs(np.sin(x*31))*1.0
    pan = box(q, (.43,-.285,-1.02), (.225,.065,.245), .05); back = box(q, (.43,.10,-.735), (.215,.355,.055), .05, tilt); rest = box(q, (.43,.55,-.68), (.125,.085,.045), .035, tilt); bol = box(q, (.43,.02,-.775), (.09,.20,.03), .03, tilt)
    d['seat'] = np.minimum(smin(np.minimum(pan, back), bol, .03), rest)-.004*np.abs(np.sin((x-.43)*48))
    d['frame'] = np.minimum(box(q, (.43,-.45,-1.0), (.20,.10,.20), .02), np.minimum(capsule(q, (.24,.35,-.70), (.24,.48,-.68), .010), capsule(q, (.36,.42,-.70), (.36,.52,-.69), .010)))
    d['belt'] = np.minimum(polyline(q, [(.36,.46,-.76),(.36,.10,-.815),(.41,-.19,-.86)], .018)[0], polyline(q, [(.50,.46,-.76),(.50,.10,-.815),(.45,-.19,-.86)], .018)[0])
    d['bench'] = np.minimum(box(q, (.38,-.29,.68), (.40,.07,.23), .05), box(q, (.38,.10,.885), (.40,.33,.045), .035))-.005*np.abs(np.sin(x*24)); d['legsb'] = box(q, (.38,-.45,.72), (.36,.10,.02), .01)
    dash = np.maximum(box(q, (0,-.115,-1.99), (.50,.185,.12), .04), -box(q, (.0,-.10,-1.86), (.44,.135,.02), .01)); hood = box(q, (0,.085,-1.955), (.53,.022,.19), .018); ped = box(q, (0,-.36,-1.62), (.125,.20,.36), .03)
    d['dash'] = np.minimum(np.minimum(dash, hood), ped); knob = np.full(x.shape, 9., F)
    for i in range(2):
        for j in range(6): knob = np.minimum(knob, capsule(q, (.03+.055*i,-.150,-1.90+.085*j), (.03+.055*i,-.135,-1.90+.085*j), .009))
    d['knob'] = knob; d['stick'] = np.minimum(polyline(q, [(.43,-.54,-1.48),(.43,-.34,-1.42),(.43,-.16,-1.45)], .013)[0], capsule(q, (.43,-.15,-1.45), (.43,-.06,-1.465), .023)); d['coll'] = capsule(q, (.17,-.42,-.92), (.17,-.22,-1.26), .015, .022)
    net = np.minimum(np.abs(((x*7.5) % 1)-.5), np.abs(((y*7.5) % 1)-.5))/7.5-.009; d['net'] = np.maximum(net, np.maximum(np.abs(z-.835)-.010, np.maximum(np.abs(y-.42)-.30, x-.72)))
    d['bag'] = np.minimum(ellipsoid(q, (.62,-.38,.18), (.15,.15,.30)), box(q, (.0,-.42,.20), (.20,.115,.24), .03))
    return d
def cabin_c(p, n):
    d = cabin(p); K = list(d); w = np.argmin(np.stack([d[k] for k in K], -1), -1); g = fbm(p, 12, 4, .6, 5); t = dict(seat=('#454d52',.9,0), frame=('#5e656a',.45,.8), belt=('#c4731a',.8,0), bench=('#4a5358',.9,0), legsb=('#5e656a',.45,.8), dash=('#23262b',.78,0), knob=('#59626a',.4,.5), stick=('#17191d',.55,.2), coll=('#17191d',.55,.2), net=('#c58a2a',.85,0), bag=('#8f2a16',.8,0))
    c = np.array([srgb(t[k][0]) for k in K])[w]*(1+.22*g[:, None]); rest = (K.index('seat') == w) & (p[:, 1] > .46); c[rest] = srgb('#8d1a10')
    return c, np.array([t[k][1] for k in K])[w], np.array([t[k][2] for k in K])[w], 0

def halve(ob):
    b = bmesh.new(); b.from_mesh(ob.data); bmesh.ops.bisect_plane(b, geom=b.verts[:]+b.edges[:]+b.faces[:], plane_co=(0,0,0), plane_no=(-1,0,0), clear_outer=True); b.to_mesh(ob.data); b.free(); return ob
def make(name, fn, col, lo, hi, h, tris):
    o = sculpt(name+'_h', fn, lo, hi, h); c, r, m, k = col(g_points(o), g_normals(o)); paint(o, c, r, m, k); return name, o, halve(low_from(o, tris, name+'_l'))
def pane(name, mask, tris, lo, hi, off=-.012):
    """Glass is the hull surface itself, trimmed to the openings."""
    o = sculpt(name, lambda p: hull(p)-off, lo, hi, .020); p = g_points(o); inside = (mask(p) < .016) & (np.abs(p[:, 0]) > -1)
    b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[v for v in b.verts if not inside[v.index]], context='VERTS'); b.to_mesh(o.data); b.free()
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris/max(1, len(o.data.polygons)*2)); select([o], o); bpy.ops.object.modifier_apply(modifier='d'); halve(o)
    m = bpy.data.materials.new(name); o.data.materials.clear(); o.data.materials.append(m); o.data.name = o.name = name; return o
parts = [make('hull', body, body_c, (-.03,-1.0,-2.72), (1.16,1.95,7.16), .0075, 26000), make('door', door, door_c, (.42,-.64,-.50), (1.08,.74,.90), .0065, 1800),
    make('skid', lambda p: np.min(np.stack(list(legs(p).values()), -1), -1), legs_c, (-.03,-1.60,-2.2), (1.2,-.55,1.70), .0065, 5200),
    make('cabin', lambda p: np.min(np.stack(list(cabin(p).values()), -1), -1), cabin_c, (-.03,-.60,-2.2), (.86,.78,.98), .0065, 9000)]
glass = [pane('glass', glazing, 2600, (-.03,-.7,-2.7), (1.0,.95,-.45)), pane('door_glass', lambda p: np.maximum(out(p, PANE), .3-np.abs(p[..., 0])), 260, (.4,-.2,-.45), (1.02,.7,.80), .004)]
for o in glass: o.hide_render = True
bake_set('helicopter', parts, 2048, extrude=.016, ao=.6, ao_distance=.45, quality=88, spread=14, double=True)
export('helicopter', [bpy.data.objects[n] for n in ('hull','door','skid','cabin')]+glass, 88)
print(os.path.getsize(os.path.join(OUT, 'helicopter.glb'))//1000, 'KB')
