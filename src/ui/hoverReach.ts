/**
 * A hovering aircraft's reach drawn on the ground (in the strike video game; Gameplay's rules-must-show audit, row 13):
 * while the picked aircraft hovers (a COBRA after its call, src/rules/order.ts hoverOf), its next call takes a vehicle
 * without a new pass only within HOVER_REACH stand-offs of where it hovers; past that it leaves the hover and flies
 * round again. The ring is that reach, round the hover point, dashed in our side's colour, a line of the projector's light: a call inside it is
 * answered at once, one outside costs a new pass.
 *
 * @module
 */
import { HOVER_REACH, hoverOf } from '../rules/order';
import type { AssetSpec, WeaponSpec } from '../rules/spec';
import type { Battle } from '../rules/state';
import { flightAt } from '../rules/air';
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { thrown } from './thrownKit';

/** The ring's look: how many dashes round it and the share of each that is lit (dashes of the ring itself, in metres:
 * a dash counted in px along so long a line came out ragged), its core's width, px, and its strength. */
const RING = { dashes: 72, lit: 0.6, width: 3.2, alpha: 0.9 } as const;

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
  if (reach) hoverRing(layer, reach.at, reach.r, rgb);
}

/** A hover's reach ring round `at`, `r` m, in `rgb`. */
export function hoverRing(layer: MarkLayer, at: Pt, r: number, rgb: string): void {
  const ink = thrown(rgb, RING.alpha, RING.width);
  for (let k = 0; k < RING.dashes; k++) layer.ground.arc(at, r, k / RING.dashes, (k + RING.lit) / RING.dashes, ink);
}
