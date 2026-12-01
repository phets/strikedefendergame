/**
 * Buildings that can be destroyed (a video game's rules; the owner, 2026-12-01: docs/STRIKE-GAME-CONCEPT.md,
 * "Buildings"): hit points from size, a burst's damage times its weapon's structure factor, a nest dying with its house,
 * a destroyed house no one's place, and our team lost with the house the enemy's guns bring down.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, orderStrike, step, type Balance, type Battle } from '../src/rules/battle';
import { hpOf, hurtBuildings, isStanding, stageOf, structureAt, structuresOf, type BuildingsSpec, type Fallen, type Structure } from '../src/rules/buildings';
import { isFree } from '../src/rules/ground';
import { routeOf } from '../src/rules/road';

const SHIPPED = balance as unknown as Balance;
const T = SHIPPED.buildings!;
const run = (s: Battle, b: Balance, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, b); };

describe('a building’s hit points and damage', () => {
  it('come from its floor area, capped', () => {
    expect(hpOf(160, T)).toBe(Math.round(T.base + T.perFloor * 160));
    expect(hpOf(1e6, T)).toBe(T.cap);
    const list = structuresOf([[10, 20, 6, 160, 7]], T);
    expect(list).toEqual([{ index: 7, x: 10, y: 20, reach: 6, hp: hpOf(160, T) }]);
    // Looked up by index, the same object each time.
    expect(structureAt(list, 7)).toBe(list[0]);
    expect(structureAt(list, 8)).toBeUndefined();
  });
  it('take a burst that reaches the footprint, times the structure factor, and report what fell', () => {
    const list: Structure[] = [{ index: 1, x: 0, y: 0, reach: 8, hp: 300 }, { index: 2, x: 100, y: 0, reach: 8, hp: 300 }], wrecks = {}, fallen: Fallen = {};
    // A 30 m burst 35 m off the middle reaches an 8 m footprint; the far house is untouched.
    expect(hurtBuildings(list, wrecks, fallen, 12, { x: 35, y: 0 }, 30, 110, 1)).toEqual([]);
    expect(wrecks).toEqual({ 1: 110 });
    expect(hurtBuildings(list, wrecks, fallen, 12, { x: 35, y: 0 }, 30, 110, 0.25)).toEqual([]);
    expect(wrecks).toEqual({ 1: 137.5 });
    expect(hurtBuildings(list, wrecks, fallen, 12, { x: 0, y: 0 }, 30, 200, 1)).toEqual([1]);
    expect(isStanding(list, wrecks, 1)).toBe(false);
    // Its fall kept for the picture: when, and the burst's point.
    expect(fallen).toEqual({ 1: { t: 12, x: 0, y: 0 } });
    expect(isStanding(list, wrecks, 2)).toBe(true);
    // The anti-radar missile's factor is 0: never a building.
    expect(hurtBuildings(list, wrecks, fallen, 12, { x: 100, y: 0 }, 30, 999, 0)).toEqual([]);
  });
  it('show their stages by the share of hit points left', () => {
    const st: Structure = { index: 3, x: 0, y: 0, reach: 5, hp: 100 }, t: BuildingsSpec = { ...T, damaged: 0.6, burning: 0.25 };
    expect(stageOf(st, {}, t)).toBe('intact');
    expect(stageOf(st, { 3: 50 }, t)).toBe('damaged');
    expect(stageOf(st, { 3: 80 }, t)).toBe('burning');
    expect(stageOf(st, { 3: 100 }, t)).toBe('destroyed');
  });
});

describe('a destroyed building in the battle', () => {
  /** A road from the east; two houses by it at x = 2000 (building 5 and 6), the position far off. */
  const road = routeOf([[4000, 0], [0, 0]]);
  const spots = [{ id: 'h0', x: 2000, y: 60, heading: 0, kind: 'building' as const, building: 5 }, { id: 'h1', x: 2050, y: -80, heading: 0, kind: 'building' as const, building: 6 }];
  const structures: Structure[] = [{ index: 5, x: 2000, y: 60, reach: 6, hp: 400 }, { index: 6, x: 2050, y: -80, reach: 6, hp: 400 }];
  const table = (mixes: string[][], start: string[]): Balance => ({
    ...SHIPPED, fleet: { start }, spots, structures, position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
    waves: { first: 0, every: 1e9, mixes, growth: [], bonus: 0, bonusGrowth: 0, last: 1 },
  });

  it('takes the nest in it down with it, paid as a kill, and is no one’s place after', () => {
    const b = table([['bmp2', 't72']], ['heavy']), s = newBattle([road], b, 1);
    for (let k = 0; k < 400 * 50 && !s.vehicles.some(v => v.type === 'nest'); k++) step(s, b);
    const nest = s.vehicles.find(v => v.type === 'nest' && v.spot === 'h0')!;
    expect(nest).toBeDefined();
    const heavy = s.fleet.find(a => a.id === 'heavy')!, money = s.money, kills = s.kills;
    expect(orderStrike(s, heavy, heavy.weapon, { x: 2000, y: 60 }, { x: 2000, y: 60 })).toBe(true);
    run(s, b, heavy.weapon.toImpact + 1);
    expect(isStanding(b.structures, s.wrecks, 5)).toBe(false);
    expect(nest.hp).toBe(0);
    expect(s.kills).toBeGreaterThan(kills);
    expect(s.money).toBeGreaterThan(money);
    expect(isFree(s, 'h0')).toBe(false);
  });

  it('is denied to a squad: a BMP-2 drops into the houses still standing only', () => {
    const b = table([['bmp2']], []), s = newBattle([road], b, 1);
    s.wrecks[5] = 400;
    run(s, b, 400);
    expect(s.vehicles.filter(v => v.type === 'nest').map(v => v.spot)).toEqual(['h1']);
  });

  it('falls under the enemy’s guns at our team in it, and the team with it', () => {
    const b = { ...table([['t72']], []), units: SHIPPED.units }, s = newBattle([road], b, 1);
    const para = SHIPPED.units!.find(u => u.id === 'para')!;
    // A team that outlasts the house: its own hit points stay up while the house comes down.
    s.units.push({ id: 'u0', row: para.id, spot: 'h0', hp: 1e6, readyAt: 0, reloadAt: 1e9 });
    for (let k = 0; k < 900 * 50 && isStanding(b.structures, s.wrecks, 5); k++) step(s, b);
    expect(isStanding(b.structures, s.wrecks, 5)).toBe(false);
    expect(s.units[0]!.hp).toBe(0);
    // Worn down, not burst: its fall has a time and no point to throw it from.
    expect(s.fallen[5]).toMatchObject({ x: null, y: null });
    expect(s.fallen[5]!.t).toBeGreaterThan(0);
  });

  it('is copied with the battle, so a forecast never changes the real one', () => {
    const b = table([], ['heavy']), s = newBattle([road], b, 1);
    s.wrecks[6] = 10;
    const c = structuredClone({ ...s, rng: undefined, routes: [], cfg: undefined });
    c.wrecks[6] = 400;
    expect(s.wrecks[6]).toBe(10);
  });
});

