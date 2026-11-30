# HOG: the A-10A (1985)

This is the strike game's attack aircraft, an A-10A in the European I scheme of 1985. It is a video game asset in the
hi-fi look, seen close in the small live view and from above in play. Its shape is measured from a three-view.

## The file

- **`a10.glb`:** three levels under the root `a10`, the same pivots in each.

| Level | Triangles | What is in it |
|---|---|---|
| `near` | 14,864 | every node below; the cockpit and pilot under the glass; the panel lines and rivets in its textures; the gear wells |
| `middle` | 3,526 | the same nodes, simpler shapes, a simpler cockpit, no wells |
| `far` | 324 | one mesh, `fuselage`, with the stores merged in and no gear; `gun` › `muzzle` › `muzzle_flash` kept |

- **Axes:** glTF +Y up, forward −Z, +X the aircraft's right. The origin is at about the centre of gravity on the
  fuselage's axis. `groundY` on the root, −2.39, is where the wheels stand with the gear down.
- **Hinges:** every moving node turns about its own +X, positive meaning trailing edge down (the rudders: trailing edge
  left), within `extras.hingeLimits` in degrees. The gear and its doors rest down and open; the other limit is up and
  shut.

| Node | Limits | What |
|---|---|---|
| `aileron_L/R` › `airbrake_L/R` | −40…25, 0…80 | the split ailerons: together they roll; aileron negative and airbrake positive open the brake |
| `flap_L/R`, `flap_L_inner/R_inner` | 0…20 | the outer and inner flaps |
| `elevator_L/R` | −30…20 | |
| `rudder_L/R` | −30…30 | positive: trailing edge left |
| `gear_L/R`, `gear_nose` | 0…76, 0…90 | the legs, retracting forward; the main wheels stay half out of the pods, as on the real aircraft |
| `gear_L_door`, `gear_R_door`, `gear_nose_door` | 0…90 | children of `fuselage` |
| `fan_L/R` | spin | the fan faces, spinning about their own +Z |
| `gun` › `muzzle` › `muzzle_flash` | spin | the GAU-8's barrels, spinning about the gun's +Z (`extras.weapon` `gau8`); the flash is two crossed quads with their own emissive material, hidden by default (`extras.hiddenByDefault`) |

- **Stores,** each its own node at its station under its pylon or rail, with `extras.station`:
  - `agm65_1`, `agm65_2`: AGM-65 on stations 3 and 9, `extras.weapon` `agm65`, `extras.round` 1 and 2;
  - `mk20_1`…`mk20_4`: Mk 20 on stations 4, 5, 7 and 8, `extras.weapon` `mk20`, `extras.round` 1 (all go together);
  - `ecm_pod`: an ECM pod on station 1, not a weapon.

  The pylons and the AGM-65's rails stay in `fuselage` when a store is gone.
- **Material:** one, `a10`, on a 2048 set beside the GLB: `a10_albedo.png` (sRGB), `a10_normal.png` (tangent space,
  OpenGL), `a10_orm.png` (R occlusion, G roughness, B metalness), packed at 1024 for the game.
- **`canopy`** (near and middle): the canopy's glass alone, its own node on its own blended material `a10_glass` (a
  dark tint at 0.45, smooth; canopies are glass, the owner's choice of 2026-11-30). The windscreen's arch and the
  sills are the fuselage's, in its paint. The far level's canopy is painted.
