/**
 * Buildings the map does not have, added to an area's buildings (a video game's area data; the lead, 2026-12-02: the
 * Brocken's GRU station "has no rules building under its domes, so they can never fall"): each one its config's
 * footprint (a circle of `r` m round `at`, drawn as SIDES points), its base the ground under its middle and its top
 * `height` m over it, appended after the map's buildings, so no building's index moves (structures.json and
 * houses.json point at them by index: tests/structuresIndex.test.ts). Run after package.ts and before structures.ts
 * and houses.ts, which then take them as any building. One that is not a place for paratroopers (a radome) is listed
 * in buildings.json's `notPlaces` (houses.ts leaves it out). Running it again changes nothing (each added building
 * keeps its `name` in buildings.json's `added`).
 *
 *   npx vite-node tools/bake/extraBuildings.ts <area>
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeArea, type AreaFile } from '../../src/area/area';

/** One added building in the area's config (`extraBuildings`): its name, its middle (m, the area's frame), its radius
 * and height, m, and whether paratroopers may hold it. */
export interface ExtraBuilding { name: string; at: [number, number]; r: number; height: number; isPlace: boolean }
/** The buildings file's JSON (what this step reads and writes). */
export interface BuildingsJson { version: string; count: number; offsets: number[]; base: number[]; top: number[]; added?: string[]; notPlaces?: number[] }

/** The points of a round footprint. */
export const SIDES = 16;

/** The ring of a round footprint of `r` m round `at`, x, y pairs, counter-clockwise from east. */
export const ringOf = (at: readonly [number, number], r: number): number[] =>
  Array.from({ length: SIDES }, (_, k) => [at[0] + r * Math.cos((2 * Math.PI * k) / SIDES), at[1] + r * Math.sin((2 * Math.PI * k) / SIDES)]).flat();

/** `json` and `bin` (the footprints, float pairs) with `extra` appended (those already added left as they are), each
 * on the ground `heightAt`; the new bin. */
export function withExtra(json: BuildingsJson, bin: Float32Array, extra: readonly ExtraBuilding[], heightAt: (x: number, y: number) => number): Float32Array {
  const added = json.added ?? [], rings: number[][] = [];
  for (const e of extra) {
    if (added.includes(e.name)) continue;
    const ring = ringOf(e.at, e.r), base = Math.round(heightAt(e.at[0], e.at[1]) * 10) / 10, index = json.count;
    rings.push(ring);
    json.offsets.push(json.offsets[json.count]! + ring.length / 2);
    json.base.push(base);
    json.top.push(Math.round((base + e.height) * 10) / 10);
    json.count++;
    added.push(e.name);
    if (!e.isPlace) (json.notPlaces ??= []).push(index);
  }
  json.added = added;
  const out = new Float32Array(bin.length + rings.reduce((n, r) => n + r.length, 0));
  out.set(bin);
  let at = bin.length;
  for (const r of rings) { out.set(r, at); at += r.length; }
  return out;
}

// (Run by the baker; never under the tests, which import withExtra.)
if (!process.env.VITEST) {
  const area = process.argv[2];
  if (!area) throw new Error('extraBuildings: npx vite-node tools/bake/extraBuildings.ts <area>');
  const cfg = JSON.parse(readFileSync(`tools/bake/areas/${area}.json`, 'utf8')) as { extraBuildings?: ExtraBuilding[] };
  const dir = `areas/${area}`, json = JSON.parse(readFileSync(`${dir}/buildings.json`, 'utf8')) as BuildingsJson;
  const raw = readFileSync(`${dir}/buildings.bin`), bin = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const ground = makeArea(JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${dir}/ground.bin`)));
  const before = json.count, out = withExtra(json, bin, cfg.extraBuildings ?? [], (x, y) => ground.heightAt(x, y));
  writeFileSync(`${dir}/buildings.bin`, Buffer.from(out.buffer));
  writeFileSync(`${dir}/buildings.json`, JSON.stringify(json));
  console.log(`extraBuildings: ${area}, ${json.count - before} added (${json.added?.join(', ') || 'none'})`);
}
