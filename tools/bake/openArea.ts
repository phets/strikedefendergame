/**
 * (Runs on Node 23.6 or later: `node tools/bake/openArea.ts <area config> <cache folder> <raw.json out>`.)
 *
 * An area package made straight from open map data (a video game's terrain; chapter 2, Lübeck Bay), with no help from
 * the old game: where Geisa's came from the `merge` repository's tiles (dump.mjs and merge's ground tool), this reads
 * the sources those tiles read, from their own sites, none needing a sign-up:
 *
 * - **heights:** Mapterhorn's terrain tiles (zoom 12, Terrarium-encoded WebP, decoded in a headless browser: Node has no
 *   WebP decoder), from the state survey models it gathers (DGM 1 Schleswig-Holstein and Mecklenburg-Vorpommern, CC BY
 *   4.0) and Copernicus GLO-30 elsewhere;
 * - **everything else:** OpenStreetMap through the Overpass API (ODbL): roads, railways, rivers, streams and ditches,
 *   buildings, land use and natural cover, the coastline, the state boundary (the 1985 inner German border here),
 *   places of worship, single trees and tree rows, ferries and lighthouses.
 *
 * Out: in the area folder, `ground.json` and `ground.bin` (the 30 m grid: heights and land classes, the shipped format
 * src/area/area.ts decodes), `border.json` (the 1985 line) and `named.json` (the places the missions name); and the
 * raw dump (dump.mjs's shape: one "tile" holding the whole area) that package.ts and patch.ts make the rest from, with
 * each patch's land cover as a 2 m raster (`cover`) in place of the old tiles' meshes.
 *
 * Land classes (src/area/area.ts LAND): painted from the map's areas in order, later over earlier: grass, farmland,
 * built-up, scrub, wetland, sand, woods, inland water, then the sea. The sea is what the coastline encloses: the map
 * draws it with the land on its left, so a flood from both its sides, the water's and the land's at once, gives every
 * cell its side (a gap in the line only lets a flood through near the gap).
 *
 * Downloads are cached in the cache folder (outside the repository) and reused: a second run reads no network.
 *
 * @module
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { heightsAt, overpass, type El, type LatLon } from './fetchOsm.ts';
import { frameOf, raster, type Frame, type Raster } from './raster.ts';
import { buildingHeight, LAND, linesOf, markShips, paintCover } from './features.ts';

/** The area's config (tools/bake/areas/<id>.json). */
interface Config {
  id: string; centre: LatLon; width: number; height: number; step: number;
  patches: { id: string; at: LatLon; size: number; farming: 'strips' | 'collective'; church: LatLon | null; treesFromRoads?: number }[];
  bridge1985?: { tunnelName: string; name: string };
  /** The 1985 line: the two states (OSM relation ids) whose shared boundary follows it here (Lübeck's: Schleswig-Holstein
   * and Mecklenburg-Vorpommern), and what border.json says of it. */
  border?: { states: [number, number]; about: string };
  /** The credits the game shows and the sources' list, where they differ from Lübeck's (the height models' states). */
  credits?: string[]; sources?: unknown[];
  /** Places the missions name, each snapped to the nearest OSM feature of its kind (`snap`: an Overpass filter, e.g.
   * `node[natural=peak]`, its name matching `name` when given) within `within` m of `at`, else kept at `at`; or (`cross`)
   * where the road with that ref crosses the 1985 line nearest `at`. */
  named?: { id: string; at: LatLon; snap?: string; name?: string; within?: number; cross?: string; nearest?: boolean }[];
  /** Footpaths drawn and routed as tracks, by name (the Harz's Goetheweg: its last stretch over the moor to the Brocken
   * is mapped as a path; the missions' column goes that way). */
  pathsAsTracks?: string[];
}
/** The 30 m grid: whole steps round the centre, `nx` × `ny` points from (x0, y0). */
interface Grid { x0: number; y0: number; step: number; nx: number; ny: number }
/** The map's features the area is made from (the Overpass queries' answers), and the coastlines in the frame. */
interface MapData { lines: El[]; areas: El[]; buildings: El[]; points: El[]; border: El[]; features: El[]; coast: [number, number][][] }
/** The ground on the grid's points: heights (m), the land classes, and a bilinear height reader in the frame. */
interface Ground { h: Float32Array; classes: Raster; heightAt: (x: number, y: number) => number }
/** The raw dump's lines (linesOf). */
type RawLines = ReturnType<typeof linesOf>;

