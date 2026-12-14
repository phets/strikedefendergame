/**
 * The mission briefing's slide laid out (in the strike video game, a 1985 tower defence on a painted sand table; the
 * owner's approved briefing of 2026-12-13, "Approve, build it": round6/brief-final6.png, the art director's spec
 * art-direction/briefing-upgrades/SPEC.md): the framed map on the left (briefMap.ts, painted by briefArt.ts), and the
 * typed account on the right: the date-time group, MISSION n, the name lettered, the three paragraphs (ENEMY, OUR
 * FORCES, STRIKE SUPPORT), a rule, the stars, the record line, and START and BACK lettered (START the keys' default).
 * Pure, in the sheet's millimetres (boardLayout.ts uOfMm, vOfMm).
 *
 * @module
 */
import type { Mission } from '../../rules/mission';
import { takeOf } from '../../rules/frontTake';
import type { FrontSpec } from '../../rules/frontFrame';
import type { MissionTile } from '../../game/outerModel';
import { HANDS, mmV, uOfMm, vOfMm, widthOf, wordAt, writingAt, type Item, type Slide } from './boardLayout';
import { MAP_FRAME, type BriefDef } from './briefMap';
import { briefedHourZ } from '../missionClock';

/** The column, mm on the A4 sheet (the mock-up's brief6_final.py): its left; the date-time group's, MISSION n's and
 * the name's baselines; the paragraphs' first baseline, their line's and paragraph's steps; the rule's right end; the
 * stars' step and size; START and BACK's baseline and the gap between them; the lowest the column may reach. */
const COLUMN = { x: 189, dtg: 11, mission: 19, name: 31, nameStep: 12, first: 42, line: 5.8, para: 2.4, ruleTo: 291, starStep: 8.0, starR: 2.6, choices: 200, gap: 14, lowest: 185 } as const;
/** The most characters a typed paragraph line holds (the mock-up's assertion). */
export const PARA_COLS = 20;
/** How far round the map's frame its picture reaches, mm (a stroke on the neatline is half outside it). */
export const MAP_PAD_MM = 2;

/** What a briefing's slide is laid out from: the mission's id, its number in its chapter, its name, the date-time
 * group, the paragraphs as typed lines, the stars' words and which are earned, and the record line. */
interface BriefModel { id: string; n: number; name: string; dtg: string; paragraphs: readonly (readonly string[])[]; stars: readonly string[]; earned: readonly boolean[]; record: string }

/** The date-time group of a briefing on day `day` of June 1985 at `hourZ` Zulu: "0600Z JUN 14 1985". */
export const dtgOf = (day: number, hourZ: number): string => `${String(((hourZ % 24) + 24) % 24).padStart(2, '0')}00Z JUN ${day} 1985`;

/** The briefing's hour, Zulu: two hours before the battle's (look.hour is local summer time, Zulu + 2 in 1985 West
 * Germany; the push is at the battle's hour, the watch's clock: src/ui/missionClock.ts). */
const briefHourZ = (m: Pick<Mission, 'look'>): number => briefedHourZ(m) - 2;

/** `text` broken at spaces into lines of at most `cols` characters (a word longer than that on a line of its own). */
export function wrap(text: string, cols: number = PARA_COLS): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + w.length > cols) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out;
}

/** A star's words (the spec's 3): the win's line first, from the rules where they name the objective (a bridge to take
 * and hold, src/rules/frontTake.ts: ULSTER's), else the briefing's (`win`); then each condition by its kind. */
export function starWordsOf(m: Mission, win: string | undefined): string[] {
  const depot = m.front?.sources?.find(s => s.box)?.id ?? 'A', take = m.front ? takeOf(m.front as unknown as FrontSpec) : null;
  return [take ? 'TAKE THE BRIDGE' : win ?? 'WIN', ...(m.stars ?? []).map(c => {
    switch (c.is) {
      case 'thrift': return c.x === 0 ? 'SPEND NOTHING' : `SPEND AT MOST $${c.x}`;
      case 'flatten': return `FLATTEN DEPOT ${depot}`;
      case 'within': return `WIN INSIDE ${c.t % 60 ? `${Math.floor(c.t / 60)}:${String(c.t % 60).padStart(2, '0')}` : c.t / 60} MIN`;
      case 'cleanHands': return 'NO HITS ON OUR TANKS';
      case 'noLoss': return `LOSE AT MOST ${c.n}`;
      case 'spareTown': return 'SPARE THE TOWN';
      case 'aaQuick': return `AIR DEFENCE DOWN IN ${c.t} S`;
      case 'multiKill': return `${c.n} CALLS OF ${c.k} OR MORE`;
      case 'keepOut': return c.n === 0 ? 'NONE INTO THE TOWN' : `AT MOST ${c.n} INTO THE TOWN`;
      case 'hold': return `HOLD ${c.x} %`;
      default: return c.is.toUpperCase();
    }
  })];
}

