/**
 * The call being drawn, as the world's marks read it (a video game; src/ui/columnMarks.ts, src/ui/threatSign.ts):
 * whether a point is under it as the rules would hit it, the threat to its pass by kind of shooter, and the units a
 * picked-target weapon can pick.
 *
 * @module
 */
import { comingFrom, hitSideOf, plannedSidesOf } from '../rules/armour';
import { guidedTarget, pickableVehicles } from '../rules/refusal';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import type { Balance, WeaponSpec } from '../rules/spec';
import type { Battle, Vehicle } from '../rules/state';
import { offset, type XY } from '../rules/pattern';
import type { Aim } from '../ui/order';
import type { HitSide } from '../ui/bullseyePlate';
import type { ColumnAim } from '../ui/columnMarks';
import type { Column } from './columns';
import type { PickUnit } from '../ui/pickMarks';
import type { SignThreat } from '../ui/threatSign';

/** The units weapon `w` can pick now (the rules' pickableVehicles), each where it is and its kind of threat, for their
 * circles (src/ui/pickMarks.ts: on the unit, the press takes the unit nearest it); none for a weapon that does not
 * pick a unit. */
export const pickUnitsOf = (s: Battle, b: Balance, w: WeaponSpec): PickUnit[] => pickableVehicles(s, w).map(v => {
  const p = vehiclePlace(s, v), aa = typeOf(b, v).aa, at = { x: p.x, y: p.y };
  return { id: v.id, at, then: at, heading: p.heading, kind: aa ? (aa.kind === 'gun' ? 'gun' : 'missile') : null };
});

/** The enemy's vehicles in a front's line whose circle shows for the call `aim` (not those on a road: their columns'
 * ghosts mark those), each where it is now and where `predicted` puts it at the impact (dead reckoning,
 * src/game/velocities.ts predictedOf): its circle inside the impact zone, or within one circle's width of its edge
 * (`shows`: src/ui/columnMarks.ts isBullseyeShown); with the weapon's hit a side (`w.direct` and the table's armour
 * rule), where the call would hit each one whose circle is under it. */
export function lineUnitsNear(aim: Aim, s: Battle, b: Balance, w: WeaponSpec, shows: (ca: ColumnAim, p: XY) => boolean, predicted: (v: Vehicle) => XY): { units: PickUnit[]; sides?: Map<string, HitSide> } {
  const ca = columnAimOf(aim);
  const armour = w.direct ? s.cfg.armour : undefined, from = comingFrom(aim.laid.heading), sides = armour ? new Map<string, HitSide>() : undefined, units: PickUnit[] = [];
  for (const v of s.vehicles) {
    if (!v.at || v.hp <= 0) continue;
    const p = vehiclePlace(s, v), then = predicted(v);
    if (!shows(ca, then)) continue;
    const aa = typeOf(b, v).aa;
    units.push({ id: v.id, at: { x: p.x, y: p.y }, then, heading: p.heading, kind: aa ? (aa.kind === 'gun' ? 'gun' : 'missile') : null });
    if (sides && armour && ca.inside(then)) sides.set(v.id, hitSideOf(p.heading, from, armour.frontDeg));
  }
  return { units, sides };
}

/** Whether `p` is inside the polygon `poly` (even-odd). */
export function isInside(poly: readonly XY[], p: XY): boolean {
  let isIn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn;
  }
  return isIn;
}

/** How far `p` is from the segment a to b. */
const toSegment = (p: XY, a: XY, b: XY) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

/** The call as the columns' marks read it: a guided weapon's hit round its vehicle, a pattern's area by its outline,
 * else its line widened by a hit's reach. */
export function columnAimOf(aim: Aim): ColumnAim {
  const end = offset(aim.laid.start, aim.laid.heading, aim.laid.length, 0), centre = { x: (aim.laid.start.x + end.x) / 2, y: (aim.laid.start.y + end.y) / 2 };
  const inside = aim.target ? (p: XY) => Math.hypot(p.x - aim.target!.x, p.y - aim.target!.y) <= aim.radius
    : aim.outline ? (p: XY) => isInside(aim.outline!, p) : (p: XY) => toSegment(p, aim.laid.start, end) <= aim.radius;
  const distance = aim.target ? (p: XY) => Math.max(0, Math.hypot(p.x - aim.target!.x, p.y - aim.target!.y) - aim.radius)
    : aim.outline ? (p: XY) => (isInside(aim.outline!, p) ? 0 : Math.min(...aim.outline!.map((a, k) => toSegment(p, a, aim.outline![(k + 1) % aim.outline!.length]!))))
      : (p: XY) => Math.max(0, toSegment(p, aim.laid.start, end) - aim.radius);
  return { inside, distance, centre: aim.target ?? centre, length: aim.laid.length, inS: aim.inS };
}

