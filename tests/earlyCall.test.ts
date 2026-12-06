/**
 * The video game's tests: the early call, and the stars called early (src/rules/earlyCall.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { STEP } from '../src/rules/clock';
import { chase, DARE_SAFE_M } from './support/bot';
import { callEarly, earlyBonus, EARLY_MIN_S, isCallOpen } from '../src/rules/earlyCall';
import { metStarsOf } from '../src/rules/stars';
import { newTally, watch, type Tally } from '../src/rules/tally';
import { straightRoute } from './support/battle';

// A video game's rules: the early call and the two stars it brings (early, overlap). The tests' own small table: one
// road of 1,000 m into a position; vehicles at 10 m/s; the first wave at 20 s, then one every 30 s, three in all; a
// wave's bonus 100 (+50 a wave); the early share 1.
const route = straightRoute(1000);
const T: Balance = {
  column: { types: ['tank'], gap: 40, speed: 10, body: 5, every: 1e9, firstAt: 1 },
  types: { tank: { hp: 100 } },
  position: { x: 0, y: 0, radius: 100, hold: 1e6, drain: 1 },
  entries: [[1000, 0]],
  assets: [],
  waves: { first: 20, every: 30, mixes: [['tank', 'tank'], ['tank'], ['tank']], growth: [], bonus: 100, bonusGrowth: 50, early: 1, last: 3 },
  economy: { start: 0 },
};
const withWaves = (w: Partial<NonNullable<Balance['waves']>>): Balance => ({ ...T, waves: { ...T.waves!, ...w } });

/** Steps the battle to game time `until`, s, the tally watching. */
function runTo(s: Battle, b: Balance, until: number, t?: Tally): void {
  while (s.time < until - 1e-9) { stepBattle(s, b); if (t) watch(t, s, b); }
}
/** Knocks out every vehicle sent (the field cleared by hand: the call reads only the hit points). */
const clearField = (s: Battle) => { for (const v of s.vehicles) v.hp = 0; };

describe('the early call', () => {
  it('is open on a clear field before the first wave, and pays its bonus pro rata of the time skipped', () => {
    const s = newBattle([route], T, 1);
    expect(isCallOpen(s, T)).toBe(true);
    // 20 s of the first wave's 20 s gap left: its whole bonus, 100.
    expect(earlyBonus(s, T)).toBe(100);
    expect(callEarly(s, T)).toBe(100);
    expect(s.money).toBe(100);
    expect(s.called).toEqual([0]);
    expect(s.earned.at(-1)).toMatchObject({ amount: 100, x: 0, y: 0 });
    stepBattle(s, T);
    expect(s.sent).toBe(1);
    // Every later wave moves up with it: the next one a full gap after the call (at 0 s, not 20 s).
    expect(s.nextColumn).toBeCloseTo(30, 9);
  });

  it('is closed while any vehicle sent still runs or waits at its entry, and opens once all are knocked out', () => {
    const s = newBattle([route], T, 1);
    runTo(s, T, 21);
    expect(s.sent).toBe(1);
    expect(isCallOpen(s, T)).toBe(false);
    expect(callEarly(s, T)).toBeNull();
    expect(s.money).toBe(0);
    clearField(s);
    expect(isCallOpen(s, T)).toBe(true);
    // Wave 1 is due at 50 s: 29 s of its 30 s gap left, its bonus 150 → 145.
    expect(earlyBonus(s, T)).toBe(Math.round((150 * (50 - s.time)) / 30));
  });

  it('is closed with EARLY_MIN_S or less left, after the last wave, with no share, and once the battle is lost', () => {
    const s = newBattle([route], T, 1);
    runTo(s, T, 20 - EARLY_MIN_S + STEP);
    expect(isCallOpen(s, T)).toBe(false);
    expect(earlyBonus(s, T)).toBe(0);
    for (const b of [withWaves({ early: 0 }), withWaves({ early: undefined })]) expect(isCallOpen(newBattle([route], b, 1), b)).toBe(false);
    const done = newBattle([route], T, 1);
    runTo(done, T, 81);
    expect(done.sent).toBe(3);
    clearField(done);
    expect(done.nextColumn).toBe(Infinity);
    expect(isCallOpen(done, T)).toBe(false);
    const lost = newBattle([route], T, 1);
    lost.hold = 0;
    expect(isCallOpen(lost, T)).toBe(false);
  });

  it('the bonus grows with the wave and with the share', () => {
    const s = newBattle([route], withWaves({ early: 0.5 }), 1);
    expect(earlyBonus(s, withWaves({ early: 0.5 }))).toBe(50);
    runTo(s, T, 21);
    clearField(s);
    const left = s.nextColumn - s.time;
    expect(earlyBonus(s, withWaves({ early: 2 }))).toBe(Math.round((2 * 150 * left) / 30));
  });
});

describe('the stars early and overlap', () => {
  it('early counts the calls; a call never puts two waves on the map', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    callEarly(s, T);
    runTo(s, T, 1, t);
    clearField(s);
    callEarly(s, T);
    runTo(s, T, 2, t);
    clearField(s);
    callEarly(s, T);
    runTo(s, T, 30, t);
    expect(s.called).toEqual([0, 1, 2]);
    expect(t.early).toBe(3);
    expect(t.overlap).toBe(1);
    expect(metStarsOf(t, [{ is: 'early', n: 3 }, { is: 'early', n: 4 }, { is: 'overlap', n: 2 }])).toEqual([true, false, false]);
  });

  it('overlap: the most waves running past their entry at once, kept after they are gone', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    // Waves at 20, 50 and 80 s; a vehicle takes 100 s to drive the road: by 81 s all three are on it.
    runTo(s, T, 45, t);
    expect(t.overlap).toBe(1);
    runTo(s, T, 55, t);
    expect(t.overlap).toBe(2);
    runTo(s, T, 85, t);
    expect(t.overlap).toBe(3);
    clearField(s);
    runTo(s, T, 90, t);
    expect(t.overlap).toBe(3);
    expect(metStarsOf(t, [{ is: 'overlap', n: 3 }, { is: 'overlap', n: 4 }])).toEqual([true, false]);
  });
});

describe('a bot chasing the stars (the missions’ sizing, tests/thirdStar.test.ts)', () => {
  it('calls early for an early star; plays with no dare', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    expect(chase(s, T, [{ is: 'early', n: 1 }], t)).toBe(true);
    expect(s.called).toEqual([0]);
    expect(chase(s, T, [], t)).toBe(true);
  });

  it('for an overlap dare holds its strikes while one wave is on the map and its lead is far from the end', () => {
    const b = withWaves({ every: 1000 }), s = newBattle([route], b, 1), t = newTally(s), dare = [{ is: 'overlap' as const, n: 2 }];
    // Nothing on the map: it plays (shops).
    expect(chase(s, b, dare, t)).toBe(true);
    runTo(s, b, 25, t);
    expect(chase(s, b, dare, t)).toBe(false);
    // The lead within DARE_SAFE_M of its route's end (10 m/s on 1,000 m): it strikes, the position first.
    runTo(s, b, 20 + (1000 - DARE_SAFE_M) / 10 + 1, t);
    expect(chase(s, b, dare, t)).toBe(true);
  });
});
