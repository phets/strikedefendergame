/**
 * A battle laid ahead of its start (a video game; src/game/layAhead.ts): the worker's laying (src/game/layWorker.ts),
 * sent to it and back as the page's messages copy it, gives every mission of every chapter the same table and the
 * same battle, to the last bit, as the start laying it itself; and a laying kept for "again" is not changed by the
 * battle played from it.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { areaFromBytes } from '../src/area/areaBytes';
import { MISSIONS, OUTER } from '../src/missions';
import { newProgress } from '../src/rules/progress';
import type { Balance } from '../src/rules/spec';
import { newBattle, type Battle } from '../src/rules/state';
import { bytesOf, loadArea } from '../src/game/loadArea';
import { laidOf, layInto, layParts, patchOf } from '../src/game/layParts';
import { missionTable } from '../src/game/missionTable';
import { freshTable } from '../src/game/pageBalance';
import { chapterOf, placeOf } from '../src/game/places';
import { runFor } from './support/battle';
import { ZONE_BANKS } from '../src/render/marks/frontZones';
import { bankField, banksBoxOf, frontBanks } from '../src/ui/zoneBanks';

// (The area's files read from the disk where the page fetches them.)
beforeAll(() => {
  vi.stubGlobal('fetch', (url: string) => {
    const bytes = readFileSync(decodeURIComponent(url.replace(/^\//, '').replace(/\?.*$/, '')));
    return Promise.resolve(new Response(bytes));
  });
});
afterAll(() => { vi.unstubAllGlobals(); });

/** The battle as text: every figure, its random draws' state too (so two battles equal here are the same battle). */
const textOf = (s: Battle) => JSON.stringify(s, (_, v: unknown) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));

/** Mission `id`'s table as the page lays it over a fresh table, at the start's progress. */
function tableOf(id: string): Balance {
  const t = freshTable(false);
  missionTable(t, newProgress(OUTER.roster.start), id);
  return t;
}

const ids = Object.keys(MISSIONS).filter(id => chapterOf(id));
/** The missions whose front has a banks' grid (a river near it): at least one, or the grid is not tested. */
let rivers = 0;

describe('a battle laid ahead of its start', () => {
  it('covers every chapter', () => {
    expect(new Set(ids.map(id => chapterOf(id)!.id)).size).toBeGreaterThan(2);
  });

  it.each(ids)('%s: the same table and battle as laid at the start, and again', async id => {
    const place = placeOf(id), area = await loadArea(place.area), bytes = bytesOf(area)!, seed = MISSIONS[id]!.seed;
    // Today's start: the battle laid on the page's table.
    const here = tableOf(id), routes = layParts(here, area, patchOf(area, place)), s0 = newBattle(routes, here, seed);
    // Ahead: the table and the area's files copied to the worker, laid there over the area it makes of them, copied back.
    const sent = structuredClone({ bytes, table: tableOf(id), place }), made = await areaFromBytes(sent.bytes, place.area);
    const laid = structuredClone(laidOf(sent.table, made, patchOf(made, sent.place)));
    // (And the front's banks' grid for its zones, made there from the laid table, copied back.)
    const banks = structuredClone(frontBanks(sent.table.front, made, ZONE_BANKS));
    const kept = JSON.stringify(laid);
    const ahead = tableOf(id), s1 = newBattle(layInto(ahead, laid), ahead, seed);
    expect(JSON.stringify(ahead)).toBe(JSON.stringify(here));
    expect(textOf(s1)).toBe(textOf(s0));
    // The banks' grid as the start makes it (src/game/battleMarks.ts, src/ui/frontZones.ts banksOf), to the bit.
    const fg = here.front?.ground, e = area.extent;
    const atStart = here.front && fg && area.rivers.length ? bankField(area.rivers, fg.bridges ?? [], banksBoxOf(here.front, fg), (x, y) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1 && area.classAt(x, y) !== null, ZONE_BANKS) : null;
    expect(banks === null).toBe(atStart === null);
    if (banks && atStart) {
      expect(banks.box).toEqual(atStart.box);
      expect([banks.n, banks.near]).toEqual([atStart.n, atStart.near]);
      for (const k of ['t', 'half', 'gap', 'bridge', 'labels'] as const) expect(Buffer.from(banks[k].buffer).equals(Buffer.from(atStart[k].buffer))).toBe(true);
      rivers++;
    }
    // Both played a while: still the same, step for step.
    runFor(s0, here, 30);
    runFor(s1, ahead, 30);
    expect(textOf(s1)).toBe(textOf(s0));
    // The laying kept for "again" is as it came back, and lays the same battle again.
    expect(JSON.stringify(laid)).toBe(kept);
    const again = tableOf(id), s2 = newBattle(layInto(again, laid), again, seed), anew = tableOf(id);
    expect(textOf(s2)).toBe(textOf(newBattle(layParts(anew, area, patchOf(area, place)), anew, seed)));
  }, 60_000);
  it('tests a banks\' grid at all', () => { expect(rivers).toBeGreaterThan(0); });
});
