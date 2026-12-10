/**
 * What a star needs, said on screen (a video game; src/game/starView.ts): each condition kind's name, target and
 * figure, and its state as the battle goes on; the same stars before, during and after a mission.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { liveStars, nowText, plannedStars, stateOf, targetText } from '../src/game/starView';
import type { Condition } from '../src/rules/stars';
import type { Tally } from '../src/rules/tally';
import { MISSIONS } from '../src/missions';

/** A tally with these figures (the rest at their start). */
const tally = (o: Partial<Tally>): Tally => ({ hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 0, spent: 0, early: 0, overlap: 0, strikes: [], open: 0, openAt: 0, ...o } as unknown as Tally);

describe('each condition kind on screen', () => {
  const cases: [Condition, string, Partial<Tally>, string][] = [
    [{ is: 'hold', x: 95 }, '≥ 95 %', { hold: 97.4 }, '97 %'],
    [{ is: 'keepOut', n: 0 }, '0 IN', { entered: 1 }, '1 IN'],
    [{ is: 'keepOut', n: 3 }, '≤ 3 IN', { entered: 2 }, '2 IN'],
    [{ is: 'noLoss', n: 0 }, '0 LOST', { downed: 0 }, '0 LOST'],
    [{ is: 'aaQuick', t: 45 }, '≤ 45 s', { aaLongest: 31.6 }, '32 s'],
    [{ is: 'tempo', n: 5 }, '≥ 5 WAVES', { tempo: 3 }, '3 WAVES'],
    [{ is: 'thrift', x: 500 }, '≤ $500', { spent: 300 }, '$300'],
    [{ is: 'multiKill', n: 5, k: 3 }, '5 × 3+', { strikes: [0, 0, 0, 2] }, '2 × 3+'],
    [{ is: 'early', n: 4 }, '≥ 4 EARLY', { early: 2 }, '2 EARLY'],
    [{ is: 'overlap', n: 3 }, '≥ 3 AT ONCE', { overlap: 2 }, '2 AT ONCE'],
  ];
  for (const [c, target, figures, now] of cases) {
    it(`${c.is}: target ${target}, now ${now}`, () => {
      expect(targetText(c)).toBe(target);
      expect(nowText(c, tally(figures))).toBe(now);
    });
  }

  it('names are one or two words in capitals, at most 10 characters', () => {
    for (const m of Object.values(MISSIONS)) for (const v of plannedStars(m)) {
      expect(v.label, v.id).toMatch(/^[A-Z0-9]+( [A-Z0-9]+)?$/);
      expect(v.label.length, v.id).toBeLessThanOrEqual(10);
    }
  });
});

describe('a star’s state', () => {
  it('an "at most" fails the moment it is passed, and stays open till then', () => {
    expect(stateOf({ is: 'thrift', x: 500 }, tally({ spent: 500 }), 'on')).toBe('open');
    expect(stateOf({ is: 'thrift', x: 500 }, tally({ spent: 600 }), 'on')).toBe('failed');
    expect(stateOf({ is: 'keepOut', n: 0 }, tally({ entered: 1 }), 'on')).toBe('failed');
    expect(stateOf({ is: 'noLoss', n: 0 }, tally({ downed: 1 }), 'on')).toBe('failed');
    expect(stateOf({ is: 'aaQuick', t: 45 }, tally({ aaLongest: 46 }), 'on')).toBe('failed');
  });

  it('the hold fails once under its target (it only falls); an "at least" is met the moment it is reached', () => {
    expect(stateOf({ is: 'hold', x: 95 }, tally({ hold: 96 }), 'on')).toBe('open');
    expect(stateOf({ is: 'hold', x: 95 }, tally({ hold: 90 }), 'on')).toBe('failed');
    expect(stateOf({ is: 'tempo', n: 5 }, tally({ tempo: 4 }), 'on')).toBe('open');
    expect(stateOf({ is: 'tempo', n: 5 }, tally({ tempo: 5 }), 'on')).toBe('met');
    expect(stateOf({ is: 'multiKill', n: 2, k: 3 }, tally({ strikes: [0, 0, 0, 2] }), 'on')).toBe('met');
  });

  it('at the end, won or lost, its own figure decides: a target held is met, one missed failed', () => {
    expect(stateOf({ is: 'thrift', x: 500 }, tally({ spent: 0 }), 'won')).toBe('met');
    expect(stateOf({ is: 'tempo', n: 5 }, tally({ tempo: 4 }), 'won')).toBe('failed');
    // A loss: SPEND $0 of at most $500 was kept, so it shows kept; KEEP OUT with one in did not.
    expect(stateOf({ is: 'thrift', x: 500 }, tally({ spent: 0 }), 'lost')).toBe('met');
    expect(stateOf({ is: 'keepOut', n: 0 }, tally({ entered: 1 }), 'lost')).toBe('failed');
  });
});

describe('the stars before, during and after', () => {
  const m = MISSIONS['geisa-1']!;

  it('the win first: HOLD TO END, then the mission’s own', () => {
    const live = liveStars(m, tally({ spent: 0 }), 2, 'on');
    expect(live.map(v => v.id)).toEqual(['win', ...m.stars.map(c => c.is)]);
    expect(live[0]).toMatchObject({ label: 'HOLD', target: 'TO END', now: `2/${m.waves.list.length}`, state: 'open' });
    expect(liveStars(m, tally({}), m.waves.list.length, 'won')[0]!.state).toBe('met');
    // A loss: the win's view failed; each condition by its own figure.
    const lost = liveStars(m, tally({ spent: 0, entered: 2, hold: 0 }), 1, 'lost');
    expect(lost[0]!.state).toBe('failed');
    expect(lost.slice(1).map(v => v.state)).toEqual(m.stars.map(c => (c.is === 'thrift' ? 'met' : 'failed')));
  });

  it('before: targets with no figure, the stars got met', () => {
    // (As many as the mission has: a star got beyond them, an older save's, adds none.)
    const got = [true, false, true], before = plannedStars(m, got);
    expect(before.map(v => v.now)).toEqual(['', ...m.stars.map(() => '')]);
    expect(before.map(v => v.state)).toEqual(got.slice(0, 1 + m.stars.length).map(g => (g ? 'met' : 'open')));
    expect(before[1]!.target).toBe(targetText(m.stars[0]!));
  });
});
