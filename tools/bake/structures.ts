/**
 * The buildings a battle can destroy (a video game's rules; the owner, 2026-12-01: "We WILL have to implement
 * destruction of buildings", with no cheating scenery): every building of the area (buildings.bin, buildings.json)
 * inside one of its patches, where the battles are fought and the houses drawn (patch-<id>/patch.json `box`). Each is
 * written with its middle, its reach (the farthest corner from its middle, so a burst that reaches the footprint reaches
 * the building), its floor area (its footprint times its storeys, from its height) and its index in the area's
 * buildings, so the picture draws its stage on the right outline. Written as the area's structures.json, by patch; the
 * rules turn a mission's patch into its battle's buildings (src/rules/buildings.ts). Its indices are the area's
 * buildings' and houses.json's, so the three are rebaked together (tests/structuresIndex.test.ts holds them to it).
 * Landmarks are buildings like any (the owner, 2026-12-01: destructible): a church's or the Brocken station's outline
 * is here, its own model drawn over it. Run by the baker in Node:
 *
 *   npx vite-node tools/bake/structures.ts <area> [...]
 *
 * @module
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isInBox, patchBox, type BoxFile } from '../../src/area/patchBox.ts';

/** The structures file's format. */
export const STRUCTURES_VERSION = 'structures-1';
/** A storey's height, m (a building's storeys are its height over this, at least one). */
export const STOREY_M = 3;

/** One building as the rules read it: its middle (m), its reach from the middle (m), its floor area (m²) and its index
 * in the area's buildings. */
export type Structure = [x: number, y: number, reach: number, floor: number, index: number];

/** The buildings in `bin` (rings as float pairs) cut by `offsets` (in points), with their heights (`base`, `top`, m),
 * as structures. */
export function structuresOf(bin: Float32Array, offsets: readonly number[], base: readonly number[], top: readonly number[]): Structure[] {
  const out: Structure[] = [];
  for (let k = 0; k + 1 < offsets.length; k++) {
    const r = bin.subarray(2 * offsets[k]!, 2 * offsets[k + 1]!), n = r.length / 2;
    let x = 0, y = 0, twice = 0;
    for (let i = 0; i < n; i++) { x += r[2 * i]!; y += r[2 * i + 1]!; const j = (i + 1) % n; twice += r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!; }
    x /= n; y /= n;
    let reach = 0;
    for (let i = 0; i < n; i++) reach = Math.max(reach, Math.hypot(r[2 * i]! - x, r[2 * i + 1]! - y));
    const storeys = Math.max(1, Math.round((top[k]! - base[k]!) / STOREY_M));
    out.push([Math.round(x), Math.round(y), Math.round(reach * 10) / 10, Math.round((Math.abs(twice) / 2) * storeys), k]);
  }
  return out;
}

/** The buildings of `area` that did not stand in 1985 on table `id` (their indices in the area's buildings): the
 * `notBuilt` of the area's tables config (tools/bake/areas/<area>.tables.json, tableRaw.ts), none without one. They
 * are left out of the table's picture, so the rules have none there either. */
function notBuilt(area: string, id: string): Set<number> {
  const path = `tools/bake/areas/${area}.tables.json`;
  if (!existsSync(path)) return new Set();
  const tables = (JSON.parse(readFileSync(path, 'utf8')) as { tables: { id: string; notBuilt?: number[] }[] }).tables;
  return new Set(tables.find(t => t.id === id)?.notBuilt ?? []);
}

for (const area of process.argv.slice(2)) {
  const json = JSON.parse(readFileSync(`areas/${area}/buildings.json`, 'utf8')) as { offsets: number[]; base: number[]; top: number[] };
  const raw = readFileSync(`areas/${area}/buildings.bin`), bin = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const all = structuresOf(bin, json.offsets, json.base, json.top), patches: Record<string, Structure[]> = {};
  for (const d of readdirSync(`areas/${area}`).filter(n => n.startsWith('patch-')).sort()) {
    const b = patchBox((JSON.parse(readFileSync(`areas/${area}/${d}/patch.json`, 'utf8')) as { box: BoxFile }).box);
    patches[d] = all.filter(([x, y, , , k]) => isInBox(b, x, y) && !notBuilt(area, d).has(k));
  }
  writeFileSync(`areas/${area}/structures.json`, `${JSON.stringify({ version: STRUCTURES_VERSION, storey: STOREY_M, patches })}\n`);
  console.log(`structures: ${area}, ${Object.entries(patches).map(([p, l]) => `${p} ${l.length}`).join(', ')}`);
}
