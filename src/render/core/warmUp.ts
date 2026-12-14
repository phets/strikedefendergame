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
import { texturesInScene } from '../disposeScene';
import { sendAttribute } from './rendererInternals';
import { isStarting, START_SLICE_MS } from '../../game/startup';

/** Shows all of `scene` (but its lights), draws it with `draw` twice, and puts it back. */
export async function warmUp(scene: THREE.Scene, draw: () => Promise<void>): Promise<void> {
  const undo: (() => void)[] = [];
  scene.traverse(o => {
    if ((o as THREE.Light).isLight) return;
    if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); }
    if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    // (A mesh drawn 0 times, instanced or not (the units' highlights wait at 0 until a battle shows them): once, so
    // its pipeline is made now; left at 0 the table's first frame with the world built 13 of them at once.)
    const inst = o as THREE.Mesh & { count?: number };
    if (inst.count === 0) { inst.count = 1; undo.push(() => { inst.count = 0; }); }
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
export const nextFrame = () => new Promise<void>(resolve => { requestAnimationFrame(() => resolve()); setTimeout(resolve, 100); });

/** The longest the bounds are worked out before the page draws a frame, ms (boundInSlices). */
const BOUND_SLICE_MS = 4;
/** The bounds' budget now: START_SLICE_MS while the page is starting (src/game/startup.ts, behind the loading screen). */
const boundSliceMs = (): number => (isStarting() ? START_SLICE_MS : BOUND_SLICE_MS);

/** Every mesh's bounds in `scenes` worked out now, a few at a time between frames (an instanced mesh's own sphere too):
 * the first draw works out each one it lacks (to cull it), and over the relief's and the sheets' large geometries that
 * held one of the sand table's frames for 27 ms; in the world built behind it, the warm-up's first draw worked out
 * the battle's, some 20 ms of its first slice (2026-11-30). Stopped by `signal`. */
export async function boundInSlices(scenes: readonly THREE.Object3D[], signal?: AbortSignal): Promise<void> {
  const geometries = new Set<THREE.BufferGeometry>(), instanced: THREE.InstancedMesh[] = [];
  for (const s of scenes) s.traverse(o => {
    const m = o as THREE.Mesh, g = m.geometry;
    if (m.isMesh && g && !g.boundingSphere) geometries.add(g);
    if ((o as THREE.InstancedMesh).isInstancedMesh && !(o as THREE.InstancedMesh).boundingSphere) instanced.push(o as THREE.InstancedMesh);
  });
  let from = performance.now();
  const pace = async () => { if (performance.now() - from > boundSliceMs()) { await nextFrame(); signal?.throwIfAborted(); from = performance.now(); } };
  for (const g of geometries) { await pace(); g.computeBoundingSphere(); }
  for (const m of instanced) { await pace(); m.computeBoundingSphere(); }
}

/** How the warm-up behind another screen spends its frames: the CPU it may take of each, ms, and the most meshes it
 * shows in its first batch (the batches then grow or shrink to fit the budget). One first: a mesh whose material is
 * new costs some 20 ms of three's node building, and a first batch of 8 held the sand table's frame 200 to 380 ms
 * (the lead's table hitch, 2026-11-30); from one, the batches double while they fit. */
const SPREAD = { budgetMs: 6, first: 1, most: 256, inFlight: 4 } as const;
/** The warm-ups behind the loading screen (src/game/startup.ts: the page starting): batches of START_SLICE_MS, every
 * pipeline waited for at the end only. Four meshes first (a new material's every pass costs some 140 ms of node
 * building on the 3070: a first batch of all of them held the start 9 s), the batches then doubling while they fit. */
const START = { budgetMs: START_SLICE_MS, first: 4, most: Infinity, inFlight: Infinity } as const;
/** How the warm-ups spend their frames now: in the start's large slices while the page is starting, small after. */
const slice = (): { budgetMs: number; first: number; most: number; inFlight: number } => (isStarting() ? START : SPREAD);

/** Meshes `meshes` from `at` to `end` shown, each with the meshes it hangs under (a mesh child of a mesh, the wave
 * sign's face on its plate: with its parent hidden by the batch's boundary between them, it was never drawn in the
 * warm-up, and its pipeline was built on the battle's first frame, 82 to 129 ms); `isMesh` the meshes' set. */
function showBatch(meshes: readonly THREE.Object3D[], at: number, end: number, isMesh: ReadonlySet<THREE.Object3D>): void {
  for (let k = at; k < end; k++) {
    for (let q: THREE.Object3D | null = meshes[k]!; q; q = q.parent) if (q === meshes[k] || isMesh.has(q)) q.visible = true;
  }
}

/** What a warm-up's draw may hand back: the wait for the pipelines it asked for (made by the GPU's compiler meanwhile). */
export interface Sent { wait: Promise<unknown> }

/** Keeps `wait` among the slices whose pipelines are still being made, waiting for the oldest while more than
 * SPREAD.inFlight are (each slice waited for in turn, the warm-ups were the GPU's compiles one after another: some
 * 10 s of the table's lay-in at a laptop rung, its batches held to a few meshes by the wait counted in their time). */
async function keepInFlight(pending: Promise<unknown>[], wait: Promise<unknown> | undefined): Promise<void> {
  if (wait) pending.push(wait);
  while (pending.length > slice().inFlight) await pending.shift();
}

/** Builds every shader of `scene` behind whatever the page shows (the one-page plan, 2026-11-27: the sand table stays
 * at full frame rate while the battle's world is prepared): the same showing as warmUp, but each frame only a batch of
 * the meshes not yet drawn is shown and drawn with `draw` (off the screen: the caller's render target), so the shader
 * building a draw causes (three's node building, on the main thread) is spread over frames, SPREAD.budgetMs at most of
 * each, the batch sized from the last one's time. The draw is the real chain (the shadow pass, the post chain's
 * targets), so what it builds is what the battle uses. Stopped by `signal` (the scene put back as it was). */
export async function warmInSlices(scene: THREE.Scene, draw: () => Promise<void | Sent>, signal?: AbortSignal, onProgress?: (share: number) => void, options: { overDraw?: boolean } = {}): Promise<{ frames: number; meshes: number }> {
  const undo: (() => void)[] = [], meshes: THREE.Object3D[] = [];
  scene.traverse(o => {
    if ((o as THREE.Light).isLight) return;
    if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); }
    if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    // (A mesh drawn 0 times, instanced or not (the units' highlights wait at 0 until a battle shows them): once, so
    // its pipeline is made now; left at 0 the table's first frame with the world built 13 of them at once.)
    const inst = o as THREE.Mesh & { count?: number };
    if (inst.count === 0) { inst.count = 1; undo.push(() => { inst.count = 0; }); }
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) meshes.push(o);
  });
  // (Every mesh hidden but the batch drawn: the batch's ancestors stay shown, as the traversal left them.)
  for (const m of meshes) m.visible = false;
  const isMesh = new Set(meshes);
  let at = 0, batch: number = slice().first, frames = 0, base = 0;
  const pending: Promise<unknown>[] = [];
  // (`overDraw`: what `draw` costs with nothing of `scene` shown (the sand table's whole chain round its world pass),
  // measured first and left out of each slice's budget: counted in, it held every slice to a few meshes, 1,034 slices
  // and 33 s to lay a world on the table.)
  if (options.overDraw) { await nextFrame(); const t = performance.now(); const sent = await draw(); base = performance.now() - t; await sent?.wait; }
  try {
    while (at < meshes.length) {
      signal?.throwIfAborted();
      await nextFrame();
      const end = Math.min(meshes.length, at + batch);
      showBatch(meshes, at, end, isMesh);
      const t = performance.now();
      const sent = await draw();
      const ms = Math.max(0, performance.now() - t - base);
      for (const m of meshes) m.visible = false;
      await keepInFlight(pending, sent?.wait);
      at = end;
      frames++;
      onProgress?.(at / meshes.length);
      // (The next batch sized to the budget from this one's time a mesh; doubled at most, never under one.)
      batch = Math.max(1, Math.min(slice().most, batch * 2, Math.floor((slice().budgetMs / Math.max(0.05, ms)) * batch)));
    }
    await Promise.all(pending);
    // (No last draw with all shown: every mesh has been drawn in its batch, and one draw of all of it was one frame of
    // seconds, its every buffer sent at once.)
  } finally {
    for (const m of meshes) m.visible = true;
    for (const u of undo.reverse()) u();
  }
  return { frames, meshes: meshes.length };
}

