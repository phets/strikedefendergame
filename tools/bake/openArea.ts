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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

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
interface LatLon { lat: number; lon: number }
/** An Overpass element with its geometry (`out geom` / `out center`). */
interface El {
  type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; tags?: Record<string, string>;
  geometry?: LatLon[]; center?: LatLon; members?: { type: string; ref?: number; role: string; geometry?: LatLon[] }[];
}

/** Metres in a degree of latitude (the old game's equirectangular frame: 6,378,137 m × π / 180). */
const KY = 111319.49079327357;
/** A stored height's unit, m. */
const HEIGHT_SCALE = 0.1;
/** The land classes (src/area/area.ts LAND). */
const LAND = { grass: 0, farm: 1, forest: 2, lake: 5, sea: 6, urban: 7, runway: 8, shrub: 10, bare: 11, wetland: 12, apron: 14 } as const;
/** The patches' cover step, m (patch.ts WSTEP). */
const COVER_STEP = 2;
/** The Overpass servers (tried in turn), and how the tool names itself to them (a generic client name). */
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'], AGENT = 'area-baker/0.1 (open-data terrain tool for a game)';
/** Mapterhorn's tiles: zoom and size. */
const DEM = { url: (z: number, x: number, y: number) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`, zoom: 12, size: 512 };

// ---------------------------------------------------------------------------------------------------------------
// The frame.

/** The area's frame: equirectangular round its centre, as the old game's (x m east, y m north). */
export function frameOf(c: LatLon) {
  const kx = KY * Math.cos((c.lat * Math.PI) / 180);
  return {
    centre: c, kx, ky: KY,
    to: (p: LatLon): [number, number] => [(p.lon - c.lon) * kx, (p.lat - c.lat) * KY],
    from: (x: number, y: number): LatLon => ({ lat: c.lat + y / KY, lon: c.lon + x / kx }),
  };
}
type Frame = ReturnType<typeof frameOf>;

// ---------------------------------------------------------------------------------------------------------------
// Downloads, cached.

/** The text at `key` in the cache, else fetched by `get` (its try's number; retried with a growing wait) and kept. */
async function cached(dir: string, key: string, get: (attempt: number) => Promise<Buffer>): Promise<Buffer> {
  const path = `${dir}/${key}`;
  if (existsSync(path)) return readFileSync(path);
  for (let wait = 5_000, tries = 0; ; wait = Math.min(wait * 2, 120_000), tries++) {
    try { const b = await get(tries); writeFileSync(path, b); return b; } catch (e) {
      if (tries >= 9) throw e;
      console.log(`  ${key}: ${(e as Error).message.slice(0, 80)}; again in ${wait / 1000} s`);
      await new Promise(r => setTimeout(r, wait));
    }
  }
}

/** How many parts the map's box is cut into each way for a query (the servers refuse a whole box's roads at once). */
const PARTS = 3;

/** An Overpass query's elements over box `bb` (south, west, north, east), asked part by part (`{bb}` in the query is
 * each part's box), each part cached under `key`; an element in several parts kept once. */
async function overpass(dir: string, key: string, bb: [number, number, number, number], query: string, parts = PARTS): Promise<El[]> {
  const seen = new Map<string, El>();
  for (let a = 0; a < parts; a++) for (let b = 0; b < parts; b++) {
    const [s, w, n, e] = bb, ds = (n - s) / parts, dw = (e - w) / parts;
    const part = [s + a * ds, w + b * dw, s + (a + 1) * ds, w + (b + 1) * dw].map(v => v.toFixed(5)).join(',');
    for (const el of await overpassPart(dir, parts === 1 ? key : `${key}-${a}${b}`, query.replaceAll('{bb}', part))) seen.set(`${el.type}${el.id}`, el);
  }
  return [...seen.values()];
}

/** One Overpass query's elements (cached under `key`). */
async function overpassPart(dir: string, key: string, query: string): Promise<El[]> {
  const body = await cached(dir, `${key}.json`, async attempt => {
    const r = await fetch(OVERPASS[attempt % OVERPASS.length]!, { method: 'POST', headers: { 'user-agent': AGENT, 'content-type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query)}` });
    if (!r.ok) throw new Error(`Overpass ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (!b.subarray(0, 2000).toString().includes('"elements"')) throw new Error('Overpass: no elements in the answer');
    return b;
  });
  const json = JSON.parse(body.toString('utf8')) as { elements: El[]; remark?: string };
  if (json.remark?.includes('error')) throw new Error(`Overpass ${key}: ${json.remark}`);
  return json.elements;
}

// ---------------------------------------------------------------------------------------------------------------
// Heights.

/** Web Mercator tile coordinates (fractional) of `p` at zoom `z`. */
function mercator(p: LatLon, z: number): [number, number] {
  const n = 2 ** z, phi = (p.lat * Math.PI) / 180;
  return [((p.lon + 180) / 360) * n, ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * n];
}

/** Every tile's heights (m, rows from the north), decoded in one headless browser (Terrarium: R·256 + G + B/256 − 32768). */
async function demTiles(dir: string, keys: string[]): Promise<Map<string, Float32Array>> {
  const files = new Map<string, Buffer>();
  for (const k of keys) {
    const [z, x, y] = k.split('/').map(Number) as [number, number, number];
    files.set(k, await cached(dir, `dem-${z}-${x}-${y}.webp`, async () => {
      const r = await fetch(DEM.url(z, x, y), { headers: { 'user-agent': AGENT } });
      if (!r.ok) throw new Error(`Mapterhorn ${r.status} for ${k}`);
      return Buffer.from(await r.arrayBuffer());
    }));
  }
  const { chromium } = await import('playwright');
  // The installed Chrome when there is one (as tools/smokeOwner.mjs), else Playwright's own; headless.
  const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
  const browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}), args: ['--mute-audio'] });
  const out = new Map<string, Float32Array>();
  try {
    const page = await browser.newPage();
    for (const [k, b] of files) {
      const b64 = await page.evaluate(async (src: string) => {
        const blob = await (await fetch(`data:image/webp;base64,${src}`)).blob();
        const bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d')!;
        g.drawImage(bm, 0, 0);
        const px = g.getImageData(0, 0, bm.width, bm.height).data, h = new Float32Array(bm.width * bm.height);
        for (let i = 0; i < h.length; i++) h[i] = px[4 * i]! * 256 + px[4 * i + 1]! + px[4 * i + 2]! / 256 - 32768;
        const bytes = new Uint8Array(h.buffer);
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
      }, b.toString('base64'));
      const raw = Buffer.from(b64, 'base64');
      out.set(k, new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice());
    }
  } finally { await browser.close(); }
  return out;
}

/** A height reader over the DEM's tiles at `places`: bilinear in each tile's pixels (zoom `z`: the area's grid reads
 * DEM.zoom, the patches' fine heights FINE_ZOOM, fineHeights.ts). */
export async function heightsAt(dir: string, places: LatLon[], z: number = DEM.zoom): Promise<Float32Array> {
  const S = DEM.size, keys = new Set<string>();
  const at = places.map(p => { const [tx, ty] = mercator(p, z); return [tx, ty] as const; });
  for (const [tx, ty] of at) {
    // A sample near a tile's edge reads its neighbour too.
    for (const dx of [-0.002, 0, 0.002]) for (const dy of [-0.002, 0, 0.002]) keys.add(`${z}/${Math.floor(tx + dx)}/${Math.floor(ty + dy)}`);
  }
  console.log(`heights: ${keys.size} Mapterhorn tiles`);
  const tiles = await demTiles(dir, [...keys]);
  const px = (gx: number, gy: number) => {
    const tx = Math.floor(gx / S), ty = Math.floor(gy / S), t = tiles.get(`${z}/${tx}/${ty}`)!;
    return t[(gy - ty * S) * S + (gx - tx * S)]!;
  };
  const out = new Float32Array(places.length);
  at.forEach(([tx, ty], k) => {
    const fx = tx * S - 0.5, fy = ty * S - 0.5, x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y;
    out[k] = (px(x, y) * (1 - u) + px(x + 1, y) * u) * (1 - v) + (px(x, y + 1) * (1 - u) + px(x + 1, y + 1) * u) * v;
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Rasters.

/** A raster of class bytes: nx × ny cells `step` m apart, cell (i, j) centred on (x0 + i·step, y0 + j·step). */
export interface Raster { x0: number; y0: number; step: number; nx: number; ny: number; ids: Uint8Array }

/** A raster filled with `fill`. */
export const raster = (x0: number, y0: number, step: number, nx: number, ny: number, fill: number): Raster => ({ x0, y0, step, nx, ny, ids: new Uint8Array(nx * ny).fill(fill) });

/** Paints `value` into the cells whose centre lies inside the rings (even-odd over all of them, so holes stay out). */
export function fillRings(r: Raster, rings: readonly (readonly [number, number])[][], value: number): void {
  const edges: [number, number, number, number][] = [];
  let ylo = Infinity, yhi = -Infinity;
  for (const ring of rings) for (let k = 0; k < ring.length; k++) {
    const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
    if (a[1] === b[1]) continue;
    edges.push([a[0], a[1], b[0], b[1]]); ylo = Math.min(ylo, a[1], b[1]); yhi = Math.max(yhi, a[1], b[1]);
  }
  if (!edges.length) return;
  const j0 = Math.max(0, Math.ceil((ylo - r.y0) / r.step)), j1 = Math.min(r.ny - 1, Math.floor((yhi - r.y0) / r.step));
  const xs: number[] = [];
  for (let j = j0; j <= j1; j++) {
    const y = r.y0 + j * r.step;
    xs.length = 0;
    for (const [ax, ay, bx, by] of edges) if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k]! - r.x0) / r.step)), i1 = Math.min(r.nx - 1, Math.floor((xs[k + 1]! - r.x0) / r.step));
      for (let i = i0; i <= i1; i++) r.ids[j * r.nx + i] = value;
    }
  }
}

/** The cells a line passes through, 4-connected (so a flood cannot slip between two diagonal cells): their indices. */
function lineCells(r: Raster, pts: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < pts.length; k++) {
    let x = (pts[k - 1]![0] - r.x0) / r.step, y = (pts[k - 1]![1] - r.y0) / r.step;
    const ex = (pts[k]![0] - r.x0) / r.step, ey = (pts[k]![1] - r.y0) / r.step;
    const n = Math.max(1, Math.ceil(Math.hypot(ex - x, ey - y) * 3)), dx = (ex - x) / n, dy = (ey - y) * (1 / n);
    let pi = Math.round(x), pj = Math.round(y);
    for (let s = 0; s <= n; s++, x += dx, y += dy) {
      const i = Math.round(x), j = Math.round(y);
      if (i !== pi && j !== pj && pi >= 0 && pj >= 0 && pi < r.nx && j >= 0 && j < r.ny) out.push(j * r.nx + pi);
      if (i >= 0 && j >= 0 && i < r.nx && j < r.ny) out.push(j * r.nx + i);
      pi = i; pj = j;
    }
  }
  return out;
}

/** The sea's cells: a flood from both sides of the coastlines at once (water on a line's right, land on its left),
 * each cell the side that reaches it first; the lines' own cells land. */
export function seaMask(r: Raster, coast: readonly (readonly [number, number])[][]): Uint8Array {
  const N = r.nx * r.ny, side = new Uint8Array(N), wall = new Uint8Array(N), queue = new Int32Array(N);
  for (const l of coast) for (const c of lineCells(r, l)) wall[c] = 1;
  let head = 0, tail = 0;
  const seed = (x: number, y: number, s: number) => {
    const i = Math.round((x - r.x0) / r.step), j = Math.round((y - r.y0) / r.step);
    if (i < 0 || j < 0 || i >= r.nx || j >= r.ny) return;
    const c = j * r.nx + i;
    if (wall[c] || side[c]) return;
    side[c] = s; queue[tail++] = c;
  };
  const off = 1.5 * r.step;
  for (const l of coast) for (let k = 1; k < l.length; k++) {
    const [ax, ay] = l[k - 1]!, [bx, by] = l[k]!, len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const nx = (by - ay) / len, ny = -(bx - ax) / len;
    for (let t = 0.25; t < 1; t += Math.max(0.25, r.step / len)) {
      const mx = ax + (bx - ax) * t, my = ay + (by - ay) * t;
      seed(mx + nx * off, my + ny * off, 1); seed(mx - nx * off, my - ny * off, 2);
    }
  }
  while (head < tail) {
    const c = queue[head++]!, i = c % r.nx, j = (c - i) / r.nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= r.nx || jj >= r.ny) continue;
      const d = jj * r.nx + ii;
      if (wall[d] || side[d]) continue;
      side[d] = side[c]!; queue[tail++] = d;
    }
  }
  const sea = new Uint8Array(N);
  for (let c = 0; c < N; c++) sea[c] = side[c] === 1 ? 1 : 0;
  return sea;
}

// ---------------------------------------------------------------------------------------------------------------
// The map's features.

/** The ways of ships mapped as buildings (main fills it): a water area's hole round one is left out, so the ship's
 * berth is water. */
const SHIPS = new Set<number>();

/** An element's closed rings in the frame: a closed way's ring, or a multipolygon's member ways joined end to end into
 * rings (a ring may be several ways); a way or chain that does not close is left out (filled, it would paint a band
 * across the map). */
export function ringsOf(e: El, f: Frame, skip: ReadonlySet<number> = SHIPS): [number, number][][] {
  const closed = (g: LatLon[]) => g.length >= 4 && g[0]!.lat === g.at(-1)!.lat && g[0]!.lon === g.at(-1)!.lon;
  if (e.type === 'way' && e.geometry) return closed(e.geometry) ? [e.geometry.map(f.to)] : [];
  if (e.type !== 'relation') return [];
  const key = (p: LatLon) => `${p.lat},${p.lon}`, open = (e.members ?? []).filter(m => m.type === 'way' && m.geometry && m.geometry.length >= 2 && m.role !== 'subarea' && !skip.has(m.ref ?? -1)).map(m => m.geometry!);
  const rings: [number, number][][] = [];
  while (open.length) {
    const ring = [...open.shift()!];
    for (let joined = true; joined && !closed(ring);) {
      joined = false;
      for (let k = 0; k < open.length; k++) {
        const w = open[k]!, end = key(ring.at(-1)!);
        if (key(w[0]!) === end) ring.push(...w.slice(1));
        else if (key(w.at(-1)!) === end) ring.push(...[...w].reverse().slice(1));
        else continue;
        open.splice(k, 1); joined = true; break;
      }
    }
    if (closed(ring)) rings.push(ring.map(f.to));
  }
  return rings;
}

/** The class an area paints, and its order (later over earlier), or none. */
function areaClass(t: Record<string, string>): [number, number] | null {
  const lu = t.landuse, na = t.natural;
  if (t.waterway === 'riverbank' || na === 'water' || lu === 'reservoir' || lu === 'basin') return [LAND.lake, 7];
  if (lu === 'forest' || na === 'wood') return [LAND.forest, 6];
  if (na === 'beach' || na === 'sand' || na === 'dune' || na === 'bare_rock' || na === 'scree' || na === 'rock') return [LAND.bare, 5];
  if (na === 'wetland' || na === 'reedbed') return [LAND.wetland, 4];
  if (na === 'scrub' || na === 'heath') return [LAND.shrub, 3];
  if (t.aeroway === 'runway') return [LAND.runway, 3];
  if (t.aeroway === 'apron') return [LAND.apron, 3];
  if (['residential', 'commercial', 'industrial', 'retail', 'railway', 'garages', 'construction', 'port', 'harbour'].includes(lu ?? '')) return [LAND.urban, 2];
  if (lu === 'quarry' || lu === 'landfill' || lu === 'brownfield') return [LAND.bare, 2];
  if (lu === 'farmland' || lu === 'orchard' || lu === 'vineyard' || lu === 'plant_nursery') return [LAND.farm, 1];
  if (lu === 'meadow' || lu === 'grass' || lu === 'village_green' || lu === 'recreation_ground' || lu === 'allotments' || lu === 'cemetery' || na === 'grassland' || t.leisure === 'park' || t.leisure === 'golf_course') return [LAND.grass, 1];
  return null;
}

/** The land classes over raster `r`: the areas painted in order, the sea last. */
function paintCover(r: Raster, areas: El[], coast: [number, number][][], f: Frame): void {
  const ordered = areas.map(e => ({ e, c: areaClass(e.tags ?? {}) })).filter(a => a.c).sort((a, b) => a.c![1] - b.c![1]);
  const x1 = r.x0 + r.nx * r.step, y1 = r.y0 + r.ny * r.step;
  for (const { e, c } of ordered) {
    const rings = ringsOf(e, f);
    if (!rings.some(ring => ring.some(([x, y]) => x > r.x0 - 5000 && x < x1 + 5000 && y > r.y0 - 5000 && y < y1 + 5000))) continue;
    fillRings(r, rings, c![0]);
  }
  const sea = seaMask(r, coast);
  for (let c = 0; c < sea.length; c++) if (sea[c]) r.ids[c] = LAND.sea;
}

/** The road classes kept, and their map widths (the old game's class defaults, m). */
const ROAD_WIDTH: Record<string, number> = {
  motorway: 20, trunk: 16, primary: 12, secondary: 10, tertiary: 8, unclassified: 6, residential: 5, living_street: 5, service: 3.5, pedestrian: 4, track: 3,
};
/** Surfaces read as paved and as unpaved (else none). */
const PAVED = new Set(['asphalt', 'concrete', 'paved', 'paving_stones', 'sett', 'cobblestone', 'concrete:plates', 'concrete:lanes', 'chipseal']);
const UNPAVED = new Set(['unpaved', 'gravel', 'fine_gravel', 'dirt', 'ground', 'grass', 'compacted', 'sand', 'earth', 'mud', 'pebblestone']);
/** Water lines: their kind and default width, m. */
const WATER: Record<string, ['river' | 'stream', number]> = { river: ['river', 20], stream: ['stream', 4], canal: ['stream', 5], ditch: ['stream', 1.5], drain: ['stream', 1.5] };

/** A width tag in metres, or none. */
const widthTag = (t: Record<string, string>) => { const w = parseFloat(t.width ?? ''); return Number.isFinite(w) && w > 0 && w < 400 ? w : null; };

/** The lines as dump.mjs gives them (x, y, z triples): roads, railways, water; the Herrentunnel as the 1985 bridge. */
function linesOf(els: El[], f: Frame, heightAt: (x: number, y: number) => number, cfg: Config) {
  const out: { kind: string; cls: string; width: number; bridge: boolean; surface?: string; name?: string; pts: number[] }[] = [];
  const xyz = (g: LatLon[]) => g.flatMap(p => { const [x, y] = f.to(p); return [x, y, heightAt(x, y)]; });
  for (const e of els) {
    const t = e.tags ?? {}, g = e.geometry;
    if (!g || g.length < 2) continue;
    if (t.highway) {
      const cls = t.highway === 'path' && cfg.pathsAsTracks?.includes(t.name ?? '') ? 'track' : t.highway.replace(/_link$/, '');
      if (!(cls in ROAD_WIDTH)) continue;
      const isOld = !!cfg.bridge1985 && `${t.name ?? ''} ${t['tunnel:name'] ?? ''}`.includes(cfg.bridge1985.tunnelName);
      if (t.tunnel && t.tunnel !== 'no' && !isOld) continue;
      const surface = PAVED.has(t.surface ?? '') || t.tracktype === 'grade1' ? 'paved' : UNPAVED.has(t.surface ?? '') || /grade[2-5]/.test(t.tracktype ?? '') ? 'unpaved' : undefined;
      out.push({ kind: 'road', cls, width: ROAD_WIDTH[cls]!, bridge: isOld || (!!t.bridge && t.bridge !== 'no'), surface, ...(isOld ? { name: cfg.bridge1985!.name } : {}), pts: xyz(g) });
    } else if (t.railway === 'rail') {
      out.push({ kind: 'rail', cls: 'rail', width: 4, bridge: !!t.bridge && t.bridge !== 'no', pts: xyz(g) });
    } else if (t.waterway && WATER[t.waterway] && !(t.tunnel && t.tunnel !== 'no')) {
      const [kind, w] = WATER[t.waterway]!;
      out.push({ kind, cls: t.waterway, width: widthTag(t) ?? w, bridge: false, pts: xyz(g) });
    }
  }
  return out;
}

/** A building's height, m: its tag, else its storeys (3 m each and a roof), else by its kind. */
function buildingHeight(t: Record<string, string>): number {
  const h = parseFloat(t.height ?? ''), lv = parseFloat(t['building:levels'] ?? '');
  if (Number.isFinite(h) && h > 1 && h < 200) return h;
  if (Number.isFinite(lv) && lv > 0 && lv < 60) return lv * 3 + 1.5;
  const b = t.building ?? 'yes';
  if (['garage', 'garages', 'shed', 'hut', 'carport', 'kiosk', 'roof'].includes(b)) return 3;
  if (['apartments', 'office', 'hotel', 'hospital'].includes(b)) return 13;
  if (['industrial', 'warehouse', 'retail', 'commercial', 'barn', 'farm_auxiliary'].includes(b)) return 8;
  if (['church', 'cathedral', 'chapel'].includes(b)) return 16;
  return 7;
}

// ---------------------------------------------------------------------------------------------------------------
// The run.

async function main(cfgPath: string, cache: string, rawOut: string): Promise<void> {
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8')) as Config, f = frameOf(cfg.centre);
  mkdirSync(cache, { recursive: true });
  const dir = `areas/${cfg.id}`;
  mkdirSync(dir, { recursive: true });
  // The grid: whole steps round the centre.
  const nx = Math.floor(cfg.width / cfg.step) + 1, ny = Math.floor(cfg.height / cfg.step) + 1;
  const x0 = -Math.floor(nx / 2) * cfg.step, y0 = -Math.floor(ny / 2) * cfg.step;
  // The map's box, 1.5 km past the grid, in degrees.
  const sw = f.from(x0 - 1500, y0 - 1500), ne = f.from(x0 + nx * cfg.step + 1500, y0 + ny * cfg.step + 1500);
  const bb: [number, number, number, number] = [sw.lat, sw.lon, ne.lat, ne.lon];
  const head = '[out:json][timeout:180];';
  console.log(`area ${cfg.id}: ${nx} × ${ny} cells of ${cfg.step} m; map box ${bb.map(v => v.toFixed(4)).join(', ')}`);
  const lines = await overpass(cache, `${cfg.id}-lines`, bb, `${head}(way[highway]({bb});way[railway=rail]({bb});way[waterway]({bb}););out geom;`);
  const areas = await overpass(cache, `${cfg.id}-areas`, bb, `${head}(way[landuse]({bb});rel[landuse]({bb});way[natural]({bb});rel[natural]({bb});way[waterway=riverbank]({bb});rel[waterway=riverbank]({bb});way[leisure~"^(park|golf_course)$"]({bb});way[aeroway~"^(runway|apron)$"]({bb}););out geom;`);
  const buildings = await overpass(cache, `${cfg.id}-buildings`, bb, `${head}way[building]({bb});out geom;`);
  const points = await overpass(cache, `${cfg.id}-points`, bb, `${head}(nwr[amenity=place_of_worship]({bb});node[natural=tree]({bb});way[natural=tree_row]({bb});way[route=ferry]({bb});nwr[man_made=lighthouse]({bb});nwr[natural=beach]({bb}););out geom;`, 1);
  const [stateA, stateB] = cfg.border?.states ?? [28322, 51529];
  const border = await overpass(cache, `${cfg.id}-border`, bb, `${head}rel(${stateA});way(r)->.a;rel(${stateB});way(r)->.b;way.a.b({bb});out geom;`, 1);
  // (The kinds of feature the named places snap to, one query: tools/bake/areas/<id>.json `named`.)
  const snaps = [...new Set((cfg.named ?? []).flatMap(n => (n.snap ? [n.snap] : [])))];
  const features = snaps.length ? await overpass(cache, `${cfg.id}-named`, bb, `${head}(${snaps.map(q => `${q}({bb});`).join('')});out geom;`, 1) : [];
  for (const e of buildings) if (e.tags?.building === 'ship' || e.tags?.floating === 'yes') SHIPS.add(e.id);
  const coast = areas.filter(e => e.type === 'way' && e.tags?.natural === 'coastline' && e.geometry).map(e => e.geometry!.map(f.to));
  console.log(`map: ${lines.length} lines, ${areas.length} areas (${coast.length} coastlines), ${buildings.length} buildings, ${points.length} points, ${border.length} border ways`);

  // Heights at the grid's points; then the classes on the same points.
  const places: LatLon[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) places.push(f.from(x0 + i * cfg.step, y0 + j * cfg.step));
  const h = await heightsAt(cache, places);
  const grid = raster(x0, y0, cfg.step, nx, ny, LAND.grass);
  paintCover(grid, areas, coast, f);
  // The sea is flat at its level (the survey models carry it as 0, some at a few centimetres; GLO-30 off the coast).
  // Inland water below the sea's level (the Trave, its harbour basins, the Wiek: the survey's water surface, some cells
  // a little under it) lies at it too, so no basin sits lower than the sea beside it.
  for (let c = 0; c < h.length; c++) if (grid.ids[c] === LAND.sea || (grid.ids[c] === LAND.lake && h[c]! < 0)) h[c] = 0;
  const heightAt = (x: number, y: number) => {
    const fx = Math.min(nx - 1, Math.max(0, (x - x0) / cfg.step)), fy = Math.min(ny - 1, Math.max(0, (y - y0) / cfg.step));
    const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy)), u = fx - i, v = fy - j, k = j * nx + i;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + nx]! * (1 - u) + h[k + nx + 1]! * u) * v;
  };

  // ground.bin: per row a 16-bit step each (heightScale m), then a class byte a cell; gzipped (area.ts decodeGrid).
  const bin = Buffer.alloc(3 * nx * ny);
  let hi = -Infinity;
  for (let j = 0; j < ny; j++) {
    let acc = 0;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, q = Math.round(h[k]! / HEIGHT_SCALE);
      bin.writeInt16LE(q - acc, 2 * k); acc = q; hi = Math.max(hi, h[k]!);
    }
  }
  bin.set(grid.ids, 2 * nx * ny);
  const gz = gzipSync(bin, { level: 9 });
  writeFileSync(`${dir}/ground.bin`, gz);
  const counts: Record<string, number> = {};
  for (const [name, code] of Object.entries(LAND)) counts[name] = grid.ids.reduce((n, v) => n + (v === code ? 1 : 0), 0);
  writeFileSync(`${dir}/ground.json`, JSON.stringify({
    about: `${cfg.id}'s battle ground (a video game's terrain), made by tools/bake/openArea.ts from open data (tools/bake/areas/${cfg.id}.json). Heights a 16-bit row step each (heightScale m), then one land class byte a cell (src/area/area.ts LAND), rows south to north, gzipped.`,
    grid: { x0, y0, step: cfg.step, nx, ny, heightScale: HEIGHT_SCALE, floor: Math.ceil(hi) },
    frame: { centre: f.centre, kx: f.kx, ky: f.ky },
    file: { bytes: gz.length, sha256: createHash('sha256').update(gz).digest('hex') },
    tiles: [{ key: cfg.id, credits: cfg.credits ?? CREDITS }],
    sources: cfg.sources ?? SOURCES,
    classes: counts,
    made: { day: new Date().toISOString().slice(0, 10), tool: 'tools/bake/openArea.ts', osm: 'Overpass API, the day above' },
  }, null, 1));

  // The 1985 border: the state boundary's ways (it follows the old line here), as [x, y] lines.
  const round = (v: number) => Math.round(v * 10) / 10;
  writeFileSync(`${dir}/border.json`, JSON.stringify({ version: 'plain-1', about: cfg.border?.about ?? 'The inner German border of 1985 (the Schleswig-Holstein / Mecklenburg-Vorpommern boundary, which follows it here; on land and on the water), m in the area frame.', lines: border.filter(e => e.geometry).map(e => e.geometry!.map(p => f.to(p).map(round))) }));

  // The raw dump (dump.mjs's shape), one tile for the whole area, and each patch's cover at 2 m.
  const rawLines = linesOf(lines, f, heightAt, cfg);
  // (Ships mapped as buildings, the Passat moored at the Priwall, are left out: they would stand as houses on the water.)
  const rawBuildings = buildings.filter(e => e.geometry && e.geometry.length >= 4 && e.tags?.building !== 'ship' && e.tags?.floating !== 'yes').map(e => {
    const ring = e.geometry!.slice(0, -1).flatMap(p => f.to(p).map(round));
    let base = Infinity;
    for (let k = 0; k < ring.length; k += 2) base = Math.min(base, heightAt(ring[k]!, ring[k + 1]!));
    return { ring, base, top: base + buildingHeight(e.tags ?? {}), roof: 0 };
  });
  const centre = (e: El): LatLon | null => {
    if (e.lat !== undefined) return { lat: e.lat, lon: e.lon! };
    const g = e.geometry ?? (e.members ?? []).flatMap(m => m.geometry ?? []);
    return g.length ? { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lon: g.reduce((s, p) => s + p.lon, 0) / g.length } : null;
  };
  const worship = points.filter(e => e.tags?.amenity === 'place_of_worship').map(centre).filter((p): p is LatLon => !!p).flatMap(p => { const [x, y] = f.to(p); return [x, y, heightAt(x, y)]; });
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
  const cover = cfg.patches.map(p => {
    const [cx, cy] = f.to(p.at), px0 = Math.round((cx - p.size / 2) / COVER_STEP) * COVER_STEP, py0 = Math.round((cy - p.size / 2) / COVER_STEP) * COVER_STEP;
    const n = p.size / COVER_STEP + 1, r = raster(px0, py0, COVER_STEP, n, n, LAND.grass);
    paintCover(r, areas, coast, f);
    const church = p.church ? f.to(p.church).map(Math.round) : null;
    return { id: p.id, box: { x0: px0, y0: py0, size: p.size }, farming: p.farming, church: church ? { x: church[0]!, y: church[1]! } : null, step: COVER_STEP, n, ids: Buffer.from(r.ids).toString('base64'), ...(p.treesFromRoads ? { treesFromRoads: p.treesFromRoads } : {}) };
  });
  writeFileSync(rawOut, JSON.stringify({ made: new Date().toISOString(), frame: { centre: f.centre, kx: f.kx, ky: f.ky }, sources: cfg.sources ?? SOURCES, cover,
    tiles: [{ key: cfg.id, attribution: cfg.credits ?? CREDITS, lines: rawLines, buildings: rawBuildings, worship, trees: { pts: treePts, scale, kinds } }] }));

  // The places the missions name: the ferries' ramps, the lighthouses, the beaches, the 1985 bridge's ends.
  const named: Record<string, [number, number]> = {};
  const nameOf = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // (Lübeck's kinds of place: its ferries, lighthouses and beaches; an area that lists its own places names only those.)
  for (const e of cfg.named ? [] : points) {
    const t = e.tags ?? {};
    if (t.route === 'ferry' && e.geometry && (t.name ?? '').match(/Priwall|Nordermole/)) {
      const g = e.geometry.map(f.to), [a, b] = [g[0]!, g[g.length - 1]!], west = a[0] < b[0] ? a : b, east = a[0] < b[0] ? b : a;
      named[`${nameOf(t.name!)}-west`] = west.map(round) as [number, number]; named[`${nameOf(t.name!)}-east`] = east.map(round) as [number, number];
    } else if (t.man_made === 'lighthouse' || t.natural === 'beach') {
      const p = centre(e);
      if (p) named[`${t.natural === 'beach' ? 'beach' : 'lighthouse'}-${nameOf(t.name ?? String(e.id))}`] = f.to(p).map(round) as [number, number];
    }
  }
  // The 1985 bridge's two ends, west and east: each the mean of its carriageways' ends there.
  const ends = rawLines.filter(l => !!cfg.bridge1985 && l.name === cfg.bridge1985.name).flatMap(l => [[l.pts[0]!, l.pts[1]!], [l.pts.at(-3)!, l.pts.at(-2)!]] as [number, number][]);
  if (ends.length) {
    const mid = ends.reduce((s, p) => s + p[0], 0) / ends.length, mean = (ps: [number, number][]) => [round(ps.reduce((s, p) => s + p[0], 0) / ps.length), round(ps.reduce((s, p) => s + p[1], 0) / ps.length)] as [number, number];
    named[`${cfg.bridge1985!.name}-west`] = mean(ends.filter(p => p[0] < mid)); named[`${cfg.bridge1985!.name}-east`] = mean(ends.filter(p => p[0] >= mid));
  }
  // The config's places: each snapped to its feature, or where its road crosses the line.
  const borderLines = border.filter(e => e.geometry).map(e => e.geometry!.map(f.to));
  for (const n of cfg.named ?? []) named[n.id] = namedPlace(n, f, features, lines, borderLines).map(round) as [number, number];
  const inGrid = ([x, y]: [number, number]) => x >= x0 && y >= y0 && x <= x0 + (nx - 1) * cfg.step && y <= y0 + (ny - 1) * cfg.step;
  writeFileSync(`${dir}/named.json`, JSON.stringify({ version: 'plain-1', about: cfg.named ? 'Places the missions name (m in the area frame), snapped to the map (tools/bake/areas/<id>.json named).' : 'Places the missions name (m in the area frame): ferry ramps, lighthouses, beaches, the 1985 bridge\'s ends.', places: Object.fromEntries(Object.entries(named).filter(([, p]) => inGrid(p)).sort()) }, null, 1));
  console.log({ classes: counts, lines: rawLines.length, buildings: rawBuildings.length, worship: worship.length / 3, trees: kinds.length, patches: cover.map(c => [c.id, c.box]), named: Object.keys(named).length });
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
