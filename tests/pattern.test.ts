import { describe, expect, it } from 'vitest';
import { aimsOf, densityOf, layPattern, limitsOf, type Pattern } from '../src/rules/pattern';
import { createRng } from '../src/rules/rng';

const at = { x: 100, y: 200 }, east = Math.PI / 2;
const stick: Pattern = { shape: 'stick', count: 5, minSpacing: 10, maxSpacing: 50 };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('the pattern is what the player draws', () => {
  it('lays a stick evenly from the press to the release', () => {
    const l = layPattern(stick, at, { x: 220, y: 200 }, 0);
    const pts = aimsOf(stick, l, createRng(1));
    expect(pts[0]!.x).toBeCloseTo(100, 6);
    expect(pts[4]!.x).toBeCloseTo(220, 6);
    expect(pts[1]!.x - pts[0]!.x).toBeCloseTo(30, 6);
    expect(l.isAtMax).toBe(false);
  });
  it('holds a drawing longer than the greatest length at it, and says so', () => {
    const l = layPattern(stick, at, { x: 1000, y: 200 }, 0);
    expect(l.length).toBe(limitsOf(stick).max);
    expect(l.isAtMax).toBe(true);
  });
  it('makes a click the tightest pattern at the press, along the approach', () => {
    const l = layPattern(stick, at, at, east);
    expect(l.length).toBe(limitsOf(stick).min);
    expect(l.heading).toBe(east);
    expect(densityOf(stick, l)).toBe(1);
    const pts = aimsOf(stick, l, createRng(1));
    expect(dist(pts[0]!, at)).toBeCloseTo(0, 6);
    expect(pts[4]!.x).toBeCloseTo(140, 6);
  });
  it('lays a cluster as an ellipse along the segment, narrower as it is shorter', () => {
    const c: Pattern = { shape: 'cluster', count: 400, minLength: 100, maxLength: 400, widthRatio: 0.3 };
    const pts = aimsOf(c, layPattern(c, at, { x: 400, y: 200 }, 0), createRng(2));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(100 - 1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(400 + 1e-6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(90 + 1e-6);
  });
  it('centres a salvo on the press with the drag as its radius, clamped', () => {
    const p: Pattern = { shape: 'salvo', count: 300, minRadius: 20, maxRadius: 120 };
    const l = layPattern(p, at, { x: 160, y: 200 }, 0);
    expect(l.length).toBe(60);
    for (const q of aimsOf(p, l, createRng(3))) expect(dist(q, at)).toBeLessThanOrEqual(60 + 1e-6);
    expect(layPattern(p, at, { x: 900, y: 200 }, 0).length).toBe(120);
  });
  it('aims a point weapon at the press', () => {
    expect(aimsOf({ shape: 'point' }, layPattern({ shape: 'point' }, at, { x: 150, y: 250 }, 0), createRng(4))).toEqual([at]);
  });
});
