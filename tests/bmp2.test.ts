/**
 * The BMP-2's dismounts (a video game's rules; the owner, 2026-11-30): it drops its squad
 * into the buildings it reaches, which become nests (anti-aircraft that stand in their building, take it from our
 * paratroopers and must be knocked out for the wave to be beaten); knocked out before, it drops nothing.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { driveSpeed, speedOf, vehiclePlace } from '../src/rules/vehicles';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import type { Battle, Vehicle } from '../src/rules/state';
import { isFree } from '../src/rules/ground';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const road = straightRoute(4000);
/** Three houses by the road at x = 2000, and one far off it. */
const spots = [
  { id: 'h0', x: 2000, y: 60, heading: 0, kind: 'building' as const },
  { id: 'h1', x: 2050, y: -80, heading: 0, kind: 'building' as const },
  { id: 'h2', x: 1950, y: 150, heading: 0, kind: 'building' as const },
  { id: 'h3', x: 1000, y: 900, heading: 0, kind: 'building' as const },
];
/** One wave of a BMP-2 and a T-72 down the road, past the houses. */
const table: Balance = {
  ...SHIPPED, fleet: { start: [] }, spots, position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  waves: { first: 0, every: 1e9, mixes: [['bmp2', 't72']], growth: [], bonus: 0, bonusGrowth: 0, last: 1 },
};
const nestsOf = (s: Battle) => s.vehicles.filter(v => v.type === 'nest');

describe('the BMP-2’s dismounts', () => {
  it('drops its squad into the two nearest houses it reaches; they stay there and take them', () => {
    const b = table, s = newBattle([road], b, 1);
    runFor(s, b, 400);
    const nests = nestsOf(s);
    expect(nests.map(n => n.spot).sort()).toEqual(['h0', 'h1']);
    for (const n of nests) {
      expect(vehiclePlace(s, n)).toMatchObject({ x: spots.find(p => p.id === n.spot)!.x, y: spots.find(p => p.id === n.spot)!.y });
      expect(speedOf(s, b, n)).toBe(0);
      expect(isFree(s, n.spot!)).toBe(false);
    }
    expect(isFree(s, 'h2')).toBe(true);
    // The BMP-2 drove on, empty; it drops nothing more.
    expect(s.vehicles.find(v => v.type === 'bmp2')!.along).toBeGreaterThan(3000);
  });

  it('the wave is beaten only once its nests are knocked out', () => {
    const b = table, s = newBattle([road], b, 1);
    runFor(s, b, 400);
    for (const v of s.vehicles.filter(q => q.type !== 'nest')) v.hp = 0;
    runFor(s, b, 1);
    expect(s.beaten).toEqual([]);
    for (const n of nestsOf(s)) n.hp = 0;
    runFor(s, b, 1);
    expect(s.beaten).toEqual([0]);
    // A nest knocked out frees its house.
    expect(isFree(s, 'h0')).toBe(true);
  });

  it('a nest is a low-band missile site, under the SA-9', () => {
    expect(SHIPPED.types.nest!.aa).toMatchObject({ kind: 'missile' });
    expect(SHIPPED.types.nest!.aa!.ceiling).toBeLessThan(SHIPPED.types.sa9!.aa!.ceiling);
  });

  it('knocked out before it reaches the houses, it drops nothing', () => {
    const b = table, s = newBattle([road], b, 1);
    runFor(s, b, 30);
    s.vehicles.find(v => v.type === 'bmp2')!.hp = 0;
    runFor(s, b, 400);
    expect(nestsOf(s)).toEqual([]);
  });

  it('drives faster than the column, a T-72 behind it slower', () => {
    expect(driveSpeed(table, { type: 'bmp2', wave: 9 } as Vehicle)).toBeCloseTo(1.3 * driveSpeed(table, { type: 't72', wave: 9 } as Vehicle));
  });
});
