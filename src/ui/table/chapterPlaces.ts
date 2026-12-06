/**
 * A chapter's places and graphs on its sand table (a video game's chapter screen): each mission's balance in the
 * chapter, the places its relief must hold, and the area's road graph and each mission's routes, made once a page.
 *
 * @module
 */
import { positionsOf } from '../../rules/spec';
import type { routesOf } from '../../rules/state';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import { missionBalance, type Mission } from '../../rules/mission';
import type { roadGraph } from '../../rules/roadGraph';

/** Each area's road graph and each mission's routes on it, made once a page (src/rules/roadGraph.ts, battle.ts). */
export const GRAPHS = new Map<string, ReturnType<typeof roadGraph>>(), ROUTES = new Map<string, ReturnType<typeof routesOf>>();

/** Each mission's balance in chapter `c` (its positions, entries), by the mission's id. */
export function balancesOf(c: Chapter, missions: Readonly<Record<string, Mission>>, balance: Balance): Map<string, Balance> {
  return new Map(c.missions.flatMap(id => (missions[id] ? [[id, missionBalance(balance, missions[id]!, [])] as const] : [])));
}
/** The places a chapter's relief must hold: its missions' entries and positions (m, the area's frame). */
export const placesOf = (balances: Map<string, Balance>): [number, number][] => [...balances.values()].flatMap(q => [...q.entries, ...positionsOf(q).map(p => [p.x, p.y] as [number, number])]);
/** The places chapter `c`'s relief must hold (the map room's far tables cut theirs round the same). */
export const chapterPlaces = (c: Chapter, missions: Readonly<Record<string, Mission>>, balance: Balance): [number, number][] => placesOf(balancesOf(c, missions, balance));
