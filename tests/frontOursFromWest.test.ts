/**
 * The video game's tests: our platoons come from our own side (the owner, 2026-12-14: "Friendly reinforcements
 * should arrive from the west, from Rasdorf"). In every Geisa mission a platoon starts on its road behind our line
 * (`ours.arrive.ahead` m along it, src/rules/frontArrive.ts sendPlatoon), never past it; where our line starts west
 * of the border (BORDER, ULSTER) it starts west of it too, and in BORDER no tank of ours ever stands east of it.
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
import { onOurRoad } from '../src/rules/frontArrive';
import { acrossOf, depthOf, frameOf, leftOf, onStretch } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);

/** Which side of the border (x, y) lies on, by its nearest leg: 1 or -1. */
function sideOf(x: number, y: number): number {
  let least = Infinity, side = 0;
  for (const l of border) for (let k = 0; k + 1 < l.length; k++) {
    const [ax, ay] = l[k]!, [bx, by] = l[k + 1]!, dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d < least) { least = d; side = Math.sign(dx * (y - ay) - dy * (x - ax)); }
  }
  return side;
}

/** The west's side: Rasdorf's. */
const WEST = sideOf(-2800, -3700);

/** Mission `id` at its start, and where its platoons first stand on their road. */
function platoonStart(id: string) {
  const { battle: s, balance: b } = startMission(graph, B, MISSIONS[id]!, undefined, [], area), f = b.front!;
  const p = onOurRoad(f, s.routes[0]!, f.ours.arrive?.ahead ?? 0);
  return { s, b, f, at: { x: p.x, y: p.y }, depth: depthOf(f, frameOf(f), p.x, p.y) };
}

describe('our platoons come from our own side', () => {
  // (GEISA SOUTH's road from Rasdorf comes in beside the strip, along our held road line: tests/geisaSouthReinforce.test.ts.)
  it.each(['geisa-hold', 'geisa-nw', 'geisa-town'])('%s: start on their road behind our line', id => {
    // (Behind the line of the stretch it starts on: GEISA SOUTH's line follows the road, its stretches not level.)
    const { f, depth, at } = platoonStart(id), q = frameOf(f), k = Math.max(0, Math.min(f.stretches - 1, Math.floor((acrossOf(f, q, at.x, at.y) - leftOf(f, 0)) / f.width)));
    expect(depth).toBeLessThan(onStretch(f.ours.at, k) - f.join.leave);
  });

  it.each(['geisa-hold', 'geisa-nw'])('%s: start west of the border', id => {
    const { at } = platoonStart(id);
    expect(sideOf(at.x, at.y)).toBe(WEST);
  });

  it('BORDER: no tank of ours ever stands east of the border', () => {
    const { s, b } = platoonStart('geisa-hold');
    let east = 0, seen = 0;
    for (let i = 0; i < 50 * 300; i++) {
      stepBattle(s, b);
      if (i % 25) continue;
      for (const t of s.front!.ours) if (t.hp > 0 && t.id[0] === 'p') { seen++; if (sideOf(t.x, t.y) !== WEST) east++; }
    }
    expect(seen).toBeGreaterThan(0);
    expect(east).toBe(0);
  });
});
