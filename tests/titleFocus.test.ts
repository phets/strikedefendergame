/**
 * The game's title on the chooser (a video game's first screen, src/ui/table/titleFocus.ts): its cut-out's arrival from
 * the lamp, its leaving behind the light, how its shadow looks on the way, and the parameter that turns the arrival off.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { arrivalAt, CUT_OUT, leavingAt, TITLE_ARRIVE, TITLE_LEAVE, titleLook, titleMotion, titlePullOf } from '../src/ui/table/titleFocus';

const end = TITLE_ARRIVE.delayS + TITLE_ARRIVE.s;

describe('the arrival', () => {
  it('starts at the lamp, the shadow more than ten screens (some 25 times its rest), and comes to rest', () => {
    expect(arrivalAt(10, 10, true)).toBe(CUT_OUT.fromF);
    expect(1 / CUT_OUT.fromF).toBeGreaterThanOrEqual(20);
    expect(arrivalAt(10 + TITLE_ARRIVE.delayS, 10, true)).toBeCloseTo(CUT_OUT.fromF, 12);
    expect(arrivalAt(10 + end, 10, true)).toBeCloseTo(1, 12);
    expect(arrivalAt(10 + end + 60, 10, true)).toBeCloseTo(1, 12);
    // (Evenly to the eye: half way, the shadow the square root of its first size, 5 times its rest.)
    expect(1 / arrivalAt(10 + TITLE_ARRIVE.delayS + TITLE_ARRIVE.s / 2, 10, true)).toBeCloseTo(Math.sqrt(1 / CUT_OUT.fromF), 9);
  });
  it('eases, never going back, in some two to two and a half seconds', () => {
    for (let k = 1; k <= 100; k++) expect(arrivalAt((k / 100) * end, 0, true)).toBeGreaterThanOrEqual(arrivalAt(((k - 1) / 100) * end, 0, true));
    expect(TITLE_ARRIVE.s).toBeGreaterThanOrEqual(2);
    expect(TITLE_ARRIVE.s).toBeLessThanOrEqual(2.5);
  });
  it('is at rest at once with the arrival off', () => {
    expect(arrivalAt(0, 0, false)).toBe(1);
  });
});

describe('the leaving', () => {
  it('goes from where it was up past the lamp, the shadow gone at the end', () => {
    expect(leavingAt(0, 1)).toBe(1);
    expect(leavingAt(1, 1)).toBeCloseTo(CUT_OUT.pastF, 12);
    expect(leavingAt(1, 0.4)).toBeCloseTo(CUT_OUT.pastF, 12);
    for (let k = 1; k <= 20; k++) expect(leavingAt(k / 20, 1)).toBeLessThan(leavingAt((k - 1) / 20, 1));
    expect(titleLook(leavingAt(1, 1)).dark).toBe(0);
  });
});

describe('the shadow\'s look', () => {
  it('is sharp and whole at rest, the widest blur and darker at the lamp, nothing behind it', () => {
    expect(titleLook(1)).toEqual({ sharpness: 1, dark: 1 });
    expect(titleLook(CUT_OUT.fromF).sharpness).toBe(0);
    expect(titleLook(CUT_OUT.fromF).dark).toBeGreaterThan(1.4);
    expect(titleLook(0)).toEqual({ sharpness: 0, dark: 0 });
    expect(titleLook(-0.05)).toEqual({ sharpness: 0, dark: 0 });
  });
  it('sharpens and eases to its rest darkness as the cut-out comes down, never darker than 1.5', () => {
    for (let k = 2; k <= 50; k++) {
      const a = titleLook(k / 50), b = titleLook((k - 1) / 50);
      expect(a.sharpness).toBeGreaterThanOrEqual(b.sharpness);
      expect(a.dark).toBeLessThanOrEqual(b.dark);
      expect(a.dark).toBeLessThanOrEqual(1.5);
    }
  });
});

describe('the parameter', () => {
  it('is on by default and off only with titleFocus=off', () => {
    expect(titlePullOf(new URLSearchParams(''))).toBe(true);
    expect(titlePullOf(new URLSearchParams('table&rung=0'))).toBe(true);
    expect(titlePullOf(new URLSearchParams('titleFocus=on'))).toBe(true);
    expect(titlePullOf(new URLSearchParams('titleFocus=off'))).toBe(false);
  });
});

describe('the cut-out over time', () => {
  it('arrives once the chooser is bare, not while the room is away', () => {
    const m = titleMotion(true);
    expect(m.at(1, 1)).toBeLessThan(0);
    expect(m.fromS()).toBeNull();
    expect(m.at(5, 0)).toBe(CUT_OUT.fromF);
    expect(m.fromS()).toBe(5);
    expect(m.at(5 + end, 0)).toBeCloseTo(1, 12);
  });
  it('leaves with the trip, stays behind the light on the way back, and arrives again on the bare chooser', () => {
    const m = titleMotion(true);
    m.at(0, 0);
    expect(m.at(end, 0)).toBeCloseTo(1, 12);
    expect(m.at(10, TITLE_LEAVE.share / 2)).toBeCloseTo(leavingAt(0.5, 1), 9);
    // (Behind the light by half the trip, before the rising map covers it.)
    expect(m.at(11, TITLE_LEAVE.share)).toBeCloseTo(CUT_OUT.pastF, 9);
    expect(TITLE_LEAVE.share).toBeLessThanOrEqual(0.5);
    expect(m.at(11.5, 1)).toBeCloseTo(CUT_OUT.pastF, 9);
    // (The map sinking: the trip's progress coming back down, the cut-out still behind the light.)
    expect(m.at(12, 0.5)).toBeCloseTo(CUT_OUT.pastF, 12);
    expect(m.at(13, 0)).toBe(CUT_OUT.fromF);
    expect(m.fromS()).toBe(13);
  });
  it('leaves from wherever the arrival had it', () => {
    const m = titleMotion(true);
    m.at(0, 0);
    const mid = arrivalAt(1, 0, true);
    expect(m.at(1, 0.001)).toBeCloseTo(leavingAt(0.001 / TITLE_LEAVE.share, mid), 12);
  });
  it('is at rest at once with the arrival off, and still leaves', () => {
    const m = titleMotion(false);
    expect(m.at(0, 0)).toBe(1);
    expect(m.at(1, 1)).toBeCloseTo(CUT_OUT.pastF, 12);
  });
});
