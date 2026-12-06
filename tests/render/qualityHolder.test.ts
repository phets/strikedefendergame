/**
 * The picture's settings held (a video game; src/render/core/quality.ts; the owner, 2026-12-04: nothing changes the
 * graphics by itself, a fresh install starts at the full look): the rung held stays through any frame times, its
 * scale with it, until it is set.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { createQualityHolder, RUNGS } from '../../src/render/core/quality';

/** A holder and the rungs and scales it put into the picture. */
function holder(start?: number | import('../../src/render/core/quality').Rung) {
  const put: { k: number; scale: number }[] = [];
  return { h: createQualityHolder((_r, scale, k) => { put.push({ k, scale }); }, start), put };
}

describe('the picture\'s settings held', () => {
  it('starts at the full look and puts it into the picture at once', () => {
    const { h, put } = holder();
    expect(h.state().rung).toBe(0);
    expect(put).toEqual([{ k: 0, scale: RUNGS[0]!.scale }]);
  });
  it('never moves by itself: far too slow frames and fast ones change neither the rung nor its scale', () => {
    const { h, put } = holder();
    for (let k = 0; k < 600; k++) h.frame(k % 50 === 0 ? 1400 : 80);
    for (let k = 0; k < 600; k++) h.frame(5);
    expect(h.state()).toMatchObject({ rung: 0, scale: RUNGS[0]!.scale });
    expect(put).toHaveLength(1);
  });
  it('moves only when set, and puts the same back on reapply', () => {
    const { h, put } = holder();
    h.set(3);
    h.reapply();
    expect(put.slice(1)).toEqual([{ k: 3, scale: RUNGS[3]!.scale }, { k: 3, scale: RUNGS[3]!.scale }]);
    expect(h.state().rung).toBe(3);
  });
});

describe('the player\'s own settings held', () => {
  it('starts from them, at their own scale, as no preset (-1)', () => {
    const own = { ...RUNGS[0]!, scale: 0.7, ao: false };
    const { h, put } = holder(own as never);
    expect(put).toEqual([{ k: -1, scale: 0.7 }]);
    expect(h.state()).toMatchObject({ rung: -1, scale: 0.7 });
    h.set(2);
    expect(h.state().rung).toBe(2);
  });
});
