/**
 * The checks' browser noise (a video game; tools/browserNoise.mjs): only headless Chrome's missing audio device is let
 * through; every other console error still fails the smoke.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a tool's plain module, without types
import { isBrowserNoise } from '../tools/browserNoise.mjs';

describe('the browser\'s own console errors', () => {
  it('let through the missing audio device, word for word', () => {
    expect(isBrowserNoise('The AudioContext encountered an error from the audio device or the WebAudio renderer.')).toBe(true);
  });
  it('never the game\'s, nor a near match', () => {
    expect(isBrowserNoise('Failed to fetch')).toBe(false);
    expect(isBrowserNoise('The AudioContext encountered an error from the audio device or the WebAudio renderer. And more.')).toBe(false);
    expect(isBrowserNoise('AudioContext: decodeAudioData failed')).toBe(false);
  });
});
