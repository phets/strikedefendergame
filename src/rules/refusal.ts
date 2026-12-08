/**
 * Whether an order can be given (a video game's rules): the battle lost, an asset down or not ready, the vehicle a
 * guided or point weapon would take, the houses a drop plans its teams into, and why an order would be refused. Split
 * out of the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import type { XY } from './pattern';
import { dropTargets, type Spot } from './ground';
import type { AssetSpec, WeaponSpec } from './spec';
import type { Battle, Vehicle } from './state';
import { isInSmoke } from './smoke';
import { isPickable, nearestVehicle, typeOf, vehiclePlace } from './vehicles';

/** Whether the battle is lost: a position has fallen (any of them). */
export const isLost = (s: Battle): boolean => s.hold <= 0 || s.holds.some(h => h <= 0);

/** Whether an aircraft asset has been shot down (gone for the mission). */
export const isDown = (s: Battle, a: AssetSpec): boolean => !!a.pass && (s.airHp[a.id] ?? 0) <= 0;

/** Whether an asset can be ordered now (with weapon `w`, when given: it must have rounds of it left). */
export const isReady = (s: Battle, a: AssetSpec, w?: WeaponSpec): boolean => !isLost(s) && !isDown(s, a) && s.time >= (s.readyAt[a.id] ?? 0) && (!w || (s.rounds[a.id]?.[w.id] ?? 0) > 0);

/** Whether weapon `w` picks one vehicle (guided, or a point weapon): its call takes a chosen unit, not a place. */
export const picksVehicle = (w: WeaponSpec): boolean => !!w.guided || w.pattern.shape === 'point';

/** The vehicles weapon `w` could pick now: running, of its class (only anti-aircraft for a weapon that takes only
 * those), not under forest (src/rules/cover.ts) and not in smoke (src/rules/smoke.ts); none for a weapon that does not
 * pick a vehicle. */
export const pickableVehicles = (s: Battle, w: WeaponSpec): Vehicle[] => (picksVehicle(w)
  ? s.vehicles.filter(v => v.hp > 0 && v.along >= 0 && (w.guided?.only !== 'aa' || !!typeOf(s.cfg, v).aa) && isPickable(s, v) && !isInSmoke(s, vehiclePlace(s, v)))
  : []);

/** The running vehicle a guided weapon `w` pressed at `at` takes: the nearest it could take (for one that takes only
 * anti-aircraft, the nearest anti-aircraft vehicle), or null when none runs or that one is under forest: then the press
 * is refused and nothing is fired, never handed to another in the open. */
export const guidedTarget = (s: Battle, at: XY, w?: WeaponSpec): Vehicle | null => {
  const v = nearestVehicle(s, at, w?.guided?.only === 'aa' ? q => !!typeOf(s.cfg, q).aa : undefined, true);
  return v && isPickable(s, v) ? v : null;
};

/** The vehicle under forest that refuses weapon `w` pressed at `at` (src/rules/cover.ts): a weapon that picks one
 * vehicle (guided, or a point weapon) takes the one nearest the press, and when that one is covered nothing is fired.
 * Null when the press would be taken, or `w` does not pick. */
export const refusingVehicle = (s: Battle, at: XY, w: WeaponSpec): Vehicle | null => {
  if (!w.guided && w.pattern.shape !== 'point') return null;
  const v = nearestVehicle(s, at, w.guided?.only === 'aa' ? q => !!typeOf(s.cfg, q).aa : undefined, true);
  return v && !isPickable(s, v) ? v : null;
};

/** Why an order is refused (every limiting rule has its cue in the world; no refusal is silent): the mission is lost; the asset is not ready (turning, rearming, inbound) or has no rounds of the weapon; its
 * pick is a vehicle under forest (src/rules/cover.ts); its guided weapon has no running vehicle of its class (the
 * WEASEL takes only anti-aircraft); every one it could take is in smoke (src/rules/smoke.ts); a drop costs more than
 * the money in hand, or a team would find no free roof in its glide. */
export type Refusal = 'lost' | 'notReady' | 'noRounds' | 'covered' | 'noTarget' | 'inSmoke' | 'noMoney' | 'noRoof';

/** Why asset `a`'s weapon `w` pressed at `start` (dragged to `end`) would be refused, with the vehicle it concerns
 * (`at`: the covered or smoked one), or null when orderStrike would take it (one press; orderStrike's own reasons, in
 * its order). The page marks and sounds each (src/game/app.ts). */
export function refusalOf(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY): { why: Refusal; at?: XY } | null {
  if (isLost(s)) return { why: 'lost' };
  if (!isReady(s, a)) return { why: 'notReady' };
  if ((s.rounds[a.id]?.[w.id] ?? 0) <= 0) return { why: 'noRounds' };
  if (w.drop && s.money < w.drop.cost) return { why: 'noMoney' };
  const place = (v: Vehicle) => { const p = vehiclePlace(s, v); return { x: p.x, y: p.y }; };
  const covered = refusingVehicle(s, start, w);
  if (covered) return { why: 'covered', at: place(covered) };
  if (w.drop && dropHouses(s, { ...w, drop: w.drop }, start).some(h => !h)) return { why: 'noRoof' };
  if (w.guided && a.pass && !guidedTarget(s, start, w)) {
    // (None of its class runs, or every one it could take is in smoke: the nearest of those, then.)
    const can = (v: Vehicle) => v.hp > 0 && v.along >= 0 && (w.guided?.only !== 'aa' || !!typeOf(s.cfg, v).aa) && isPickable(s, v);
    const smoked = s.vehicles.filter(can).map(v => ({ v, p: place(v) })).sort((p, q) => Math.hypot(p.p.x - start.x, p.p.y - start.y) - Math.hypot(q.p.x - start.x, q.p.y - start.y))[0];
    return smoked ? { why: 'inSmoke', at: smoked.p } : { why: 'noTarget' };
  }
  return null;
}

/** The houses a drop by weapon `w` pressed at `at` plans its teams into: the free ones nearest the press, one a team
 * (src/rules/ground.ts dropTargets, every team aimed at the press), or null for a team with none in its reach. */
export function dropHouses(s: Battle, w: WeaponSpec & { drop: NonNullable<WeaponSpec['drop']> }, at: XY): (Spot | null)[] {
  const teams = w.pattern.shape === 'point' ? 1 : w.pattern.count;
  return dropTargets(s, s.cfg, Array.from({ length: teams }, () => at), w.drop, w.scatter);
}

/** The presses a call of asset `a`'s weapon `w` takes now (R1): its picks, at most the rounds left; 1 for a weapon
 * that is not guided. The page collects that many presses, then orders them (orderStrike's `more`). */
export const picksOf = (s: Battle, a: AssetSpec, w: WeaponSpec): number => (w.guided ? Math.max(1, Math.min(w.picks ?? 1, s.rounds[a.id]?.[w.id] ?? 0)) : 1);

/** The vehicles a guided call pressed at `presses` takes: the one nearest each press that the weapon can take (two
 * presses near one vehicle take it twice: the player's choice), or null where none runs. */
export const pickedTargets = (s: Battle, w: WeaponSpec, presses: readonly XY[]): (Vehicle | null)[] => presses.map(p => guidedTarget(s, p, w));
