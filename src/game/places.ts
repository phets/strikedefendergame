/**
 * Where the missions are played (a video game): the chapter that holds a mission, its place (its chapter's area and
 * the patch drawn), whether two places share one terrain, and every position the missions on a place hold.
 *
 * @module
 */
import { CHAPTER_OF, CHAPTERS, MISSIONS, TREES } from '../missions';
import { positionsOf } from '../rules/spec';
import type { Balance } from '../rules/spec';
import type { Chapter } from '../rules/chapter';
import { missionBalance, type Mission } from '../rules/mission';
import type { Progress } from '../rules/progress';
import { withTrees } from '../rules/trees';
import type { PositionPose } from '../contract/snapshot';
import type { Place } from './stage';

/** The chapter that holds mission `id`: one of the game's, or a trial chapter's (a folder under src/missions that
 * outer.json does not list: its missions play from `?mission=<id>` only, off the sand table). */
export const chapterOf = (id: string): Chapter | undefined => CHAPTER_OF[id];

/** Whether chapter `c` is a trial: not one of the game's chapters (outer.json), so a play of its missions is never
 * saved (src/game/outerLoop.ts). */
export const isTrial = (c: Chapter): boolean => !CHAPTERS.includes(c);

/** Whether two places are the same terrain (their world shared). */
export const isSamePlace = (a: Place, b: Place) => a.area === b.area && a.patch === b.patch;

/** Where mission `id` is played: its chapter's area and the patch drawn (a mission's own, `patch` in its file, where
 * its chapter's does not hold it: GAMEPLAY's BRIDGE). */
export function placeOf(id: string): Place {
  const c = chapterOf(id)!, m = MISSIONS[id] as Mission & { patch?: string };
  return { area: c.area, patch: m.patch ?? c.patch };
}

/** Every position the missions on `place` hold (their posts built with its world, src/render/look/lookWorld.ts), each
 * once by its place, as the battle names them (the main one p0); none of a front mission's, which is drawn nowhere
 * (src/contract/snapshot.ts PositionPose). */
export function positionsOn(place: Place, table: Balance, g: Progress): PositionPose[] {
  const seen = new Set<string>(), out: PositionPose[] = [];
  for (const c of CHAPTERS) for (const id of c.missions) {
    if (!isSamePlace(placeOf(id), place) || MISSIONS[id]!.front) continue;
    positionsOf(missionBalance(withTrees(table, TREES, g), MISSIONS[id]!, g.unlocked)).forEach((q, k) => {
      const key = `${q.x},${q.y}`;
      if (!seen.has(key)) { seen.add(key); out.push({ id: k ? q.id ?? `p${k}` : 'p0', x: q.x, y: q.y, radius: q.radius, hold: 1, inside: 0 }); }
    });
  }
  return out;
}
