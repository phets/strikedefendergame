/**
 * The video game's tests: a battle's building places (src/rules/ground.ts placesNear, the enemy's nests' houses) and a
 * building outline's smallest box (src/render/marks/markLayer.ts boxOf, the nests' kit on its roof).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { boxOf } from '../src/render/marks/markLayer';
import { placesNear, PLACE_REACH } from '../src/rules/ground';
import { straightRoute } from './support/battle';

describe('a battle’s building places', () => {
  it('are the area’s houses within reach of its routes', () => {
    const spots = placesNear([straightRoute(3000)], [[1000, 100, 7], [1000, PLACE_REACH + 50, 8], [5000, 0, 9]], PLACE_REACH);
    expect(spots).toEqual([{ id: 'h0', x: 1000, y: 100, heading: 0, kind: 'building', building: 7 }]);
  });
});

describe('a building outline\'s smallest box', () => {
  it('finds a turned rectangle\'s middle, half sizes and turn', () => {
    const c = Math.cos(0.5), s = Math.sin(0.5), corner = (u: number, v: number) => [100 + u * c - v * s, 50 + u * s + v * c];
    const [x, y, hx, hy, cos, sin] = boxOf([...corner(-6, -2), ...corner(6, -2), ...corner(6, 2), ...corner(-6, 2)]);
    expect(x).toBeCloseTo(100, 6); expect(y).toBeCloseTo(50, 6);
    expect(Math.max(hx!, hy!)).toBeCloseTo(6, 6); expect(Math.min(hx!, hy!)).toBeCloseTo(2, 6);
    // (Its long side runs the rectangle's way: along the box's own x where that is its longer half, else its y.)
    const longX = hx! > hy! ? { x: cos!, y: sin! } : { x: -sin!, y: cos! };
    expect(Math.abs(longX.x * c + longX.y * s)).toBeCloseTo(1, 6);
  });
});
