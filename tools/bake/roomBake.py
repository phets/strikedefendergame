"""In the strike video game: the operations room's bounce baked (the ops-room main screen, `?room=ops`, P6).

The room is lit only by its three projectors (the owner's rule of 2026-12-17); what lights the room beyond their beams
is the light their three bright areas throw back: each screen's picture on its fabric, the table's pool on the map.
This bakes, in Blender Cycles, each bright area alone as a white emitter of unit radiance (one-sided, toward the room)
over the room as the game laid it out (assets/room/bake/ops-room-scene.json, from tools/roomBakeExport.mjs), every
surface a mid-grey diffuse (the bounce between surfaces kept, their own colours left to the game), into one lightmap on
the meshes' UV2: R the left screen's bounce, G the middle screen's, B the table's.

Each lightmapped mesh has a region of its own in the lightmap (REGION; its UV2, alone in 0..1, scaled into it). Written:
assets/room/ops-room-bounce.png (8-bit, each channel's irradiance over its scale, stored as its square root: more steps
in the dark; its first row UV2's v = 0, as glTF reads UVs) and assets/room/ops-room-bounce.json (the regions and the three scales), read by src/ui/room/roomLightmap.ts.

    blender -b --factory-startup -P tools/bake/roomBake.py -- <repo> [samples] [size]
"""
import bpy, bmesh, json, os, re, struct, sys, zlib
import numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
REPO = os.path.abspath(ARGS[0]) if ARGS else os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SAMPLES = int(ARGS[1]) if len(ARGS) > 1 else 1536
SIZE = int(ARGS[2]) if len(ARGS) > 2 else 2048
SCENE = os.path.join(REPO, "assets/room/bake/ops-room-scene.json")
OUT_PNG = os.path.join(REPO, "assets/room/ops-room-bounce.png")
OUT_JSON = os.path.join(REPO, "assets/room/ops-room-bounce.json")

# Each lightmapped mesh's region of the lightmap: u0, v0, size u, size v (its UV2, alone in 0..1, scaled into it). The
# shell (floor, walls, ceiling, bays) the most; the props, the map table; the small kept meshes an eighth each.
REGION = {
    "ops room shell": (0.0, 0.0, 0.75, 0.75),
    "ops room props (still)": (0.0, 0.75, 0.25, 0.25),
    "map_table": (0.75, 0.0, 0.25, 0.25),
    "map_table_bed": (0.75, 0.25, 0.125, 0.125),
    "ops room whiteboard face": (0.875, 0.25, 0.125, 0.125),
    "ops room left screen fabric": (0.75, 0.375, 0.125, 0.125),
    "ops room middle screen fabric": (0.875, 0.375, 0.125, 0.125),
    "ops room left screen slat": (0.75, 0.5, 0.125, 0.125),
    "ops room middle screen slat": (0.875, 0.5, 0.125, 0.125),
    "ops room plotting board": (0.25, 0.75, 0.25, 0.25),         # its own: the frame's thin faces texels enough
}
GREY = 0.5            # every surface's albedo in the bake (the cream walls' and steel's, above the carpet's; the game multiplies its own)
ROLLS = re.compile(r" screen (fabric|slat)$")   # the meshes that roll up out of the way
MARGIN = 3            # px the bake spreads past each island's edge (filtering)
CLIP = 99.9           # the percentile of a channel's lit texels taken as its scale (a few hot texels by the emitter clipped)


def to_blender(x, y, z):
    """The game's frame (y up, z south) to Blender's (z up)."""
    return (x, -z, y)


def grey_material(image):
    """The bake's one material: a mid-grey diffuse (GREY), the target image's node active (what Cycles bakes into)."""
    m = bpy.data.materials.new("bake grey"); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (GREY, GREY, GREY, 1); bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    img = nt.nodes.new("ShaderNodeTexImage"); img.image = image; nt.nodes.active = img
    return m


