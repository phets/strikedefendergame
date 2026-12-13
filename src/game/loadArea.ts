/**
 * The area package loaded by the page: the one its mission names (src/game/outerLoop.ts `Play.area`: the mission's
 * chapter's), Point Alpha's when none. Its files come by URL (src/area/areaFiles.ts) and are fetched only for the area
 * played; the grid is gunzipped in the page. The roads come from the engine track's baked network (network.json: every
 * road of the area) when the package has it, else from roads.json (step A's one traced road).
 *
 * @module
 */
import { makeArea, type Area, type AreaFile, type River, type Road } from '../area/area';
import { areaFile, DEFAULT_AREA } from '../area/areaFiles';

/** The network format this reader knows (tools/bake/package.ts writes it; agreed between the tracks). */
const NETWORK_VERSION = 'plain-1';

/** Gunzips bytes in the page. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Area `id`'s file `name`'s URL, or an error naming what is missing. */
function fileOf(id: string, name: string): string {
  const url = areaFile(id, name);
  if (!url) throw new Error(`the area ${id} has no ${name}`);
  return url;
}

/** Area `id`'s roads: the baked network's (its version checked: a package and a reader that disagree fail loudly), or
 * the one traced road. */
async function roadsOf(id: string): Promise<Road[]> {
  const network = areaFile(id, 'network.json');
  if (!network) return (await (await fetch(fileOf(id, 'roads.json'))).json()) as Road[];
  const net = (await (await fetch(network)).json()) as { version: string; roads: Road[] };
  if (net.version !== NETWORK_VERSION) throw new Error(`the area's road network is format ${net.version}; this game reads ${NETWORK_VERSION}`);
  return net.roads;
}

/** Area `id`'s building places (the enemy's nests), shared by its tables, and the rules' own data of the tables that
 * have it (houses.json, tools/bake/houses.ts), or none if it has no file. */
async function placesOf(id: string): Promise<{ places: [number, number, number][]; tables: Area['tables'] }> {
  const url = areaFile(id, 'houses.json');
  if (!url) return { places: [], tables: {} };
  const f = (await (await fetch(url)).json()) as { version: string; places: [number, number, number][]; tables?: Area['tables'] };
  if (f.version !== 'houses-3') throw new Error(`the area's places are format ${f.version}; this game reads houses-3`);
  return { places: f.places, tables: f.tables ?? {} };
}

/** Area `id`'s patches' buildings a battle can destroy (structures.json, tools/bake/structures.ts), or none if it has
 * no file. */
async function structuresOf(id: string): Promise<Area['structures']> {
  const url = areaFile(id, 'structures.json');
  if (!url) return {};
  const f = (await (await fetch(url)).json()) as { version: string; patches: Area['structures'] };
  if (f.version !== 'structures-1') throw new Error(`the area's structures are format ${f.version}; this game reads structures-1`);
  return f.patches;
}

/** Area `id`'s rivers (water.json's lines of kind `river`: the front's tanks cross them at bridges only,
 * src/rules/frontRiver.ts), or none if it has no file. */
async function riversOf(id: string): Promise<River[]> {
  const url = areaFile(id, 'water.json');
  if (!url) return [];
  const f = (await (await fetch(url)).json()) as { version: string; lines: { kind: string; width: number; pts: [number, number][] }[] };
  if (f.version !== 'plain-1') throw new Error(`the area's water is format ${f.version}; this game reads plain-1`);
  return f.lines.filter(l => l.kind === 'river').map(l => ({ width: l.width, pts: l.pts }));
}

/** Area `id`'s border's lines (border.json, tools/bake/border.ts: the line the border fence follows; a front may hold a
 * line on our side of it, src/rules/frontObjective.ts), or none if it has no file. */
async function borderOf(id: string): Promise<Area['border']> {
  const url = areaFile(id, 'border.json');
  if (!url) return [];
  return ((await (await fetch(url)).json()) as { lines: [number, number][][] }).lines;
}

/** Each area read once on the page (the world behind the table and every battle on it share it; a battle again reads
 * nothing: smoke:owner's profile of the dive, 2026-11-27). A failed read is forgotten, so the next asks again. */
const areas = new Map<string, Promise<Area>>();

/** Area `id` (Point Alpha's when none: docs/STRIKE-GAME-PLAN.md). */
export function loadArea(id: string = DEFAULT_AREA): Promise<Area> {
  let a = areas.get(id);
  if (!a) { areas.set(id, a = readArea(id)); a.catch(() => areas.delete(id)); }
  return a;
}

/** Reads area `id`'s files and makes it. */
async function readArea(id: string): Promise<Area> {
  const file = (await (await fetch(fileOf(id, 'ground.json'))).json()) as AreaFile;
  const raw = await gunzip(await (await fetch(fileOf(id, 'ground.bin'))).arrayBuffer());
  const { places, tables } = await placesOf(id);
  return makeArea(file, raw, await roadsOf(id), places, await structuresOf(id), await riversOf(id), tables, await borderOf(id));
}
