# Wall-foot kit

The owner's verdict on the town was that where the walls meet the ground the line is far too sharp. This kit softens
that line for the 1985 village round Geisa. It works with three other pieces:
- the trim sheet's three plinth strips (assets/houses, v3), which Rendering's generator stands 3–4 cm proud;
- Rendering's own pavements, kerbs and gravel strips, generated along the streets and round the walls;
- Rendering's near-ground grass along the wall feet.

The form was agreed with Rendering on 2026-11-25.

## The file

- **`wallfoot_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the wall's foot, with
  the wall toward −Z and the piece standing at +Z; +Y is up, in metres.

| Node | Size | Triangles | What |
|---|---|---|---|
| `step_1` | 1.2 × 0.35 m, 0.17 m high | 8 | one sandstone step, its nose worn |
| `step_2` | 1.4 × 0.6 m, 0.34 m high | 16 | two concrete treads of 30 cm |
| `shrub_box` | 0.6 m tall, 1.0 m across | 360 | a low, uneven clipped mound, no trunk |
| `shrub_lilac` | 2.0 m, 1.8 m across | 370 | lilac: seven overlapping leaf masses at different heights, the lower third of its five stems bare |
| `shrub_privet` | 1.0 m, 2.4 m across | 370 | a low, wide, uneven mound, closed from inside, no trunk |
| `climber_ivy` | 2.0 × 3.0 m | 48 | ivy: solid from its foot to a third of the way up, then climbing in fingers to a ragged top, waved 2–7 cm off the wall |
| `climber_vine` | 1.6 × 2.4 m | 48 | a vine on a wooden trellis, the trellis showing in its gaps, waved 2–5 cm off the wall |
| `weed_grass`, `weed_nettle`, `weed_dandelion` | 0.4 m | 4 each | cross cards for the walls' feet and kerbs |
| `weed_moss` | 0.2 m | 4 | moss cushions |

- **Steps:** the steps reach 0.3 m below the ground. Two-step and one-step pieces can be stacked for a high sill.
- **Shrubs:** the crowns are several lumps, not a ball, and are made of small, dense leaf cards. Each card's normal comes from
  the lump it sits on. Darker `leaves_core` cards inside close the crowns. Otherwise the leaves follow the trees' convention, as agreed with Rendering:
  - normals are 85% the crown ellipsoid's normal and 15% the card's own, with no flip on the back face;
  - `_CROWN` (VEC4) is the ellipsoid's centre and the depth in it;
  - `_WIND` (VEC2) is on every vertex.

  Each node's extras give its crown. Rendering fades the shrubs from 150 m, gone at 250 m. The weeds fade from 50 m,
  gone at 70 m.
- **Material:** one, `wallfoot`, alpha-tested at 0.5 and double-sided.

## The textures

- **`wallfoot_albedo.png`:** 2048, sRGB. Its alpha is the cut-out, softened to 2–3 texels with the colour bled into
  the clear texels. The hard surfaces are opaque.
- **`wallfoot_normal.png`:** OpenGL convention.
- **`wallfoot_orm.png`:** R occlusion, G roughness, B 0.
- **`wallfoot_weather.png`:** the house trim sheet's four masks at half the resolution, in linear data, dialled by the
  house's `wear`.
- **Tiling regions for Rendering's ground**, in `wallfoot_atlas.json`:
  - `slabs`: 30 × 30 cm concrete slabs, a 1.2 m tile, a few cracked or sunk;
  - `kerb`: the 15 cm face over the 15 cm top, 2 m along, joints every metre;
  - `gravel`: 1 m, periodic.

## Sources

All CC0 1.0:
- ambientCG LeafSet024 and LeafSet016: the leaves of the shrubs, ivy and vine, recoloured;
- ambientCG Bark001: the stems;
- ambientCG Concrete017: the concrete step, the slabs and the kerb;
- Poly Haven `large_sandstone_blocks_01`: the sandstone step.

The weeds, the trellis, the gravel and the slabs' joints are drawn by `tools/build_atlas.py`.

## Making it again

```
python assets/wallfoot/tools/build_atlas.py <folder of the CC0 sets> assets/wallfoot
python assets/wallfoot/tools/build_kit.py assets/wallfoot
blender -b --factory-startup -P assets/wallfoot/tools/render_wallfoot.py -- assets/wallfoot <house dir> <out dir>
```
