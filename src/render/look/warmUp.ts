/**
 * Every shader the play will need built while the loading screen still stands (the owner on the RTX 5080: "big almost
 * 10s freezes always before explosions, and then at some other times"): a material's shader (and its pipeline, and its
 * shadow pass's) is built the first time something drawn with it is on screen, and the first burst, wreck fire, tracer
 * or flare is that moment, seconds of it on a fast card. So, once, before play: every mesh in the scene shown (the
 * hidden ones, the levels not chosen, the effects with no instance yet given one at its origin) and not culled, drawn
 * through the real chain twice, then all put back as it was. The lights are left as they are: their set is the play's
 * (smoke.ts keeps it fixed), and a light shown here would build the shaders for a set the play never has.
 *
 * Each draw waits for the next animation frame: three runs a node's update before drawing (a shadow map's, for one) at
 * most once a frame (its frame id moves on with requestAnimationFrame), so draws in the same frame skipped the
 * drawn-once shadow map of the laptop's rungs (staticSun.ts) and the first G into L70 built its shaders, seconds.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** Shows all of `scene` (but its lights), draws it with `draw` twice, and puts it back. */
export async function warmUp(scene: THREE.Scene, draw: () => Promise<void>): Promise<void> {
  const undo: (() => void)[] = [];
  scene.traverse(o => {
    if ((o as THREE.Light).isLight) return;
    if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); }
    if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    const inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh && inst.count === 0) { inst.count = 1; undo.push(() => { inst.count = 0; }); }
  });
  try {
    await nextFrame();
    await draw();
    await nextFrame();
    await draw();
  } finally {
    for (const u of undo.reverse()) u();
  }
}

/** The next animation frame (or 100 ms, in a hidden tab, where frames stop). */
const nextFrame = () => new Promise<void>(resolve => { requestAnimationFrame(() => resolve()); setTimeout(resolve, 100); });
