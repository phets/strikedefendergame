/**
 * A picked-target weapon's bullseyes drawn in the 3D world (a video game): while the player picks targets with a
 * weapon that takes one chosen unit (src/rules/refusal.ts picksVehicle), every enemy unit it can pick now
 * (pickableVehicles) carries a bullseye painted flat on the ground under it, following it as it drives; the player
 * aims at the bullseyes. No forecast: the weapon locks the unit, so nothing is drawn where the unit will be. The
 * bullseye is a column ghost's (src/ui/columnMarks.ts): a border in its threat's colour (armour red, AAA amber, SAM
 * violet), white, a dark ring, white, a centre in the border's colour, a white dot. The units already picked keep their
 * bullseyes under the target ring the order draws round them (src/ui/orderView.ts).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import { bullseye, bullseyePx, bullseyeRgb, type ColumnInks } from './columnMarks';

/** A unit the weapon can pick: where it is now (m) and its kind of threat to the aircraft (none for armour). */
export interface PickUnit { at: XY; kind: 'gun' | 'missile' | null }

/** What the bullseyes need of the view. */
interface PickContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** A bullseye under each of `units` added to `layer` for this frame, a ghost's width on the screen, at full strength;
 * none for a unit off the screen. */
export function mountPickMarks(layer: MarkLayer, c: PickContext, units: readonly PickUnit[], inks: ColumnInks): void {
  const px = bullseyePx(c.view().h);
  for (const u of units) {
    const at = { x: u.at.x, y: u.at.y, z: c.heightAt(u.at.x, u.at.y) };
    if (!c.project(at).isVisible) continue;
    bullseye(layer, c, u.at, (px / 2) * c.metresPerPx(at), bullseyeRgb(u.kind, inks), 1);
  }
}
