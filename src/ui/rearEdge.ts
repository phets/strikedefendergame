/**
 * Our rear edge on a front mission, drawn as the projector's felt-tip ink (in the strike video game; the owner,
 * 2026-12-12: "If the 'rear edge' is what determines the loss condition, then that needs to be drawn on the map using
 * the projector"): a dashed line of our blue ink along the strip's back edge, the mission's line on the acetate. Under
 * a stretch broken through (pushed back onto it with the enemy on it: the hold draining, src/rules/front.ts
 * isBrokenThrough) its dashes are red-orange, the enemy's ink. It draws the rules' state; it decides nothing
 * (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { GEL_OURS_INK, GEL_THEIRS_INK } from '../render/marks/projector';
import { frameOf, leftOf, pointOf } from '../rules/frontFrame';
import { isBrokenThrough } from '../rules/front';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The line's dashes and gaps, m (held on the ground, as a column's dashed arrow's), and its inks' strengths: ours
 * calm, and the enemy's where a stretch is broken through. Its width the one pen (projector.ts PEN_M; the owner,
 * 2026-12-12: "All strokes on the map have the same width"). */
const EDGE = { dash: 26, gap: 16, ours: 0.9, broken: 1 } as const;

/** The blue ink and the red-orange (made once). */
const OURS = { ...thrown(GEL_OURS_INK, EDGE.ours), pen: true }, BROKEN = { ...thrown(GEL_THEIRS_INK, EDGE.broken), pen: true };

/** Battle `s`'s rear edge added to `layer` (nothing in a battle without a front): its dashes left to right, each
 * dash cut where two stretches meet, so each part is in its own stretch's ink. */
export function mountRearEdge(layer: MarkLayer, s: Battle): void {
  const f = s.cfg.front;
  if (!f || !s.front) return;
  const half = frameOf(f).width / 2, at = (across: number): Pt => pointOf(f, 0, across);
  for (let a = -half; a < half; a += EDGE.dash + EDGE.gap) {
    const end = Math.min(half, a + EDGE.dash);
    // (Cut at the stretches' bounds it crosses: one piece a stretch.)
    for (let from = a; from < end - 1e-6;) {
      const k = Math.min(f.stretches - 1, Math.max(0, Math.floor((from - leftOf(f, 0)) / f.width))), to = Math.min(end, leftOf(f, k) + f.width);
      layer.ground.segment(at(from), at(to), isBrokenThrough(s, k) ? BROKEN : OURS);
      from = to;
    }
  }
}
