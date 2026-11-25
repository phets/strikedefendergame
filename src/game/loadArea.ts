/**
 * The area package loaded by the page (areas/ is served beside the page: vite.config.ts): its file, its grid gunzipped
 * in the page, and its roads when the package has them.
 *
 * @module
 */
import { makeArea, type Area, type AreaFile, type Road } from '../area/area';

/** Gunzips bytes in the page. */
async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The area `id` (areas/<id>/). */
export async function loadArea(id: string): Promise<Area> {
  const base = `./${id}/`;
  const file = (await (await fetch(`${base}ground.json`)).json()) as AreaFile;
  const raw = await gunzip(await (await fetch(`${base}ground.bin`)).arrayBuffer());
  const roadsAt = await fetch(`${base}roads.json`);
  const roads = roadsAt.ok ? ((await roadsAt.json()) as Road[]) : [];
  return makeArea(file, raw, roads);
}
