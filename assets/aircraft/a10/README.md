# HOG: the A-10A (1985), adopted

A video game asset: the strike game's attack aircraft, an A-10A in the European I scheme of 1985. Since 2026-11-30 it
starts from KOG_THORNS' "A-10 ThunderBolt II" (CC BY 4.0, the owner's find: far more detailed than the build of our
own it replaced), adopted with the shared tool:

- **`source/a10_kog.glb`:** the model made into the adoption's source by `tools/prep_source.py`. Its geometry is as
  drawn. Its own load, the nose gear and its doors are left out. Its parts are grouped into the game's nodes, and a
  pilot is added (the model has none). Its textures are kept at 512 and reduced to their panel lines and rivets: only
  what is distinctly darker than round it and thin is kept, on a flat grey, so its own paint job (a grey scheme, "SP
  649", its insignia, soot) does not come through.
- **`a10.glb`:** a packed copy in the game's aircraft format, our paint baked on. Scaled evenly by its largest
  dimension to the real span (17.53 m); its length is then 15.96 m (the real one 16.26).

## The file

- **`a10.glb`:** three levels under the root `a10`, the same pivots in each.

| Level | Triangles | What is in it |
|---|---|---|
| `near` | 39,993 | every node below; the cockpit and its instruments under the glass |
| `middle` | 4,783 | the same nodes, simplified from the near level (its texture layout kept) |
| `far` | 2,636 | the airframe and its gear; the smallest parts left out |

- **Axes:** glTF +Y up, forward −Z, +X the aircraft's right. The origin is at the middle of the aircraft's length and
  height.
- **Hinges:** each `gear_*` node turns about its own +X within `extras.hingeLimits` (degrees). It rests down; the far
  limit folds it forward, as the game flies it and the card's portrait shows it.

| Node | Limits | What |
|---|---|---|
| `gear_L`, `gear_R` | 0…76 | the main legs and wheels, folding forward into the pods (the wheels stay half out) |

The nose gear is left out: the game flies the gear folded, and folded it is out of sight.
| `gun` | | the GAU-8's barrels, `extras.weapon` `gau8` |
| `canopy` | | the canopy's glass on its own blended material `a10_glass` (canopies are glass: the owner, 2026-11-30) |

- **Stores,** the build's own, each its own node with `extras.station`:
  - `agm65_1`, `agm65_2`: AGM-65 on stations 3 and 9, `extras.weapon` `agm65`, `extras.round` 1 and 2;
  - `mk20_1`…`mk20_4`: Mk 20 on stations 4, 5, 7 and 8, `extras.weapon` `mk20`, `extras.round` 1 (all go together);
  - `ecm_pod`: an ECM pod on station 1, not a weapon.
- **Material:** one, `a10`, on a 2048 set (`a10_albedo.png`, `a10_normal.png`, `a10_orm.png`), packed at 1024.
- **Damage:** `a10_damage.png`, the A-10's rule: R holes, G soot, B scorch; each channel's value the damage level
  beyond which that texel shows.

## The look

- **Paint:** the European I scheme (FS 34102, FS 34092, FS 36081) as a painting guide lays it, wrapping round the top,
  the sides, the underside and the fins' inner faces. `paint/pattern.json` cuts the guide's six views out and
  `assets/aircraft/tools/pattern_maps.py` sorts every pixel into the three colours. The adoption lays each texel on the
  view it faces most squarely (`adopt.json` `pattern`), the sides favoured, the labels smoothed over a few texels. The
  colours are tuned to the 1985 photos under the game's light (the notes' `models/a10/refs`).
- **Each patch one even colour** (the lead's gate, 2026-11-30): the source's panel lines and rivets are the only
  detail under the paint; no grain, no grime, light chips. A slight warm grade (`finish.grade`) keeps the tops olive
  under the sky's light, as in the 1985 photo.
- **Parts in their own colours** (`kindsLike`, `kindColours`): the cockpit dark grey, the tyres rubber, the gear legs
  light grey, the fans and the gun steel. The cockpit, wheels and legs take a smaller share of the texture
  (`texelBoost`), so the airframe gets more.
- **Markings,** low visibility in black as the 81st TFW's A-10As carried them in 1985: the national insignia on the
  fuselage's sides behind the cockpit, the left upper and right lower wing; USAF on the right upper and left lower wing;
  WR and AF81 962 on the fins' outer faces. The fins take twice the texels (`texelBoostWhere`), so the code reads.
- **Weathering:** light: soot behind the engines, worn edges, the occlusion baked.
- **Gear:** the look page (`look/aircraft.html`) now shows it folded, as the game flies it; `?gear=down` lowers it.

## Measures

A downloaded model: no three-view check is required, and it is scaled evenly by its largest dimension (the span).
`tools/silhouette.py` still lays it on the three-view (Kaboldy, CC BY-SA 3.0) as a check of its shape.

## Making it again

```
blender -b --factory-startup --disable-autoexec -P assets/aircraft/a10/tools/prep_source.py -- <A-10 ThunderBolt.obj> <absolute path to assets/aircraft/a10/source/a10_kog.glb>
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- <absolute path to assets/aircraft/a10/adopt.json> <CC0 folder> <absolute path to assets/aircraft/a10>
blender -b --factory-startup -P assets/aircraft/a10/tools/silhouette.py -- <absolute path to a10.glb> <out folder>
python assets/aircraft/a10/tools/silhouette.py <out folder> <the three-view's render>
python assets/aircraft/tools/pattern_maps.py assets/aircraft/a10/paint/pattern.json <the painting guide> assets/aircraft/a10/paint
```

The `.obj` is in the Sketchfab download's `source/A-10.rar`. The adoption tool gained here: the `pattern` maps (with
`paint`, `priority` and `smooth`), `kindsLike`, `texelBoost`, `texelBoostWhere`, the `mk20` store, and the shared
atlas packed into the whole square.
