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
const nextFrame = () => new Promise<void>(resolve => { requestAnimationFrame(() => resolve()); setTimeout(resolve, 100); });

/** What of three's renderer the deferred builds reach (r186): its draw of one object, its objects' store, its node
 * manager (its builders, its cache of built states by key) and the state a builder reads as it builds. */
interface Internals {
  _renderObjectDirect(object: unknown, material: unknown, scene: unknown, camera: unknown, lightsNode: unknown, group: unknown, clipping: unknown, passId: unknown): void;
  _objects: { get(object: unknown, material: unknown, scene: unknown, camera: unknown, lightsNode: unknown, context: unknown, clipping: unknown, passId: unknown): RenderObject };
  _currentRenderContext: unknown;
  _nodes: {
    get(o: unknown): { nodeBuilderState?: unknown };
    getForRenderCacheKey(ro: RenderObject): string;
    nodeBuilderCache: Map<string, unknown>;
    _createNodeBuilder(ro: RenderObject, material: unknown): Builder;
    _createNodeBuilderState(b: Builder): unknown;
  };
  shadowMap: { enabled: boolean; type: number };
  [field: string]: unknown;
}
/** A render object, as far as the builds need it: its material and its lights (three's LightsNode, whose list each
 * frame's draw sets anew). */
interface RenderObject { material: unknown; lightsNode: { getLights(): unknown[]; setLights(l: unknown[]): unknown } }
/** A node builder (three's NodeBuilder), as far as its stages are run here. */
interface Builder {
  context: { position?: { isNode?: boolean } };
  flowNodes: Record<string, { build(b: Builder): void }[]>;
  prebuild(): void; setBuildStage(s: string | null): void; setShaderStage(s: string | null): void;
  flowNodeFromShaderStage(stage: string, node: unknown): void; flowNode(node: unknown): void;
  buildCode(): void; buildUpdateNodes(): void;
}

/** The renderer's fields a node builder reads as it builds (its target, its MRT, its context node, the output's target,
 * tone mapping, colour space, precision; and the shadow map's on and type, apart). */
const BUILD_STATE = ['_renderTarget', '_activeCubeFace', '_activeMipmapLevel', '_mrt', '_outputRenderTarget', 'contextNode', 'toneMapping', 'outputColorSpace', 'highPrecision'] as const;
/** A renderer's build state, as BUILD_STATE and its shadow map's. */
interface BuildState { fields: unknown[]; shadow: [boolean, number] }
const stateOf = (r: Internals): BuildState => ({ fields: BUILD_STATE.map(k => r[k]), shadow: [r.shadowMap.enabled, r.shadowMap.type] });
const putState = (r: Internals, s: BuildState) => { BUILD_STATE.forEach((k, i) => { r[k] = s.fields[i]; }); [r.shadowMap.enabled, r.shadowMap.type] = s.shadow; };

/** The objects whose shader nodes are left to build between frames, by the key three keeps the built state under (one
 * build a key): each its builder, made in the draw (the scene's environment and fog as the draw had them), the
 * renderer's state and the lights as the draw had them. */
const queued = new Map<string, { ro: RenderObject; b: Builder; state: BuildState; lights: unknown[] }>();

/** The most times a slice is drawn again for builds it deferred (an object whose build never ends is then drawn as
 * three draws it, at once). */
const DEFER_TRIES = 4;

/** `draw` called with every object whose shader nodes three has not built yet left out of it, its build queued instead
 * (buildsDone: a material's nodes built a stage at a time between frames, not in the draw: the ground's 197 ms, the far
 * villages' 60, each in one frame of the sand table's, 2026-12-01); and how many were. Only `draw`'s own synchronous
 * part is changed (every warm-up's draw sends its passes at once): the page's frames in between draw as three does. */
