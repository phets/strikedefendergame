/**
 * The next wave's board's face (a video game): its rows (guns, then launchers, the more numerous first, the armour last
 * as a total), its countdown as m:ss, and its strip's bonus under the pointer while the early call is open.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { countsOf, rowsOf, stripBox, stripText } from '../src/ui/waveFace';
import { mmssCeil as mmss } from '../src/ui/timeText';

describe('the wave board\'s face', () => {
  it('orders the rows: guns, launchers, the more first, the armour last as one total', () => {
    const counts = countsOf(['t72', 'sa9', 'zsu234', 't72', 'bmp', 'zsu234', 'zsu234'], { zsu234: 'gun', sa9: 'missile' });
    expect(rowsOf(counts)).toEqual([{ kind: 'gun', n: 3 }, { kind: 'missile', n: 1 }, { kind: 'armour', n: 3 }]);
    expect(rowsOf(countsOf(['t72', 't72'], {}))).toEqual([{ kind: 'armour', n: 2 }]);
    expect(rowsOf([])).toEqual([]);
  });
  it('holds at most four rows, the armoured infantry after the armour', () => {
    const counts = countsOf(['t72', 'btr60', 'btr60', 'zsu234', 'sa9', 'sa9'], { zsu234: 'gun', sa9: 'missile', btr60: 'mech' });
    expect(rowsOf(counts)).toEqual([{ kind: 'gun', n: 1 }, { kind: 'missile', n: 2 }, { kind: 'armour', n: 1 }, { kind: 'mech', n: 2 }]);
    expect(rowsOf([{ n: 1, kind: 'gun' }, { n: 2, kind: 'gun' }, { n: 1, kind: 'missile' }, { n: 4, kind: null }, { n: 3, kind: 'mech' }])).toHaveLength(4);
  });
  it('counts down as m:ss, rounding up, never below zero', () => {
    expect(mmss(40)).toBe('0:40');
    expect(mmss(39.2)).toBe('0:40');
    expect(mmss(75)).toBe('1:15');
    expect(mmss(-3)).toBe('0:00');
  });
  it('shows the bonus only under the pointer while the call is open', () => {
    expect(stripText(40, { canCall: true, bonus: 148.4, isHover: true })).toBe('+$148');
    expect(stripText(40, { canCall: true, bonus: 148, isHover: false })).toBe('0:40');
    expect(stripText(40, { canCall: false, bonus: 148, isHover: true })).toBe('0:40');
  });
  it('keeps the strip inside the square, at its foot', () => {
    const s = stripBox();
    expect(s.x0).toBeGreaterThan(0); expect(s.x1).toBeLessThan(1);
    expect(s.y0).toBeGreaterThan(0.6); expect(s.y1).toBeLessThan(1);
  });
});
