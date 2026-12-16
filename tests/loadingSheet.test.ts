/**
 * The loading sheet's rules (in the strike video game; the owner's pick of 2026-12-15, "H, ticked down sheet":
 * src/ui/table/loadingSheet.ts, openingTimeline.ts, src/game/startup.ts loadShareOf): each cell ticked once the load
 * passes its band's end, one after another; the pen over the next open cell and gone after the last; no sheet on a load
 * done within the title's first beat; and the load's share whole only once the briefings are painted too.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { BAND_ENDS, cellsDoneAt, newSheetMotion, orderOfInk, restOf, SHEET_BEATS, sheetMotionAt, tickOrderOf } from '../src/ui/table/loadingSheet';
import { hasSheet, openingAt, TITLE_AT, TRACE_S, wallSlideOf } from '../src/ui/table/openingTimeline';
import { loadShareOf } from '../src/game/startup';

const never = () => BAND_ENDS.map(() => Infinity);

describe('the bands and the cells', () => {
  it('ticks a cell once the load reaches its band\'s end: 0.14, 0.29, 0.47, 0.64, 0.82, 1', () => {
    expect([...BAND_ENDS]).toEqual([0.14, 0.29, 0.47, 0.64, 0.82, 1]);
    expect(cellsDoneAt(0)).toBe(0);
    expect(cellsDoneAt(0.139)).toBe(0);
    expect(cellsDoneAt(0.14)).toBe(1);
    expect(cellsDoneAt(0.3)).toBe(2);
    expect(cellsDoneAt(0.64)).toBe(4);
    expect(cellsDoneAt(0.999)).toBe(5);
    expect(cellsDoneAt(1)).toBe(6);
  });
  it('shows each tick\'s ink in its own sixth, in order along the stroke', () => {
    expect(orderOfInk(0)).toBe(0);
    for (let k = 0; k < 6; k++) {
      expect(tickOrderOf(k, 0)).toBeGreaterThan(orderOfInk(k));
      expect(tickOrderOf(k, 1)).toBeLessThan(orderOfInk(k + 1));
      expect(orderOfInk(k + 0.5)).toBeGreaterThanOrEqual(tickOrderOf(k, 0.5) - 1e-12);
      expect(orderOfInk(k + 0.5)).toBeLessThan(tickOrderOf(k, 0.6));
    }
    expect(orderOfInk(6)).toBe(1);
  });
});

describe('the pen and the ticks on the clock', () => {
  const landed = 10, B = SHEET_BEATS, at = (t: number, crossed: number[]) => sheetMotionAt(newSheetMotion(), t, landed, crossed);
  it('waits over the first cell, nothing ticked, while the first band is not passed', () => {
    const m = at(30, never()), rest = restOf(0, [0, 0]);
    expect(m.ink).toBe(0);
    expect(m.on).toBe(1);
    expect([m.x, m.y]).toEqual(rest);
    expect(m.lastS).toBe(Infinity);
  });
  it('ticks a cell once its band is passed, then moves down to wait over the next', () => {
    const crossed = never(); crossed[0] = 20;
    expect(at(20 + B.tickS / 2, crossed).ink).toBeCloseTo(0.5, 9);
    const m = at(20 + B.tickS + B.moveS + 0.5, crossed);
    expect(m.ink).toBe(1);
    expect([m.x, m.y]).toEqual(restOf(1, [0, 0]));
  });
  it('ticks bands passed together one cell after another, quicker, never all at once', () => {
    const crossed = BAND_ENDS.map(() => 20);
    expect(at(20.01, crossed).ink).toBeLessThan(1);
    expect(at(20 + 2 * (B.quickTickS + B.quickMoveS) + 0.01, crossed).ink).toBeLessThan(3);
    const all = at(40, crossed);
    expect(all.ink).toBe(6);
    // (The first band was passed after the pen came in: its tick at the usual pace, the rest catching up.)
    expect(all.lastS).toBeCloseTo(20 + B.tickS + 5 * B.quickTickS + 5 * B.quickMoveS, 9);
  });
  it('is gone once the last cell is ticked', () => {
    const crossed = BAND_ENDS.map(() => 20), last = at(40, crossed).lastS;
    expect(at(last + B.penOutS / 2, crossed).on).toBe(1);
    expect(at(last + B.penOutS + 0.01, crossed).on).toBe(0);
  });
  it('resumes where the time says after a frame held 3 s, the cell under way done, the pen at the next', () => {
    const crossed = never(); crossed[0] = 20; crossed[1] = 21;
    const before = at(20.05, crossed), after = at(23.05, crossed);
    expect(before.ink).toBeGreaterThan(0);
    expect(before.ink).toBeLessThan(1);
    expect(after.ink).toBe(2);
    expect([after.x, after.y]).toEqual(restOf(2, [0, 0]));
  });
});

describe('the sheet in the opening', () => {
  const swapAt = TITLE_AT + TRACE_S;
  it('skips the sheet when the load is done within the title\'s first beat (no flash on a fast load)', () => {
    expect(hasSheet(TITLE_AT + 1, swapAt)).toBe(false);
    expect(hasSheet(swapAt, swapAt)).toBe(false);
    expect(hasSheet(swapAt + 0.01, swapAt)).toBe(true);
    expect(hasSheet(null, swapAt)).toBe(true);
    const fast = openingAt({ t: swapAt + 0.5, share: 1, doneAt: TITLE_AT + 1, skippedAt: null });
    expect(fast.isSheet).toBe(false);
    expect(wallSlideOf(swapAt + 0.5, fast)).toBe('title');
  });
  it('lays the sheet on after the title, still loading, and opens the case only after its last tick', () => {
    const t0 = swapAt + SHEET_BEATS.offS + 0.01, s = openingAt({ t: t0, share: 0.2, doneAt: null, skippedAt: null });
    expect(s.year).toBe(0);
    expect(wallSlideOf(t0, s)).toBe('sheet');
    const crossed = BAND_ENDS.map((_, k) => 12 + k), lastEnd = sheetMotionAt(newSheetMotion(), 40, swapAt + SHEET_BEATS.offS + SHEET_BEATS.bareS + SHEET_BEATS.inS, crossed).lastS;
    const ready = openingAt({ t: lastEnd + SHEET_BEATS.holdS - 0.01, share: 1, doneAt: 17, skippedAt: null, crossedAt: crossed });
    expect(ready.latches + ready.lid + ready.camera).toBe(0);
    expect(ready.sheet).toBeCloseTo(1, 9);
    const going = openingAt({ t: lastEnd + SHEET_BEATS.holdS + 0.2, share: 1, doneAt: 17, skippedAt: null, crossedAt: crossed });
    expect(going.sheet).toBeLessThan(1);
  });
});

describe('the load\'s share', () => {
  it('reaches 1 only once the briefings are painted, whatever the world', () => {
    expect(loadShareOf({ world: 1, lay: 1, briefs: 0.99 })).toBeLessThan(1);
    expect(loadShareOf({ world: 1, lay: 1, briefs: 0 })).toBeLessThan(BAND_ENDS[5]);
    expect(loadShareOf({ world: 1, lay: 0.999, briefs: 1 })).toBeLessThan(1);
    expect(loadShareOf({ world: 1, lay: 1, briefs: 1 })).toBe(1);
    expect(cellsDoneAt(loadShareOf({ world: 1, lay: 1, briefs: 0.9 }))).toBe(5);
  });
  it('grows with every part, from 0', () => {
    expect(loadShareOf({ world: 0, lay: 0, briefs: 0 })).toBe(0);
    expect(loadShareOf({ world: 0.5, lay: 0, briefs: 0 })).toBeGreaterThan(0);
    expect(loadShareOf({ world: 0.5, lay: 0.5, briefs: 0 })).toBeGreaterThan(loadShareOf({ world: 0.5, lay: 0, briefs: 0 }));
  });
});
