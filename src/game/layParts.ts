/**
 * A battle's laying over its mission's table (a video game; src/game/battleSetup.ts layBattle): its routes, its
 * building places and buildings, and a front's ground, road and hold lines, worked out from the table and the area
 * alone. Pure, and free of the page: the same work runs on the page at the start, or ahead of it in a worker
 * (src/game/layAhead.ts, layWorker.ts), the start then only copying it in.
 *
 * @module
 */
import { tableGround, type Area } from '../area/area';
import { structuresOf } from '../rules/buildings';
import { placesNear, PLACE_REACH } from '../rules/ground';
import { battleRoutes, frontOnGround, routesOnGround } from '../rules/mission';
import { routesOf } from '../rules/state';
import type { Route } from '../rules/road';
import type { Balance } from '../rules/spec';
import { graphOf } from './roadGraphs';

/** A laying done: the battle's routes, and the table's fields the laying changed or added (whole: a field it wrote into,
 * such as a dam's routes, kept as it left it), in the table's order. */
export interface Laid { routes: Route[]; fields: Partial<Balance>; dropped: string[] }

/** The patch a battle of `place` is played on in `area`: the place's own, else the area's first. */
export const patchOf = (area: Area, place: { patch: string } | undefined): string => place?.patch ?? Object.keys(area.structures)[0] ?? '';

/** Mission table `table` laid over `area`'s patch `patch`, in place: its LAID_FIELDS written; its battle's routes. */
export function layParts(table: Balance, area: Area, patch: string): Route[] {
  // The ground as the rules read it on the mission's table: its places and its open ground (src/area/area.ts).
  const ground = tableGround(area, patch);
  // The battle's building places (the enemy's nests): the table's houses near its own routes (src/rules/ground.ts).
  // (Each route with its climbs and its stretches under trees: src/rules/mission.ts routesOnGround.)
  // (Its waves' routes, then the detours round its destructible bridges: src/rules/bridges.ts.)
  const graph = graphOf(area.roads), routes = routesOnGround(battleRoutes(graph, routesOf(graph, table), table), table, ground);
  table.spots = placesNear(routes.slice(0, table.waveRoutes), ground.places, PLACE_REACH);
  // The battle's buildings, which its strikes can destroy: every building of the mission's patch (src/rules/buildings.ts).
  table.structures = table.buildings ? structuresOf(area.structures[patch] ?? [], table.buildings) : [];
  // A front mission's stretches, each given its land (src/rules/front.ts).
  frontOnGround(table, ground, graph);
  return routes;
}

/** `table` laid as layParts lays it, kept: its routes and what it changed on the table. */
export function laidOf(table: Balance, area: Area, patch: string): Laid {
  const t = table as unknown as Record<string, unknown>, before = new Map(Object.keys(t).map(k => [k, JSON.stringify(t[k])]));
  const routes = layParts(table, area, patch), fields: Record<string, unknown> = {};
  for (const k of Object.keys(t)) if (before.get(k) !== JSON.stringify(t[k])) fields[k] = t[k];
  return { routes, fields: fields as Partial<Balance>, dropped: [...before.keys()].filter(k => !(k in t)) };
}

/** Laying `laid` copied into `table` (its own copy: a battle changes what it is given, and the laying is kept for the
 * mission's next start): its routes. */
export function layInto(table: Balance, laid: Laid): Route[] {
  const own = structuredClone(laid), t = table as unknown as Record<string, unknown>;
  for (const k of own.dropped) delete t[k];
  Object.assign(t, own.fields);
  return own.routes;
}
