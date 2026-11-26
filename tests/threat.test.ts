/**
 * The reach rings' screen paths (src/ui/threat.ts): cut to the screen with a margin, and only where they lie in front of
 * the camera, so a ring seen from close inside never runs hundreds of thousands of pixels off the screen.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { clipToBox, frontArc } from '../src/ui/threat';

const BOX = { x0: -100, y0: -100, x1: 1100, y1: 800 };

describe('clipToBox', () => {
  it('keeps a polygon wholly inside', () => {
    const poly = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(clipToBox(poly, BOX)).toEqual(poly);
  });
  it('cuts a polygon reaching far off the screen to the box', () => {
    const poly = [{ x: 500, y: 300 }, { x: 200000, y: 300 }, { x: 200000, y: 150000 }, { x: 500, y: 600 }];
    const out = clipToBox(poly, BOX);
    expect(out.length).toBeGreaterThanOrEqual(3);
    for (const p of out) {
      expect(p.x).toBeGreaterThanOrEqual(BOX.x0 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(BOX.x1 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(BOX.y0 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(BOX.y1 + 1e-6);
    }
  });
  it('drops a polygon wholly outside', () => {
    expect(clipToBox([{ x: 5000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 50 }], BOX)).toEqual([]);
  });
});

describe('frontArc', () => {
  // A ring whose points with a positive cosine lie in front of the camera.
  const at = (a: number) => ({ x: Math.sin(a) * 100, y: Math.cos(a) * 100, isVisible: Math.cos(a) > 0 });
  it('keeps every point of a ring wholly in front', () => {
    expect(frontArc(a => ({ ...at(a), isVisible: true }), 48)).toHaveLength(48);
  });
  it('drops a ring wholly behind', () => {
    expect(frontArc(a => ({ ...at(a), isVisible: false }), 48)).toEqual([]);
  });
  it('keeps only the part in front, ending at the crossings', () => {
    const arc = frontArc(at, 48);
    expect(arc.length).toBeGreaterThan(20);
    for (const p of arc) expect(p.y).toBeGreaterThanOrEqual(-1e-6);
    // Its ends lie close to where the ring passes behind (y = 0).
    expect(Math.abs(arc[0]!.y)).toBeLessThan(0.5);
    expect(Math.abs(arc[arc.length - 1]!.y)).toBeLessThan(0.5);
  });
});
