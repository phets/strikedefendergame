/**
 * The video game's tests: our ground units (src/rules/ground.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { forecastFriendly } from '../src/rules/forecast';
import { isLost } from '../src/rules/refusal';
import { newBattle, routesOf } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { isFree, placesNear, PLACE_REACH, placeUnit } from '../src/rules/ground';
import { play } from './support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { runFor, STEPS_PER_SECOND, straightRoute } from './support/battle';

// A video game's rules: our ground units on prepared spots, fighting by themselves; the enemy halts and fights them,
// its column queuing behind; our own strikes hurt them. A straight road from the east to the origin; a spot beside it,
// 1 km in from its end; the position far off, so nothing ends the battle.
const SHIPPED = balance as unknown as Balance;
/** The ground units the table had before the paratroopers (2026-11-28): the machinery they ran on (a unit on a spot that
 * fires, halts the column and is hurt by our strikes) is the paratroopers' in their houses now, so it is tested with them. */
const ROWS: NonNullable<Balance['units']> = [
  { id: 'antitank', name: 'ANTI-TANK', model: 'm3', shot: 'tow', fits: 'field', reach: 500, damage: 150, reload: 10, hp: 60, price: 800, delay: 10 },
  { id: 'tank', name: 'TANK', model: 'm1', shot: 'gun', fits: 'field', reach: 280, damage: 60, reload: 3, hp: 300, price: 1200, delay: 15 },
];
const spot = { id: 'a', x: 1000, y: 70, heading: Math.PI, kind: 'field' as const };
const table = (types: string[], extra: Partial<Balance> = {}): Balance => ({
  ...SHIPPED, waves: undefined, fleet: { start: ['light'] },
  column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, spots: [spot], units: ROWS, ...extra,
});
const route = straightRoute(3000);

