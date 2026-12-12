/**
 * The video game's tests: a front's stretch is broken through (src/rules/front.ts isBrokenThrough, what our rear edge
 * marks red-orange, src/ui/rearEdge.ts) exactly while its line stands on our edge with the enemy's line on it, as the
 * hold drains (frontInside), on BORDER's ground.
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
import { frontInside, isBrokenThrough } from '../src/rules/front';
import { makeArea, type AreaFile, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads);

describe('a stretch broken through', () => {
  it('is one on our edge with the enemy on it, and only while he is', () => {
    const { battle: s } = startMission(roadGraph(roads), B, MISSIONS['geisa-hold']!, undefined, [], area, []);
    const f = s.cfg.front!;
    expect(Array.from({ length: f.stretches }, (_, k) => isBrokenThrough(s, k)).some(Boolean)).toBe(false);
    s.front!.line[2] = 0;
    expect(isBrokenThrough(s, 2)).toBe(true);
    expect(isBrokenThrough(s, 1)).toBe(false);
    expect(frontInside(s)).toBeGreaterThan(0);
    for (const v of s.vehicles) if (v.stretch === 2) v.hp = 0;
    expect(isBrokenThrough(s, 2)).toBe(false);
    expect(frontInside(s)).toBe(0);
  });
});
