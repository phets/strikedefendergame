/**
 * The video game's tests: a staged fall (src/render/destruction/stagedFalls.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { sideOf, stagedClipAt, stagesOf, type StagedTimes } from '../src/render/destruction/stagedFalls';
import type { CollapsePiece } from '../src/render/destruction/collapsePlan';

// A video game's houses crumbling in stages (src/render/destruction/stagedFalls.ts): the side of a piece the hit came
// from (its bake's), the snapshot's stages by building, and which clip shows when.

/** A piece 10 m long (x) and 8 m deep (z) at (100, 200), turned `turn`, unstretched. */
const piece = (turn = 0, sx = 1): CollapsePiece => ({ archetype: 'house1', variant: 'a', cx: 100, cy: 200, turn, sx, sy: 1, sz: 1, delay: 0 });
const size = { cx: 0, cz: 0, length: 10, depth: 8, height: 9 };

describe('a staged fall', () => {
  it('takes the side the hit came from in the piece\'s own frame: f its +Z (south), r its +x (east)', () => {
    expect(sideOf(piece(), size, { x: 100, y: 190 })).toBe('f');
    expect(sideOf(piece(), size, { x: 100, y: 210 })).toBe('b');
    expect(sideOf(piece(), size, { x: 112, y: 201 })).toBe('r');
    expect(sideOf(piece(), size, { x: 88, y: 199 })).toBe('l');
    // (Turned a quarter: its +x faces north (three's −z), so a hit from the north is on its r gable; mirrored, l.)
    expect(sideOf(piece(Math.PI / 2), size, { x: 100, y: 215 })).toBe('r');
    expect(sideOf(piece(Math.PI / 2, -1), size, { x: 100, y: 215 })).toBe('l');
    // (No hit: a side all the same, the same every time.)
    expect(sideOf(piece(), size, null)).toBe(sideOf(piece(), size, null));
  });

  it('reads the snapshot\'s stages by building, those reached only, its first blow the hit', () => {
    const out = stagesOf([{ index: 3, stage: 'damaged', t: 10, x: 1, y: 2 }, { index: 3, stage: 'burning', t: 14, x: 5, y: 6 }, { index: 4, stage: 'damaged', t: 30, x: null, y: null }], 20, new Map());
    expect(out.get(3)).toEqual({ tD: 10, tB: 14, hit: { x: 1, y: 2 } });
    expect(out.has(4)).toBe(false);
  });

  it('plays damaged from its time and holds it, then burning from its own time', () => {
    const st: StagedTimes = { tD: 10, tB: 14, hit: null };
    expect(stagedClipAt(st, 11, 2)).toEqual({ clip: 'damaged', t: 1 });
    expect(stagedClipAt(st, 13.9, 2).clip).toBe('damaged');
    expect(stagedClipAt(st, 15, 2)).toEqual({ clip: 'burning', t: 1 });
    expect(stagedClipAt({ tD: 10, tB: null, hit: null }, 99, 2)).toEqual({ clip: 'damaged', t: 89 });
    // (One blow past both at once: damaged played out first, then burning.)
    expect(stagedClipAt({ tD: 10, tB: 10, hit: null }, 11, 2)).toEqual({ clip: 'damaged', t: 1 });
    expect(stagedClipAt({ tD: 10, tB: 10, hit: null }, 13, 2)).toEqual({ clip: 'burning', t: 1 });
  });
});
