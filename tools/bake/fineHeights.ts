/**
 * The patches' fine heights (a video game's terrain; the owner's Ecker dam, 2026-12-01: "Is this supposed to be a
 * dam?"): each patch's ground every HSTEP m read from Mapterhorn's tiles at FINE_ZOOM (the survey's own model, under a
 * metre a pixel in Germany) instead of from the area's 30 m grid, so a dam's wall, a cutting, a hairpin's terrace stand
 * as they are. The 30 m grid smoothed the Ecker dam's 45 m drop over some 150 m into a grass bank. Written per patch as
 * `<cache>/fine/<area>-<patch>.bin` (32-bit floats, rows south to north, as heights.bin); patch.ts reads it. With it,
 * the dams on the patch (OSM's `waterway=dam` areas, from the Overpass answers cached by openArea.ts) as
 * `<area>-<patch>-dams.json`, for patch.ts to lay in (dams.ts).
 *
 *   node tools/bake/fineHeights.ts <area folder> <cache folder> [patch id ...]   (each patch's box its patch.json's)
 *
 * @module
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { frameOf, heightsAt } from './openArea.ts';
import { HSTEP } from './patch.ts';
import type { Dam } from './dams.ts';

/** The tiles' zoom for the patches: 0.74 m a pixel at the Harz's latitude. */
export const FINE_ZOOM = 16;

/** The fine heights file of patch `id` of area `area` in cache folder `cache`. */
export const finePath = (cache: string, area: string, id: string) => `${cache}/fine/${area}-${id}.bin`;

/** The dams (dams.ts Dam) of the Overpass answers cached in `cache` whose footprint reaches into `box`. */
function damsIn(cache: string, f: ReturnType<typeof frameOf>, box: { x0: number; y0: number; size: number }): Dam[] {
  const out = new Map<number, Dam>();
  for (const file of readdirSync(cache).filter(n => n.endsWith('.json'))) {
    const els = (JSON.parse(readFileSync(`${cache}/${file}`, 'utf8')) as { elements?: { id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] }).elements ?? [];
    for (const e of els) {
      const t = e.tags ?? {}, g = e.geometry;
      if (t.waterway !== 'dam' || !g || g.length < 4 || out.has(e.id)) continue;
      const ring = g.map(q => f.to(q)), crest = Number(t.ele ?? t['ele:NN']);
      if (!Number.isFinite(crest) || !ring.some(([x, y]) => x >= box.x0 && x <= box.x0 + box.size && y >= box.y0 && y <= box.y0 + box.size)) continue;
      out.set(e.id, { id: e.id, ...(t.name ? { name: t.name } : {}), ring, crest });
    }
  }
  return [...out.values()];
}

/** Each patch of the area in `areaDir` (or those named) read fine into `cache`. */
async function main(areaDir: string, cache: string, only: string[]): Promise<void> {
  const area = basename(areaDir), centre = (JSON.parse(readFileSync(`${areaDir}/ground.json`, 'utf8')) as { frame: { centre: { lat: number; lon: number } } }).frame.centre, f = frameOf(centre);
  mkdirSync(`${cache}/fine`, { recursive: true });
  // (Every dam over the area, for package.ts to leave the buildings on their footprints out.)
  const g = (JSON.parse(readFileSync(`${areaDir}/ground.json`, 'utf8')) as { grid: { x0: number; y0: number; step: number; nx: number; ny: number } }).grid;
  const all = damsIn(cache, f, { x0: g.x0, y0: g.y0, size: Math.max(g.nx, g.ny) * g.step });
  writeFileSync(`${cache}/fine/${area}-dams.json`, JSON.stringify(all));
  console.log(`dams over ${area}: ${all.length}`);
  for (const id of readdirSync(areaDir).filter(d => d.startsWith('patch-') && (!only.length || only.includes(d)))) {
    const box = (JSON.parse(readFileSync(`${areaDir}/${id}/patch.json`, 'utf8')) as { box: { x0: number; y0: number; size: number } }).box;
    const n = box.size / HSTEP + 1, places = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) places.push(f.from(box.x0 + i * HSTEP, box.y0 + j * HSTEP));
    const h = await heightsAt(cache, places, FINE_ZOOM);
    writeFileSync(finePath(cache, area, id), Buffer.from(h.buffer));
    const dams = damsIn(cache, f, box);
    writeFileSync(finePath(cache, area, id).replace(/\.bin$/, '-dams.json'), JSON.stringify(dams));
    for (const d of dams) console.log(`  dam ${d.id} ${d.name ?? ''}: crest ${d.crest} m, ${d.ring.length} points`);
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    console.log(`fine heights: ${id}, ${n} x ${n}, ${lo.toFixed(1)} to ${hi.toFixed(1)} m`);
  }
}

if (import.meta.main) {
  const [cfg, cache, ...only] = process.argv.slice(2);
  if (!cfg || !cache) throw new Error('usage: node tools/bake/fineHeights.ts <area folder> <cache folder> [patch id ...]');
  await main(cfg, cache, only);
}
