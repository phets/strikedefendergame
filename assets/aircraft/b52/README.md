# BUFF: the B-52 (1985), adopted

A video game asset: the strike game's high-altitude bomber, dropping a stick of big bombs. Since 2026-11-30 it starts
from bohmerang's "Boeing B-52 Stratofortress" (CC BY 4.0, the owner's find), adopted with the shared tool:

- **`source/b52_bohmerang.glb`:** the model made into the adoption's source by `tools/prep_source.py`:
  - its geometry exported from the download's `.blend` as drawn;
  - the cockpit's dark interior and the crew (pilot and co-pilot) added behind the windows, which the model lacks;
  - its textures kept at 512, reduced to their thin dark lines (panel lines, rivets) on a flat grey, so its own paint
    job (a grey, nose art, an "LA 2nd BW" tail code, a fin band) does not come through.
- **`b52.glb`:** a packed copy in the game's aircraft format, our paint baked on, scaled evenly to the real length.
  Its variant does not matter for the game (the owner, 2026-11-30): a good model of the type.

## The file

- **`b52.glb`:** three levels under the root `b52`: near 23,089, middle 2,976 and far 506 triangles; no stores at far.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** own +X within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `stabilizer` | −5…5 | the trimming horizontal tail, both halves; positive trailing edge down |
| `rudder` | −10…10 | positive: trailing edge left |
| `canopy` | | the cockpit's windows, on their own blended material `b52_glass`; the crew behind them |

- **Stores:**
  - `hsab_L/R`: the heavy stores adapter beams under the inner wings, not weapons;
  - `m117_R1`…`m117_R12` and `m117_L1`…`m117_L12`: M117 750 lb bombs, in three groups of four under each beam.
    Each has `extras.weapon` `m117` and `extras.round` 1: the stick goes together.
- **Material:** one, `b52`, on a 2048 set (`b52_albedo.png`, `b52_normal.png`, `b52_orm.png`), packed at 1024.
- **Damage:** `b52_damage.png`, the A-10's rule.

## The look

- **Paint:** the 1980s strategic scheme: dark grey FS 36081 and gunship grey FS 36118 with dark green FS 34086 patches,
  barely apart, so at a distance it reads as one dark grey-green, as in the photos of the time. The colours were picked
  from the 1989 photo and matched under the battle's light. The patches come from the pattern maps in `paint/`
  (`make_pattern.py`, a fixed seed: each patch one flat colour with a clean soft edge, about 7 m across; the fin one
  grey). The paint is more matte (`roughBase` 0.8), and the top view has a darker, warmer `shade` (0.62, 0.56, 0.46),
  so the wide wing tops lit by the sky keep the scheme's darkness in the chase. References: the notes'
  `models/b52/refs` (PAINT.md, SOURCES.md).
- **Detail:** the source's own panel lines and rivets under the paint; no grain, light grime and chips.
- **Markings:** low visibility, as on the strategic B-52s of the 1980s: the national insignia in black on the upper left
  and lower right wing; USAF and the serial 92564 in dark grey on both faces of the fin.
- **Crew:** the pilot and co-pilot side by side behind the windows (flight suit, helmet, dark visor), on their seats;
  the cockpit's interior dark behind them.

## Making it again

```
python assets/aircraft/b52/paint/make_pattern.py assets/aircraft/b52/paint
blender -b --factory-startup --disable-autoexec <B-52.blend> -P assets/aircraft/b52/tools/prep_source.py -- <absolute path to assets/aircraft/b52/source/b52_bohmerang.glb>
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- <absolute path to assets/aircraft/b52/adopt.json> <CC0 folder> <absolute path to assets/aircraft/b52>
```

The `.blend` is in the Sketchfab download's `source/`.
