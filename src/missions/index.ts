/**
 * The missions' data (a video game; OL1): the owner's outer-loop choices (outer.json), and every chapter and mission
 * file under this folder, read in at build time. A chapter's folder holds its `chapter.json` and its missions'
 * `m<n>.json`; the order of play is the chapter's `missions` list.
 *
 * @module
 */
import { signOf, type Chapter, type OuterRules } from '../rules/chapter';
import type { Mission } from '../rules/mission';
import outer from './outer.json';
import trees from './trees.json';
import type { UnitTree } from '../rules/trees';

/** The owner's choices for the outer loop (src/rules/chapter.ts `OuterRules`). */
export const OUTER = outer as OuterRules;

const files = import.meta.glob<{ default: unknown }>('./*/*.json', { eager: true });
const all = Object.entries(files).map(([path, f]) => ({ path, data: f.default }));

/** The unit upgrade trees (trees.json, src/rules/trees.ts). */
export const TREES = (trees as unknown as { trees: UnitTree[] }).trees;

/** The chapters in the order of `OUTER.chapters`. */
export const CHAPTERS: Chapter[] = OUTER.chapters.map(id => {
  const c = all.find(f => f.path === `./${id}/chapter.json`);
  if (!c) throw new Error(`no chapter ${id}`);
  return c.data as Chapter;
});

/** Every chapter file under this folder by its id, those not yet in `OUTER.chapters` too (a chapter being built). */
export const ALL_CHAPTERS: Record<string, Chapter> = Object.fromEntries(all.filter(f => f.path.endsWith('/chapter.json')).map(f => [(f.data as Chapter).id, f.data as Chapter]));

// Every offer's sign worked out once now: an upgrade whose effect has no sign yet stops the game's start and every test
// that reads the missions, instead of reaching a screen with a wrong or borrowed one (src/rules/chapter.ts signOf).
for (const c of Object.values(ALL_CHAPTERS)) for (const o of c.offers) signOf(o);

/** The chapter each mission is in, by the mission's id (from every chapter file). */
export const CHAPTER_OF: Record<string, Chapter> = Object.fromEntries(Object.values(ALL_CHAPTERS).flatMap(c => c.missions.map(id => [id, c])));

/** Every mission by its id. */
export const MISSIONS: Record<string, Mission> = Object.fromEntries(all.filter(f => !f.path.endsWith('/chapter.json')).map(f => [(f.data as Mission).id, f.data as Mission]));
