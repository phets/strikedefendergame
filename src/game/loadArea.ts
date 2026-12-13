/**
 * The area package loaded by the page: the one its mission names (src/game/outerLoop.ts `Play.area`: the mission's
 * chapter's), Point Alpha's when none. Its files come by URL (src/area/areaFiles.ts) and are fetched only for the area
 * played, then read into the area (src/area/areaBytes.ts); their bytes are kept, so a worker can make the same area
 * again (src/game/layAhead.ts).
 *
 * @module
 */
import type { Area } from '../area/area';
import { AREA_FILES, areaFromBytes, type AreaBytes } from '../area/areaBytes';
import { areaFile, DEFAULT_AREA } from '../area/areaFiles';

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
  const bytes: AreaBytes = {};
  for (const name of AREA_FILES) {
    const url = areaFile(id, name);
    if (url) bytes[name] = await (await fetch(url)).arrayBuffer();
  }
  const area = await areaFromBytes(bytes, id);
  kept.set(area, bytes);
  return area;
}

/** Each area read, by its files' bytes (a worker makes the same area again from them: src/game/layAhead.ts). */
const kept = new WeakMap<Area, AreaBytes>();

/** The bytes of `area`'s files, if it was read here. */
export const bytesOf = (area: Area): AreaBytes | undefined => kept.get(area);
