# SNAKE: the AH-1F Cobra (1985)

A video game asset: the strike game's attack helicopter, firing only TOW missiles. It is andrej.zapasnik's (Gorgytz)
"Ah-1s" from Sketchfab, a 1/35 print model under CC BY 4.0 (`sources.json`). The AH-1S is the same airframe as the
AH-1F the game names. Downloaded models are adopted, not measured: no three-view, the download untouched, scaled
evenly (here by the print's own 35 to 1).

## How it is made

1. **`tools/prep_source.py`** (Blender) regroups the download's faces, untouched, into the game's nodes by their
   connected parts and writes `source/ah1_gorgytz.glb`:
   - `rotor`: the main rotor with mast and hub, turned a quarter so its blades rest across;
   - `tail_rotor`: on the fin's right;
   - `tow_1`..`tow_8`: the tubes of the two M65 launchers outboard, each the faces inside its circle in front view;
     the launchers' frames stay on the fuselage;
   - `fuselage`: everything else; the two spare launchers the print lays beside the wing tips are left out.

   The print's canopy is solid: each panel a flat face set a little into its raised frame. The flat regions inside the
   canopy that are wide (a frame's strip is narrow) take the `glass` material, so the frames stay painted. The rotors
   take `black`. It scales to metres, turns the nose to +Y and sets the origin (adopt.json `inGameFrame`).
2. **`assets/aircraft/tools/adopt_aircraft.py`** packs it like the other aircraft. `adopt.json` gives the nodes, the
   levels, the paint, the markings and the damage mask. The print is made of many small closed parts, so the lower
   levels leave out parts under 0.6 m (middle) and 1.8 m (far) and weld what touches. Its long thin triangles are shaded
   with face-area weighted normals (`weightedNormals`, `sharpAngle` 30), or flat panels shade in triangular patches.

```
blender -b --factory-startup -P assets/aircraft/ah1/tools/prep_source.py -- <the download's .glb> <absolute path to assets/aircraft/ah1/source/ah1_gorgytz.glb>
blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- assets/aircraft/ah1/adopt.json <CC0 folder> <absolute path to assets/aircraft/ah1>
```

## The file

- **`ah1.glb`:** three levels under the root `ah1`: near 15,989, middle 2,998 and far 721 triangles (the far over its 600: the print's parts); the TOW tubes and
  rotor discs at near and middle only.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin at the middle of its overall length.
- **Rotors:**
  - `rotor`, the main rotor (mast, hub and two blades), spins about its own +Y (up), `extras.spin` `+Y`;
  - `tail_rotor`, on the fin's right, spins about its own +X, `extras.spin` `+X`.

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
- **Canopy:** its panels painted dark glass, the frames in the paint. The rotors are black.
