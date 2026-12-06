/**
 * The video game's tests: open lines on the overlay (src/ui/screenLine.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { clipSegment, LINE_MARGIN, screenLine, type Xyz } from '../src/ui/screenLine';

// A video game's HUD: open lines kept to what is in front of the camera and cut to the screen. A pinhole camera at the
// origin looking north (+y), 1000 px focal length, centred on a 1280 × 720 screen: a point behind it (y ≤ 1) projects
// mirrored and anywhere, as a real one does.
const view = { w: 1280, h: 720 };
const project = (p: Xyz) => ({ x: 640 + (1000 * p.x) / p.y, y: 360 - (1000 * p.z) / p.y, isVisible: p.y > 1 });
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const m = LINE_MARGIN * 1280;

describe('open lines on the overlay', () => {
  it('leave a line wholly in view as it is', () => {
    expect(screenLine([{ x: -10, y: 100, z: 0 }, { x: 10, y: 100, z: 0 }], project, view)).toBe('M540.0,360.0L740.0,360.0');
  });
  it('cut a line that runs beside the camera to the screen and its margin, however far its end projects', () => {
    // From ahead to just beside the camera: the near end projects to 500,000 px off-screen.
    const d = screenLine([{ x: 0, y: 1000, z: -20 }, { x: 500, y: 1.001, z: -20 }], project, view);
    const xs = numbers(d).filter((_, k) => k % 2 === 0);
    expect(d.startsWith('M640.0,380.0')).toBe(true);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1280 + m + 1e-6);
  });
  it('leave out what lies behind the camera, keeping the part in front', () => {
    // A pass line from behind the camera to ahead of it: only the part ahead is drawn, on the screen and its margin.
    const d = screenLine([{ x: 5, y: -500, z: -30 }, { x: 5, y: 2000, z: -30 }], project, view), n = numbers(d);
    expect(d).not.toBe('');
    for (let k = 0; k < n.length; k += 2) {
      expect(n[k]!).toBeGreaterThanOrEqual(-m - 1e-6); expect(n[k]!).toBeLessThanOrEqual(1280 + m + 1e-6);
      expect(n[k + 1]!).toBeGreaterThanOrEqual(-m - 1e-6); expect(n[k + 1]!).toBeLessThanOrEqual(720 + m + 1e-6);
    }
    expect(screenLine([{ x: 0, y: -100, z: 0 }, { x: 0, y: -10, z: 0 }], project, view)).toBe('');
  });
  it('clip a segment to a box, or drop it when it misses', () => {
    expect(clipSegment({ x: -100, y: 50 }, { x: 200, y: 50 }, { x0: 0, y0: 0, x1: 100, y1: 100 })).toEqual([{ x: 0, y: 50 }, { x: 100, y: 50 }]);
    expect(clipSegment({ x: -100, y: 150 }, { x: 200, y: 150 }, { x0: 0, y0: 0, x1: 100, y1: 100 })).toBeNull();
  });
});
