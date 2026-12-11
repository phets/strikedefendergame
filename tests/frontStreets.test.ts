/**
 * The video game's tests: the front's tanks in a town's streets (src/rules/frontGround.ts openStreets,
 * src/rules/frontSpots.ts; the Geisa campaign plan's G8), on the try-out front-river's real ground (Geisa's west
 * quarter): a street between houses stays open to drive along, but a street's cell inside a house's walls (the road
 * drawn through them) is driven over but never a place; and in a battle no tank ever stands
 * inside a house.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { pointOf } from '../src/rules/frontFrame';
import { canStand } from '../src/rules/frontGround';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-river']!;

const start = () => startMission(graph, B, m, undefined, [], area, houses);

describe('tanks in a town’s streets', () => {
  it('drive the streets, but never take a place inside a house’s walls', () => {
    const { balance: b } = start(), f = b.front!, g = f.ground!, st = b.structures!;
    let streets = 0, places = 0;
    for (let n = 0; n < g.nd * g.na; n++) {
      if (!g.streets?.[n]) continue;
      // (A street that runs into the river is water there.)
      if (g.pass[n]! > 0) streets++;
      const depth = g.d0 + (Math.floor(n / g.na) + 0.5) * g.cell, across = g.a0 + ((n % g.na) + 0.5) * g.cell, p = pointOf(f, depth, across);
      if (!canStand(g, depth, across)) continue;
      places++;
      // (A street's place, its cell's middle, is outside every house's walls.)
      for (const h of st) expect(Math.hypot(h.x - p.x, h.y - p.y)).toBeGreaterThanOrEqual(h.reach * 0.71 - 1e-6);
    }
    expect(streets).toBeGreaterThan(100);
    expect(places).toBeGreaterThan(50);
  });

  it('never stand inside a house in a battle', () => {
    const { battle: s, balance: b } = start(), st = b.structures!;
    let inside = 0;
    for (let k = 0; k < 5 * 60 * STEPS_PER_SECOND; k++) {
      stepBattle(s, b);
      if (k % 25) continue;
      const standing = [...s.front!.ours.filter(t => t.hp > 0 && t.stretch >= 0 && !t.isMoving).map(t => ({ x: t.x, y: t.y })), ...s.vehicles.filter(v => v.hp > 0 && v.at && v.stretch !== undefined && !v.isMoving).map(v => v.at!)];
      for (const p of standing) if (st.some(h => h.hp > 0 && Math.hypot(h.x - p.x, h.y - p.y) < h.reach * 0.6)) inside++;
    }
    expect(inside).toBe(0);
  });
});
