/**
 * Whether the unit shelf draws its picture this frame (a video game): the whole shelf (its lamp's 2048 shadow map with
 * it only when a caster moved: shelf.ts drawShelf) for a real change on it, nothing otherwise. A cooldown's flap
 * (flap.ts) is painted again only as a pip, its wipe's step or its second moves on: a change of its stand's key.
 *
 * @module
 */

/** The frame's state for the shelf's draw: its picture stale (sized again, a model built, a tag printed), something on
 * it moving, the measures' hold, the stands' keys now and as last drawn. */
interface ShelfFrame { isStale: boolean; isMoving: boolean; isHeld: boolean; key: string; shown: string }

/** The shelf's draw for frame `f`: the whole shelf for a change of a stand's look, a motion, a stale picture or the
 * measures' hold; else none. */
export function shelfDrawOf(f: ShelfFrame): 'full' | 'none' {
  return f.isStale || f.isMoving || f.isHeld || f.key !== f.shown ? 'full' : 'none';
}

/** The shelf's whole draws counted, and the last one's kind (the measures', tools/shelfRedraw.mjs). */
export const SHELF_DRAWS = { full: 0, last: 'none' as 'full' | 'none' };
