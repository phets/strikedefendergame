/**
 * The one typed place where the chapter screen (a video game's map room of sand tables, tableScreen.ts) reaches into
 * three.js's renderer past its public face: its pipelines made in the background, its node frame moved on, the GPU's
 * queue waited for. A three.js upgrade that moves these changes this file only.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** The renderer's private parts read here (three r186's `Renderer`, its WebGPU backend). */
interface Internals {
  _pipelines: { updateForRender(r: unknown): void; getForRender(r: unknown, made: Promise<unknown>[] | null): void };
  _nodes: { nodeFrame: { frameId: number } };
  backend: { device: { queue: { onSubmittedWorkDone(): Promise<void> } } };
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

/** Moves three's node frame on: a pass draws once a node frame, so a draw of its own (a warm-up's) after the frame's
 * is not skipped as already drawn. */
export function nextNodeFrame(renderer: THREE.Renderer): void {
  internalsOf(renderer)._nodes.nodeFrame.frameId++;
}

/** Settles once the GPU has finished every piece of work sent to it so far. */
export function gpuIdle(renderer: THREE.Renderer): Promise<void> {
  return internalsOf(renderer).backend.device.queue.onSubmittedWorkDone();
}
