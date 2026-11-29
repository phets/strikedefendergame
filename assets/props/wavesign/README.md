# The next wave's sign (a video game asset)

A square kit-steel plate on a painted tube post, standing by the road where the next wave comes in. The UI prints the
wave on its `face` (UI's #274, `src/ui/waveSign.ts`, with `src/render/marks/printOn.ts`). It swings up on its hinge
when a wave is announced and folds away when the wave comes in. It is in the house kit, as the stopwatch and the shelf
are: dark olive-grey paint worn to the steel at the edges, four bolt heads, a slight dent. 608 triangles.

## The file, `wavesign.glb`

The units are the UI's: the face is 1 × 1, and its middle stands 1.05 above the ground. glTF: +Y up, the face looking
toward +Z.

- **`sign`** (the root, at the post's foot on the ground):
  - **`base`:** the ground plate with the hinge's two outer knuckles. It stays put.
  - **`hinge`:** the pivot at the foot (0.03 up), its axis X. `rotation.x` 0 stands the sign up; −π/2 lays it back
    flat, face up, behind the base. Everything below swings with it.
    - **`post`:** the steel tube (0.034 radius) with the middle knuckle at its foot, and two pipe clamps whose straps
      hold the plate's back.
    - **`plate`:** the steel behind the face, 1.14 square, 0.022 thick. Its front is 0.075 in front of the post's
      axis, and its rim is turned back. The four hex bolt heads sit in the rim, outside the face.
      - **`face`:** the printable square, a mesh of its own with its own material, `face`.
        - **UV:** 0 to 1 over exactly the 1 × 1 square: u to the right, v up. printOn's square is x = u and y = 1 − v.
        - **Place:** its middle is 1.05 above the foot and 0.076 in front of the hinge.
        - **Dent:** a slight dent (1.8 cm) is pressed in low on the right, at (0.74, 0.23) in UV. The print follows it.
          The plate's front is open behind the face, so the dent lies inside the plate's 2.2 cm and no steel shows
          through the print; the rim round it stays.
        - **v up in the file:** glTF's v is written so that it runs up (0 at the square's foot), so printOn's y = 1 − v
          needs no flip.

## Materials

- **`steel`:** base, post, clamps, plate, rim and bolts. It uses `wavesign_steel_albedo.png` and
  `wavesign_steel_orm.png` (occlusion, roughness, metalness), both 512.
- **`face`:** `wavesign_face_albedo.png` and `wavesign_face_orm.png`, both 512. The albedo is the plate's paint, worn
  near the border and chipped here and there. Use it as printOn's `under` instead of a flat colour, so the wear shows
  under the print and around it.

Both are baked from nodes:
- the paint: the kit's dark olive-grey, linear (0.045, 0.043, 0.036);
- bare steel where the paint has gone;
- worn edges (a Bevel normal's turn; on the face, its border), small chips and a little grime.

## Making it again

```
blender -b --factory-startup --python assets/props/wavesign/tools/gen_wavesign.py -- <absolute path to assets/props/wavesign>
```

`tools/bake/pack.ts` packs it to `packed/props/wavesign.glb`, ETC1S at 512.
