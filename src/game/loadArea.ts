/**
 * The area package loaded by the page. Its files are imported as URLs, which the build inlines as data URLs
 * (vite.config.ts), so the one HTML file opened from disk carries its ground with it; the grid is gunzipped in the page.
 *
 * @module
 */
import { makeArea, type Area, type AreaFile, type Road } from '../area/area';
import groundJson from '../../areas/pointalpha-1985/ground.json?url';
import groundBin from '../../areas/pointalpha-1985/ground.bin?url';
import roadsJson from '../../areas/pointalpha-1985/roads.json?url';

/** Gunzips bytes in the page. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Point Alpha's area (the one the game plays for now: docs/STRIKE-GAME-PLAN.md). */
export async function loadArea(): Promise<Area> {
  const file = (await (await fetch(groundJson)).json()) as AreaFile;
  const raw = await gunzip(await (await fetch(groundBin)).arrayBuffer());
  const roads = (await (await fetch(roadsJson)).json()) as Road[];
  return makeArea(file, raw, roads);
}
