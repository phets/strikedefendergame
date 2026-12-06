/**
 * The bots' careful-of-the-town mode (a video game's balance runs; the lead, 2026-12-01, for the spare-the-town star):
 * a bot playing with `spare` never orders a strike one of whose hits could reach an empty house standing, and so razes
 * none, where the same bot without it does.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { play, reachesEmptyHouse } from './support/bot';
import type { Structure } from '../src/rules/buildings';
import { STEPS_PER_SECOND, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
/** A road from the east to the position at the origin; a row of houses beside it, 25 m off, every 50 m from x = 3500 to
 * 5000 (a village where the column comes in, where the bots meet it); house 0 holds a place. */
const road = straightRoute(5000);
const houses: Structure[] = Array.from({ length: 31 }, (_, k) => ({ index: k, x: 3500 + 50 * k, y: 25, reach: 6, hp: 300 }));
const table = (start: string[]): Balance => ({
  ...SHIPPED, fleet: { start }, structures: houses, spots: [{ id: 'h0', x: 3500, y: 25, heading: 0, kind: 'building', building: 0 }],
  position: { x: 0, y: 0, radius: 60, hold: 1e9, drain: 0 }, entries: [[5000, 0]],
  waves: { first: 0, every: 60, mixes: [['t72', 't72', 't72']], growth: [], bonus: 0, bonusGrowth: 0, last: 3 },
});

describe('a bot sparing the town', () => {
  const s = newBattle([road], table(['heavy', 'weasel']), 1), heavy = s.fleet.find(a => a.id === 'heavy')!, weasel = s.fleet.find(a => a.id === 'weasel')!;
  it('sees whether a strike laid could reach an empty house: its hits’ areas against the houses’ footprints', () => {
    expect(reachesEmptyHouse(s, heavy, heavy.weapon, { x: 4000, y: 0 }, { x: 3900, y: 0 })).toBe(true);
    expect(reachesEmptyHouse(s, heavy, heavy.weapon, { x: 1500, y: 0 }, { x: 1400, y: 0 })).toBe(false);
    // The anti-radar missile never hurts a building.
    expect(reachesEmptyHouse(s, weasel, weasel.weapon, { x: 4000, y: 0 }, { x: 3900, y: 0 })).toBe(false);
  });
  it('counts a held house as no empty one, and a fallen one as gone', () => {
    const t = newBattle([road], table(['heavy']), 1);
    t.units.push({ id: 'u0', row: 'para', spot: 'h0', hp: 200, readyAt: 0, reloadAt: 0 });
    for (let k = 1; k < houses.length; k++) t.wrecks[k] = 300;
    expect(reachesEmptyHouse(t, heavy, heavy.weapon, { x: 3500, y: 0 }, { x: 3450, y: 0 })).toBe(false);
  });

  /** Plays the battle as `careful` for `seconds`, sparing or not; the empty houses it razed. */
  const razed = (spare: boolean, seconds = 400) => {
    const b = table(['heavy', 'pig', 'light']), t: Battle = newBattle([road], b, 1);
    t.money = 0;
    for (let k = 0; k < seconds * STEPS_PER_SECOND; k++) { stepBattle(t, b); if (k % STEPS_PER_SECOND === 0) play(t, b, 'careful', spare); }
    return { razed: t.razed, kills: t.kills };
  };
  it('razes no empty house where the same bot without it razes some, and kills less for it', () => {
    const plain = razed(false), spare = razed(true);
    expect(plain.razed).toBeGreaterThan(0);
    expect(spare.razed).toBe(0);
    expect(spare.kills).toBeLessThanOrEqual(plain.kills);
  });
});
