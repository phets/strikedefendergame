/**
 * The missions' data (a video game; OL1): the owner's outer-loop choices (outer.json), and every chapter and mission
 * file under this folder, read in at build time. A chapter's folder holds its `chapter.json` and its missions'
 * `m<n>.json`; the order of play is the chapter's `missions` list.
 *
 * @module
 */
import type { Chapter, OuterRules } from '../rules/chapter';
import type { Mission } from '../rules/mission';
import { loadChapter, loadMission, loadOuter, loadTrees } from '../rules/dataFiles';
import outer from './outer.json';
import trees from './trees.json';
import type { UnitTree } from '../rules/trees';

/** The owner's choices for the outer loop (src/rules/chapter.ts `OuterRules`). */
export const OUTER: OuterRules = loadOuter(outer);

const files = import.meta.glob<{ default: unknown }>('./*/*.json', { eager: true });
// Each file checked as it is read (src/rules/dataFiles.ts): a typo fails at load, naming the file and the field.
const isChapter = (path: string): boolean => path.endsWith('/chapter.json');
const chapterFiles = Object.entries(files).filter(([path]) => isChapter(path)).map(([path, f]) => ({ path, data: loadChapter(f.default, `src/missions/${path.slice(2)}`) }));
const missionFiles = Object.entries(files).filter(([path]) => !isChapter(path)).map(([path, f]) => loadMission(f.default, `src/missions/${path.slice(2)}`));

/** The unit upgrade trees (trees.json, src/rules/trees.ts). */
export const TREES: UnitTree[] = loadTrees(trees);

/** The chapters in the order of `OUTER.chapters`. */
export const CHAPTERS: Chapter[] = OUTER.chapters.map(id => {
  const c = chapterFiles.find(f => f.path === `./${id}/chapter.json`);
  if (!c) throw new Error(`no chapter ${id}`);
  return c.data;
});

/** Every chapter file under this folder by its id, those not yet in `OUTER.chapters` too (a chapter being built). */
export const ALL_CHAPTERS: Record<string, Chapter> = Object.fromEntries(chapterFiles.map(f => [f.data.id, f.data]));

/** The chapter each mission is in, by the mission's id (from every chapter file). */
export const CHAPTER_OF: Record<string, Chapter> = Object.fromEntries(Object.values(ALL_CHAPTERS).flatMap(c => c.missions.map(id => [id, c])));

/** Every mission by its id. */
export const MISSIONS: Record<string, Mission> = Object.fromEntries(missionFiles.map(m => [m.id, m]));
