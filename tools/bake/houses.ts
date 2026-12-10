/**
 * The places paratroopers can hold (a video game's rules; the owner's paratroopers of 2026-11-28): the middles of the
 * area's buildings (buildings.bin, buildings.json) inside one of its patches (where the battles are fought and the houses
 * drawn: patch-<id>/patch.json `box`) and within NEAR m of a road a column can drive (not a track), written as
 * the area's houses.json, which the page reads with the roads (src/game/loadArea.ts) and the rules turn into a battle's
 * places by its own routes (src/rules/ground.ts placesNear). Run by the baker in Node:
 *
 *   npx vite-node tools/bake/houses.ts <area> [...]
 *
 * @module
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isInBox, patchBox, type BoxFile } from '../../src/area/patchBox.ts';

/** How far from a drivable road a building may stand and still be a place, m (a T-72's reach on the ground is 280 m). */
export const NEAR = 300;
/** The houses file's format (the area package's own places.json holds its places of worship). */
export const HOUSES_VERSION = 'houses-2';

/** The middles of the buildings in `bin` (rings as float pairs) cut by `offsets` (in points), each with its index in
 * the area's buildings (buildings.json, so the picture can draw its outline). */
export function middlesOf(bin: Float32Array, offsets: readonly number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let k = 0; k + 1 < offsets.length; k++) {
    const r = bin.subarray(2 * offsets[k]!, 2 * offsets[k + 1]!);
    let x = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]!; y += r[i + 1]!; }
    out.push([x / (r.length / 2), y / (r.length / 2), k]);
  }
  return out;
}

/** The points of `middles` within `near` m of a point along `roads` (sampled every near / 4 m, hashed by cell). */
export function nearRoads<T extends readonly [number, number, ...number[]]>(middles: readonly T[], roads: readonly { pts: [number, number][] }[], near: number): T[] {
  const cell = near, grid = new Set<string>(), step = near / 4;
  for (const r of roads) {
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1]!, [bx, by] = r.pts[i]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let k = 0; k <= n; k++) grid.add(`${Math.floor((ax + ((bx - ax) * k) / n) / cell)},${Math.floor((ay + ((by - ay) * k) / n) / cell)}`);
    }
  }
  // A building in a cell next to a sampled cell may be within reach; the exact test is left to the battle's routes.
  return middles.filter(([x, y]) => { const cx = Math.floor(x / cell), cy = Math.floor(y / cell); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (grid.has(`${cx + dx},${cy + dy}`)) return true; return false; });
}

for (const area of process.argv.slice(2)) {
  const json = JSON.parse(readFileSync(`areas/${area}/buildings.json`, 'utf8')) as { offsets: number[]; notPlaces?: number[] };
  const raw = readFileSync(`areas/${area}/buildings.bin`), bin = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const roads = (JSON.parse(readFileSync(`areas/${area}/network.json`, 'utf8')) as { roads: { kind: string; pts: [number, number][] }[] }).roads.filter(r => r.kind !== 'track');
  const boxes = readdirSync(`areas/${area}`).filter(d => d.startsWith('patch-')).map(d => (JSON.parse(readFileSync(`areas/${area}/${d}/patch.json`, 'utf8')) as { box: BoxFile }).box).map(patchBox);
  const inPatch = ([x, y]: readonly [number, number, number]) => boxes.some(b => isInBox(b, x, y));
  // Each house: its middle (m, rounded) and its index in the area's buildings.
  // (A building that is no place for paratroopers, a radome: tools/bake/extraBuildings.ts.)
  const notPlaces = new Set(json.notPlaces ?? []);
  const places = nearRoads(middlesOf(bin, json.offsets).filter(m => inPatch(m) && !notPlaces.has(m[2])), roads, NEAR).map(([x, y, k]) => [Math.round(x), Math.round(y), k]);
  writeFileSync(`areas/${area}/houses.json`, `${JSON.stringify({ version: HOUSES_VERSION, near: NEAR, places })}\n`);
  console.log(`places: ${area}, ${places.length} of ${json.offsets.length - 1} buildings in its patches within about ${NEAR} m of a road`);
}
