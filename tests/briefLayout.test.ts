/**
 * The mission briefing's slide (in the strike video game, a 1985 tower defence on a painted sand table; the owner's
 * approved briefing of 2026-12-13; src/ui/board/briefLayout.ts): the date-time groups, the paragraphs' 20 columns and
 * the column's foot, the two hands and no third, START the keys' default, the stars' words and the record line.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { briefModelOf, briefSlide, columnFootMm, COLUMN_LOWEST_MM, dtgOf, nameLinesOf, PARA_COLS, recordOf, starWordsOf, wrap } from '../src/ui/board/briefLayout';
import type { BriefDef } from '../src/ui/board/briefMap';
import briefs from '../src/ui/board/briefs.json';
import { MISSIONS } from '../src/missions';

const DEFS = (briefs as unknown as { missions: Record<string, BriefDef> }).missions;
const GEISA = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
const tile = { n: 1, stars: [false, false, false], played: undefined };

describe('the briefing slide', () => {
  it('writes each Geisa briefing\'s date-time group from its battle\'s hour and its day', () => {
    const dtgs = GEISA.map(id => briefModelOf(MISSIONS[id]!, DEFS[id]!, tile).dtg);
    expect(dtgs).toEqual(['0600Z JUN 14 1985', '0600Z JUN 15 1985', '0600Z JUN 16 1985', '0500Z JUN 17 1985']);
    expect(dtgOf(14, 6)).toBe('0600Z JUN 14 1985');
  });
  it('types no paragraph line over 20 characters, and ends the column above 185 mm', () => {
    for (const id of GEISA) {
      for (const p of DEFS[id]!.paragraphs) for (const line of p) expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(PARA_COLS);
      const s = briefSlide(briefModelOf(MISSIONS[id]!, DEFS[id]!, { n: 1, stars: [true, true, true], played: { won: true, bestS: 3599 } }));
      expect(columnFootMm(s), id).toBeLessThan(COLUMN_LOWEST_MM);
      for (const it of s.items) if (it.kind === 'text' && it.u > 0.6) expect(it.text.length, `${id}: ${it.text}`).toBeLessThanOrEqual(26);
    }
    expect(wrap('ARMOUR EXPECTED OUT OF DEPOTS A AND B')).toEqual(['ARMOUR EXPECTED OUT', 'OF DEPOTS A AND B']);
  });
  it('writes in the two hands only, lettered and typed, and START is the keys\' default', () => {
    for (const id of GEISA) {
      const s = briefSlide(briefModelOf(MISSIONS[id]!, DEFS[id]!, tile));
      for (const it of s.items) if (it.kind === 'text' || it.kind === 'word') expect(['typed', 'lettered']).toContain(it.hand);
      expect(s.controls[s.controls.length - 1]).toBe('start');
      expect(s.controls).toEqual(['back', 'start']);
      expect(s.items.filter(it => it.kind === 'map')).toHaveLength(1);
      // (Lettered: the name, START and BACK; nothing else.)
      expect(s.items.filter(it => (it.kind === 'text' || it.kind === 'word') && it.hand === 'lettered').map(it => ('text' in it ? it.text : ''))).toEqual([...nameLinesOf(MISSIONS[id]!.name!.toUpperCase()), 'START', 'BACK']);
    }
  });
  it('letters a name wider than the column on two lines, nothing shrunk', () => {
    expect(nameLinesOf('BORDER')).toEqual(['BORDER']);
    expect(nameLinesOf('SOUTH BRIDGE')).toEqual(['SOUTH', 'BRIDGE']);
    expect(nameLinesOf('EAST QUARTER')).toEqual(['EAST', 'QUARTER']);
  });
  it('words the stars from the win and each condition', () => {
    expect(starWordsOf(MISSIONS['geisa-hold']!, 'HOLD THE BORDER')).toEqual(['HOLD THE BORDER', 'SPEND NOTHING', 'FLATTEN DEPOT A']);
    // (ULSTER's win from the rules, its front's `take`: src/rules/frontTake.ts; not briefs.json's.)
    expect(DEFS['geisa-nw']!.win).toBeUndefined();
    expect(starWordsOf(MISSIONS['geisa-nw']!, undefined)).toEqual(['TAKE THE BRIDGE', 'WIN INSIDE 11:00 MIN', 'NO HITS ON OUR TANKS']);
    expect(starWordsOf(MISSIONS['geisa-south']!, 'WIN THE LINE')).toEqual(['WIN THE LINE', 'WIN INSIDE 12 MIN', 'LOSE AT MOST 1']);
    expect(starWordsOf(MISSIONS['geisa-town']!, 'TAKE EAST QUARTER')).toEqual(['TAKE EAST QUARTER', 'SPARE THE TOWN', 'NO HITS ON OUR TANKS']);
    // (A star's line ends before the rule's end: 20 characters at most.)
    for (const id of GEISA) for (const w of starWordsOf(MISSIONS[id]!, DEFS[id]!.win)) expect(w.length, `${id}: ${w}`).toBeLessThanOrEqual(PARA_COLS);
  });
  it('writes the record line: not yet fought, lost, or won with its stars and its fastest win', () => {
    expect(recordOf(undefined, [false, false, false])).toBe('NOT YET FOUGHT');
    expect(recordOf({ won: false, bestS: null }, [false, false, false])).toBe('LOST');
    expect(recordOf({ won: true, bestS: 692.4 }, [true, true, false])).toBe('WON, 2 STARS, BEST 11:32');
    expect(recordOf({ won: true, bestS: null }, [true, false, false])).toBe('WON, 1 STAR');
  });
});
