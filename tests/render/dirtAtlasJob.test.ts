/**
 * The blasts' dirt atlas drawn off the page's thread (in the strike video game; src/render/core/jobs.ts dirtAtlasJob,
 * asked by blasts.ts while the sheets load): through a copy as postMessage makes it, the very texels the page draws
 * itself (dirtPixels.ts, the texels main drew before they were split out), its buffer handed back; the texture made from them holds them.
 *
 * @module
 */
import { expect, it } from 'vitest';
import { dirtAtlasJob } from '../../src/render/core/jobs';
import { dirtAtlas } from '../../src/render/units/explosions/dirtAtlas';
import { dirtAtlasPixels } from '../../src/render/units/explosions/dirtPixels';

/** FNV-1a over the bytes, as hex. */
const sum = (b: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193) >>> 0; return h.toString(16); };

it('the dirt atlas from a load worker is the page\'s own, to the bit', () => {
  const { value, transfer } = dirtAtlasJob(), copied = structuredClone(value), here = dirtAtlasPixels();
  // (The texels main drew before the split, dirtAtlas.ts of b7200609.)
  expect(sum(here)).toBe('8bf60d6a');
  expect(sum(copied)).toBe(sum(here));
  expect(transfer).toEqual([value.buffer]);
  expect(dirtAtlas(copied).image.data).toBe(copied);
  expect(sum(dirtAtlas().image.data as Uint8Array)).toBe(sum(here));
});
