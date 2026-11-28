import { describe, expect, it } from 'vitest';
import { layoutOf, SIZE, type Count } from '../src/ui/waveBoard';

const aa = (type: string, n: number, kind: 'gun' | 'missile'): Count => ({ type, n, kind });
const armour = (type: string, n: number): Count => ({ type, n, kind: null });

describe('the next wave’s board', () => {
  it('stands wide with air defence in the wave, half as wide with armour only', () => {
    expect(layoutOf([aa('zsu234', 1, 'gun'), armour('t72', 3)]).wPx).toBe(SIZE.aa);
    expect(layoutOf([armour('t72', 3)]).wPx).toBe(SIZE.armour);
  });
  it('puts guns before launchers, the more numerous first', () => {
    const l = layoutOf([aa('sa9', 3, 'missile'), aa('zsu234', 1, 'gun'), aa('zsuB', 2, 'gun')]);
    expect(l.slots.map(s => s[0]!.type)).toEqual(['zsuB', 'zsu234', 'sa9']);
  });
  it('holds at most three slots, a fourth type sharing the last, and never grows past its widest', () => {
    const l = layoutOf([aa('a', 1, 'gun'), aa('b', 1, 'gun'), aa('c', 1, 'missile'), aa('d', 1, 'missile')]);
    expect(l.slots.length).toBe(3);
    expect(l.slots[2]!.map(c => c.type)).toEqual(['c', 'd']);
    expect(l.wPx).toBeLessThanOrEqual(SIZE.most);
  });
  it('shows the armour as its most numerous type and the total', () => {
    expect(layoutOf([armour('btr60', 2), armour('t72', 5)]).armour).toEqual({ type: 't72', n: 7 });
    expect(layoutOf([aa('zsu234', 2, 'gun')]).armour).toBeNull();
  });
});