/** Builds `scene`'s shaders a slice a frame as warmInSlices does, while another pass shows the very same scene (the
 * sand table's model after its lamp is lit, the one-page plan's rest of the warm-up): each slice put on and taken off
 * again inside one task, `around.enter()` first (the scene set as the warm wants it) and `around.leave()` last, so no
 * frame of the page ever sees the scene shown in part. `draw` sends the slice's draw and returns what it waits for (the
 * pipelines), waited for after the scene is put back. `overDraw`: what `draw` costs with nothing of `scene` shown (the
 * battle's whole post chain round its world pass, warmShown in the battle: lookView.ts warmLive) measured first and left
 * out of each slice's budget, as warmInSlices does (counted in, every slice held to one mesh: 269 s to build preset 5's
 * shaders from the full look on the laptop). `only`: just the meshes under it built (every other mesh hidden for the
 * slice), as the battle draws them. */
export async function warmShown(scene: THREE.Scene, draw: () => Promise<unknown>, signal: AbortSignal, around: { enter(): void; leave(): void }, options: { overDraw?: boolean; only?: THREE.Object3D } = {}): Promise<{ frames: number; meshes: number; longestMs: number }> {
  let at = 0, batch: number = slice().first, frames = 0, total = 0, drawMs = 0, longest = 0, base = options.overDraw ? -1 : 0;
  const pending: Promise<unknown>[] = [];
  while (total === 0 || at < total) {
    signal.throwIfAborted();
    await nextFrame();
    signal.throwIfAborted();
    const t = performance.now();
    around.enter();
    const objects: THREE.Object3D[] = [], meshes: THREE.Object3D[] = [], others: THREE.Object3D[] = [], under = new Set<THREE.Object3D>();
    options.only?.traverse(o => { under.add(o); });
    scene.traverse(o => { if (!(o as THREE.Light).isLight) objects.push(o); if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) (!options.only || under.has(o) ? meshes : others).push(o); });
    const was = objects.map(o => ({ o, visible: o.visible, culled: o.frustumCulled, count: (o as { count?: number }).count }));
    let wait: Promise<unknown>;
    try {
      total = meshes.length;
      // (The first slice of an `overDraw` warm-up shows nothing: its draw's time is the base.)
      const end = base < 0 ? at : Math.min(total, at + batch);
      for (const o of objects) { o.visible = true; o.frustumCulled = false; const inst = o as { count?: number }; if (inst.count === 0) inst.count = 1; }
      for (const m of meshes) m.visible = false;
      for (const m of others) m.visible = false;
      showBatch(meshes, at, end, new Set(meshes));
      const d = performance.now();
      wait = draw();
      drawMs = performance.now() - d;
      if (base < 0) { base = drawMs; drawMs = -1; } else { drawMs = Math.max(0, drawMs - base); at = end; }
    } finally {
      for (const w of was) { w.o.visible = w.visible; w.o.frustumCulled = w.culled; if (w.count !== undefined) (w.o as { count?: number }).count = w.count; }
      around.leave();
    }
    // (The batch sized by the draw's time alone: the scene's setting and putting back cost the same whatever its size.)
    longest = Math.max(longest, performance.now() - t);
    frames++;
    await keepInFlight(pending, wait);
    if (drawMs >= 0) batch = Math.max(1, Math.min(slice().most, batch * 2, Math.floor((slice().budgetMs / Math.max(0.05, drawMs)) * batch)));
    if (total === 0) break;
  }
  await Promise.all(pending);
  return { frames, meshes: total, longestMs: Math.round(longest) };
}

