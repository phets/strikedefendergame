# The upgrade sheets' drawings

In the strike video game, each unit's upgrade sheet on the wall shows a drawing of the unit at work, copied onto the
film. A node's drawing shows what the player has in dark ink. What the node adds is a ghost, hollow and in a dashed pen.
The owner said "Build if it's good" and "Yes, all units" (2026-12-13), after the art director's HOG round 9.

This is an offline build tool, in Python and headless Blender. The game only loads the images it writes.

## Run it

```
python tools/art/upgradeArt/build.py hog [--render] [--only hog-long-run] [--cache <dir>]
```

- Python 3.11 with numpy and Pillow, and Blender 5.2 (`BLENDER` names its exe; the default is the usual install path).
- Set `HEAVY_LOCK` to MERGE's `tools/heavyLock.mjs` so every Blender job goes through the machine's heavy queue.
- The Blender passes are cached under `--cache` (default `%TEMP%/sdg-upgradeArt`). A pass is rendered again when its pose
  or its glb path changes, or with `--render`. The clean drawings (before the copy) are left there too, as
  `<node>-clean.png`.
- Commit what it writes: `assets/ui/upgrades/<node>.webp` (the base drawing is `<unit>-base.webp`) and
  `assets/ui/upgrades/upgrades.json`.

## The steps

1. **The passes** (`blend.py`, Blender, from the unit's own glb at its near level): `tone.png` (the sun's light, the
   paint's luminance, coverage) and `strokes.jsonl` (Freestyle's visible edges as polylines).
2. **The drawing** (`draw.py`, with `pen.py`): the edges redrawn by a hand's pen, light and paint as pencil hatching,
   ground strokes in ink weight, the lane's chevrons, the target, smoke and debris. Ghosts: `ghost_chevrons`,
   `wide_edges` with `edge_ghosts`, `streak`, `follower(dashed=True)`.
3. **The copy** (`film_copy.py`): a 1985 thermal or plain-paper transfer. Pencil greys drop out, dense hatching fills,
   thin lines break a little and the density wanders. Its grain is held at the mock-up's size.
4. **The asset:** 1200 × 700, lossless WebP. RGB is one toner colour and alpha is the darkness, so the sheet multiplies
   it onto the film as it does its other marks. Type is never drawn into the picture. `upgrades.json` gives each
   label's place (u, v across the drawing, the label's top centre), so the sheet types it in Special Elite.

## A unit's recipe (`units/<unit>.py`)

- `GLB`: the model, relative to the repo.
- `PASSES`: the poses to render (`camera.make_two_eyes`: the ground's eye and the unit's enlarged eye, the
  illustrator's way), the followers among them.
- `NODES`: the base id (the unit's id) and the tree's node ids, from `src/missions/trees.json`.
- `compose(node, passes)`: draws one node and returns `(draw.Art, labels)`.

Read the unit's real figures from `src/balance.json` and `src/missions/trees.json`, and draw no upgrade the trees don't
have.
