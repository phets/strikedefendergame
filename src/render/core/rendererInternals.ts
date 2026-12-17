/**
 * The one typed place where the video game reaches into three.js's renderer past its public face (the chapter screen,
 * src/ui/table/tableScreen.ts, and the battle's view, lookView.ts): its pipelines made in the background and kept once
 * made, its node frame moved on, the GPU's queue waited for, its scene walk passing over what draws nothing. A three.js upgrade that moves these changes this file
 * only.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { followCpuCut } from './cpuCut';

/** The renderer's private parts read here (three r187's `Renderer`, its WebGPU backend). */
interface Internals {
  _pipelines: {
    updateForRender(r: unknown): void; getForRender(r: unknown, made: Promise<unknown>[] | null): void;
    isReady(r: { object: THREE.Object3D; pipeline?: object }): boolean;
    _releasePipeline(p: unknown): void; _releaseProgram(p: unknown): void;
  };
  _nodes: { nodeFrame: { frameId: number } };
  _attributes: { update(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, type: number): void };
  backend: { device?: { queue: { onSubmittedWorkDone(): Promise<void> } }; get(o: object): { error?: boolean } };
  /** The scene walk (r187: the drawing pipeline's `project`, recursing through `this.project`; r186's `_projectObject`). */
  drawingPipeline: { project(object: THREE.Object3D, camera: unknown, groupOrder: unknown, renderList: unknown, clippingContext: unknown): void };
}

/** `renderer`'s private parts. */
const internalsOf = (renderer: THREE.Renderer) => renderer as unknown as Internals;

/** Runs `draw` with every pipeline it needs made by the GPU's own compiler in the background, each one's promise
 * pushed into `made` (three's async hook, as the look's warm-up does), never built inside the draw; the renderer's own
 * way put back afterwards, even when `draw` throws. Returns what `draw` returns. */
export function collectingPipelines<T>(renderer: THREE.Renderer, made: Promise<unknown>[], draw: () => T): T {
  const pipes = internalsOf(renderer)._pipelines, own = pipes.updateForRender;
  pipes.updateForRender = r => pipes.getForRender(r, made);
  try { return draw(); } finally { pipes.updateForRender = own; }
}

/** Runs `draw` noting every object whose draw three passes over because its pipeline is not made yet (r187's
 * `isReady` false: a pipeline asked of the GPU's compiler in the background, `collectingPipelines`, and not back) in
 * `skipped`; one whose pipeline failed to build is not noted (it will never be made: three reports it); three's own
 * check put back afterwards, even when `draw` throws. Returns what `draw` returns. */
export function notingUnready<T>(renderer: THREE.Renderer, skipped: { add(o: THREE.Object3D): unknown }, draw: () => T): T {
  const inner = internalsOf(renderer), pipes = inner._pipelines, own = pipes.isReady;
  pipes.isReady = function (this: unknown, r) {
    const ok = own.call(this, r);
    if (!ok && !(r.pipeline && inner.backend.get(r.pipeline).error)) skipped.add(r.object);
    return ok;
  };
  try { return draw(); } finally { pipes.isReady = own; }
}

/** three's kinds of GPU buffer for an attribute (r186 `AttributeType`): a vertex buffer, an index buffer. */
const VERTEX = 1, INDEX = 2;

/** `attribute` sent to the GPU now, made as its first draw would make it (a vertex buffer, or with `isIndex` an index
 * buffer), so that draw only finds it made; once made, nothing (three's own check). */
export function sendAttribute(renderer: THREE.Renderer, attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, isIndex: boolean): void {
  internalsOf(renderer)._attributes.update(attribute, isIndex ? INDEX : VERTEX);
}

/** Moves three's node frame on: a pass draws once a node frame, so a draw of its own (a warm-up's) after the frame's
 * is not skipped as already drawn. */
export function nextNodeFrame(renderer: THREE.Renderer): void {
  internalsOf(renderer)._nodes.nodeFrame.frameId++;
}

/** Settles once the GPU has finished every piece of work sent to it so far (at once while the backend has no device
 * yet). */
export async function gpuIdle(renderer: THREE.Renderer): Promise<void> {
  await internalsOf(renderer).backend.device?.queue.onSubmittedWorkDone();
}

/** Keeps every pipeline and shader program `renderer` makes: three releases one as soon as no object uses it, so a
 * warmed-up rung put back would drop all it built and build it again at its next use (a few hundred small GPU
 * objects kept). */
export function keepPipelines(renderer: THREE.Renderer): void {
  const pipes = internalsOf(renderer)._pipelines;
  pipes._releasePipeline = () => {};
  pipes._releaseProgram = () => {};
}

/** Whether `skipEmptyInstances`' walk passes over the empty instanced meshes (the measures' switch, C2: off draws them
 * as three does). */
