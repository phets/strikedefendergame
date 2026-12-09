/**
 * What the unit shelf draws into its picture this frame (a video game): nothing, its rings alone, or the whole shelf.
 * A ring filling (a unit away or reloading) changes its fill's uniform only: the rings' own pass draws them over the
 * picture as it was (shelfScene.ts drawRings), and the whole shelf, its lamp's 2048 shadow map with it, is drawn again
 * only for a real change on it.
 *
 * @module
 */
import type { Slot } from './slotShow';

/** The frame's state for the shelf's draw: its picture stale (sized again, a model built, a tag printed), something on
 * it moving, the measures' hold, an effect shown (smoke drifts only as the shelf is drawn), the stands' keys and fills
 * now and as last drawn. */
interface ShelfFrame {
  isStale: boolean; isMoving: boolean; isHeld: boolean; isFxShown: boolean; key: string; shown: string; fills: string; shownFills: string;
}

/** The shelf's draw for frame `f`: the whole shelf for a change of a stand's look, a motion, a stale picture or the
 * measures' hold; the rings alone when only a fill moved (the whole shelf under an effect, which drifts as it is drawn). */
export function shelfDrawOf(f: ShelfFrame): 'full' | 'rings' | 'none' {
  if (f.isStale || f.isMoving || f.isHeld || f.key !== f.shown) return 'full';
  if (f.fills === f.shownFills) return 'none';
  return f.isFxShown ? 'full' : 'rings';
}

/** Whether any of `slots` shows an effect: smoke, a trail, an engine's glow, a gun's flash or dust. */
export function isFxShownOf(slots: readonly Slot[]): boolean {
  return slots.some(s => s.smoke.some(t => t.visible) || s.trail.visible || s.glow.some(g => g.visible) || s.fire.core.visible || s.fire.glow.visible || s.fire.rings.some(r => r.visible));
}

/** The shelf's draws counted, whole and rings alone, and the last one's kind (the measures', tools/shelfRedraw.mjs). */
export const SHELF_DRAWS = { full: 0, rings: 0, last: 'none' as 'full' | 'rings' | 'none' };
