# Roof rules

For the video game's look (a 1985 tower defence round Geisa). The map gives each building an outline and no roof.
The roof comes from rules over **what the building is and where it stands** (the owner, 2026-11-25: "A rule should be
defined based on the buildings shape, size, surroundings, etc."). A seed only chooses between equal options.

The rules are in `src/render/houses/roofRules.ts`. `npm test -- roofs` prints how many buildings each rule gave.
Correct this table and the code follows.

## What the rules read

- **The outline's box:** its length L (along the long side) and width W, in metres. An L, T or U outline is split
  into wings.
- **The building:** its look (house, barn, shed, garage, by area), its storeys, and whether it is in the old town
  (within 260 m of the church).
- **Each side's surroundings:**
  - the gap to the nearest other building, looked for straight out from the side, up to 15 m;
  - the distance to the nearest road's edge, 1 m out from the side's middle;
  - the ground 3 m out, to tell which side is downhill.

## The rules

| # | Rule | When | What it gives |
|---|------|------|---------------|
| 1 | Ridge direction | Always | Along the long side. |
| 1a | Ridge turned to the street | An old-town house whose end faces a street (road edge within 7 m), with neither long side on a street, and not narrow and deep (L < 1.3 W) | The ridge runs parallel to the street, with the eaves to it. A narrow, deep plot keeps its gable to the street. |
| 2 | Wall dormers | A house of two storeys or more, with a front of 8 m or longer, whose long side faces a street (road edge within 7 m) and has no other wall within 3 m | One per 5 m of front, at most three, on the window axes. They are 2.6–3.1 m wide. Each rises from the wall through the eaves (the main roof is cut where it stands), with its own front wall and a shuttered window. |
| 3 | Roof dormers or roof windows | A single-box house of two storeys or more, with an attic room (roof rise at least 2.6 m), that has no cross gable and is not on a street on both sides | On the garden side (away from the street, or opposite the wall dormers). The seed picks between roof dormers (one or two) and roof windows (one, or two from 10 m). Roof dormers sit low, one tile course (0.4 m) above the wall line, with a window filling their front. |
| 4 | Cross gable | A detached house (no building within 4 m of any side, set back at least 3 m from the road), one box, 9–14 m long, at least 8 m wide, no more than 1.4 times longer than wide | One wide gable on the long side toward the road. With no road within 25 m, it goes on the downhill side. Its ridge is at least 0.6 m under the main ridge. |
| 5 | Hip or half-hip | A free-standing house (no building within 4 m) of 150 m² or more that is not a row house and has no cross gable and no wall dormers (they keep a gable roof): villas, public buildings, big farmhouses | The seed picks a hip or a half-hip; the half-hip keeps 62 % of the rise as gable. |
| 6 | Half-hip to the weather | An exposed farm building (a barn outside the old town with no building within 10 m, under 400 m²) with a gable facing west (the weather side, within 45°) | A half-hip. |
| 7 | Barns and halls | Every other barn and hall | A plain gable, shallower from 14 m wide (35°, and 28° from 20 m). |
| 8 | Row houses, wings | A neighbour's wall within 3 m of a gable, or an L, T or U outline | A plain gable. No hip, no cross gable. Wings meet in a valley. |
| 9 | Plain gable | Every other house | A plain gable. |

Every roof also keeps the earlier rules, which the test checks over all 1,236 buildings of the patch:

- the eaves stand at least 2.6 m over the highest ground under the building;
- the roof is no taller than 1.5 × the walls;
- every dormer's ridge stays under the main ridge.

## Counts over the patch (2026-11-25)

The patch has 1,236 buildings: 1,144 houses and 92 barns.

| Buildings | Rule |
|---:|---|
| 337 | gable: plain |
| 279 | gable: a row or wings |
| 166 | roof dormers: an attic room, garden side |
| 141 | wall dormers: two storeys, eaves to the street |
| 135 | roof windows: an attic room, garden side |
| 84 | gable: barn or hall |
| 76 | cross gable: detached, set back, 9–14 m |
| 56 | hip: large free-standing |
| 51 | half-hip: large free-standing |
| 18 | ridge turned: eaves to the street |
| 8 | half-hip: exposed farm building, a gable to the weather |

A building can match more than one rule, for example wall dormers on the street and roof windows on the garden side.
