/**
 * What the outer loop's screens show (a video game; OL7's data model, as src/game/hudModel.ts is the HUD's): the
 * chapter (its missions in order, each open or dark with its three star pips; the stars toward the next chapter; the
 * currency; the offers with their prices) and a mission's result (the win, each condition's figure against its
 * target, the stars earned, the pay). Pure: the screens only draw it (src/ui/outer/outerScreens.ts, dressed later by
 * the UI). No words: ids, glyph keys and numbers.
 *
 * @module
 */
import { starsEarned, type Chapter, type OuterRules } from '../rules/chapter';
import type { Mission } from '../rules/mission';
import { chapterStars, isChapterOpen, isMissionOpen, payOf, type Played, type Progress } from '../rules/progress';
import { figureOf, isMet, targetOf, type Condition } from '../rules/stars';
import type { Tally } from '../rules/tally';
import { treeStateOf, treeViewOf, type TreeView, type UnitTree } from '../rules/trees';
import { liveStars, plannedStars, type StarView } from './starView';

/** A mission's tile on the chapter screen: its number in the chapter (from 1), whether it can be played, its star
 * pips (the win first), whether it is the next one to play, its short name (its file's, else its number), its pin's place on the chapter's map (`pinOf`), and its own place on
 * the ground (`entryOf`; none when its file has no entry); and its stars as words and figures (`starViews`,
 * src/game/starView.ts: each one's name and target, those got met); once played, whether it was ever won and its fastest
 * win, s (`played`: the briefing's record line).  */
export interface MissionTile { id: string; n: number; name: string; isOpen: boolean; stars: boolean[]; starViews: StarView[]; isNext: boolean; pin: [number, number]; entry: [number, number] | null; played?: { won: boolean; bestS: number | null } }

/** A mission's own place on the ground (m, the area's frame): the entry it adds to those of the mission before it in
 * the chapter (its first new one), else its last. A map of the real place puts the mission there. */
function entryOf(m: Pick<Mission, 'entries'> | undefined, before: Pick<Mission, 'entries'> | undefined): [number, number] | null {
  const names = Object.keys(m?.entries ?? {}), known = Object.keys(before?.entries ?? {});
  const name = names.find(n => !known.includes(n)) ?? names[names.length - 1];
  return name ? m!.entries[name]! : null;
}

/** What a mission's file may add for the chapter screen: its pin's place on the chapter's map, as shares of the
 * map's width and height from its top left corner (the picture only: no rule reads it). */
interface Pinned { pin?: [number, number] }

/** Where a mission's pin goes when its file gives no place: a road across the map, by its turn in the chapter. */
const PINS: readonly [number, number][] = [[0.09, 0.6], [0.31, 0.33], [0.53, 0.6], [0.73, 0.22]];

/** The pin's place of the chapter's mission `j` (from 0): its file's `pin`, held on the map, else its turn's. */
export function pinOf(m: Pinned | undefined, j: number): [number, number] {
  const [x, y] = m?.pin ?? PINS[j % PINS.length]!;
  return [Math.min(0.96, Math.max(0.04, x)), Math.min(0.86, Math.max(0.06, y))];
}

/** A stand on the chapter screen: its unit type's id, its kind (`start`: a type the chapter starts with, else the
 * shop's `aircraft` or `battery`), its price, whether it is had and whether it can be bought now. */
export interface OfferTile { id: string; kind: string; price: number; isHad: boolean; canBuy: boolean; asset?: string }

/** The chapter screen. */
export interface ChapterModel {
  id: string; currency: number; missions: MissionTile[]; offers: OfferTile[];
  /** The chapter's name as written (its file's `name`, else its id in capitals). */
  name: string;
  /** The chapter's year (its file's; none when it gives none). */
  year: number | null;
  /** The stars that open the next chapter (the owner's choice `nextChapterStars`), whether or not there is one. */
  gate: number;
  /** The stars got in this chapter, and all it has to give (every mission's pips). */
  stars: number; slots: number;
  /** The stars got in this chapter, those the next one needs, whether it is open, and its name (none: no next chapter). */
  next: { stars: number; need: number; isOpen: boolean; name: string } | null;
  /** Every unit type's upgrade tree as the screen reads it (src/rules/trees.ts treeViewOf), with the currency now. */
  trees: TreeView[];
}

/** The chapter screen of chapter `k`, with the unit upgrade trees `trees` (none: no tree board). A mission has a pip
 * for its win and one for each condition its file has now (one or two): a save made when it had more shows no more. */
