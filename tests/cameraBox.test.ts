/**
 * The battle camera's box follows the mission's own patch (a video game's camera limits): a Lübeck mission's camera
 * must stay over Lübeck's patch, not Geisa's (the owner's bug of 2026-11-28: the first pan left the map).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { comingInAt, ENTRY_MARGIN_M, limitsOnPatch, PATCH_MARGIN_M, takingIn } from '../src/game/cameraBox';
import { patchBox, type BoxFile } from '../src/area/patchBox';
import type { CameraLimits } from '../src/ui/camera';

const BASE: CameraLimits = { distMin: 150, distMax: 2000, box: { x0: 0, y0: 0, x1: 1, y1: 1 } };
const squareOf = (area: string, patch: string) => patchBox((JSON.parse(readFileSync(`areas/${area}/${patch}/patch.json`, 'utf8')) as { box: BoxFile }).box);

describe('the battle camera box', () => {
  it("is Geisa's old box on Geisa's patch", () => {
    expect(limitsOnPatch(BASE, squareOf('pointalpha-1985', 'patch-geisa')).box).toEqual({ x0: -100 + 150, y0: -5376 + 150, x1: 1900 - 150, y1: -3376 - 150 });
  });

  for (const patch of ['patch-travemuende', 'patch-herrenbruecke']) {
    it(`holds a Lübeck mission over its own patch (${patch})`, () => {
      const square = squareOf('luebeck-1985', patch), box = limitsOnPatch(BASE, square).box!;
      expect(box.x0).toBe(square.x0 + PATCH_MARGIN_M);
      expect(box.x1).toBe(square.x0 + square.w - PATCH_MARGIN_M);
      expect(box.y0).toBe(square.y0 + PATCH_MARGIN_M);
      expect(box.y1).toBe(square.y0 + square.h - PATCH_MARGIN_M);
      // and it does not overlap Geisa's patch at all, the box every mission used before
      const geisa = squareOf('pointalpha-1985', 'patch-geisa');
      const overlaps = box.x0 < geisa.x0 + geisa.w && box.x1 > geisa.x0 && box.y0 < geisa.y0 + geisa.h && box.y1 > geisa.y0;
      expect(overlaps).toBe(false);
    });
  }

  it('keeps the base distances', () => {
    const l = limitsOnPatch(BASE, { x0: 0, y0: 0, w: 2000, h: 2000 });
    expect([l.distMin, l.distMax]).toEqual([150, 2000]);
  });
});

describe("a mission's camera box takes in where its enemies come in", () => {
  it('grows the box round each point by the margin, and keeps the rest', () => {
    const l = takingIn({ ...BASE, box: { x0: 0, y0: 0, x1: 100, y1: 100 } }, [[500, 50], [50, -300]]);
    expect(l.box).toEqual({ x0: 50 - ENTRY_MARGIN_M, y0: -300 - ENTRY_MARGIN_M, x1: 500 + ENTRY_MARGIN_M, y1: 50 + ENTRY_MARGIN_M });
    expect([l.distMin, l.distMax]).toEqual([150, 2000]);
  });

  // The owner, 2026-12-06: in SILVER the camera couldn't pan to the incoming columns. Every mission: every entry and
  // landing beach is inside its camera box, with the margin to spare.
  for (const chapter of ['geisa', 'harz', 'luebeck']) {
    const c = JSON.parse(readFileSync(`src/missions/${chapter}/chapter.json`, 'utf8')) as { area: string; patch: string };
    for (const n of [1, 2, 3, 4]) {
      const m = JSON.parse(readFileSync(`src/missions/${chapter}/m${n}.json`, 'utf8')) as { id: string; patch?: string; entries: Record<string, [number, number]>; landings?: Record<string, [number, number]> };
      it(`${m.id}: the camera reaches every entry`, () => {
        const box = takingIn(limitsOnPatch(BASE, squareOf(c.area, m.patch ?? c.patch)), comingInAt(m)).box!;
        for (const [x, y] of comingInAt(m)) {
          expect(x - ENTRY_MARGIN_M).toBeGreaterThanOrEqual(box.x0);
          expect(x + ENTRY_MARGIN_M).toBeLessThanOrEqual(box.x1);
          expect(y - ENTRY_MARGIN_M).toBeGreaterThanOrEqual(box.y0);
          expect(y + ENTRY_MARGIN_M).toBeLessThanOrEqual(box.y1);
        }
      });
    }
  }
});
