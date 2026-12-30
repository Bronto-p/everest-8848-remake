"""Original sculpting kit: signed-distance modelling, detail painting, baking and GLB export.

Run through Blender: Blender -b -P art/<asset>.py
Nothing here reads files from any other game. Every shape and colour is computed.
"""
import bpy, os, sys, math, time
import numpy as np
import openvdb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'models')
TMP = os.path.expanduser('~/.t3/scratch/everest-art')
F = np.float32
# EVEREST_DRAFT=1 gives quick, rough bakes for iteration. Shipping assets use the full pass.
DRAFT = os.environ.get('EVEREST_DRAFT') == '1'

# ---------- noise ----------
def _hash(ix, iy, iz, seed=0):
    k = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xffffffff
    k = ((k ^ (k >> 13)) * 1274126177) & 0xffffffff
    k = ((k ^ (k >> 16)) * 2246822519) & 0xffffffff
    return ((k ^ (k >> 15)) & 0xffffff).astype(F) / 16777216.0

def noise(p, scale=1.0, seed=0):
    q = p * scale
    i = np.floor(q); f = (q - i).astype(F); i = i.astype(np.int64)
    u = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = i[..., 0], i[..., 1], i[..., 2]
    def c(a, b, d): return _hash(x + a, y + b, z + d, seed)
    ux, uy, uz = u[..., 0], u[..., 1], u[..., 2]
    x00 = c(0,0,0)*(1-ux)+c(1,0,0)*ux; x10 = c(0,1,0)*(1-ux)+c(1,1,0)*ux
    x01 = c(0,0,1)*(1-ux)+c(1,0,1)*ux; x11 = c(0,1,1)*(1-ux)+c(1,1,1)*ux
    return ((x00*(1-uy)+x10*uy)*(1-uz)+(x01*(1-uy)+x11*uy)*uz)*2-1

def fbm(p, scale=1.0, octaves=5, gain=.5, seed=0, lac=2.03):
    t = np.zeros(p.shape[:-1], F); a = 1.0; n = 0.0
    for o in range(octaves):
        t += a * noise(p, scale, seed + o * 17); n += a
        a *= gain; scale *= lac
    return t / n

def ridged(p, scale=1.0, octaves=4, gain=.5, seed=0):
    t = np.zeros(p.shape[:-1], F); a = 1.0; n = 0.0
    for o in range(octaves):
        t += a * (1 - np.abs(noise(p, scale, seed + o * 13)) * 2); n += a
        a *= gain; scale *= 2.07
    return t / n

def worley(p, scale=1.0, seed=0):
    """Returns nearest and second-nearest feature distance."""
    q = p * scale; base = np.floor(q)
    d1 = np.full(p.shape[:-1], 9., F); d2 = d1.copy()
    for a in (-1,0,1):
        for b in (-1,0,1):
            for c in (-1,0,1):
                cell = base + np.array([a,b,c], F); ci = cell.astype(np.int64)
                o = np.stack([_hash(ci[...,0],ci[...,1],ci[...,2],seed+s) for s in (1,2,3)], -1)
                d = np.linalg.norm(cell + o - q, axis=-1).astype(F)
                d2 = np.minimum(d2, np.maximum(d1, d)); d1 = np.minimum(d1, d)
    return d1, d2

# ---------- scalar helpers ----------
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def lerp3(a, b, t): return np.asarray(a, F) + (np.asarray(b, F) - np.asarray(a, F)) * t[..., None]
def smin(a, b, k):
    h = np.clip(k - np.abs(a - b), 0, None) / k
    return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def srgb(h):
    c = np.array([int(h[i:i+2], 16) / 255 for i in (1, 3, 5)], F)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(F)

# ---------- distance primitives (p: [...,3]) ----------
def V(*a): return np.array(a, F)
def ball(p, c, r): return np.linalg.norm(p - V(*c), axis=-1) - r
def ellipsoid(p, c, r):
    q = p - V(*c); r = V(*r)
    k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def capsule(p, a, b, ra, rb=None):
    a, b = V(*a), V(*b); rb = ra if rb is None else rb
    pa, ba = p - a, b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)
