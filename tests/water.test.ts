/**
 * The water (a video game's rules; src/rules/water.ts, chapter 2's landings): an amphibious vehicle is slow in water and
 * can leave it only at a beach. A route from the sea runs straight over the water to its landing, then by road; afloat,
 * a vehicle keeps the table's share of its speed (a third when it gives none); only an amphibious type may come in from
 * the sea; a route on land is as before.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { MISSIONS } from '../src/missions';
import { driveSpeed, speedOf } from '../src/rules/vehicles';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { startMission } from '../src/rules/mission';
import { routeOf } from '../src/rules/road';
import { roadGraph } from '../src/rules/roadGraph';
import { advance, isAfloat, seaRoute, WATER_SHARE } from '../src/rules/water';

const B = balance as unknown as Balance, graph = roadGraph(JSON.parse(readFileSync('areas/luebeck-1985/network.json', 'utf8')).roads);

describe('the water rule', () => {
  const sea = { ...routeOf(seaRoute([0, 600], [0, 0], [[0, -10], [0, -500]]).pts), water: 600 };

  it('keeps a third of the speed afloat, then the road speed from the landing', () => {
    expect(WATER_SHARE).toBeCloseTo(1 / 3, 9);
    expect(advance(sea, 0, { speed: 12, share: WATER_SHARE, dtS: 10 })).toBeCloseTo(40, 9);
    // 560 m afloat, 40 m from the landing: 10 s to land, then 2 s at 12 m/s.
    expect(advance(sea, 560, { speed: 12, share: WATER_SHARE, dtS: 12 })).toBeCloseTo(624, 9);
    expect(advance(sea, 700, { speed: 12, share: WATER_SHARE, dtS: 1 })).toBeCloseTo(712, 9);
    expect([isAfloat(sea, -20), isAfloat(sea, 599), isAfloat(sea, 600)]).toEqual([true, true, false]);
  });

  it('leaves a route on land as it was: nobody afloat, queued vehicles at the road speed', () => {
    const land = routeOf([[0, 0], [0, -500]]);
    expect(isAfloat(land, -20)).toBe(false);
    expect(advance(land, -45, { speed: 12, share: WATER_SHARE, dtS: 1 })).toBeCloseTo(-33, 9);
  });

  it('runs a sea route straight over the water to its beach, then on by road', () => {
    const r = seaRoute([1151, 3730], [830, 3347], [[820, 3330], [700, 3000]]);
    expect(r.pts.slice(0, 2)).toEqual([[1151, 3730], [830, 3347]]);
    expect(r.water).toBeCloseTo(Math.hypot(321, 383), 6);
  });
});

describe("SURF's landings (luebeck-2)", () => {
  const m = MISSIONS['luebeck-2']!;

  it('lands each sea entry on its beach, the first leg afloat, and drives on to the position', () => {
    const { battle: s } = startMission(graph, B, m);
    for (const [k, w] of m.waves.list.entries()) {
      const r = s.routes[k]!, land = m.landings![w.entry]!;
      expect(r.pts[1], w.entry).toEqual(land);
      expect(r.water).toBeCloseTo(Math.hypot(land[0] - r.pts[0]![0], land[1] - r.pts[0]![1]), 6);
      expect(r.length).toBeGreaterThan(r.water! + 200);
    }
  });

  it("drives a vehicle afloat at the table's share of its speed (its wave's pace taken in), at its road speed once landed", () => {
    const { balance: b, battle: s } = startMission(graph, B, { ...m, position: { hold: 1e9 } });
    for (let k = 0; k < 50 * 60; k++) stepBattle(s, b);
    const v = s.vehicles.find(q => q.along > 0 && isAfloat(s.routes[q.route]!, q.along))!;
    expect(speedOf(s, b, v)).toBeCloseTo(driveSpeed(b, v) * (b.column.waterShare ?? WATER_SHARE), 6);
    const landed = () => s.vehicles.find(q => q.hp > 0 && q.along > s.routes[q.route]!.water! + 50 && q.along < s.routes[q.route]!.length - 100 && !q.isHalted);
    for (let k = 0; k < 50 * 600 && !landed(); k++) stepBattle(s, b);
    const ashore = landed()!;
    expect(speedOf(s, b, ashore)).toBeCloseTo(driveSpeed(b, ashore), 6);
  });

  it('lets only an amphibious type come in from the sea', () => {
    const tanks = { ...m, waves: { ...m.waves, list: [{ entry: 'sea-north', mix: ['t72'] }] } };
    expect(() => startMission(graph, B, tanks)).toThrow(/t72 cannot come in from the sea/);
  });
});
