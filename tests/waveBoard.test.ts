import { describe, expect, it } from 'vitest';
import { layoutOf, SIZE, type Count } from '../src/ui/waveBoard';

const aa = (type: string, n: number, kind: 'gun' | 'missile'): Count => ({ type, n, kind });
const armour = (type: string, n: number): Count => ({ type, n, kind: null });

describe('the next wave’s board, a column of unit symbols', () => {
  it('puts guns before launchers, the more numerous first, then the armour', () => {
    const l = layoutOf([armour('t72', 3), aa('sa9', 2, 'missile'), aa('zsu234', 1, 'gun'), aa('zsuB', 2, 'gun')]);
    expect(l.rows.map(r => `${r.kind} ${r.n}`)).toEqual(['gun 2', 'gun 1', 'missile 2', 'armour 3']);
  });
  it('counts the armour as one row, its total', () => {
    expect(layoutOf([armour('btr60', 2), armour('t72', 5)]).rows).toEqual([{ kind: 'armour', n: 7 }]);
  });
  it('has no armour row in a wave of air defence only', () => {
    expect(layoutOf([aa('zsu234', 2, 'gun')]).rows.map(r => r.kind)).toEqual(['gun']);
  });
  it('grows a row’s height with each row, one width for all', () => {
    const one = layoutOf([armour('t72', 2)]), three = layoutOf([aa('zsu234', 1, 'gun'), aa('sa9', 2, 'missile'), armour('t72', 4)]);
    expect(three.H - one.H).toBe(2 * SIZE.row);
    expect(three.W).toBe(one.W);
  });
});