def emitter_material(name):
    """A bright area's material: white emission on its front only (a lit screen or map throws nothing behind it)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); geo = nt.nodes.new("ShaderNodeNewGeometry")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mix = nt.nodes.new("ShaderNodeMixShader")
    em.inputs["Strength"].default_value = 0.0
    nt.links.new(geo.outputs["Backfacing"], mix.inputs[0]); nt.links.new(em.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m, em


def mesh_object(name, positions, index, uv1, region, material, col):
    """A mesh from the scene's arrays, its UV2 scaled into `region` as the `lightmap` UV map."""
    bm = bmesh.new()
    vs = [bm.verts.new(to_blender(*positions[i * 3:i * 3 + 3])) for i in range(len(positions) // 3)]
    bm.verts.ensure_lookup_table()
    uvl = bm.loops.layers.uv.new("lightmap") if uv1 else None
    for t in range(len(index) // 3):
        tri = index[t * 3:t * 3 + 3]
        if len(set(tri)) < 3:
            continue
        try:
            f = bm.faces.new([vs[i] for i in tri])
        except ValueError:                                   # the same triangle twice: its copy left out
            continue
        if uvl:
            u0, v0, su, sv = region
            for loop, i in zip(f.loops, tri):
                loop[uvl].uv = (u0 + uv1[i * 2] * su, v0 + uv1[i * 2 + 1] * sv)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return o


def write_png(path, rgb):
    """`rgb` (rows from the image's foot, 0..1) as an 8-bit PNG, its rows in the buffer's order: the file's first row
    is UV2's v = 0, as glTF's UVs read it (the game loads it unflipped)."""
    h, w, _ = rgb.shape
    raw = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)
    rows = b"".join(b"\x00" + raw[y].tobytes() for y in range(h))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def main():
    data = json.load(open(SCENE, encoding="utf8"))
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind; prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                break
        except TypeError:
            continue
    for d in prefs.devices:
        d.use = d.type != "CPU"
    sc.cycles.device = "GPU"
    sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 8; sc.cycles.glossy_bounces = 0; sc.cycles.transmission_bounces = 0
    sc.world = bpy.data.worlds.new("black"); sc.world.color = (0, 0, 0)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    col = sc.collection
    image = bpy.data.images.new("bounce", SIZE, SIZE, float_buffer=True, alpha=False)
    grey = grey_material(image)
    targets = []
    for m in data["meshes"]:
        uv = m["uv1"] if m["name"] in REGION else None
        o = mesh_object(m["name"], m["position"], m["index"], uv, REGION.get(m["name"]), grey, col)
        if ROLLS.search(m["name"]):
            # (A screen's fabric and slat roll away: baked, but casting no shadow and throwing no light on the rest, so
            # what stands behind a rolled-up screen (the plotting board) is not left in its shade.)
            o.visible_diffuse = o.visible_shadow = o.visible_glossy = o.visible_transmission = o.visible_volume_scatter = False
        if uv:
            targets.append(o)
    missing = sorted(set(REGION) - {o.name for o in targets})
    if missing:
        print("roomBake: no mesh for", missing)
    emitters = []
    for e in data["emitters"]:
        mat, node = emitter_material(f"bright {e['channel']}")
        corners = [c for p in e["corners"] for c in p]
        o = mesh_object(f"bright {e['channel']}", corners, [0, 1, 2, 0, 2, 3], None, None, mat, col)
        emitters.append((e["channel"], node))
    channels = []
    for ch in range(3):
        for c, node in emitters:
            node.inputs["Strength"].default_value = 1.0 if c == ch else 0.0
        bpy.ops.object.select_all(action="DESELECT")
        for o in targets:
            o.select_set(True)
        bpy.context.view_layer.objects.active = targets[0]
        image.pixels.foreach_set(np.zeros(SIZE * SIZE * 4, dtype=np.float32))
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=MARGIN, target="IMAGE_TEXTURES")
        px = np.empty(SIZE * SIZE * 4, dtype=np.float32); image.pixels.foreach_get(px)
        channels.append(px.reshape(SIZE, SIZE, 4)[:, :, :3].mean(axis=2))
        print(f"roomBake: channel {ch} baked, max {channels[-1].max():.4f}")
    scales, out = [], np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    for ch, v in enumerate(channels):
        lit = v[v > 0]
        s = float(np.percentile(lit, CLIP)) if lit.size else 1.0
        scales.append(s)
        out[:, :, ch] = np.sqrt(np.clip(v / s, 0, 1))
    out[:, :, 3] = 1.0
    write_png(OUT_PNG, out[:, :, :3])
    json.dump({"about": "the ops room's baked bounce (tools/bake/roomBake.py): R the left screen's, G the middle's, B the table's; "
               "a texel's irradiance = (its value)^2 x its channel's scale, for a bright area of unit radiance over the room's grey (`grey`)",
               "size": SIZE, "samples": SAMPLES, "grey": GREY, "scale": scales,
               "regions": {k: list(v) for k, v in REGION.items()}},
              open(OUT_JSON, "w", encoding="utf8", newline="\n"), indent=1)
    print("roomBake: written", OUT_PNG, scales)


main()