/** A stored height's unit, m. */
const HEIGHT_SCALE = 0.1;
/** The patches' cover step, m (patch.ts WSTEP). */
const COVER_STEP = 2;

/** A coordinate rounded to 0.1 m, as the files keep them. */
const round = (v: number) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------------------------------------------------------
// The run.

async function main(cfgPath: string, cache: string, rawOut: string): Promise<void> {
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8')) as Config, f = frameOf(cfg.centre);
  mkdirSync(cache, { recursive: true });
  const dir = `areas/${cfg.id}`;
  mkdirSync(dir, { recursive: true });
  // The grid: whole steps round the centre.
  const nx = Math.floor(cfg.width / cfg.step) + 1, ny = Math.floor(cfg.height / cfg.step) + 1;
  const grid: Grid = { x0: -Math.floor(nx / 2) * cfg.step, y0: -Math.floor(ny / 2) * cfg.step, step: cfg.step, nx, ny };
  const map = await fetchMap(cfg, f, cache, grid);
  const ground = await groundOf(f, cache, grid, map);
  const counts = writeGround(dir, cfg, f, grid, ground);
  writeBorder(dir, cfg, f, map.border);
  const raw = writeRaw(rawOut, cfg, f, map, ground.heightAt);
  const named = writeNamed(dir, cfg, f, grid, map, raw.lines);
  console.log({ classes: counts, lines: raw.lines.length, buildings: raw.buildings, worship: raw.worship, trees: raw.trees, patches: raw.patches, named });
}

/** The map's features over the grid's box (1.5 km past the grid), each query cached in `cache`; the ships among the
 * buildings marked (markShips). */
async function fetchMap(cfg: Config, f: Frame, cache: string, g: Grid): Promise<MapData> {
  const sw = f.from(g.x0 - 1500, g.y0 - 1500), ne = f.from(g.x0 + g.nx * g.step + 1500, g.y0 + g.ny * g.step + 1500);
  const bb: [number, number, number, number] = [sw.lat, sw.lon, ne.lat, ne.lon];
  const head = '[out:json][timeout:180];';
  console.log(`area ${cfg.id}: ${g.nx} × ${g.ny} cells of ${cfg.step} m; map box ${bb.map(v => v.toFixed(4)).join(', ')}`);
  const lines = await overpass(cache, `${cfg.id}-lines`, bb, `${head}(way[highway]({bb});way[railway=rail]({bb});way[waterway]({bb}););out geom;`);
  const areas = await overpass(cache, `${cfg.id}-areas`, bb, `${head}(way[landuse]({bb});rel[landuse]({bb});way[natural]({bb});rel[natural]({bb});way[waterway=riverbank]({bb});rel[waterway=riverbank]({bb});way[leisure~"^(park|golf_course)$"]({bb});way[aeroway~"^(runway|apron)$"]({bb}););out geom;`);
  const buildings = await overpass(cache, `${cfg.id}-buildings`, bb, `${head}way[building]({bb});out geom;`);
  const points = await overpass(cache, `${cfg.id}-points`, bb, `${head}(nwr[amenity=place_of_worship]({bb});node[natural=tree]({bb});way[natural=tree_row]({bb});way[route=ferry]({bb});nwr[man_made=lighthouse]({bb});nwr[natural=beach]({bb}););out geom;`, 1);
  const [stateA, stateB] = cfg.border?.states ?? [28322, 51529];
  const border = await overpass(cache, `${cfg.id}-border`, bb, `${head}rel(${stateA});way(r)->.a;rel(${stateB});way(r)->.b;way.a.b({bb});out geom;`, 1);
  // (The kinds of feature the named places snap to, one query: tools/bake/areas/<id>.json `named`.)
  const snaps = [...new Set((cfg.named ?? []).flatMap(n => (n.snap ? [n.snap] : [])))];
  const features = snaps.length ? await overpass(cache, `${cfg.id}-named`, bb, `${head}(${snaps.map(q => `${q}({bb});`).join('')});out geom;`, 1) : [];
  markShips(buildings);
  const coast = areas.filter(e => e.type === 'way' && e.tags?.natural === 'coastline' && e.geometry).map(e => e.geometry!.map(f.to));
  console.log(`map: ${lines.length} lines, ${areas.length} areas (${coast.length} coastlines), ${buildings.length} buildings, ${points.length} points, ${border.length} border ways`);
  return { lines, areas, buildings, points, border, features, coast };
}

