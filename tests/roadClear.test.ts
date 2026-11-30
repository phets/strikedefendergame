/**
 * The roads' corridors through the woods (src/render/trees/roadClear.ts), in the strike video game: no tree within a
 * road's half width and the margin, any tree past it, across buckets.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { roadClearance } from '../src/render/trees/roadClear';

describe('roadClearance', () => {
  const clear = roadClearance([{ pts: [[0, 0], [100, 0], [100, 100]], width: 6 }], 4);
  it('keeps a tree off the road and its margin', () => {
    expect(clear(50, 0)).toBe(false);
    expect(clear(50, 6.9)).toBe(false);
    expect(clear(93.5, 50)).toBe(false);
  });
  it('lets a tree stand past it, near a bucket edge too', () => {
    expect(clear(50, 7.1)).toBe(true);
    expect(clear(39.9, 30)).toBe(true);
    expect(clear(-500, -500)).toBe(true);
  });
});
