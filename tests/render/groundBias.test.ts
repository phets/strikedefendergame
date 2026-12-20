/**
 * What lies on the ground never covers the vehicles on it (a video game; the owner, 2026-12-20: "a tank becomes hidden
 * under a road as I zoom out"): the ground layers' depth bias is constant (src/render/ground/groundBias.ts), never
 * slope-scaled, so at the farthest play distance it draws them only centimetres toward the eye; and the far roads lie a
 * hand's breadth over the patch where the vehicles drive.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BATTLE_NEAR, GROUND_BIAS, biasMetres, biasTowardEye } from '../../src/render/ground/groundBias';
import { farRoadHeight, farSurface, ROAD_LIFT_ON_PATCH } from '../../src/render/ground/farGround';
import type { PatchFile } from '../../src/render/ground/patchGround';
import { BATTLE_REACH, EL_MAX } from '../../src/ui/camera';

/** The files of the layers that lie on the patch's ground. */
const LAYERS = ['src/render/ground/farGround.ts', 'src/render/houses/driveRibbons.ts', 'src/render/props/borderCourse.ts', 'src/render/destruction/rubbleGround.ts', 'src/render/units/blobShadows.ts'];

describe('the ground layers\' depth bias', () => {
  it('is constant: no layer on the ground has a slope-scaled bias', () => {
    for (const file of LAYERS) expect(readFileSync(file, 'utf8'), file).not.toMatch(/polygonOffsetFactor/);
    const m = new THREE.MeshBasicNodeMaterial();
    biasTowardEye(m, 3);
    expect([m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits]).toEqual([true, 0, -3]);
  });

  it('keeps each layer off the one under it: at least a depth step, the roads over the far ground', () => {
    for (const steps of Object.values(GROUND_BIAS)) expect(steps).toBeGreaterThanOrEqual(1);
    expect(GROUND_BIAS.farRoads).toBeGreaterThan(GROUND_BIAS.farGround);
  });

  it('covers under 0.6 m of a vehicle on a far road at the farthest play distance, under 0.25 m at 500 m', () => {
    // (A pull of b m toward the eye covers b × sin(tilt) of what stands there, plus the road's own lift; the steepest
    // tilt the worst. The far ground lies NODE_LIFT, 8 cm, over the patch.)
    const covered = (dist: number) => biasMetres(GROUND_BIAS.farRoads, dist) * Math.sin(EL_MAX) + ROAD_LIFT_ON_PATCH + 0.08;
    expect(covered(BATTLE_REACH.distMax)).toBeLessThan(0.6);
    expect(covered(500)).toBeLessThan(0.25);
    // (The slope-scaled bias it replaces, 6 of a pixel's depth span: some 3.6 m at 1000 m and 0.75 rad.)
    expect(biasMetres(1, 1000, BATTLE_NEAR)).toBeCloseTo(0.0298, 3);
  });
});

describe('the far roads on the patch', () => {
  // A 400 m patch in a 1 km grid of 30 m cells; the grid a gentle bowl, the patch's surface a ripple on it.
  const step = 30, n = 34, heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = 0.0004 * ((i * step - 500) ** 2 + (j * step - 500) ** 2);
  const grid = { x0: 0, y0: 0, step, nx: n, ny: n, heights, classes: new Uint8Array(n * n) };
  const patch = { box: { x0: 300, y0: 300, w: 400, h: 400 } } as unknown as PatchFile;
  const surfaceAt = (x: number, y: number) => 0.0004 * ((x - 500) ** 2 + (y - 500) ** 2) + 0.3 * Math.sin(x / 7) * Math.cos(y / 11);
  const road = farRoadHeight(grid, patch, surfaceAt), drawn = farSurface(grid, patch, surfaceAt);

  it('lie a hand\'s breadth over the higher of the patch and the far ground drawn over it, never under either', () => {
    for (let x = 310; x < 700; x += 3.7) for (const y of [310, 420, 690]) {
      const top = Math.max(surfaceAt(x, y), drawn(x, y));
      expect(road(x, y) - top).toBeCloseTo(ROAD_LIFT_ON_PATCH, 6);
    }
  });

  it('lie over a far ground that never dips under the patch where they overlap', () => {
    // (The far ground's 30 m triangles sagged under the patch's surface between their nodes, by decimetres on its
    // ripples; now its nodes are raised by that sag, so the far ground needs no slope-scaled bias over the patch.)
    for (let x = 300; x <= 700; x += 1.3) for (let y = 300; y <= 700; y += 17.9) expect(drawn(x, y) - surfaceAt(x, y)).toBeGreaterThan(0.05);
  });
});