/** The ground on the grid's points: the heights (the DEM's, the tiles cached in `cache`), then the classes on the same
 * points; the sea and the inland water below it flat at the sea's level. */
async function groundOf(f: Frame, cache: string, g: Grid, map: MapData): Promise<Ground> {
  const { x0, y0, step, nx, ny } = g, places: LatLon[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) places.push(f.from(x0 + i * step, y0 + j * step));
  const h = await heightsAt(cache, places);
  const classes = raster(x0, y0, step, nx, ny, LAND.grass);
  paintCover(classes, map.areas, map.coast, f);
  // The sea is flat at its level (the survey models carry it as 0, some at a few centimetres; GLO-30 off the coast).
  // Inland water below the sea's level (the Trave, its harbour basins, the Wiek: the survey's water surface, some cells
  // a little under it) lies at it too, so no basin sits lower than the sea beside it.
  for (let c = 0; c < h.length; c++) if (classes.ids[c] === LAND.sea || (classes.ids[c] === LAND.lake && h[c]! < 0)) h[c] = 0;
  const heightAt = (x: number, y: number) => {
    const fx = Math.min(nx - 1, Math.max(0, (x - x0) / step)), fy = Math.min(ny - 1, Math.max(0, (y - y0) / step));
    const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy)), u = fx - i, v = fy - j, k = j * nx + i;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + nx]! * (1 - u) + h[k + nx + 1]! * u) * v;
  };
  return { h, classes, heightAt };
}

/** Writes ground.bin (per row a 16-bit step each, heightScale m, then a class byte a cell; gzipped: area.ts decodeGrid)
 * and ground.json into `dir`; returns each land class's count of cells. */
function writeGround(dir: string, cfg: Config, f: Frame, g: Grid, ground: Ground): Record<string, number> {
  const { nx, ny } = g, { h, classes } = ground, bin = Buffer.alloc(3 * nx * ny);
  let hi = -Infinity;
  for (let j = 0; j < ny; j++) {
    let acc = 0;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, q = Math.round(h[k]! / HEIGHT_SCALE);
      bin.writeInt16LE(q - acc, 2 * k); acc = q; hi = Math.max(hi, h[k]!);
    }
  }
  bin.set(classes.ids, 2 * nx * ny);
  const gz = gzipSync(bin, { level: 9 });
  writeFileSync(`${dir}/ground.bin`, gz);
  const counts: Record<string, number> = {};
  for (const [name, code] of Object.entries(LAND)) counts[name] = classes.ids.reduce((n, v) => n + (v === code ? 1 : 0), 0);
  writeFileSync(`${dir}/ground.json`, JSON.stringify({
    about: `${cfg.id}'s battle ground (a video game's terrain), made by tools/bake/openArea.ts from open data (tools/bake/areas/${cfg.id}.json). Heights a 16-bit row step each (heightScale m), then one land class byte a cell (src/area/area.ts LAND), rows south to north, gzipped.`,
    grid: { x0: g.x0, y0: g.y0, step: cfg.step, nx, ny, heightScale: HEIGHT_SCALE, floor: Math.ceil(hi) },
    frame: { centre: f.centre, kx: f.kx, ky: f.ky },
    file: { bytes: gz.length, sha256: createHash('sha256').update(gz).digest('hex') },
    tiles: [{ key: cfg.id, credits: cfg.credits ?? CREDITS }],
    sources: cfg.sources ?? SOURCES,
    classes: counts,
    made: { day: new Date().toISOString().slice(0, 10), tool: 'tools/bake/openArea.ts', osm: 'Overpass API, the day above' },
  }, null, 1));
  return counts;
}

/** Writes border.json into `dir`: the 1985 border, the state boundary's ways (it follows the old line here), as [x, y]
 * lines. */
function writeBorder(dir: string, cfg: Config, f: Frame, border: El[]): void {
  writeFileSync(`${dir}/border.json`, JSON.stringify({ version: 'plain-1', about: cfg.border?.about ?? 'The inner German border of 1985 (the Schleswig-Holstein / Mecklenburg-Vorpommern boundary, which follows it here; on land and on the water), m in the area frame.', lines: border.filter(e => e.geometry).map(e => e.geometry!.map(p => f.to(p).map(round))) }));
}