describe('the empty houses destroyed (the spare-the-town star)', () => {
  const road = routeOf([[4000, 0], [0, 0]]);
  /** House 5 holds a place by the road; houses 7 and 8 are no one's place, beside it. */
  const spots = [{ id: 'h0', x: 2000, y: 60, heading: 0, kind: 'building' as const, building: 5 }];
  const structures: Structure[] = [{ index: 5, x: 2000, y: 60, reach: 6, hp: 100 }, { index: 7, x: 2030, y: 60, reach: 6, hp: 100 }, { index: 8, x: 3000, y: 900, reach: 6, hp: 100 }];
  const table: Balance = { ...SHIPPED, fleet: { start: ['heavy'] }, spots, structures, position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
    waves: { first: 1e9, every: 1e9, mixes: [[]], growth: [], bonus: 0, bonusGrowth: 0, last: 1 } };

  it('counts each empty house that falls, never a held one', () => {
    const s = newBattle([road], table, 1);
    // A nest stands in house 5: levelling it costs nothing; house 7 beside it is empty and counts.
    s.vehicles.push({ id: 'n', type: 'nest', route: 0, slot: 0, along: 0, hp: 120, reloadAt: 0, wave: 0, at: { x: 2000, y: 60 }, spot: 'h0' });
    const heavy = s.fleet.find(a => a.id === 'heavy')!;
    expect(orderStrike(s, heavy, heavy.weapon, { x: 2015, y: 60 }, { x: 2015, y: 60 })).toBe(true);
    run(s, table, heavy.weapon.toImpact + 1);
    expect(isStanding(table.structures, s.wrecks, 5)).toBe(false);
    expect(isStanding(table.structures, s.wrecks, 7)).toBe(false);
    expect(isStanding(table.structures, s.wrecks, 8)).toBe(true);
    expect(s.razed).toBe(1);
  });
});
