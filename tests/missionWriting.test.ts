/**
 * The video game's tests: the mission slide's writing at one size (src/ui/table/missionSlide.ts onePen; the owner,
 * 2026-12-13: every name on the projected map in the lettered face, all the same size), and its marks as the
 * operations room's gallery reads them (marksOf).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { marksOf, onePen } from '../src/ui/table/missionSlide';

describe('the mission slide writing at one pen', () => {
  it('takes the largest pen every name fits at, in 4 % steps down from the most', () => {
    expect(onePen(100, () => true)).toBe(100);
    // (Each name fits from its own pen down: the one pen is the smallest of theirs, on the steps.)
    const own = [90, 75, 96];
    expect(onePen(100, pen => own.every(o => pen <= o))).toBeCloseTo(72, 6);
  });
  it('stops at half the most when nothing fits', () => {
    expect(onePen(100, () => false)).toBe(50);
  });
});

describe('the mission slide marks from the operations room gallery', () => {
  it('draws the circled numbers and stars half as large again and a locked mission darker, only in the room', () => {
    const table = marksOf(false), room = marksOf(true);
    expect(table.mark).toBe(1);
    expect(room.mark).toBe(1.5);
    const alpha = (ink: string) => Number(/,([\d.]+)\)$/.exec(ink)![1]);
    expect(alpha(table.faint)).toBeCloseTo(0.42, 6);
    expect(alpha(room.faint)).toBeCloseTo(0.72, 6);
  });
});
