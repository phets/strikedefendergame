/**
 * A hovering aircraft's reach drawn on the ground (in the strike video game; Gameplay's rules-must-show audit, row 13):
 * while the picked aircraft hovers (a COBRA after its call, src/rules/order.ts hoverOf), its next call takes a vehicle
 * without a new pass only within HOVER_REACH stand-offs of where it hovers; past that it leaves the hover and flies
 * round again. The ring is that reach, round the hover point, dashed in our side's colour: a call inside it is
 * answered at once, one outside costs a new pass.
 *
 * @module
 */
import { HOVER_REACH, hoverOf } from '../rules/order';
import type { AssetSpec, WeaponSpec } from '../rules/spec';
import type { Battle } from '../rules/state';
import { flightAt } from '../rules/air';
import type { MarkLayer, Pt } from '../render/marks/markLayer';

/** The ring's look: its dash and width, px, its casing, how much it shows under the world (houses, trees), its strength. */
const RING = { dash: [10, 7] as const, width: 2.5, casing: 1.2, under: 0.6, alpha: 0.85 } as const;

/** The reach of asset `a`'s guided weapon `w` round where it hovers now (m, the area's frame), or null when it is not
 * hovering or its weapon is not guided. */
export function hoverReachOf(s: Battle, a: AssetSpec, w: WeaponSpec): { at: Pt; r: number } | null {
  const f = hoverOf(s, a);
  if (!f || !w.guided) return null;
  return { at: flightAt(f, f.releaseAt), r: HOVER_REACH * w.guided.standOff };
}

/** The hover's reach drawn on `layer`'s ground in `rgb` (our side's ink), when asset `a` hovers. */
export function mountHoverReach(layer: MarkLayer, s: Battle, a: AssetSpec, w: WeaponSpec, rgb: string): void {
  const reach = hoverReachOf(s, a, w);
  if (!reach) return;
  layer.ground.arc(reach.at, reach.r, 0, 2 * Math.PI, { rgb, dash: RING.dash, width: RING.width, casing: RING.casing, under: RING.under, alpha: RING.alpha });
}
