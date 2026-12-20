/**
 * The marks' woods footprints worked out off the page's thread (in the strike video game; src/render/core/jobs.ts
 * treeCoversJob, started by markLayer.ts startWoods as soon as the woods' trees are made): asked through a copy made as
 * postMessage makes it, the job gives the very cells, to the bit, that the page's own paced path gives (woodsCover.ts
 * woodsCover and crownsCover with the world's step), over a made-up area's trees.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { treeCoversJob } from '../../src/render/core/jobs';
import { areaTrees } from '../../src/render/trees/areaForest';
import { crownsCover, woodsCover } from '../../src/render/marks/woodsCover';

/** areaForestPinned.test.ts's made-up 6 by 4.5 km land cover's trees, with a patch of baked ones. */
function trees(): Float32Array {
  const nx = 200, ny = 150, heights = new Float32Array(nx * ny).map((_, k) => (k % nx) * 0.5 + Math.floor(k / nx) * 0.3), classes = new Uint8Array(nx * ny).map((_, k) => ((k * 7) % 11 < 7 ? 2 : 1));
  const patch = new Float32Array(6 * 500).map((_, k) => (k % 6 === 0 ? 300 + (k % 97) : k % 6 === 1 ? 300 + (k % 89) : k % 6 === 5 ? k % 6 : (k % 13) / 10));
  return areaTrees({ x0: 0, y0: 0, step: 30, nx, ny, heights, classes }, { x0: 0, y0: 0, w: 5900, h: 4400 }, patch, { x0: 300, y0: 300, w: 100, h: 100 }, 1.5).trees;
}

describe('the woods footprints worked out in a load worker', () => {
  it('are the page\'s own paced footprints, to the bit', async () => {
    const t = trees(), box = { x0: -500, y0: -800, size: 7000 }, ask = { trees: t, box, woodsSide: 1400, crownsSide: 2800 };
    const { value, transfer } = await treeCoversJob(structuredClone(ask));
    let steps = 0;
    const step = async () => { steps++; };
    const woods = await woodsCover(t, box, 1400, step), crowns = await crownsCover(t, box, 2800, step);
    expect(steps).toBeGreaterThan(3);
    expect(Buffer.from(value.woods).equals(Buffer.from(woods))).toBe(true);
    expect(Buffer.from(value.crowns).equals(Buffer.from(crowns))).toBe(true);
    // (Something to cover: closed woods and crowns both found.)
    expect(woods.some(v => v === 255) && crowns.some(v => v === 255)).toBe(true);
    // (Its two grids handed back, not copied.)
    expect(transfer).toEqual([value.woods.buffer, value.crowns.buffer]);
  });
});
