"""First-person glove closed around a vertical shaft, and the insulated sleeve behind it."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
reset()

import hand
hi = sculpt('hand_h', hand.shape, (-.062, -.095, -.068), (.125, .078, .125), .00085)
hand.finish(hi)
bake_set('glove', [('hand', hi, low_from(hi, 6200, 'hand_l'))], 1024, extrude=.004, ao=.8, ao_distance=.03, quality=90)

# ---- sleeve, authored along +z from the wrist: runtime turns it to the forearm ----
reset()
L = .50
def rings(z):  # quilt baffles, narrower near the wrist
    return z/.074 + .15
def tube(p):
    z = p[..., 2]; a = np.arctan2(p[..., 1], p[..., 0]); r = np.linalg.norm(p[..., :2], axis=-1)
    R = mix(.052, .088, smooth(.02, L, z))
    q = rings(z); f = q - np.floor(q)
    puff = np.sin(np.pi*np.clip(f, 0, 1))**.42
    # radial gathers at every stitch line
    k = np.exp(-(np.minimum(f, 1-f)/.17)**2)
    g = np.sin(a*17+3*np.sin(np.floor(q)*2.1)+2.2*noise(p, 26, 3))*.5+np.sin(a*29+np.floor(q)*5)*.3
    folds = .0032*k*g + .0050*fbm(p*V(1,1,2.0), 13, 4, .55, 7) + .0016*ridged(p*V(1,1,.7), 34, 3, .5, 19)
    body = r - (R*(.905+.115*puff) + folds)
    cuffR = .0515 + .0012*np.sin(z*1500)*0 + .001*fbm(p, 40, 3, .5, 2)
    cuff = np.maximum(r - cuffR, np.abs(z-.012)-.034)
    strap = np.maximum(np.abs(r-.0535)-.0022, np.abs(z-.020)-.0125)
    tab = box(p, (.0, .0555, .020), (.021, .0040, .0145), .002)
    d = smin(np.maximum(body, .030 - z), cuff, .006)
    return smin(np.minimum(d, strap), tab, .0015), f, strap, tab, cuff, body
def sleeve(p):
    d = tube(p)[0]
    return np.maximum(np.maximum(d, -.024 - p[..., 2]), p[..., 2]-L)
hi = sculpt('sleeve_h', sleeve, (-.12, -.12, -.03), (.12, .12, L+.004), .0021)
p, n = g_points(hi), g_normals(hi); d, f, strap, tab, cuff, body = tube(p)
weave = np.sin(p[:, 2]*2600)*np.sin(np.arctan2(p[:, 1], p[:, 0])*300)
w = fbm(p, 18, 4, .55, 8)
suit = np.ones((len(p), 3), F)*.80*(1+.16*w[..., None]+.05*weave[..., None])
stitch = (1-smooth(.012, .03, np.minimum(f, 1-f)))
suit = suit*(1-.42*stitch[..., None])
black = srgb('#161a20')*(1+.35*noise(p, 300, 4)[..., None])
is_suit = (body <= np.minimum(np.minimum(strap, tab), cuff) + .001) & (p[:, 2] > .032)
c = np.where(is_suit[:, None], suit, black)
c = np.where(((tab < .0012) & (p[:, 1] > .056))[:, None], srgb('#d8621c'), c)
frost = smooth(.28, .58, fbm(p, 21, 5, .62, 44)) * smooth(-.1, .7, n[:, 1])
c = lerp3(c, srgb('#e6eef5'), frost*.55)
paint(hi, c, .66 + .12*w + .15*frost, 0, is_suit.astype(F)*(1-frost*.55))
bake_set('sleeve', [('sleeve', hi, low_from(hi, 3000, 'sleeve_l'))], 1024, extrude=.008, ao=.8, ao_distance=.05, quality=88)
