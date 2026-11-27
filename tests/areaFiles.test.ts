/**
 * The areas a video game carries, by id (src/area/areaFiles.ts, src/render/look/patchFiles.ts): every package's rule
 * files and every patch's files are found by area and patch, Point Alpha with Geisa's patch by default, and a patch
 * other than Geisa's has no landmark and its own old town (src/render/houses/village.ts townOf).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { areaFile, areaIds, DEFAULT_AREA } from '../src/area/areaFiles';
import { DEFAULT_PLACE, placeFile } from '../src/render/look/patchFiles';
import { GEISA_TOWN, townOf } from '../src/render/houses/village';

describe('the areas by id', () => {
  it('carries Point Alpha and Lübeck Bay, each with its ground and network', () => {
    expect(areaIds()).toEqual(expect.arrayContaining(['pointalpha-1985', 'luebeck-1985']));
    for (const id of ['pointalpha-1985', 'luebeck-1985']) for (const f of ['ground.json', 'ground.bin', 'network.json']) expect(areaFile(id, f)).toBeTruthy();
    expect(areaFile('luebeck-1985', 'roads.json')).toBeUndefined();
    expect(DEFAULT_AREA).toBe('pointalpha-1985');
  });

  it('finds each patch\'s files and its area\'s, and names what is missing', () => {
    expect(DEFAULT_PLACE).toEqual({ area: 'pointalpha-1985', patch: 'patch-geisa' });
    for (const patch of ['patch-travemuende', 'patch-herrenbruecke']) for (const f of ['patch.json', 'heights.bin', 'edges2.bin', 'trees.bin', 'buildings.bin', 'network.json']) expect(placeFile({ area: 'luebeck-1985', patch }, f)).toBeTruthy();
    expect(placeFile(DEFAULT_PLACE, 'patch.json')).not.toBe(placeFile({ area: 'luebeck-1985', patch: 'patch-travemuende' }, 'patch.json'));
    expect(() => placeFile({ area: 'luebeck-1985', patch: 'patch-nowhere' }, 'patch.json')).toThrow(/patch-nowhere/);
  });

  it('gives Geisa its church and another patch its own old town', () => {
    expect(townOf('patch-geisa')).toBe(GEISA_TOWN);
    expect(townOf('patch-travemuende', { x: 1, y: 2 })).toEqual({ landmark: null, oldTown: { x: 1, y: 2 } });
    expect(townOf('patch-herrenbruecke')).toEqual({ landmark: null, oldTown: null });
  });
});
