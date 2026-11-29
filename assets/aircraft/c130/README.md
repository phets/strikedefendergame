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

## On the shelf

When the paratrooper batch lands, the C-130 is a unit the player owns (asset `c130`, Gameplay's #259).

- **Desk model:** the packed `c130.glb` on its walnut stand. The shelf and the depot find it by its id, like the other
  aircraft. It is drawn by its longest side, the 40.4 m span, as the B-52 is.
- **Smoke:** `smoke_1`..`smoke_4`, in `assets/attach.json`, at the four nacelles' tail cones under the wing's trailing
  edge: the inboard pair first, then the outboard pair.
- **Damage:** `c130_damage.png` (holes, soot, scorch), with the aircraft's rule, packed as `c130_damage.ktx2`.
- **Hit vignette:** it works under `mount`, smoking from `smoke_1`.
- **No store meshes** (3D Models' call, 2026-11-29). A C-130's load is its paratroop sticks, and those cannot be drawn
  (the game has no human figures). Containers or racks would be invented, because the real aircraft carries none
  outside. The stand's ring and its pips show the drop's rearm, as they do for every unit.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/c130/adopt.json <CC0 folder> <absolute path to assets/aircraft/c130>
```

The CC0 folder holds ambientCG's `PaintedMetal005_2K-JPG`. The adoption tool can now give a cut-out part its own extras
(`cuts[].extras`): that is how the propellers are cut from the source's nacelle mesh and spin.
