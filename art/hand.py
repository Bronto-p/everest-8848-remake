"""Leather mountaineering glove closed around a vertical shaft."""
from sculpt import *
WRIST = [.079, -.044, .098]
YS = [.0375, .0115, -.0145, -.0395]
RAD = [.0150, .0155, .0150, .0138]
def chain(i):
    y = YS[i]; k = [1., 1.03, 1., .93][i]; dz = [0, -.003, -.001, .004][i]
    return [(.050*k, y*.94+.001, -.012+dz), (.030*k, y, -.041*k+dz), (-.010*k, y-.001, -.0455*k+dz),
            (-.0385*k, y-.003, -.022*k), (-.0385*k, y-.004, .006), (-.018*k, y-.004, .0215)]
FINGERS = [curve(chain(i), 22) for i in range(4)]
THUMB = curve([(.049, -.004, .046), (.036, .027, .050), (.008, .046, .046), (-.022, .049, .026), (-.034, .046, .002)], 20)
def parts(p):
    ds, ts = [], []
    for f, r in zip(FINGERS, RAD):
        d, t = polyline(p, f, 0)
        bulge = r * (1 + .07*np.cos((t-.24)*12.6) - .10*smooth(.8, 1., t))
        ds.append(d - bulge); ts.append(t)
    d, t = polyline(p, THUMB, 0)
    ds.append(d - (.0175 + .0035*np.exp(-((t-.15)/.2)**2) - .0025*smooth(.7,1,t))); ts.append(t)
    return ds, ts
def palm(p):
    a = box(p, (.056, -.002, .012), (.0125, .047, .030), .0125, euler(0, .16, 0))
    heel = ellipsoid(p, (.044, -.014, .046), (.026, .040, .026))
    wrist = capsule(p, (.055, -.012, .048), WRIST, .034, .037)
    return smin(smin(a, heel, .02), wrist, .028)
def leather(p):
    ds, ts = parts(p)
    f = ds[0]
    for d in ds[1:4]: f = smin(f, d, .0032)
    body = smin(f, palm(p), .012)
    return smin(body, ds[4], .005), ds, ts
def shape(p):
    d, ds, ts = leather(p)
    seam = seams(p, ds, ts)
    d = d - .0011*np.exp(-(seam/.0011)**2) + .0007*np.exp(-((np.abs(seam)-.0026)/.0009)**2)
    # Folds gather on the inside of each joint and relax over the pads.
    for i in range(5):
        near = np.exp(-(np.clip(ds[i], 0, None)/.004)**2)
        for at in ((.30, .56, .80) if i < 4 else (.40, .72)):
            u = (ts[i]-at)/.030
            d = d + near*.0011*np.exp(-u*u)*(1+.8*np.cos(u*6.5))
    d = d - .0010*ridged(p*V(1,1,1), 62, 3, .55, 5) - .00045*fbm(p, 240, 3, .5, 9)
    grip = np.linalg.norm(p[..., [0, 2]], axis=-1)
    return smax(d, .0158 - grip, .002)
def seams(p, ds, ts):
    """Signed distance from the tan panel edge. Negative is tan leather."""
    best = np.full(p.shape[:-1], .05, F); who = np.argmin(np.stack(ds, -1), -1)
    for i in range(4):
        y = np.abs(p[..., 1] - (YS[i]-.002)) - .0098
        edge = smax(y, (.07-ts[i])*.12, .002)
        edge = smax(edge, (ts[i]-.93)*.12, .002)
        best = np.where(who == i, edge, best)
    thumb = np.abs(p[..., 1] - (.030+.022*smooth(0, .7, ts[4]))) - .011
    best = np.where(who == 4, thumb, best)
    back = palm(p)
    panel = smax(np.abs(p[..., 1]+.004)-.029, np.abs(p[..., 2]-.018)-.030, .012)
    hand = (back < np.min(np.stack(ds, -1), -1))
    return np.where(hand, panel, best)
def finish(hi):
    p, n = g_points(hi), g_normals(hi)
    d, ds, ts = leather(p); s = seams(p, ds, ts); who = np.argmin(np.stack(ds, -1), -1)
    grain = fbm(p, 150, 4, .55, 3); wear = fbm(p, 24, 4, .55, 11); crease = ridged(p, 62, 3, .55, 5)
    tan = lerp3(srgb('#b9722f'), srgb('#7f4519'), smooth(-.25, .45, wear))
    tan = lerp3(tan, srgb('#d9a05c'), smooth(.15, .6, crease)*.38) * (1+.22*grain[..., None])
    dark = lerp3(srgb('#2b211a'), srgb('#46362a'), smooth(-.1, .5, wear)) * (1+.25*grain[..., None])
    c = lerp3(tan, dark, smooth(-.0004, .0004, s))
    along = np.choose(who, [t*.17 for t in ts[:4]] + [ts[4]*.12]); along = np.where(palm(p) < np.min(np.stack(ds,-1),-1), p[:,2]+p[:,1], along)
    stitch = (1-smooth(.0004, .0009, np.abs(np.abs(s+.0021)))) * smooth(-.25, .15, np.sin(along*2*np.pi/.0042))
    c = lerp3(c, srgb('#e8d2a4'), stitch*.9)
    axis = V(*WRIST)-V(.055,-.012,.048); axis /= np.linalg.norm(axis)
    cuff = smooth(.0, .004, (p-mix(V(.055,-.012,.048), V(*WRIST), .66)) @ axis)
    c = lerp3(c, srgb('#15181d')*(1+.3*np.sin((p@axis)*2400)[..., None]), cuff)
    frost = smooth(.30, .62, fbm(p, 30, 4, .6, 40)) * smooth(.2, .8, n[:, 1]); c = lerp3(c, srgb('#dfe8f0'), frost*.35)
    paint(hi, c, np.clip(.62 + .14*grain + .1*(s > 0) + .2*cuff, .35, .95), 0, 0)
