# AARDVARK: the F-111E (1985), adopted

A video game asset: the strike game's low-level bomber, carrying Mk 82 Snakeye retarded bombs. It starts from SIpriv's
"Low poly F-111 Aardvark" (CC BY 4.0), adopted without changing its file. `source/low_poly_f-111_aardvark.glb` is the
file exactly as in phets/merge, kept and credited. `f111.glb` is a packed copy in the A-10's format, made a 1985 F-111E
of the kind flown from Upper Heyford:
- **Posed for low level:** the file's own sweep clip, held at its end, sweeps the wings 50° aft of as drawn (56° at the
  leading edge), the pylons swivelling to stay in line; its gear clip, at the same frame, has the gear up, and the legs
  are left out.
- **Wings scaled 0.85 about their pivots:** SIpriv draws the wings about 18 % long for the fuselage (a spread span of
  23 m against the real 19.2 m). The bombs on them move with them.
- **Stores replaced:** the source's bombs and outer pylons with missiles are left out, and Snakeyes of the build's own
  hang where its bombs hung.

## The file

- **`f111.glb`:** three levels under the root `f111`: near 7,880, middle 1,578 and far 317 triangles; no stores at far.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** every moving node turns about its own +X within `extras.hingeLimits`, in degrees.

| Node | Limits | What |
|---|---|---|
| `wing_L/R` | −40…16.5 | the swing wings, with their swivelling racks; own +X vertical, positive sweeps aft from the rest's 56° (so 16° to 72.5°). The racks only line up with the flight path at rest. |
| `taileron_L/R` | −25…25 | the all-moving tailplanes; positive trailing edge down |
| `rudder` | −30…30 | positive: trailing edge left |

- **Stores:** `mk82se_1`…`mk82se_12`, Mk 82 Snakeyes, three on each of the four inner racks, children of the wings:
  - `extras.weapon` `mk82se` and `extras.round` 1 to 3: four bombs a round, one from each rack;
  - `extras.station` names the rack (R1, R2, L1, L2).
- **Material:** one, `f111`, on a 2048 set (`f111_albedo.png`, `f111_normal.png`, `f111_orm.png`).
- **Damage:** `f111_damage.png`, named in `extras.damage`, with the A-10's rule.
- **`f111.json`:** the layout and the damage rule.

## The look

- **Paint:** the SEA scheme the F-111s wore in 1985, tan and two greens in large patches wrapped round the whole
  airframe.
- **Panel lines and staining:** fuselage frames and fin ribs; soot aft to the nozzles and grime along the belly.
- **Markings:** in black, from the A-10's stencil font:
  - stars on the upper left and lower right wing;
  - the tail code UH with AF68 049 on both sides of the fin.
- **Canopy:** painted dark.

## The EF-111A later

The jamming ability's look is an EF-111A. It can be made from this same `adopt.json`: the fin-tip receiver pod and the
canoe radome under the fuselage would be stores-like parts of the build's own, with no stores and the light grey scheme
of the EF-111A.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/f111/adopt.json <CC0 folder> <absolute path to assets/aircraft/f111>
```

The aircraft tool gains four options:
- `actions` and `frame`: pose the source by its own clips;
- per node, a `pivot` (a source node or a place in the source's frame), an `xAxis` and a `scale`;
- per store, `atSource`: hang it where a hidden source part hung.
