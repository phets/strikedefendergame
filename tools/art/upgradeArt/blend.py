"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): one unit's passes from its glb, in headless
Blender (Eevee and Freestyle). From the art director's mock-up kit (hog9_blend.py).

  blender -b -y --factory-startup --python blend.py -- <glb> <pose.json> <outdir> [preview]

pose.json: the pose (camera.py's dict: at, yaw, pitch, roll, lens, cam, sun_cam; optional gear_fold, crease, drop).
Writes into outdir, on a transparent film:
  tone.png       R = the sun's diffuse light (with shadows), G = the paint's luminance, A = coverage (canopy hidden)
  strokes.jsonl  Freestyle's visible edges, chained, as polylines (tag 'sil' outline, 'crs' folds): the hand redraws them
  preview.png    (preview only) the tone with the canopy, for framing
"""
import bpy, sys, os, math, json
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import camera as HP

argv = sys.argv[sys.argv.index('--') + 1:]
GLB, POSE, OUTD = argv[0], argv[1], os.path.abspath(argv[2])
PREVIEW = len(argv) > 3 and argv[3] == 'preview'
P = json.load(open(POSE))
os.makedirs(OUTD, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
# keep the near level only (the game's models carry near / middle / far)
for lvl in ('far', 'middle'):
    root = bpy.data.objects.get(lvl)
    if root is None: continue
    for o in [root] + list(root.children_recursive):
        bpy.data.objects.remove(o, do_unlink=True)
near = bpy.data.objects.get('near')
parts = [o for o in (near.children_recursive if near else bpy.data.objects) if o.type == 'MESH']
byname = {o.name.split('.')[0]: o for o in parts}
# the gear folded (the game flies it so)
for g in ('gear_L', 'gear_R'):
    o = byname.get(g)
    if o is not None:
        o.rotation_mode = 'XYZ'
        o.rotation_euler.x += math.radians(P.get('gear_fold', -76))
for st in P.get('drop', []):
    if st in byname: bpy.data.objects.remove(byname.pop(st), do_unlink=True)

# the pose: a rig carries the model's root (nose +Y, right +X, up +Z)
rig = bpy.data.objects.new('rig', None); bpy.context.scene.collection.objects.link(rig)
for o in list(bpy.data.objects):
    if o.parent is None and o is not rig and o.type in ('EMPTY', 'MESH'):
        o.parent = rig
rig.matrix_world = Matrix(HP.plane_matrix(P))

scn = bpy.context.scene
C = P['cam']
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = P['lens']; cam_d.sensor_fit = 'HORIZONTAL'; cam_d.sensor_width = 36
cam_d.clip_start = 0.5; cam_d.clip_end = 5000
cam = bpy.data.objects.new('cam', cam_d); scn.collection.objects.link(cam); scn.camera = cam
cam.matrix_world = Matrix(HP.cam_matrix(C))
cam_d.shift_x = -C.get('sx', 0.0); cam_d.shift_y = C.get('sy', 0.0)
scn.render.resolution_x, scn.render.resolution_y = HP.RES
scn.render.resolution_percentage = 100
scn.render.film_transparent = True
scn.view_settings.view_transform = 'Standard'
scn.view_settings.look = 'None'
scn.render.image_settings.file_format = 'PNG'
scn.render.image_settings.color_mode = 'RGBA'
scn.render.engine = 'BLENDER_EEVEE'

# the sun alone (the ambient comes later, in the hatching)
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.0; sun_d.angle = math.radians(2)
sun = bpy.data.objects.new('sun', sun_d); scn.collection.objects.link(sun)
_f, _r, _u = HP.cam_axes(C); a_, b_, c_ = P.get('sun_cam', (-0.5, 0.7, -0.5))
sd = Vector([_r[i] * a_ + _u[i] * b_ + _f[i] * c_ for i in range(3)]).normalized()
sun.rotation_euler = (-sd).to_track_quat('-Z', 'Y').to_euler()
try: sun_d.use_shadow = True
except Exception: pass
world = bpy.data.worlds.new('w'); scn.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[1].default_value = 0.0

albedo = None
for im in bpy.data.images:
    if 'albedo' in im.name.lower(): albedo = im; break


def mat_tone(name, glass=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    dif = N.new('ShaderNodeBsdfDiffuse'); dif.inputs['Color'].default_value = (1, 1, 1, 1)
    s2r = N.new('ShaderNodeShaderToRGB'); L.new(dif.outputs[0], s2r.inputs[0])
    bw = N.new('ShaderNodeRGBToBW'); L.new(s2r.outputs[0], bw.inputs[0])
    comb = N.new('ShaderNodeCombineColor')
    L.new(bw.outputs[0], comb.inputs[0])
    if albedo is not None and not glass:
        tex = N.new('ShaderNodeTexImage'); tex.image = albedo
        bw2 = N.new('ShaderNodeRGBToBW'); L.new(tex.outputs[0], bw2.inputs[0]); L.new(bw2.outputs[0], comb.inputs[1])
    else:
        comb.inputs[1].default_value = 0.9
    comb.inputs[2].default_value = 0.5 if glass else 1.0
    em = N.new('ShaderNodeEmission'); L.new(comb.outputs[0], em.inputs[0]); em.inputs[1].default_value = 1.0
    L.new(em.outputs[0], out.inputs[0])
    return m


def mat_hold(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); h = nt.nodes.new('ShaderNodeHoldout')
    nt.links.new(h.outputs[0], out.inputs[0])
    return m


def set_mat(o, m):
    o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.material_index = 0


canopy = byname.get('canopy')
others = [o for o in byname.values() if o is not canopy]

STYLE = '''
import json
from freestyle.types import Operators, StrokeShader, Nature
from freestyle.predicates import QuantitativeInvisibilityUP1D, NotUP1D, TrueUP1D, pyNatureUP1D, ExternalContourUP1D, OrUP1D, AndUP1D
from freestyle.chainingiterators import ChainSilhouetteIterator
from freestyle.shaders import ConstantThicknessShader
OUTF = %r
TAG = %r
class Dump(StrokeShader):
    def shade(self, stroke):
        pts = [(round(v.point.x, 2), round(v.point.y, 2)) for v in stroke]
        with open(OUTF, 'a') as f: f.write(json.dumps([TAG, pts]) + chr(10))
vis = QuantitativeInvisibilityUP1D(0)
if TAG == 'sil':
    sel = AndUP1D(vis, OrUP1D(OrUP1D(pyNatureUP1D(Nature.SILHOUETTE), pyNatureUP1D(Nature.BORDER)), ExternalContourUP1D()))
else:
    sel = AndUP1D(AndUP1D(vis, pyNatureUP1D(Nature.CREASE)), NotUP1D(pyNatureUP1D(Nature.SILHOUETTE)))
Operators.select(sel)
Operators.bidirectional_chain(ChainSilhouetteIterator(), NotUP1D(sel))
Operators.create(TrueUP1D(), [ConstantThicknessShader(0.2), Dump()])
'''


def render(path):
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)


def dump_strokes(path):
    if os.path.exists(path): os.remove(path)
    scn.render.use_freestyle = True
    scn.render.line_thickness_mode = 'ABSOLUTE'
    vl = scn.view_layers[0]; vl.use_freestyle = True
    fs = vl.freestyle_settings; fs.mode = 'SCRIPT'
    fs.crease_angle = math.radians(P.get('crease', 125))
    fs.use_culling = False
    for tag in ('sil', 'crs'):
        t = bpy.data.texts.new('style_' + tag); t.write(STYLE % (path, tag))
        m = fs.modules.new(); m.script = t; m.use = True
    render(os.path.join(OUTD, 'lines.png'))


tone_m, glass_m, hold_m = mat_tone('tone'), mat_tone('glass', True), mat_hold('hold')
if PREVIEW:
    for o in others: set_mat(o, tone_m)
    if canopy is not None: set_mat(canopy, glass_m)
    scn.render.use_freestyle = False
    render(os.path.join(OUTD, 'preview.png'))
else:
    # tone: the canopy hidden so the cockpit shows through the glass
    for o in others: set_mat(o, tone_m)
    if canopy is not None: canopy.hide_render = True
    scn.render.use_freestyle = False
    render(os.path.join(OUTD, 'tone.png'))
    # the edges as polylines, the canopy back on
    for o in others: set_mat(o, hold_m)
    if canopy is not None: canopy.hide_render = False; set_mat(canopy, hold_m)
    dump_strokes(os.path.join(OUTD, 'strokes.jsonl'))
    os.remove(os.path.join(OUTD, 'lines.png'))
print('DONE', OUTD)
