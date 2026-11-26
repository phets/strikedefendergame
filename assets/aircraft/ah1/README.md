# SNAKE: the AH-1F Cobra (1985)

A video game asset: the strike game's attack helicopter, firing only TOW missiles. Its shape is the build's own, lofted
from the measured profile of a public-domain AH-1F three-view on Wikimedia Commons. The drawing is measured only: never
traced into textures, never shipped, never kept in the repo.

## How it is made

1. **`tools/profile_ah1.py`** measures the drawing's flood-filled silhouettes into `tools/ah1_profile.json`: per
   0.2 m station from the nose, the side view's top and bottom and the top view's half-width, in metres. The scale is
   the fuselage's 13.59 m, nose to the fin's trailing edge.
2. **`tools/gen_ah1.py`** (Blender) builds the shape:
   - the fuselage in layers, each a loft of superellipse sections that taper from bottom to top. The side view's
     outline is the profile's. The layers are:
     - the slab-sided body up to its deck line, with a slimmer nose;
     - the narrow flat-plate canopy on the deck, painted as glass, framed round and between the two seats;
     - the engine's cowling behind the cockpit, on its own smooth line, with its intakes;
     - the slim rotor pylon up to the mast;
   - the build's own tapered, slightly drooped stub wings with the outboard pylons and the M65 launchers' frames;
   - the skids and cross tubes, the ball chin turret with the 20 mm gun, the TOW sight's window in the nose;
   - the exhaust, mast, stabilizer and tail skid;
   - the thin swept fin, tapering to its tip, with the tail rotor on its left;
   - the main and tail rotors and the eight TOW tubes, each its own object.

   It writes `source/ah1_shape.glb`.
3. **`assets/aircraft/tools/adopt_aircraft.py`** packs that shape like the other aircraft. `adopt.json` gives the nodes,
   the levels, the paint, the markings and the damage mask.

```
python assets/aircraft/ah1/tools/profile_ah1.py <the drawing's flood-filled silhouette png> assets/aircraft/ah1/tools/ah1_profile.json
blender -b --factory-startup -P assets/aircraft/ah1/tools/gen_ah1.py -- assets/aircraft/ah1/tools/ah1_profile.json <absolute path to assets/aircraft/ah1/source/ah1_shape.glb>
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/ah1/adopt.json <CC0 folder> <absolute path to assets/aircraft/ah1>
```

## The silhouette check

`tools/silrender_ah1.py` renders the shape's side and top at the drawing's scale (24.36 and 23.55 px a metre), and
`tools/silcheck_ah1.py` compares them with the drawing at the best shift. Left out of both:
- the main rotor's blades (the drawing's top view shows one diagonally across the body: its band is blanked in both);
- in the side view, the skids' band below the belly, where the drawing's flood fill closes the gap to the skids;
- in the top view, the skids, which the drawing does not show.

| View | IoU |
|---|---|
| side | 0.891 |
| top | 0.791 |

Both are below the 0.95 the jets were held to. The only free drawing is 574 px wide, about 4 cm a pixel, so on the
0.5 m tail boom one pixel at each edge is already about 15 %. A larger drawing would be needed to prove more.

## The file

- **`ah1.glb`:** three levels under the root `ah1`: near 8,344, middle 1,796 and far 306 triangles; the TOW tubes and
  rotor discs at near and middle only.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its overall length.
- **Rotors:**
  - `rotor`, the main rotor (hub and two blades), spins about its own +Y (up), `extras.spin` `+Y`;
  - `tail_rotor`, on the fin's left, spins about its own +X, `extras.spin` `+X`.

  At rest the main blades lie across the body and the tail blades along the boom.
- **Rotor discs:** `rotor_disc` and `tail_rotor_disc`, children of the rotors, are translucent discs with their own
  blended, double-sided material, `ah1_disc` (`ah1_disc.png`, sRGB, its alpha the density: faint near the hub, denser
  at the tip path). They carry `extras.hiddenByDefault`: the game shows them in place of the blades when a rotor
  spins at game rate, where a spinning bar would strobe.
- **Stores:** `tow_1`…`tow_8`, the TOW tubes, four under each stub wing's tip. Each has `extras.weapon` `tow` and
  `extras.round` 1 to 8, alternating right and left.
- **Material:** one, `ah1`, on a 2048 set (`ah1_albedo.png`, `ah1_normal.png`, `ah1_orm.png`).
- **Damage:** `ah1_damage.png`, the A-10's rule.

## The look

- **Paint:** the Army's dark green of the period, all over.
- **Panel lines and staining:** fuselage frames; soot from the exhaust streaking aft along the top and boom.
- **Markings:** ARMY in black on both sides of the boom.
- **Canopy:** painted dark. The rotor blades are black, the skids steel.