/** The record line (the owner, 2026-12-13): "WON, n STARS, BEST mm:ss" (the fastest win as the stopwatch shows it;
 * none kept: no BEST), "LOST" (played, never won), or "NOT YET FOUGHT". */
export function recordOf(played: MissionTile['played'], stars: readonly boolean[]): string {
  if (!played) return 'NOT YET FOUGHT';
  if (!played.won) return 'LOST';
  const n = stars.filter(Boolean).length, best = played.bestS === null ? '' : (() => { const t = Math.max(0, Math.round(played.bestS)); return `, BEST ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; })();
  return `WON, ${n} STAR${n === 1 ? '' : 'S'}${best}`;
}

/** The briefing's model for mission `m` (briefs.json's `def`), its tile `tile` on the chapter's model (its number, its
 * stars earned, its record). */
export function briefModelOf(m: Mission, def: Pick<BriefDef, 'day' | 'win' | 'paragraphs'>, tile: Pick<MissionTile, 'n' | 'stars' | 'played'>): BriefModel {
  const stars = starWordsOf(m, def.win);
  return { id: m.id, n: tile.n, name: (m.name ?? `MISSION ${tile.n}`).toUpperCase(), dtg: dtgOf(def.day, briefHourZ(m)), paragraphs: def.paragraphs, stars, earned: stars.map((_, k) => !!tile.stars[k]), record: recordOf(tile.played, tile.stars) };
}

/** The briefing's slide for `b`: the map's picture in its frame, and the column (the mock-up's layout); START and BACK
 * the words to press, START the keys' default (last). */
export function briefSlide(b: BriefModel): Slide {
  const C = COLUMN, items: Item[] = [];
  items.push({ kind: 'map', key: b.id, u0: uOfMm(MAP_FRAME.x0 - MAP_PAD_MM), v0: vOfMm(MAP_FRAME.y0 - MAP_PAD_MM), u1: uOfMm(MAP_FRAME.x1 + MAP_PAD_MM), v1: vOfMm(MAP_FRAME.y1 + MAP_PAD_MM) });
  items.push(writingAt(b.dtg, 'typed', C.x, C.dtg), writingAt(`MISSION ${b.n}`, 'typed', C.x, C.mission));
  // (A name wider than the column is lettered on two lines, broken at a space (nothing is shrunk to fit), the column
  // below it one line lower: SOUTH BRIDGE, EAST QUARTER.)
  const names = nameLinesOf(b.name);
  names.forEach((l, k) => items.push(writingAt(l, 'lettered', C.x, C.name + k * C.nameStep)));
  let y = C.first + (names.length - 1) * C.nameStep;
  for (const para of b.paragraphs) {
    for (const line of para) { items.push(writingAt(line, 'typed', C.x, y)); y += C.line; }
    y += C.para;
  }
  y += 1;
  items.push({ kind: 'rule', u0: uOfMm(C.x), v0: vOfMm(y - 4), u1: uOfMm(C.ruleTo), v1: vOfMm(y - 4), ink: 'black' });
  y += 5;
  b.stars.forEach((s, k) => {
    items.push({ kind: 'star', u: uOfMm(C.x + C.starR), v: vOfMm(y - 2.1), size: mmV(C.starR * 2), isFilled: !!b.earned[k], ink: 'black' });
    items.push(writingAt(s, 'typed', C.x + 3 * HANDS.typed.pitchMm, y));
    y += C.starStep;
  });
  items.push(writingAt(b.record, 'typed', C.x, y + 3));
  items.push(wordAt('start', 'START', 'lettered', C.x, C.choices), wordAt('back', 'BACK', 'lettered', C.x + widthOf('START', 'lettered') / mmU1() + C.gap, C.choices));
  return { items, controls: ['back', 'start'] };
}

/** A name's lines: one where it fits the column (its left to the rule's end), else two, broken at the space that
 * leaves the longer line shortest. */
export function nameLinesOf(name: string): string[] {
  const room = COLUMN.ruleTo - COLUMN.x, wide = (t: string) => widthOf(t, 'lettered') / mmU1();
  if (wide(name) <= room || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best: string[] = [name], worst = Infinity;
  for (let k = 1; k < words.length; k++) { const l = [words.slice(0, k).join(' '), words.slice(k).join(' ')], w = Math.max(...l.map(wide)); if (w < worst) { worst = w; best = l; } }
  return best;
}

/** The lowest baseline of the column's writing on `s` (mm; the test holds it above COLUMN.lowest, the choices aside). */
export function columnFootMm(s: Slide): number {
  let v = 0;
  for (const it of s.items) if (it.kind === 'text' && it.u >= uOfMm(COLUMN.x) - 1e-6) v = Math.max(v, it.v);
  return (v - vOfMm(0)) / mmV(1) + HANDS.typed.capMm / 2;
}

/** The lowest the column's writing may reach, mm. */
export const COLUMN_LOWEST_MM = COLUMN.lowest;

/** One millimetre of the sheet in u (the layout's widths are in u). */
const mmU1 = () => uOfMm(1) - uOfMm(0);
