"""In the strike video game: the operations room's bounce baked (the ops-room main screen, `?room=ops`, P6; the AAA
round of 2026-12-19: the bounce alone, its indirect light, laid under the live lights' direct light and shadows, in the
room's own colours).

The room's light comes from the always-on bright areas (the ceiling's fluorescent troughs, the see-through map's glowing
perspex, the felt's wash under it, the side desk's lamp) and two that its projectors switch (the screen's picture, the
table's pool on the map). This bakes, in Blender Cycles, over the room as the game laid it out
(assets/room/bake/ops-room-scene.json, from tools/roomBakeExport.mjs), every surface its own albedo (the trim sheet or
the props' atlas over its UV, or its material's colour, times its vertex colour: the blue felt bleeds blue, the carpet
throws back little), the indirect light only (INDIRECT: what arrives after one bounce or more, its soft occlusion in
corners and under things with it; the game's live lights give the direct light and the shadows, roomLights.ts):

- the always-on light together, each bright area in its live colour and radiance (the scene's `rgb`, from
  opsLayout.json `liveLight`), in colour: assets/room/ops-room-bounce.png's RGB;
- the screen's alone, as a white area of unit radiance: that file's A;
- the table's alone, likewise: assets/room/ops-room-bounce-table.png's R, at half the size.

Each lightmapped mesh has a region of its own in the lightmap (REGION; its UV2, alone in 0..1, scaled into it). A
texel stores its irradiance over its kind's scale (the colour's one scale for its three channels), as its square root
(more steps in the dark); the file's first row is UV2's v = 0, as glTF reads UVs. assets/room/ops-room-bounce.json
holds the regions and the scales, read by src/ui/room/roomLightmap.ts.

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
OUT_TABLE = os.path.join(REPO, "assets/room/ops-room-bounce-table.png")
OUT_JSON = os.path.join(REPO, "assets/room/ops-room-bounce.json")
# The textures the surfaces' albedo is read from (BakeAlbedo.map in src/ui/room/roomBakeScene.ts).
SHEETS = {"room": os.path.join(REPO, "assets/room/ops-room_albedo.png"), "props": os.path.join(REPO, "assets/room/ops-props_albedo.png")}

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
    "ops room board felt": (0.5, 0.75, 0.25, 0.25),              # the drape behind the map: the room's bounce on it, even
}
ROLLS = re.compile(r" screen (fabric|slat)$")   # the meshes that roll up out of the way
# The lit faces the game draws unlit (their colour a brightness, not an albedo), by name, and what they reflect: the
# see-through map's clear perspex (the felt behind it does the reflecting), the troughs' opal covers.
LIT_ALBEDO = [(re.compile(r"^ops room york board map$"), 0.04), (re.compile(r"^ops room trough diffuser \d+$"), 0.8)]
ALBEDO_MOST = 0.9     # no surface reflects more
MARGIN = 3            # px the bake spreads past each island's edge (filtering)
CLIP = 99.9           # the percentile of a channel's lit texels taken as its scale (a few hot texels by the emitter clipped)


def to_blender(x, y, z):
    """The game's frame (y up, z south) to Blender's (z up)."""
    return (x, -z, y)


def is_card(m):
    """Whether scene mesh `m` is the props' contact-shadow cards (black, see-through, lying on the floor: the game's
    stand-in for the occlusion the bake gives; left out)."""
    a = m["albedo"]
    return "contact" in m["name"] or (not a["map"] and max(a["color"]) == 0 and m["uv1"] is None)


def albedo_of(m):
    """Scene mesh `m`'s albedo record with its colour held to what it can reflect (a lit face's its LIT_ALBEDO)."""
    a = dict(m["albedo"])
    for pattern, grey in LIT_ALBEDO:
        if pattern.search(m["name"]):
            return {**a, "map": None, "color": [grey] * 3}
    a["color"] = [min(c, ALBEDO_MOST) for c in a["color"]]
    return a


def surface_material(name, albedo, image, sheets):
    """Mesh `name`'s bake material: a rough diffuse of its albedo (its sheet's texture over UV `UVMap` (if any) times its
    colour times its vertex colour `Col`), the target image's node active (what Cycles bakes into)."""
    m = bpy.data.materials.new(f"bake {name}"); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]; L = nt.links.new
    bsdf.inputs["Roughness"].default_value = 1.0; bsdf.inputs["Specular IOR Level"].default_value = 0.0
    tint = nt.nodes.new("ShaderNodeRGB"); tint.outputs[0].default_value = (*albedo["color"], 1)
    colour = tint.outputs[0]
    if albedo["map"] and albedo["uv"]:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = sheets[albedo["map"]]
        uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "UVMap"; L(uvn.outputs[0], tex.inputs["Vector"])
        mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs["Factor"].default_value = 1
        L(tex.outputs["Color"], mul.inputs[6]); L(colour, mul.inputs[7]); colour = mul.outputs[2]
    if albedo["vertexColor"]:
        vc = nt.nodes.new("ShaderNodeAttribute"); vc.attribute_name = "Col"
        mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs["Factor"].default_value = 1
        L(colour, mul.inputs[6]); L(vc.outputs["Color"], mul.inputs[7]); colour = mul.outputs[2]
    L(colour, bsdf.inputs["Base Color"])
    img = nt.nodes.new("ShaderNodeTexImage"); img.image = image; nt.nodes.active = img
    return m


