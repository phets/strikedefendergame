/**
 * The video game's tests: on a front mission the position is no place on the table (the owner, 2026-12-11), only the
 * loss counter: an enemy vehicle standing at it wears no hold (only the enemy's line tanks on a stretch pushed back
 * onto our edge do: src/rules/step.ts wearHolds, src/rules/front.ts frontInside). On geisa-hold's ground, a column
 * kept on its road to its road's end, its position.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { positionsOf, type Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches['patch-geisa-wide']!;
const m = MISSIONS['geisa-hold']!;

/** geisa-hold started and run until its first column is on its road; that column's lead. */
function started() {
  const { battle: s, balance: b } = startMission(roadGraph(roads), B, m, undefined, [], area, houses);
  runFor(s, b, m.waves.first + 5);
  const v = s.vehicles.find(q => q.hp > 0 && q.at === undefined && q.along >= 0 && q.wave === 0)!;
  return { s, b, v };
}

describe('a front mission’s position', () => {
  it('wears no hold for an enemy vehicle standing at it', () => {
    const { s, b, v } = started();
    // (Driven to its road's end, its position, and kept on its road: it never joins the line.)
    const route = s.routes[v.route]!, pos = positionsOf(b)[route.to ?? 0]!;
    Object.assign(v, { along: route.length - 1, wave: -1 });
    const p = vehiclePlace(s, v);
    expect(Math.hypot(p.x - pos.x, p.y - pos.y)).toBeLessThan(pos.radius);
    runFor(s, b, 10);
    expect(v.hp).toBeGreaterThan(0);
    expect(s.holds).toEqual(positionsOf(b).map(q => q.hold));
    expect(s.inside).toBe(0);
  });

});
