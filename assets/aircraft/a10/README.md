# HOG: the A-10A (1985)

This is the strike game's attack aircraft, an A-10A in the European I scheme of 1985. It is a video game asset in the
hi-fi look, seen close in the small live view and from above in play. Its shape is measured from a three-view.

## The file

- **`a10.glb`:** three levels under the root `a10`, the same pivots in each.

| Level | Triangles | What is in it |
|---|---|---|
| `near` | 12,080 | every node below; the panel lines and rivets in its textures; the gear wells |
| `middle` | 2,656 | the same nodes, simpler shapes, no wells |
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
  OpenGL), `a10_orm.png` (R occlusion, G roughness, B metalness). The canopy is painted skin: dark panes and frames in
  the texture, no glass material.
- **Damage:** `a10_damage.png` on the same layout, named in the material's `extras.damage`:
  - R holes, G soot, B scorch;
  - each channel's value is the damage level beyond which that texel shows, 1 never;
  - levels 1, 2 and 3 are d = 0.33, 0.66 and 1.0.

  So holes appear in clusters and soot spreads as the level rises, and a filtered edge only fringes toward the higher
  levels.
- **`a10_flash.png`:** the muzzle flash's own image (sRGB, its alpha the brightness).
- **`a10.json`:** the layout, the damage rule and the nodes.

## The look

- **Paint:** the three colours of the European I scheme in large wrap-around patches, darker than the meadow.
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
- **Canopy:** painted, its panes dark with a soft reflection strip across them.

All of this is worked out per texel at build time: the build bakes each texel's place, normal and part, then lays the
lines, fasteners, markings, stains and wear over them. The three-view drawing is never traced; the panel layout and
markings are the build's own.

## Measures

`sources.json` names the three-view (Kaboldy, CC BY-SA 3.0), which was measured and overlaid, never shipped or traced
into a texture. Its silhouettes were sampled every 0.4 m and scaled by the published length. The model's silhouettes
against the drawing's (intersection over union):

| View | Agreement |
|---|---|
| side | 0.946 |
| top | 0.979 |
| front | 0.866 |

The side's shortfall is mostly the inner pylons, which are real but stand below the fuselage, where the drawing has
none. The front's is the thin wing seen edge on.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/a10/tools/build_a10.py -- <unused folder> <absolute path to assets/aircraft/a10>
blender -b --factory-startup -P assets/aircraft/a10/tools/render_a10.py -- <a10 dir> <t72 dir> <house dir> <out dir>
```

- The first folder is not read: the paint is procedural.
- `A10_GEOMETRY_ONLY=1` stops after the shapes, without the bake, and saves `geometry_check.blend`.
- The bake takes about four minutes on a GPU.
