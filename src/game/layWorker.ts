/**
 * The worker that lays a battle ahead of its start (a video game; src/game/layAhead.ts): the area made again from its
 * files' bytes (src/area/areaBytes.ts, as the page makes it), and the mission's table laid over it by the same rules the page runs (src/game/layParts.ts), off the
 * page's thread.
 *
 * @module
 */
import type { Area } from '../area/area';
import { areaFromBytes, type AreaBytes } from '../area/areaBytes';
import type { Balance } from '../rules/spec';
import { laidOf, patchOf } from './layParts';

/** A laying asked of the worker: its number, its area (with its files' bytes, the first time the worker is sent it),
 * the mission's table and its place. */
export interface LayAsk { id: number; areaId: string; bytes?: AreaBytes; table: Balance; place?: { area: string; patch: string } }

/** The area made here (one: the page sends another's bytes when it asks for another), by its id. */
let held: { id: string; area: Promise<Area> } | null = null;

onmessage = async (e: MessageEvent<LayAsk>) => {
  const { id, bytes, table, place, areaId } = e.data;
  try {
    if (bytes) held = { id: areaId, area: areaFromBytes(bytes, areaId) };
    if (held?.id !== areaId) throw new Error(`no bytes for the area ${areaId}`);
    const area = await held.area;
    postMessage({ id, laid: laidOf(table, area, patchOf(area, place)) });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
