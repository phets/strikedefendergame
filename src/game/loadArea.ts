/**
 * The area package loaded by the page. Its files are imported as URLs, which the build inlines as data URLs
 * (vite.config.ts), so the one HTML file opened from disk carries its ground with it; the grid is gunzipped in the page.
 * The roads come from the engine track's baked network (network.json: every road of the area) when the package has
 * it, else from roads.json (step A's one traced road).
 *
 * @module
 */
import { makeArea, type Area, type AreaFile, type Road } from '../area/area';
import groundJson from '../../areas/pointalpha-1985/ground.json?url';
import groundBin from '../../areas/pointalpha-1985/ground.bin?url';
import roadsJson from '../../areas/pointalpha-1985/roads.json?url';

/** The baked road network's file, if the package has one (a glob, so its absence is no build error). */
const NETWORK = Object.values(import.meta.glob('../../areas/pointalpha-1985/network.json', { query: '?url', import: 'default', eager: true }))[0] as string | undefined;
/** The network format this reader knows (tools/bake/package.ts writes it; agreed between the tracks). */
const NETWORK_VERSION = 'plain-1';

/** Gunzips bytes in the page. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The area's roads: the baked network's (its version checked: a package and a reader that disagree fail loudly), or
 * the one traced road. */
async function roadsOf(): Promise<Road[]> {
  if (!NETWORK) return (await (await fetch(roadsJson)).json()) as Road[];
  const net = (await (await fetch(NETWORK)).json()) as { version: string; roads: Road[] };
  if (net.version !== NETWORK_VERSION) throw new Error(`the area's road network is format ${net.version}; this game reads ${NETWORK_VERSION}`);
  return net.roads;
}

/** Point Alpha's area (the one the game plays for now: docs/STRIKE-GAME-PLAN.md). */
export async function loadArea(): Promise<Area> {
  const file = (await (await fetch(groundJson)).json()) as AreaFile;
  const raw = await gunzip(await (await fetch(groundBin)).arrayBuffer());
  return makeArea(file, raw, await roadsOf());
}