function drawDeferring<T>(renderer: THREE.WebGPURenderer | undefined, draw: () => T): { out: T; deferred: number } {
  if (!renderer) return { out: draw(), deferred: 0 };
  const r = renderer as unknown as Internals, own = Object.getOwnPropertyDescriptor(r, '_renderObjectDirect');
  let deferred = 0;
  r._renderObjectDirect = function (this: Internals, object, material, scene, camera, lightsNode, group, clipping, passId) {
    const ro = this._objects.get(object, material, scene, camera, lightsNode, this._currentRenderContext, clipping, passId), nodes = this._nodes;
    if (nodes.get(ro).nodeBuilderState === undefined) {
      const key = nodes.getForRenderCacheKey(ro);
      if (!nodes.nodeBuilderCache.has(key)) {
        if (!queued.has(key)) queued.set(key, { ro, b: nodes._createNodeBuilder(ro, ro.material), state: stateOf(this), lights: [...ro.lightsNode.getLights()] });
        deferred++;
        return;
      }
    }
    Object.getPrototypeOf(this)._renderObjectDirect.call(this, object, material, scene, camera, lightsNode, group, clipping, passId);
  };
  try { return { out: draw(), deferred }; } finally {
    if (own) Object.defineProperty(r, '_renderObjectDirect', own); else delete (r as Partial<Internals>)._renderObjectDirect;
  }
}

/** `draw` with `scene`'s matrices worked out once before it and not again inside it: nothing moves in a warm-up's draw,
 * and three worked out every one of the world's again for each pass it drew (the scene's, the shadow map's), up to
 * 60 ms of a slice (2026-12-01). */
function withMatricesKept<T>(scene: THREE.Object3D, draw: () => T): T {
  scene.updateMatrixWorld();
  const auto = scene.matrixWorldAutoUpdate;
  scene.matrixWorldAutoUpdate = false;
  try { return draw(); } finally { scene.matrixWorldAutoUpdate = auto; }
}

/** Node builder `b`'s build (three's NodeBuilder.build) in pieces: each build stage's each shader stage one. */
function* buildPieces(b: Builder): Generator<void, void, void> {
  b.prebuild();
  for (const buildStage of ['setup', 'analyze', 'generate']) {
    b.setBuildStage(buildStage);
    if (b.context.position?.isNode) b.flowNodeFromShaderStage('vertex', b.context.position);
    for (const shaderStage of ['fragment', 'vertex', 'compute']) {
      b.setShaderStage(shaderStage);
      for (const node of b.flowNodes[shaderStage] ?? []) { if (buildStage === 'generate') b.flowNode(node); else node.build(b); }
      yield;
    }
  }
  b.setBuildStage(null);
  b.setShaderStage(null);
  b.buildCode();
  b.buildUpdateNodes();
}

/** The builds drawDeferring queued, done a piece at a time (buildPieces), each with the renderer's state put as its
 * draw had it and put back after, SLICE.budgetMs of a frame at most but a piece at least; each built state kept in
 * three's cache under its key, where the slice's next draw finds it. A build that fails is left to three's own (the
 * next draw builds it at once, and reports it). Stopped by `signal`. */
async function buildsDone(renderer: THREE.WebGPURenderer, signal?: AbortSignal): Promise<void> {
  const r = renderer as unknown as Internals, nodes = r._nodes;
  let from = performance.now();
  for (const [key, { ro, b, state, lights }] of queued) {
    queued.delete(key);
    if (nodes.nodeBuilderCache.has(key)) continue;
    // (Each piece with the renderer's state and the lights put as the draw had them, and put back after: the page's
    // frames in between set their own; built under another's, the shader was not the one its key names: the table's
    // room went dark, 2026-12-01.)
    const inState = <T>(work: () => T): T => {
      const was = stateOf(r), wasLights = ro.lightsNode.getLights();
      putState(r, state);
      ro.lightsNode.setLights(lights);
      try { return work(); } finally { putState(r, was); ro.lightsNode.setLights(wasLights); }
    };
    try {
      const pieces = buildPieces(b);
      while (!inState(() => pieces.next()).done) {
        if (performance.now() - from > SLICE.budgetMs) { await nextFrame(); signal?.throwIfAborted(); from = performance.now(); }
      }
      if (!nodes.nodeBuilderCache.has(key)) nodes.nodeBuilderCache.set(key, nodes._createNodeBuilderState(b));
    } catch (e) {
      // (Stopped: what is left was the world handed back's; else the failed build is three's to make, and report.)
      if (signal?.aborted) { queued.clear(); throw e; }
    }
  }
}

