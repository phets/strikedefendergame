/**
 * An area made from its package's files as bytes (a video game's ground: areas/<id>/, tools/bake): the grid gunzipped,
 * each file's format checked (a package and a reader that disagree fail loudly), and the area made. Free of where the
 * bytes came from, so the page (src/game/loadArea.ts, which fetches them) and a worker it sends them to
 * (src/game/layWorker.ts) make the same area. The roads come from the engine track's baked network (network.json:
 * every road of the area) when the package has it, else from roads.json (step A's one traced road).
 *
 * @module
 */
import { makeArea, type Area, type AreaFile, type River, type Road } from './area';

/** The package's files the rules read. */
export const AREA_FILES = ['ground.json', 'ground.bin', 'network.json', 'roads.json', 'houses.json', 'structures.json', 'water.json', 'border.json'] as const;

/** An area's files as bytes, by name (a file the package does not have, absent). */
export type AreaBytes = Partial<Record<(typeof AREA_FILES)[number], ArrayBuffer>>;

/** The network format this reader knows (tools/bake/package.ts writes it; agreed between the tracks). */
const NETWORK_VERSION = 'plain-1';

/** Gunzips bytes. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** File `name` of `f` read as JSON, or undefined if the package has none. */
const jsonOf = <T>(f: AreaBytes, name: keyof AreaBytes): T | undefined => (f[name] ? (JSON.parse(new TextDecoder().decode(f[name])) as T) : undefined);

/** File `name` of `f`, or an error naming what is missing (`id`: the area's, for the message). */
function needed(f: AreaBytes, name: keyof AreaBytes, id: string): ArrayBuffer {
  const b = f[name];
  if (!b) throw new Error(`the area ${id} has no ${name}`);
  return b;
}

/** The area's roads: the baked network's, or the one traced road. */
function roadsOf(f: AreaBytes, id: string): Road[] {
  const net = jsonOf<{ version: string; roads: Road[] }>(f, 'network.json');
  if (!net) { needed(f, 'roads.json', id); return jsonOf<Road[]>(f, 'roads.json')!; }
  if (net.version !== NETWORK_VERSION) throw new Error(`the area's road network is format ${net.version}; this game reads ${NETWORK_VERSION}`);
  return net.roads;
}

/** The area's building places (the enemy's nests), shared by its tables, and the rules' own data of the tables that
 * have it (houses.json, tools/bake/houses.ts), or none if it has no file. */
function placesOf(f: AreaBytes): { places: [number, number, number][]; tables: Area['tables'] } {
  const h = jsonOf<{ version: string; places: [number, number, number][]; tables?: Area['tables'] }>(f, 'houses.json');
  if (!h) return { places: [], tables: {} };
  if (h.version !== 'houses-3') throw new Error(`the area's places are format ${h.version}; this game reads houses-3`);
  return { places: h.places, tables: h.tables ?? {} };
}

/** The area's patches' buildings a battle can destroy (structures.json, tools/bake/structures.ts), or none. */
function structuresOf(f: AreaBytes): Area['structures'] {
  const s = jsonOf<{ version: string; patches: Area['structures'] }>(f, 'structures.json');
  if (!s) return {};
  if (s.version !== 'structures-1') throw new Error(`the area's structures are format ${s.version}; this game reads structures-1`);
  return s.patches;
}

/** The area's rivers (water.json's lines of kind `river`: the front's tanks cross them at bridges only,
 * src/rules/frontRiver.ts), or none. */
function riversOf(f: AreaBytes): River[] {
  const w = jsonOf<{ version: string; lines: { kind: string; width: number; pts: [number, number][] }[] }>(f, 'water.json');
  if (!w) return [];
  if (w.version !== 'plain-1') throw new Error(`the area's water is format ${w.version}; this game reads plain-1`);
  return w.lines.filter(l => l.kind === 'river').map(l => ({ width: l.width, pts: l.pts }));
}

/** The area's border's lines (border.json, tools/bake/border.ts: the line the border fence follows; a front may hold a
 * line on our side of it, src/rules/frontObjective.ts), or none. */
function borderOf(f: AreaBytes): Area['border'] {
  return jsonOf<{ lines: [number, number][][] }>(f, 'border.json')?.lines ?? [];
}

/** The area made from its files' bytes `f` (`id`: the area's, for the messages). */
export async function areaFromBytes(f: AreaBytes, id: string): Promise<Area> {
  const file = JSON.parse(new TextDecoder().decode(needed(f, 'ground.json', id))) as AreaFile;
  const raw = await gunzip(needed(f, 'ground.bin', id));
  const { places, tables } = placesOf(f);
  return makeArea(file, raw, roadsOf(f, id), places, structuresOf(f), riversOf(f), tables, borderOf(f));
}
