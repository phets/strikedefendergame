/**
 * The game's title on the chooser (a video game's first screen, src/ui/table/titleFocus.ts): its shadow's focus pull,
 * the parameter that turns it off, and its fading under a rising sand map.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { TITLE_PULL, titlePull, titlePullOf, titleSharpness, titleShown } from '../src/ui/table/titleFocus';

describe('the title\'s focus pull', () => {
  it('starts out of focus, waits, comes into focus over the pull\'s time, and stays sharp', () => {
    const from = 10, end = from + TITLE_PULL.delayS + TITLE_PULL.s;
    expect(titleSharpness(from, from, true)).toBe(0);
    expect(titleSharpness(from + TITLE_PULL.delayS, from, true)).toBeCloseTo(0, 12);
    expect(titleSharpness(from + TITLE_PULL.delayS + TITLE_PULL.s / 2, from, true)).toBeCloseTo(0.5, 12);
    expect(titleSharpness(end, from, true)).toBe(1);
    expect(titleSharpness(end + 60, from, true)).toBe(1);
  });
  it('eases: slow off its start and into its end, never going back', () => {
    const from = 0, at = (u: number) => titleSharpness(TITLE_PULL.delayS + u * TITLE_PULL.s, from, true);
    expect(at(0.1)).toBeLessThan(0.05);
    expect(at(0.9)).toBeGreaterThan(0.95);
    for (let k = 1; k <= 100; k++) expect(at(k / 100)).toBeGreaterThanOrEqual(at((k - 1) / 100));
  });
  it('lasts about one and a half to two seconds', () => {
    expect(TITLE_PULL.s).toBeGreaterThanOrEqual(1.5);
    expect(TITLE_PULL.s).toBeLessThanOrEqual(2);
  });
  it('stays out of focus until the chooser is seen', () => {
    expect(titleSharpness(99, null, true)).toBe(0);
  });
  it('is sharp from the start with the pull off', () => {
    expect(titleSharpness(0, null, false)).toBe(1);
    expect(titleSharpness(0, 0, false)).toBe(1);
  });
});

describe('the pull\'s parameter', () => {
  it('is on by default and off only with titleFocus=off', () => {
    expect(titlePullOf(new URLSearchParams(''))).toBe(true);
    expect(titlePullOf(new URLSearchParams('table&rung=0'))).toBe(true);
    expect(titlePullOf(new URLSearchParams('titleFocus=on'))).toBe(true);
    expect(titlePullOf(new URLSearchParams('titleFocus=off'))).toBe(false);
  });
});

describe('the title over time', () => {
  it('starts its pull the first time the chooser is bare, not while a map is up', () => {
    const pull = titlePull(true);
    expect(pull.at(1, 1)).toEqual({ sharpness: 0, shown: 0 });
    expect(pull.at(5, 0).sharpness).toBe(0);
    expect(pull.at(5 + TITLE_PULL.delayS + TITLE_PULL.s, 0).sharpness).toBeCloseTo(1, 12);
    // (Once in focus it stays so: a map rising and sinking again pulls nothing.)
    pull.at(20, 1);
    expect(pull.at(21, 0).sharpness).toBe(1);
  });
  it('is sharp at once with the pull off', () => {
    expect(titlePull(false).at(0, 0)).toEqual({ sharpness: 1, shown: 1 });
  });
  it('fades as a map rises, gone by half way, whole on the bare chooser', () => {
    expect(titleShown(0)).toBe(1);
    expect(titleShown(0.25)).toBeCloseTo(0.25, 12);
    expect(titleShown(0.5)).toBe(0);
    expect(titleShown(1)).toBe(0);
    for (let k = 1; k <= 20; k++) expect(titleShown(k / 20)).toBeLessThanOrEqual(titleShown((k - 1) / 20));
  });
});

describe('the pull\'s start', () => {
  it('is told once the chooser is bare, and never with the pull off', () => {
    const pull = titlePull(true), off = titlePull(false);
    pull.at(2, 0.4);
    expect(pull.fromS()).toBeNull();
    pull.at(3, 0);
    pull.at(4, 0);
    expect(pull.fromS()).toBe(3);
    off.at(3, 0);
    expect(off.fromS()).toBeNull();
  });
});
