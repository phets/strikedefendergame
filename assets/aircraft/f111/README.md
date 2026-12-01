# AARDVARK: the F-111E (1985), adopted

A video game asset: the strike game's low-level bomber, carrying Mk 82 Snakeye retarded bombs. It starts from mgg8's
"General Dynamics F-111E Aardvark" (CC0, the owner's find of 2026-11-30). `f111.glb` is a packed copy in the A-10's
format, a 1985 F-111E of the kind flown from Upper Heyford:
- **The source, regrouped:** the download's glTF holds ten meshes that do not follow the aircraft's parts (one mesh
  is both wings, another the fuselage's top with the tailplanes). `tools/prep_source.py` regroups its faces, untouched,
  by their connected parts into the game's nodes and writes `source/f111_mgg8.glb`:
  - the gear left out (the wheels, the legs, the nose gear's open doors, the main gear's lowered door), the nose
    gear's well shut by a plate;
  - a crew added under the canopy, the pilot on the left and the weapon systems officer on the right, with the
    cockpit's tub dark (pilots sit in this game's cockpits);
  - its textures high-passed: its own paint job out, its panel lines and rivets kept for the bake; its nose art
    (the tiger, the chief), drawn as decals, left out.
- **The wings as the source has them:** fully swept, 72.5°, the low-level dash.
- **Stores of the build's own:** four swivelling pylons, three Snakeyes under each.

## The file

- **`f111.glb`:** three levels under the root `f111`: near 23,993, middle 3,606 and far 1,528 triangles; no stores at far.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** every moving node turns about its own +X within `extras.hingeLimits`, in degrees.

| Node | Limits | What |
|---|---|---|
| `wing_L/R` | −56.5…0 | the swing wings with their pylons; own +X vertical, positive sweeps aft from the rest's 72.5° (so −56.5 spreads them to 16°). The pylons line up with the flight path only at rest. |
| `taileron_L/R` | −25…25 | the all-moving tailplanes; positive trailing edge down |
| `rudder` | −30…30 | positive: trailing edge left |
| `canopy` | | the canopy's glass, its own blended material |

- **Stores:**
  - `pylon_R1`, `pylon_R2`, `pylon_L1`, `pylon_L2`: the pylons, children of the wings;
  - `mk82se_1`…`mk82se_12`: Mk 82 Snakeyes, three under each pylon, its children;
  - `extras.weapon` `mk82se` and `extras.round` 1 to 3: four bombs a round, one from each pylon;
  - `extras.station` names the pylon (R1, R2, L1, L2).
- **Material:** `f111` on a 2048 set (`f111_albedo.png`, `f111_normal.png`, `f111_orm.png`), and the canopy's glass.
- **Damage:** `f111_damage.png`, named in `extras.damage`, with the A-10's rule.
- **`f111.json`:** the layout and the damage rule.

## The look

- **Paint:** the South-East Asia camouflage in the technical order's own pattern: T.O. 1-1-4's drawing of the F-111
  (its left side, top view and right side). `paint/make_pattern_to.py` reads its hatching into FS 30219 tan (dots),
  FS 34079 dark green (single hatch) and FS 34102 green (cross-hatch). It sets each view on the airframe by two points,
  and the right wing, swept like the left, takes the left's pattern mirrored. FS 37038 black on the undersides and
  the radome. The paint's values are set against the battle's light like the A-10's, matte like the B-52's.
- **Detail:** the source's own panel lines and rivets; soot round the two nozzles and grime aft.
- **Markings:** in black, from the A-10's stencil font:
  - stars on the upper left and lower right wing;
  - the tail code UH with AF67 120 on both sides of the fin.

## The EF-111A later

The jamming ability's look is an EF-111A. It can be made from this same source: the fin-tip receiver pod and the
canoe radome under the fuselage would be parts of the build's own, with no stores and the light grey scheme of the
EF-111A.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/f111/tools/prep_source.py -- <the download's general-dynamics-f-111.glb> <absolute path to assets/aircraft/f111/source/f111_mgg8.glb>
python assets/aircraft/f111/paint/make_pattern_to.py <T.O. 1-1-4's F-111 drawing> assets/aircraft/f111/paint
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- <absolute path to assets/aircraft/f111/adopt.json> <CC0 folder> <absolute path to assets/aircraft/f111>
```

The download's glTF is the zip's inner `source/` archive. The drawing is a private reference (Cybermodeler's copy of
the T.O.'s page), not shipped.
