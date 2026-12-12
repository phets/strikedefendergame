/**
 * The pause panel's arrow keys round its choices (a video game's menu on the wall's screen; src/ui/board/boardKeys.ts).
 * (The graphics levers' values are the board's scales now: tests/boardLayout.test.ts.)
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { focusAfter } from '../src/ui/board/boardKeys';

describe('the pause panel\'s focus', () => {
  it('moves on with right and down, back with left and up, round the ends', () => {
    expect(focusAfter('ArrowRight', 0, 5)).toBe(1);
    expect(focusAfter('ArrowDown', 4, 5)).toBe(0);
    expect(focusAfter('ArrowLeft', 0, 5)).toBe(4);
    expect(focusAfter('ArrowUp', 3, 5)).toBe(2);
    for (const code of ['Enter', 'Escape', 'Space', 'KeyP', 'Minus', 'Equal']) expect(focusAfter(code, 2, 5)).toBeNull();
  });
});
