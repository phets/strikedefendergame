/**
 * What a press does on the case chooser (a video game's chapter screen, src/ui/table/tableInput.ts `pressOf`; the
 * owner, 2026-12-11): during the opening any press skips the show; nothing during a dive; a unit's DYMO label buys it;
 * a press on an open mission's area hatches it (and brings its briefing down: tableBrief.ts), a second press on the
 * hatched area too, never a start (the owner's approved briefing of 2026-12-13: START on the briefing is the only way
 * in), but for a mission with no briefing yet (tableBrief.ts startsOnSecondPress, the one fallback); a locked area, or
 * beside every area, does nothing.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { pressOf } from '../src/ui/table/tableInput';
import { hasBrief, startsOnSecondPress } from '../src/ui/table/tableBrief';
import { MISSIONS } from '../src/missions';

const idle = { opening: false, busy: false, hatched: 'm1' };

describe('a press on the case chooser', () => {
  it('skips the opening\'s show, wherever it lands', () => {
    expect(pressOf(null, null, false, { ...idle, opening: true })).toEqual({ kind: 'skip' });
    expect(pressOf('hog', 'm2', true, { ...idle, opening: true })).toEqual({ kind: 'skip' });
  });
  it('does nothing during a dive', () => {
    expect(pressOf('hog', null, false, { ...idle, busy: true })).toEqual({ kind: 'none' });
    expect(pressOf(null, 'm2', true, { ...idle, busy: true })).toEqual({ kind: 'none' });
  });
  it('buys a unit on its label', () => {
    expect(pressOf('viper', null, false, idle)).toEqual({ kind: 'buy', offer: 'viper' });
  });
  it('hatches an open mission\'s area; a second press there is a pick, never a start, for a briefed mission', () => {
    const geisa = { ...idle, hatched: 'geisa-hold' };
    expect(pressOf(null, 'geisa-nw', true, geisa)).toEqual({ kind: 'pick', id: 'geisa-nw' });
    expect(pressOf(null, 'geisa-hold', true, geisa)).toEqual({ kind: 'pick', id: 'geisa-hold' });
    expect(pressOf(null, 'geisa-nw', true, { ...idle, hatched: null })).toEqual({ kind: 'pick', id: 'geisa-nw' });
  });
  it('starts a mission with no briefing yet on a second press on its hatched area (the fallback)', () => {
    expect(pressOf(null, 'm2', true, idle)).toEqual({ kind: 'pick', id: 'm2' });
    expect(pressOf(null, 'm1', true, idle)).toEqual({ kind: 'start', id: 'm1' });
    expect(pressOf(null, 'harz-2', true, { ...idle, hatched: 'harz-2' })).toEqual({ kind: 'start', id: 'harz-2' });
  });
  it('does nothing on a locked area or beside every area', () => {
    expect(pressOf(null, 'm4', false, idle)).toEqual({ kind: 'none' });
    expect(pressOf(null, null, false, idle)).toEqual({ kind: 'none' });
  });
});

describe('which missions have a briefing', () => {
  it('Geisa\'s four have one; every other mission keeps the second press as its start (DAM among them)', () => {
    const geisa = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
    for (const id of Object.keys(MISSIONS)) {
      expect(hasBrief(id), id).toBe(geisa.includes(id));
      expect(startsOnSecondPress(id), id).toBe(!geisa.includes(id));
    }
    expect(startsOnSecondPress('harz-2')).toBe(true);
  });
});
