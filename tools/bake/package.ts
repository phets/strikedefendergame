/**
 * Makes the area package's plain files from the dump of the old game's tiles (tools/bake/dump.mjs), beside the
 * shipped height grid already in `areas/<id>/` (ground.json, ground.bin):
 *
 * - `network.json`: the road graph the rules route on (roadGraph.ts): `{ version, nodes: [[x, y]], roads: Road[] }`,
 *   each road in src/area/area.ts's shape (id, kind, width, pts as [x, y]) with its map class, surface, bridge, and
 *   its two nodes (`from`, `to`). Roads meeting share an end point exactly.
 * - `buildings.bin` + `buildings.json`: every building's footprint (x, y pairs as 32-bit floats), its base and top
 *   heights, packed; the JSON holds the counts and the offsets.
 * - `water.json`: rivers, streams, ditches and drains as lines with their widths.
 * - `places.json`: the places of worship.
 *
 * Only what lies over the grid is kept (a tile reaches past it). Heights on the lines are the grid's (bilinear, as
 * the rules read them), not the tiles' own mesh, so the picture and the rules stand on one ground.
 *
 * A building whose middle stands on a dam's footprint (`dams`, fineHeights.ts) is left out: the dam's own tower or
 * valve house, drawn by the dam's model, not as a house (the Ecker dam's, 2026-12-01).
 *
 *   node tools/bake/package.ts <raw.json> areas/pointalpha-1985 [dams json]
 *
 * @module
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { roadGraph, type Edge, type Line } from './roadGraph.ts';
import { insideRing, type Dam } from './dams.ts';

/** The package's format version, written into every file and checked by the reader. */
export const PACKAGE_VERSION = 'plain-1';

/** A road's kind for the rules, by its map class (the rest are not roads the rules know: paths, steps, taxiways). */
export const KIND: Record<string, 'major' | 'minor' | 'track'> = {
  motorway: 'major', trunk: 'major', primary: 'major', secondary: 'major',
  tertiary: 'minor', unclassified: 'minor', residential: 'minor', service: 'minor', pedestrian: 'minor', living_street: 'minor',
  track: 'track',
};

/** The dump's shape (dump.mjs). */
interface Raw {
  tiles: { key: string; lines: Line[]; buildings: { ring: number[]; base: number; top: number }[]; worship: number[] }[];
}
/** The grid's shape (ground.json `grid`). */
interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number; floor: number }

/** The grid's heights (as src/area/area.ts decodeGrid reads them) and a bilinear height at (x, y). */
export function heightReader(grid: Grid, raw: Uint8Array): (x: number, y: number) => number {
  const n = grid.nx * grid.ny, view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), h = new Float32Array(n);
  for (let j = 0; j < grid.ny; j++) {
    let acc = 0;
    for (let i = 0; i < grid.nx; i++) { const k = j * grid.nx + i; acc += view.getInt16(2 * k, true); h[k] = acc * grid.heightScale; }
  }
  return (x, y) => {
    const fx = Math.min(grid.nx - 1, Math.max(0, (x - grid.x0) / grid.step)), fy = Math.min(grid.ny - 1, Math.max(0, (y - grid.y0) / grid.step));
    const i = Math.min(grid.nx - 2, Math.floor(fx)), j = Math.min(grid.ny - 2, Math.floor(fy)), u = fx - i, t = fy - j, k = j * grid.nx + i;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - t) + (h[k + grid.nx]! * (1 - u) + h[k + grid.nx + 1]! * u) * t;
  };
}

/** Whether (x, y) lies over the grid. */
const onGrid = (g: Grid, x: number, y: number) => x >= g.x0 && y >= g.y0 && x <= g.x0 + (g.nx - 1) * g.step && y <= g.y0 + (g.ny - 1) * g.step;

/** Line `l` cut to the grid: its runs of points over it (a road leaving and coming back is two lines). */
export function clipToGrid(l: Line, g: Grid): Line[] {
  const out: Line[] = [];
  let cur: number[] = [];
  for (let k = 0; k < l.pts.length; k += 3) {
    if (onGrid(g, l.pts[k]!, l.pts[k + 1]!)) { cur.push(l.pts[k]!, l.pts[k + 1]!, l.pts[k + 2]!); continue; }
    if (cur.length >= 6) out.push({ ...l, pts: cur });
    cur = [];
  }
  if (cur.length >= 6) out.push({ ...l, pts: cur });
  return out;
}

