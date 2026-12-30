"""Cold-weather cell pair for the outfitter, rendered to one transparent tile of public/art/tools.webp."""
import bpy, math, os
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def mat(n, c, r, m=0, coat=0):
    a = bpy.data.materials.new(n); a.use_nodes = True; b = a.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m; b.inputs['Coat Weight'].default_value = coat; return a
wrap, band, steel, dark, white = mat('w', (.012,.03,.055), .32, 0, .6), mat('b', (.95,.24,.03), .34, 0, .5), mat('s', (.75,.77,.79), .22, 1), mat('d', (.01,.01,.012), .6), mat('t', (.92,.92,.88), .4)
def cyl(r, z0, z1, m, x, y, bev=.02):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=z1-z0, location=(x, y, (z0+z1)/2)); o = bpy.context.object
    b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 5; b.limit_method = 'ANGLE'; o.data.materials.append(m); bpy.ops.object.shade_auto_smooth(); return o
def cell(x, y, rot):
    p = [cyl(.36, -1, .92, wrap, x, y, .05), cyl(.365, .30, .82, band, x, y, .008), cyl(.363, .24, .27, white, x, y, .004), cyl(.33, .90, .955, steel, x, y, .02), cyl(.13, .94, 1.06, steel, x, y, .03), cyl(.24, .945, .965, dark, x, y, .005), cyl(.345, -1.02, -.96, steel, x, y, .02)]
    # Six-armed snow crystal on the label.
    for k in range(3):
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (.018, .022, .34); a = k*math.pi/3
        o.rotation_euler = (0, a, 0); o.location = (x, y-.362, -.22); o.data.materials.append(white); p.append(o)
    e = bpy.data.objects.new('e', None); sc.collection.objects.link(e); e.location = (x, y, 0)
    bpy.context.view_layer.update()
    for o in p: o.parent = e; o.matrix_parent_inverse = e.matrix_world.inverted()
    e.rotation_euler = rot; return e
cell(-.42, .1, (.0, -.16, .25)); c = cell(.46, -.22, (0, .20, -.15)); c.location.z = -.08
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 90
cam.location = (0, -8, 3.1); cam.rotation_euler = (Vector((0, 0, -.02))-cam.location).to_track_quat('-Z', 'Y').to_euler()
for loc, e, s, col in (((3,-4,4), 420, 1.6, (1,.86,.7)), ((-4,-3,2), 190, 2.5, (.6,.78,1)), ((0,3,4), 320, 2, (1,1,1))):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = e; d.size = s; d.color = col; o = bpy.data.objects.new('l', d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5,.56,.64,1); w.node_tree.nodes['Background'].inputs[1].default_value = .5
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 512
sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = os.path.expanduser(os.environ['TILE']); bpy.ops.render.render(write_still=True)
