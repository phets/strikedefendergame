# UAZ-469 (1973), adopted: the column's jeep

A video game asset: the Soviet four-wheel-drive light utility vehicle, the commanders' and scouts' car of every
Warsaw Pact column. It is adopted from Dzikus's "Military Uaz 469 car 3D model" (CC BY 4.0) under the downloaded-model
rules: the download is kept untouched in `source/uaz469_dzikus.glb` and scaled evenly by its largest dimension (its
length) to the real car's 4.025 m.

- **The source:** one car with no moving parts; the download's nose points along +X (`"nose": "+x"` in `adopt.json`),
  which `adopt_ground.py` turns to the game's −Z.
- **Paint:** a 1985 Soviet-army UAZ-469 is plain olive, never camouflaged: a shade lighter than the T-72's protective
  green (`"green"`), little wear (`"wear": 0.35`), mud only at the wheels and sills (`"mud"`). The interior is black, the tyres
  rubber.
- **The openings:** the source's glass (`Mesh_0`) is partial: a few panes, half of each, which read as dark shards. It
  is left out (`"hide"`), so every opening reads open, its frame and the cab inside seen.
- **The canvas top:** it shares the body's second material in the source, so its faces above the beltline become
  `canvas` (`"kindsAbove"`): a khaki-olive tarpaulin in its own tone, matt, with no dust. Its lining is left out: the
  faces that face in, a few millimetres under the top, fought it and baked as blocks (`"dropLining"`).
- **Checked against:** a photo of a Soviet-built UAZ-469B, Grenada 1983 (US DoD, public domain,
  commons.wikimedia.org/wiki/File:UAZ-469B_(1983).JPEG), on the round sheet `docs/shots/uaz/round.webp`.

## The file

- **`uaz.glb`:** levels near 5,999, middle 1,399 and far 780 triangles under the root `uaz`, with the one node `hull`.
- **Axes:** glTF +Y up, forward −Z; the origin on the ground under the car's middle.
- **Material:** one, on a 2048 set (`uaz_albedo.png`, `uaz_normal.png`, `uaz_orm.png`).

## Making it again

```
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/uaz/adopt.json <CC0 folder> <absolute path to assets/vehicles/uaz>
```

## Credit

"Military Uaz 469 car 3D model" by Dzikus, CC BY 4.0,
https://sketchfab.com/3d-models/military-uaz-469-car-3d-model-17f7fa53c9744a33983695f746ad4af8