/** The longest the bounds are worked out before the page draws a frame, ms (boundInSlices). */
const BOUND_SLICE_MS = 4;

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
  const pace = async () => { if (performance.now() - from > BOUND_SLICE_MS) { await nextFrame(); signal?.throwIfAborted(); from = performance.now(); } };
  for (const g of geometries) { await pace(); g.computeBoundingSphere(); }
  for (const m of instanced) { await pace(); m.computeBoundingSphere(); }
}

/** How the warm-up behind another screen spends its frames: the CPU it may take of each, ms, and the most meshes it
 * shows in its first batch (the batches then grow or shrink to fit the budget). One first: a mesh whose material is
 * new costs some 20 ms of three's node building, and a first batch of 8 held the sand table's frame 200 to 380 ms
 * (the lead's table hitch, 2026-11-30); from one, the batches double while they fit. 48 meshes at most and two
 * slices' pipelines in the GPU's compiler at once: with the node building moved out of the draws (drawDeferring), the
 * batches doubled to 256 meshes, whose pipelines the GPU made together, frames of 100 to 200 ms with the page idle
 * (2026-12-01). */
export const SLICE = { budgetMs: 6, first: 1, most: 48, inFlight: 2 } as const;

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
 * SLICE.inFlight are (each slice waited for in turn, the warm-ups were the GPU's compiles one after another: some
 * 10 s of the table's lay-in at a laptop rung, its batches held to a few meshes by the wait counted in their time). */
async function keepInFlight(pending: Promise<unknown>[], wait: Promise<unknown> | undefined): Promise<void> {
  if (wait) pending.push(wait);
  while (pending.length > SLICE.inFlight) await pending.shift();
}

/** Builds every shader of `scene` behind whatever the page shows (the one-page plan, 2026-11-27: the sand table stays
 * at full frame rate while the battle's world is prepared): the same showing as warmUp, but each frame only a batch of
 * the meshes not yet drawn is shown and drawn with `draw` (off the screen: the caller's render target), so the shader
 * building a draw causes (three's node building, on the main thread) is spread over frames, SLICE.budgetMs at most of
 * each, the batch sized from the last one's time. The draw is the real chain (the shadow pass, the post chain's
 * targets), so what it builds is what the battle uses. Stopped by `signal` (the scene put back as it was). */
export async function warmInSlices(scene: THREE.Scene, draw: () => Promise<void | Sent>, signal?: AbortSignal, onProgress?: (share: number) => void, options: { overDraw?: boolean; renderer?: THREE.WebGPURenderer } = {}): Promise<{ frames: number; meshes: number; deferred: number }> {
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
  let at = 0, batch: number = SLICE.first, frames = 0, base = 0, deferredAll = 0, tries = 0;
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
      // (A new material's nodes built between frames first (`options.renderer`), the slice drawn again once they are.)
      const { out, deferred } = withMatricesKept(scene, () => drawDeferring(tries < DEFER_TRIES ? options.renderer : undefined, draw));
      const sent = await out;
      const ms = Math.max(0, performance.now() - t - base);
      for (const m of meshes) m.visible = false;
      await keepInFlight(pending, sent?.wait);
      frames++;
      if (deferred && options.renderer) { deferredAll += deferred; tries++; await buildsDone(options.renderer, signal); continue; }
      tries = 0;
      at = end;
      onProgress?.(at / meshes.length);
      // (The next batch sized to the budget from this one's time a mesh; doubled at most, never under one.)
      batch = Math.max(1, Math.min(SLICE.most, batch * 2, Math.floor((SLICE.budgetMs / Math.max(0.05, ms)) * batch)));
    }
    await Promise.all(pending);
    // (No last draw with all shown: every mesh has been drawn in its batch, and one draw of all of it was one frame of
    // seconds, its every buffer sent at once.)
  } finally {
    for (const m of meshes) m.visible = true;
    for (const u of undo.reverse()) u();
  }
  return { frames, meshes: meshes.length, deferred: deferredAll };
}

