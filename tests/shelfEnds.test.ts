/**
 * The unit shelf's ends (a video game): the money's counters by the hundred, ten to a well, filled from the left; the
 * stars' pennants at half mast while open, at the top when met, at the cork when failed; a star's figure printed
 * without its unit (the pennant's pictogram says what it counts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { cardText, COUNTERS, counterSlot, counterCount, printedFigure, mastHeightM, PENNANTS } from '../src/ui/shelf/shelfEnds';

describe('the money end', () => {
  it('stacks a counter a hundred, floored, at most the tray full', () => {
    expect(counterCount(0)).toBe(0);
    expect(counterCount(99)).toBe(0);
    expect(counterCount(3500)).toBe(35);
    expect(counterCount(3599)).toBe(35);
    expect(counterCount(-200)).toBe(0);
    expect(counterCount(1e6)).toBe(COUNTERS.wells * COUNTERS.perWell);
  });
  it('fills each well to ten before the next, from the left', () => {
    expect(counterSlot(0)).toEqual({ well: 0, level: 0 });
    expect(counterSlot(9)).toEqual({ well: 0, level: 9 });
    expect(counterSlot(10)).toEqual({ well: 1, level: 0 });
    expect(counterSlot(34)).toEqual({ well: 3, level: 4 });
  });
});

describe('the stars end', () => {
  it('runs a met star up, slides a failed one down, holds an open one at half mast', () => {
    expect(mastHeightM('met')).toBe(PENNANTS.met);
    expect(mastHeightM('failed')).toBe(PENNANTS.failed);
    expect(mastHeightM('open')).toBe(PENNANTS.open);
    expect(PENNANTS.failed).toBeLessThan(PENNANTS.open);
    expect(PENNANTS.open).toBeLessThan(PENNANTS.met);
  });
  it('prints the figure without its unit', () => {
    expect(printedFigure('52 s')).toBe('52');
    expect(printedFigure('1 LOST')).toBe('1');
    expect(printedFigure('100 %')).toBe('100');
    expect(printedFigure('$1200')).toBe('$1200');
    expect(printedFigure('2/6')).toBe('2/6');
    expect(printedFigure('3 AT ONCE')).toBe('3');
    expect(printedFigure('0 IN')).toBe('0');
  });
  it('prints each figure against its target', () => {
    expect(cardText({ id: 'win', now: '2/6', target: 'TO END' })).toBe('2/6');
    expect(cardText({ id: 'thrift', now: '$1200', target: '≤ $3500' })).toBe('$1200/3500');
    expect(cardText({ id: 'aaQuick', now: '52 s', target: '≤ 45 s' })).toBe('0:52/0:45');
    expect(cardText({ id: 'noLoss', now: '1 LOST', target: '≤ 1 LOST' })).toBe('1/1');
    expect(cardText({ id: 'hold', now: '100 %', target: '≥ 60 %' })).toBe('100/60');
  });
});
