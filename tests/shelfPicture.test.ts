/**
 * The unit shelf's picture kept through a small change of the window (a video game; src/ui/shelf/shelf.ts isResized): a
 * target sized again is disposed and the shelf's every material built once more, so it is made again only past 40 %.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { isResized } from '../src/ui/shelf/shelf';

describe('the shelf picture kept through a resize', () => {
  it('keeps the picture from 900 to 720 px high (the owner going fullscreen in the dive) and back', () => {
    expect(isResized({ width: 400, height: 135 }, 320, 108)).toBe(false);
    expect(isResized({ width: 320, height: 108 }, 400, 135)).toBe(false);
  });
  it('makes it again past 40 % either way, or when its shape changes', () => {
    expect(isResized({ width: 320, height: 108 }, 640, 216)).toBe(true);
    expect(isResized({ width: 640, height: 216 }, 320, 108)).toBe(true);
    expect(isResized({ width: 320, height: 108 }, 400, 108)).toBe(true);
  });
});
