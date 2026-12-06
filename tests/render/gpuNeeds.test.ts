/**
 * What the game asks of the browser's GPU (src/render/gpuNeeds.ts).
 *
 * @module
 */
import { expect, test } from 'vitest';

import { gpuShortfall, limitsToAsk, REQUIRED_LIMITS } from '../../src/render/gpuNeeds';

/** An RTX 5080 as Chrome reports it (the limits that matter here, rounded). */
const rtx = { features: ['texture-compression-bc', 'timestamp-query', 'indirect-first-instance'], limits: { maxTextureDimension2D: 16384, maxTextureArrayLayers: 2048, maxStorageBufferBindingSize: 2 ** 31, maxBufferSize: 2 ** 32 } };

test('a desktop GPU with BC textures and big enough limits falls short of nothing', () => {
  expect(gpuShortfall(rtx)).toEqual([]);
});

test('a GPU without BC textures, or with small limits, is named for each shortfall', () => {
  const phone = { features: ['texture-compression-astc'], limits: { ...rtx.limits, maxTextureDimension2D: 4096, maxBufferSize: 2 ** 27 } };
  expect(gpuShortfall(phone)).toEqual(['feature texture-compression-bc', 'maxTextureDimension2D 4096 (needs 8192)', `maxBufferSize ${2 ** 27} (needs ${2 ** 28})`]);
});

test('the device is asked for what the game needs, never more than the adapter has', () => {
  expect(limitsToAsk(rtx)).toEqual(REQUIRED_LIMITS);
  expect(limitsToAsk({ features: [], limits: { ...rtx.limits, maxBufferSize: 2 ** 27 } }).maxBufferSize).toBe(2 ** 27);
});
