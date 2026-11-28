# The paratroopers' parachutes (built here)

Video game assets for the strike game's paratroopers (the owner's feature, 2026-11-28). The hard rule is **no human
figures anywhere**: there is no jumper, and nothing hangs under the canopy that could read as one. `tools/gen_parachute.py`
builds both files in Blender; there is no downloaded model and no texture.

## `canopy.glb`: the steerable ram-air canopy

- **Frame:** glTF Y-up, metres, real size. Forward is −Z (the leading edge with the cells' open mouths). The origin is
  where the riser bundle ends, and the canopy is about 5.6 m above it.
- **Shape:** one rigid piece, `canopy`: nine cells, 8.1 m across its arch and 3.4 m in chord, pillowed between the ribs.
  The lines hang from the six load-bearing ribs: each rib's four points (A to D) join in pairs by short cascades about a
  metre under the canopy, then two main lines a rib run down to a small slider (0.20 × 0.16 m) resting 0.55 m above the
  origin, and four short risers end at the origin. There is no pack and no harness.
- **Brakes:** `brake_L` and `brake_R` are the trailing edge (the last 28 % of the chord) of the three outer cells on
  each side. Each node's origin is on its hinge and its own +X runs along it. Turned positive (`extras.hingeLimits` 0…60),
  it pulls the trailing edge down, for a turn to that side.
- **Triangles:** 2,242.
- **Materials:** `canopy` (olive drab), `intake` (the dark inside of the mouths), `lines`, `slider`.

## `chute_ground.glb`: the collapsed chutes

- `chute_1`, `chute_2` and `chute_3`: three collapsed white ram-air canopies, each a long crumpled strip along X, 7.6 to
  8.6 m by about 2 m (the span laid out, the chord bunched), lying in a gentle curve. They show the cells' rib creases
  across them, wrinkles, and one end lifted where air is caught; eight lines snake off past the −X end into one bundle.
  Each origin is on the ground at the strip's middle (the file sets them 6 m apart for viewing).
- **Triangles:** 1,088 each.
- **Materials:** `nylon` and `cord`, both two-sided.

**Packed:** `npm run pack:assets` writes `packed/props/canopy.glb` and `packed/props/chute_ground.glb`.

## Making them again

```
blender -b --factory-startup -P assets/props/parachute/tools/gen_parachute.py -- <absolute path to assets/props/parachute>
```