/** Uploads every texture `scene`'s materials hold, one after another, a frame given back once the slice's budget is spent
 * (renderer.initTexture: a texture's first upload done here, not inside the first draw that uses it, where all of a
 * world's came at once: seconds of writeTexture in one frame behind the sand table). Stopped by `signal`. */
export async function uploadInSlices(renderer: THREE.WebGPURenderer, scene: THREE.Scene, signal?: AbortSignal, extra: readonly THREE.Object3D[] = []): Promise<{ textures: number; frames: number; longestMs: number }> {
  const all = [...texturesInScene(scene), ...extra.flatMap(o => texturesInScene(o))];
  let sliceAt = performance.now(), frames = 0, longest = 0;
  for (const t of all) {
    signal?.throwIfAborted();
    const at = performance.now();
    renderer.initTexture(t);
    longest = Math.max(longest, performance.now() - at);
    if (performance.now() - sliceAt >= slice().budgetMs) { await nextFrame(); frames++; sliceAt = performance.now(); }
  }
  return { textures: all.length, frames, longestMs: Math.round(longest) };
}

/** The geometry buffers at least this large sent ahead (bytes): three makes a buffer and copies its numbers in on its
 * first draw, about 4 to 6 ms for each of the woods' 15 to 20 MB, a dozen of them in one batch of the warm-up. */
const SENT_AHEAD_BYTES = 1 << 20;

/** The large geometry buffers of the meshes under `roots` (their index and their attributes, SENT_AHEAD_BYTES or more;
 * not an instanced mesh's own instances, which storageInstances.ts may make storage) sent to the GPU a few a frame,
 * each within the slice's budget (in the strike video game; the world's warm-up batch of 225 to 330 ms on the chooser,
 * 2026-12-09): the warm-up's first draw of each finds it made, as before, but no frame makes many at once. */
export async function attributesInSlices(renderer: THREE.WebGPURenderer, roots: readonly THREE.Object3D[], signal?: AbortSignal): Promise<{ sent: number; frames: number; longestMs: number }> {
  const seen = new Set<unknown>(), all: [THREE.BufferAttribute | THREE.InterleavedBufferAttribute, boolean][] = [];
  const add = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined, isIndex: boolean) => {
    if (!a || seen.has(a) || (a as unknown as { isStorageBufferAttribute?: boolean }).isStorageBufferAttribute) return;
    seen.add(a);
    const bytes = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.array.byteLength : (a as THREE.BufferAttribute).array.byteLength;
    if (bytes >= SENT_AHEAD_BYTES) all.push([a, isIndex]);
  };
  for (const root of roots) root.traverse(o => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g || !(o as THREE.Mesh).isMesh) return;
    add(g.index, true);
    for (const a of Object.values(g.attributes)) add(a, false);
  });
  let sliceAt = performance.now(), frames = 0, longest = 0;
  for (const [a, isIndex] of all) {
    signal?.throwIfAborted();
    const at = performance.now();
    sendAttribute(renderer, a, isIndex);
    longest = Math.max(longest, performance.now() - at);
    if (performance.now() - sliceAt >= slice().budgetMs) { await nextFrame(); frames++; sliceAt = performance.now(); }
  }
  return { sent: all.length, frames, longestMs: Math.round(longest) };
}
