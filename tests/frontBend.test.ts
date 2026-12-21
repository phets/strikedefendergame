/**
 * The video game's tests: a front strip bent to follow a line on the ground (src/rules/frontFrame.ts `bend`), and an
 * enemy column's sector (a mission wave's `stretches`, src/rules/frontArrive.ts weakest). On BORDER (geisa-hold), whose
 * twelve stretches follow the whole border across the big table (the owner's drawing, 2026-12-12): our line starts on
 * our side of the border, close to it, along every stretch, and every column joins a stretch of its own sector.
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
import { depthOf, frameOf, leftOf, pointOf, type FrontPlan } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const houses = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches['patch-geisa-wide']!;
const m = MISSIONS['geisa-hold']!;

/** How far the point (x, y) is from the border, m, and whether it lies west of it (our side, here). */
function fromBorder(x: number, y: number): { far: number; isOurs: boolean } {
  let far = Infinity, isOurs = false;
  for (const l of border) for (let i = 1; i < l.length; i++) {
    const [x0, y0] = l[i - 1]!, [x1, y1] = l[i]!, dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(x0 + dx * t - x, y0 + dy * t - y);
    // (Each segment runs north to south or north-east to south-west: our side is its right, going south.)
    if (d < far) { far = d; isOurs = (dx * (y - y0) - dy * (x - x0)) * Math.sign(y0 - y1 || 1) < 0; }
  }
  return { far, isOurs };
}

describe('a bent front strip', () => {
  it('counts a depth from its bent edge, straight between the bounds', () => {
    const f: FrontPlan = { from: [0, 0], to: [0, 500], stretches: 2, width: 100, bend: [0, 40, -20], ours: { type: 't', each: 1, at: 100 }, theirs: { type: 't', each: 1, gap: 50 } };
    const q = frameOf(f);
    for (const [d, a] of [[0, -100], [100, -50], [100, 0], [250, 30], [10, 100]] as const) {
      const p = pointOf(f, d, a);
      expect(depthOf(f, q, p.x, p.y)).toBeCloseTo(d, 6);
    }
    // (Half way across stretch 0 the edge stands half way between its bounds' 0 and 40.)
    expect(pointOf(f, 0, leftOf(f, 0) + 50).y).toBeCloseTo(20, 6);
  });

  it('lays BORDER along the whole border: our line close on our side of it on every stretch', () => {
    const { battle: s, balance: b } = startMission(roadGraph(roads), B, m, undefined, [], area, houses);
    const f = b.front!;
    expect(f.stretches).toBe(12);
    // (Within 150 m: the strip was drawn along the old parcels' boundary, 43 to 92 m short of it; since the line runs
    // on the fence (tools/bake/border.ts, 2026-12-21), which stands 30 to 170 m east of that boundary, our line starts
    // 77 to 146 m short of it, the most north of Point Alpha.)
    for (let k = 0; k < f.stretches; k++) for (const t of [0.1, 0.5, 0.9]) {
      const p = pointOf(f, s.front!.line[k]!, leftOf(f, k) + f.width * t), at = fromBorder(p.x, p.y);
      expect(at.isOurs, `stretch ${k} at ${t}`).toBe(true);
      expect(at.far, `stretch ${k} at ${t}`).toBeGreaterThan(25);
      expect(at.far, `stretch ${k} at ${t}`).toBeLessThan(150);
    }
  });

  it('sends each of BORDER’s columns to a stretch of its own sector', () => {
    const { battle: s, balance: b } = startMission(roadGraph(roads), B, m, undefined, [], area, houses);
    runFor(s, b, 600);
    const joined = Object.entries(s.front!.joins).filter(([key]) => key[0] === 'e');
    expect(joined.length).toBeGreaterThanOrEqual(5);
    for (const [key, k] of joined) {
      const [first, last] = m.waves.list[Number(key.slice(1))]!.stretches!;
      expect(k, key).toBeGreaterThanOrEqual(first);
      expect(k, key).toBeLessThanOrEqual(last);
    }
  });
});
