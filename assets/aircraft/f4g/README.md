# WEASEL: the F-4G Wild Weasel (1985), adopted

A video game asset: the strike game's SEAD aircraft, firing anti-radar missiles at launchers from outside their reach.
It starts from andertan's "McDonnell Douglas F-4 Phantom II" (CC BY 4.0, the owner's find of 2026-11-30). `f4g.glb` is
a packed copy in the A-10's format, made a 1985 F-4G of the kind flown from Spangdahlem:
- **The source, regrouped:** `tools/prep_source.py` regroups the download's faces, untouched, by their connected parts
  into the game's nodes and writes `source/f4_andertan.glb`:
  - the nose turned to +Y; the stabilators and the canopy's glass their own nodes;
  - its stores (the tanks, the bombs, the Sparrows), its afterburner plumes and its decal plates (codes and kill
    marks drawn as geometry) left out;
  - the crew added in tandem (its seats were empty);
  - the corners welded, the textures high-passed to their panel lines.
- **The short nose kept:** the download is an F-4C/D. Scaled evenly to the C's length (17.76 m), its span comes out at
  the real 11.7 m. A good model of the type over the G's longer E nose.
- **The F-4G's own:** the fin-tip fairing (its warning receiver's aerials) and two AGM-88 HARMs on the inboard pylons,
  of the build's own.

## The file

- **`f4g.glb`:** three levels under the root `f4g`: near 20,477, middle 3,200 and far 1,923 triangles. Before the
  middle and far levels are simplified, their touching parts are welded into one surface (adopt.json "weld": 5 cm and
  10 cm; a wider weld folds the fin's two skins together). Both stay over budget (3,000 and 1,200), because they reuse the
  near level's atlas and the simplification keeps its uv seams. The pylons and missiles at near
  and middle only.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** own +X, positive trailing edge down (the rudder: trailing edge left), within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `stabilator_L/R` | −25…25 | the anhedral all-moving tailplanes, kept whole at every level (`keepSmall`) |
| `rudder` | −30…30 | cut out at its hinge |
| `canopy` | | the canopy's glass, its own blended material |

- **Fin-tip fairing:** `fin_pod`, painted as the airframe, not a weapon.
- **Stores:**
  - `pylon_L/R` on stations 2 and 8;
  - `agm88_1` (right) and `agm88_2` (left): `extras.weapon` `agm88`, `extras.round` 1 and 2.
- **Material:** `f4g` on a 2048 set (`f4g_albedo.png`, `f4g_normal.png`, `f4g_orm.png`), and the canopy's glass.
- **Damage:** `f4g_damage.png`, the A-10's rule.

## The look

- **Paint:** the European I wrap-around: FS 36081 grey and FS 34102 and FS 34092 greens, top, sides and underside,
  the radome black. `paint/make_pattern_eu1.py` reads Cybermodeler's colour profile of the F-4C/D/E/G in it (a private
  reference, not shipped) into the four pattern views; its markings and bare metal take the camouflage round them. The
  paint's values are the A-10's (the same scheme), matte like the B-52's.
- **Detail:** the source's own panel lines and rivets; soot aft of the nozzles and belly grime.
- **Markings:** in black:
  - stars on the upper left and lower right wing;
  - the tail code SP with AF69 263 on both sides of the fin.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/f4g/tools/prep_source.py -- <the download's .glb> <absolute path to assets/aircraft/f4g/source/f4_andertan.glb>
python assets/aircraft/f4g/paint/make_pattern_eu1.py <Cybermodeler's F-4 European I profile, 1324 x 1800> assets/aircraft/f4g/paint
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- <absolute path to assets/aircraft/f4g/adopt.json> <CC0 folder> <absolute path to assets/aircraft/f4g>
```

The aircraft tool gains `keepSmall`: a node drawn in fewer faces than it is not simplified.
