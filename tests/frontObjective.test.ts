/**
 * The video game's tests: our line moves by its mission's objective (src/rules/frontObjective.ts). BORDER holds a line
 * the front's `border` m on our side of the area's border (so our zones meet red's on it) and never goes past it, even
 * with no enemy left before it;
 * ULSTER is one whole push: its north stretch crosses the river by the B278's bridge while the rest stop on their
 * banks (a far edge one a stretch) and the south holds the border, the push flowing on past the enemy beside it.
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
  it('holds BORDER’s line the front’s border room from the border, and goes no further with nobody before it', () => {
    const { battle: s, balance: b } = start('geisa-hold'), f = b.front!, half = f.border;
    for (let k = 0; k < f.stretches; k++) {
      expect(isHolding(f, k)).toBe(true);
      for (let a = leftOf(f, k); a <= leftOf(f, k) + f.width; a += 20) { const p = pointOf(f, holdOf(f, k), a); expect(toBorder(p.x, p.y)).toBeGreaterThanOrEqual(half - 1); }
    }
    for (let n = 0; n < 90 * 50; n++) { clear(s); stepBattle(s, b); }
    s.front!.line.forEach((d, k) => expect(d).toBeLessThanOrEqual(holdOf(f, k) + 1e-6));
    // (Its tanks dug in at the line: none past it, none over the border.)
    for (const t of s.front!.ours) if (t.hp > 0 && t.along === undefined) expect(toBorder(t.x, t.y)).toBeGreaterThanOrEqual(half - 2);
  });

  it('plays ULSTER in one: the north crosses by the B278’s bridge, the rest stop on their banks, the south holds the border', () => {
    const { battle: s, balance: b } = start('geisa-nw'), f = b.front!;
    // (The B278's bridge over the Ulster, the map's, is a bridge on the front's ground, on the north stretch.)
    const x = f.take!, mid = { x: (x[0]![0] + x[x.length - 1]![0]) / 2, y: (x[0]![1] + x[x.length - 1]![1]) / 2 };
    expect(f.ground!.bridges!.some(br => Math.hypot((br.a.x + br.b.x) / 2 - mid.x, (br.a.y + br.b.y) / 2 - mid.y) < 15)).toBe(true);
    expect(f.banks![0]!.isBridged).toBe(true);
    expect([0, 1, 2, 3, 4].map(k => isHolding(f, k))).toEqual([false, false, false, false, true]);
    // (Red's line south of the road stays where it stands, unhurt; everything else is knocked out as it comes. The road
    // stretch flows on past the border's enemy beside it, the push's flank guard.)
    const clearAbove = (): void => { for (const v of s.vehicles) if (v.stretch !== 4) v.hp = 0; else v.hp = Math.max(v.hp, 1); };
    for (let n = 0; n < 900 * 50 && !isFrontWon(s); n++) { clearAbove(); stepBattle(s, b); }
    expect(isFrontWon(s)).toBe(true);
    // (The north over the river by the B278; the rest on their banks, never widened by the bridgehead beside them; the
    // south at its hold line.)
    expect(s.front!.line[0]).toBeGreaterThan(f.banks![0]!.far);
    for (const k of [1, 2, 3]) expect(s.front!.line[k]).toBeCloseTo(f.banks![k]!.near, 0);
    expect(s.front!.line[4]).toBeLessThanOrEqual(holdOf(f, 4) + 1e-6);
    expect(s.vehicles.some(v => v.hp > 0 && v.stretch === 4)).toBe(true);
  });
});
