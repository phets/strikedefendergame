/**
 * The units' prediction marks for the call being aimed, drawn in the 3D world (a video game): one symbol, a black
 * felt-tip circle where the unit will be, joined to it by a dashed line (the owner, 2026-12-14; src/ui/columnMarks.ts
 * predictionMark). Two lists use it: a front's units near the call (src/game/aimView.ts lineUnitsNear: each circle
 * where dead reckoning puts it at the impact, src/game/velocities.ts), and, while the player picks targets with a
 * weapon that takes one chosen unit (src/rules/refusal.ts picksVehicle), every unit it can pick now (pickUnitsOf: the
 * circle on the unit, `then` its place now: the weapon locks the unit and the press takes the unit nearest it, so the
 * circle stays where the press must go). The units already picked keep their circles under the target ring the order
 * draws round them (src/ui/orderView.ts). Where the weapon's hit has a side (`sides` given), each circle carries the
 * steel plate on its unit's front, and its light where the rules say how the weapon would hit it
 * (src/ui/bullseyePlate.ts).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { HitSide } from './bullseyePlate';
import { bullseyePx, predictionMark, type ColumnInks } from './columnMarks';

/** A unit marked: its vehicle's id, where it is now and where its circle goes (m), the way it faces (from north,
 * clockwise, rad: the steel plate's place) and its kind of threat to the aircraft (none for armour). */
export interface PickUnit { id: string; at: XY; then: XY; heading: number; kind: 'gun' | 'missile' | null }

/** What the bullseyes need of the view. */
interface PickContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** Each of `units`' prediction mark added to `layer` for this frame, a ghost's width on the screen, at full strength;
 * none for a unit whose circle is off the screen. With `sides` (the weapon's hit has a side: where it would hit each
 * vehicle it would hit, by id, the rules' answer, src/rules/armour.ts plannedSidesOf), each with its steel plate, lit
 * where `sides` has it. */
export function mountPickMarks(layer: MarkLayer, c: PickContext, units: readonly PickUnit[], inks: ColumnInks, sides?: ReadonlyMap<string, HitSide>): void {
  const px = bullseyePx(c.view().h);
  for (const u of units) {
    if (!c.project({ x: u.then.x, y: u.then.y, z: c.heightAt(u.then.x, u.then.y) }).isVisible) continue;
    const plate = sides ? { facing: u.heading, hit: sides.get(u.id) ?? null, side: inks.side, front: inks.front } : undefined;
    predictionMark(layer, c, u.at, u.then, px, 1, plate);
  }
}
