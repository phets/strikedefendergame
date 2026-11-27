/**
 * Chapter 2's first mission, SPIT (a video game; src/missions/luebeck/m1.json, the Priwall): on the spit's one road a
 * column cannot leave its file, so a line strike laid along the road takes several vehicles and one laid across it
 * takes one. Checked with the game's own route (the mission's start on the Lübeck area's roads), column gap and
 * Hog 11's strafe (src/balance.json), its hits counted as the battle counts them (within the weapon's radius).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { MISSIONS } from '../src/missions';
import type { Balance } from '../src/rules/battle';
import { startMission } from '../src/rules/mission';
import { aimsOf, layPattern, type Pattern, type XY } from '../src/rules/pattern';
import { placeAlong } from '../src/rules/road';
import { createRng } from '../src/rules/rng';
import { roadGraph } from '../src/rules/roadGraph';

const B = balance as unknown as Balance, graph = roadGraph(JSON.parse(readFileSync('areas/luebeck-1985/network.json', 'utf8')).roads);
const hog = B.assets.find(a => a.id === 'hog')!.weapon, pattern = hog.pattern as Pattern;

/** The vehicles a pattern laid from `start` to `end` hits: those within the weapon's radius of one of its aims. */
function hits(column: XY[], start: XY, end: XY): number {
  const aims = aimsOf(pattern, layPattern(pattern, start, end, 0), createRng(1));
  return column.filter(v => aims.some(a => Math.hypot(a.x - v.x, a.y - v.y) <= hog.radius)).length;
}

describe('SPIT: along the spit or across it', () => {
  const { battle } = startMission(graph, B, MISSIONS['luebeck-1']!), route = battle.routes[0]!;
  // Six vehicles in file on the spit, the column's gap apart, from 300 m after the entry.
  const column = Array.from({ length: 6 }, (_, k) => placeAlong(route, 300 + k * B.column.gap));

  it('runs every wave on one route, from the border end of the spit to the ferry, about 1.8 km', () => {
    for (const r of battle.routes) expect(r.pts).toEqual(route.pts);
    expect(route.length).toBeGreaterThan(1700);
    expect(route.length).toBeLessThan(2000);
  });

  it("takes at least four with Hog 11's strafe laid along the road, and one laid across it", () => {
    const first = column[0]!, along = placeAlong(route, 300 + 500);
    const mid = column[2]!, side = { x: mid.x + Math.cos(mid.heading) * 75, y: mid.y - Math.sin(mid.heading) * 75 };
    const across = { x: mid.x - Math.cos(mid.heading) * 75, y: mid.y + Math.sin(mid.heading) * 75 };
    expect(hits(column, first, along)).toBeGreaterThanOrEqual(4);
    expect(hits(column, side, across)).toBe(1);
  });
});
