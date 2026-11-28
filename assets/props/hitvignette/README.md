# Hit vignette (a video game asset): the picked aircraft caught by flak

Beside the battle's "!" over a pass under fire (the owner's item 5, "an animation of the aircraft getting hit"). It is a
1.2 s loop that reads about 40 px tall. It has no hue, because the "!" beside it carries amber or violet.

## The file, `hitvignette.glb`

The aircraft is not in the file: the game puts the picked unit's own packed shelf model in it. The rest is 1,476
triangles, with no textures, two clips and a camera.

- **`vignette`** (the root):
  - **`mount`:** the aircraft's place. Parent the unit's packed model here, near level only, scaled to length 1 with its
    middle on the origin, nose toward −Z as the file has it. The clips move `mount`, keyed roll, then pitch, then
    heading.
    - **`damage_anchor`:** the hit point, the right wing's root, where burst 1 lands: for a tier's extra smoke or flame.
    - **`puff_anchor`:** move it to the model's `smoke_1` (the packed models carry `smoke_N`, `assets/attach.json`),
      taken through the same scale and offset.
      - **`puff_1`..`puff_3`:** the smoke trail from the exhaust.
  - **`burst_1`..`burst_3`:** AAA flak, the way players know it. Each burst has three parts:
    - **`flash_N`:** a white-orange core, for two frames;
    - **`cloud_N`:** a soft, irregular dark-grey puff (four lumps run together) that blooms fast, then slowly, drifts,
      and thins away by 0.8 s;
    - **`frag_N_1`..`frag_N_3`:** fragments thrown out, gone by 0.3 s.

    Burst 1 goes off between the camera and the right wingtip, so its bloom hides the tip for a frame or two.
  - **`frame`:** the camera the clips are framed for (see The frame).
- **Materials:**
  - `flak`: dark grey;
  - `smoke`: grey;
  - `frag`: near-black;
  - `flash`: white-orange, emissive, the only hue.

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

The view is the one agreed with Rendering: 3/4 from behind and above, 20° up, 30° off the tail, nose toward the
screen's right. The generator bakes it into the camera `frame`:
- 3:2, 24° wide;
- set by measure so the aircraft (a 1 × 1 cross) fills 80 % of the frame's width at the loop's widest bank;
- the bursts' puffs stay inside the frame at their peak: they reach 89 %, 81 % and 60 % of the half frame;
- the smoke trails out of it.

Draw the vignette with this camera, or copy its transform, at the frame's aspect.

### The backing

Over the battle's terrain the camouflaged aircraft melt into the woods at 40 px. Under each frame, draw a pale halo:
a radial gradient of warm off-white (240, 236, 226), 70 % opaque at the middle, 45 % half-way, gone at the frame's
edge. It is a soft ellipse, so it has no edge of its own and keeps no hue. `look/hitvignette.html` (`.halo`) has it as
CSS; `?halo=0` compares without it.

Play `hit` with an `AnimationMixer` on a clone of the file's scene: `mixer.clipAction(hit).play()`, looping by
default. The mount's rotation is keyed roll first, then pitch, then heading, so the roll is about the body.

## Pictures

`look/hitvignette.html` puts each shelf aircraft into the vignette the way the game does. `node tools/hitShots.mjs
<folder>` draws the sheets: 12 moments of each clip per aircraft, at 40 px tall (as on a 1366 × 768 screen) and at
160 px, through `frame`, over a battle screenshot given as its third argument, with and without the halo.

## Making it again

```
blender -b --factory-startup --python assets/props/hitvignette/tools/gen_hitvignette.py -- <absolute path to assets/props/hitvignette/hitvignette.glb>
```