def emitter_material(name):
    """A bright area's material: emission on its front only (a lit screen or map throws nothing behind it)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); geo = nt.nodes.new("ShaderNodeNewGeometry")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mix = nt.nodes.new("ShaderNodeMixShader")
    em.inputs["Strength"].default_value = 0.0
    nt.links.new(geo.outputs["Backfacing"], mix.inputs[0]); nt.links.new(em.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m, em


def mesh_object(name, positions, index, uv1, region, material, col, albedo=None):
    """A mesh from the scene's arrays, its UV2 scaled into `region` as the `lightmap` UV map; with `albedo`, its UV
    (`UVMap`, glTF's v turned to Blender's) and its vertex colour (`Col`)."""
    bm = bmesh.new()
    vs = [bm.verts.new(to_blender(*positions[i * 3:i * 3 + 3])) for i in range(len(positions) // 3)]
    bm.verts.ensure_lookup_table()
    uvl = bm.loops.layers.uv.new("lightmap") if uv1 else None
    uv0 = albedo["uv"] if albedo else None
    uvm = bm.loops.layers.uv.new("UVMap") if uv0 else None
    vcs = albedo["vertexColor"] if albedo else None
    vcl = bm.loops.layers.float_color.new("Col") if vcs else None
    for t in range(len(index) // 3):
        tri = index[t * 3:t * 3 + 3]
        if len(set(tri)) < 3:
            continue
        try:
            f = bm.faces.new([vs[i] for i in tri])
        except ValueError:                                   # the same triangle twice: its copy left out
            continue
        for loop, i in zip(f.loops, tri):
            if uvl:
                u0, v0, su, sv = region
                loop[uvl].uv = (u0 + uv1[i * 2] * su, v0 + uv1[i * 2 + 1] * sv)
            if uvm:
                loop[uvm].uv = (uv0[i * 2], 1.0 - uv0[i * 2 + 1])
            if vcl:
                loop[vcl] = (vcs[i * 3], vcs[i * 3 + 1], vcs[i * 3 + 2], 1.0)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(material)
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


def bake(targets, image):
    """The indirect light now (the emitters as set) baked into `image` over the `targets`; its pixels (rows from the
    image's foot, RGB)."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    image.pixels.foreach_set(np.zeros(SIZE * SIZE * 4, dtype=np.float32))
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, use_clear=True, margin=MARGIN, target="IMAGE_TEXTURES")
    px = np.empty(SIZE * SIZE * 4, dtype=np.float32); image.pixels.foreach_get(px)
    return px.reshape(SIZE, SIZE, 4)[:, :, :3]


def scale_of(v):
    """A kind's scale: the CLIP percentile of its lit texels (1 if none)."""
    lit = v[v > 0]
    return float(np.percentile(lit, CLIP)) if lit.size else 1.0


def setup():
    """Cycles on the GPU, the scene emptied, a black world."""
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
    return sc.collection


def main():
    data = json.load(open(SCENE, encoding="utf8"))
    col = setup()
    image = bpy.data.images.new("bounce", SIZE, SIZE, float_buffer=True, alpha=False)
    sheets = {}
    for k, path in SHEETS.items():
        sheets[k] = bpy.data.images.load(path); sheets[k].colorspace_settings.name = "sRGB"
    targets = []
    for k, m in enumerate(data["meshes"]):
        if is_card(m):
            continue
        uv = m["uv1"] if m["name"] in REGION else None
        a = albedo_of(m)
        mat = surface_material(f"{k} {m['name']}", a, image, sheets)
        o = mesh_object(m["name"], m["position"], m["index"], uv, REGION.get(m["name"]), mat, col, a)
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
        mesh_object(f"bright {e['channel']}", corners, [0, 1, 2, 0, 2, 3], None, None, mat, col)
        emitters.append((e["channel"], node, e["rgb"]))
    kinds = []
    for ch in range(3):
        for c, node, rgb in emitters:
            node.inputs["Color"].default_value = (*rgb, 1); node.inputs["Strength"].default_value = 1.0 if c == ch else 0.0
        kinds.append(bake(targets, image))
        print(f"roomBake: kind {ch} baked, max {kinds[-1].max():.4f}")
    static, screen, table = kinds[0], kinds[1].mean(axis=2), kinds[2].mean(axis=2)
    scales = {"static": scale_of(static.max(axis=2)), "screen": scale_of(screen), "table": scale_of(table)}
    out = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    out[:, :, :3] = np.sqrt(np.clip(static / scales["static"], 0, 1))
    out[:, :, 3] = np.sqrt(np.clip(screen / scales["screen"], 0, 1))
    write_png(OUT_PNG, out)
    half = table.reshape(SIZE // 2, 2, SIZE // 2, 2).mean(axis=(1, 3))
    tab = np.zeros((SIZE // 2, SIZE // 2, 4), dtype=np.float32); tab[:, :, 0] = np.sqrt(np.clip(half / scales["table"], 0, 1)); tab[:, :, 3] = 1
    write_png(OUT_TABLE, tab)
    json.dump({"about": "the ops room's baked bounce, indirect light only, over the room's own albedo (tools/bake/roomBake.py): ops-room-bounce.png RGB the always-on "
               "light's (troughs, map, felt wash, desk lamp: their live radiance), A the screen's (unit radiance); ops-room-bounce-table.png R the table's (unit radiance); "
               "a texel's irradiance = (its value)^2 x its kind's scale",
               "indirect": True, "size": SIZE, "samples": SAMPLES, "scale": scales,
               "regions": {k: list(v) for k, v in REGION.items()}},
              open(OUT_JSON, "w", encoding="utf8", newline="\n"), indent=1)
    print("roomBake: written", OUT_PNG, OUT_TABLE, scales)


main()
