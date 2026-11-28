# Pocket stopwatch (built here): the HUD's clock

Video game asset: the strike game's clock, a 1950s Swiss decimal pocket stopwatch drawn in the 3D view. It is modelled
on the owner's photo (16 size, chrome case, knurled crown, cream dial, blued hands, a 30-minute sub-dial). Two pushers on
the right, for the game's speed, are the owner's own addition. There is no downloaded model: `tools/gen_stopwatch.py`
builds it in Blender. There is no brand and no text: the game paints the dial's printing live, and the only marks are the two pushers'
engraved signs.

## The file

- **`stopwatch.glb`:**
  - real size in metres (case 51 mm across, 14.7 mm thick, 70 mm from the case's bottom to the bow's top);
  - the dial faces +Z, the crown is up (+Y), and the case's centre is at the origin;
  - one root node, `stopwatch`, holding:

| Node | What | Triangles | Moves |
|---|---|---|---|
| `case` | back, band, bezel, pendant, the bow's bosses and the pushers' sleeves | 2,220 | |
| `bow` | the round-wire stirrup | 788 | |
| `crystal` | the domed glass, 2.6 mm high | 960 | |
| `dial` | flat cream face, 22.6 mm radius, with the sub-dial's hole and its 0.3 mm wall | 184 | painted by the game |
| `subdial` | the recessed 30-minute sub-dial, 5.0 mm radius, centred 10.4 mm above the centre (0.46 of the dial's radius): its circle spans 0.24 to 0.68 of the radius, clear of the main hands' hub | 40 | painted by the game |
| `hand_main` | the long lance hand with its counterweight ring; it sits above `hand_sub` | 204 | turns about local +Z |
| `hand_sub` | the sub-dial's hand, 0.85 of its radius long, pivoted at the sub-dial's centre | 204 | turns about local +Z |
| `crown` | knurled (28 ridges), on its stem | 384 | pressed along local −Y |
| `pusher_left` | flat tab at 10 o'clock, the menu: three bars engraved on its front | 42 | pressed along local −Y |
| `pusher_right_top` | flat tab at 2 o'clock, the speed toggle: a fast-forward sign engraved on its front | 38 | pressed along local −Y |
| `pusher_right_bottom` | flat tab at 4 o'clock, plain (Gameplay's flyback pusher) | 36 | pressed along local −Y |

- **Total:** 5,100 triangles.
- **The pushers' signs:** filled black (`engraving`), flush on each tab's front face (+Z), drawn upright on the screen
  whatever the tab's angle. They are the only marks on the model.
- **The moving parts:** each node's origin is its pivot.
  - The hands point at 0 (+Y) at rest. The second sub-hand was left out: it would clutter the sub-dial.
  - The crown and the pushers stand at rest. Their press travel is 1.5 mm, and the root's `pressTravel` extra says so.
  - Each pusher's local +Y points straight out of the case.
- **UVs:** the dial's and the sub-dial's fill 0..1 over their diameter: +U is +X and +V is +Y, so (0.5, 0.5) is the
  centre. The root's extras give `dialRadius`, `dialZ`, `subdialCentre` and `subdialRadius`.
- **Materials:**

| Material | On | Look | Texture |
|---|---|---|---|
| `chrome` | case, bow, pushers | metallic | `stopwatch_orm.png`, 512 px: fine hairline scratches and a faint haze of handling (occlusion, roughness, metalness) |
| `knurl` | crown | darker, rougher chrome | none |
| `dial` | dial | plain cream | none |
| `subdial` | sub-dial | plain cream | none |
| `blue_steel` | hands | blued steel | none |
| `crystal` | crystal | alpha blend at 0.12 | none (for the game's own glass reflections) |
| `engraving` | the pushers' signs | near black, matte | none |

- **Packed:** `npm run pack:assets` writes `packed/props/stopwatch.glb`, its one texture as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/stopwatch/tools/gen_stopwatch.py -- assets/props/stopwatch/stopwatch.glb
```

It writes the GLB and `stopwatch_orm.png` beside it. The scratches are drawn by a seeded random, so they come out the
same each time.
