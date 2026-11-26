# Garden kit

The strike game's fences, garden walls and gates for the plots of a 1985 village round Geisa. The form was agreed with
Rendering on 2026-11-25. Rendering lays the pieces as instances along the plots' edges: about 1,200 plots, 5–10
thousand segments, 3–5 thousand in view.

## The file

- **`garden_kit.glb`:** one node and mesh per piece, named `<type>_<piece>`, all at the origin.

| Type | Segment | Height | Triangles: segment / corner / end / gate |
|---|---|---|---|
| `picket`: pointed pickets every 13 cm, painted | 2.0 m | 1.0 m | 12 / 10 / 10 / 14 |
| `board`: close boards with a capping strip, painted | 2.0 m | 1.6 m | 16 / 10 / 10 / 22 |
| `rail`: post and two rails, bare weathered wood | 2.5 m | 1.1 m | 26 / 10 / 10 / 48 (a 3.0 m field gate) |
| `wire`: diamond wire mesh on concrete posts, the usual garden fence of the 1980s | 2.5 m | 1.2 m | 12 / 10 / 10 / 42 |
| `wall`: low wall, render over a rubble foot, stone cap, 0.35 m thick | 2.0 m | 0.8 m | 12 / 20 / 20 / 10 |

- **Segments:** a segment's origin is on the ground at its start, with its post at x = 0, and it runs along +X for
  exactly its length (the node's `length` extra). Segments chain end to end, and the plot lies toward −Z.
- **Slopes:** faces are plain and vertical, because Rendering shears each instance to the slope. Posts and walls
  reach 0.3 m below the ground.
- **Corner:** a stouter post, or for the wall a pier with its cap, where two runs meet.
- **End:** the post, or the wall's pier, that closes a run.
- **Gate:**
  - It is hinged at its origin about +Y, and its leaf opens toward −Z.
  - It has no posts of its own. Lay the type's `_end` at the gate's origin for the hinge post; the next segment's post
    takes the latch.
  - The wall's board door goes between two `wall_end` piers.
- **Node extras:** `length`, `height`, `paintable`, `triangles`; `thickness` on the wall pieces; the hinge rule on
  the gates.
- **Material:** one, `garden`, alpha-tested at 0.5 and double-sided. The pickets and the wire mesh are cards, so
  their gaps are alpha.
- **Levels:** one only. Rendering fades the kit out past about 400 m.

## The textures

- **`garden_albedo.png`:** 1024, sRGB, clean (the wear is the masks').
  - Its alpha is the cut-out, softened to a 2–3 texel falloff, with the colour bled into the clear texels.
  - The wire mesh keeps a crisp alpha, since blurred it fades to a haze. It is drawn at 10 cm cells, twice the real
    5 cm, so that it reads.
- **`garden_normal.png`:** OpenGL convention.
- **`garden_orm.png`:**
  - R: occlusion;
  - G: roughness;
  - B: the paint mask, since metalness is unused. It is 1 on the pickets, close boards, painted posts and gate leaves, a
    neutral light grey that Rendering tints per instance (white, green, brown, weathered). The rails, concrete,
    wire and wall are not paintable.
- **`garden_weather.png`:** the wear, as the house trim sheet's. Four masks in the same layout at half the resolution,
  in linear data, dialled by the plot's house's `wear`:
  - R: grime;
  - G: patches on the wall's render;
  - B: moss at the feet and on the wall's cap;
  - A: each picket's or board's own tone, a mottle elsewhere.

  `garden_atlas.json` gives the formulas, the regions in texels and uv (from the top-left), and their sizes in metres.

## Sources

All CC0 1.0, from ambientCG:
- Planks012: the wood, one plank cut out and stretched, so no floorboard joints show;
- Concrete017: the posts;
- Plaster003: the wall's render;
- Bricks066: the wall's rubble foot and its cap.

The pickets, the boards' joints and the wire mesh are drawn by `tools/build_atlas.py`.

## Making it again

```
python assets/garden/tools/build_atlas.py <folder of the CC0 sets> assets/garden
python assets/garden/tools/build_kit.py assets/garden
blender -b --factory-startup -P assets/garden/tools/render_garden.py -- assets/garden <house dir> <out dir>
```

- `build_kit.py` writes the GLB directly, with no Blender.
- It refuses a fence piece over 60 triangles, or a gate or wall piece over 120.
- The render applies the weathering at wear 0.6 and the paint tints, as Rendering's shader does.
