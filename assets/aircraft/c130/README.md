# HERK: the C-130H Hercules (1985), adopted

A video game asset: the strike game's transport, which flies the paratroopers' pass at about 300 m. It is ioai25312's
"FAB 2471 C-130 Hercules-Free" (Sketchfab, CC BY 4.0; `sources.json`), a C-130 with its cockpit modelled, adopted
like the other downloaded aircraft: `tools/prep_source.py` makes `source/c130_ioai.glb` from the download, and the
adoption tool packs it.
- **Gear up:** the wheels and legs left out; the doors, drawn closed, stay; the wheel wells' openings in the sponsons
  filled flush.
- **Skins facing in:** two side panels and 47 faces of the body's skin were drawn facing in (the game draws one
  side: they showed the dark hold, and the occlusion's bake went black along them); turned to face out.
- **Cockpit:** the window panes (the windscreen's and the others') are the `canopy` node on a clear, lightly tinted
  material; the nose's skin is cut away right behind each pane (its faces across a pane's outline cut finer first), so
  the openings are the panes' own shapes, the skin's bars between them; inside, a dark panel, floor and bulkhead in place of the source's panels and consoles (some 40,000 faces hardly seen
  through the windows), its seats and window frames kept, and two pilots of the build's own. Only the panes are glass:
  the frames between them keep the paint. The game draws one side, so the nose's skin round the cockpit has dark
  twins facing in (1.5 cm in, clear of its occlusion), and nothing outside shows through the cockpit.
- **Its own parts:** the ailerons, elevators and rudder are hinged nodes about their front edges; the four propellers
  spin.
- **Scale:** evenly, by the span (40.41 m), the rule for downloaded models: 30.22 m long (29.79 m real) and 11.37 m
  tall (11.66 m).
- **Paint:** the period's "European One" wrap-around camouflage in the A-10's paints (FS 34092, FS 34102, FS 36081):
  two greens and a grey, low contrast, no light belly. The source's
  own (the Brazilian Air Force's) is high-passed out of its textures: only their panel lines and rivets are kept.

## The file

- **`c130.glb`:** three levels under the root `c130`: near 39,989, middle 4,482 and far 1,588 triangles. The near
  level is given 40,000, as the other large aircraft. At 18,000 the simplification opened the skin ahead of the
  sponsons and round the windows. At 32,000 it let the cockpit's inside twins drift off the skin round the windscreen.
  The far level is over its 900 (the model's many small parts; the lead's call, 2026-12-01).
- **The nose-gear well shut:** the download's doors sat at odd depths up inside the well, facing into it, and the
  skin was open between them; from below the game showed the well open. The doors are turned over, and one plate
  over both, in the nose skin's own part, follows the keel's measured line 5 mm proud of it.
- **The paint:** the period's European One wrap-around, dark and matte, at the A-10's brightness: dark green
  (30, 40, 30), green (58, 70, 44) and grey (54, 58, 60). The A-10's own set was too close in tone to read; a lighter
  set read pale yellow-olive and silver in the game's light. The source's stored normals are dropped in
  `tools/prep_source.py`: where its skin was turned out they still pointed in.
- **The cockpit closed from inside:** the game draws one side of each face.
  - The skin under the panes (the nose's FrontHead1 and Meshes3191) gets a dark twin 1.5 cm inside it, facing in.
  - The twins are welded. Each open edge within 8 cm of the glass, round the panes' openings, gets a rim back to its
    skin's edge, drawn from both sides: before the rims, rays from inside slipped sideways into the gap there. Rims
    on every open edge (the twins unwelded) broke the nose's shading into triangles.
  - The cockpit's own parts are drawn from both sides.
  - Twinning the main skin as well put its twins out through the nose's own skin, which sits a little inside it, so
    the main skin has none.
  - The canopy sweep (`assets/aircraft/tools/canopy_sweep.py`): at worst 5 rays of about 630 in a side view show the
    sky through the frames, down from 29.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its length on the fuselage's axis.
- **Hinges:** each node turns about its own +X within `extras.hingeLimits`.

| Node | Limits | What |
|---|---|---|
| `aileron_L`, `aileron_R` | −25…20 | outboard of the outer engines |
| `canopy` | | the cockpit's window panes, their own blended material `c130_glass` |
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
- **Smoke:** `smoke_1`..`smoke_4`, in `assets/attach.json`, at the four nacelles' tail cones (measured on this model): the inboard pair first, then the outboard pair.
- **Damage:** `c130_damage.png` (holes, soot, scorch), with the aircraft's rule, packed as `c130_damage.ktx2`.
- **Hit vignette:** it works under `mount`, smoking from `smoke_1`.
- **No store meshes** (3D Models' call, 2026-11-29). A C-130's load is its paratroop sticks, and those cannot be drawn
  (the game has no human figures). Containers or racks would be invented, because the real aircraft carries none
  outside. The stand's ring and its pips show the drop's rearm, as they do for every unit.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/c130/tools/prep_source.py -- <the download's .glb> <absolute path to assets/aircraft/c130/source/c130_ioai.glb>
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/c130/adopt.json <CC0 folder> <absolute path to assets/aircraft/c130>
```

The CC0 folder holds ambientCG's `PaintedMetal005_2K-JPG`. The download is too large for the repo (58 MB) and is not
kept; `source/c130_ioai.glb` is what the adoption reads.
