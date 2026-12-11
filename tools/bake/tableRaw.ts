/**
 * (Runs on Node 23.6 or later: `node tools/bake/tableRaw.ts <tables config> <cache folder> <raw.json out>`.)
 *
 * The raw dump for a detailed table laid over an area package that is already baked (a video game's terrain; the
 * Geisa campaign's one big table, the owner's choice of 2026-12-10). Geisa's first table came from a dump of the old
 * game's tiles (dump.mjs), which no longer exists; this makes a dump of the same shape from what the package itself
 * holds, so the table's picture stands exactly where the rules do:
 *
 * - **roads and water lines:** the package's own `network.json` and `water.json` (every class the table draws is in
 *   them), their heights the package's grid's;
 * - **buildings:** the package's `buildings.bin`, the footprints the houses are drawn and the rules' places made from;
 * - **land cover**, every 2 m (the dump's `cover`, as openArea.ts's): OpenStreetMap's land-use and natural areas
 *   through the Overpass API (ODbL, cached as openArea.ts's downloads are), painted over the package's own 30 m land
 *   classes, which fill whatever the map leaves unmapped; the package's woods are kept whatever the map says (the
 *   rules hide a unit in them);
 * - **single trees and tree rows:** OpenStreetMap's.
 *
 * The config's `open` boxes are laid as grass (the camp at Point Alpha stands in a clearing the map has as wood).
 *
 * Each table of the config: its id, its box (m, the area's frame), its old town's middle, and (a table the 1985 line
 * crosses) a point west of the line, so each side is farmed its own way (patchSides.ts).
 *
 * @module
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { overpass, type El } from './fetchOsm.ts';
import { frameOf, raster } from './raster.ts';
import { paintCover } from './features.ts';
import { heightReader } from './package.ts';
import { patchBox, type BoxFile, type PatchBox } from '../../src/area/patchBox.ts';

/** The tables' config (tools/bake/areas/<area>.tables.json). */
interface Config {
  area: string;
  /** Each table: its box (a square by `size`, a rectangle by `w` and `h`); `keep`: the area's tables already baked whose
   * land cover it keeps inside their boxes (keptCover); and `notBuilt`: the area's buildings (their
   * indices in buildings.json) that did not stand in 1985, left out of its picture (src/render/areaSpecials.ts names
   * the same). */
  tables: { id: string; box: BoxFile; church: { x: number; y: number } | null; farming: 'strips' | 'collective'; west?: [number, number]; notBuilt?: number[]; keep?: string[] }[];
  /** Open ground the map does not show (a compound inside a wood, mapped as wood or not at all): boxes laid as grass. */
  open?: { x0: number; y0: number; x1: number; y1: number }[];
}
/** The package's grid (ground.json). */
interface Ground { grid: { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number; floor: number }; frame: { centre: { lat: number; lon: number }; kx: number } }

/** The land classes this reads by name (src/area/area.ts LAND). */
const FOREST = 2, LAKE = 5;
/** The cover's step, m (patch.ts WSTEP). */
const COVER_STEP = 2;
/** How far past a table's box its lines and buildings are kept, m (a road's distance field reaches 25 m). */
const MARGIN = 80;

/** Whether any point of `pts` (x, y pairs from `stride` numbers a point) lies in `b` grown by MARGIN. */
function touches(pts: readonly number[], stride: number, b: PatchBox): boolean {
  for (let k = 0; k < pts.length; k += stride) if (pts[k]! > b.x0 - MARGIN && pts[k + 1]! > b.y0 - MARGIN && pts[k]! < b.x0 + b.w + MARGIN && pts[k + 1]! < b.y0 + b.h + MARGIN) return true;
  return false;
}

/** The land classes a baked table's ground materials stand for (patchGrid.ts MATERIALS' order: meadow, field, forest,
 * gravel, asphalt, rock, water, yard; INLAND the other way). */
const CLASS_OF_MATERIAL = [0, 1, FOREST, 0, 8, 3, LAKE, 0];

/** The land cover of table `id` of the area in `dir`, already baked (Geisa's first table, whose own dump is gone), laid
 * into raster `r` (`n` cells a row from (x0, y0), COVER_STEP m) wherever its box lies: each cell's strongest ground
 * material (weights.bin) as its land class, its mapped water (edges2.bin's signed distance below 0) as lake. So the
 * big table round it keeps its woods, meadows and farmland where the first table, the approved one, has them. */
