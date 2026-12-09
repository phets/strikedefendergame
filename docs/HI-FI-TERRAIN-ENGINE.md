# A hi-fi terrain engine for a small-area game: notes for future sessions

Written by the Point Alpha lead on 2026-11-25, at the owner's request ("store the notes on the new terrain engine in a
dedicated document for future sessions"). **Nothing in here is built, and no rendering work is approved yet.** These
are the owner's decisions so far, the experts' findings and judgements, and the open questions, so that a later
session can pick the subject up without the conversation it came from.

Sources: the Rendering expert's judgement and the Architect's two reuse notes of 2026-11-25 (their text is summarised
here; the originals were session notes outside the repository), and the owner's words in the lead's session.

## Why this exists

On 2026-11-25 the owner stopped the Point Alpha / JTAC prototype ("it's not working out") and described the game he
wants instead:

- **Real time with pause.**
- The player controls no unit. He says **where to drop and in which direction** (the model for the controls is an
  aerial-firefighting game's water drop: a point and a line); never an aircraft's altitude or path.
- Besides low attack aircraft: **remote artillery** (ground or ship based) and **higher-altitude bombers**.
- "Basically an RTS where you can't control your units but you drop bombs on the enemies." The challenge is
  **prioritising targets and giving the correct lead** to a moving target.
- **Hi-fi graphics**, "even more hi-fi than it currently is". The firefighting game was named for its controls only;
  its lo-fi look is NOT wanted (the lead misread this at first).

## The owner's decisions on the look (2026-11-25)

- **The bar:** "at least as good as" a set of reference screenshots from a 2012 to 2014 real-time tactics game, seen
  from a free camera from high above down to about treetop height: textured, varied farmland; forests of single 3D
  trees and tree lines along fields and roads; villages of textured houses; soft sun shadows, haze, colour grading;
  smoke and fire; water with reflections; unit models with real surface detail. A quality bar, not a look to copy.
- **A small area, done well:** "since the final game will only cover a small area at a time, it should reach a higher
  level as the player will be looking at the same area for a whole mission."
- **No aerial photographs as the ground.** Ruled out by the owner from experience ("it brings A LOT of headaches").
- **Real data plus rules, not handcrafting:** real heights, land classes, roads and building outlines, dressed by
  algorithm; a small set of made assets on top.
- **The assets come from the 3D MODELS expert** ("has been doing a good job and will probably be up to the task").
  Note for whoever briefs it: its work so far is in the house low-poly style (docs/LOWPOLY-STYLE.md); this look needs
  textured, detailed assets, a different brief.
- **No rendering work yet.** The owner received the proposal for a look trial (below) and has not approved it.
- **A gameplay prototype first, without new assets** (asked the same day): see the last section.

This look leaves the house style of docs/STYLE-GUIDE.md and docs/LOWPOLY-STYLE.md on purpose. Those documents
describe the existing game and are unchanged.

## Could the existing renderer do it? (the Rendering expert's judgement)

**Keep three.js; write a new renderer for one fixed area; reuse named pieces.** Today's `src/render` (about 145
files, 20,000 lines) and `src/terrain` (42 files, 7,700 lines) were designed for the opposite problem, by design and
not by bug:

- The ground is **built in the browser at run time from live web sources**, per 10 km tile, with seams, geomorphing
  levels and a tile planner: right for flying over a continent, wrong for one area, and unable to do slow, careful
  baking.
- The view is tuned for a **75 km horizon** (111 tiles at the old planning view); a tactics camera wants rich detail
  within 2 to 5 km and a cheap backdrop beyond.
- The ground's material is **vertex colours on Lambert**: no material layers, no per-field identity or direction, so
  no plough lines or crop rows.
- Roads are **screen-widened ribbons** (a map seen from a jet), not true-width textured surfaces. They also carry a
  bug found on 2026-11-25: every ribbon has a 1,000 km bounding sphere (`ribbons.ts`), so none is ever culled; the fix
  is on the unmerged branch `claude/pa-small-roads-draw`, unmeasured.
- Buildings are **flat-shaded, vertex-coloured extrusions**; trees are canopy blobs at range.
- Lighting is Lambert with one shadow map and **no post-processing chain**.
- Many shaders are patched through `onBeforeCompile`, which ties the code to `WebGLRenderer`.

**Worth keeping whichever way:**

- the data readers in `src/terrain` (map features, land classes, building outlines, road classes and widths, the
  shipped Point Alpha ground), moved offline as the first half of an area baker;
