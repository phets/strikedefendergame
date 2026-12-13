/**
 * Buildings that can be destroyed (a video game's rules; the owner, 2026-12-01: docs/STRIKE-GAME-CONCEPT.md,
 * "Buildings"): hit points from size, a burst's damage times its weapon's structure factor, a nest dying with its house,
 * a destroyed house no one's place, and our team lost with the house the enemy's guns bring down.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { hpOf, hurtBuildings, isStanding, stageOf, WALL_SHARE, structureAt, structuresOf, wearBuilding, type BuildingsSpec, type Fallen, type Staged, type Structure } from '../src/rules/buildings';
import { isFree } from '../src/rules/ground';
import { runFor, STEPS_PER_SECOND, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const T = SHIPPED.buildings!;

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
  it('a bomb’s blast by distance from the walls: a Mk 82 fells a house only on it or a few feet off, a Mk 84 everything near; the cannon only chips', () => {
    // (The owner, 2026-12-02: "a single mk82 can only knock down a house if it enters through the roof and explodes
    // inside, or if it explodes within a few feet of the house"; a Mk 84 obliterates it and leaves its neighbours
    // rubble. A 2-storey 10 x 12 m house, its walls about 5.5 m from its middle.)
    const weapon = (id: string) => SHIPPED.assets.map(a => a.weapon).find(w => w.id === id)!;
    const stageAfter = (id: string, wall: number) => {
      const w = weapon(id), st: Structure = { index: 1, x: 0, y: 0, reach: 8, hp: hpOf(2 * 10 * 12, T) }, wrecks = {};
      hurtBuildings([st], wrecks, {}, 1, { x: st.reach * WALL_SHARE + wall, y: 0 }, w.radius, w.damage, w.structure ?? 1, undefined, w.blast);
      return stageOf(st, wrecks, T);
    };
    expect(['mk82se', 'mk84'].map(id => stageAfter(id, 0))).toEqual(['destroyed', 'destroyed']);
    expect(stageAfter('mk82se', 2)).toBe('destroyed');
    expect(stageAfter('mk82se', 8)).toBe('damaged');
    expect(stageAfter('mk82se', 20)).toBe('intact');
    expect(stageAfter('mk84', 20)).toBe('destroyed');
    expect(stageAfter('mk84', 45)).toBe('burning');
    expect(stageAfter('mk84', 80)).toBe('intact');
    // The guns' shells (the lead, 2026-12-02): a 105 mm fells a light building (a shed, 60 m² of floor) only on a direct
    // hit and damages it a few metres off; an 8-inch fells the house on or a metre or two off, damages it to about 9 m.
    const light = (id: string, wall: number) => {
      const w = weapon(id), st: Structure = { index: 3, x: 0, y: 0, reach: 6, hp: hpOf(60, T) }, wrecks = {};
      hurtBuildings([st], wrecks, {}, 1, { x: st.reach * WALL_SHARE + wall, y: 0 }, w.radius, w.damage, w.structure ?? 1, undefined, w.blast);
      return stageOf(st, wrecks, T);
    };
    expect([light('m102', 0), light('m102', 3), light('m102', 6)]).toEqual(['destroyed', 'damaged', 'intact']);
    expect(stageAfter('m102', 0)).toBe('damaged');
    expect([stageAfter('m110', 1), stageAfter('m110', 6), stageAfter('m110', 12)]).toEqual(['destroyed', 'damaged', 'intact']);
    // The cannon: twenty rounds on it leave it standing.
    const gau = weapon('gau8'), st: Structure = { index: 2, x: 0, y: 0, reach: 8, hp: hpOf(240, T) }, wrecks = {};
    for (let k = 0; k < 20; k++) hurtBuildings([st], wrecks, {}, k, { x: 0, y: 0 }, gau.radius, gau.damage, gau.structure ?? 1, undefined, gau.blast);
    expect(isStanding([st], wrecks, 2)).toBe(true);
  });
  it('keep when each stage was crossed and from where, so the picture plays parts crumbling before the fall', () => {
    const list: Structure[] = [{ index: 4, x: 0, y: 0, reach: 8, hp: 1000 }], wrecks = {}, fallen: Fallen = {}, staged: Staged = {}, book = { staged, spec: T };
    const at = (share: number) => 1000 * (1 - share) + 1;
    // A burst that only damages it: its damaged stage, at its time and point.
    hurtBuildings(list, wrecks, fallen, 5, { x: 3, y: 4 }, 30, at(T.damaged), 1, book);
    expect(staged).toEqual({ 4: { damaged: { t: 5, x: 3, y: 4 } } });
    // The enemy's fire wears it into burning: no burst point; the damaged stage kept as it was.
    wearBuilding(list, wrecks, fallen, 9, 4, at(T.burning) - at(T.damaged), book);
    expect(staged[4]).toEqual({ damaged: { t: 5, x: 3, y: 4 }, burning: { t: 9, x: null, y: null } });
    // Another burst crosses no stage: nothing new.
    hurtBuildings(list, wrecks, fallen, 11, { x: 0, y: 0 }, 30, 1, 1, book);
    expect(staged[4]!.burning!.t).toBe(9);
    // One burst through both stages at once records both at its time.
    const one: Staged = {};
    hurtBuildings([{ ...list[0]!, index: 6 }], {}, {}, 2, { x: 1, y: 1 }, 30, at(T.burning), 1, { staged: one, spec: T });
    expect(one).toEqual({ 6: { damaged: { t: 2, x: 1, y: 1 }, burning: { t: 2, x: 1, y: 1 } } });
  });

  it('a Mk 82 a few metres off a house leaves it damaged; a second there sets it burning; one on the roof fells it', () => {
    const w = SHIPPED.assets.map(a => a.weapon).find(q => q.id === 'mk82se')!, staged: Staged = {}, wrecks = {}, st: Structure = { index: 1, x: 0, y: 0, reach: 8, hp: hpOf(240, T) };
    const hit = (wall: number) => hurtBuildings([st], wrecks, {}, 1, { x: st.reach * WALL_SHARE + wall, y: 0 }, w.radius, w.damage, w.structure ?? 1, { staged, spec: T }, w.blast);
    expect(hit(8)).toEqual([]);
    expect(Object.keys(staged[1]!)).toEqual(['damaged']);
    expect(hit(8)).toEqual([]);
    expect(Object.keys(staged[1]!).sort()).toEqual(['burning', 'damaged']);
    expect(hit(0)).toEqual([1]);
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
  const road = straightRoute(4000);
  const spots = [{ id: 'h0', x: 2000, y: 60, heading: 0, kind: 'building' as const, building: 5 }, { id: 'h1', x: 2050, y: -80, heading: 0, kind: 'building' as const, building: 6 }];
  const structures: Structure[] = [{ index: 5, x: 2000, y: 60, reach: 6, hp: 400 }, { index: 6, x: 2050, y: -80, reach: 6, hp: 400 }];
  const table = (mixes: string[][], start: string[]): Balance => ({
    ...SHIPPED, fleet: { start }, spots, structures, position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
    waves: { first: 0, every: 1e9, mixes, growth: [], bonus: 0, bonusGrowth: 0, last: 1 },
  });

  it('takes the nest in it down with it, paid as a kill, and is no one’s place after', () => {
    // (A BUFF's Mk 84s: a bomb's blast fells what lies within its first ring, src/rules/buildings.ts.)
    const b = table([['bmp2', 't72']], ['buff']), s = newBattle([road], b, 1);
    for (let k = 0; k < 400 * STEPS_PER_SECOND && !s.vehicles.some(v => v.type === 'nest'); k++) stepBattle(s, b);
    const nest = s.vehicles.find(v => v.type === 'nest' && v.spot === 'h0')!;
    expect(nest).toBeDefined();
    const buff = s.fleet.find(a => a.id === 'buff')!, money = s.money, kills = s.kills;
    expect(orderStrike(s, buff, buff.weapon, { x: 1900, y: 60 }, { x: 2100, y: 60 })).toBe(true);
    runFor(s, b, buff.weapon.toImpact + 1);
    expect(isStanding(b.structures, s.wrecks, 5)).toBe(false);
    expect(nest.hp).toBe(0);
    expect(s.kills).toBeGreaterThan(kills);
    expect(s.money).toBeGreaterThan(money);
    expect(isFree(s, 'h0')).toBe(false);
  });

  it('is denied to a squad: a BMP-2 drops into the houses still standing only', () => {
    const b = table([['bmp2']], []), s = newBattle([road], b, 1);
    s.wrecks[5] = 400;
    runFor(s, b, 400);
    expect(s.vehicles.filter(v => v.type === 'nest').map(v => v.spot)).toEqual(['h1']);
  });

  it('falls under the enemy’s guns at our team in it, and the team with it', () => {
    // (A team in a building, as the rules for our units on building places hold it: src/rules/ground.ts.)
    const team = { id: 'team', name: 'TEAM', model: '', shot: 'tow' as const, fits: 'building' as const, reach: 350, damage: 60, reload: 6, hp: 200, price: 0, delay: 0 };
    const b = { ...table([['t72']], []), units: [team] }, s = newBattle([road], b, 1);
    // A team that outlasts the house: its own hit points stay up while the house comes down.
    s.units.push({ id: 'u0', row: team.id, spot: 'h0', hp: 1e6, readyAt: 0, reloadAt: 1e9 });
    for (let k = 0; k < 900 * STEPS_PER_SECOND && isStanding(b.structures, s.wrecks, 5); k++) stepBattle(s, b);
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
  const road = straightRoute(4000);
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
    runFor(s, table, heavy.weapon.toImpact + 1);
    expect(isStanding(table.structures, s.wrecks, 5)).toBe(false);
    expect(isStanding(table.structures, s.wrecks, 7)).toBe(false);
    expect(isStanding(table.structures, s.wrecks, 8)).toBe(true);
    expect(s.razed).toBe(1);
  });
});
