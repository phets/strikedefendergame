/**
 * A place's world built behind the sand table (a video game; the one-page plan of 2026-11-27, part B, Rendering's
 * half): the look's view of the place (its ground, woods, village, the battle's layers) made on the page's renderer
 * with nothing drawn on the canvas, every shader the battle's first minute draws built off the screen a slice a frame
 * (src/render/core/warmUp.ts warmInSlices), then kept for its place: every mission on it is drawn on this one view, the
 * battle's layers starting again with each battle's clock (their restart guards).
 *
 * The world build itself (the ground's, the trees' and the houses' work spread over frames) is the Architect's half,
 * in src/render/look/lookScene.ts; this file is the view's side of the contract (src/game/stage.ts PrepareWorld).
 *
 * @module
 */
import { signParts } from '../../ui/waveSign';
import { hasFlag } from '../core/flags';
import type { Gpu } from '../../game/gpu';
import { loadArea } from '../../game/loadArea';
import type { Place, World } from '../../game/stage';
import type { PositionPose } from '../view';
import { loadHitVignette } from '../../ui/hitVignette';
import { loadStopwatch } from '../../ui/stopwatch';
import { sharedShelf, warmShelfDraw } from '../../ui/shelf/shelf';
import balance from '../../balance.json';
import type { AssetSpec } from '../../rules/spec';
import { createLookView } from './lookView';
import { paintSheet } from '../marks/projector';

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
    // The unit shelf (src/ui/shelf/shelf.ts, once per page, every kind of the roster made ready in it): loaded and drawn
    // for the dive, its card through the warm-up, so the dive builds none of it. Started first and waited for only
    // before the warm-up (createLookView's later): its compile waits on the GPU's compiler, 25 s on the 3070 with the
    // page idle, while the world's build works.
    const shelfP = sharedShelf(gpu.renderer, (balance as unknown as { assets: AssetSpec[] }).assets).catch(() => null);
    const area = await loadArea(place.area);
    both.throwIfAborted();
    // The battle's stopwatch (src/ui/stopwatch.ts, loaded once per page) in the view's overlay for its warm-up, so its
    // shaders are built here, in the real chain, not on the battle's first frame (13 pipelines, Rendering measured); taken
    // out again once built: the battle puts it back (its attach), and a world freed must not free the page's watch.
    const watch = hasFlag('nowatch') ? null : await loadStopwatch(gpu.renderer), vignette = await loadHitVignette(gpu.renderer);
    // (So too the next wave's sign, src/ui/waveSign.ts: its world plate and its edge plate, shown for the warm-up.)
    const sign = await signParts();
    sign.root.visible = sign.edge.visible = true;
    // (And the projector's acetate sheet and felt grain painted, once per page (src/render/marks/projector.ts): before
    // the warm-up, so the marks' first draw sends them as painted; painted at the battle's set-up, they took about
    // 170 ms of the main thread in the battle's first frames on the 3070, a 100-180 ms first frame.)
    paintSheet();
    let v: Awaited<ReturnType<typeof createLookView>>;
    try {
      v = await createLookView(area, gpu.canvas, { renderer: gpu.renderer, place, positions, behind: true, signal: both, onProgress: f => { share = Math.max(share, f); }, overlayParts: [...(watch ? [watch.group] : []), sign.edge, vignette.group], propParts: [sign.root], later: shelfP.then(shelf => (shelf ? { overlayParts: [shelf.group], warmDraws: [() => warmShelfDraw(shelf)] } : { overlayParts: [], warmDraws: [] })) });
    } finally {
      watch?.group.removeFromParent();
      (await shelfP)?.group.removeFromParent();
      vignette.group.removeFromParent();
      sign.root.removeFromParent(); sign.edge.removeFromParent(); sign.root.visible = sign.edge.visible = false;
    }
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
