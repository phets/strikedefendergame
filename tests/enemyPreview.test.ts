/**
 * The enemy preview's layout on the sand table (a video game; src/ui/table/enemyPreviewLayout.ts, the chapter table's
 * redesign, part 3): the arrows' widths, the bands' places, the times and the counts.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type { Balance } from '../src/rules/spec';
import { BANDS, clockOf, previewOf, waveTimes, WIDTH, widthFor } from '../src/ui/table/enemyPreviewLayout';

const TYPES = { t72: { hp: 100 }, sa8: { hp: 80, aa: { kind: 'missile', range: 1, ceiling: 1, damage: 1, reload: 1 } }, zsu: { hp: 80, aa: { kind: 'gun', range: 1, ceiling: 1, dps: 1 } } };

/** A mission's balance: one entry a wave (as missionBalance makes it), the waves' mixes and gaps. */
function balanceOf(entries: [number, number][], mixes: string[][], o: { first?: number; every?: number; before?: number[]; entryTo?: number[] } = {}): Balance {
  return {
    column: { types: ['t72'], gap: 20, speed: 5, body: 3, every: 60, firstAt: 10 },
    types: TYPES, entries, entryTo: o.entryTo,
    waves: { first: o.first ?? 20, every: o.every ?? 60, before: o.before ?? mixes.map(() => o.every ?? 60), mixes, growth: [], bonus: 0, bonusGrowth: 0, last: mixes.length },
  } as unknown as Balance;
}

describe('the enemy preview', () => {
  it('times the waves as the battle sends them: the first, then each gap before the next', () => {
    expect(waveTimes(balanceOf([[0, 0], [0, 0], [0, 0]], [['t72'], ['t72'], ['t72']], { first: 30, before: [0, 45, 90] }))).toEqual([30, 75, 165]);
    expect(waveTimes(balanceOf([[0, 0], [0, 0]], [['t72'], ['t72']], { first: 20, every: 60, before: [] }))).toEqual([20, 80]);
  });
  it('writes a time as m:ss', () => {
    expect(clockOf(0)).toBe('0:00');
    expect(clockOf(65)).toBe('1:05');
    expect(clockOf(600.4)).toBe('10:00');
  });
  it('draws one arrow an entry, its columns together, its total counted', () => {
    const b = balanceOf([[0, 0], [100, 0], [0, 0]], [['t72', 't72'], ['t72'], ['t72', 'sa8', 'zsu']]);
    const arrows = previewOf(b);
    expect(arrows).toHaveLength(2);
    expect(arrows[0]!.waves).toEqual([0, 2]);
    expect(arrows[0]!.total).toBe(5);
    expect(arrows[1]!.waves).toEqual([1]);
    expect(arrows[1]!.total).toBe(1);
  });
  it('keeps apart the waves of one entry driving to different positions', () => {
    const arrows = previewOf(balanceOf([[0, 0], [0, 0]], [['t72'], ['t72']], { entryTo: [0, 1] }));
    expect(arrows).toHaveLength(2);
  });
  it('counts each column\'s SAMs and AAA guns', () => {
    const [arrow] = previewOf(balanceOf([[0, 0], [0, 0]], [['t72', 'sa8', 'sa8', 'zsu'], ['t72']]));
    expect(arrow!.bands.map(x => [x.count, x.sams, x.guns])).toEqual([[4, 2, 1], [1, 0, 0]]);
  });
  it('makes an arrow wider the more vehicles it carries, within bounds', () => {
    expect(widthFor(1)).toBeCloseTo(WIDTH.least + WIDTH.perVehicle);
    expect(widthFor(20)).toBeGreaterThan(widthFor(10));
    expect(widthFor(500)).toBe(WIDTH.most);
    const arrows = previewOf(balanceOf([[0, 0], [9, 9], [0, 0]], [['t72', 't72', 't72'], ['t72'], ['t72', 't72']]));
    expect(arrows[0]!.width).toBeGreaterThan(arrows[1]!.width);
  });
  it('lays the bands along the mission\'s timeline: the first nearest the town, the last nearest the entry', () => {
    const arrows = previewOf(balanceOf([[0, 0], [9, 9], [0, 0], [9, 9]], [['t72'], ['t72'], ['t72'], ['t72']], { first: 0, every: 60 }));
    const all = arrows.flatMap(a => a.bands).sort((p, q) => p.time - q.time);
    expect(all[0]!.at).toBeCloseTo(BANDS.to);
    expect(all[3]!.at).toBeCloseTo(BANDS.from);
    for (let k = 1; k < all.length; k++) expect(all[k]!.at).toBeLessThan(all[k - 1]!.at);
    expect(all.map(x => x.label)).toEqual(['0:00', '1:00', '2:00', '3:00']);
  });
  it('puts a lone wave in the middle of its arrow', () => {
    const [arrow] = previewOf(balanceOf([[0, 0]], [['t72']]));
    expect(arrow!.bands[0]!.at).toBeCloseTo((BANDS.from + BANDS.to) / 2);
  });
  it('keeps the bands of one arrow apart, within its stretch, however close their times', () => {
    const times = [0, 1, 2, 3, 4, 5, 6, 7];
    const b = balanceOf(times.map(() => [0, 0] as [number, number]), times.map(() => ['t72']), { first: 0, before: [0, 1, 1, 1, 1, 1, 1, 300] });
    const [arrow] = previewOf(b);
    const at = arrow!.bands.map(x => x.at);
    for (const x of at) { expect(x).toBeGreaterThanOrEqual(BANDS.from - 1e-9); expect(x).toBeLessThanOrEqual(BANDS.to + 1e-9); }
    for (let k = 1; k < at.length; k++) expect(at[k - 1]! - at[k]!).toBeGreaterThanOrEqual(Math.min(BANDS.gap, (BANDS.to - BANDS.from) / 7) - 1e-9);
    expect(arrow!.bands.map(x => x.wave)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});
