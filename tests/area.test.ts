/**
 * The video game's tests: the Point Alpha area as it is read (src/area/area.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { makeArea, type AreaFile } from '../src/area/area';

const dir = 'areas/pointalpha-1985';
const area = makeArea(JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${dir}/ground.bin`)));

describe('the Point Alpha area (version 0)', () => {
  it('spans about 31 by 20 km round the frame centre', () => {
    expect(area.extent.x1 - area.extent.x0).toBeGreaterThan(30000);
    expect(area.extent.y1 - area.extent.y0).toBeGreaterThan(19000);
  });
  it('has hill country under the centre, and land classes on it', () => {
    const h = area.heightAt(0, 0);
    expect(h).toBeGreaterThan(200);
    expect(h).toBeLessThan(700);
    expect(area.classAt(0, 0)).not.toBeNull();
  });
  it('gives the floor outside its grid', () => {
    expect(area.heightAt(1e6, 1e6)).toBe(area.grid.floor);
    expect(area.classAt(1e6, 1e6)).toBeNull();
  });
});
