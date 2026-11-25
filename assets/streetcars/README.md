# Street vehicles

Static props for the village streets and farmyards round Geisa in 1985, on the GDR side of the border. Rendering
places them like the other kits.

## The file

- **`streetcars.glb`:** one node per vehicle, all at the origin. Each origin is on the ground under the vehicle's
  middle, with its front toward +Z, +Y up, in metres.

| Node | Length × width × height | Triangles |
|---|---|---|
| `trabant` (Trabant 601, the two-stroke small saloon) | 3.56 × 1.50 × 1.44 m | 176 |
| `wartburg` (Wartburg 353, the mid-size saloon) | 4.22 × 1.64 × 1.46 m | 180 |
| `barkas` (Barkas B 1000, the light delivery van) | 4.52 × 1.86 × 1.93 m | 180 |
| `tractor_zt300` (Fortschritt ZT 300) | 4.65 × 2.2 × 2.65 m | 174 |
| `trailer_2axle` (the two-axle farm trailer) | 5.85 × 2.2 × 1.6 m | 118 |
| `moped_s51` (Simson S51) | 1.9 × 0.68 × 1.08 m | 14 |
| `bicycle_stand` (three bicycles in a rack) | 2.6 × 1.8 × 1.1 m | 34 |

- **Hitching:** the tractor's extras give its `hitch`, and the trailer's give its drawbar `eye`; lay the eye on the
  hitch.
- **Moped and bicycles:** these are cut-out side cards, crossed by a bar or rack. They come in under the 150–400
  budget because a moped or a bicycle has nothing a card does not show from above or at treetop height.
- **Detail:** no interiors; the glass is dark.
- **Material:** one, `streetcars`, alpha-tested at 0.5 and double-sided. Each face is projected onto its vehicle's
  painted side, front, rear and top images in the atlas.

## The textures

- **`streetcars_albedo.png`:** 2048, sRGB. The bodies are a neutral light grey.
- **`streetcars_normal.png`:** OpenGL convention.
- **`streetcars_orm.png`:** R occlusion, G roughness, B the paint mask (metallicFactor 0).
- **Paint:** the mask is 1 on the bodies (and the tractor's hood and fenders), which Rendering tints per instance.
  `streetcars_atlas.json`'s `paint.palette1985` gives four colours a model, as seen on the period's photos.
- **`streetcars_weather.png`:** grime low down and a film of dust, at half the resolution, in linear data. It is
  dialled by `wear`, as the trim sheet's.

## Sources

`sources.json` gives each measure and where it comes from, with both figures where sources disagree (the Barkas's
width). It also credits the Commons photos looked at for the shapes; none is shipped. No texture source is used: the
images are drawn by `tools/build_streetcars.py`.

## Making it again

```
python assets/streetcars/tools/build_streetcars.py <folder of the CC0 sets> assets/streetcars
blender -b --factory-startup -P assets/streetcars/tools/render_streetcars.py -- assets/streetcars <house dir> <out dir>
```
