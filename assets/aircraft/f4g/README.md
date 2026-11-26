# WEASEL: the F-4G Wild Weasel (1985), adopted

A video game asset: the strike game's SEAD aircraft, firing anti-radar missiles at launchers from outside their reach.
It starts from SIpriv's "Low poly F-4 Phantom" (CC BY 4.0), adopted without changing its file.
`source/low_poly_f-4_phantom.glb` is the file exactly as in phets/merge, kept and credited. `f4g.glb` is a packed copy
in the A-10's format, made a 1985 F-4G of the kind flown from Spangdahlem:
- the gear, the tanks and the source's missiles are left out;
- the span is corrected: the source is drawn wide again (14 m against 11.7 m), so x is scaled 0.84;
- the F-4G's fin-tip fairing (its warning receiver's aerials) is added, and two AGM-88 HARMs on the inboard pylons.

## The file

- **`f4g.glb`:** three levels under the root `f4g`: near 1,923, middle 1,486 and far 294 triangles; the pylons and
  missiles at near and middle only.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** own +X, positive trailing edge down (the rudder: trailing edge left), within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `stabilator_L/R` | −25…25 | the anhedral all-moving tailplanes |
| `rudder` | −30…30 | cut out at its hinge |

- **Fin-tip fairing:** `fin_pod`, painted as the airframe, not a weapon.
- **Stores:**
  - `pylon_L/R` on stations 2 and 8;
  - `agm88_1` (right) and `agm88_2` (left): `extras.weapon` `agm88`, `extras.round` 1 and 2.
- **Material:** one, `f4g`, on a 2048 set (`f4g_albedo.png`, `f4g_normal.png`, `f4g_orm.png`).
- **Damage:** `f4g_damage.png`, the A-10's rule.

## The look

- **Paint:** the European One scheme, two greens and a dark grey in large patches wrapped round.
- **Panel lines and staining:** fuselage frames, wing ribs and fin ribs; soot aft of the nozzles and belly grime.
- **Markings:** in black:
  - stars on the upper left and lower right wing;
  - the tail code SP with AF69 263 on both sides of the fin.
- **Canopy:** painted dark. The HARMs are white.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/f4g/adopt.json <CC0 folder> <absolute path to assets/aircraft/f4g>
```

It uses the aircraft tool as in the F-111's PR, with one addition: a `skin` store material (painted as the airframe)
and the `fintip` kind.
