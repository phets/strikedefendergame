/**
 * The open-data area baker's rasters (a video game's terrain, tools/bake/openArea.ts): an area painted even-odd keeps
 * its holes out, and the sea is what a coastline has on its right (the map's rule: the land on its left), its own cells
 * land, even where the line runs out of the box.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { fillRings, raster, seaMask } from '../tools/bake/openArea';

describe('the area baker', () => {
  it('fills a ring and leaves its hole', () => {
    const r = raster(0, 0, 1, 10, 10, 0);
    fillRings(r, [[[0.5, 0.5], [8.5, 0.5], [8.5, 8.5], [0.5, 8.5]], [[3.5, 3.5], [5.5, 3.5], [5.5, 5.5], [3.5, 5.5]]], 2);
    expect(r.ids[1 * 10 + 1]).toBe(2);
    expect(r.ids[4 * 10 + 4]).toBe(0);
    expect(r.ids[9 * 10 + 9]).toBe(0);
  });

  it('floods the sea on a coastline\'s right, the land on its left', () => {
    // A coast running west to east across the box: the sea to the south (its right), the land north.
    const r = raster(0, 0, 10, 50, 40, 0), sea = seaMask(r, [[[-50, 200], [250, 230], [550, 200]]]);
    expect(sea[2 * 50 + 25]).toBe(1);
    expect(sea[35 * 50 + 25]).toBe(0);
    expect(sea[2 * 50 + 1]).toBe(1);
    expect(sea[38 * 50 + 48]).toBe(0);
  });
});