/** An element's middle: a node's place, else the mean of its (or its members') points; none without points. */
function centreOf(e: El): LatLon | null {
  if (e.lat !== undefined) return { lat: e.lat, lon: e.lon! };
  const g = e.geometry ?? (e.members ?? []).flatMap(m => m.geometry ?? []);
  return g.length ? { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lon: g.reduce((s, p) => s + p.lon, 0) / g.length } : null;
}

/** The map's single trees and tree rows (a tree every 9 m along a row) as dump.mjs gives them: x, y, z triples, their
 * scales and kinds (0 needle-leaved, 1 broadleaved). */
function treesOf(points: El[], f: Frame, heightAt: (x: number, y: number) => number): { pts: number[]; scale: number[]; kinds: number[] } {
  const treePts: number[] = [], kinds: number[] = [], scale: number[] = [];
  const addTree = (x: number, y: number, t: Record<string, string>) => { treePts.push(x, y, heightAt(x, y)); scale.push(1); kinds.push(t.leaf_type === 'needleleaved' ? 0 : 1); };
  for (const e of points) {
    if (e.tags?.natural === 'tree' && e.lat !== undefined) { const [x, y] = f.to({ lat: e.lat, lon: e.lon! }); addTree(x, y, e.tags); }
    if (e.tags?.natural === 'tree_row' && e.geometry) {
      const g = e.geometry.map(f.to);
      for (let k = 1; k < g.length; k++) {
        const [ax, ay] = g[k - 1]!, [bx, by] = g[k]!, n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 9));
        for (let s = 0; s < n; s++) addTree(ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n, e.tags);
      }
    }
  }
  return { pts: treePts, scale, kinds };
}

/** Each of the config's patches' land cover at COVER_STEP m (the raw dump's `cover`): its box, farming, old town's
 * middle and the classes, base64. */
function coversOf(cfg: Config, f: Frame, map: MapData) {
  return cfg.patches.map(p => {
    const [cx, cy] = f.to(p.at), px0 = Math.round((cx - p.size / 2) / COVER_STEP) * COVER_STEP, py0 = Math.round((cy - p.size / 2) / COVER_STEP) * COVER_STEP;
    const n = p.size / COVER_STEP + 1, r = raster(px0, py0, COVER_STEP, n, n, LAND.grass);
    paintCover(r, map.areas, map.coast, f);
    const church = p.church ? f.to(p.church).map(Math.round) : null;
    return { id: p.id, box: { x0: px0, y0: py0, size: p.size }, farming: p.farming, church: church ? { x: church[0]!, y: church[1]! } : null, step: COVER_STEP, n, ids: Buffer.from(r.ids).toString('base64'), ...(p.treesFromRoads ? { treesFromRoads: p.treesFromRoads } : {}) };
  });
}

/** Writes the raw dump (dump.mjs's shape) to `rawOut`: one tile for the whole area, and each patch's cover at 2 m;
 * returns its lines and what it holds, counted. */
function writeRaw(rawOut: string, cfg: Config, f: Frame, map: MapData, heightAt: (x: number, y: number) => number) {
  const rawLines = linesOf(map.lines, f, heightAt, cfg);
  // (Ships mapped as buildings, the Passat moored at the Priwall, are left out: they would stand as houses on the water.)
  const rawBuildings = map.buildings.filter(e => e.geometry && e.geometry.length >= 4 && e.tags?.building !== 'ship' && e.tags?.floating !== 'yes').map(e => {
    const ring = e.geometry!.slice(0, -1).flatMap(p => f.to(p).map(round));
    let base = Infinity;
    for (let k = 0; k < ring.length; k += 2) base = Math.min(base, heightAt(ring[k]!, ring[k + 1]!));
    return { ring, base, top: base + buildingHeight(e.tags ?? {}), roof: 0 };
  });
  const worship = map.points.filter(e => e.tags?.amenity === 'place_of_worship').map(centreOf).filter((p): p is LatLon => !!p).flatMap(p => { const [x, y] = f.to(p); return [x, y, heightAt(x, y)]; });
  const trees = treesOf(map.points, f, heightAt), cover = coversOf(cfg, f, map);
  writeFileSync(rawOut, JSON.stringify({ made: new Date().toISOString(), frame: { centre: f.centre, kx: f.kx, ky: f.ky }, sources: cfg.sources ?? SOURCES, cover,
    tiles: [{ key: cfg.id, attribution: cfg.credits ?? CREDITS, lines: rawLines, buildings: rawBuildings, worship, trees: { pts: trees.pts, scale: trees.scale, kinds: trees.kinds } }] }));
  return { lines: rawLines, buildings: rawBuildings.length, worship: worship.length / 3, trees: trees.kinds.length, patches: cover.map(c => [c.id, c.box]) };
}