- **The cockpit,** under the glass, in the fuselage: the opening cut out of the deck, the tub, the side consoles, the
  coaming and its panel, the head-up display's frame and combiner, the ACES II seat with its headbox and pack, and the
  pilot (helmet and dark visor, mask and hose, the flight suit's chest, shoulders and arms, the vest and harness),
  sitting high as in the photos. Pilots in cockpits are allowed in this game (`docs/roles/models.md`).
- **Damage:** `a10_damage.png` on the same layout, named in the material's `extras.damage`:
  - R holes, G soot, B scorch;
  - each channel's value is the damage level beyond which that texel shows, 1 never;
  - levels 1, 2 and 3 are d = 0.33, 0.66 and 1.0.

  So holes appear in clusters and soot spreads as the level rises, and a filtered edge only fringes toward the higher
  levels.
- **`a10_flash.png`:** the muzzle flash's own image (sRGB, its alpha the brightness).
- **`a10.json`:** the layout, the damage rule and the nodes.

## The look

- **Paint:** the European I scheme (FS 34102, FS 34092, FS 36081) as a painting guide lays it, wrapping round the top,
  the sides, the underside and the fins' inner faces (`paint/`: `pattern.json` cuts the guide's six views out and
  `assets/aircraft/tools/pattern_maps.py` sorts every pixel into the three colours; the builder lays each texel on the
  view it faces most squarely, each view fitted to the aircraft's extent on its own axes). The colours as the 1985
  photos read under the game's light, greener and cooler than the guide's swatches (the notes' `models/a10/refs`).
- **Panels:** the panel map is the airframe's own structure, not a grid:
  - the fuselage's frames and longerons, and the doors a crew opens (gun bay, avionics, ladder, refuelling);
  - the wings' spars and ribs, and access panels underneath;
  - the cowls' joints and splits, and the tail's spars and ribs.

  Rivet rows run along them, in the normal map.
- **Markings,** low visibility in black as the scheme carried them, from a small stencil font of the build's own:
  - the national insignia in outline on the engines' outer sides, the left upper and right lower wing;
  - USAF on the right upper and left lower wing;
  - the wing's code WR, AF81 and 962 on the fins' outer faces;
  - RESCUE by the canopy, NO STEP on the flaps.
- **Staining:**
  - oil streaks under and behind the engines;
  - the gun's gas over the nose's lower left;
  - soot from the exhausts over the tail;
  - scuffed paint along the leading edges and the walkways by the wing roots.
- **Gear:** circumferential ribs on the tyres, black sidewalls round grey hubs with their bolts, chrome where the main
  legs' oleos slide.
- **Canopy:** glass (above), the cockpit and pilot seen through it.

All of this is worked out per texel at build time: the build bakes each texel's place, normal and part, then lays the
lines, fasteners, markings, stains and wear over them. The three-view drawing is never traced; the panel layout and
markings are the build's own.

## Measures

`sources.json` names the three-view (Kaboldy, CC BY-SA 3.0), which was measured and overlaid, never shipped or traced
into a texture. Its silhouettes were sampled every 0.4 m and scaled by the published length.

**The sections** (2026-11-30): the fuselage is lofted through the owner's cross-sections drawing, not a superellipse. A
Russian magazine's A-10A drawing (private reference, not shipped) has fourteen hatched sections from the nose to the tail
cone; `tools/sections_trace.py` and `tools/sections_profiles.py` trace them into `reference/sections.json` (half-widths
at 21 heights), and the builder lays each between the three-view's bottom and top at its station. A second drawing from
the owner (A to L) gives the same stations within a few centimetres. Behind the wing the wing roots' fairings are clipped
to the body. The notes' `models/a10/compare-sections.png` draws ours over the drawing's at each station.

**The silhouettes** against the three-view (`tools/silhouette.py`: intersection over union, the stores hidden, the gear
up; the drawing's gear, drawn down, the nose gear's open doors and the AGM-65's rails masked from both):

| View | Agreement |
|---|---|
| side | 0.959 |
| top | 0.970 |

The check raised the fins' tops 6 cm (to 4.48 m over the ground, the published 4.47) and set the three aerials under
the tail boom where the drawing has them, raked aft.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/a10/tools/build_a10.py -- <unused folder> <absolute path to assets/aircraft/a10>
blender -b --factory-startup -P assets/aircraft/a10/tools/render_a10.py -- <a10 dir> <t72 dir> <house dir> <out dir>
blender -b --factory-startup -P assets/aircraft/a10/tools/silhouette.py -- <absolute path to a10.glb> <out folder>
python assets/aircraft/a10/tools/silhouette.py <out folder> <the three-view's render>
```

- The first folder is not read. The builder reads `paint/` (the pattern maps) and `reference/sections.json` (the
  fuselage's sections) beside it.
- `python assets/aircraft/tools/pattern_maps.py assets/aircraft/a10/paint/pattern.json <the guide> assets/aircraft/a10/paint`
  cuts the pattern maps again.
- `A10_GEOMETRY_ONLY=1` stops after the shapes, without the bake, and saves `geometry_check.blend`.
- The bake takes about four minutes on a GPU.