/** A road as the area's `Road` (src/area/area.ts), with its map class, surface, bridge and nodes; ids in order. */
function asRoad(e: Edge, i: number) {
  const pts: [number, number][] = [];
  for (let k = 0; k < e.pts.length; k += 3) pts.push([Math.round(e.pts[k]! * 10) / 10, Math.round(e.pts[k + 1]! * 10) / 10]);
  return { id: `r${i}`, kind: KIND[e.cls]!, cls: e.cls, surface: e.surface ?? null, bridge: e.bridge, width: e.width, from: e.from, to: e.to, pts };
}

/** The buildings over the grid, packed: footprints as 32-bit floats, and the JSON's counts, offsets and heights. */
function packBuildings(raw: Raw, g: Grid, dams: readonly Dam[]): { bin: Buffer; json: object } {
  const rings: number[][] = [], base: number[] = [], top: number[] = [];
  for (const t of raw.tiles) for (const b of t.buildings) {
    const cx = b.ring.filter((_, k) => k % 2 === 0).reduce((s, v) => s + v, 0) / (b.ring.length / 2), cy = b.ring.filter((_, k) => k % 2 === 1).reduce((s, v) => s + v, 0) / (b.ring.length / 2);
    if (!onGrid(g, cx, cy) || b.ring.length < 6 || dams.some(d => insideRing(cx, cy, d.ring))) continue;
    rings.push(b.ring); base.push(Math.round(b.base * 10) / 10); top.push(Math.round(b.top * 10) / 10);
  }
  const offsets = [0];
  for (const r of rings) offsets.push(offsets.at(-1)! + r.length / 2);
  const pts = new Float32Array(rings.flat());
  return { bin: Buffer.from(pts.buffer), json: { version: PACKAGE_VERSION, count: rings.length, offsets, base, top } };
}

/** The package's plain files from dump `raw` into folder `dir` (its ground.json and ground.bin already there). */
export function makePackage(raw: Raw, dir: string, dams: readonly Dam[] = []): Record<string, number> {
  const ground = JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as { grid: Grid };
  const g = ground.grid, heightAt = heightReader(g, gunzipSync(readFileSync(`${dir}/ground.bin`)));
  const onGround = (l: Line): Line => { const pts = [...l.pts]; for (let k = 0; k < pts.length; k += 3) pts[k + 2] = heightAt(pts[k]!, pts[k + 1]!); return { ...l, pts }; };
  const lines = raw.tiles.flatMap(t => t.lines).flatMap(l => clipToGrid(l, g)).map(onGround);
  const graph = roadGraph(lines.filter(l => l.kind === 'road' && KIND[l.cls]));
  writeFileSync(`${dir}/network.json`, JSON.stringify({ version: PACKAGE_VERSION, nodes: graph.nodes.map(n => [Math.round(n.x * 10) / 10, Math.round(n.y * 10) / 10]), roads: graph.edges.map(asRoad) }));
  const water = lines.filter(l => l.kind === 'river' || l.kind === 'stream').map(l => ({ kind: l.kind, cls: l.cls, width: l.width, pts: xyOf(l.pts) }));
  writeFileSync(`${dir}/water.json`, JSON.stringify({ version: PACKAGE_VERSION, lines: water }));
  const { bin, json } = packBuildings(raw, g, dams);
  writeFileSync(`${dir}/buildings.bin`, bin);
  writeFileSync(`${dir}/buildings.json`, JSON.stringify(json));
  const worship = raw.tiles.flatMap(t => xyOf(t.worship)).filter(([x, y]) => onGrid(g, x, y));
  writeFileSync(`${dir}/places.json`, JSON.stringify({ version: PACKAGE_VERSION, worship }));
  return { roads: graph.edges.length, nodes: graph.nodes.length, water: water.length, buildings: (json as { count: number }).count, worship: worship.length };
}

/** x, y, z triples as [x, y] pairs to the decimetre. */
function xyOf(p: readonly number[]): [number, number][] {
  const o: [number, number][] = [];
  for (let k = 0; k < p.length; k += 3) o.push([Math.round(p[k]! * 10) / 10, Math.round(p[k + 1]! * 10) / 10]);
  return o;
}

if (import.meta.main) {
  const [rawPath, dir, damsPath] = process.argv.slice(2);
  if (!rawPath || !dir) throw new Error('usage: node tools/bake/package.ts <raw.json> <area folder> [dams json]');
  console.log(makePackage(JSON.parse(readFileSync(rawPath, 'utf8')) as Raw, dir, damsPath ? (JSON.parse(readFileSync(damsPath, 'utf8')) as Dam[]) : []));
}
