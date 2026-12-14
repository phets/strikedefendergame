/**
 * The player's progress between missions (a video game's rules; OL1): the currency, the types unlocked, and for each
 * mission played whether it was won, its stars and its best kills. A star once got stays got. What a result pays, which
 * missions and chapters are open, and buying an offer follow the owner's choices (src/rules/chapter.ts `OuterRules`).
 * Pure: every function returns a new progress; the save itself is src/game/save.ts.
 *
 * @module
 */
import type { Chapter, OuterRules, Roster } from './chapter';
import type { TreeState } from './trees';

/** The save's format version; a save of another is not read. */
const PROGRESS_VERSION = 1;

/** A mission played: won at least once, each star got, the most kill money earned in one play, and its fastest win
 * (`bestS`: the battle's clock as the stopwatch shows it, s; absent until a win records one, and in a save from before
 * it was kept: the briefing's record line, src/ui/board/briefLayout.ts). */
interface MissionRecord { won: boolean; stars: boolean[]; bestKills: number; bestS?: number }

/** The progress: and, by unit type, what the player has of its upgrade tree (src/rules/trees.ts; absent in a save
 * from before the trees: nothing bought). */
export interface Progress { version: typeof PROGRESS_VERSION; currency: number; unlocked: string[]; missions: Record<string, MissionRecord>; trees?: Record<string, TreeState> }

/** A mission's play as the outer loop takes it: won, its stars (src/rules/chapter.ts `starsEarned`), the kill money
 * earned, the kill money left unspent at the end, how long it lasted (game time, s), and the waves beaten. */
export interface Played { won: boolean; stars: boolean[]; kills: number; unspent: number; time?: number; beaten?: number }

/** A new game: no currency, `start` unlocked (the first chapter's types), nothing played. */
export const newProgress = (start: readonly string[]): Progress => ({ version: PROGRESS_VERSION, currency: 0, unlocked: [...start], missions: {} });

/** What a mission pays for a win and for each star, when its file sets it (src/rules/mission.ts `Mission.pay`). */
interface MissionPay { win: number; star: number }

/** What a play of a mission pays (choice 4), against its record before. `everyRun`: a win pays every time, replays
 * too, its win and each star got (the mission's own amounts, `own`, or the chapter's); `A`: a first win's pay and each
 * first star's; `AB`: and a share of the kills above the mission's best; `C`: a share of the kill money left unspent. */
export function payOf(r: OuterRules, c: Chapter, before: MissionRecord | undefined, p: Played, own?: MissionPay): number {
  if (r.pay === 'everyRun') return p.won ? (own ?? c.pay).win + p.stars.filter(Boolean).length * (own ?? c.pay).star : 0;
  if (r.pay === 'C') return Math.round(c.pay.unspentShare * p.unspent);
  const firstWin = p.won && !before?.won ? c.pay.win : 0;
  const newStars = p.stars.filter((got, k) => got && !before?.stars[k]).length * c.pay.star;
  const better = r.pay === 'AB' ? Math.round(c.pay.killShare * Math.max(0, p.kills - (before?.bestKills ?? 0))) : 0;
  return firstWin + newStars + better;
}

/** The progress after a play of mission `id` of chapter `c`: paid (payOf, the mission's own amounts `own` if it has
 * them), its record kept with every star got. */
export function recordPlay(g: Progress, r: OuterRules, c: Chapter, id: string, p: Played, own?: MissionPay): Progress {
  const before = g.missions[id];
  const record: MissionRecord = { won: p.won || !!before?.won, stars: p.stars.map((got, k) => got || !!before?.stars[k]), bestKills: Math.max(p.kills, before?.bestKills ?? 0) };
  // (The fastest win kept: a win faster than the one kept, or the first; a loss changes nothing.)
  const bestS = p.won && p.time !== undefined ? Math.min(p.time, before?.bestS ?? Infinity) : before?.bestS;
  if (bestS !== undefined) record.bestS = bestS;
  return { ...g, currency: g.currency + payOf(r, c, before, p, own), missions: { ...g.missions, [id]: record } };
}

/** The stars got in chapter `c`. */
export const chapterStars = (g: Progress, c: Chapter): number => c.missions.reduce((n, id) => n + (g.missions[id]?.stars.filter(Boolean).length ?? 0), 0);

/** Whether chapter `chapters[k]` is open (choice 3): the first always, each next once the one before has
 * `nextChapterStars` stars. */
export const isChapterOpen = (g: Progress, r: OuterRules, chapters: readonly Chapter[], k: number): boolean =>
  k === 0 || (!!chapters[k - 1] && isChapterOpen(g, r, chapters, k - 1) && chapterStars(g, chapters[k - 1]!) >= r.nextChapterStars);

/** The chapter the player is at: the newest open one (its index in `chapters`; the first when none is). */
export function chapterAt(g: Progress, r: OuterRules, chapters: readonly Chapter[]): number {
  let k = 0;
  while (k + 1 < chapters.length && isChapterOpen(g, r, chapters, k + 1)) k++;
  return k;
}

/** Whether the mission at place `k` in its chapter is open (choice 6; its chapter open): all of them, or the first
 * and each after a won one. */
export const isMissionOpen = (g: Progress, r: OuterRules, c: Chapter, k: number): boolean =>
  r.order === 'allOpen' || k === 0 || !!g.missions[c.missions[k - 1] ?? '']?.won;

/** The progress after buying offer `id` of the game's roster `r`: unchanged when it is not offered, already had, or
 * dearer than the currency. */
export function buyOffer(g: Progress, r: Roster, id: string): Progress {
  const o = r.offers.find(q => q.id === id);
  if (!o || g.unlocked.includes(id) || g.currency < o.price) return g;
  return { ...g, currency: g.currency - o.price, unlocked: [...g.unlocked, id] };
}

/** A progress read back from its save's text, or undefined when it does not parse or is of another version. */
export function parseProgress(text: string | null): Progress | undefined {
  if (!text) return undefined;
  try {
    const p = JSON.parse(text) as Partial<Progress>;
    if (p.version !== PROGRESS_VERSION || typeof p.currency !== 'number' || !Array.isArray(p.unlocked) || typeof p.missions !== 'object' || !p.missions) return undefined;
    return p as Progress;
  } catch {
    return undefined;
  }
}
