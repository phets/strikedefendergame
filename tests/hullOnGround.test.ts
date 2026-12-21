/**
 * A ground vehicle laid on a slope (in the strike video game; src/render/units/hullOnGround.ts; the owner, 2026-12-21,
 * "the tank is not sitting properly on the slope"): on a sloped field, whatever the heading, all four corners of the
 * hull's underside lie on the ground; the tilt eases toward the ground's and takes it whole at first sight.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { easeSlope, hullMatrix, slopeUnder, type HullSlope } from '../src/render/units/hullOnGround';

/** A field rising `east` m per metre to the east and `north` per metre to the north, 120 m up at the origin. */
const field = (east: number, north: number) => (x: number, y: number) => 120 + east * x + north * y;

/** The ground's height under each corner of a hull laid at (x, y) heading `heading`, less the corner's (m): the model's
 * frame its length along −Z, its width along X, its underside at y = 0 (three's frame: z south). */
function cornerGaps(at: (x: number, y: number) => number, x: number, y: number, heading: number, length: number, width: number): number[] {
  const slope: HullSlope = { height: 0, forward: 0, right: 0 }, m = new THREE.Matrix4(), v = new THREE.Vector3();
  hullMatrix(m, x, y, heading, slopeUnder(at, x, y, heading, length, width, slope), 1);
  const gaps: number[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    v.set((sx * width) / 2, 0, (sz * length) / 2).applyMatrix4(m);
    gaps.push(at(v.x, -v.z) - v.y);
  }
  return gaps;
}

describe('a hull on the drawn ground', () => {
  it('lies on a slope along and across it, at every heading', () => {
    for (const [east, north] of [[0.27, 0], [0, -0.27], [0.18, 0.2], [-0.3, 0.12]] as const) {
      for (let heading = 0; heading < 2 * Math.PI; heading += Math.PI / 7) {
        for (const gap of cornerGaps(field(east, north), 300, -40, heading, 5.6, 2.8)) expect(Math.abs(gap)).toBeLessThan(0.01);
      }
    }
  });

  it('leans toward the low side: on a field falling to the east, a tank heading north drops its right track', () => {
    const slope = slopeUnder(field(-0.25, 0), 0, 0, 0, 5.6, 2.8, { height: 0, forward: 0, right: 0 });
    expect(slope.right).toBeCloseTo(-0.25, 6);
    expect(slope.forward).toBeCloseTo(0, 6);
    const m = hullMatrix(new THREE.Matrix4(), 0, 0, 0, slope, 1), right = new THREE.Vector3(1.4, 0, 0).applyMatrix4(m);
    expect(right.y).toBeLessThan(120);
  });

  it('eases its tilt toward the ground, its height at once, and takes the ground whole at first sight', () => {
    const held: HullSlope = { height: 100, forward: 0, right: 0 }, target: HullSlope = { height: 101, forward: 0.2, right: -0.1 };
    easeSlope(held, target, 1 / 60);
    expect(held.height).toBe(101);
    expect(held.forward).toBeGreaterThan(0);
    expect(held.forward).toBeLessThan(0.2);
    easeSlope(held, target, 0);
    expect(held.forward).toBe(0.2);
    expect(held.right).toBe(-0.1);
  });
});
