/**
 * The area's trees worked out off the page's thread (in the strike video game; src/render/core/jobs.ts areaTreesJob, run
 * by the load's workers, src/render/core/workerPool.ts): asked through a copy made as postMessage makes it, the job
 * gives the very trees, to the bit, that the page's own paced path gives (woodsPart.ts's fallback), with roads, rivers
 * and a cleared border strip; and the same pinned trees as before with none (areaForestPinned.test.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { areaTreesJob, type AreaTreesAsk } from '../../src/render/core/jobs';
import { paced } from '../../src/render/core/paced';
import { offThread } from '../../src/render/core/workerPool';
import { areaTreesInPieces } from '../../src/render/trees/areaForest';
import { roadClearance, roadClearanceInPieces } from '../../src/render/trees/roadClear';

/** FNV-1a over a typed array's bytes, as hex. */
const sum = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193) >>> 0; return h.toString(16); };

/** areaForestPinned.test.ts's made-up 6 by 4.5 km land cover, its patch's trees and box. */
function land(): Pick<AreaTreesAsk, 'grid' | 'patch' | 'patchBox'> {
  const nx = 200, ny = 150, heights = new Float32Array(nx * ny).map((_, k) => (k % nx) * 0.5 + Math.floor(k / nx) * 0.3), classes = new Uint8Array(nx * ny).map((_, k) => ((k * 7) % 11 < 7 ? 2 : 1));
  const patch = new Float32Array(6 * 500).map((_, k) => (k % 6 === 0 ? 300 + (k % 97) : k % 6 === 1 ? 300 + (k % 89) : k % 6 === 5 ? k % 6 : (k % 13) / 10));
  return { grid: { x0: 0, y0: 0, step: 30, nx, ny, heights, classes }, patch, patchBox: { x0: 300, y0: 300, w: 100, h: 100 } };
}

/** A road across the land, a river with its width, and a border strip through the patch. */
const LANES = [
  { pts: [[0, 100], [2000, 900], [5900, 1200]] as [number, number][] },
  { pts: [[800, 0], [1300, 2500], [1000, 4400]] as [number, number][], width: 10 },
];
const CLEARED = [{ pts: [[300, 350], [400, 350]] as [number, number][], width: 20 }];

describe('the trees worked out in a load worker', () => {
  it('are the pinned trees with no corridors', () => {
    const sums = [{ x0: 0, y0: 0, w: 5900, h: 4400 }, { x0: -200, y0: -150, w: 6500, h: 4900 }].map(box => {
      const t = areaTreesJob(structuredClone({ ...land(), box, sinkM: 1.5, lanes: [], marginM: 4, cleared: null })).value;
      return [t.trees.length, sum(t.trees), sum(t.start)];
    });
    expect(sums).toEqual([[3103476, '65cbaf84', '38c0166d'], [3211368, '45fa9c64', 'a1ad945e']]);
  });

  it('are the page\'s own paced trees, to the bit, with roads, rivers and a cleared strip', async () => {
    const box = { x0: -200, y0: -150, w: 6500, h: 4900 }, ask: AreaTreesAsk = { ...land(), box, sinkM: 1.5, lanes: LANES, marginM: 4, cleared: CLEARED };
    const { value, transfer } = areaTreesJob(structuredClone(ask));
    const step = async () => {};
    const here = await paced(areaTreesInPieces(ask.grid, box, ask.patch, ask.patchBox, 1.5, await paced(roadClearanceInPieces(LANES, 4), step), roadClearance(CLEARED, 4)), step);
    expect([value.trees.length, sum(value.trees), sum(value.start)]).toEqual([here.trees.length, sum(here.trees), sum(here.start)]);
    expect(value.trees.length).toBeLessThan(3211368);
    expect({ ...value, trees: null, start: null }).toEqual({ ...here, trees: null, start: null });
    // (Its two arrays handed back, not copied.)
    expect(transfer).toEqual([value.trees.buffer, value.start.buffer]);
  });

  it('is refused where the page has no workers, so the page works it out itself', async () => {
    await expect(offThread('areaTrees', { ...land(), box: { x0: 0, y0: 0, w: 100, h: 100 }, sinkM: 1.5, lanes: [], marginM: 4, cleared: null })).rejects.toThrow(/no load workers/);
  });
});