describe('our ground units', () => {
  it('are placed on a free spot that fits them, for their price, and stand there after their delay', () => {
    const b = table([]), s = newBattle([route], b, 1), tank = b.units!.find(r => r.id === 'tank')!;
    s.money = tank.price - 1;
    expect(placeUnit(s, 'tank', 'a')).toBe(false);
    s.money = 5000;
    expect(placeUnit(s, 'tank', 'a')).toBe(true);
    expect(s.money).toBe(5000 - tank.price);
    expect(isFree(s, 'a')).toBe(false);
    expect(placeUnit(s, 'antitank', 'a')).toBe(false);
    expect(placeUnit(s, 'tank', 'nowhere')).toBe(false);
    expect(s.units[0]!.readyAt).toBeCloseTo(tank.delay, 6);
  });
  it('fire by themselves at the nearest vehicle in reach; a kill pays and names the unit', () => {
    const b = table(['zsu234']), s = newBattle([route], b, 1);
    s.money = 5000;
    placeUnit(s, 'antitank', 'a');
    const money = s.money;
    // Its shot kept for the picture: the unit, its target, when.
    let shot = null as (typeof s.unitShots)[number] | null;
    for (let k = 0; k < 200 * STEPS_PER_SECOND && !shot; k++) { stepBattle(s, b); shot = s.unitShots[0] ?? null; }
    expect(shot).toMatchObject({ unit: s.units[0]!.id, target: s.vehicles[0]!.id });
    runFor(s, b, 100);
    const v = s.vehicles[0]!;
    expect(v.hp).toBe(0);
    expect(v.by).toBe(s.units[0]!.id);
    expect(s.money).toBe(money + b.types.zsu234!.reward!);
  });
  it('the enemy halts and fights a unit in its reach, its column queuing behind; the unit gone, they drive on', () => {
    // Tanks only, with a weak tank of ours that cannot kill them quickly: the lead halts at its reach.
    const weak = { ...ROWS.find(r => r.id === 'tank')!, id: 'weak', damage: 1, hp: 400 };
    const b = table(['t72', 't72', 't72'], { units: [weak] }), s = newBattle([route], b, 1);
    s.money = 5000;
    placeUnit(s, 'weak', 'a');
    // (The lead reaches its 280 m reach of the spot about 144 s in, and takes about 20 s to destroy the unit.)
    runFor(s, b, 150);
    const [lead, second, third] = s.vehicles, reach = b.types.t72!.ground!.range;
    const at = vehiclePlace(s, lead!);
    expect(lead!.isHalted).toBe(true);
    expect(Math.hypot(at.x - spot.x, at.y - spot.y)).toBeLessThanOrEqual(reach + 1);
    expect(Math.hypot(at.x - spot.x, at.y - spot.y)).toBeGreaterThan(reach - b.column.speed * 0.1);
    // Jammed behind the halted lead: each closed up to the jam behind the one ahead, none passing (a crowd made by our
    // emplacement; src/rules/ground.ts queueMoves).
    const jam = b.column.jam ?? b.column.gap / 2;
    expect(lead!.along - second!.along).toBeCloseTo(jam, 6);
    expect(second!.along - third!.along).toBeCloseTo(jam, 6);
    expect(third!.isHalted).toBe(true);
    // The unit falls to their fire; they drive on.
    runFor(s, b, 25);
    expect(s.units[0]!.hp).toBe(0);
    expect(isFree(s, 'a')).toBe(true);
    const before = lead!.along;
    runFor(s, b, 5);
    expect(lead!.along).toBeGreaterThan(before + 30);
  });
  it('fight nothing at the map’s edge: a vehicle is fired at, and halts, only once it is the edge’s margin onto the map', () => {
    // A spot by the road's very start: the column comes onto the map right beside it.
    const nearEntry = { id: 'e', x: 2950, y: 70, heading: Math.PI, kind: 'field' as const };
    const b = table(['t72', 't72'], { spots: [nearEntry] }), s = newBattle([route], b, 1), edge = b.column.edge!;
    s.money = 5000;
    placeUnit(s, 'tank', 'e');
    let first = null as { along: number } | null;
    for (let k = 0; k < 60 * STEPS_PER_SECOND && !first; k++) {
      stepBattle(s, b);
      const q = s.unitShots[0];
      if (q) first = { along: s.vehicles.find(v => v.id === q.target)!.along };
      // (The lead halts to fight only past the edge; those queued behind it may wait nearer the edge.)
      const lead = s.vehicles[0];
      if (lead?.isHalted && lead.along < edge) expect.fail(`the lead halted at ${lead.along} m, inside the edge`);
    }
    expect(first).not.toBeNull();
    expect(first!.along).toBeGreaterThanOrEqual(edge);
  });
  it('are hurt by our own strikes landing on them, as the warning before the order said', () => {
    const b = table([]), s = newBattle([route], b, 1);
    s.money = 5000;
    placeUnit(s, 'antitank', 'a');
    runFor(s, b, 20);
    const light = s.fleet.find(a => a.id === 'light')!, hp = s.units[0]!.hp;
    // The warning before the order is what happens: the unit, and what it would lose.
    const shown = forecastFriendly(s, b, light, light.weapon, spot, spot);
    expect(shown.map(h => h.id)).toEqual([s.units[0]!.id]);
    expect(orderStrike(s, light, light.weapon, spot, spot)).toBe(true);
    runFor(s, b, 10);
    expect(s.units[0]!.hp).toBeLessThan(hp);
    expect(shown[0]!.loss).toBeCloseTo(hp - s.units[0]!.hp, 6);
    // A strike far off warns of nothing.
    runFor(s, b, 30);
    expect(forecastFriendly(s, b, light, light.weapon, { x: 2500, y: 0 }, { x: 2500, y: 0 })).toEqual([]);
  });
  it('play the same every time: the same orders, the same battle', () => {
    const once = () => {
      const b = table(['t72', 'zsu234', 't72']), s = newBattle([route], b, 7);
      s.money = 5000;
      placeUnit(s, 'tank', 'a');
      runFor(s, b, 240);
      return JSON.stringify({ v: s.vehicles.map(v => [v.along, v.hp]), u: s.units, money: s.money });
    };
    expect(once()).toBe(once());
  });
  it('never win alone: paratroopers dropped from the start and with every kill’s pay after, the position still falls', () => {
    const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')), routes = routesOf(roadGraph(net.roads), SHIPPED);
    const places = (JSON.parse(readFileSync('areas/pointalpha-1985/houses.json', 'utf8')) as { places: [number, number, number][] }).places;
    const b: Balance = { ...SHIPPED, spots: placesNear(routes, places, PLACE_REACH) };
    for (const seed of [3, 4]) {
      const s = newBattle(routes, b, seed), c130 = b.assets.find(a => a.weapon.drop)!;
      // A C-130 and two drops' worth at the start; after that only what their kills pay.
      s.money = c130.price! + 2 * c130.weapon.drop!.cost;
      for (let k = 0; k < 25 * 60 * STEPS_PER_SECOND && !isLost(s); k++) { stepBattle(s, b); if (k % STEPS_PER_SECOND === 0) play(s, b, 'unitsOnly'); }
      expect(s.units.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(isLost(s), `seed ${seed}`).toBe(true);
    }
  });
});
