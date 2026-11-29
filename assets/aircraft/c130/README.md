# HERK: the C-130H Hercules (1985), adopted

A video game asset: the strike game's transport, which flies the paratroopers' pass at about 300 m. It starts from
SIpriv's "Lowpoly AC-130" (CC BY 4.0), adopted without changing its file. `source/lowpoly_ac-130.glb` is the file exactly
as in phets/merge (src/data/aircraft/ac130u/), kept and credited. `c130.glb` is a packed copy in the A-10's format:
- **Pose:** the file's own landing clip at its end, so the gear is up.
- **Left out:** the gunship's side guns. With them gone, and with four-bladed propellers (the T56's), it reads as a
  1985 C-130H.
- **Scale:** evenly, by the span (40.41 m), the rule for downloaded models. The lowpoly source is a little long
  (30.9 m against 29.79 m) and low (9.5 m against 11.66 m).
- **Paint:** the period's "European One" wrap-around camouflage: two greens and a grey, no light belly.
- **No people:** the source has none, and none are added.

## The file

- **`c130.glb`:** three levels under the root `c130`: near 6,223, middle 1,802 and far 571 triangles.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** each node turns about its own +X within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `aileron_L`, `aileron_R` | −25…20 | outboard of the outer engines |
| `elevator_L`, `elevator_R` | −25…15 | the tailplane's trailing edge |
| `rudder` | −35…35 | positive: trailing edge left |
| `prop_1`…`prop_4` | | left outboard to right outboard: four-bladed propellers spinning about their own +X (forward), `extras.spin` |
| `prop_1_disc`…`prop_4_disc` | | translucent discs (`c130_disc.png`), children of the propellers, hidden by default (`extras.hiddenByDefault`); the look shows them in place of the blades, as it does the Cobra's rotor |

- **Material:** one, `c130`, on a 2048 set (`c130_albedo.png`, `c130_normal.png`, `c130_orm.png`), packed to the
  vehicles' texels.
- **Damage:** `c130_damage.png`, the A-10's rule.
- **Desk model:** the same file; the depot's and the shelf's `deskModel` scale it to the stand.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/c130/adopt.json <CC0 folder> <absolute path to assets/aircraft/c130>
```

The CC0 folder holds ambientCG's `PaintedMetal005_2K-JPG`. The adoption tool can now give a cut-out part its own extras
(`cuts[].extras`): that is how the propellers are cut from the source's nacelle mesh and spin.
