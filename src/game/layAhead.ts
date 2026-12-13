/**
 * A battle's laying worked out ahead of its start (a video game): its routes, building places, buildings and a front's
 * ground (src/game/layParts.ts) held the start's one task about 150–200 ms on the RTX 3070 laptop (2026-12-13). The
 * mission picked on the sand table, a worker (src/game/layWorker.ts) lays its table over its area by the same rules, off
 * the page's thread; the start then copies the laying in. A laying is used only for the very table it was worked out
 * from (the same table, as text): a table changed since, a worker that cannot be made or has failed, or one that has not
 * answered by the start, and the start lays the battle itself, as before.
 *
 * @module
 */
import type { Area } from '../area/area';
import type { Balance } from '../rules/spec';
import type { Laid } from './layParts';
import type { LayAsk } from './layWorker';
import { ZONE_BANKS } from '../render/marks/frontZones';
import type { BankField } from '../ui/zoneBanks';
import { bytesOf, loadArea } from './loadArea';
// (The worker's code inlined in the page, as text: a page opened from disk can load no file of its own.)
import LayWorker from './layWorker?worker&inline';

/** Where a battle is played: its area and patch. */
type Place = { area: string; patch: string };

/** The layings asked for, by their key (their place and table as text): done (null: failed) or still asked. */
const layings = new Map<string, { laid: Laid | null; banks: BankField | null; asked: boolean }>();
/** The laying done ahead the last start was laid by, its front's banks' grid with it (undefined: laid at the start). */
let used: { banks: BankField | null } | undefined;
/** A worker's answer: the laying, and its front's banks' grid (null: none); null: it failed. */
type Answer = { laid: Laid; banks: BankField | null } | null;
/** The most layings kept (one a mission picked: a few picks back). */
const KEPT = 4;

/** The worker once made (null: none can be made on this page, or it failed), the area it holds (it keeps one), and the
 * answers it is awaited for. */
let worker: Worker | null | undefined;
let held: string | undefined;
const waiting = new Map<number, (a: Answer) => void>();
let next = 0;

/** What the checks read (tools/smokeOwner.mjs, the laying's browser check): how the last start was laid. */
const mark = (how: string) => { if (typeof document !== 'undefined') document.body.dataset.laid = how; };

/** The key of `table` laid at `place`: its place and the table as text. */
const keyOf = (table: Balance, place: Place | undefined) => `${place?.area ?? ''}|${place?.patch ?? ''}|${JSON.stringify(table)}`;

/** The worker, made on the first ask (from the build's copy in memory: a page opened from disk has no file to load). */
function workerOf(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new LayWorker();
    w.onmessage = (e: MessageEvent<{ id: number; laid?: Laid; banks?: BankField | null; error?: string }>) => {
      if (e.data.error) console.warn(`the battle's laying ahead failed: ${e.data.error}`);
      waiting.get(e.data.id)?.(e.data.laid ? { laid: e.data.laid, banks: e.data.banks ?? null } : null);
      waiting.delete(e.data.id);
    };
    // A worker that fails: its layings fail, and every start lays its battle itself.
    w.onerror = e => { e.preventDefault(); fail(); };
    worker = w;
  } catch (e) {
    console.warn(`no worker to lay battles ahead: ${String(e)}`);
    worker = null;
  }
  return worker;
}

/** The worker given up: its layings failed. */
function fail(): void {
  worker?.terminate();
  worker = null;
  for (const done of waiting.values()) done(null);
  waiting.clear();
}

/** Lays mission table `table` (the page's own copy, not BALANCE) at `place` ahead of its start, in the worker; nothing
 * when it is laid or being laid already. */
export function layAhead(table: Balance, place: Place | undefined): void {
  const key = keyOf(table, place);
  if (layings.has(key)) return;
  const entry = { laid: null as Laid | null, banks: null as BankField | null, asked: true };
  layings.set(key, entry);
  for (const k of layings.keys()) if (layings.size > KEPT && k !== key) layings.delete(k);
  void (async () => {
    const w = workerOf(), areaId = place?.area;
    if (!w || !areaId) return null;
    const area = await loadArea(areaId), bytes = bytesOf(area);
    if (!bytes) return null;
    const id = next++, ask: LayAsk = { id, areaId, table, ...(place ? { place } : {}), banksN: ZONE_BANKS, ...(held === areaId ? {} : { bytes }) };
    held = areaId;
    return await new Promise<Answer>(done => { waiting.set(id, done); w.postMessage(ask); });
  })().catch(e => { console.warn(`the battle's laying ahead failed: ${String(e)}`); return null; }).then((a: Answer) => {
    entry.laid = a?.laid ?? null;
    entry.banks = a?.banks ?? null;
    entry.asked = false;
    if (!a) layings.delete(key);
  });
}

/** The laying of `table` at `place` done ahead, if it was asked for that very table and is done; null: the start lays
 * the battle itself. */
export function laidAhead(table: Balance, area: Area, place: Place | undefined): Laid | null {
  const e = place && bytesOf(area) ? layings.get(keyOf(table, place)) : undefined, laid = e?.laid ?? null;
  mark(laid ? 'ahead' : e?.asked ? 'late' : 'here');
  used = laid && e ? { banks: e.banks } : undefined;
  return laid;
}

/** The front's banks' grid made ahead with the laying the start was laid by (null: its front has none); undefined: the
 * start laid its battle itself, and makes the grid itself too. */
export const banksAhead = (): BankField | null | undefined => used?.banks;
