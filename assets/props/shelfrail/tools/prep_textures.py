"""The shelf's wood and cork textures, from the SINNON generator's maps (see the README for the assets and versions).

Run headless: blender -b --factory-startup --python assets/props/shelfrail/tools/prep_textures.py -- <wood dir> <cork dir> <out dir>
Each input dir holds the generator's albedo.png, normal.png, roughness.png and ao.png. It writes shelf_wood_* at 1024 and
shelf_cork_* at 512: albedo (the cork's warmed to a lighter tan), normal (OpenGL, as the generator gives it, which glTF
also uses), and ORM (occlusion in red, roughness in green, no metal).

@module
"""
import bpy, os, sys
import numpy as np

WOOD, CORK, OUT = sys.argv[sys.argv.index("--") + 1:][:3]


def load(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"
    w, h = im.size; px = np.array(im.pixels[:], np.float32).reshape(h, w, 4)
    bpy.data.images.remove(im)
    return px


def save(px, path, colour):
    h, w = px.shape[:2]
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(px, np.float32).ravel())
    im.filepath_raw = path; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)


def shrink(px, size):
    h = px.shape[0]
    k = h // size
    return px.reshape(size, k, size, k, 4).mean(axis=(1, 3)) if k > 1 else px


for name, src, size, tint in (("wood", WOOD, 1024, (1.0, 1.0, 1.0)), ("cork", CORK, 512, (1.45, 1.30, 1.05))):
    alb = shrink(load(os.path.join(src, "albedo.png")), size)
    alb[..., :3] = np.clip(alb[..., :3] * np.array(tint, np.float32), 0, 1); alb[..., 3] = 1
    save(alb, os.path.join(OUT, f"shelf_{name}_albedo.png"), True)
    nor = shrink(load(os.path.join(src, "normal.png")), size); nor[..., 3] = 1
    save(nor, os.path.join(OUT, f"shelf_{name}_normal.png"), False)
    ao = shrink(load(os.path.join(src, "ao.png")), size); ro = shrink(load(os.path.join(src, "roughness.png")), size)
    orm = np.ones_like(ao); orm[..., 0] = ao[..., 0]; orm[..., 1] = ro[..., 0]; orm[..., 2] = 0.0
    save(orm, os.path.join(OUT, f"shelf_{name}_orm.png"), False)
    print("written", name, size)
