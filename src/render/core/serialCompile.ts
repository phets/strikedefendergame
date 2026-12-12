/**
 * The renderer's compileAsync calls run one after another (in the strike video game; three r187). r187's compileAsync
 * yields to the page partway through (its scheduler) and keeps its state, the target and MRT it compiles for, in one
 * field of the renderer: two compiles under way at once (the ground's bake started with the world's build, the shelf's,
 * the warm-ups) took each other's state, and the one that ended last put back a target the other had set. The
 * page's frames then drew into the ground bake's 2048² target and the canvas stayed blank (smoke:owner's chapter screen,
 * 2026-12-11), and a compile that found no state threw. Queued, each compile starts when the one before has ended,
 * with the target and MRT that were set when it was asked for (as three read them at once before); and its steps
 * leave the target as they found it (rendererInternals.ts precompileKeepsTarget).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { precompileKeepsTarget } from './rendererInternals';

/** `renderer`'s compileAsync queued: each call started after the one before it has settled, with the render target and
 * MRT set as they were at the call. Returns `renderer`. */
export function serialCompile(renderer: THREE.WebGPURenderer): THREE.WebGPURenderer {
  // (And each compile's steps leaving the target as the page had it: rendererInternals.ts.)
  const steps = precompileKeepsTarget(renderer);
  const own = renderer.compileAsync.bind(renderer);
  let last: Promise<unknown> = Promise.resolve();
  renderer.compileAsync = ((...args: Parameters<typeof own>) => {
    const target = renderer.getRenderTarget(), mrt = renderer.getMRT();
    const run = last.then(() => {
      const wasTarget = renderer.getRenderTarget(), wasMrt = renderer.getMRT();
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      // (three reads the target and MRT before its first wait: set only round the call, so the page's own frames meanwhile
      // draw where they mean to.)
      // (Its first object's step begins inside the call, the target set here: that step puts back the page's.)
      try { return steps.starting(wasTarget, () => own(...args)); } finally { renderer.setRenderTarget(wasTarget); renderer.setMRT(wasMrt); }
    });
    last = run.catch(() => undefined);
    return run;
  }) as typeof renderer.compileAsync;
  return renderer;
}
