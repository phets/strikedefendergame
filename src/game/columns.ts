/**
 * The enemy's columns as the marks draw them (a video game; src/ui/columnMarks.ts): each wave's vehicles on one route,
 * where each is now and where it would be in T s by dead reckoning (`deadReckoned`: on along its heading at its speed
 * now, in a straight line; the owner, 2026-12-14: "predictions should be dead-reckoning based, not based on the known
 * path a unit will take through the town"). A display aid only: the rules' own forecast (`alongAfter`, the road it
 * will drive) is kept on each vehicle as `thenAlong` and is what the rules hit with (src/rules/catch.ts, forecast.ts).
 *
 * @module
 */
import { alongAfter, speedOf, typeOf } from '../rules/vehicles';
import type { Balance } from '../rules/spec';
import type { Battle, Vehicle } from '../rules/state';
import { placeAlong } from '../rules/road';
import type { XY } from '../rules/pattern';

/** A place on the ground (m, the area's frame) and a heading (rad, from north, clockwise). */
type Placed = XY & { heading: number };

/** A vehicle of a column: its id and type, its kind of threat to the aircraft (none for armour), how far along its
 * route it is now and where the rules' forecast puts it at T (m) and whether it reaches the route's end by then;
 * where it is now (`now`) and where dead reckoning puts it at T (`then`: what the marks draw). */
export interface ColumnVehicle { id: string; type: string; kind: 'gun' | 'missile' | null; along: number; thenAlong: number; isAtEnd: boolean; now: Placed; then: Placed }

/** A column: its id (wave and route), its route's point at a distance (m, with its heading), the route's length, its
 * vehicles head first, and whether it is stopped (its head not driving). */
export interface Column { id: string; at(along: number): Placed; length: number; vehicles: ColumnVehicle[]; isStopped: boolean }

/** Where a vehicle at `now` moving at `velocity` (m/s, the area's frame) would be in `inS` s if it kept it: a straight
 * line, no road, no stop (a stopped vehicle, or T not ahead, where it is); its heading kept. */
export function deadReckoned(now: Placed, velocity: XY, inS: number): Placed {
  const t = Math.max(0, inS);
  return { x: now.x + velocity.x * t, y: now.y + velocity.y * t, heading: now.heading };
}

/** A road vehicle's velocity now, m/s: its speed (the rules' speedOf) along its road's heading where it is. */
export const roadVelocity = (now: Placed, speed: number): XY => ({ x: Math.sin(now.heading) * speed, y: Math.cos(now.heading) * speed });

/** The running columns of battle `s`, each vehicle's place at T = `inS` s worked out. */
export function columnsOf(s: Battle, b: Balance, inS: number): Column[] {
  const by = new Map<string, Vehicle[]>();
  for (const v of s.vehicles) if (v.hp > 0 && v.along >= 0 && !v.at) by.set(`${v.wave} ${v.route}`, [...(by.get(`${v.wave} ${v.route}`) ?? []), v]);
  return [...by].map(([id, vs]) => {
    const route = s.routes[vs[0]!.route]!, sorted = [...vs].sort((a, c) => c.along - a.along);
    const vehicles = sorted.map(v => {
      const then = Math.min(route.length, alongAfter(s, b, v, Math.max(0, inS))), aa = typeOf(b, v).aa, now = placeAlong(route, v.along);
      return { id: v.id, type: v.type, kind: aa ? (aa.kind === 'gun' ? 'gun' : 'missile') : null, along: v.along, thenAlong: then, isAtEnd: then >= route.length - 0.5,
        now, then: deadReckoned(now, roadVelocity(now, speedOf(s, b, v)), inS) } as ColumnVehicle;
    });
    return { id, at: (d: number) => placeAlong(route, d), length: route.length, vehicles, isStopped: speedOf(s, b, sorted[0]!) === 0 };
  });
}