/** A place's name as a file key: lower case, no accents, words joined by hyphens. */
const nameOf = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Lübeck's kinds of place (an area whose config lists no places): its ferries' ramps, lighthouses and beaches, into
 * `named`. */
function addLuebeckPlaces(named: Record<string, [number, number]>, points: El[], f: Frame): void {
  for (const e of points) {
    const t = e.tags ?? {};
    if (t.route === 'ferry' && e.geometry && (t.name ?? '').match(/Priwall|Nordermole/)) {
      const g = e.geometry.map(f.to), [a, b] = [g[0]!, g[g.length - 1]!], west = a[0] < b[0] ? a : b, east = a[0] < b[0] ? b : a;
      named[`${nameOf(t.name!)}-west`] = west.map(round) as [number, number]; named[`${nameOf(t.name!)}-east`] = east.map(round) as [number, number];
    } else if (t.man_made === 'lighthouse' || t.natural === 'beach') {
      const p = centreOf(e);
      if (p) named[`${t.natural === 'beach' ? 'beach' : 'lighthouse'}-${nameOf(t.name ?? String(e.id))}`] = f.to(p).map(round) as [number, number];
    }
  }
}

/** The 1985 bridge's two ends, west and east, into `named`: each the mean of its carriageways' ends there. */
function addBridgeEnds(named: Record<string, [number, number]>, cfg: Config, rawLines: RawLines): void {
  const ends = rawLines.filter(l => !!cfg.bridge1985 && l.name === cfg.bridge1985.name).flatMap(l => [[l.pts[0]!, l.pts[1]!], [l.pts.at(-3)!, l.pts.at(-2)!]] as [number, number][]);
  if (!ends.length) return;
  const mid = ends.reduce((s, p) => s + p[0], 0) / ends.length, mean = (ps: [number, number][]) => [round(ps.reduce((s, p) => s + p[0], 0) / ps.length), round(ps.reduce((s, p) => s + p[1], 0) / ps.length)] as [number, number];
  named[`${cfg.bridge1985!.name}-west`] = mean(ends.filter(p => p[0] < mid)); named[`${cfg.bridge1985!.name}-east`] = mean(ends.filter(p => p[0] >= mid));
}

/** Writes named.json into `dir`: the places the missions name (the ferries' ramps, the lighthouses, the beaches, the
 * 1985 bridge's ends; or the config's places), those inside the grid; returns how many were found. */
function writeNamed(dir: string, cfg: Config, f: Frame, g: Grid, map: MapData, rawLines: RawLines): number {
  const named: Record<string, [number, number]> = {};
  if (!cfg.named) addLuebeckPlaces(named, map.points, f);
  addBridgeEnds(named, cfg, rawLines);
  // The config's places: each snapped to its feature, or where its road crosses the line.
  const borderLines = map.border.filter(e => e.geometry).map(e => e.geometry!.map(f.to));
  for (const n of cfg.named ?? []) named[n.id] = namedPlace(n, f, map.features, map.lines, borderLines).map(round) as [number, number];
  const inGrid = ([x, y]: [number, number]) => x >= g.x0 && y >= g.y0 && x <= g.x0 + (g.nx - 1) * g.step && y <= g.y0 + (g.ny - 1) * g.step;
  writeFileSync(`${dir}/named.json`, JSON.stringify({ version: 'plain-1', about: cfg.named ? 'Places the missions name (m in the area frame), snapped to the map (tools/bake/areas/<id>.json named).' : 'Places the missions name (m in the area frame): ferry ramps, lighthouses, beaches, the 1985 bridge\'s ends.', places: Object.fromEntries(Object.entries(named).filter(([, p]) => inGrid(p)).sort()) }, null, 1));
  return Object.keys(named).length;
}

/** A named place (the config's `named`): `n.at` snapped to the nearest of `features` matching its `snap` (and `name`)
 * within its `within` m, or where the road whose ref is `n.cross` crosses one of `border`'s lines nearest `n.at`; else
 * `n.at` itself (said on the console). */
