/**
 * The enemy's columns as the marks draw them (a video game; src/ui/columnMarks.ts): each wave's vehicles on one route,
 * where each is now and where the rules say it will be in T s (`alongAfter`: the column's speed, slower afloat, stopping at
 * the route's end), so the time strip and its ghosts are the rules' own forecast, never the picture's guess.
 *
 * @module
 */
import { alongAfter, speedOf, typeOf } from '../rules/vehicles';
import type { Balance } from '../rules/spec';
import type { Battle, Vehicle } from '../rules/state';
import { placeAlong } from '../rules/road';
import type { XY } from '../rules/pattern';

/** A vehicle of a column: its id and type, its kind of threat to the aircraft (none for armour), how far along its
 * route it is now and will be at T (m), and whether it reaches the route's end by then. */
export interface ColumnVehicle { id: string; type: string; kind: 'gun' | 'missile' | null; along: number; thenAlong: number; isAtEnd: boolean }

/** A column: its id (wave and route), its route's point at a distance (m, with its heading), the route's length, its
 * vehicles head first, and whether it is stopped (its head not driving). */
export interface Column { id: string; at(along: number): XY & { heading: number }; length: number; vehicles: ColumnVehicle[]; isStopped: boolean }

/** The running columns of battle `s`, each vehicle's place at T = `inS` s worked out. */
export function columnsOf(s: Battle, b: Balance, inS: number): Column[] {
  const by = new Map<string, Vehicle[]>();
  for (const v of s.vehicles) if (v.hp > 0 && v.along >= 0 && !v.at) by.set(`${v.wave} ${v.route}`, [...(by.get(`${v.wave} ${v.route}`) ?? []), v]);
  return [...by].map(([id, vs]) => {
    const route = s.routes[vs[0]!.route]!, sorted = [...vs].sort((a, c) => c.along - a.along);
    const vehicles = sorted.map(v => {
      const then = Math.min(route.length, alongAfter(s, b, v, Math.max(0, inS))), aa = typeOf(b, v).aa;
      return { id: v.id, type: v.type, kind: aa ? (aa.kind === 'gun' ? 'gun' : 'missile') : null, along: v.along, thenAlong: then, isAtEnd: then >= route.length - 0.5 } as ColumnVehicle;
    });
    return { id, at: (d: number) => placeAlong(route, d), length: route.length, vehicles, isStopped: speedOf(s, b, sorted[0]!) === 0 };
  });
}