function keptCover(dir: string, id: string, r: { ids: Uint8Array }, x0: number, y0: number, n: number, ny: number): void {
  const p = JSON.parse(readFileSync(`${dir}/${id}/patch.json`, 'utf8')) as { box: BoxFile; weights: { step: number; n?: number; nx?: number; ny?: number } };
  const b = patchBox(p.box), wn = p.weights.nx ?? p.weights.n!, wny = p.weights.ny ?? p.weights.n!;
  if (p.weights.step !== COVER_STEP || (b.x0 - x0) % COVER_STEP || (b.y0 - y0) % COVER_STEP) throw new Error(`table ${id}'s cells do not lie on the new table's`);
  const w = readFileSync(`${dir}/${id}/weights.bin`), e2 = readFileSync(`${dir}/${id}/edges2.bin`), layer = wn * wny * 4, di = (b.x0 - x0) / COVER_STEP, dj = (b.y0 - y0) / COVER_STEP;
  for (let j = 0; j < wny; j++) for (let i = 0; i < wn; i++) {
    if (i + di < 0 || j + dj < 0 || i + di >= n || j + dj >= ny) continue;
    const c = j * wn + i;
    let best = 0;
    for (let m = 1; m < 8; m++) if (w[(m < 4 ? 0 : layer) + 4 * c + (m % 4)]! > w[(best < 4 ? 0 : layer) + 4 * c + (best % 4)]!) best = m;
    r.ids[(j + dj) * n + i + di] = e2[4 * c + 3]! < 128 ? LAKE : CLASS_OF_MATERIAL[best]!;
  }
}

/** The map's single trees and tree rows (a tree every 9 m along a row) as the dump holds them. */
function treesOf(points: El[], to: (p: { lat: number; lon: number }) => [number, number], heightAt: (x: number, y: number) => number): { pts: number[]; scale: number[]; kinds: number[] } {
  const pts: number[] = [], kinds: number[] = [], scale: number[] = [];
  const add = (x: number, y: number, t: Record<string, string>) => { pts.push(x, y, heightAt(x, y)); scale.push(1); kinds.push(t.leaf_type === 'needleleaved' ? 0 : 1); };
  for (const e of points) {
    if (e.tags?.natural === 'tree' && e.lat !== undefined) add(...to({ lat: e.lat, lon: e.lon! }), e.tags);
    if (e.tags?.natural !== 'tree_row' || !e.geometry) continue;
    const g = e.geometry.map(to);
    for (let k = 1; k < g.length; k++) {
      const [ax, ay] = g[k - 1]!, [bx, by] = g[k]!, n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 9));
      for (let s = 0; s < n; s++) add(ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n, e.tags);
    }
  }
  return { pts, scale, kinds };
}

