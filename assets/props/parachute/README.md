# The paratroopers' parachutes (built here)

Video game assets for the strike game's paratroopers (the owner's feature, 2026-11-28). The hard rule is **no human
figures anywhere**: there is no jumper, and nothing hangs under the canopy that could read as one. `tools/gen_parachute.py`
builds both files in Blender; there is no downloaded model and no texture.

## `canopy.glb`: the steerable ram-air canopy

- **Frame:** glTF Y-up, metres, real size. Forward is −Z (the leading edge with the cells' open mouths). The origin is
  where the riser bundle ends, and the canopy is about 5.6 m above it.
- **Shape:** one rigid piece, `canopy`: nine cells, 8.1 m across its arch and 3.4 m in chord, pillowed between the ribs.
  The lines run from four points on each rib (A to D) through a small slider 1.6 m up, then down one riser bundle to the
  origin. There is no pack and no harness.
- **Brakes:** `brake_L` and `brake_R` are the trailing edge (the last 28 % of the chord) of the three outer cells on
  each side. Each node's origin is on its hinge and its own +X runs along it. Turned positive (`extras.hingeLimits` 0…60),
  it pulls the trailing edge down, for a turn to that side.
- **Triangles:** 2,368.
- **Materials:** `canopy` (olive drab), `intake` (the dark inside of the mouths), `lines`, `slider`.

## `chute_ground.glb`: the collapsed chutes

- `chute_1`, `chute_2` and `chute_3`: three crumpled white canopies flat on the ground, 4 to 5 m by 5 to 6 m, each with
  nine lines wandering off its −Y end into one bundle. Each origin is on the ground at the canopy's middle (the file
  sets them 8 m apart for viewing).
- **Triangles:** 1,212 each.
- **Materials:** `nylon` and `cord`, both two-sided.

**Packed:** `npm run pack:assets` writes `packed/props/canopy.glb` and `packed/props/chute_ground.glb`.

## Making them again

```
blender -b --factory-startup -P assets/props/parachute/tools/gen_parachute.py -- <absolute path to assets/props/parachute>
```
