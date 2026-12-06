/**
 * The video game's tests: the weapons' fixed footprints (src/rules/pattern.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { aimsOf, layPattern, patternSizeOf, type Pattern } from '../src/rules/pattern';
import { createRng } from '../src/rules/rng';

const at = { x: 100, y: 200 }, east = Math.PI / 2;
const stick: Pattern = { shape: 'stick', count: 5, spacing: 10 };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('every weapon has one fixed footprint; the drag sets only its direction (the owner, 2026-11-29)', () => {
  it('lays a stick at its fixed spacing from the press, along the drag, however long the drag', () => {
    for (const end of [{ x: 120, y: 200 }, { x: 220, y: 200 }, { x: 1000, y: 200 }]) {
      const l = layPattern(stick, at, end, 0), pts = aimsOf(stick, l, createRng(1));
      expect(l.length).toBe(patternSizeOf(stick));
      expect(l.heading).toBeCloseTo(east, 9);
      expect(pts[0]!.x).toBeCloseTo(100, 6);
      expect(pts[1]!.x - pts[0]!.x).toBeCloseTo(10, 6);
    }
  });
  it('makes a click the same footprint at the press, along the approach', () => {
    const l = layPattern(stick, at, at, east);
    expect(l.length).toBe(patternSizeOf(stick));
    expect(l.heading).toBe(east);
    const pts = aimsOf(stick, l, createRng(1));
    expect(dist(pts[0]!, at)).toBeCloseTo(0, 6);
    expect(pts[4]!.x).toBeCloseTo(140, 6);
  });
  it('lays a cluster as its fixed ellipse along the drag', () => {
    const c: Pattern = { shape: 'cluster', count: 400, length: 100, widthRatio: 0.3 };
    const pts = aimsOf(c, layPattern(c, at, { x: 400, y: 200 }, 0), createRng(2));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(100 - 1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(200 + 1e-6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(30 + 1e-6);
  });
  it('centres a salvo on the press at its fixed radius, whatever the drag', () => {
    const p: Pattern = { shape: 'salvo', count: 300, radius: 20 };
    for (const end of [at, { x: 160, y: 200 }, { x: 900, y: 200 }]) {
      const l = layPattern(p, at, end, 0);
      expect(l.length).toBe(20);
      for (const q of aimsOf(p, l, createRng(3))) expect(dist(q, at)).toBeLessThanOrEqual(20 + 1e-6);
    }
  });
  it('aims a point weapon at the press', () => {
    expect(aimsOf({ shape: 'point' }, layPattern({ shape: 'point' }, at, { x: 150, y: 250 }, 0), createRng(4))).toEqual([at]);
  });
  it('gives every weapon of the table one size, never a range (the owner, 2026-12-01: impact areas are fixed)', () => {
    for (const a of balance.assets) {
      const keys = Object.keys(a.weapon.pattern);
      expect(keys.filter(k => /^(min|max)/.test(k)), a.id).toEqual([]);
      expect(patternSizeOf(a.weapon.pattern as Pattern), a.id).toBeGreaterThanOrEqual(0);
    }
  });
});
