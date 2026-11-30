/**
 * The chapters and the outer loop's choices (a video game's rules; OL1): a chapter (src/missions/<chapter>/chapter.json)
 * is a patch of ground with its missions in order, what it offers for the currency and what it pays; the owner's nine
 * choices of the outer loop are one file of values (src/missions/outer.json, `OuterRules`), each read by one small
 * function here or in src/rules/mission.ts, so an answer of his is one value changed. Pure.
 *
 * @module
 */

/** The owner's choices for the outer loop (the questions of outer-loop-scope.md section 6), one value each:
 *
 * 1. `stars`: `each` (each of three conditions met on a win is a star), `winIsFirst` (the win is star 1, two
 *    conditions), `ladder` (the three in order: a star only with every one before it);
 * 2. `lostWhen`: with several positions, the mission is lost when `any` falls, `all` fall, or the `main` (the first);
 * 3. `nextChapterStars`: the stars of a chapter that open the next;
 * 4. `pay`: `everyRun` (the owner's: every run won pays, replays too, its mission's `pay.win` and `pay.star` for each
 *    star; missions can be farmed, and a mission's third star may be balanced against a node of the units' trees, its
 *    `thirdStarNeeds`, priced at a couple of runs' pay), or as first scoped: `A` (fixed pay for a first win and each first star), `AB`
 *    (and a share of the kills above the mission's best), `C` (a share of the kill money left unspent);
 * 5. `abilities`: once unlocked, a big strike or a protection is a `shop` item, a number of free `uses`, or carried in
 *    a flight `slot` (no ability exists yet: no rule reads it);
 * 6. `order`: a chapter's missions open `inTurn` (each after the one before is won) or `allOpen`;
 * 7. `slots`: the flight slots are the table's `everywhere`, set `perMission` (its file's `fleet.slots`), or grow
 *    `byChapter` (`slotsByChapter`, one figure a chapter);
 * 8. `friendlyStar`: an eighth condition in the pool, "our ground units never hit by our strikes" (not counted yet);
 * 9. `chapters`: the chapters in order, by their folder's name. */
export interface OuterRules {
  stars: 'each' | 'winIsFirst' | 'ladder';
  lostWhen: 'any' | 'all' | 'main';
  nextChapterStars: number;
  pay: 'everyRun' | 'A' | 'AB' | 'C';
  abilities: 'shop' | 'uses' | 'slot';
  order: 'inTurn' | 'allOpen';
  slots: 'everywhere' | 'perMission' | 'byChapter';
  slotsByChapter?: number[];
  friendlyStar: boolean;
  chapters: string[];
}

/** Something a chapter offers for the currency: an aircraft or battery type (by its row's id in src/balance.json
 * `assets`; the only offers in the chapters' files since the owner's ruling of 2026-11-30, "Upgrades ONLY UPGRADE
 * VEHICLES": the upgrades are the units' trees, src/rules/trees.ts), or (kept until the screens drop it) an upgrade between missions (its own id, the asset row it changes and the figures it sets there by
 * their path, src/rules/upgrade.ts, or another of an asset on the flight line from every mission's start, `adds`), and
 * its price. An upgrade's sign on the screens comes from what it does (`signOf`), never from a name in the file. */
export interface Offer { id: string; kind: 'aircraft' | 'battery' | 'upgrade'; price: number; asset?: string; set?: Record<string, number>; adds?: string;
  /** Stands added to the shelf (an upgrade of the shelf, not of an asset; src/rules/upgrade.ts standsWith). */
  stands?: number }

/** The most stands the shelf can have, however many stand upgrades are bought (the shelf's room on the screen). */
export const STANDS_MOST = 8;

/** The sign (a pictogram's name, src/ui/glyphs) of each figure an upgrade can set, by its path in the asset's row:
 * one more pass of the weapon, a denser pattern, a tougher airframe, a quicker turnaround. */
export const SIGN_OF_PATH: Readonly<Record<string, string>> = { 'weapon.rounds': 'rounds', 'weapon.pattern.count': 'dense', 'pass.hp': 'armour', rearm: 'rearm' };

/** The sign of an upgrade on the screens, from what it does: `aircraft` for another of an asset (`adds`), else the
 * sign of the figure it sets (SIGN_OF_PATH). Undefined for an offer that is not an upgrade. Throws on an effect with no
 * sign yet, or one setting figures of different signs, so an offer moved or changed in a chapter's file never shows a
 * wrong or borrowed sign. */
export function signOf(o: Offer): string | undefined {
  if (o.kind !== 'upgrade') return undefined;
  if (o.adds) return 'aircraft';
  if (o.stands) return 'stand';
  const paths = Object.keys(o.set ?? {}), signs = new Set(paths.map(path => SIGN_OF_PATH[path]));
  if (!paths.length || signs.has(undefined) || signs.size !== 1) throw new Error(`offer ${o.id}: no single sign for what it sets (${paths.join(', ') || 'nothing'}); give each path one in SIGN_OF_PATH, src/rules/chapter.ts`);
  return [...signs][0]!;
}

/** A chapter's file: its area and patch, its year (for the screens), the types a new game starts with (`start`, the first chapter's), its
 * missions in order (by id), its offers, and its pay: for a first win, for
 * each first star (or every run's, `everyRun`, unless the mission sets its own), the share of the kills above a
 * mission's best (`AB`), the share of the kill money unspent (`C`). */
export interface Chapter {
  id: string;
  /** The chapter's name as the screens write it, in capitals ("LÜBECK BAY"); its id in capitals when absent. */
  name?: string;
  area: string; patch: string; year?: number; start?: string[]; missions: string[]; offers: Offer[];
  pay: { win: number; star: number; killShare: number; unspentShare: number };
}

/** The stars of a mission played (choice 1): `met` is whether each of its conditions was met (src/rules/stars.ts
 * `starsOf`). Nothing for a mission lost. */
export function starsEarned(r: OuterRules, won: boolean, met: readonly boolean[]): boolean[] {
  if (r.stars === 'winIsFirst') return won ? [true, ...met] : [false, ...met.map(() => false)];
  if (!won) return met.map(() => false);
  if (r.stars === 'ladder') return met.map((_, k) => met.slice(0, k + 1).every(Boolean));
  return [...met];
}

/** Whether a mission with several positions is lost (choice 2), from each position's hold left, the main one first. */
export function isFallen(r: OuterRules, holds: readonly number[]): boolean {
  if (r.lostWhen === 'all') return holds.every(h => h <= 0);
  if (r.lostWhen === 'main') return (holds[0] ?? 0) <= 0;
  return holds.some(h => h <= 0);
}

/** The flight slots of a mission (choice 7): the table's, its file's, or its chapter's (index `chapter`). */
export function slotsOf(r: OuterRules, table: number, chapter: number, mission?: number): number {
  if (r.slots === 'perMission') return mission ?? table;
  if (r.slots === 'byChapter') return r.slotsByChapter?.[chapter] ?? table;
  return table;
}
