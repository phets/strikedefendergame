# Hit vignette (a video game asset): the picked aircraft caught by flak

Beside the battle's "!" over a pass under fire (the owner's item 5, "an animation of the aircraft getting hit"). It is a
1.2 s loop that reads about 40 px tall. It has no hue, because the "!" beside it carries amber or violet.

## The file, `hitvignette.glb`

The aircraft is not in the file: the game puts the picked unit's own packed shelf model in it. The rest is 276
triangles, with no textures, and two clips.

- **`vignette`** (the root):
  - **`mount`:** the aircraft's place. Parent the unit's packed model here, near level only, scaled to length 1 with its
    middle on the origin, nose toward −Z as the file has it. The clip moves `mount`.
    - **`damage_anchor`:** the hit point, the right wing's root, where burst 1 lands: for a tier's extra smoke or
      flame.
    - **`puff_anchor`:** move it to the model's `smoke_1` (the packed models carry `smoke_N`, `assets/attach.json`),
      taken through the same scale and offset.
      - **`puff_1`..`puff_3`:** the smoke trail.
  - **`burst_1`..`burst_3`:** flak bursts round the mount, each a black core with eight splinters, with **`flash_N`**,
    a white core lit for two frames.
- **Materials:**
  - `flak`: near-black;
  - `smoke`: mid grey;
  - `flash`: white, emissive.

## The clips

### `hit`

1.2 s at 30 frames a second (`extras.loop`), sampled every frame, everything at rest at both ends so it loops without a
seam. Pops and fades are scales (from 0.0001): glTF animates no opacity without `KHR_animation_pointer`.

| s | What |
|---|---|
| 0.00 | burst 1 by the nose's right, its flash |
| 0.08–0.30 | the jolt: knocked up and aside, rolled 40°, the nose down 6° |
| 0.12, 0.24, 0.36 | the three puffs out of the exhaust, drifting back as they grow |
| 0.30 | burst 2 above the far wing; a shudder |
| 0.55 | burst 3 below behind |
| 0.62–1.00 | the recovery to level |
| 1.15 | the last puff gone |

### `lost`

This clip plays once and lasts 1.6 s (`extras.loop` false). Play it with `LoopOnce` and `clampWhenFinished`.
- At 0.00 s, 0.18 s and 0.40 s the three bursts go off.
- At 0.12 s the jolt comes.
- It rolls over the hit wing to past inverted, about 290°.
- The nose drops 75° and it falls.
- The smoke trails all the way.
- At the end the mount is 2.4 from the root, wholly out of the sphere.

### The frame

The view agreed with Rendering is 3/4 from behind and above: 20° up, 30° off the tail, nose toward the screen's right.
`hit` stays inside a sphere of 0.89 round the root, and `lost` stays inside 0.77 for its first 0.3 s. Both are
measured by the generator, with the aircraft taken as a 1 × 1 × 0.3 box, against Rendering's bound of 1.3. Framed on
0.95, the vignette is a third larger on screen than on 1.3.

Play `hit` with an `AnimationMixer` on a clone of the file's scene: `mixer.clipAction(hit).play()`, looping by
default. The mount's rotation is keyed roll first, then pitch, then heading, so the roll is about the body.

## Pictures

`look/hitvignette.html` puts each shelf aircraft into the vignette the way the game does. `node tools/hitShots.mjs
<folder>` draws the sheets: 12 moments of each clip per aircraft, at 40 px tall (as on a 1366 × 768 screen) and at
160 px, framed on 0.95 (`?r=` for another).

## Making it again

```
blender -b --factory-startup --python assets/props/hitvignette/tools/gen_hitvignette.py -- <absolute path to assets/props/hitvignette/hitvignette.glb>
```
