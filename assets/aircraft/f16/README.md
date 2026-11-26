# VIPER: the F-16C (1985), adopted

A video game asset: the strike game's Maverick carrier. It starts from SIpriv's "Lowpoly F16 Block 70" (CC BY 4.0),
adopted without changing its file. `source/lowpoly_f16_block_70.glb` is the file exactly as in phets/merge, kept and
credited. `f16.glb` is a packed copy in the A-10's format, made a 1985 F-16C:

- the Block 70's conformal tanks, its dorsal spine, its gear and its stores are left out;
- the span is corrected: the source is drawn about 20 % wide for its length (wingtips 3.0 to a length of 3.99, against
  9.45 m to 15.03 m), so the packed copy's x is scaled by 0.836 (`xScale` in `adopt.json`) after the even scale to the
  real length.

## The file

- **`f16.glb`:** three levels under the root `f16`, the same pivots in each.

| Level | Triangles | What is in it |
|---|---|---|
| `near` | 4,565 | every node below |
| `middle` | 1,478 | the same nodes, simplified; the small parts left out |
| `far` | 298 | the airframe and its surfaces; no pylons, launchers or stores |

- **Axes:** glTF +Y up, forward −Z, +X the aircraft's right. The origin is at the middle of its length on the
  fuselage's axis. There is no gear: it is always flying.
- **Hinges:** every moving node turns about its own +X, positive meaning trailing edge down (the rudder: trailing edge
  left), within `extras.hingeLimits` in degrees. The surfaces are cut out of the source's wing and fin at their hinge
  lines; the cuts are left open, a slit too thin to see.

| Node | Limits | What |
|---|---|---|
| `flaperon_L/R` | −23…20 | roll and flap |
| `stabilator_L/R` | −25…25 | the all-moving tailplanes, about their spindles |
| `rudder` | −30…30 | positive: trailing edge left |

- **Stores,** the build's own, each its own node with `extras.station`:
  - `pylon_L/R` and `lau88_L/R`: the pylons and the LAU-88 triple launchers on stations 3 and 7 (not weapons; near and
    middle only);
  - `agm65_1`…`agm65_6`: AGM-65s on the launchers, `extras.weapon` `agm65`, `extras.round` 1 to 6 alternating right
    and left, so a store shows while its weapon has at least its round left (the A-10's rule).
  - The wingtip AIM-9s and the wing tanks stay in `fuselage`.
- **Material:** one, `f16`, on a 2048 set beside the GLB: `f16_albedo.png` (sRGB), `f16_normal.png`, `f16_orm.png`
  (R occlusion, G roughness, B metalness). The canopy is painted skin.
- **Damage:** `f16_damage.png` on the same layout, named in the material's `extras.damage`, with the A-10's rule:
  - R holes, G soot, B scorch;
  - each channel's value is the damage level beyond which that texel shows, 1 never;
  - levels 0.33, 0.66 and 1.0.
- **`f16.json`:** the layout, the damage rule and the nodes.
- **Credit:** on the root (`extras.credit`) and in the file's `asset.copyright`.

## The look

- **Paint:** the Hill Grey II scheme of 1985. From above, gunship grey covers the fuselage's top from the canopy to the
  tail and the wings' roots, with soft, wavy edges; the outer wings, the tail and the fin are medium grey; the underside
  is light grey.
- **Panel lines:** the fuselage's frames and two longerons; the wings' ribs and spar; the fin's ribs. They are laid per
  texel from each texel's baked place, not traced from anything.
- **Staining:** soot streaking aft over the rear fuselage to the nozzle, grime along the belly; light wear on the
  edges; the occlusion baked. The source's drawn detail and the paint's grain are left out, so no speckle.
- **Markings:** low visibility in dark grey, from the A-10's stencil font:
  - the national insignia on the upper left and lower right wing;
  - USAF on the upper right and lower left wing (outboard of the launchers underneath);
  - the tail code HR with AF84 296 on both sides of the fin.
- **Stores:** the Mavericks white with dark seeker heads; the launchers and pylons grey.

## Making it again

```
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/f16/adopt.json <CC0 folder> <absolute path to assets/aircraft/f16>
```

`adopt.json` holds:
- the parts left out and the node map;
- the cuts (each surface's polygon in plan or side view, its hinge and its limits);
- the stores and the scheme;
- the levels' budgets and the paint kinds where a source material's colour misleads.

Every place in it is in the game's frame, in metres.

## Packing

`tools/bake/pack.ts` carries the A-10 to `packed/aircraft/`. The F-16 wants the same two lines: the model with its
albedo, normal and orm, and `f16_damage.png` to `packed/aircraft/f16_damage.ktx2`. They are left to Rendering, which
wires the aircraft into the game.
