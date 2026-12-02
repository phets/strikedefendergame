# The Herrenbrücke (1964), Lübeck

A video game landmark: the double-leaf bascule bridge over the Trave at Herrenwyk, opened in 1964 and the largest
bascule bridge in Europe when it was built. It is BRIDGE's destructible span (`src/missions/luebeck/m3.json`,
`bridges[0]`). One script makes the standing bridge and its falls, so they share every vertex.

## The files

- **`herrenbruecke.glb`:** the standing bridge, static, one node, one material (`bridge`).
- **`herrenbruecke_collapse_a.glb`, `_b.glb`:** the bridge as one skinned mesh with one clip, `collapse`, in the
  house bakes' layout (`assets/destruction/house-collapse`), so they play through the same code. The clip runs 7 s at
  15 keys a second, and its last frame is the wreck.
  - Each falling piece has its own bone; the rest is on the bone `standing`.
  - **`a`:** all four steel leaves break off their hinges. Their tips swing down into the Trave, then their hinge ends
    drop onto the piers' feet. The approach spans next to the piers break at the pier and drop to the banks. Concrete
    is thrown into the water and comes to rest half submerged.
  - **`b`:** only the west pair of leaves and the west span fall. The east leaves stand cantilevered from their pier.
- **`herrenbruecke_collapse_<v>_far.glb`:** the same fall without the railings, the lamps, the kiosk and the small
  debris.

| File | Triangles |
|---|---|
| `herrenbruecke` | 1,600 |
| `herrenbruecke_collapse_a` / `_far` | 1,696 / 1,284 |
| `herrenbruecke_collapse_b` / `_far` | 1,658 / 1,282 |

## The frame

- **Origin:** the middle of the mission's span (`from` (−6689, −3943), `to` (−5978, −3498), m in the area frame;
  838.8 m long). +X runs from `from` to `to`, +Y is up, and Z runs across.
- **Height:** y = 0 is the area's height zero, not the deck, because the deck is not level. The Trave's water is at
  about y = 1.
- **Abutments:** the deck meets the road at x = −139.4 (y 12.0, on the west ramp's embankment) and at x = +270.6
  (y 7.6). Outside them the road stays on the ground. The root's extras give `deckEnds`, `piers`, `water` and
  `span`.
- **The Trave:** it crosses the span from x = −99 to +21. The river piers stand at x = −87 and +10, radius 8 m, and
  the movable field between their faces is 81 m.

## The shape

From the WSA Lübeck's slides of 1970–1987 and Structurae's figures (`sources.json`):
- the deck is 27 m wide: two 7.5 m carriageways, a median and footways, with railings at the edges and lamps on the
  median;
- two round concrete river piers, the control kiosk on the west one;
- four steel leaves, a pair under each carriageway, 1.6 m deep at the hinge and 0.8 m at the tip;
- the prestressed approach viaducts on pairs of slim columns: one span west of the river, eight descending east.

The sheet `docs/shots/herrenbruecke/sheet.webp` shows the 1970 photo beside the standing bridge, then the end of
falls `a` and `b`.

## The textures

- **`bridge_albedo.png`:** 512, sRGB; its alpha is the railing's cut-out.
- **`bridge_normal.png`**, **`bridge_orm.png`**, **`bridge_atlas.json`:** the regions.
- The concrete comes from the house trim sheet. The asphalt with its lane lines, the leaves' painted steel, the
  railings, the kiosk and the broken concrete are drawn here.

## Making it again

```
python assets/landmarks/herrenbruecke/tools/paint_bridge.py assets/landmarks/herrenbruecke
python assets/landmarks/herrenbruecke/tools/gen_bridge.py assets/landmarks/herrenbruecke
```
