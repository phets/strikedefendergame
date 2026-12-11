/**
 * The video game's tests: our line moves by its mission's objective (src/rules/frontObjective.ts). BORDER holds a line
 * half our tanks' reach on our side of the area's border and never goes past it, even with no enemy left before it;
 * ULSTER pushes on its objective's stretches and holds the rest where they start, and is won without them.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { isFrontWon } from '../src/rules/front';
import { topOf } from '../src/rules/frontRiver';
import { holdOf, isHolding } from '../src/rules/frontObjective';
import { leftOf, pointOf } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const start = (id: string) => startMission(roadGraph(roads), B, MISSIONS[id]!, undefined, [], area, []);

/** Every enemy vehicle of the battle's lines and columns knocked out (nothing stands before our line). */
const clear = (s: Battle): void => { for (const v of s.vehicles) v.hp = 0; };

/** How far (x, y) is from the area's border, m. */
function toBorder(x: number, y: number): number {
  let best = Infinity;
  for (const l of border) for (let i = 1; i < l.length; i++) {
    const [x0, y0] = l[i - 1]!, [x1, y1] = l[i]!, dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x0 + dx * t - x, y0 + dy * t - y));
  }
  return best;
}

describe('our line moves by its objective', () => {
  it('holds BORDER’s line half our reach from the border, and goes no further with nobody before it', () => {
    const { battle: s, balance: b } = start('geisa-hold'), f = b.front!, half = f.fire.range / 2;
    for (let k = 0; k < f.stretches; k++) {
      expect(isHolding(f, k)).toBe(true);
      for (let a = leftOf(f, k); a <= leftOf(f, k) + f.width; a += 20) { const p = pointOf(f, holdOf(f, k), a); expect(toBorder(p.x, p.y)).toBeGreaterThanOrEqual(half - 1); }
    }
    for (let n = 0; n < 90 * 50; n++) { clear(s); stepBattle(s, b); }
    s.front!.line.forEach((d, k) => expect(d).toBeLessThanOrEqual(holdOf(f, k) + 1e-6));
    // (Its tanks dug in at the line: none past it, none whose zone reaches over the border.)
    for (const t of s.front!.ours) if (t.hp > 0 && t.along === undefined) expect(toBorder(t.x, t.y)).toBeGreaterThanOrEqual(half - 2);
  });

  it('pushes ULSTER’s objective and holds the rest where it starts; won without the holding stretch', () => {
    const { battle: s, balance: b } = start('geisa-nw'), f = b.front!, was = [...s.front!.line];
    for (let n = 0; n < 60 * 50; n++) { clear(s); stepBattle(s, b); }
    s.front!.line.forEach((d, k) => (isHolding(f, k) ? expect(d).toBe(was[k]) : expect(d).toBeGreaterThan(was[k]! + 100)));
    s.front!.line.forEach((_, k) => { if (!isHolding(f, k)) s.front!.line[k] = topOf(f, k, s.front!.line); });
    expect(isFrontWon(s)).toBe(true);
  });
});
