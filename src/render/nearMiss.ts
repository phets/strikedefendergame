/**
 * The near miss's announcement (a video game; agreed with the sound expert, 2026-11-27): the picture alone decides when a
 * big chunk of debris flies at the camera (src/render/units/debris.ts), so it tells whoever listens (the sound's whoosh)
 * when it is thrown: when it passes the camera closest (game time, s), on which side of the screen, and where it was
 * thrown from. Decides nothing in the game.
 *
 * @module
 */
import type { Xyz } from './view';

/** A near miss: when it passes the camera closest (game time, s), the screen's side it passes (−1 left, 1 right), and
 * where it was thrown from (z above sea level, m). */
export interface NearMiss { passAt: number; side: -1 | 1; from: Xyz }

const listeners = new Set<(e: NearMiss) => void>();

/** Calls `listener` with each near miss as it is thrown (about a second before it passes); returns its unsubscribe. */
export function onNearMiss(listener: (e: NearMiss) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Tells every listener of near miss `e` (the debris layer's). */
export function announceNearMiss(e: NearMiss): void {
  for (const l of listeners) l(e);
}
