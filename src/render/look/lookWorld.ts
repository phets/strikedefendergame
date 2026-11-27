/**
 * The look's world prepared behind the sand table (a video game; the one-page plan, src/game/stage.ts, part B1): a
 * place's look scene (its ground, trees, far ground, village and hedges: lookScene.ts) built on the page's renderer in
 * the slices of src/game/worldBuild.ts, so the table's every frame stays within its budget; stopped and freed when the
 * pick moves to another place. The battle's view takes it as built (lookView.ts, `scene`) and leaves it to the world,
 * which frees it when its place is let go.
 *
 * @module
 */
import type { Gpu } from '../../game/gpu';
import type { Place, World } from '../../game/stage';
import { worldOf } from '../../game/worldBuild';
import { ktx2Loader } from './ktx2';
import { lookScene, type LookScene, type PatchStep } from './lookScene';

/** What the game's look view builds (lookView.ts makes the same scene when it is given none). */
export const GAME_LOOK: Omit<PatchStep, 'place' | 'stage' | 'step'> = { fields: true, edges: true, day: true, area: true, near: true, houses: true, far: true };

/** A place's look world: the stage's World, and its scene once built. */
export interface LookWorld extends World {
  /** The scene built (after `ready` has settled; it throws before). */
  scene(): LookScene;
}

/** Builds `place`'s look scene on `gpu` in slices of the frame, stopped by `signal` (src/game/stage.ts PrepareWorld). */
export function prepareLookWorld(gpu: Gpu, place: Place, signal: AbortSignal): LookWorld {
  ktx2Loader(gpu.renderer);
  const w = worldOf<{ scene: LookScene }>(place, {
    scene: { weight: 1, build: slicer => lookScene(gpu.renderer, { ...GAME_LOOK, place, step: slicer.step }), dispose: s => s.dispose() },
  }, signal);
  return Object.assign(w, {
    scene() {
      const s = w.parts().scene;
      if (!s) throw new Error(`the world of ${place.area}/${place.patch} is not built yet`);
      return s;
    },
  });
}
