/**
 * The buildings' indices stay true (a video game's area data; Rendering's review of #377, 2026-12-01): every row of an
 * area's structures.json and every place of its houses.json points, by its index, at the building of the area's
 * buildings.json / buildings.bin whose middle is the row's own x, y (both are rounded to the metre: within 0.5 m on
 * each axis). The rules destroy a building by that index and the picture draws its stage on that outline, so a rebake
 * of one file without the others would put the rubble on the wrong house. The three are rebaked together.
 *
 * @module
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The middles of an area's buildings (the mean of each ring's points, as tools/bake/houses.ts and structures.ts take it). */
function middlesOf(area: string): [number, number][] {
  const json = JSON.parse(readFileSync(`areas/${area}/buildings.json`, 'utf8')) as { offsets: number[] };
  const raw = readFileSync(`areas/${area}/buildings.bin`), bin = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  return json.offsets.slice(0, -1).map((o, k) => {
    const r = bin.subarray(2 * o, 2 * json.offsets[k + 1]!), n = r.length / 2;
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) { x += r[2 * i]!; y += r[2 * i + 1]!; }
    return [x / n, y / n];
  });
}

/** The rows whose index does not point at a building with their middle: [x, y, index]. */
const misses = (rows: readonly (readonly number[])[], mids: readonly [number, number][]) =>
  rows.filter(([x, y, , , index]) => { const m = mids[index!]; return !m || Math.abs(m[0] - x!) > 0.5 || Math.abs(m[1] - y!) > 0.5; });

describe('the buildings’ indices', () => {
  for (const area of readdirSync('areas').filter(a => !a.startsWith('.')).sort()) {
    it(`${area}: every structure and every house place points at its own building`, () => {
      const mids = middlesOf(area);
      const structures = JSON.parse(readFileSync(`areas/${area}/structures.json`, 'utf8')) as { patches: Record<string, [number, number, number, number, number][]> };
      for (const [patch, rows] of Object.entries(structures.patches)) expect(misses(rows, mids), `${area} ${patch}`).toEqual([]);
      const houses = JSON.parse(readFileSync(`areas/${area}/houses.json`, 'utf8')) as { places: [number, number, number][] };
      // A place is [x, y, index]: the index sits where a structure keeps it.
      expect(misses(houses.places.map(([x, y, k]) => [x, y, 0, 0, k]), mids), `${area} houses`).toEqual([]);
    });
  }
});