def box(p, c, half, r=0., rot=None):
    q = p - V(*c)
    if rot is not None: q = q @ np.asarray(rot, F)
    d = np.abs(q) - V(*half) + r
    return np.linalg.norm(np.maximum(d, 0), axis=-1) + np.minimum(d.max(-1), 0) - r
def euler(x=0, y=0, z=0):
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]]) @ np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]) @ np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
def polyline(p, pts, r):
    """Distance to a tube and normalised position along it."""
    pts = [V(*x) for x in pts]
    seg = [np.linalg.norm(b - a) for a, b in zip(pts, pts[1:])]; total = sum(seg); run = 0
    best = np.full(p.shape[:-1], 1e3, F); at = np.zeros_like(best)
    for (a, b), n in zip(zip(pts, pts[1:]), seg):
        ba = b - a; h = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
        d = np.linalg.norm(p - a - h[..., None] * ba, axis=-1)
        m = d < best; best = np.where(m, d, best); at = np.where(m, (run + h * n) / total, at); run += n
    return best - r, at
def curve(pts, n=40):
    pts = np.asarray(pts, float); out = []
    P = np.vstack([2*pts[0]-pts[1], pts, 2*pts[-1]-pts[-2]])
    m = len(pts) - 1
    for j in range(n + 1):
        t = j / n * m; i = min(int(t), m - 1); u = t - i
        a, b, c, d = P[i], P[i+1], P[i+2], P[i+3]
        out.append(b + .5*u*((c-a) + u*((2*a-5*b+4*c-d) + u*(3*(b-c)+d-a))))
    return np.array(out)

# ---------- meshing ----------
def polygonise(fn, lo, hi, h, band=3.0, coarse=5):
    """Evaluate fn densely only near its surface. Units are metres, z up."""
    t0 = time.time()
    if DRAFT: h = h * 1.6
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / (h * coarse)).astype(int) + 1
    axes = [lo[i] + np.arange(n[i]) * h * coarse for i in range(3)]
    g = np.stack(np.meshgrid(*axes, indexing='ij'), -1).astype(F)
    c = np.stack([fn(s) for s in g])
    reach = h * coarse * 1.9 + h * band
    full = np.repeat(np.repeat(np.repeat(np.where(c > 0, 1, -1).astype(F) * h * band, coarse, 0), coarse, 1), coarse, 2)
    blocks = np.argwhere(np.abs(c) < reach)
    o = np.arange(coarse)
    off = np.stack(np.meshgrid(o, o, o, indexing='ij'), -1).reshape(-1, 3)
    for k in range(0, len(blocks), 5000):
        b = blocks[k:k+5000]
        idx = (b[:, None] * coarse + off[None]).reshape(-1, 3)
        p = (lo + idx * h).astype(F)
        full[idx[:, 0], idx[:, 1], idx[:, 2]] = np.clip(fn(p), -h * band, h * band)
    grid = openvdb.FloatGrid(h * band)
    grid.copyFromArray(full, tolerance=0)
    pts, quads = grid.convertToQuads(0.0)
    pts = pts * h + lo
    print(f'  mesh {len(pts)} verts, {time.time()-t0:.1f}s', flush=True)
    return pts.astype(F), quads

def mesh(name, pts, faces, smooth_shade=True):
    m = bpy.data.meshes.new(name)
    pts = np.asarray(pts, F); faces = np.asarray(faces, np.int32)
    m.vertices.add(len(pts)); m.vertices.foreach_set('co', pts.ravel())
    k = faces.shape[1]
    m.loops.add(faces.size); m.loops.foreach_set('vertex_index', faces.ravel())
    m.polygons.add(len(faces)); m.polygons.foreach_set('loop_start', np.arange(len(faces), dtype=np.int32) * k)
    m.update(calc_edges=True); m.validate()
    if smooth_shade: m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool))
    ob = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(ob)
    return ob
