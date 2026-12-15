/**
 * The video game's tests: the Ulster's south bridge at Geisa (the area's road r5594, where the road south out of the
 * town crosses the river; the owner, 2026-12-15: "the south bridge is missing") is a crossing in SOUTH BRIDGE's rules
 * (src/rules/frontRiver.ts): the front's ground has a bridge there, on the stretch it lies in, and the river either
 * side of it is water, no ground to a tank, so the river is crossed there and nowhere else along that stretch.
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
import { acrossOf, depthOf, frameOf, leftOf } from '../src/rules/frontFrame';
import { canStand, cellAt } from '../src/rules/frontGround';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const south = roads.find(r => r.id === 'r5594')!;

describe("the Ulster's south bridge at Geisa", () => {
  it('is a bridge of the map over the Ulster', () => {
    expect(south.bridge).toBe(true);
  });

  it("is SOUTH BRIDGE's crossing: a bridge on the front's ground, on its own stretch, the river either side water", () => {
    const f = startMission(roadGraph(roads), B, MISSIONS['geisa-south']!, undefined, [], area, []).balance.front!, q = frameOf(f), g = f.ground!;
    const [ax, ay] = south.pts[0]!, [bx, by] = south.pts[south.pts.length - 1]!, mid = { x: (ax + bx) / 2, y: (ay + by) / 2 };
    const bridge = g.bridges!.find(br => Math.hypot((br.a.x + br.b.x) / 2 - mid.x, (br.a.y + br.b.y) / 2 - mid.y) < 20);
    expect(bridge).toBeDefined();
    // (Stretch 0 of SOUTH BRIDGE's five, its far edge the river: the stretch the bridge lies in is bridged.)
    const across = acrossOf(f, q, mid.x, mid.y), k = Math.floor((across - leftOf(f, 0)) / f.width);
    expect(k).toBe(0);
    expect(f.banks![k]!.isBridged).toBe(true);
    // (The river's middle 60 m either side of the bridge, along the Ulster's line, is no place to stand.)
    for (const [x, y] of [[575.6, -5407.6], [693.5, -5359.6]] as const) {
      const d = depthOf(f, q, x, y), a = acrossOf(f, q, x, y);
      expect(cellAt(g, d, a)).toBeGreaterThanOrEqual(0);
      expect(canStand(g, d, a)).toBe(false);
    }
  });
});
