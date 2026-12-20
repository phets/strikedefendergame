/**
 * The briefings painted off the page's thread (in the strike video game; src/ui/board/briefOffThread.ts): the slides
 * shared among the workers, the page's own marks and maps never replaced by a worker's, and the old path taken where
 * no worker can paint (here: no Worker, no OffscreenCanvas). The pixels themselves are compared in the browser:
 * tools/briefWorkerCheck.mjs (96 marks and 4 maps, 10 M pixels, none apart, 2026-12-20).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { canPaintOffThread, paintBriefsOffThread, shareOut } from '../src/ui/board/briefOffThread';
import { keepMarks, keptMarks } from '../src/ui/board/boardArt';
import { keepMaps, paintedMaps } from '../src/ui/board/briefArt';
import type { Slide } from '../src/ui/board/boardLayout';

const picture = (w: number) => ({ width: w, height: 1 }) as unknown as HTMLCanvasElement;

describe('the briefings painted in workers', () => {
  it('share the slides round the workers, none empty', () => {
    expect(shareOut([1, 2, 3, 4], 2)).toEqual([[1, 3], [2, 4]]);
    expect(shareOut([1], 2)).toEqual([[1]]);
    expect(shareOut([1, 2, 3], 4)).toEqual([[1], [2], [3]]);
  });
  it('never replace a mark or a map the page painted itself', () => {
    keepMarks([['test mark', { c: picture(1), ox: 0, oy: 0 }]]);
    keepMarks([['test mark', { c: picture(2), ox: 0, oy: 0 }], ['test mark 2', { c: picture(3), ox: 0, oy: 0 }]]);
    const marks = new Map(keptMarks());
    expect(marks.get('test mark')!.c.width).toBe(1);
    expect(marks.get('test mark 2')!.c.width).toBe(3);
    keepMaps([['test-map wall', picture(5)]]);
    keepMaps([['test-map wall', picture(6)]]);
    expect(new Map(paintedMaps()).get('test-map wall')!.width).toBe(5);
  });
  it('fall back to the page where there is no worker or OffscreenCanvas', async () => {
    expect(canPaintOffThread()).toBe(false);
    const slide: Slide = { items: [], controls: [] };
    expect(await paintBriefsOffThread([slide])).toBe(false);
    expect(await paintBriefsOffThread([])).toBe(true);
  });
});
