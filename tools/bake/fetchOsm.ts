/**
 * The open-data area baker's downloads (a video game's terrain, tools/bake/openArea.ts), each cached in the cache folder
 * (outside the repository) and reused, so a second run reads no network:
 *
 * - OpenStreetMap's features through the Overpass API (ODbL), a box asked part by part;
 * - Mapterhorn's terrain tiles (zoom 12, Terrarium-encoded WebP), decoded in a headless browser (Node has no WebP
 *   decoder) and read bilinearly at the places asked.
 *
 * @module
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** A place on the map, degrees. */
export interface LatLon { lat: number; lon: number }
/** An Overpass element with its geometry (`out geom` / `out center`). */
export interface El {
  type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; tags?: Record<string, string>;
  geometry?: LatLon[]; center?: LatLon; members?: { type: string; ref?: number; role: string; geometry?: LatLon[] }[];
}

/** The Overpass servers (tried in turn), and how the tool names itself to them (a generic client name). */
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'], AGENT = 'area-baker/0.1 (open-data terrain tool for a game)';
/** Mapterhorn's tiles: zoom and size. */
const DEM = { url: (z: number, x: number, y: number) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`, zoom: 12, size: 512 };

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
export async function overpass(dir: string, key: string, bb: [number, number, number, number], query: string, parts = PARTS): Promise<El[]> {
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

/** Every tile's heights (m, rows from the north): the tiles' files, then decoded. */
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
  return decodeTerrarium(files);
}

/** The tiles' WebP files decoded in one headless browser (Terrarium: R·256 + G + B/256 − 32768), m, rows from the north. */
async function decodeTerrarium(files: Map<string, Buffer>): Promise<Map<string, Float32Array>> {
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

/** The DEM's heights at `places` (m), bilinear in each tile's pixels; the tiles fetched (or read from the cache in
 * `dir`) as needed. */
export async function heightsAt(dir: string, places: LatLon[]): Promise<Float32Array> {
  const z = DEM.zoom, S = DEM.size, keys = new Set<string>();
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
