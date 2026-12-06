/**
 * The UAZ-469 scout (a video game's rules; the owner, 2026-12-01): the fastest and most fragile enemy vehicle, first
 * down the road, with a machine gun's short reach and no smoke.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { driveSpeed } from '../src/rules/vehicles';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const T = SHIPPED.types;

describe('the UAZ scout', () => {
  it('is the fastest and the most fragile of the enemy’s vehicles, with no smoke', () => {
    const uaz = T.uaz!;
    for (const [id, t] of Object.entries(T)) {
      if (id === 'uaz' || id === 'nest') continue;
      expect(uaz.speed ?? 1, id).toBeGreaterThan(t.speed ?? 1);
      expect(uaz.hp, id).toBeLessThan(t.hp);
    }
    expect(uaz.smoke).toBeUndefined();
    expect(uaz.aa).toBeUndefined();
    expect(uaz.ground!.range).toBeLessThan(T.t72!.ground!.range);
  });

  it('runs ahead of the tanks of its wave and dies to one cannon hit', () => {
    const road = straightRoute(5000);
    const b: Balance = { ...SHIPPED, fleet: { start: ['hog'] }, position: { x: 0, y: 0, radius: 50, hold: 1e9, drain: 0 }, entries: [[5000, 0]],
      waves: { first: 0, every: 1e9, mixes: [['uaz', 't72']], growth: [], bonus: 0, bonusGrowth: 0, last: 1 } };
    const s: Battle = newBattle([road], b, 1);
    expect(driveSpeed(b, { ...s.vehicles[0]!, type: 'uaz', wave: 0 } as never)).toBeCloseTo(b.column.speed * T.uaz!.speed!, 6);
    runFor(s, b, 120);
    const [scout, tank] = s.vehicles;
    expect(scout!.along).toBeGreaterThan(tank!.along + 300);
    // The HOG's 30 mm (30 a round) kills it in one hit: its hit points are under one round.
    expect(T.uaz!.hp).toBeLessThanOrEqual(SHIPPED.assets.find(a => a.id === 'hog')!.weapon.damage);
  });
});
