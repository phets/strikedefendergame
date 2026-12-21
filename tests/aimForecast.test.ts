/**
 * The aim's preview by dead reckoning (in the strike video game; src/game/aimForecast.ts): where every unit goes on
 * in a straight line, as on a straight road, the preview says what the rules' full forecast (src/rules/forecast.ts,
 * which runs copies of the battle) says, and it leaves the battle as it was.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { forecastFriendly, forecastPass } from '../src/rules/forecast';
import { placeUnit } from '../src/rules/ground';
import type { Balance } from '../src/rules/spec';
import { addToFleet, newBattle, type Battle } from '../src/rules/state';
import { vehiclePlace } from '../src/rules/vehicles';
import { previewFriendly, previewPass } from '../src/game/aimForecast';
import { measure, runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const ROWS: NonNullable<Balance['units']> = [
  { id: 'tank', name: 'TANK', model: 'm1', shot: 'gun', fits: 'field', reach: 280, damage: 60, reload: 3, hp: 300, price: 1200, delay: 15 },
];
const spot = { id: 'a', x: 1000, y: 70, heading: Math.PI, kind: 'field' as const };
const table = (types: string[]): Balance => ({
  ...SHIPPED, waves: undefined, fleet: { start: ['light'] },
  column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, spots: [spot], units: ROWS,
});
/** No unit off the roads: no measured velocity. */
const STILL = () => ({ x: 0, y: 0 });
/** The fleet's aircraft of type `id`, joined. */
const aircraft = (s: Battle, b: Balance, id: string) => addToFleet(s, b.assets.find(a => a.id === id)!);
const idsOf = (f: { hot: { by: { id: string }[] }[] } | null) => [...new Set(f?.hot.flatMap(h => h.by.map(q => q.id)) ?? [])].sort();

describe('the aim preview by dead reckoning', () => {
  it('costs a pass over a column on a straight road what the rules forecast', () => {
    const b = table(['t72', 'zsu234', 'sa9']), s = newBattle([straightRoute(6000)], b, 3);
    runFor(s, b, 29);
    const seen = measure(s, b), hog = aircraft(s, b, 'hog'), lead = vehiclePlace(s, s.vehicles[0]!), at = { x: lead.x - 300, y: lead.y }, to = { x: lead.x - 450, y: lead.y };
    const rules = forecastPass(s, b, hog, hog.weapon, at, to), shown = previewPass(s, b, hog, hog.weapon, at, to, seen);
    expect(rules!.loss).toBeGreaterThan(0);
    expect(shown!.loss).toBeCloseTo(rules!.loss, 0);
    expect(shown!.isDown).toBe(rules!.isDown);
    expect(idsOf(shown)).toEqual(idsOf(rules));
    expect(shown!.impactAt).toBeCloseTo(rules!.impactAt, 6);
  });
  it('counts an anti-aircraft vehicle that drives onto the map during the pass: standing at its road\'s start, none of its movement seen yet', () => {
    const b = table(['t72', 'zsu234']), s = newBattle([straightRoute(6000)], b, 3);
    runFor(s, b, 1);
    const seen = measure(s, b), aa = s.vehicles.find(v => v.type === 'zsu234')!;
    expect(aa.along).toBeLessThan(0);
    const hog = aircraft(s, b, 'hog'), at = { x: 5600, y: 0 }, to = { x: 5450, y: 0 };
    const rules = forecastPass(s, b, hog, hog.weapon, at, to), shown = previewPass(s, b, hog, hog.weapon, at, to, seen);
    expect(idsOf(rules)).toContain(aa.id);
    expect(idsOf(shown)).toEqual(idsOf(rules));
    // (No road's heading in the reckoning, the owner's of 2026-12-21: it is reckoned where it comes on, so its fire
    // differs a little from the rules', which drive it on down its road.)
    expect(shown!.loss).toBeGreaterThan(0);
    expect(Math.abs(shown!.loss - rules!.loss)).toBeLessThan(0.15 * rules!.loss);
  });
  it('warns of the hits on our own unit what the rules forecast', () => {
    const b = table([]), s = newBattle([straightRoute(3000)], b, 1);
    s.money = 5000;
    placeUnit(s, 'tank', 'a');
    runFor(s, b, 20);
    const light = s.fleet.find(a => a.id === 'light')!, on = { x: spot.x, y: spot.y };
    const rules = forecastFriendly(s, b, light, light.weapon, on, on), shown = previewFriendly(s, b, light, light.weapon, on, on, STILL);
    expect(rules.length).toBe(1);
    expect(shown.map(h => h.id)).toEqual(rules.map(h => h.id));
    expect(shown[0]!.loss).toBeCloseTo(rules[0]!.loss, 6);
    expect(previewFriendly(s, b, light, light.weapon, { x: 2500, y: 0 }, { x: 2500, y: 0 }, STILL)).toEqual([]);
  });
  it('leaves the battle as it was', () => {
    const b = table(['t72', 'zsu234']), s = newBattle([straightRoute(6000)], b, 3);
    runFor(s, b, 30);
    const hog = aircraft(s, b, 'hog'), was = JSON.stringify({ ...s, rng: s.rng.state });
    previewPass(s, b, hog, hog.weapon, { x: 5000, y: 0 }, { x: 4850, y: 0 }, STILL);
    previewFriendly(s, b, hog, hog.weapon, { x: 5000, y: 0 }, { x: 4850, y: 0 }, STILL);
    expect(JSON.stringify({ ...s, rng: s.rng.state })).toBe(was);
  });
});
