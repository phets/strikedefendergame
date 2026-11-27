/**
 * The battle camera's box follows the mission's own patch (a video game's camera limits): a Lübeck mission's camera
 * must stay over Lübeck's patch, not Geisa's (the owner's bug of 2026-11-28: the first pan left the map).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limitsOnPatch, PATCH_MARGIN_M, type PatchSquare } from '../src/game/cameraBox';
import type { CameraLimits } from '../src/ui/camera';

const BASE: CameraLimits = { distMin: 150, distMax: 2000, box: { x0: 0, y0: 0, x1: 1, y1: 1 } };
const squareOf = (area: string, patch: string) => (JSON.parse(readFileSync(`areas/${area}/${patch}/patch.json`, 'utf8')) as { box: PatchSquare }).box;

describe('the battle camera box', () => {
  it("is Geisa's old box on Geisa's patch", () => {
    expect(limitsOnPatch(BASE, squareOf('pointalpha-1985', 'patch-geisa')).box).toEqual({ x0: -100 + 150, y0: -5376 + 150, x1: 1900 - 150, y1: -3376 - 150 });
  });

  for (const patch of ['patch-travemuende', 'patch-herrenbruecke']) {
    it(`holds a Lübeck mission over its own patch (${patch})`, () => {
      const square = squareOf('luebeck-1985', patch), box = limitsOnPatch(BASE, square).box!;
      expect(box.x0).toBe(square.x0 + PATCH_MARGIN_M);
      expect(box.x1).toBe(square.x0 + square.size - PATCH_MARGIN_M);
      expect(box.y0).toBe(square.y0 + PATCH_MARGIN_M);
      expect(box.y1).toBe(square.y0 + square.size - PATCH_MARGIN_M);
      // and it does not overlap Geisa's patch at all, the box every mission used before
      const geisa = squareOf('pointalpha-1985', 'patch-geisa');
      const overlaps = box.x0 < geisa.x0 + geisa.size && box.x1 > geisa.x0 && box.y0 < geisa.y0 + geisa.size && box.y1 > geisa.y0;
      expect(overlaps).toBe(false);
    });
  }

  it('keeps the base distances', () => {
    const l = limitsOnPatch(BASE, { x0: 0, y0: 0, size: 2000 });
    expect([l.distMin, l.distMax]).toEqual([150, 2000]);
  });
});
