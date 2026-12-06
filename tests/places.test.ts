/**
 * Where the missions are played (src/game/places.ts) in the strike video game: every mission's chapter and place, a
 * place shared by its chapter's missions, and the positions on a place each listed once.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { CHAPTERS, OUTER } from '../src/missions';
import type { Balance } from '../src/rules/battle';
import { chapterOf, isSamePlace, placeOf, positionsOn } from '../src/game/places';

const table = balance as unknown as Balance;
const progress = { version: 1, missions: {}, unlocked: [...OUTER.roster.start], money: 0, trees: {} } as never;

describe('chapterOf and placeOf', () => {
  it('finds every mission\'s chapter, and plays it on that chapter\'s area', () => {
    for (const c of CHAPTERS) for (const id of c.missions) {
      expect(chapterOf(id)).toBe(c);
      expect(placeOf(id).area).toBe(c.area);
    }
    expect(chapterOf('no-such-mission')).toBeUndefined();
  });
});

describe('isSamePlace', () => {
  it('is the same terrain for the same area and patch only', () => {
    expect(isSamePlace({ area: 'a', patch: 'p' }, { area: 'a', patch: 'p' })).toBe(true);
    expect(isSamePlace({ area: 'a', patch: 'p' }, { area: 'a', patch: 'q' })).toBe(false);
    expect(isSamePlace({ area: 'a', patch: 'p' }, { area: 'b', patch: 'p' })).toBe(false);
  });
});

describe('positionsOn', () => {
  it('lists the positions on the first mission\'s place, each place once, the main one p0', () => {
    const place = placeOf(CHAPTERS[0]!.missions[0]!), positions = positionsOn(place, table, progress);
    expect(positions.length).toBeGreaterThan(0);
    expect(new Set(positions.map(q => `${q.x},${q.y}`)).size).toBe(positions.length);
    expect(positions[0]!.id).toBe('p0');
  });
});
