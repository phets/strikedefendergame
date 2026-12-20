/**
 * The ops room's UNITS sheet (in the strike video game, a 1985 tower defence on a painted sand table; the owner,
 * 2026-12-17; src/ui/board/unitsLayout.ts, src/ui/table/tableUnits.ts): a press on a unit buys it through the tray's
 * buy and the same rule (src/rules/progress.ts buyOffer), the funds drop, the unit shows owned; UNITS on the map's list
 * only where it is given.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { chapterModel } from '../src/game/outerModel';
import { buyOffer, newProgress, type Progress } from '../src/rules/progress';
import { escListIds, type Slide } from '../src/ui/board/boardLayout';
import { unitWordOf } from '../src/ui/board/unitsLayout';
import { createTableUnits } from '../src/ui/table/tableUnits';

const texts = (s: Slide) => s.items.flatMap(it => (it.kind === 'text' || it.kind === 'word' ? [it.text] : []));
const ticks = (s: Slide) => s.items.filter(it => it.kind === 'tick').length;

/** The sheet over a progress with `funds`, its buy the tray's path: the table's rule, the model after it. */
function sheetWith(funds: number) {
  let g: Progress = { ...newProgress(OUTER.roster.start), currency: funds };
  const bought: string[] = [];
  const model = () => chapterModel(g, OUTER, CHAPTERS, MISSIONS, 0, TREES);
  const units = createTableUnits({ model, buy: id => { bought.push(id); g = buyOffer(g, OUTER.roster, id); } });
  return { units, bought, model, progress: () => g };
}

describe('the UNITS sheet', () => {
  it('buys a unit through the tray\'s buy and the same rule: the funds drop, the unit shows owned', () => {
    const s = sheetWith(1000), viper = OUTER.roster.offers.find(o => o.id === 'viper')!;
    const before = s.units.slide();
    expect(texts(before)).toContain('FUNDS 1000');
    expect(before.controls).toContain(unitWordOf('viper'));
    s.units.press(unitWordOf('viper'));
    expect(s.bought).toEqual(['viper']);
    expect(s.progress().unlocked).toContain('viper');
    const after = s.units.slide();
    expect(texts(after)).toContain(`FUNDS ${1000 - viper.price}`);
    expect(after.controls).not.toContain(unitWordOf('viper'));
    expect(ticks(after)).toBe(ticks(before) + 1);
  });
  it('shows the starting units owned, and leaves one too dear to the rule (the funds kept)', () => {
    const s = sheetWith(100), start = OUTER.roster.start;
    const sheet = s.units.slide();
    expect(ticks(sheet)).toBe(start.length);
    for (const id of start) expect(sheet.controls).not.toContain(unitWordOf(id));
    expect(s.units.focus()).toBe('back');
    s.units.press(unitWordOf('buff'));
    expect(s.bought).toEqual(['buff']);
    expect(s.progress().currency).toBe(100);
    expect(s.progress().unlocked).not.toContain('buff');
  });
  it('presses nothing for a word that is not a unit', () => {
    const s = sheetWith(1000);
    s.units.press('back');
    expect(s.bought).toEqual([]);
  });
  it('is on the map\'s list only where it is given, before UPGRADES', () => {
    expect(escListIds('map', false, true, true)).toEqual(['resume', 'units', 'upgrades', 'chapters', 'options', 'controls']);
    expect(escListIds('map', false, true)).not.toContain('units');
    expect(escListIds('battle', false, true, true)).not.toContain('units');
  });
});