def grid_surface(name, P, closed_u=False):
    """P is [rows, columns, 3]."""
    r, c = P.shape[:2]; i = np.arange(r * c).reshape(r, c)
    if closed_u: i = np.hstack([i, i[:, :1]])
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return mesh(name, P.reshape(-1, 3), f)
def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3, F); ob.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def normals(ob):
    a = np.empty(len(ob.data.vertices) * 3, F); ob.data.vertex_normals.foreach_get('vector', a); return a.reshape(-1, 3)
def paint(ob, colour, rough=.8, metal=0., mask=0.):
    n = len(ob.data.vertices)
    for name, rgb in (('col', colour), ('orm', None)):
        a = np.ones((n, 4), F)
        if rgb is not None: a[:, :3] = np.clip(rgb, 0, 1)
        else: a[:, 0] = mask; a[:, 1] = rough; a[:, 2] = metal
        at = ob.data.attributes.new(name, 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', a.ravel())

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'METAL'
    s.cycles.device = 'CPU' if DRAFT else 'GPU'; s.cycles.samples = 1
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w'); s.render.threads_mode = 'FIXED'; s.render.threads = 6

def select(obs, active):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = active
def low_from(high, tris, name):
    o = high.copy(); o.data = high.data.copy(); o.name = name
    bpy.context.collection.objects.link(o)
    for a in ('col', 'orm'):
        if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
    count = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if count > tris:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / count
        select([o], o); bpy.ops.object.modifier_apply(modifier='d')
    o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    return o

def _emit(name, attribute):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = attribute
    e = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(a.outputs['Color'], e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
def _pixels(im):
    a = np.empty(im.size[0] * im.size[1] * 4, F); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)
def _image(name, px, data):
    h, w = px.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    a = np.ones((h, w, 4), F); a[..., :3] = np.clip(px[..., :3], 0, 1)
    if not data:
        c = a[..., :3]; a[..., :3] = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1/2.4) - .055)
    im.pixels.foreach_set(a.ravel()); im.update()
    path = os.path.join(TMP, name + '.png'); im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    return im

