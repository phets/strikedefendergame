/**
 * The chooser's seats after a result (a video game's chapter screen, src/ui/table/tableSeats.ts `takeOnSeats`): a
 * chapter the result opened is kept locked until its unlocking plays on the chooser, and the others are as the models give
 * them; the screen's state at its start (src/ui/table/tableState.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { seatsOf, takeOnSeats } from '../src/ui/table/tableSeats';
import { createTableState, modelAt, nextOf, openMission } from '../src/ui/table/tableState';
import type { Chapter } from '../src/rules/chapter';
import type { ChapterModel } from '../src/game/outerModel';
import type { TableControls } from '../src/game/stage';
import type { Balance } from '../src/rules/spec';

const chapter = (id: string): Chapter => ({ id, area: 'a', patch: 'p', missions: [], pay: { win: 0, star: 0, killShare: 0, unspentShare: 0 } });
const model = (id: string, next: ChapterModel['next'], missions: { id: string; isNext?: boolean; isOpen?: boolean }[] = []) => ({ id, name: id.toUpperCase(), next, missions }) as unknown as ChapterModel;
const chapters = [chapter('one'), chapter('two'), chapter('three')];

describe('the seats after a result', () => {
  it('keeps the chapter the result opened locked, to be unlocked on the chooser', () => {
    const before = seatsOf(chapters, { one: model('one', { stars: 4, need: 9, isOpen: false, name: 'NEXT' }) });
    const r = takeOnSeats(chapters, before, { one: model('one', { stars: 9, need: 9, isOpen: true, name: 'NEXT' }) });
    expect(r.opened).toBe(1);
    expect(r.seats.map(q => q.state)).toEqual(['open', 'locked', 'locked', 'coming', 'coming', 'coming']);
    expect(r.seats[1]).toMatchObject({ stars: 9, need: 9 });
  });
  it('opens nothing when no chapter changed', () => {
    const models = { one: model('one', { stars: 9, need: 9, isOpen: true, name: 'NEXT' }) };
    const r = takeOnSeats(chapters, seatsOf(chapters, models), models);
    expect(r.opened).toBe(-1);
    expect(r.seats).toEqual(seatsOf(chapters, models));
  });
});

describe('the screen\'s state at its start', () => {
  it('sits at the chapter in focus with its next mission picked', () => {
    const models = {
      one: model('one', { stars: 9, need: 9, isOpen: true, name: 'NEXT' }, [{ id: 'm1', isOpen: true }]),
      two: model('two', null, [{ id: 'm2', isOpen: true }, { id: 'm3', isNext: true, isOpen: true }, { id: 'm4', isOpen: false }]),
    };
    const st = createTableState(chapters, {}, {} as Balance, models, 'two', {} as TableControls);
    expect(st.at).toBe(1);
    expect(st.picked).toBe('m3');
    expect(modelAt(st).id).toBe('two');
    expect(nextOf(st, 0)).toBeNull();
    expect(openMission(st, 'm4')).toBeUndefined();
    expect(openMission(st, 'm2')?.id).toBe('m2');
    expect(st.view).toBe('chooser');
    expect(createTableState(chapters, {}, {} as Balance, models, 'two', {} as TableControls, 'table').view).toBe('table');
  });
  it('falls back to the first chapter for a focus it does not know', () => {
    expect(createTableState(chapters, {}, {} as Balance, {}, 'nope', {} as TableControls).at).toBe(0);
  });
});