function namedPlace(n: NonNullable<Config['named']>[number], f: Frame, features: El[], roads: El[], border: [number, number][][]): [number, number] {
  const at = f.to(n.at);
  const d = (p: [number, number]) => Math.hypot(p[0] - at[0], p[1] - at[1]);
  const bare = (v: string) => v.replace(/ /g, '');
  if (n.cross) {
    let best: [number, number] | null = null;
    for (const r of roads) {
      if (!r.tags?.ref || bare(r.tags.ref) !== bare(n.cross) || !r.geometry) continue;
      const g = r.geometry.map(f.to);
      for (let i = 1; i < g.length; i++) for (const line of border) for (let j = 1; j < line.length; j++) {
        const p = crossing(g[i - 1]!, g[i]!, line[j - 1]!, line[j]!);
        if (p && (!best || d(p) < d(best))) best = p;
      }
    }
    if (best) return best;
  } else if (n.snap) {
    // (The filter's kind and its [key=value] parts; a value may be a regex after ~.)
    const kind = n.snap.slice(0, n.snap.indexOf('[')), want = [...n.snap.matchAll(/\[([^=\]]+)(?:=~?"?([^"\]]*)"?)?\]/g)].map(m => [m[1]!, m[2]] as const);
    let best: [number, number] | null = null;
    for (const e of features) {
      const t = e.tags ?? {};
      if ((kind === 'node' && e.type !== 'node') || (kind === 'way' && e.type !== 'way')) continue;
      if (!want.every(([k, v]) => (v === undefined ? k in t : new RegExp(`^(${v})$`).test(t[k] ?? '')))) continue;
      if (n.name && !new RegExp(n.name, 'i').test(t.name ?? '')) continue;
      const g = e.lat !== undefined ? [{ lat: e.lat, lon: e.lon! }] : e.geometry ?? [];
      if (!g.length) continue;
      // (Its middle, or with `nearest` its point nearest `at`: a road's, where the column passes.)
      const pts = g.map(f.to), p: [number, number] = n.nearest ? pts.reduce((m, q) => (d(q) < d(m) ? q : m)) : [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
      if (d(p) <= (n.within ?? 600) && (!best || d(p) < d(best))) best = p;
    }
    if (best) return best;
  }
  console.log(`named: ${n.id} not snapped, kept at the config's point`);
  return at;
}

/** Where segments a-b and c-d cross, or null. */
function crossing(a: [number, number], b: [number, number], c: [number, number], e: [number, number]): [number, number] | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = e[0] - c[0], sy = e[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}

/** The credits the game shows (the Credits panel reads the tiles' credits). */
const CREDITS = [
  'Elevation: Mapterhorn (mapterhorn.com/attribution) · DGM 1 Schleswig-Holstein © GeoBasis-DE/LVermGeo SH/CC BY 4.0 · DGM 1 Mecklenburg-Vorpommern © GeoBasis-DE/M-V 2025 (CC BY 4.0)',
  'Roads, railways, buildings, water, coastline, land use, the border: © OpenStreetMap contributors (ODbL)',
];
/** The sources, their licences and where they were read. */
const SOURCES = [
  { name: 'Mapterhorn terrain tiles', gives: 'the heights (zoom 12)', read: 'https://tiles.mapterhorn.com; https://download.mapterhorn.com/attribution.json', licence: 'per source, below' },
  { name: 'DGM 1 Schleswig-Holstein, through Mapterhorn (source desh)', gives: 'heights west of the line', licence: 'CC BY 4.0', attribution: '© GeoBasis-DE/LVermGeo SH/CC BY 4.0' },
  { name: 'DGM 1 Mecklenburg-Vorpommern, through Mapterhorn (source demv)', gives: 'heights east of the line', licence: 'CC BY 4.0', attribution: '© GeoBasis-DE/M-V 2025' },
  { name: 'Copernicus GLO-30, through Mapterhorn (source glo30)', gives: 'heights where no survey model covers (the sea)', licence: 'Copernicus full, free and open licence' },
  { name: 'OpenStreetMap, through the Overpass API', gives: 'roads, railways, rivers, buildings, land use and cover, the coastline, the state boundary, trees, ferries, lighthouses, beaches', read: 'Overpass API servers maps.mail.ru and overpass-api.de', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' },
];

if (import.meta.main) {
  const [cfg, cache, raw] = process.argv.slice(2);
  if (!cfg || !cache || !raw) throw new Error('usage: node tools/bake/openArea.ts <area config> <cache folder> <raw.json out>');
  await main(cfg, cache, raw);
}
