"""In the strike video game: the operations room's bounce baked (the ops-room main screen, `?room=ops`, P6; the AAA
round of 2026-12-19: the bounce alone, its indirect light, laid under the live lights' direct light and shadows).

The room's light (the owner's York round of 2026-12-18) comes from four kinds of bright area: the see-through map's
glowing perspex on the north wall, the screen's picture on its fabric, the table's pool on the map, and the ceiling's
fluorescent troughs' lit covers (and, the AAA round, the felt's wash in the map's channel, the side desk's lamp in the
troughs'). This bakes, in Blender Cycles, each kind alone as white emitters (one-sided, toward the room) at their
radiance over their channel's (the scene's `strength`, 1 the channel's own) over the room as the game laid it out
(assets/room/bake/ops-room-scene.json, from tools/roomBakeExport.mjs), every surface a mid-grey diffuse (the bounce
between surfaces kept, their own colours left to the game), into one lightmap on the meshes' UV2: R the map's glow, G
the screen's, B the table's, A the troughs'. Only the indirect light is baked (INDIRECT: what arrives after one bounce
or more, its soft occlusion in the corners and under things with it): the game's live lights give the direct light
and the shadows (roomLights.ts), the bake what they cannot, the bounce and its colour.

Each lightmapped mesh has a region of its own in the lightmap (REGION; its UV2, alone in 0..1, scaled into it). Written:
assets/room/ops-room-bounce.png (8-bit, each channel's irradiance over its scale, stored as its square root: more steps
in the dark; its first row UV2's v = 0, as glTF reads UVs) and assets/room/ops-room-bounce.json (the regions and the four scales), read by src/ui/room/roomLightmap.ts.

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
    "ops room middle screen fabric": (0.875, 0.375, 0.125, 0.125),
    "ops room middle screen slat": (0.875, 0.5, 0.125, 0.125),
    "ops room york board": (0.25, 0.75, 0.25, 0.25),             # its own: the map's long frame texels enough
}
GREY = 0.5            # every surface's albedo in the bake (the cream walls' and steel's; the game multiplies its own)
# The dark surfaces' own greys (linear), by mesh name: the blue felt behind the see-through map takes the wash's whole
# light, and at the walls' grey it lit the wall under its hem as bright as the felt (the board's black gap gone).
DARK = {"ops room board felt": 0.06}
CARPET = 0.12         # the shell's floor's (the teal carpet, linear): it takes most of the troughs' light, and at the walls' grey it threw back five times what the carpet does
ROLLS = re.compile(r" screen (fabric|slat)$")   # the meshes that roll up out of the way
MARGIN = 3            # px the bake spreads past each island's edge (filtering)
CLIP = 99.9           # the percentile of a channel's lit texels taken as its scale (a few hot texels by the emitter clipped)


def to_blender(x, y, z):
    """The game's frame (y up, z south) to Blender's (z up)."""
    return (x, -z, y)


def grey_material(image, grey=GREY):
    """A bake material: a grey diffuse (GREY), the target image's node active (what Cycles bakes into)."""
    m = bpy.data.materials.new(f"bake grey {grey}"); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (grey, grey, grey, 1); bsdf.inputs["Roughness"].default_value = 1.0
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


def mesh_object(name, positions, index, uv1, region, material, col, floor=None):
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
    if floor is not None:
        # (The shell's floor (its lowest faces, looking up) on the carpet's darker grey: the second material.)
        bm.normal_update(); low = min(v.co.z for v in bm.verts)
        for f in bm.faces:
            if f.normal.z > 0.9 and f.calc_center_median().z < low + 0.02:
                f.material_index = 1
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(material)
    if floor is not None:
        me.materials.append(floor)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return o


def write_png(path, rgba):
    """`rgba` (rows from the image's foot, 0..1) as an 8-bit RGBA PNG, its rows in the buffer's order: the file's first
    row is UV2's v = 0, as glTF's UVs read it (the game loads it unflipped)."""
    h, w, _ = rgba.shape
    raw = (np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8)
    rows = b"".join(b"\x00" + raw[y].tobytes() for y in range(h))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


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
    grey, carpet = grey_material(image), grey_material(image, CARPET)
    dark = {name: grey_material(image, g) for name, g in DARK.items()}
    targets = []
    for m in data["meshes"]:
        uv = m["uv1"] if m["name"] in REGION else None
        o = mesh_object(m["name"], m["position"], m["index"], uv, REGION.get(m["name"]), dark.get(m["name"], grey), col, carpet if m["name"] == "ops room shell" else None)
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
        emitters.append((e["channel"], node, float(e.get("strength", 1.0))))
    channels = []
    for ch in range(4):
        for c, node, strength in emitters:
            node.inputs["Strength"].default_value = strength if c == ch else 0.0
        bpy.ops.object.select_all(action="DESELECT")
        for o in targets:
            o.select_set(True)
        bpy.context.view_layer.objects.active = targets[0]
        image.pixels.foreach_set(np.zeros(SIZE * SIZE * 4, dtype=np.float32))
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, use_clear=True, margin=MARGIN, target="IMAGE_TEXTURES")
        px = np.empty(SIZE * SIZE * 4, dtype=np.float32); image.pixels.foreach_get(px)
        channels.append(px.reshape(SIZE, SIZE, 4)[:, :, :3].mean(axis=2))
        print(f"roomBake: channel {ch} baked, max {channels[-1].max():.4f}")
    scales, out = [], np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    for ch, v in enumerate(channels):
        lit = v[v > 0]
        s = float(np.percentile(lit, CLIP)) if lit.size else 1.0
        scales.append(s)
        out[:, :, ch] = np.sqrt(np.clip(v / s, 0, 1))
    write_png(OUT_PNG, out)
    json.dump({"about": "the ops room's baked bounce, indirect light only (tools/bake/roomBake.py): R the see-through map's glow and the felt's wash, G the screen's, "
               "B the table's, A the troughs' and the desk lamp's; a texel's irradiance = (its value)^2 x its channel's scale, for a channel of unit radiance over the room's grey (`grey`)",
               "indirect": True,
               "size": SIZE, "samples": SAMPLES, "grey": GREY, "carpet": CARPET, "scale": scales,
               "regions": {k: list(v) for k, v in REGION.items()}},
              open(OUT_JSON, "w", encoding="utf8", newline="\n"), indent=1)
    print("roomBake: written", OUT_PNG, scales)


main()