/** Builds `scene`'s shaders a slice a frame as warmInSlices does, while another pass shows the very same scene (the
 * sand table's model after its lamp is lit, the one-page plan's rest of the warm-up): each slice put on and taken off
 * again inside one task, `around.enter()` first (the scene set as the warm wants it) and `around.leave()` last, so no
 * frame of the page ever sees the scene shown in part. `draw` sends the slice's draw and returns what it waits for (the
 * pipelines), waited for after the scene is put back. */
export async function warmShown(scene: THREE.Scene, draw: () => Promise<unknown>, signal: AbortSignal, around: { enter(): void; leave(): void }, renderer?: THREE.WebGPURenderer): Promise<{ frames: number; meshes: number; longestMs: number; deferred: number }> {
  let at = 0, batch: number = SLICE.first, frames = 0, total = 0, drawMs = 0, longest = 0, deferredAll = 0, tries = 0, deferred = 0;
  const pending: Promise<unknown>[] = [];
  while (total === 0 || at < total) {
    signal.throwIfAborted();
    await nextFrame();
    signal.throwIfAborted();
    const t = performance.now();
    around.enter();
    const objects: THREE.Object3D[] = [], meshes: THREE.Object3D[] = [];
    scene.traverse(o => { if (!(o as THREE.Light).isLight) objects.push(o); if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) meshes.push(o); });
    const was = objects.map(o => ({ o, visible: o.visible, culled: o.frustumCulled, count: (o as { count?: number }).count }));
    let wait: Promise<unknown>;
    try {
      total = meshes.length;
      const end = Math.min(total, at + batch);
      for (const o of objects) { o.visible = true; o.frustumCulled = false; const inst = o as { count?: number }; if (inst.count === 0) inst.count = 1; }
      for (const m of meshes) m.visible = false;
      showBatch(meshes, at, end, new Set(meshes));
      const d = performance.now();
      // (A new material's nodes built between frames first, as warmInSlices does; the slice drawn again once they are.)
      ({ out: wait, deferred } = withMatricesKept(scene, () => drawDeferring(tries < DEFER_TRIES ? renderer : undefined, draw)));
      drawMs = performance.now() - d;
      if (!deferred) at = end;
    } finally {
      for (const w of was) { w.o.visible = w.visible; w.o.frustumCulled = w.culled; if (w.count !== undefined) (w.o as { count?: number }).count = w.count; }
      around.leave();
    }
    // (The batch sized by the draw's time alone: the scene's setting and putting back cost the same whatever its size.)
    longest = Math.max(longest, performance.now() - t);
    frames++;
    await keepInFlight(pending, wait);
    if (deferred && renderer) { deferredAll += deferred; tries++; await buildsDone(renderer, signal); continue; }
    tries = 0;
    batch = Math.max(1, Math.min(SLICE.most, batch * 2, Math.floor((SLICE.budgetMs / Math.max(0.05, drawMs)) * batch)));
    if (total === 0) break;
  }
  await Promise.all(pending);
  return { frames, meshes: total, longestMs: Math.round(longest), deferred: deferredAll };
}

/** Uploads every texture `scene`'s materials hold, one after another, a frame given back once SLICE.budgetMs is spent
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
    if (performance.now() - sliceAt >= SLICE.budgetMs) { await nextFrame(); frames++; sliceAt = performance.now(); }
  }
  return { textures: all.length, frames, longestMs: Math.round(longest) };
}
