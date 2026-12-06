/**
 * The orders' wiring (src/game/orderPanel.ts) in the strike video game: a card's callsign as the marks write it, and a
 * pass's forecast as the order draws it (its path from where it comes in to where it leaves, its time to impact, the
 * launch point only for a guided weapon).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightAt, flightEnd } from '../src/rules/air';
import { forecastPass } from '../src/rules/forecast';
import { newBattle } from '../src/rules/state';
import type { AssetSpec, Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { PATH_STEP_M } from '../src/ui/order';
import { callsignOf, passView } from '../src/game/orderPanel';

const table: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const asset = (id: string): AssetSpec => table.assets.find(a => a.id === id)!;
/** The forecast of asset `id`'s pass drawn north over the origin in a fresh battle. */
const forecastOf = (id: string) => {
  const s = newBattle([routeOf([[300, 0], [0, 0]])], table, 1), a = asset(id);
  return forecastPass(s, table, a, a.weapon, { x: 0, y: 0 }, { x: 0, y: 200 })!;
};

describe('callsignOf', () => {
  it('writes an aircraft\'s whole name and a battery\'s first word', () => {
    expect(callsignOf({ ...asset('hog'), name: 'HOG 1' })).toBe('HOG 1');
    expect(callsignOf({ ...asset('light'), name: 'LIGHT battery 2' })).toBe('LIGHT');
  });
});

describe('passView', () => {
  it('draws the pass from where it comes in to where it leaves, a point every PATH_STEP_M', () => {
    const f = forecastOf('hog'), v = passView(f, asset('hog').weapon), fl = f.flight;
    expect(v.from).toEqual(fl.from);
    expect(v.to).toEqual(flightEnd(fl));
    expect(v.path).toHaveLength(Math.ceil((fl.speed * (fl.endAt - fl.t0)) / PATH_STEP_M) + 1);
    expect(v.path[0]).toEqual(flightAt(fl, fl.t0));
    expect(v.path[v.path.length - 1]).toEqual(flightAt(fl, fl.endAt));
    expect(v.impactIn).toBeCloseTo(f.impactAt - fl.t0, 9);
    expect(v.loss).toBe(f.loss);
    expect(v.launch).toBeUndefined();
  });
  it('marks a guided weapon\'s launch where it is let go', () => {
    // (A guided weapon needs a vehicle to take for its own forecast: the HOG's pass, drawn as if its weapon were guided.)
    const f = forecastOf('hog'), v = passView(f, { ...asset('hog').weapon, guided: asset('viper').weapon.guided! });
    expect(v.launch).toEqual(flightAt(f.flight, f.flight.releaseAt));
  });
});
