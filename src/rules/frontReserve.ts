/**
 * The enemy's reserve and the hold it decides (a video game's rules; src/rules/front.ts, "The hold"): a front mission
 * may name the enemy's reserve (`front.reserve`), a finite force. Then the mission is won by holding.
 *
 * - **The park:** the reserve's vehicles stand from the first second in a marshalling area behind the enemy's line,
 *   in ranks, real vehicles of the battle's list (`Vehicle.isParked`): drawn, picked, hurt and paid as any other, and
 *   their anti-aircraft guns fire from where they stand. The line's tanks neither fire at them nor are fired at by
 *   them.
 * - **The feed:** every column the enemy sends is taken from the park: for each vehicle of the wave's mix the first
 *   one of that type still parked and running (the first of any type when none is). They set off one after another
 *   (`hold.out` s apart), drive straight to the nearest place of their wave's road (at `move.join`), and from there
 *   are a column as any. A vehicle knocked out in the park never comes. With nobody left in the park no column is
 *   sent any more: the reserve is finite.
 * - **Spent:** nobody running is left parked, driving out or on a road.
 * - **A stretch stands** while its line is no more than `hold.slack` m behind where it started and is not going back.
 * - **Won:** the reserve is spent and every stretch has stood for `hold.stand` s on end since (the attack is broken:
 *   what the enemy has left in his line pushes nobody back). The loss is every front mission's: the enemy on our
 *   edge until the position's hold runs out. Taking all the ground does not win a hold while the reserve remains.
 * - **In a mission in acts** (the Geisa campaign's mission 4): the reserve feeds every act's columns, so the last
 *   act's endless list ends when the park is empty, and the mission is won as its last act says (the advance), never
 *   by holding.
 *
 * The cue is the park itself, shrinking as the columns leave and as the player strikes it: no number, no sign.
 * No dice. Pure.
 *
 * @module
 */
import { STEP } from './clock';
import type { Route } from './road';
import { placeAlong } from './road';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState } from './front';
import { onStretch, type FrontSpec } from './frontFrame';

/** The enemy's reserve in a mission's front: the middle of its first rank (m, the area's frame), the way it faces
 * (degrees clockwise from north: the ranks stand one behind the other the other way), its vehicles' types in the
 * order they stand (the first rank first, left to right), and how many stand abreast (4 when absent). */
export interface ReservePlan { at: [number, number]; facing: number; mix: string[]; abreast?: number }

/** How many of the reserve stand abreast when the mission does not say. */
const ABREAST = 4;
/** How many times `hold.apart` one rank stands behind the other. */
const RANK = 1.5;

/** The reserve of table `b`'s front in its park at a battle's start, as vehicles for the battle's list (`r0-<n>`:
 * standing `at` their places, of no wave, their road the first route's end as the line's tanks); none without one. */
export function parkReserve(b: Balance, routes: readonly Route[]): Vehicle[] {
  const f = b.front, plan = f?.reserve;
  if (!f || !plan) return [];
  const facing = (plan.facing * Math.PI) / 180, ux = Math.sin(facing), uy = Math.cos(facing), abreast = plan.abreast ?? ABREAST, apart = f.hold.apart;
  return plan.mix.map((type, n) => {
    const back = Math.floor(n / abreast) * apart * RANK, across = ((n % abreast) - (Math.min(abreast, plan.mix.length) - 1) / 2) * apart;
    return { id: `r0-${n}`, type, route: 0, slot: n, along: routes[0]?.length ?? 0, hp: b.types[type]?.hp ?? 100, reloadAt: 0, wave: -1, at: { x: plan.at[0] - ux * back + uy * across, y: plan.at[1] - uy * back - ux * across }, facing, isParked: true as const };
  });
}

/** Whether a running vehicle of the reserve still stands parked in battle `s`. */
export function hasParked(s: Battle): boolean {
  for (const v of s.vehicles) if (v.isParked && v.hp > 0) return true;
  return false;
}

/** Whether battle `s`'s front has a reserve and it is spent: nobody running is left parked, driving out or on a road. */
export function isReserveSpent(s: Battle): boolean {
  if (!s.cfg.front?.reserve) return false;
  for (const v of s.vehicles) if (v.hp > 0 && (v.isParked || (v.wave >= 0 && v.stretch === undefined))) return false;
  return true;
}

/** How far along route `r` its place nearest (x, y) is, m. */
function alongNear(r: Route, x: number, y: number): number {
  let best = 0, least = Infinity;
  for (let k = 1; k < r.pts.length; k++) {
    const a = r.pts[k - 1]!, b = r.pts[k]!, dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a[0] + dx * u - x, a[1] + dy * u - y);
    if (d < least) { least = d; best = r.cum[k - 1]! + (r.cum[k]! - r.cum[k - 1]!) * u; }
  }
  return best;
}

/** The column of wave `s.sent` taken from the park (the module's note) for route `route`: each vehicle of its mix
 * `types` in turn, the next setting off `hold.out` s after the one before. */
export function sendReserve(s: Battle, b: Balance, route: number, types: readonly string[]): void {
  const r = s.routes[route]!, out = b.front!.hold.out;
  let slot = 0;
  for (const type of types) {
    let pick: Vehicle | undefined;
    for (const v of s.vehicles) {
      if (!v.isParked || v.hp <= 0) continue;
      if (v.type === type) { pick = v; break; }
      pick ??= v;
    }
    if (!pick) return;
    delete pick.isParked;
    Object.assign(pick, { wave: s.sent, route, slot, joinAt: alongNear(r, pick.at!.x, pick.at!.y), goAt: s.time + slot * out, isMoving: true });
    slot++;
  }
}

/** The reserve's vehicles on their way out of the park this step: each straight to its place on its road
 * (`Vehicle.joinAt`), at `move.join`; there it is a column's vehicle as any. */
export function driveOut(s: Battle, f: FrontSpec): void {
  const reach = f.move.join * STEP;
  for (const v of s.vehicles) {
    if (v.joinAt === undefined || !v.at || v.hp <= 0 || s.time < (v.goAt ?? 0)) continue;
    const to = placeAlong(s.routes[v.route]!, v.joinAt), dx = to.x - v.at.x, dy = to.y - v.at.y, d = Math.hypot(dx, dy);
    if (d > reach) { v.at.x += (dx / d) * reach; v.at.y += (dy / d) * reach; v.facing = Math.atan2(dx, dy); continue; }
    v.along = v.joinAt;
    for (const k of ['at', 'facing', 'joinAt', 'goAt', 'isMoving'] as const) delete v[k];
  }
}

/** The hold watched this step (the module's note): `stoodAt`, since when the reserve has been spent with every
 * stretch standing; none while it is not, or a stretch does not stand. Nothing in a front without a reserve, nor in
 * a mission in acts (its advance wins). */
export function watchHold(s: Battle, f: FrontSpec, front: FrontState): void {
  if (!f.reserve || s.cfg.front?.acts) return;
  let stands = isReserveSpent(s);
  for (let k = 0; stands && k < f.stretches; k++) stands = front.flow[k]! >= 0 && front.line[k]! >= onStretch(f.ours.at, k) - f.hold.slack;
  if (!stands) delete front.stoodAt;
  else front.stoodAt ??= s.time;
}

/** Whether the hold is won (the module's note): every stretch has stood for `hold.stand` s since the reserve was
 * spent. False in a front without a reserve. */
export function isHoldWon(s: Battle): boolean {
  const f = s.cfg.front, at = s.front?.stoodAt;
  return !!f?.reserve && at !== undefined && s.time - at >= f.hold.stand;
}
