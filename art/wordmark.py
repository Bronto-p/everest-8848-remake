"""Chiselled steel title with wind-packed snow on its ledges.
Everything is derived from the distance field of our own licensed glyphs: LOGO_DIR=<dir with title.ttf, digits.ttf> python3 art/wordmark.py"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
F = os.path.expanduser(os.environ['LOGO_DIR']); W, PAD, K = 1200, 46, 3
rng = np.random.default_rng(8848)
def noise(shape, scale):
    s = [max(2, int(n/c)+2) for n, c in zip(shape, scale)]
    g = nd.zoom(rng.random(s), [n/m for n, m in zip(shape, s)], order=3)
    return np.pad(g, [(0, max(0, n-m)) for n, m in zip(shape, g.shape)], 'edge')[:shape[0], :shape[1]]
def line(text, font, tracking):
    f = ImageFont.truetype(os.path.join(F, font), 600); xs, x = [], 0
    for ch in text:
        b = f.getbbox(ch); xs.append(x-b[0]); x += b[2]-b[0]+tracking
    im = Image.new('L', (int(x-tracking)+4, 1000), 0); d = ImageDraw.Draw(im)
    for ch, px in zip(text, xs): d.text((px, 60), ch, font=f, fill=255)
    im = im.crop(im.getbbox()); w = W*K
    return im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
a, b = line('珠穆朗玛峰', 'title.ttf', 44), line('8848', 'digits.ttf', 26)
gap = 34*K; P = PAD*K
mask = Image.new('L', (W*K+2*P, a.height+gap+b.height+2*P), 0)
mask.paste(a, (P, P)); mask.paste(b, (P, P+a.height+gap)); split = P+a.height+gap//2
m = np.asarray(mask, np.float32)/255; ins = m > .5; H, L = m.shape
yy, xx = np.mgrid[0:H, 0:L].astype(np.float32)
d = nd.distance_transform_edt(ins).astype(np.float32)
# A narrow outer bevel, a flat land, then a chiselled ridge along each stroke's spine.
h = d*1.05; h = nd.gaussian_filter(h, 1.6)
gy, gx = np.gradient(h); brushed = nd.gaussian_filter(rng.standard_normal((H, L)), (1.0, 30))*3.2
chips = noise((H, L), (26, 40)); dents = noise((H, L), (9, 14))
gx += np.gradient(chips, axis=1)*14 + np.gradient(dents, axis=1)*3.2; gy += np.gradient(chips, axis=0)*14 + np.gradient(dents, axis=0)*3.2 + brushed*.05
n = np.stack([-gx, -gy, np.full_like(gx, .92)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
def unit(v): v = np.array(v, np.float32); return v/np.linalg.norm(v)
def ramp(t, stops):
    p = [s[0] for s in stops]; return np.stack([np.interp(t, p, [s[1][i] for s in stops]) for i in range(3)], -1).astype(np.float32)
# Mirror an alpine dusk: dark valley, bright snow line, blue zenith, and a low gold sun on the right.
r = 2*n[..., 2:3]*n - np.array([0, 0, 1], np.float32)
up = -r[..., 1]; side = r[..., 0]
env = ramp(up+.10*brushed, [(-1, (.17,.21,.31)), (-.35, (.27,.34,.47)), (-.04, (.52,.58,.67)), (.05, (.90,.91,.92)), (.30, (.70,.78,.90)), (1, (.30,.42,.66))])
gold = np.clip(side*.95+up*.42, 0, 1)**1.5; env = env*(1-gold[..., None]*.42) + gold[..., None]*np.array([1.22,.76,.36], np.float32)*.86
spec = np.clip((r @ unit((.62,-.60,.52))), 0, 1)**42; env += spec[..., None]*np.array([1.5,1.18,.80], np.float32)
occl = np.clip(d/(9*K), 0, 1); env *= (.80+.20*occl)[..., None]
env *= (1.04-.16*(yy/H))[..., None]
rim = np.clip(1-np.abs(d-2.2*K)/(1.2*K), 0, 1)*np.clip(-n[..., 1]+.45*n[..., 0]+.1, 0, 1); env += rim[..., None]*.35
# Snow settles where a stroke's upper edge faces the sky.
top = np.zeros_like(d); run = np.zeros(L, np.float32)
for y in range(H): run = np.where(ins[y], run+1, 0); top[y] = run
flat = nd.gaussian_filter(np.where(ins & ~np.roll(ins, 1, 0), 1., 0.), (2.5*K, 7*K)); 
drift = noise((H, L), (90, 60)); fine = noise((H, L), (30, 12))
big = (yy > split).astype(np.float32)
thick = (3.2+big*7)*K*np.clip((drift-.30)*2.1, 0, 1)*(.72+.6*fine)
snow = ins & (top < thick) & (nd.maximum_filter(flat, 5) > .0045)
snow = nd.binary_opening(snow, iterations=2)
heap = nd.shift(snow.astype(np.float32), (-1.6*K, 0), order=0)
snow = np.maximum(snow, heap*(~ins)) > .5
sd = nd.distance_transform_edt(snow).astype(np.float32); sh = nd.gaussian_filter(np.sqrt(np.clip(sd, 0, None))*3.1+fine*2, 1.7)
sy, sx = np.gradient(sh); sn = np.stack([-sx, -sy, np.full_like(sx, .85)], -1); sn /= np.linalg.norm(sn, axis=-1, keepdims=True)
warm = np.clip(sn @ unit((.75,-.55,.35)), 0, 1); cool = np.clip(sn @ unit((-.5,-.6,.6)), 0, 1)
scol = np.array([.40,.50,.70], np.float32) + warm[..., None]*np.array([.80,.58,.36], np.float32) + cool[..., None]*np.array([.16,.22,.32], np.float32)
sa = nd.gaussian_filter(snow.astype(np.float32), .9)
drop = nd.gaussian_filter(nd.shift(snow.astype(np.float32), (3*K, 1*K), order=0), 2*K); env *= (1-.42*drop*ins)[..., None]
face = env*(1-sa[..., None]) + scol*sa[..., None]; fa = np.maximum(nd.gaussian_filter(m, .7), sa)
# Extrusion: the block's own thickness, darkest at the back.
D = 11*K; body = np.zeros((H, L), np.float32); tone = np.zeros((H, L), np.float32)
for k in range(D, 0, -1):
    s = nd.shift(m, (k*.92, -k*.42), order=0); body = np.maximum(body, s); tone = np.where(s > .5, 1-k/D, tone)
strata = noise((H, L), (6, 90)); wall = ramp(tone, [(0, (.02,.035,.07)), (1, (.15,.19,.27))])*(.72+.56*strata)[..., None]
haze = nd.gaussian_filter(np.maximum(body, fa), 9*K)*.42
rgb = np.zeros((H, L, 3), np.float32)+np.array([.01,.02,.05], np.float32); al = haze
for c, q in ((wall, body), (face, fa)): 
    na = q+al*(1-q); rgb = (c*q[..., None]+rgb*(al*(1-q))[..., None])/np.maximum(na, 1e-4)[..., None]; al = na
rgb = rgb*(1.12*rgb+.03)/(rgb*(1.02*rgb+.42)+.10)
out = np.concatenate([np.clip(rgb, 0, 1), np.clip(al, 0, 1)[..., None]], -1)
im = Image.fromarray((out*255+.5).astype(np.uint8), 'RGBA').resize((L//K, H//K), Image.LANCZOS)
im.save('public/art/wordmark.webp', quality=90, method=6, alpha_quality=92); print(im.size, os.path.getsize('public/art/wordmark.webp')//1024, 'KB')
bg = Image.new('RGBA', im.size, (30, 48, 78, 255)); bg.alpha_composite(im); bg.convert('RGB').save(os.path.join(F, 'wm.jpg'), quality=93)