export function chapterModel(g: Progress, r: OuterRules, chapters: readonly Chapter[], missions: Record<string, Mission & Pinned>, k: number, trees: readonly UnitTree[] = []): ChapterModel {
  const c = chapters[k]!, pips = (id: string) => (missions[id] ? [false, ...missions[id].stars.map(() => false)].map((_, j) => !!g.missions[id]?.stars[j]) : g.missions[id]?.stars ?? []);
  const tiles = c.missions.map((id, j) => ({ id, n: j + 1, name: missions[id]?.name ?? String(j + 1), isOpen: isMissionOpen(g, r, c, j), stars: pips(id), starViews: missions[id] ? plannedStars(missions[id], g.missions[id]?.stars) : [], isNext: false, pin: pinOf(missions[id], j), entry: entryOf(missions[id], missions[c.missions[j - 1] ?? '']), ...(g.missions[id] ? { played: { won: g.missions[id]!.won, bestS: g.missions[id]!.bestS ?? null } } : {}) }));
  const next = tiles.find(t => t.isOpen && !g.missions[t.id]?.won) ?? tiles.filter(t => t.isOpen).pop();
  if (next) next.isNext = true;
  // (The table's stands, the same on every chapter's: the game's roster, the types a new game starts with, then those
  // it sells (the owner, 2026-11-30: one stand per type, where each is bought and upgraded, on all tables); each owned
  // once the progress has it.)
  const offers = [...r.roster.start.map(id => ({ id, kind: 'start', price: 0 })), ...r.roster.offers].map(o => ({ id: o.id, kind: o.kind, price: o.price, isHad: g.unlocked.includes(o.id), canBuy: !g.unlocked.includes(o.id) && g.currency >= o.price }));
  const following = chapters[k + 1], after = following ? { stars: chapterStars(g, c), need: r.nextChapterStars, isOpen: isChapterOpen(g, r, chapters, k + 1), name: following.name ?? following.id.toUpperCase() } : null;
  return { id: c.id, name: c.name ?? c.id.toUpperCase(), year: c.year ?? null, gate: r.nextChapterStars, currency: g.currency, missions: tiles, offers, stars: tiles.reduce((n, t) => n + t.stars.filter(Boolean).length, 0), slots: tiles.reduce((n, t) => n + t.stars.length, 0), next: after, trees: trees.map(t => treeViewOf(t, treeStateOf(g, t), g.currency)) };
}

/** A condition on the result screen: its id (the glyph's key), its figure, its target, whether it was met, and
 * whether it earned its star (met on a win; src/rules/chapter.ts `starsEarned`). */
interface ConditionLine { is: Condition['is']; figure: number; target: number; isMet: boolean; isStar: boolean }

/** The result screen: the chapter's id, the mission's number in it (from 1), its short name and how long it lasted
 * (game time, s), won or lost, each condition, the
 * stars earned this run (the win first) and as words and figures (`starViews`: each one's name, target, figure and
 * whether it was met), the pay, the currency after it, and the next mission's id when there is one open. */
export interface ResultModel { chapter: string; n: number; name: string; time: number; won: boolean; conditions: ConditionLine[]; stars: boolean[]; starViews: StarView[]; pay: number; currency: number; next: string | null }

/** The result of mission `m` (of chapter `c`) as played: `t` its tally at the end, `p` the play, `before` the
 * progress before it was recorded and `after` the progress after. */
export function resultModel(r: OuterRules, c: Chapter, m: Mission, t: Tally, p: Played, before: Progress, after: Progress): ResultModel {
  const lines = m.stars.map(q => ({ is: q.is, figure: Math.round(figureOf(t, q)), target: targetOf(q), isMet: isMet(t, q) }));
  const stars = starsEarned(r, p.won, lines.map(q => q.isMet)), skip = stars.length - lines.length;
  const conditions = lines.map((q, j) => ({ ...q, isStar: !!stars[skip + j] }));
  const k = c.missions.indexOf(m.id), next = c.missions[k + 1];
  return { chapter: c.id, n: k + 1, name: m.name ?? String(k + 1), time: Math.round(p.time ?? 0), won: p.won, conditions, stars, starViews: liveStars(m, t, p.beaten ?? (p.won ? m.waves.list.length : 0), p.won ? 'won' : 'lost'), pay: payOf(r, c, before.missions[m.id], p, m.pay),
    currency: after.currency, next: next && isMissionOpen(after, r, c, k + 1) ? next : null };
}

/** Which screen the page shows, for whoever follows it (the sound: the menu's theme, the win's and the loss's
 * moments): the chapter, a mission being played, or a mission's result (won or lost, its stars). */
export type Screen = { is: 'chapter' } | { is: 'mission'; id: string } | { is: 'result'; id: string; won: boolean; stars: boolean[] };

/** The screen now (none before the outer loop has chosen one) and those who follow it. */
let screenNow: Screen | null = null;
const followers: ((s: Screen) => void)[] = [];

/** Follows the screen: `fn` is called at once with the screen now, if there is one, then at each change. Returns
 * how to stop following. A page loads again between missions, so the follower is set up again with it. */
export function onScreen(fn: (s: Screen) => void): () => void {
  followers.push(fn);
  if (screenNow) fn(screenNow);
  return () => { const k = followers.indexOf(fn); if (k >= 0) followers.splice(k, 1); };
}

/** The screen changed to `s` (src/game/outerLoop.ts): every follower told. */
export function showScreen(s: Screen): void {
  screenNow = s;
  for (const fn of [...followers]) fn(s);
}
