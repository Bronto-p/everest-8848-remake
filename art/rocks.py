import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *

reset()
def boulder(seed, size, slab, fracture):
    rng = np.random.default_rng(seed)
    size = V(*size); planes = []
    for i in range(11):
        d = rng.normal(size=3); d[2] *= .8; d /= np.linalg.norm(d)
        planes.append((d.astype(F), F(rng.uniform(.60, .86))))
    bed = V(rng.uniform(-.25,.25), rng.uniform(-.25,.25), 1); bed /= np.linalg.norm(bed)
    def shape(p):
        q = p / size
        warp = np.stack([noise(q, 1.7, seed + k) for k in range(3)], -1) * .13
        w = q + warp
        d = (np.sum(np.abs(w) ** 5, -1) ** .2) - .93
        for n, o in planes: d = smax(d, w @ n - o, .035)
        d = d * size.min()
        # Bedding: hard layers stand proud and break in short ledges.
        h = (p @ bed) * slab + .45 * fbm(p, 1.1, 3, seed=seed + 9)
        f = h - np.floor(h); layer = _h(np.floor(h), seed)
        ledge = smooth(.0, .16, f) * (1 - smooth(.86, 1.0, f))
        d = d + (.026 * (1 - ledge) + .085 * (layer - .5)) * .8
        c1, c2 = worley(p * V(1, 1, .72) + .12 * noise(p, 3, seed + 5)[..., None], fracture, seed)
        crack = 1 - smooth(.0, .07, c2 - c1)
        d = d + crack * .04
        d = d - .042 * fbm(p, 2.6, 5, .55, seed + 21) - .010 * ridged(p, 13, 3, .5, seed + 31)
        return d
    return shape, bed
def _h(i, seed): 
    i = i.astype(np.int64); return _hash(i, i * 0 + 3, i * 0 + 7, seed)
from sculpt import _hash

parts = []
spec = [
    ('boulder_a', 11, (1.35, 1.05, .82), 3.4, 1.0, 2600), ('boulder_b', 23, (1.0, 1.25, .62), 4.6, 1.1, 2200),
    ('boulder_c', 37, (.95, .85, 1.18), 3.6, 1.2, 2400), ('slab_a', 41, (1.5, .95, .42), 6.5, 1.0, 1800),
    ('pebble_a', 71, (1., .82, .6), 3., 1.2, 84), ('pebble_b', 73, (.8, 1., .5), 3.5, 1.2, 84),
    ('stone_a', 53, (1., .8, .66), 4., 1.4, 420), ('stone_b', 67, (.85, 1., .55), 5., 1.4, 420),
]
for name, seed, size, slab, frac, tris in spec:
    fn, bed = boulder(seed, size, slab, frac)
    b = np.array(size) * 1.28 + .1
    pts, quads = polygonise(fn, -b, b, .0125 if tris > 1000 else .02)
    hi = mesh(name + '_h', pts, quads)
    p, n = coords(hi), normals(hi)
    h = (p @ bed) * slab + .45 * fbm(p, 1.1, 3, seed=seed + 9)
    band = _h(np.floor(h), seed + 3); fine = fbm(p * V(1, 1, 3.6), 5.5, 5, .6, seed + 71)
    c = lerp3(srgb('#8d7d6c'), srgb('#6b6057'), smooth(.25, .85, band))
    c = lerp3(c, srgb('#a68e74'), smooth(.74, .97, _h(np.floor(h), seed + 8)) * .5)
    c = c * (1 + .34 * fine[..., None])
    rust = smooth(.05, .45, fbm(p, 1.9, 4, .55, seed + 90)) ; c = lerp3(c, srgb('#8a5a36'), rust * .33)
    c1, c2 = worley(p * V(1, 1, .72) + .12 * noise(p, 3, seed + 5)[..., None], frac, seed)
    crack = 1 - smooth(.0, .06, c2 - c1); f = h - np.floor(h)
    seam = 1 - smooth(0, .07, f)
    c = lerp3(c, srgb('#2e2a28'), np.clip(crack * .85 + seam * .55, 0, .9))
    lichen = smooth(.32, .5, fbm(p, 7, 4, .5, seed + 120)) * smooth(.1, .7, n[:, 2])
    c = lerp3(c, srgb('#a9a183'), lichen * .3)
    grain = noise(p, 95, seed + 4); c = c * (1 + .13 * grain[..., None])
    paint(hi, c, .82 + .12 * fine, 0)
    parts.append((name, hi, low_from(hi, tris, name + '_l')))
bake_set('rocks', parts, 2048, extrude=.05, ao=.72, ao_distance=.5, quality=84)