let isSkippingEmpty = true;

/** The measures' switch for `skipEmptyInstances` (tools/drawCensus.mjs's same-tick comparison). Never play. */
export function setSkipEmpty(on: boolean): void {
  isSkippingEmpty = on;
}

/** `renderer`'s scene walk passes over an instanced mesh with no instances (in the strike video game; C2 of the
 * graphics plan, 2026-12-07): three r186 lists it, and every pass (the world's and each shadow cascade's) does a draw's
 * whole work on it (its pipeline, bindings and uniforms) before the backend finds nothing to draw. The pools sized for
 * the most (the vehicles' parts at each level and their outlines through cover, the trees' stands, the debris, smoke,
 * blasts and marks) were half the DAM wave's draws, empty. One with children is walked as three does. */
export function skipEmptyInstances(renderer: THREE.Renderer): void {
  // (r187 walks the scene in its drawing pipeline's `project`: the walk r186 did in `_projectObject`, which this wrapped
  // until the upgrade, when it was left wrapping a method nothing called and every empty pool was drawn again.)
  const own = internalsOf(renderer).drawingPipeline, project = own.project;
  const isEmpty = (object: THREE.Object3D) => { const inst = object as THREE.InstancedMesh; return isSkippingEmpty && inst.isInstancedMesh && inst.count === 0 && inst.children.length === 0; };
  // (Its arguments named, not gathered and spread: a rest list is an array made for every object in every pass, the
  // wrapper's own 0.44 ms a frame at the full look in the DAM wave, 1.6 to 1.8 on the owner's laptop; C3. The gathered
  // one only for the measures' switch, cpuCut.ts.)
  const named: Internals['drawingPipeline']['project'] = function (this: unknown, object, camera, groupOrder, renderList, clippingContext) {
    if (!isEmpty(object)) project.call(this, object, camera, groupOrder, renderList, clippingContext);
  };
  const gathered = function (this: unknown, object: THREE.Object3D, ...rest: unknown[]) {
    if (!isEmpty(object)) (project as (...a: unknown[]) => void).call(this, object, ...rest);
  } as Internals['drawingPipeline']['project'];
  followCpuCut(on => { own.project = on ? named : gathered; });
}

/** The state of one step of three's compileAsync (r187): whether the step set its own target, and so sets one back. */
interface PrecompileStep { useFrameBufferTarget?: boolean }
/** The renderer's precompile steps (r187 `Renderer._beginPreCompile` / `_finishPreCompile`). */
interface PrecompileInternals {
  _precompilationState: PrecompileStep | null;
  _beginPreCompile(state: PrecompileStep): void;
  _finishPreCompile(): void;
}

/** What a compile's steps put back: the page's target, while a caller holds another set only to start a compile. */
interface PrecompileTargets {
  /** `start` run with the page's own target `page` given as the one each step begun meanwhile puts back (a caller that
   * set a target only so the compile reads it: serialCompile.ts). */
  starting<T>(page: THREE.RenderTarget | null, start: () => T): T;
}

/** `renderer`'s compileAsync steps made to leave the render target as the page had it. r187 compiles each queued object
 * with the frame buffer's way on (`useFrameBufferTarget`), its target set as it begins and the target the compile
 * started with set as it ends: a compile asked for with an off-screen target set (the ground's bake, groundBake.ts) put
 * that target back after every object, between the page's frames, and the frames drew into it, the canvas left blank
 * (smoke:owner's chapter screen, 2026-12-11). Here a step that set its own target puts back the one it found; one begun
 * while its compile is being started (its first object begins there, before the compile's first wait), the page's. */
export function precompileKeepsTarget(renderer: THREE.Renderer): PrecompileTargets {
  const r = renderer as unknown as PrecompileInternals;
  let page: { target: THREE.RenderTarget | null } | null = null;
  const targets: PrecompileTargets = {
    starting(target, start) { const was = page; page = { target }; try { return start(); } finally { page = was; } },
  };
  // (A renderer without them, a test's stand-in or a later three that moved them: left as it is.)
  if (typeof r._beginPreCompile !== 'function' || typeof r._finishPreCompile !== 'function') return targets;
  const begin = r._beginPreCompile.bind(r), finish = r._finishPreCompile.bind(r);
  const found = new WeakMap<PrecompileStep, THREE.RenderTarget | null>();
  r._beginPreCompile = state => { found.set(state, page ? page.target : renderer.getRenderTarget()); begin(state); };
  r._finishPreCompile = () => {
    const state = r._precompilationState;
    finish();
    if (state?.useFrameBufferTarget === true && found.has(state)) renderer.setRenderTarget(found.get(state)!);
  };
  return targets;
}
