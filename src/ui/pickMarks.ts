/**
 * A picked-target weapon's bullseyes drawn in the 3D world (a video game): while the player picks targets with a
 * weapon that takes one chosen unit (src/rules/refusal.ts picksVehicle), every enemy unit it can pick now
 * (pickableVehicles) carries a bullseye painted flat on the ground under it, following it as it drives; the player
 * aims at the bullseyes. No forecast: the weapon locks the unit, so nothing is drawn where the unit will be. The
 * bullseye is a column ghost's (src/ui/columnMarks.ts): a border in its threat's colour (armour red, AAA amber, SAM
 * violet), white, a dark ring, white, a centre in the border's colour, a white dot. The units already picked keep their
 * bullseyes under the target ring the order draws round them (src/ui/orderView.ts). Where the weapon's hit has a
 * side (a missile's: `sides` given), each unit carries the steel plate on its front, and its light where the rules say
 * how the weapon would hit it (src/ui/bullseyePlate.ts).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { HitSide } from './bullseyePlate';
import { bullseye, bullseyePx, bullseyeRgb, type ColumnInks } from './columnMarks';
import { MAP_MPP } from '../render/marks/projector';

/** A unit the weapon can pick: its vehicle's id, where it is now (m), the way it faces (from north, clockwise, rad:
 * the steel plate's place) and its kind of threat to the aircraft (none for armour). */
export interface PickUnit { id: string; at: XY; heading: number; kind: 'gun' | 'missile' | null }

/** What the bullseyes need of the view. */
interface PickContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** A bullseye under each of `units` added to `layer` for this frame, a ghost's width on the screen, at full strength;
 * none for a unit off the screen. With `sides` (the weapon's hit has a side: where it would hit each vehicle it would
 * hit, by id, the rules' answer, src/rules/armour.ts plannedSidesOf), each with its steel plate, lit where `sides` has it. */
export function mountPickMarks(layer: MarkLayer, c: PickContext, units: readonly PickUnit[], inks: ColumnInks, sides?: ReadonlyMap<string, HitSide>): void {
  const px = bullseyePx(c.view().h);
  for (const u of units) {
    const at = { x: u.at.x, y: u.at.y, z: c.heightAt(u.at.x, u.at.y) };
    if (!c.project(at).isVisible) continue;
    const plate = sides ? { facing: u.heading, hit: sides.get(u.id) ?? null, side: inks.side, front: inks.front } : undefined;
    bullseye(layer, c, u.at, (px / 2) * MAP_MPP, bullseyeRgb(u.kind, inks), 1, plate);
  }
}
