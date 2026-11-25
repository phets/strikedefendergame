import { describe, expect, it } from 'vitest';
import { aimsOf, isDirected, type Pattern } from '../src/rules/pattern';
import { createRng } from '../src/rules/rng';

const at = { x: 100, y: 200 }, east = Math.PI / 2;
const spread = (pts: { x: number; y: number }[]) => ({
  dx: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)),
  dy: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)),
});

describe('weapon patterns', () => {
  it('lays a stick from the press along the drag, spaced (the press is its first bomb)', () => {
    const pts = aimsOf({ shape: 'stick', count: 5, spacing: 40 }, at, east, createRng(1));
    expect(pts).toHaveLength(5);
    expect(pts[0]!.x).toBeCloseTo(at.x, 6);
    expect(pts[4]!.x).toBeCloseTo(at.x + 160, 6);
    expect(spread(pts).dx).toBeCloseTo(160, 6);
    expect(spread(pts).dy).toBeCloseTo(0, 6);
  });
  it('spreads a cluster over an ellipse longer along the drag than across', () => {
    const pts = aimsOf({ shape: 'cluster', count: 400, length: 300, width: 100 }, at, east, createRng(2));
    const s = spread(pts);
    expect(Math.min(...pts.map(p => p.x))).toBeGreaterThanOrEqual(at.x - 1e-6);
    expect(s.dx).toBeLessThanOrEqual(300);
    expect(s.dy).toBeLessThanOrEqual(100);
    expect(s.dx).toBeGreaterThan(2 * s.dy);
  });
  it('scatters a salvo in a circle, whatever the drag', () => {
    const p: Pattern = { shape: 'salvo', count: 300, radius: 80 };
    expect(isDirected(p)).toBe(false);
    for (const q of aimsOf(p, at, east, createRng(3))) expect(Math.hypot(q.x - at.x, q.y - at.y)).toBeLessThanOrEqual(80);
  });
  it('aims a point weapon at the point, and a strafe along a narrow line', () => {
    expect(aimsOf({ shape: 'point' }, at, east, createRng(4))).toEqual([at]);
    const s = spread(aimsOf({ shape: 'strafe', count: 30, length: 400, width: 10 }, at, east, createRng(5)));
    expect(s.dx).toBeCloseTo(400, 6);
    expect(s.dy).toBeLessThanOrEqual(10);
  });
});