/** The run: the config's tables' raw dump from the area package and the map, written to `rawOut`. */
async function main(cfgPath: string, cache: string, rawOut: string): Promise<void> {
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8')) as Config, dir = `areas/${cfg.area}`;
  mkdirSync(cache, { recursive: true });
  const ground = JSON.parse(readFileSync(`${dir}/ground.json`, 'utf8')) as Ground, g = ground.grid, f = frameOf(ground.frame.centre);
  if (Math.abs(f.kx - ground.frame.kx) > 1e-6) throw new Error(`the area's frame is not the baker's: kx ${ground.frame.kx} against ${f.kx}`);
  const gridRaw = gunzipSync(readFileSync(`${dir}/ground.bin`)), heightAt = heightReader(g, gridRaw), classes = gridRaw.subarray(2 * g.nx * g.ny);
  const network = JSON.parse(readFileSync(`${dir}/network.json`, 'utf8')) as { roads: { cls: string; surface: string | null; bridge: boolean; width: number; pts: [number, number][] }[] };
  const water = JSON.parse(readFileSync(`${dir}/water.json`, 'utf8')) as { lines: { kind: string; cls: string; width: number; pts: [number, number][] }[] };
  const offsets = (JSON.parse(readFileSync(`${dir}/buildings.json`, 'utf8')) as { offsets: number[] }).offsets, bb = readFileSync(`${dir}/buildings.bin`), rings = new Float32Array(bb.buffer, bb.byteOffset, bb.byteLength / 4);
  const boxes = cfg.tables.map(t => patchBox(t.box)), notBuilt = new Set(cfg.tables.flatMap(t => t.notBuilt ?? [])), anyBox = (pts: readonly number[], stride: number) => boxes.some(b => touches(pts, stride, b));
  const xyz = (pts: [number, number][]) => pts.flatMap(([x, y]) => [x, y, heightAt(x, y)]);
  const lines = [
    ...network.roads.map(r => ({ kind: 'road', cls: r.cls, width: r.width, bridge: r.bridge, ...(r.surface ? { surface: r.surface } : {}), pts: xyz(r.pts) })),
    ...water.lines.map(l => ({ kind: l.kind, cls: l.cls, width: l.width, bridge: false, pts: xyz(l.pts) })),
  ].filter(l => anyBox(l.pts, 3));
  const buildings: { ring: number[] }[] = [];
  for (let k = 0; k + 1 < offsets.length; k++) { const ring = Array.from(rings.subarray(2 * offsets[k]!, 2 * offsets[k + 1]!)); if (anyBox(ring, 2) && !notBuilt.has(k)) buildings.push({ ring }); }
  // The map's areas and trees over every table (one box, MARGIN past them), then each table's cover.
  const x0 = Math.min(...boxes.map(b => b.x0)) - MARGIN, y0 = Math.min(...boxes.map(b => b.y0)) - MARGIN, x1 = Math.max(...boxes.map(b => b.x0 + b.w)) + MARGIN, y1 = Math.max(...boxes.map(b => b.y0 + b.h)) + MARGIN;
  const sw = f.from(x0, y0), ne = f.from(x1, y1), box: [number, number, number, number] = [sw.lat, sw.lon, ne.lat, ne.lon], head = '[out:json][timeout:180];', key = `${cfg.area}-tables-${Math.round(x0)}_${Math.round(y0)}_${Math.round(x1)}_${Math.round(y1)}`;
  const areas = await overpass(cache, `${key}-areas`, box, `${head}(way[landuse]({bb});rel[landuse]({bb});way[natural]({bb});rel[natural]({bb});way[waterway=riverbank]({bb});rel[waterway=riverbank]({bb});way[leisure~"^(park|golf_course)$"]({bb}););out geom;`, 1);
  const points = await overpass(cache, `${key}-points`, box, `${head}(node[natural=tree]({bb});way[natural=tree_row]({bb}););out geom;`, 1);
  const border = (JSON.parse(readFileSync(`${dir}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
  const cover = cfg.tables.map(t => {
    const b = patchBox(t.box), n = b.w / COVER_STEP + 1, ny = b.h / COVER_STEP + 1, r = raster(b.x0, b.y0, COVER_STEP, n, ny, 0);
    // The package's own classes first (the nearest 30 m cell), the map's areas over them.
    for (let j = 0; j < ny; j++) for (let i = 0; i < n; i++) {
      const gi = Math.min(g.nx - 1, Math.max(0, Math.round((b.x0 + i * COVER_STEP - g.x0) / g.step))), gj = Math.min(g.ny - 1, Math.max(0, Math.round((b.y0 + j * COVER_STEP - g.y0) / g.step))), c = classes[gj * g.nx + gi]!;
      r.ids[j * n + i] = c === 255 ? 0 : c;
    }
    const own = r.ids.slice();
    paintCover(r, areas, [], f);
    // The rules' woods stay woods (the package's forest cells hide a unit, so the picture must stand trees there: the
    // map's own woods are drawn tighter and left 7.6 % of the table wooded for the rules and open to the eye), but
    // where the map has water.
    for (let c = 0; c < n * ny; c++) if (own[c] === FOREST && r.ids[c] !== LAKE) r.ids[c] = FOREST;
    for (const o of cfg.open ?? []) for (let j = Math.max(0, Math.ceil((o.y0 - b.y0) / COVER_STEP)); j <= Math.min(ny - 1, Math.floor((o.y1 - b.y0) / COVER_STEP)); j++) for (let i = Math.max(0, Math.ceil((o.x0 - b.x0) / COVER_STEP)); i <= Math.min(n - 1, Math.floor((o.x1 - b.x0) / COVER_STEP)); i++) r.ids[j * n + i] = 0;
    for (const id of t.keep ?? []) keptCover(dir, id, r, b.x0, b.y0, n, ny);
    let mapped = 0;
    for (let c = 0; c < n * ny; c++) if (r.ids[c] !== own[c]) mapped++;
    console.log(`${t.id}: ${n} × ${ny} cells of ${COVER_STEP} m; the map changed ${((100 * mapped) / (n * ny)).toFixed(1)} % of the package's classes`);
    return { id: t.id, box: t.box, farming: t.farming, church: t.church, step: COVER_STEP, n, ...(ny === n ? {} : { ny }), ids: Buffer.from(r.ids).toString('base64'), inland: true, ...(t.west ? { sides: { line: border, west: t.west } } : {}) };
  });
  const trees = treesOf(points, f.to, heightAt);
  writeFileSync(rawOut, JSON.stringify({ made: new Date().toISOString(), frame: ground.frame, sources: ['the area package (network.json, water.json, buildings.bin, ground.bin)', 'OpenStreetMap through the Overpass API (ODbL 1.0, © OpenStreetMap contributors): land use and natural areas, single trees and tree rows'], cover,
    tiles: [{ key: cfg.area, lines, buildings, worship: [], trees }] }));
  console.log({ lines: lines.length, buildings: buildings.length, areas: areas.length, trees: trees.kinds.length, tables: cover.map(c => [c.id, c.box]) });
}

if (import.meta.main) {
  const [cfg, cache, raw] = process.argv.slice(2);
  if (!cfg || !cache || !raw) throw new Error('usage: node tools/bake/tableRaw.ts <tables config> <cache folder> <raw.json out>');
  await main(cfg, cache, raw);
}
