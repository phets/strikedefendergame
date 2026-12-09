/**
 * The area's trees pinned (in the strike video game; src/render/trees/areaForest.ts): two boxes of a made-up 6 by 4.5 km
 * land cover, the trees' numbers and the chunks' starts checksummed, and the woods' line sampled, against what main
 * 9719dbac gave before the build's pieces were made smaller (the corners' counts kept, the sort copying by index).
 *
 * @module
 */
import { expect, test } from 'vitest';
import { areaTrees, woodsLine } from '../../src/render/trees/areaForest';

/** FNV-1a over a typed array's bytes, as hex. */
const sum = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193) >>> 0; return h.toString(16); };

test('the same trees in the same order, and the same woods line, as before', () => {
  const nx = 200, ny = 150, heights = new Float32Array(nx * ny).map((_, k) => (k % nx) * 0.5 + Math.floor(k / nx) * 0.3), classes = new Uint8Array(nx * ny).map((_, k) => ((k * 7) % 11 < 7 ? 2 : 1));
  const g = { x0: 0, y0: 0, step: 30, nx, ny, heights, classes };
  const patch = new Float32Array(6 * 500).map((_, k) => (k % 6 === 0 ? 300 + (k % 97) : k % 6 === 1 ? 300 + (k % 89) : k % 6 === 5 ? k % 6 : (k % 13) / 10));
  const sums = [{ x0: 0, y0: 0, w: 5900, h: 4400 }, { x0: -200, y0: -150, w: 6500, h: 4900 }].map(box => {
    const t = areaTrees(g, box, patch, { x0: 300, y0: 300, w: 100, h: 100 }, 1.5);
    return [t.trees.length, sum(t.trees), sum(t.start)];
  });
  const w = woodsLine(g);
  let woods = 0;
  for (let y = -100; y < 4600; y += 3.7) for (let x = -100; x < 6100; x += 3.3) if (w(x, y)) woods++;
  expect({ sums, woods }).toEqual({ sums: [[3103476, '65cbaf84', '38c0166d'], [3211368, '45fa9c64', 'a1ad945e']], woods: 2032621 });
});
