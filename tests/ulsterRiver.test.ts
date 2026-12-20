/**
 * The video game's tests: ULSTER's river (the owner, 2026-12-20, after playing mission 2: "blue units reach the center
 * of Geisa and cross the river"; a tank of ours stood in the Ulster south of Geisa's houses). On the mission's real
 * ground:
 *
 * - a way from Geisa's west edge to the B278's bridge goes round the river's bend on our bank, though it leads far
 *   back from both ends (src/rules/frontGround.ts wayOn: the whole ground is searched where the near search finds
 *   none; the tank once took the straight way over the water instead);
 * - our platoons never drive their road past our own line where it runs (src/rules/frontArrive.ts lineHere: they
 *   drove the L1026 into Geisa's middle, bound for the north stretch's far line);
 * - in a whole battle no tank of either side is ever in the river away from a bridge.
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
import { wayOn } from '../src/rules/frontGround';
import { acrossOf, depthOf, frameOf, leftOf } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const start = () => startMission(roadGraph(roads), B, MISSIONS['geisa-nw']!, undefined, [], area, []);
/** The area's bridges' roads (each a line of points). */
const bridges = roads.filter(r => r.bridge).map(r => r.pts);

/** Whether (x, y) is in a river's water and more than 30 m from every bridge of the area. */
function isInWater(x: number, y: number): boolean {
  if (bridges.some(pts => pts.some(p => Math.hypot(p[0] - x, p[1] - y) < 30))) return false;
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < r.width / 2) return true;
  }
  return false;
}

describe("ULSTER's river", () => {
  it("finds the way from Geisa's west edge to the B278's bridge round the river's bend, never over the water", () => {
    const f = start().balance.front!, g = f.ground!, near = g.bridges![0]!.a;
    // (Where our platoons once left the L1026 for the north stretch: on our bank, 1270 m across the strip from it.)
    const way = wayOn(g, f, { x: 548, y: -4102 }, near, 1, 0);
    expect(way).not.toBeNull();
    for (let k = 0; k < way!.length; k += 2) expect(isInWater(way![k]!, way![k + 1]!)).toBe(false);
  });

  it('keeps our platoons on our side of our line and every tank out of the water, the whole battle', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f), left = new Set<string>();
    let wet = 0, past = 0, next = 10;
    // (A stand-in for the player: one of the enemy's line tanks knocked out every 10 s, for 10 minutes.)
    for (let n = 0; n < 600 * STEPS_PER_SECOND; n++) {
      stepBattle(s, b);
      for (const v of s.vehicles) if (v.hp > 0 && v.at && isInWater(v.at.x, v.at.y)) wet++;
      for (const t of s.front!.ours) {
        if (t.hp <= 0) continue;
        if (isInWater(t.x, t.y)) wet++;
        if (!t.id.startsWith('p')) continue;
        if (t.along === undefined) { left.add(t.id); continue; }
        if (t.along < 0) continue;
        // (On its road: never past our line on the stretches there, a road on the bound between two on both, by
        // more than a step's drive, the step in which it leaves.)
        const across = acrossOf(f, q, t.x, t.y), here = s.front!.line.filter((_, k) => across >= leftOf(f, k) - 30 && across < leftOf(f, k) + f.width + 30);
        if (depthOf(f, q, t.x, t.y) > Math.max(...(here.length ? here : [s.front!.line[across < 0 ? 0 : f.stretches - 1]!])) + 2) past++;
      }
      if (s.time < next) continue;
      next += 10;
      const v = s.vehicles.find(u => u.hp > 0 && u.stretch !== undefined);
      if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
    }
    expect(left.size).toBeGreaterThan(10);
    expect(past).toBe(0);
    expect(wet).toBe(0);
  });
});