def bake_set(name, parts, size=1024, extrude=.02, ao=.75, angle=62, margin=.006, quality=88, ao_distance=.35, spread=None, double=False):
    """parts: [(part name, high object, low object)]. Shares one packed atlas."""
    t0 = time.time(); sc = bpy.context.scene
    if DRAFT: size //= 2
    step = spread or max(max(h.dimensions) for _, h, _ in parts) * 1.6 + extrude * 4
    for i, (_, h, l) in enumerate(parts): h.location.x = l.location.x = i * step
    lows = [l for _, _, l in parts]
    select(lows, lows[0])
    for l in lows:
        while l.data.uv_layers: l.data.uv_layers.remove(l.data.uv_layers[0])
        l.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=.2)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    target = bpy.data.materials.new(name); target.use_nodes = True
    tex = target.node_tree.nodes.new('ShaderNodeTexImage'); target.node_tree.nodes.active = tex
    for l in lows: l.data.materials.clear(); l.data.materials.append(target)
    # One joined receiver and one joined source: four bakes in total, however many parts there are.
    def joined(obs):
        copies = []
        for o in obs:
            c = o.copy(); c.data = o.data.copy(); bpy.context.collection.objects.link(c); copies.append(c)
        select(copies, copies[0])
        if len(copies) > 1: bpy.ops.object.join()
        return copies[0]
    low = joined(lows); high = joined([h for _, h, _ in parts])
    for _, h, l in parts: h.hide_render = l.hide_render = True
    col, orm = _emit('hc', 'col'), _emit('ho', 'orm')
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = extrude; sc.render.bake.max_ray_distance = extrude * 2.4
    sc.render.bake.margin = max(6, size // 128); sc.render.bake.margin_type = 'EXTEND'
    got = {}
    for channel, kind in (('albedo', 'EMIT'), ('orm', 'EMIT'), ('normal', 'NORMAL'), ('ao', 'AO')):
        im = bpy.data.images.new(name + '_' + channel + '_raw', size, size, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        if channel == 'normal': im.generated_color = (.5, .5, 1, 1)
        tex.image = im
        sc.cycles.samples = {'ao': 8 if DRAFT else 32}.get(channel, 1 if DRAFT else 3)
        if channel == 'ao': sc.world.light_settings.distance = ao_distance
        high.data.materials.clear(); high.data.materials.append(orm if channel == 'orm' else col)
        select([high, low], low)
        bpy.ops.object.bake(type=kind, use_clear=True)
        got[channel] = _pixels(im)
        print(f'  baked {channel} {time.time()-t0:.1f}s', flush=True)
    bpy.data.objects.remove(low); bpy.data.objects.remove(high)
    occ = got['ao'][..., :1]
    albedo = got['albedo'][..., :3] * mix(1, occ, ao)
    target.use_backface_culling = not double
    images = [_image(name + '_a', albedo, False), _image(name + '_n', got['normal'], True), _image(name + '_o', got['orm'], True)]
    t = target.node_tree; t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial'); bsdf = t.nodes.new('ShaderNodeBsdfPrincipled')
    t.links.new(bsdf.outputs[0], out.inputs[0])
    nodes = []
    for im in images:
        n = t.nodes.new('ShaderNodeTexImage'); n.image = im; nodes.append(n)
    t.links.new(nodes[0].outputs[0], bsdf.inputs['Base Color'])
    nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(nodes[1].outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    sp = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(nodes[2].outputs[0], sp.inputs[0])
    t.links.new(sp.outputs['Green'], bsdf.inputs['Roughness']); t.links.new(sp.outputs['Blue'], bsdf.inputs['Metallic'])
    for (part, h, l) in parts:
        l.location = h.location = (0, 0, 0); l.name = part; l.data.name = part; l.hide_render = False
        bpy.data.objects.remove(h)
        l.data.validate()
    export(name, lows, quality)
    print(f'{name}: {sum(len(p.vertices)-2 for l in lows for p in l.data.polygons)} tris, {os.path.getsize(os.path.join(OUT,name+".glb"))/1e3:.0f} KB, {time.time()-t0:.0f}s', flush=True)

def export(name, obs, quality=88):
    os.makedirs(OUT, exist_ok=True)
    select(obs, obs[0])
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True,
        export_image_format='WEBP', export_image_quality=quality, export_yup=True, export_animations=False,
        export_apply=True, export_tangents=False, export_extras=False)

def glb_axis(x, y, z):
    """Author in the game's axes (y up, -z forward); Blender is z up."""
    return (x, -z, y)

# ---------- authoring in the game's axes (x right, y up, -z forward) ----------
def game(fn):
    return lambda p: fn(np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1))
def g_points(ob):
    p = coords(ob); return np.stack([p[:, 0], p[:, 2], -p[:, 1]], -1)
def g_normals(ob):
    p = normals(ob); return np.stack([p[:, 0], p[:, 2], -p[:, 1]], -1)
def sculpt(name, fn, lo, hi, h):
    """fn and bounds use game axes."""
    a = (lo[0], -hi[2], lo[1]); b = (hi[0], -lo[2], hi[1])
    return mesh(name, *polygonise(game(fn), a, b, h))
def polygon2(u, v, pts):
    """Signed distance to a closed 2D outline."""
    d = np.full(u.shape, 1e9, F); s = np.ones(u.shape, F); n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[i - 1]
        ex, ey = b[0]-a[0], b[1]-a[1]; wx, wy = u-a[0], v-a[1]
        t = np.clip((wx*ex+wy*ey)/(ex*ex+ey*ey), 0, 1)
        d = np.minimum(d, (wx-ex*t)**2+(wy-ey*t)**2)
        c1, c2, c3 = v >= a[1], v < b[1], ex*wy > ey*wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d)
def extrude(d2, w, half, r=0.):
    a = np.stack([d2 + r, np.abs(w) - half + r], -1)
    return np.minimum(a.max(-1), 0) + np.linalg.norm(np.maximum(a, 0), axis=-1) - r
