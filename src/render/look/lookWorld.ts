/**
 * A place's world built behind the sand table (a video game; the one-page plan of 2026-11-27, part B, Rendering's
 * half): the look's view of the place (its ground, woods, village, the battle's layers) made on the page's renderer
 * with nothing drawn on the canvas, every shader the battle's first minute draws built off the screen a slice a frame
 * (src/render/look/warmUp.ts warmInSlices), then kept for its place: every mission on it is drawn on this one view, the
 * battle's layers starting again with each battle's clock (their restart guards).
 *
 * The world build itself (the ground's, the trees' and the houses' work spread over frames) is the Architect's half,
 * in src/render/look/lookScene.ts; this file is the view's side of the contract (src/game/stage.ts PrepareWorld).
 *
 * @module
 */
import type { Gpu } from '../../game/gpu';
import { loadArea } from '../../game/loadArea';
import type { Place, World } from '../../game/stage';
import type { PositionPose } from '../view';
import { createLookView } from './lookView';

/** A world with its view: the view taken by the battle drawn on it (src/game/app.ts runBattle). */
export interface LookWorld extends World {
  /** The view built for the place (settles with `ready`). */
  readonly view: Promise<Awaited<ReturnType<typeof createLookView>>>;
}

/** Builds `place`'s world on `gpu` behind the page's screen, stopped by `signal`; `positions`, the positions the
 * missions on the place hold (their posts built and their shaders warmed with the rest, not at the battle's start). */
export function prepareLookWorld(gpu: Gpu, place: Place, signal: AbortSignal, positions: readonly PositionPose[] = []): LookWorld {
  let built: Awaited<ReturnType<typeof createLookView>> | null = null, isDone = false, isFreed = false, share = 0;
  const stop = new AbortController();
  const both = AbortSignal.any([signal, stop.signal]);
  const view = (async () => {
    const area = await loadArea(place.area);
    both.throwIfAborted();
    const v = await createLookView(area, gpu.canvas, { renderer: gpu.renderer, place, positions, behind: true, signal: both, onProgress: f => { share = Math.max(share, f); } });
    // (Freed while its last step ran: let it go now.)
    if (isFreed) { v.dispose(); throw new DOMException('the world was freed', 'AbortError'); }
    built = v;
    isDone = true;
    return v;
  })();
  // (A world stopped before it was built settles its promise rejected; nobody need catch it but the one who waits.)
  view.catch(() => undefined);
  return {
    place,
    view,
    ready: view.then(() => undefined),
    isReady: () => isDone,
    progress: () => (isDone ? 1 : share),
    dispose() {
      if (isFreed) return;
      isFreed = true;
      stop.abort();
      built?.dispose();
      built = null;
    },
  };
}
