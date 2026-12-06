/**
 * Smoke (a video game's rules; the owner, 2026-11-30): the BTR-80 fires its smoke once when a hit lands near it; inside
 * the cloud no vehicle has a forecast (the aim's ghosts leave it out), no guided call takes one, and the bots aim at
 * where it is; out of it, the forecast is back.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { guidedTarget } from '../src/rules/refusal';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { placeAfter, seenPlaceAfter, vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { catchOf } from '../src/rules/catch';
import { isInSmoke } from '../src/rules/smoke';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const road = straightRoute(4000);
/** One wave of a T-72, a BTR-80 and a T-72 down the road; every asset in the fleet. */
const table: Balance = {
  ...SHIPPED, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  waves: { first: 0, every: 1e9, mixes: [['t72', 'btr80', 't72']], growth: [], bonus: 0, bonusGrowth: 0, last: 1 },
};
/** A battle whose column is well on the map, and a light salvo laid 100 m off the road beside where the BTR-80 will be. */
const smoked = () => {
  const s = newBattle([road], table, 1);
  runFor(s, table, 60);
  const btr = s.vehicles.find(v => v.type === 'btr80')!, light = s.fleet.find(a => a.id === 'light')!;
  const p = placeAfter(s, table, btr, light.weapon.toImpact), at = { x: p.x, y: p.y + 100 };
  expect(orderStrike(s, light, light.weapon, at, at)).toBe(true);
  runFor(s, table, light.weapon.toImpact + 0.5);
  return { s, btr };
};

describe('smoke', () => {
  it('a hit near the BTR-80 sets off its cloud, once, where it stands; it is not hurt', () => {
    const { s, btr } = smoked();
    expect(s.smokes).toHaveLength(1);
    expect(btr.hp).toBe(table.types.btr80!.hp);
    expect(btr.hasSmoked).toBe(true);
  });

  it('in the cloud: no ghost, no guided pick, the bots aim where it is', () => {
    const { s, btr } = smoked(), heavy = s.fleet.find(a => a.id === 'heavy')!, here = vehiclePlace(s, btr);
    expect(isInSmoke(s, here)).toBe(true);
    const ghosts = catchOf(s, heavy, heavy.weapon, here, here).ghosts.map(g => g.id);
    expect(ghosts).not.toContain(btr.id);
    expect(guidedTarget(s, here)?.id).not.toBe(btr.id);
    expect(seenPlaceAfter(s, table, btr, 8)).toEqual(here);
  });

  it('out of the cloud its forecast is back', () => {
    const { s, btr } = smoked(), heavy = s.fleet.find(a => a.id === 'heavy')!;
    runFor(s, table, 41);
    const here = vehiclePlace(s, btr);
    expect(isInSmoke(s, here)).toBe(false);
    expect(catchOf(s, heavy, heavy.weapon, here, here).ghosts.map(g => g.id)).toContain(btr.id);
  });

  it('a vehicle without smoke fires none', () => {
    const b: Balance = { ...table, waves: { ...table.waves!, mixes: [['t72', 't72']] } }, s = newBattle([road], b, 1);
    runFor(s, b, 60);
    const light = s.fleet.find(a => a.id === 'light')!, p = vehiclePlace(s, s.vehicles[0]!), at = { x: p.x, y: p.y + 100 };
    orderStrike(s, light, light.weapon, at, at);
    runFor(s, b, light.weapon.toImpact + 0.5);
    expect(s.smokes ?? []).toEqual([]);
  });
});
