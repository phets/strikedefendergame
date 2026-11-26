# BUFF: the B-52H (1985), adopted

A video game asset: the strike game's high-altitude bomber, dropping a stick of big bombs. It starts from SIpriv's
"Lowpoly B52 Stratofortress" (CC BY 4.0), a B-52H, adopted without changing its file.
`source/lowpoly_b52_stratofortress.glb` is the file exactly as in phets/merge, kept and credited. `b52.glb` is a packed
copy in the A-10's format:
- **Pose:** the file's own gear clip at its end, so the gear is up and the flaps in.
- **Left out:** its cruise missiles with their pylons, its rotary launcher and the display missile beside it.
- **Stores of the build's own:** heavy stores adapter beams with M117s under the inner wings.
- **Scale:** the source's proportions are right (span to length within 1 %), so it is scaled evenly with no
  correction.

## The file

- **`b52.glb`:** three levels under the root `b52`: near 11,891, middle 2,455 and far 408 triangles; no stores at far.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** own +X within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `stabilizer` | −5…5 | the trimming horizontal tail, both halves; positive trailing edge down |
| `rudder` | −10…10 | positive: trailing edge left |

- **Stores:**
  - `hsab_L/R`: the beams, not weapons;
  - `m117_R1`…`m117_R12` and `m117_L1`…`m117_L12`: M117 750 lb bombs, in three groups of four under each beam.
    Each has `extras.weapon` `m117` and `extras.round` 1: the stick goes together.
- **Material:** one, `b52`, on a 2048 set (`b52_albedo.png`, `b52_normal.png`, `b52_orm.png`).
- **Damage:** `b52_damage.png`, the A-10's rule.

## The look

- **Paint:** the strategic camouflage of the period on top, tan, dark green and dark grey in large patches, over dark
  grey undersides.
- **Panel lines and staining:** fuselage frames and wing ribs, and grime along the belly.
- **Markings:** low visibility in black, as subdued on the dark scheme as the real ones: stars on the upper left and
  lower right wing, the serial 052 on the fin.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/b52/adopt.json <CC0 folder> <absolute path to assets/aircraft/b52>
```

This branch's tool adds to the F-4G's:
- a store `offset` after `atSource`;
- the `hsab` kind;
- a per-marking `stroke` (thicker lines for a large aircraft);
- a guard that keeps a small part (the far rudder) rather than simplifying it away.
