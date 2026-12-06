/**
 * The look's long builds in pieces (a video game; src/render/core/paced.ts): the trees and the houses built paced,
 * with a yield between pieces, are the very ones built at once, and the pieces are small.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { drain, paced, vertexNormalsInPieces } from '../../src/render/core/paced';
import { areaTrees, areaTreesInPieces } from '../../src/render/trees/areaForest';
import { houseShapes, houseShapesInPieces } from '../../src/render/houses/houseShapes';
import type { Trim } from '../../src/render/houses/houseTypes';

/** A 3 km square of 30 m land cover, forest where a smooth pattern says, on a gentle slope. */
function land() {
  const nx = 100, ny = 100, classes = new Uint8Array(nx * ny), heights = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { classes[j * nx + i] = Math.sin(i / 7) + Math.cos(j / 5) > 0.4 ? 2 : 1; heights[j * nx + i] = 300 + i * 0.5; }
  return { x0: 0, y0: 0, step: 30, nx, ny, heights, classes };
}

describe('the trees in pieces', () => {
  it('are the trees built at once, in many small pieces', async () => {
    const g = land(), box = { x0: 0, y0: 0, w: 2900, h: 2900 }, patch = new Float32Array([1500, 1500, 300, 1, 0, 2]), patchBox = { x0: 1400, y0: 1400, w: 200, h: 200 };
    let steps = 0;
    const slow = await paced(areaTreesInPieces(g, box, patch, patchBox, 1.5), async () => { steps++; });
    expect(slow).toEqual(areaTrees(g, box, patch, patchBox, 1.5));
    expect(steps).toBeGreaterThan(400);
  });
});

/** The trim sheet's least the houses need (as tests/render/houseShapes.test.ts has it). */
const strip = (name: string, tintable = false) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable });
const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'plinth', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(n => strip(n)),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: { wall_plaster: { baseMean: [226, 220, 206], palette: [[228, 186, 172]], weights: [1] } },
};

describe('the houses in pieces', () => {
  it('are the houses built at once', () => {
    const sq = (x: number, y: number) => [x, y, x + 12, y, x + 12, y + 9, x, y + 9];
    const list = Array.from({ length: 30 }, (_, k) => ({ ring: sq((k % 6) * 30, Math.floor(k / 6) * 30), base: 300, top: 306 }));
    let pieces = 0;
    const g = houseShapesInPieces(list, TRIM);
    for (let r = g.next(); !r.done; r = g.next()) pieces++;
    expect(pieces).toBeGreaterThan(5);
    expect(drain(houseShapesInPieces(list, TRIM))).toEqual(houseShapes(list, TRIM));
  });
});

describe('the normals in pieces', () => {
  it("match three's, on a bumpy grid and on loose triangles", () => {
    for (const geo of [new THREE.PlaneGeometry(100, 100, 40, 40), new THREE.PlaneGeometry(10, 10, 3, 3).toNonIndexed()]) {
      const pos = geo.getAttribute('position');
      for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) / 7) * 3 + Math.cos(pos.getY(k) / 5) * 2);
      geo.computeVertexNormals();
      const want = Array.from(geo.getAttribute('normal').array);
      let pieces = 0;
      const g = vertexNormalsInPieces(geo, a => new THREE.BufferAttribute(a, 3), 100);
      for (let r = g.next(); !r.done; r = g.next()) pieces++;
      const got = Array.from(geo.getAttribute('normal').array);
      expect(got.length).toBe(want.length);
      expect(Math.max(...got.map((v, k) => Math.abs(v - want[k]!)))).toBeLessThan(1e-5);
      if (geo.getIndex()) expect(pieces).toBeGreaterThan(10);
    }
  });
});

describe('the strips\' mip chain', () => {
  it('runs from its own source, as the worker runs it', async () => {
    const { mipChain } = await import('../../src/render/ground/stripPixels');
    const data = Uint8Array.from({ length: 8 * 8 * 4 * 2 }, (_, k) => (k * 37) % 256);
    const copy = new Function(`return ${mipChain.toString()}`)() as typeof mipChain;
    expect(copy(data, 8, 2)).toEqual(mipChain(data, 8, 2));
    expect(mipChain(data, 8, 2).map(l => l.width)).toEqual([8, 4, 2, 1]);
  });
});
