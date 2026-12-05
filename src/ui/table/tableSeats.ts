/**
 * The map room's seats (a video game's chapter screen, tableScreen.ts): which chapter stands at each table, open or
 * locked, and the chapters to come under their dust sheets. Pure.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import type { Chapter } from '../../rules/chapter';
import type { Seat } from './room';

/** Chapters to come shown in the room past the last one made (dust sheets). */
const TO_COME = 2;

/** The room's seats: every chapter in the order of play (open, or locked with the stars got toward it), then the
 * chapters to come. */
export function seatsOf(chapters: readonly Chapter[], models: Readonly<Record<string, ChapterModel>>): Seat[] {
  const made = chapters.map((c, k): Seat => {
    const before = k ? models[chapters[k - 1]!.id]?.next : null, isOpen = k === 0 || !!before?.isOpen;
    return { chapter: c, n: k + 1, name: models[c.id]?.name ?? c.name ?? c.id.toUpperCase(), state: isOpen ? 'open' : 'locked', ...(before ? { stars: before.stars, need: before.need } : {}) };
  });
  return [...made, ...Array.from({ length: TO_COME }, (_, j): Seat => ({ n: chapters.length + j + 1, name: '', state: 'coming' }))];
}
