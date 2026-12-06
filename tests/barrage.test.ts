/**
 * The HEAVY's barrage (a video game's rules; its tree's path B, the owner, 2026-11-30): its shells fall evenly over a
 * pillbox 100 m long from the press along the drag (the drag sets only its direction, like the HOG's run), 30 m wide;
 * its second node fires 16 shells instead of 12. A node may replace a whole part of a row (the weapon's pattern).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import type { Balance } from '../src/rules/spec';
import { aimsOf, layPattern, outlineOf, patternSizeOf, type Pattern, type XY } from '../src/rules/pattern';
import { createRng } from '../src/rules/rng';
import { withNode, withTrees } from '../src/rules/trees';
import { setIn } from '../src/rules/upgrade';
import { TREES } from '../src/missions';
import { straightRoute } from './support/battle';

const B = balance as unknown as Balance;
const BARRAGE: Pattern = { shape: 'barrage', count: 12, length: 100, width: 30 };
/** How far `p` is from the pillbox's core (the segment between its round ends' centres), laid east from the origin. */
const fromCore = (p: XY, length: number, width: number) => {
  const r = width / 2, along = Math.min(Math.max(p.x, r), length - r);
  return Math.hypot(p.x - along, p.y);
};

describe('the barrage pattern', () => {
  it('is a fixed 100 m from the press, turned by the drag; a click lays it along the approach', () => {
    expect(patternSizeOf(BARRAGE)).toBe(100);
    const laid = layPattern(BARRAGE, { x: 10, y: 20 }, { x: 10 + 400, y: 20 }, 0);
    expect(laid.start).toEqual({ x: 10, y: 20 });
    expect(laid.heading).toBeCloseTo(Math.PI / 2);
    expect(laid.length).toBe(100);
    expect(layPattern(BARRAGE, { x: 0, y: 0 }, { x: 1, y: 0 }, 1.25).heading).toBe(1.25);
  });

  it('aims every shell inside the pillbox, the same from the same seed, over its whole length', () => {
    const laid = layPattern(BARRAGE, { x: 0, y: 0 }, { x: 50, y: 0 }, 0);
    const aims = aimsOf({ ...BARRAGE, count: 400 }, laid, createRng(7));
    expect(aims).toHaveLength(400);
    for (const p of aims) expect(fromCore(p, 100, 30)).toBeLessThanOrEqual(15 + 1e-9);
    expect(Math.min(...aims.map(p => p.x))).toBeLessThan(10);
    expect(Math.max(...aims.map(p => p.x))).toBeGreaterThan(90);
    expect(aimsOf(BARRAGE, laid, createRng(3))).toEqual(aimsOf(BARRAGE, laid, createRng(3)));
  });

  it('draws its edge as a pillbox', () => {
    const edge = outlineOf(BARRAGE, layPattern(BARRAGE, { x: 0, y: 0 }, { x: 50, y: 0 }, 0))!;
    expect(edge.length).toBeGreaterThan(20);
    for (const p of edge) expect(fromCore(p, 100, 30)).toBeCloseTo(15, 6);
  });
});

describe('the HEAVY’s path B', () => {
  const heavy = (b: Balance) => b.assets.find(a => a.id === 'heavy')!;

  it('its first node turns the salvo into the barrage; the second fires 16 shells; the table is never edited', () => {
    const before = JSON.stringify(B);
    expect(heavy(withNode(B, TREES, 'heavy-barrage')).weapon.pattern).toEqual(BARRAGE);
    const both = withTrees(B, TREES, { trees: { heavy: { standard: true, path: 'b', depth: 2 } } });
    expect(heavy(both).weapon.pattern).toEqual({ ...BARRAGE, count: 16 });
    expect(JSON.stringify(B)).toBe(before);
  });

  it('a node replaces a part only with a part', () => {
    expect(() => setIn(heavy(B), 'weapon.radius', { shape: 'barrage' })).toThrow(/radius/);
    expect(() => setIn(heavy(B), 'weapon.pattern', 3)).toThrow(/pattern/);
  });

  it('an order lays its shells in the pillbox along the drag', () => {
    const b = withNode({ ...B, waves: undefined, fleet: undefined, spots: [] }, TREES, 'heavy-barrage');
    const s = newBattle([straightRoute(3000)], b, 1), a = s.fleet.find(q => q.template === 'heavy' || q.id === 'heavy') ?? heavy(b);
    expect(orderStrike(s, a, a.weapon, { x: 500, y: 0 }, { x: 500, y: 300 })).toBe(true);
    const k = s.strikes.at(-1)!;
    expect(k.aims).toHaveLength(12);
    // Laid north from the press: x across, y along.
    for (const p of k.aims) expect(fromCore({ x: p.y, y: p.x - 500 }, 100, 30)).toBeLessThanOrEqual(15 + 1e-9);
  });
});
