/**
 * Which briefings the table's load paints (in the strike video game, a 1985 tower defence on a painted sand table; the
 * owner's note of 2026-12-15, the first briefing of a page waiting 3-4 s; src/ui/table/tableBrief.ts `briefedOf`): the
 * briefed missions of the chapter in the case, in its order, and no other area's.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { briefedOf, hasBrief } from '../src/ui/table/tableBrief';
import { CHAPTERS, MISSIONS } from '../src/missions';

describe('the briefings painted with the table', () => {
  it('are Geisa\'s four on Geisa\'s table, in the chapter\'s order', () => {
    const geisa = CHAPTERS.find(c => c.missions.includes('geisa-hold'))!;
    expect(briefedOf(geisa)).toEqual(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']);
  });
  it('are only the table\'s own missions with a briefing, never another area\'s', () => {
    for (const c of CHAPTERS) {
      const list = briefedOf(c);
      expect(list.every(id => c.missions.includes(id) && hasBrief(id))).toBe(true);
      expect(list).toEqual(c.missions.filter(hasBrief));
    }
    const briefed = Object.keys(MISSIONS).filter(hasBrief);
    expect(briefed.length).toBeGreaterThan(0);
    expect(briefedOf({ missions: ['harz-2', 'nowhere'] })).toEqual([]);
  });
});
