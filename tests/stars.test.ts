/**
 * The video game's tests: the stars: a mission's conditions against the tally (src/rules/stars.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CONDITIONS, figureOf, isMet, isMoreBetter, metStarsOf, targetOf, type Condition } from '../src/rules/stars';
import type { Tally } from '../src/rules/tally';

// A video game's rules: which of a mission's three conditions a tally meets.
/** A tally with the figures given (the rest as at a battle's start). */
const tallyOf = (over: Partial<Tally>): Tally => ({ hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 0, spent: 0, early: 0, overlap: 0, razed: 0, time: 0, ownHurt: 0, ground: 0, flattened: 0, strikes: [], open: 0, openAt: 0, seen: { window: 2, start: 0, income: 0, earned: 0, beaten: 0, kills: 0, lost: 0, onAt: [], flags: [] }, ...over });

describe('the stars: a mission’s conditions against the tally', () => {
  it('each condition reads its own figure and threshold', () => {
    const t = tallyOf({ hold: 62.5, entered: 3, downed: 1, aaLongest: 41.5, tempo: 4, spent: 1800, early: 2, overlap: 3, razed: 1, time: 400, ownHurt: 2, flattened: 1, strikes: [0, 5, 2, 1], open: 3 });
    const all: Condition[] = [{ is: 'hold', x: 50 }, { is: 'keepOut', n: 2 }, { is: 'noLoss', n: 0 }, { is: 'aaQuick', t: 45 }, { is: 'tempo', n: 5 }, { is: 'thrift', x: 2500 }, { is: 'multiKill', n: 2, k: 3 }, { is: 'early', n: 2 }, { is: 'overlap', n: 4 }, { is: 'spareTown' }, { is: 'within', t: 420 }, { is: 'cleanHands' }, { is: 'flatten', n: 2 }];
    expect(all.map(c => c.is)).toEqual([...CONDITIONS]);
    expect(all.map(c => figureOf(t, c))).toEqual([62.5, 3, 1, 41.5, 4, 1800, 2, 2, 3, 1, 400, 2, 1]);
    expect(all.map(targetOf)).toEqual([50, 2, 0, 45, 5, 2500, 2, 2, 4, 0, 420, 0, 2]);
    expect(all.map(isMoreBetter)).toEqual([true, false, false, false, true, false, true, true, true, false, false, false, true]);
    expect(metStarsOf(t, all)).toEqual([true, false, false, true, false, true, true, true, false, false, true, false, false]);
  });

  it('spare the town is strict: no empty house destroyed keeps it, one loses it (the owner, 2026-12-01)', () => {
    expect(isMet(tallyOf({ razed: 0 }), { is: 'spareTown' })).toBe(true);
    expect(isMet(tallyOf({ razed: 1 }), { is: 'spareTown' })).toBe(false);
  });

  it('a threshold just met is met, either way round', () => {
    const t = tallyOf({ hold: 50, entered: 2, downed: 0, aaLongest: 45, tempo: 5, spent: 2500, strikes: [0, 0, 0, 2] });
    const edge: Condition[] = [{ is: 'hold', x: 50 }, { is: 'keepOut', n: 2 }, { is: 'noLoss', n: 0 }, { is: 'aaQuick', t: 45 }, { is: 'tempo', n: 5 }, { is: 'thrift', x: 2500 }, { is: 'multiKill', n: 2, k: 3 }];
    expect(metStarsOf(t, edge)).toEqual([true, true, true, true, true, true, true]);
    const past: Condition[] = [{ is: 'hold', x: 50.1 }, { is: 'keepOut', n: 1 }, { is: 'aaQuick', t: 44.9 }, { is: 'tempo', n: 6 }, { is: 'thrift', x: 2499 }, { is: 'multiKill', n: 3, k: 3 }, { is: 'multiKill', n: 2, k: 4 }];
    expect(metStarsOf(t, past)).toEqual([false, false, false, false, false, false, false]);
  });

  it('a time is not lost to the clock’s rounding', () => {
    expect(isMet(tallyOf({ aaLongest: 45.000000000004 }), { is: 'aaQuick', t: 45 })).toBe(true);
    expect(isMet(tallyOf({ aaLongest: 45.02 }), { is: 'aaQuick', t: 45 })).toBe(false);
  });

  it('gives the stars in the mission’s own order, as plain data read from its file', () => {
    const mission = JSON.parse('{ "stars": [ { "is": "hold", "x": 50 }, { "is": "thrift", "x": 2500 }, { "is": "tempo", "n": 5 } ] }') as { stars: Condition[] };
    expect(metStarsOf(tallyOf({ hold: 80, spent: 3000, tempo: 5 }), mission.stars)).toEqual([true, false, true]);
    expect(metStarsOf(tallyOf({}), [])).toEqual([]);
  });
});
