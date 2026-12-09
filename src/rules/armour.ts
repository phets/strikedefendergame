/**
 * Where a direct hit strikes a vehicle (a video game; the owner, 2026-12-09: "a hit into a vehicle's side or rear
 * counts double"): its front, within `frontDeg` either side of the way it faces, or its side or rear, beyond. A gun's
 * or a guided missile's hit (`WeaponSpec.direct`: the HOG's gun, the VIPER's, the WEASEL's and the COBRA's missiles)
 * into the side or rear does `sideShare` times its damage; into the front, as before. Bombs and shells burst the same
 * all round (flat). Pure: the bullseye's cue (which side each target of a planned call is hit on) reads the same
 * functions as the rules.
 *
 * Headings are rad, clockwise from north (src/rules/road.ts placeAlong).
 *
 * @module
 */
import type { Battle, Vehicle } from './state';
import { vehiclePlace } from './vehicles';

/** The rule's numbers (src/balance.json `armour`): the front arc's half-width, deg, and the side's share of the damage. */
export interface ArmourSpec { frontDeg: number; sideShare: number }

/** Which armour a hit strikes: the front, or the side (the side or rear). */
type HitSide = 'side' | 'front';

/** The angle `a` brought into (−π, π]. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Which armour a hit coming from bearing `from` (rad: from the vehicle toward where the hit comes from) strikes on a
 * vehicle facing `facing` (rad): its front within `frontDeg` deg either side of its facing, else its side. */
export function hitSideOf(facing: number, from: number, frontDeg = 45): HitSide {
  return Math.abs(wrap(from - facing)) <= (frontDeg * Math.PI) / 180 ? 'front' : 'side';
}

/** The bearing a hit comes from, for one travelling along `travel` (rad: the pass's laid heading, the missile's
 * flight). */
export const comingFrom = (travel: number) => wrap(travel + Math.PI);

/** The side vehicle `v` of battle `s` is struck on by a direct hit travelling along `travel` (rad); null where the rule
 * does not apply: no `armour` in the battle's table, or a vehicle standing with no facing (a nest in its building; a
 * front's tank standing in its line has one, src/rules/front.ts). */
function sideOnVehicle(s: Battle, v: Vehicle, travel: number): HitSide | null {
  const spec = s.cfg.armour;
  if (!spec || (v.at && v.facing === undefined)) return null;
  return hitSideOf(vehiclePlace(s, v).heading, comingFrom(travel), spec.frontDeg);
}

/** The share of a direct hit's damage vehicle `v` takes from one travelling along `travel` (rad): the table's
 * `sideShare` into its side or rear, 1 into its front (or where the rule does not apply). */
export function sideShareOn(s: Battle, v: Vehicle, travel: number): number {
  return sideOnVehicle(s, v, travel) === 'side' ? s.cfg.armour!.sideShare : 1;
}

/** For the bullseye's cue: which side each of `targets` would be struck on by a planned direct call travelling along
 * `travel` (rad; a strafe's laid heading, a missile's line from its launch point to its target), by vehicle id; none
 * for a weapon that is not direct, or where the rule does not apply. */
export function plannedSidesOf(s: Battle, targets: readonly Vehicle[], travel: number, isDirect: boolean): Map<string, HitSide> {
  const out = new Map<string, HitSide>();
  if (!isDirect) return out;
  for (const v of targets) { const side = sideOnVehicle(s, v, travel); if (side) out.set(v.id, side); }
  return out;
}