- the sky and haze model (`sceneSky.ts`, `haze.ts`, `weatherHaze.ts`), rated as already at the references' level;
- model loading and the model kit (`meshModel.ts`, `meshAssets.ts`, `models.ts`, `groundModel.ts`);
- the effects design (`effectPlan.ts`, `effectLayer.ts`: every effect a function of time, so pausing and scrubbing
  show the same picture);
- the infrastructure: reversed depth, the frame pacer, the draw tallies, the heavy queue, `tools/dev/game.mjs` and the
  screenshot and measurement scripts.

## The proposed design (judgement, not built)

**Area:** play on about 16 × 12 km inside a dressed 30 × 20 km package; the outer ring at a lighter level stands in as
the horizon. Halving each side quarters the trees, buildings and texture memory.

**Baked offline into a shipped area package** (a Node tool on today's data readers):

- heights: the 30 m grid refined to about 4 m, in chunks of about 1 km with 3 to 4 levels of detail, a normal map and
  a sky-visibility (ambient occlusion) map;
- material maps at 2 to 4 m a pixel: a material id per pixel and a field id; each field a crop, a growth stage, a
  plough direction from its long axis, a colour shift; a distance-to-edge channel for headlands and verges;
- roads as true-width mesh strips conformed to the ground, textured by class;
- trees placed by rules (forests filled from the land cover with species mixes; tree lines along field edges, roads
  and streams; orchards and garden trees), stored as positions per chunk;
- buildings generated from their real outlines: wall height, a roof form by the footprint's shape, textured from a
  trim-sheet atlas; landmarks (churches, towers, the 1985 border kit) as authored assets placed by hand;
- water bodies and rivers as meshes with flow direction.

**Drawn at run time:** one ground material sampling an array of 12 to 16 ground materials by the material and field
maps (plough lines and crop rows from the field's direction; triplanar on slopes; a far colour map); instanced trees
at three levels (full 3D, simplified 3D, octahedral impostors) with wind sway; merged building chunks; cascaded soft
shadows; today's sky and haze with an environment light from the sky; HDR, ambient occlusion (GTAO), bloom, tone
mapping (AgX), a grading LUT, antialiasing; soft lit particles from flipbooks; craters, scorch and tracks painted at
run time into one damage texture over the whole area (they last the mission and cost nothing extra to draw); water
with environment reflection; physically based unit materials.

**Renderer:** three's `WebGPURenderer` with TSL (r186), "fairly sure": compute shaders for culling and level-of-detail
selection of the trees, the post chain built in, materials as nodes instead of patched shader text; Electron's
Chromium (the desktop build) is the safe target; where WebGPU is missing it falls back to a WebGL2 backend without
compute, a lower-settings path. Against it: younger, fewer answers, none of today's shaders port (which costs a new
renderer nothing). The lead flags this as the choice to re-examine before committing.

## Achievable? (estimates, not measurements)

Rough frame times at 1440p, on the owner's RTX 5080 and on a middling GPU (RTX 3060 / GTX 1660 class):

| Feature | 5080 | Middling | How sure |
|---|---|---|---|
| Chunked ground, 0.5 to 1 M triangles, material array, fields | 1–2 ms | 3–5 ms | High |
| Textured road strips | under 0.5 ms | under 1 ms | High |
| Generated, textured buildings | about 1 ms | 2–3 ms | High |
| **Trees: millions of instances, impostors far** | 2–4 ms | 6–12 ms | **Medium: the main risk** |
| **Cascaded soft shadows with trees casting** | 2–3 ms | 5–8 ms | **Medium** |
| Sky, haze, environment light | under 0.5 ms | about 1 ms | High (exists) |
| Post chain | about 2 ms | 4–6 ms | High |
| Particles, damage texture | about 0.5 ms | about 1 ms | High |
| Water | under 0.5 ms | about 1 ms | High |
| Physically based units | under 1 ms | 1–2 ms | High |

Sum: about 12 to 16 ms on the 5080; 30 to 45 fps on a middling GPU before settings are lowered, so graphics settings
are needed from the start.

**The real risks:** (1) the forests: millions of single trees, convincing from treetop height and from 3 km up, no
popping, with shadows; (2) fields that read as real farmland at treetop height without photographs: as much an art
problem as a technical one, and where "at least as good as" is won or lost; (3) everything together inside the frame
budget on a middling GPU; (4) the volume of assets, all from 3D MODELS.

## The trial that would prove it (proposed, NOT approved)

A 2 × 2 km patch round Geisa baked from the real data (a village, fields, a forest edge, a road, a stream), drawn with
the pieces above and about 50,000 trees. It delivers screenshots from three heights matched to the owner's references
(about 1,500 m, 300 m, treetop), frame times on the 5080 and on a middling GPU, and a tree count scaled to a full
16 × 12 km area. Estimated at about two weeks of rendering work plus a week of 3D MODELS (three tree species with
their levels, a house trim sheet).

## What of the existing code could come along (the Architect's findings)

`src/` is about 106,000 lines. Measured by what each module drags in:

- **Lifts as it is:** `sim/math.ts`, `sim/rng.ts`, `sim/lineOfSight.ts`, `sim/knownPlace.ts`, `sim/contacts.ts`,
  `sim/sightRules.ts`, `sim/coverage.ts`, `sim/launchArc.ts`, `terrain/geo.ts` (about 1,300 lines in all).
- **Lifts with a small cut:** the shipped ground grid (`game/shippedGround.ts`, 108 lines, plus
  `data/pointAlpha/ground.bin`); a bomb's fall and its pattern (`sim/releaseFall.ts`, `ordnance.ts`,
  `clusterPattern.ts`, `blast.ts`: about 500 lines once free of the aircraft's loadout and aiming model).
- **Real work to cut free:** the ground battle (`sim/battle`, `sim/jtac`): its rules are small, but they hang off
  `sim/world.ts`, the air game's world; a ground-only cut is about 4,000 to 5,000 lines (estimate).
- **`src/terrain` is clean** (it imports only math, units, rng and the procedural ground). **`src/render` draws
  recorded frames** (`sim/turn`'s Frame and FrameState, in 11 files), not the live world; its air-specific seams are
  about a dozen files.
- **Stripping a full copy removes little:** only the lessons and the campaign delete cleanly; about 85,000 to 90,000
  lines would remain. The full check (534 s on 2026-11-25, most of it twelve whole-battle suites) would fall to an
  estimated 3 to 4 minutes.
- **Real time is already underneath:** everything steps at 20 ms (`DT = 1/50`): flight, stores, guns, the ground
  battle, the enemy plan. What assumes a turn is the layer above: orders fixed at the turn's start, the air AI
  planning once a turn, the world cloned per turn, and the plan, commit and replay flow.
- **Two grounds today:** the JTAC rules read the shipped 30 m grid while the picture is drawn from the tiles; they
  differ by 0.17 m on average and 10.7 m at worst (cause of the worst case not investigated). A baked area package
  would give the picture and the rules one source.

## What the stopped prototype taught about the game itself (the Gameplay expert's measures)

Worth carrying into any strike game:

- A low bomb run's bombs landed about **two minutes after the order**; a moving column had gone 500 to 1,000 m. Only
  2 of 47 such runs had a vehicle inside the pattern. **The time from order to impact, and showing where the target
  will be then, is the heart of the game.**
- A cluster bomb opened very high spread too thin to hurt (8 vehicles inside the pattern, 0.04 knocked out a run).
  The owner's rule of 2026-11-25: a setting like that is either the player's, with its effect shown live, or it is
  fixed so the spread is always sensible. Never hidden.
- With the troops able to hold three battles in four alone, **the player's strikes changed nothing** (26 held with no
  air, 29 with good play). The scenario must need the player.
- A goal told at the start must stay true to the end; a number shown must come from what the player's side knows.
- The owner could not read the planning screen at all. **Every screen is judged by a newcomer in five seconds:** where
  the enemy is and is going, what is mine, what I have, what I can change, what happens when I press.

## Open questions

1. Whether and when to run the look trial; where the new renderer lives (a new repository, or a folder here).
2. ~~`WebGPURenderer` against `WebGLRenderer`~~ **Decided: the game renders with `WebGPURenderer` everywhere (HOUSE-RULES 0, `src/game/gpu.ts`). The `WebGLRenderer` and `onBeforeCompile` notes above describe the old MERGE engine this plan replaced.**
3. The area's size (16 × 12 km played inside 30 × 20 km is the Rendering expert's proposal).
4. The period and place of the new game (the notes above assume Point Alpha's ground because its data exists).
5. What happens to the JTAC code on main and to its open drafts (#1386, #1387, #1284): the owner has not said.
