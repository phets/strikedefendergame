# Fence kit

The strike game's fences, garden wall and gates, for a 1985 village round Geisa. They are made to Rendering's format
(2026-11-25). Rendering lays them as instanced segments along the plots' edges, thousands at once.

## The file

- **`kit.glb`:** one node and mesh per piece, all at the origin.

| Node | Length | Height | Triangles | Made of |
|---|---|---|---|---|
| `fence_picket` | 2.0 m | 1.0 m | 12 | a post at x = 0; pointed pickets every 13 cm on two rails, as one card |
| `fence_wire` | 2.5 m | 1.2 m | 12 | a concrete post; diamond wire mesh as a card |
| `fence_board` | 2.0 m | 1.6 m | 16 | a post; upright close boards with a capping strip |
| `fence_rail` | 3.0 m | 1.1 m | 26 | a stout post; two rails, bare weathered wood |
| `wall_garden` | 2.0 m | 1.2 m, 0.4 m thick | 20 | render over a rubble foot; a stone cap overhanging 3 cm |
| `gate_garden` | 1.0 m | 1.05 m | 24 | a hinge post; a picket leaf with a Z brace and a latch |
| `gate_drive` | 3.0 m | 1.1 m | 56 | stout posts at both ends; two picket leaves, closed, with rails and braces |
| `post` | — | 1.25 m | 10 | a lone post to close a run |

- **Laying them out:** every segment's origin is on the ground at its start, and it runs along +X for exactly its
  length, so segments chain end to end. Its thickness is centred on Z; +Y is up, in metres.
- **Slopes:** faces are plain and vertical, because Rendering shears each instance to the slope. Posts and walls
  reach 0.3 m below the ground.
- **Node extras:** `length`, `height`, `thickness` (the wall), `paintable` and `triangles`.
- **Material:** one, `fence`, alpha-tested at 0.5 and double-sided. The pickets and the wire mesh are cards.

## The atlas

- **`fence_albedo.png`:** 1024, sRGB. Its alpha is the cut-out, softened to a 2–3 texel falloff, and its colour is
  bled into the clear texels.
  - The wire mesh is the exception: it keeps a crisp alpha, because blurred it fades to a haze.
  - The wire is drawn at 10 cm cells, twice the real 5 cm. Finer, at this texel size, it is an even grey.
- **`fence_normal.png`:** OpenGL convention.
- **`fence_orm.png`:**
  - R: occlusion;
  - G: roughness;
  - B: the paint mask, since metalness is unused (`metallicFactor` 0). It is 1 where Rendering tints per instance:
    the pickets, close boards, painted posts, gate leaves and frames.
  - The pasture rails, the concrete, the wire and the wall are not paintable.
- **Paint:** the paintable wood is a neutral light grey, ready for Rendering's white, green, brown or weathered tints.
- **Weathering:** light weathering is painted in. There is moss-green grime toward the foot of every face and a
  slightly streaked, greyer top.
- **`atlas.json`:** each region's rectangle in texels and in uv (from the top-left), and its size in metres.

## Sources

All CC0 1.0, from ambientCG: Planks012 (the wood: one plank cut out and stretched, so no floorboard joints show),
Concrete017 (the posts), Plaster003 (the wall's render), and Bricks066 (the rubble foot and the cap). The pickets'
shapes, the boards' joints and the wire mesh are drawn by `tools/build_atlas.py`.

## Making it again

```
python assets/fences/tools/build_atlas.py <folder of the CC0 sets> assets/fences
python assets/fences/tools/build_kit.py assets/fences
blender -b --factory-startup -P assets/fences/tools/render_kit.py -- assets/fences <house dir> <out dir>
```

- `build_kit.py` writes the GLB directly, with no Blender.
- It refuses a segment over 60 triangles, or a gate over 120.
