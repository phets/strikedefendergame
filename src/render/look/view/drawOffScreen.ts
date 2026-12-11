/**
 * A frame drawn off the screen to build its pipelines (a video game: the battle view's warm-ups, lookView.ts): into a
 * target of the canvas's size, every pipeline made by the GPU's own compiler in the background (three's async hook,
 * rendererInternals.ts collectingPipelines), the renderer's target put back after.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { collectingPipelines } from '../../core/rendererInternals';

/** A target of `renderer`'s drawing size, to draw a warm-up into (the caller frees it). */
export function offScreenTarget(renderer: THREE.WebGPURenderer): THREE.RenderTarget {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
  target.texture.name = 'offScreen';
  return target;
}

/** `draw` run into `target`, its pipelines' promises pushed into `made`; the renderer's target put back after, even when
 * `draw` throws. Returns what `draw` returns. */
export function drawOffScreen<T>(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget, made: Promise<unknown>[], draw: () => T): T {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try { return collectingPipelines(renderer, made, draw); } finally { renderer.setRenderTarget(was); }
}