/** For a gun's call `aim` (a direct weapon that lays a pattern, the HOG's strafe): where it would hit each vehicle of
 * `columns` under it at the impact, by the vehicle's id (the rules' hitSideOf, the vehicle where dead reckoning puts it
 * then and facing as it does now, as its ghost is drawn: src/game/columns.ts; the hit travelling the way the call is
 * laid: src/rules/step.ts); undefined for a weapon
 * whose hit has no side (a bomb, a shell) or a table without the rule: the bullseyes carry no plate. */
export function strafeSidesOf(aim: Aim, columns: readonly Column[], s: Battle, w: WeaponSpec): Map<string, HitSide> | undefined {
  const armour = s.cfg.armour;
  if (!w.direct || !armour) return undefined;
  const inside = columnAimOf(aim).inside, from = comingFrom(aim.laid.heading), sides = new Map<string, HitSide>();
  for (const column of columns) for (const v of column.vehicles) { const at = v.then; if (inside(at)) sides.set(v.id, hitSideOf(at.heading, from, armour.frontDeg)); }
  return sides;
}

/** For a guided weapon's call `aim` (null: none aimed): where its missile would hit the vehicle it would take, by the
 * vehicle's id (the rules' plannedSidesOf, the missile travelling from its launch point to the vehicle; with no pass
 * to launch from, the way the call is laid); empty with nothing taken; undefined for a weapon whose hit has no side or
 * a table without the rule. */
export function guidedSidesOf(aim: Aim | null, s: Battle, w: WeaponSpec): Map<string, HitSide> | undefined {
  if (!w.direct || !s.cfg.armour) return undefined;
  const v = aim?.target ? guidedTarget(s, aim.start, w) : null;
  if (!aim || !v) return new Map();
  const to = vehiclePlace(s, v), launch = aim.pass?.launch;
  return plannedSidesOf(s, [v], launch ? Math.atan2(to.x - launch.x, to.y - launch.y) : aim.laid.heading, true);
}

/** The threat to the call's pass: the loss by kind of shooter (the rules' forecast, `lossBy`; where a forecast has none,
 * its shooters counted by kind), and whether the aircraft would be lost; null when it would lose nothing. */
export function signThreatOf(aim: Aim, s: Battle, b: Balance): SignThreat | null {
  const pass = aim.pass;
  if (!pass || pass.loss <= 0) return null;
  if (pass.lossBy && pass.lossBy.gun + pass.lossBy.missile > 0) return { centre: columnAimOf(aim).centre, guns: pass.lossBy.gun, missiles: pass.lossBy.missile, isLost: pass.isDown };
  const ids = new Set(pass.hot.flatMap(h => h.by.map(v => v.id)));
  let guns = 0, missiles = 0;
  for (const id of ids) { const v = s.vehicles.find(w => w.id === id), aa = v ? typeOf(b, v).aa : undefined; if (aa?.kind === 'gun') guns++; else if (aa) missiles++; }
  if (guns + missiles === 0) guns = 1;
  return { centre: columnAimOf(aim).centre, guns, missiles, isLost: pass.isDown };
}

/** The watch's box on the screen from its parts' points (px), padded by `pad`; null when it is not shown. */
export function watchBox(parts: Record<string, XY> | null, pad = 40): { x0: number; y0: number; x1: number; y1: number } | null {
  const pts = parts ? Object.values(parts) : [];
  if (!pts.length) return null;
  return { x0: Math.min(...pts.map(p => p.x)) - pad, y0: Math.min(...pts.map(p => p.y)) - pad, x1: Math.max(...pts.map(p => p.x)) + pad, y1: Math.max(...pts.map(p => p.y)) + pad };
}
