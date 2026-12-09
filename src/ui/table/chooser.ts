/**
 * The chooser's moves (a video game's chapter screen, the owner's "infinite table"): the row of dossiers on the endless
 * table, one per chapter, and the trip between them and a chapter's sand map. Pure numbers, tested:
 *
 * - **Where each dossier lies** (`dossierPlaces`): six in one row across the frame, each one's index tab stepped one cut
 *   further right (the first far left, the sixth far right).
 * - **What a press on a dossier does** (`dossierPress`): an open chapter's opens it; a locked one's or one to come's is
 *   refused.
 * - **The trip** (`liftOf`): one press on an open dossier and the folders slide off the frame's sides, the nearest the
 *   middle first, while that chapter's sand map rises out of the table (about 1.5 s); going back, the map sinks and the
 *   folders slide back in, in the reverse order. The folders are off the table before the map's top clears it, and the
 *   map is down before the folders are back.
 *
 * @module
 */
import { TABLE } from './tableScene';
import { matWidth, SHELF } from './tableShelf';
import { CASE_FRONT_M, caseSize } from './caseLayout';

/** The row: how many dossiers, a dossier's width and depth on the table, the gap between two, the row's middle (z), and
 * an index tab's width. All m. */
export const ROW = { n: 6, wM: 0.4, dM: 0.52, gapM: 0.08, z: 0.1, tabM: 0.075 } as const;
/** The trip's time, s; how far each folder slides out past its own place (x, m); how far down the map stands sunk (y,
 * m: its tallest relief and the shelf's models hidden under the top). */
export const TRIP = { s: 1.5, slideM: 2.6, sinkM: 0.45 } as const;
/** The trip's beats, shares of TRIP.s: the folders' slide (each starting a little after the last), the map's move (a
 * lift's: quick off its stop, slowing into its latch, so the table is never long bare between the two). */
const BEAT = { slide: 0.35, stagger: 0.05, mapFrom: 0.2 } as const;

/** A dossier's place: its middle (x, z, m), its index tab's middle along its back edge (x from the dossier's middle, m),
 * and the side it slides out to (-1 left, 1 right). */
export interface DossierPlace { x: number; z: number; tabX: number; side: -1 | 1 }

/** The row's places, left to right. */
export function dossierPlaces(n: number = ROW.n): DossierPlace[] {
  const step = ROW.wM + ROW.gapM, from = -((n - 1) * step) / 2, cut = ROW.wM - ROW.tabM - 0.02;
  return Array.from({ length: n }, (_, k) => ({
    x: from + k * step, z: ROW.z,
    tabX: -cut / 2 + (n > 1 ? (k * cut) / (n - 1) : cut / 2),
    side: from + k * step < 0 ? -1 : 1,
  }));
}

/** A seat's state as the chooser reads it. */
type SeatState = 'open' | 'locked' | 'coming';
/** What a press on a dossier does: opens its chapter, or is refused (shaken, the refusal's sound). */
type DossierPress = { kind: 'open'; k: number } | { kind: 'refuse'; k: number } | { kind: 'none' };

/** A press on dossier `k` of `seats` (null: no such dossier) while the trip is `moving`. */
export function dossierPress(k: number, seats: readonly { state: SeatState }[], moving: boolean): DossierPress {
  const q = seats[k];
  if (!q || moving) return { kind: 'none' };
  return q.state === 'open' ? { kind: 'open', k } : { kind: 'refuse', k };
}

/** Eases 0 to 1, slow at both ends (smoother step). */
const smoother = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** Where the trip stands `u` of the way (0 to 1) toward the map (`toMap`) or back to the dossiers: each folder's share
 * slid out (0 on its place, 1 off the frame, by its order from the middle out, `order[k]` 0 the first to go), and the
 * map's share risen (0 sunk, 1 up). */
export function liftOf(u: number, toMap: boolean, order: readonly number[]): { out: number[]; up: number } {
  // (Going back is the way there played backwards: the map sinks first, the folders come back last.)
  const t = toMap ? Math.min(1, Math.max(0, u)) : 1 - Math.min(1, Math.max(0, u)), last = Math.max(0, ...order);
  const out = order.map(j => smoother((t - j * BEAT.stagger) / (BEAT.slide - last * BEAT.stagger)));
  const v = Math.min(1, Math.max(0, (t - BEAT.mapFrom) / (1 - BEAT.mapFrom)));
  return { out, up: 1 - (1 - v) ** 3 };
}

/** Each dossier's order to slide out, 0 first: from the middle of the row out to its ends. */
export function slideOrder(places: readonly DossierPlace[]): number[] {
  const byMiddle = places.map((q, k) => ({ k, d: Math.abs(q.x) })).sort((a, b) => a.d - b.d || a.k - b.k);
  const order: number[] = [];
  byMiddle.forEach((q, j) => { order[q.k] = Math.floor(j / 2); });
  return order;
}

/** A slot in the table a sand map rises through: its middle (x, z) and its width and depth, m. */
interface Slot { x: number; z: number; w: number; d: number }

/** The slots a chapter's sand table rises through (its relief `reliefD` m deep): one under the relief's plinth, one
 * under the display case (its footprint, caseLayout.ts), each a little larger than what comes up through it. */
export function slotsOf(reliefD: number): Slot[] {
  const m = 0.03, w = matWidth(TABLE.relief) + m, reach = caseSize(1, w).reach;
  // (The case flush with the plinth: one width for both slots.)
  return [{ x: 0, z: TABLE.reliefZ, w, d: reliefD + 0.08 + m }, { x: 0, z: SHELF.z + CASE_FRONT_M - reach / 2, w, d: reach + m }];
}
