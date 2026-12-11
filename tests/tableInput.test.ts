/**
 * What a press does on the case chooser (a video game's chapter screen, src/ui/table/tableInput.ts `pressOf`; the
 * owner, 2026-12-11): during the opening any press skips the show; nothing during a dive; a unit's DYMO label buys it;
 * a press on an open mission's area hatches it, a second press on the hatched area starts it; a locked area, or
 * beside every area, does nothing.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { pressOf } from '../src/ui/table/tableInput';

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
  it('hatches an open mission\'s area, and starts it on a second press there', () => {
    expect(pressOf(null, 'm2', true, idle)).toEqual({ kind: 'pick', id: 'm2' });
    expect(pressOf(null, 'm1', true, idle)).toEqual({ kind: 'start', id: 'm1' });
    expect(pressOf(null, 'm2', true, { ...idle, hatched: null })).toEqual({ kind: 'pick', id: 'm2' });
  });
  it('does nothing on a locked area or beside every area', () => {
    expect(pressOf(null, 'm4', false, idle)).toEqual({ kind: 'none' });
    expect(pressOf(null, null, false, idle)).toEqual({ kind: 'none' });
  });
});
