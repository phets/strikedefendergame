/**
 * The video game's tests: our line moves by its mission's objective (src/rules/frontObjective.ts). BORDER holds a line
 * the front's `border` m on our side of the area's border (so our zones meet red's on it) and never goes past it, even
 * with no enemy left before it;
 * ULSTER plays its three phases by each act's own objective (each act's hold lines), crosses the river by the crossing
 * made for it, and is won by its last act's pushing stretch alone.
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

  it('plays ULSTER’s three phases by each act’s own objective, crosses by its made crossing, and is won by the last', () => {
    const { battle: s, balance: b } = start('geisa-nw'), f = b.front!, acts = f.acts!, act = (n: number) => acts[n]!.spec ?? f;
    // (The crossing made for the game is a bridge on the front's ground, on the road stretch, the north-east one's.)
    const x = f.crossings![0]!, mid = { x: (x[0]![0] + x[1]![0]) / 2, y: (x[0]![1] + x[1]![1]) / 2 };
    expect(f.ground!.bridges!.some(br => Math.hypot((br.a.x + br.b.x) / 2 - mid.x, (br.a.y + br.b.y) / 2 - mid.y) < 15)).toBe(true);
    expect(f.banks![3]!.isBridged).toBe(true);
    // (A: every stretch holds a line, the road's at Geisa's entry; nobody goes past it with nobody before it.)
    let past = -Infinity;
    for (let n = 0; n < 300 * 50 && !s.front!.act; n++) {
      clear(s);
      stepBattle(s, b);
      if (!s.front!.act) s.front!.line.forEach((d, k) => { past = Math.max(past, d - holdOf(act(0), k)); });
    }
    expect(s.front!.act).toBe(1);
    expect(s.front!.begun).toEqual([s.time]);
    expect(past).toBeLessThanOrEqual(1e-6);
    // (B: the north pushes to its bank, the road holds its foothold.)
    past = -Infinity;
    for (let n = 0; n < 600 * 50 && s.front!.act === 1; n++) {
      clear(s);
      stepBattle(s, b);
      if (s.front!.act === 1) past = Math.max(past, s.front!.line[3]! - holdOf(act(1), 3));
    }
    expect(s.front!.act).toBe(2);
    expect(past).toBeLessThanOrEqual(1e-6);
    // (C: only the road stretch pushes, over the river; the rest hold on their banks and the mission is won without
    // them.)
    expect([0, 1, 2, 3].map(k => isHolding(act(2), k))).toEqual([true, true, true, false]);
    expect(isFrontWon(s)).toBe(false);
    s.front!.line[3] = topOf(act(2), 3, s.front!.line);
    expect(s.front!.line[3]).toBeGreaterThan(f.banks![3]!.far);
    expect(isFrontWon(s)).toBe(true);
  });
});
