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
import { frontBanks } from '../ui/zoneBanks';
import { laidOf, patchOf } from './layParts';

/** A laying asked of the worker: its number, its area (with its files' bytes, the first time the worker is sent it),
 * the mission's table and its place. */
export interface LayAsk { id: number; areaId: string; bytes?: AreaBytes; table: Balance; place?: { area: string; patch: string }; banksN: number }

/** The area made here (one: the page sends another's bytes when it asks for another), by its id. */
let held: { id: string; area: Promise<Area> } | null = null;

onmessage = async (e: MessageEvent<LayAsk>) => {
  const { id, bytes, table, place, areaId, banksN } = e.data;
  try {
    if (bytes) held = { id: areaId, area: areaFromBytes(bytes, areaId) };
    if (held?.id !== areaId) throw new Error(`no bytes for the area ${areaId}`);
    const area = await held.area;
    const laid = laidOf(table, area, patchOf(area, place));
    // (And its front's banks' grid for the zones, from the laid table: src/ui/zoneBanks.ts.)
    const banks = frontBanks(table.front, area, banksN);
    // (Its grids handed over, not copied.)
    const grids = banks ? [banks.t, banks.half, banks.gap, banks.bridge, banks.labels].map(g => g.buffer as ArrayBuffer) : [];
    (self as unknown as Worker).postMessage({ id, laid, banks }, grids);
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
