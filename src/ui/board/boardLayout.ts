/**
 * The whiteboard's slides laid out (in the strike video game; the owner's design of 2026-12-12, a draft behind
 * `?panels=whiteboard`: "I want a whiteboard to slide in over the map/case and the data to be displayed by being drawn
 * on an acetate slide that is projected onto the whiteboard"). Pure: what each panel's slide carries and where, the
 * drawn word a press lands on, and a scale's tick dragged to its value. Painting is boardArt.ts's, the board's 3D and
 * its light whiteboard.ts's.
 *
 * The slide's frame: `u` across (0 left, 1 right), `v` down (0 top, 1 bottom), the picture laid inside the A4 sheet
 * (A4); the sheets are laid out in the sheet's millimetres (the art director's mock-ups, 2026-12-13) and put in u v.
 *
 * - **A choice is a drawn word you click** (the owner's answer 1: "Click the drawn words"): again, map, go on, mute's
 *   off and on, the presets, the graphics' on/off settings and stats. A setting that is on is underlined (the owner,
 *   2026-12-13: "Try underlining the selection instead" of the hand-drawn rings).
 * - **A value on a scale is a tick you drag** (his answer 2: "Drag a mark on a scale"): a ruled line, the tick on it,
 *   the figure beside it; the volume, the resolution, the fire lights and the trees.
 * - **One black felt tip at one width** for every mark on a sheet (the lead, 2026-12-13): no blue, no red.
 * - **Two hands, two sizes, no third:** `HANDS`, lettered and typed.
 *
 * @module
 */
import { SETTINGS, type Setting } from '../../render/core/graphicsSettings';
import type { Rung } from '../../render/core/quality';
import { handPushAt, NO_HAND_ERROR, type HandError } from './handPush';

/** The two hands a sheet is written in, and no third (the owner, 2026-12-13: "Throughout all the menus, briefing,
 * debriefings, upgrade screens that happen on the projection on the wall, I want Only two font sizes"; his pick "Leroy
 * plus typed", as a 1985 sheet was made: titles lettered on a Leroy template, the rest typed):
 *
 * - **lettered:** Leroy Lettering (Routed Gothic, Darren Embry, OFL 1.1, subset and renamed: src/ui/fonts/
 *   leroy-lettering.woff), capitals only, 8.9 mm capitals on the A4 sheet (a Leroy 350 template), letters spaced wide
 *   and a clear word space. One title a sheet, the mission's or chapter's name, the result's line, the choices pressed
 *   (MAP, AGAIN, NEXT, START and BACK on a briefing, the chapters on the map menu).
 * - **typed:** Special Elite (Astigmatic, Apache 2.0, src/ui/fonts/special-elite.woff; the owner's typewriter face of
 *   2026-12-12, with its slashed zero), 4.2 mm capitals, set on a fixed pitch (a large typewriter element). Everything
 *   else: the head line, labels, values, a scale's figures, the graphics' settings.
 *
 * Nothing is shrunk to fit: a line that would not fit is laid out again. Each hand: its CSS family, its capitals' height
 * (mm on the sheet) and their share of the face's size; typed: its pitch (mm a character) and its slashed zero;
 * lettered: each character's advance (a share of the face's size, the face's own: the layout and the painting agree),
 * the space between letters and between words (mm). */
export const HANDS = {
  lettered: { family: '"Leroy Lettering", sans-serif', capMm: 8.9, capOfSize: 736 / 1024, trackMm: 1.22, wordMm: 4.0 },
  typed: { family: '"Special Elite", "Courier New", monospace', capMm: 4.2, capOfSize: 0.69, pitchMm: 4.4, slashedZero: true },
} as const;

/** Which of the two hands a writing is in. */
export type Hand = keyof typeof HANDS;

/** The lettered face's advances (of 1024 a size), by character; any other its .notdef's. */
const LETTERED_ADVANCE: Readonly<Record<string, number>> = Object.fromEntries(Object.entries({
  ATVÄ: 688, BDE: 696, C: 684, F: 664, GKS023456789: 672, HUÜ: 712, I: 336, J: 544, LY: 656, M: 830, N: 720, OQÖ: 736, P: 680, R: 704, W: 872,
  XZ: 632, '1': 352, ' !.:': 288, '&': 784, "'": 224, '()': 344, '+?': 640, ',;': 296, '-': 416, '/': 576,
}).flatMap(([chars, adv]) => [...chars].map(ch => [ch, adv])));

/** The A4 sheet on the screen's slide (the owner, 2026-12-13: "acetate sheets are A4 rectangles"), drawn by the
 * board's shader (boardArt.ts SHEET): its half extents across and down as shares of the slide's half (|2u-1|, |2v-1|),
 * A4 landscape (1.414 to 1 on the 4 by 3 slide) and as large as keeps its square corners inside the light's cut ones
 * (whiteboard.ts LIGHT.cut: the pool is inside |2u-1| + |2v-1| < 1.86, its soft edge from 1.84; the corners at 1.76);
 * and how much the slide's picture (what this module lays out, in its own u v) is drawn smaller about the middle, so
 * it lies inside the sheet. */
const A4_HALF_U = 1.76 / (1 + 4 / (3 * Math.SQRT2));
export const A4 = { halfU: A4_HALF_U, halfV: (A4_HALF_U * 4) / (3 * Math.SQRT2), content: 0.92, wMm: 297, hMm: 210 } as const;

/** One millimetre of the A4 sheet in the picture's u (across) and v (down). */
const MM_U = A4.halfU / A4.content / A4.wMm, MM_V = A4.halfV / A4.content / A4.hMm;
/** The picture's u and v of the sheet's point `x` mm from its left edge, `y` mm from its top. */
export const uOfMm = (x: number): number => 0.5 + (x - A4.wMm / 2) * MM_U;
export const vOfMm = (y: number): number => 0.5 + (y - A4.hMm / 2) * MM_V;
/** `mm` millimetres of the sheet as a share of the picture's height (sizes are). */
export const mmV = (mm: number): number => mm * MM_V;

/** A hand's capitals' height, a share of the picture's height. */
export const capOf = (hand: Hand): number => mmV(HANDS[hand].capMm);

/** Each character's left edge in a writing `text` in `hand`, u from the writing's start, and the writing's width (u)
 * after them: typed, the characters at the pitch; lettered, each one's advance and the space after it (a word's after a
 * space), none after the last. */
export function lettersAt(text: string, hand: Hand): { at: number[]; w: number } {
  const chars = [...text.toUpperCase()], at: number[] = [];
  if (hand === 'typed') { chars.forEach((_, k) => at.push(k * HANDS.typed.pitchMm * MM_U)); return { at, w: chars.length * HANDS.typed.pitchMm * MM_U }; }
  const L = HANDS.lettered, size = L.capMm / L.capOfSize;
  let mm = 0;
  chars.forEach((ch, k) => { at.push(mm * MM_U); mm += ((LETTERED_ADVANCE[ch] ?? 374) / 1024) * size + (k === chars.length - 1 ? 0 : ch === ' ' ? L.wordMm : L.trackMm); });
  return { at, w: mm * MM_U };
}

/** A writing's width (u) in `hand` (lettersAt). */
export const widthOf = (text: string, hand: Hand): number => lettersAt(text, hand).w;

/** Where a word's chosen line (its underline) lies under its baseline, mm: the typed's close under, the lettered's a
 * little further. */
export const UNDER_MM: Readonly<Record<Hand, number>> = { typed: 1.8, lettered: 3.0 };

/** A scale's value figure: its gap after the line's end (u); typed. */
export const FIGURE = { gap: 10 * MM_U } as const;

/** The slide's width for each unit of its height (the board's face: 4 by 3). */
export const ASPECT = 4 / 3;

/** The felt tip's ink: one black pen for every mark on the wall's sheets (the lead, 2026-12-13); the mission briefing's
 * map draws in five more STABILO OHPen colours (the owner's approved briefing of 2026-12-13: briefMap.ts): the enemy's
 * red, our blue, the woods' green, the towns' brown, the river's cyan. */
export type Ink = 'black' | 'red' | 'blue' | 'green' | 'brown' | 'cyan';

/** The slide's texels high (boardArt.ts paints it; its width ASPECT times as many). */
export const SLIDE_H = 1536;
/** The one felt tip's stroke, texels on the slide (the owner, 2026-12-12: "All strokes on the map have the same width
 * (the stabilo felt tip pens)"), and the same in the A4 sheet's millimetres (about 1.47 mm: the wall's one pen, which the
 * briefing's map keeps too, the art director's decision of 2026-12-13). */
export const PEN_TIP = Math.round(SLIDE_H * 0.0062);
export const PEN_MM = PEN_TIP / (SLIDE_H * MM_V);

/** Writing that is only read: its text, where it stands (`u` at `align`'s end, `v` its capitals' middle line), its
 * hand, ink; `isFigure` for figures that change while the slide is up (laid from kept characters: boardArt.ts). */
interface Text { kind: 'text'; text: string; u: number; v: number; hand: Hand; ink: Ink; align: 'left' | 'center' | 'right'; isFigure?: boolean }
/** A drawn word you click (`id` says what it does), as Text; `chosen` when the setting it names is on (underlined). */
interface Word { kind: 'word'; id: string; text: string; u: number; v: number; hand: Hand; ink: Ink; align: 'left' | 'center' | 'right'; chosen?: boolean }
/** A scale: its ruled line from `u0` to `u1` at `v`, its range and step, the value it stands at, the figure typed
 * beside it, its graduations (the values marked on the line). */
interface Scale { kind: 'scale'; id: string; u0: number; u1: number; v: number; min: number; max: number; step: number; value: number; figure: string; marks: readonly number[] }
/** A ruled line, from (u0, v0) to (u1, v1); `printed`: a form's thin printed rule (the loading sheet's table), not
 * the felt tip's. */
interface Rule { kind: 'rule'; u0: number; v0: number; u1: number; v1: number; ink: Ink; printed?: boolean }
/** A free felt-tip stroke through `pts` (u, v), `key` naming it among the painted marks (the loading sheet's ticks,
 * each drawn its own way). */
interface Stroke { kind: 'stroke'; key: string; pts: readonly (readonly [number, number])[]; ink: Ink }
/** A star drawn at (u, v), `size` across, its inside filled once earned. */
interface Star { kind: 'star'; u: number; v: number; size: number; isFilled: boolean; ink: Ink }
/** A tick (met) or a cross (failed), drawn at (u, v), `size` across. */
interface Check { kind: 'tick' | 'cross'; u: number; v: number; size: number; ink: Ink }
/** The studio's fez drawn in one felt-tip outline, its foot's middle at (u, v), `size` high (a share of the height). */
interface Fez { kind: 'fez'; u: number; v: number; size: number; ink: Ink }
/** A picture painted apart and laid into the box (u0, v0) to (u1, v1) with one draw: the mission briefing's map, by its
 * mission's id (`key`; briefArt.ts paints it in steps and keeps it). */
interface MapPicture { kind: 'map'; key: string; u0: number; v0: number; u1: number; v1: number }
/** A drawing copied onto the film and laid into the box (u0, v0) to (u1, v1) with one draw, multiplied on: an upgrade's
 * picture, by its file's name (`key`, assets/ui/upgrades; upgradeArt.ts loads it). */
interface Drawing { kind: 'drawing'; key: string; u0: number; v0: number; u1: number; v1: number }
/** Anything on a slide. */
export type Item = Text | Word | Scale | Rule | Stroke | Star | Check | Fez | MapPicture | Drawing;

/** A box on the slide: its left, top, right and bottom (u, v); a word's also where its chosen line lies (v). */
export interface Box { u0: number; v0: number; u1: number; v1: number; under?: number }

/** A laid-out slide: its items, and the ids a press can land on in the keys' order (the default last). */
export interface Slide { items: readonly Item[]; controls: readonly string[] }

/** How far round a word a press still lands on it (a share of the slide's height). */
const REACH = 0.02;
/** How far over and under its line a scale takes a press (a share of the slide's height). */
const SCALE_REACH = mmV(5.5);

/** The sheets' margins and lines, mm on the A4 sheet (the art director's mock-ups, 2026-12-13): the left and right
 * margins, the head line's baseline, the title's, and a typed line's step (double spacing). */
const SHEET_MM = { left: 24, right: 273, head: 22, title: 44, line: 9 } as const;
/** The head line's left words (every sheet's: the game's place). */
const HEAD = 'POINT ALPHA';

/** Writing `text` in `hand` with its baseline at (`x`, `y`) mm on the sheet (`align`'s end at x). */
function writing(text: string, hand: Hand, x: number, y: number, o: Partial<Text> = {}): Text {
  return { kind: 'text', text, u: uOfMm(x), v: vOfMm(y - HANDS[hand].capMm / 2), hand, ink: 'black', align: 'left', ...o };
}
/** A word `id` you press, as `writing`. */
function word(id: string, text: string, hand: Hand, x: number, y: number, o: Partial<Word> = {}): Word {
  return { kind: 'word', id, text, u: uOfMm(x), v: vOfMm(y - HANDS[hand].capMm / 2), hand, ink: 'black', align: 'left', ...o };
}
/** Writing and a word to press, laid as the sheets lay them (the briefing's column: briefLayout.ts). */
export { writing as writingAt, word as wordAt };
/** A straight rule across the sheet at `y` mm, from margin to margin (or `x0` to `x1`). */
const ruleAt = (y: number, x0: number = SHEET_MM.left, x1: number = SHEET_MM.right): Rule => ({ kind: 'rule', u0: uOfMm(x0), v0: vOfMm(y), u1: uOfMm(x1), v1: vOfMm(y), ink: 'black' });
/** The head line: the game's place at the left, `right` typed at the right margin. */
const headOf = (right: string): Text[] => [writing(HEAD, 'typed', SHEET_MM.left, SHEET_MM.head), writing(right, 'typed', SHEET_MM.right, SHEET_MM.head, { align: 'right' })];
/** A typed line of `cols` characters: `label`, a leader of dots, `figure` at its right end (a space either side). */
const leader = (label: string, figure: string, cols: number): string => {
  const room = cols - label.length - figure.length;
  return room >= 4 ? `${label} ${'.'.repeat(room - 2)} ${figure}` : `${label}${' '.repeat(Math.max(1, room))}${figure}`;
};

/** The value a scale's tick takes at slide point `u`: its share of the line, held to the line's ends, of the scale's
 * range, to its step. */
export function scaleValue(s: Pick<Scale, 'u0' | 'u1' | 'min' | 'max' | 'step'>, u: number): number {
  const t = Math.max(0, Math.min(1, (u - s.u0) / Math.max(1e-6, s.u1 - s.u0))), steps = Math.round((t * (s.max - s.min)) / s.step);
  return +(s.min + steps * s.step).toFixed(4);
}

/** Where a scale's tick stands for `value` (u), held to the line. */
export function scaleU(s: Pick<Scale, 'u0' | 'u1' | 'min' | 'max'>, value: number): number {
  const t = Math.max(0, Math.min(1, (value - s.min) / Math.max(1e-6, s.max - s.min)));
  return s.u0 + t * (s.u1 - s.u0);
}

/** The box a scale takes presses in: its line and a little past its ends, over and under it. */
export function scaleBox(s: Pick<Scale, 'u0' | 'u1' | 'v'>): Box {
  const ru = REACH / ASPECT;
  return { u0: s.u0 - ru, v0: s.v - SCALE_REACH, u1: s.u1 + ru, v1: s.v + SCALE_REACH };
}

/** The id a press at slide point (u, v) lands on: a word whose written box (`boxes`, by id, as painted) or a scale
 * whose line it is near, the nearest when two are in reach; null on the bare board. */
export function hitAt(slide: Slide, boxes: ReadonlyMap<string, Box>, u: number, v: number): string | null {
  let best: string | null = null, bestD = Infinity;
  const ru = REACH / ASPECT;
  for (const it of slide.items) {
    if (it.kind !== 'word' && it.kind !== 'scale') continue;
    const b = it.kind === 'scale' ? scaleBox(it) : boxes.get(it.id);
    if (!b) continue;
    const pad = it.kind === 'scale' ? 0 : 1;
    if (u < b.u0 - ru * pad || u > b.u1 + ru * pad || v < b.v0 - REACH * pad || v > b.v1 + REACH * pad) continue;
    const d = Math.hypot(((b.u0 + b.u1) / 2 - u) * ASPECT, (b.v0 + b.v1) / 2 - v);
    if (d < bestD) { bestD = d; best = it.id; }
  }
  return best;
}

/** The scale of id `id` on `slide`, or undefined. */
export const scaleOf = (slide: Slide, id: string): Scale | undefined => slide.items.find((it): it is Scale => it.kind === 'scale' && it.id === id);

/** A star as the result shows it: its label, the figure reached and what it needed, whether it was met, and whether
 * the star was earned (none on a loss). */
interface ResultStar { label: string; now: string; target: string; state: 'open' | 'met' | 'failed'; earned: boolean }

/** What the result's slide is laid out from. */
interface ResultSlideModel { won: boolean; chapter: string; n: number; name: string; time: string; stars: readonly ResultStar[]; pay: number; currency: number; hasNext: boolean }

/** How much of the result is drawn in yet (the lead's default, 2026-12-12: the stars drawn in one by one and the pay
 * counted up, about 1.5 s): the stars' rows shown, and the pay counted so far. */
interface Reveal { rows: number; pay: number }

/** The result's reveal at `t` s after its slide is on: a star's row every RESULT_REVEAL.rowS from RESULT_REVEAL.firstS,
 * then the pay counted up over RESULT_REVEAL.payS; the whole by RESULT_REVEAL.totalS. */
export function revealAt(t: number, rows: number, pay: number): Reveal {
  const R = RESULT_REVEAL, shown = Math.max(0, Math.min(rows, Math.floor((t - R.firstS) / R.rowS) + 1)), payFrom = R.firstS + rows * R.rowS;
  const share = Math.max(0, Math.min(1, (t - payFrom) / R.payS));
  return { rows: shown, pay: Math.round(pay * share) };
}

/** The reveal's beats, s: the first row after the slide is on, a row each, the pay's count; the whole. */
export const RESULT_REVEAL = { firstS: 0.15, rowS: 0.3, payS: 0.45, totalS: 1.5 } as const;

/** The result's slide (the art director's mock-up 2-result.png): the head typed (the chapter and the mission's number,
 * the time); the mission's name lettered, under it WON or LOST (the word alone tells them apart); each star typed on a line, its label,
 * a leader and its figure against its need, the star before it (filled once earned) and a tick or a cross after; the
 * pay and the funds typed; map, again and next (when there is a next mission) lettered, the words to click.
 * `reveal`: how much is drawn in yet (all, when not given). */
export function resultSlide(m: ResultSlideModel, reveal: Reveal = { rows: 3, pay: m.pay }): Slide {
  const M = SHEET_MM, items: Item[] = [], cols = 38, rowX = M.left + 10, cap = HANDS.typed.capMm;
  items.push(writing(`${HEAD} - ${m.chapter.toUpperCase()} ${m.n}`, 'typed', M.left, M.head), writing(m.time, 'typed', M.right, M.head, { align: 'right' }));
  const name = m.name.toUpperCase();
  items.push(writing(name && name !== `${m.n}` ? name : `MISSION ${m.n}`, 'lettered', M.left, M.title));
  items.push(writing(m.won ? 'WON' : 'LOST', 'lettered', M.left, 66));
  items.push(ruleAt(80));
  m.stars.slice(0, Math.min(3, reveal.rows)).forEach((s, k) => {
    const y = 96 + k * M.line, mid = vOfMm(y - cap / 2), isMet = s.state === 'met';
    items.push({ kind: 'star', u: uOfMm(M.left + 3), v: mid, size: mmV(6.5), isFilled: s.earned, ink: 'black' });
    items.push(writing(leader(s.label.toUpperCase(), (s.now ? `${s.now} / ${s.target}` : s.target).toUpperCase(), cols), 'typed', rowX, y));
    // (As the old result: a win ticks or crosses each; a loss crosses the win only, the others left unmarked.)
    const at = { u: uOfMm(rowX + cols * HANDS.typed.pitchMm + 7), v: mid, size: mmV(5.5) };
    if (m.won && isMet) items.push({ kind: 'tick', ...at, ink: 'black' });
    else if ((m.won && s.state === 'failed') || (!m.won && k === 0)) items.push({ kind: 'cross', ...at, size: mmV(5), ink: 'black' });
  });
  items.push(writing(leader('PAY', `+${reveal.pay}`, cols), 'typed', rowX, 128, { isFigure: true }));
  items.push(writing(leader('FUNDS', `${m.currency - m.pay + reveal.pay}`, cols), 'typed', rowX, 128 + M.line, { isFigure: true }));
  items.push(ruleAt(148));
  const words: [string, string][] = [['map', 'MAP'], ['again', 'AGAIN'], ...(m.hasNext ? [['next', 'NEXT'] as [string, string]] : [])];
  words.forEach(([id, text], k) => items.push(word(id, text, 'lettered', M.left + k * 85, 174)));
  // (The control a player most likely wants last, the keys' default: the next mission, the map after the last one,
  // again after a loss.)
  const main = m.hasNext ? 'next' : m.won ? 'map' : 'again';
  return { items, controls: [...words.map(([id]) => id).filter(id => id !== main), main] };
}

/** The volume's steps (the options' lever: 0 to 10). */
export const VOLUME_STEPS = 10;

/** A sheet's head line (typed): its left words (the game's place, a mission's or a chapter's name after it) and its
 * right ones (the time held, the chapter, the sheet's name). */
export interface Head { left: string; right: string }

/** The head line `h` typed at the sheet's top. */
const headLine = (h: Head): Text[] => [writing(h.left, 'typed', SHEET_MM.left, SHEET_MM.head), writing(h.right, 'typed', SHEET_MM.right, SHEET_MM.head, { align: 'right' })];

/** Where the lettered BACK stands on a sheet that has one (its baseline, mm). */
const BACK_Y = 192;
/** A lettered BACK at the sheet's foot. */
const backWord = (): Word => word('back', 'BACK', 'lettered', SHEET_MM.left, BACK_Y);

/** The ESC lists' entries, by id: the battle's and the map's (the owner, 2026-12-13: "the menu is a list with, depending
 * on the situation, the classic entries of a game"). QUIT GAME only where the desktop build can close the app. */
const ESC_WORDS: Readonly<Record<string, string>> = {
  resume: 'RESUME', units: 'UNITS', upgrades: 'UPGRADES', again: 'RESTART MISSION', exit: 'EXIT MISSION', chapters: 'CHAPTERS', options: 'OPTIONS', controls: 'CONTROLS', quit: 'QUIT GAME',
};

/** The ids on the ESC list `where` (in a battle, or on the map), in order; `hasQuit`: the desktop build's QUIT GAME;
 * `hasUpgrades`: the map's UPGRADES (the upgrade sheets, src/ui/board/upgradeLayout.ts), after RESUME; `hasUnits`: the
 * ops room's UNITS (the roster's sheet, src/ui/board/unitsLayout.ts), before UPGRADES. */
export function escListIds(where: 'battle' | 'map', hasQuit: boolean, hasUpgrades = false, hasUnits = false): string[] {
  const ids = where === 'battle' ? ['resume', 'again', 'exit', 'options', 'controls'] : ['resume', ...(hasUnits ? ['units'] : []), ...(hasUpgrades ? ['upgrades'] : []), 'chapters', 'options', 'controls'];
  return hasQuit ? [...ids, 'quit'] : ids;
}

/** The ESC list's lines: the first's baseline and a lettered line's step, mm (the art director's mock-ups 1 and 2). */
const LIST_MM = { first: 58, step: 23 } as const;

/** The ESC list (the art director's mock-ups 1-esc-battle.png, 2-esc-map.png): the head typed; each entry a lettered
 * word down the left margin. RESUME first, and the keys' default. */
export function escListSlide(p: { where: 'battle' | 'map'; head: Head; hasQuit: boolean; hasUpgrades?: boolean; hasUnits?: boolean }): Slide {
  const ids = escListIds(p.where, p.hasQuit, !!p.hasUpgrades, !!p.hasUnits), items: Item[] = [...headLine(p.head)];
  ids.forEach((id, k) => items.push(word(id, ESC_WORDS[id]!, 'lettered', SHEET_MM.left, LIST_MM.first + k * LIST_MM.step)));
  return { items, controls: ids };
}

/** The options' typed rows (the art director's mock-up 3-options.png): their baselines (mm), and where every row's
 * value stands (mm: past the longest label, AIM PREDICTION, and two characters), one column for the scale and the
 * words; the second word's place (nine characters on). */
const OPTION_MM = { volume: 66, mute: 84, aim: 102, light: 120, rule: 140, lower: 164, values: SHEET_MM.left + 16 * HANDS.typed.pitchMm, second: 9 * HANDS.typed.pitchMm, scaleMm: 120 } as const;

/** OPTIONS (the owner's list, 2026-12-13, and mock-up 3-options.png): the head typed, OPTIONS lettered; VOLUME's scale,
 * MUTE's OFF and ON, AIM PREDICTION's ON and OFF and LIGHTING's SUN and PROJECTOR (the owner, 2026-12-14: "Yes, build
 * switch"; src/ui/projectorLight.ts) typed in rows, the value set underlined; a rule; GRAPHICS and RESET PROGRESS
 * lettered on a line, BACK under them. */
export function optionsSlide(p: { head: Head; volumeStep: number; isMuted: boolean; aimPrediction: boolean; projectorLight: boolean }): Slide {
  const M = SHEET_MM, O = OPTION_MM, items: Item[] = [...headLine(p.head), writing('OPTIONS', 'lettered', M.left, M.title)];
  items.push(writing('VOLUME', 'typed', M.left, O.volume));
  items.push({ kind: 'scale', id: 'volume', u0: uOfMm(O.values), u1: uOfMm(O.values + O.scaleMm), v: vOfMm(O.volume - HANDS.typed.capMm / 2), min: 0, max: VOLUME_STEPS, step: 1, value: p.volumeStep, figure: `${p.volumeStep}`, marks: Array.from({ length: VOLUME_STEPS + 1 }, (_, k) => k) });
  items.push(writing('MUTE', 'typed', M.left, O.mute), word('mute-off', 'OFF', 'typed', O.values, O.mute, { chosen: !p.isMuted }), word('mute-on', 'ON', 'typed', O.values + O.second, O.mute, { chosen: p.isMuted }));
  items.push(writing('AIM PREDICTION', 'typed', M.left, O.aim), word('aim-on', 'ON', 'typed', O.values, O.aim, { chosen: p.aimPrediction }), word('aim-off', 'OFF', 'typed', O.values + O.second, O.aim, { chosen: !p.aimPrediction }));
  items.push(writing('LIGHTING', 'typed', M.left, O.light), word('light-sun', 'SUN', 'typed', O.values, O.light, { chosen: !p.projectorLight }), word('light-projector', 'PROJECTOR', 'typed', O.values + O.second, O.light, { chosen: p.projectorLight }));
  items.push(ruleAt(O.rule));
  items.push(word('graphics', 'GRAPHICS', 'lettered', M.left, O.lower), word('reset', 'RESET PROGRESS', 'lettered', M.left + 95, O.lower), backWord());
  return { items, controls: ['volume', 'mute-off', 'mute-on', 'aim-on', 'aim-off', 'light-sun', 'light-projector', 'graphics', 'reset', 'back'] };
}

/** The game's keys and mouse as CONTROLS lists them (from the code's own bindings: src/ui/keymap.ts KEYMAP, the
 * camera's src/ui/camera.ts, the calls' src/ui/orderInput.ts): what is pressed, and what it does. G is gone (the
 * graphics are on OPTIONS only: the owner, 2026-12-13, "Escape only"). */
export const CONTROLS: readonly (readonly [string, string])[] = [
  ['LEFT BUTTON', 'A CARD; PRESS, DRAG, LET GO TO CALL'],
  ['RIGHT BUTTON', 'DRAG TO TURN AND TILT; DROP A CALL'],
  ['MIDDLE BUTTON', 'DRAG TO PAN'],
  ['WHEEL', 'CLOSER, FURTHER'],
  ['W A S D', 'PAN'],
  ['1 - 9', 'THE CARDS ON THE SHELF'],
  ['R', 'THE STORE, WHILE A STAND IS EMPTY'],
  ['SPACE  P', 'HOLD THE BATTLE'],
  ['[  ]', 'NORMAL SPEED, FAST'],
  ['ESC', 'THIS MENU; BACK ONE SHEET'],
  ['ARROWS  ENTER', 'CHOOSE ON A SHEET'],
  ['M  -  =', 'MUTE; VOLUME DOWN, UP'],
  ['ENTER  M  N', 'AFTER A BATTLE: AGAIN, MAP, NEXT'],
];

/** CONTROLS (mock-up 7-controls.png, its rows the code's): the head typed, CONTROLS lettered; each binding typed on a
 * line, what is pressed and what it does in two columns; BACK lettered at the foot. */
export function controlsSlide(head: Head): Slide {
  const M = SHEET_MM, items: Item[] = [...headLine(head), writing('CONTROLS', 'lettered', M.left, M.title)], col = M.left + 16 * HANDS.typed.pitchMm;
  CONTROLS.forEach(([keys, does], k) => { const y = 62 + k * M.line; items.push(writing(keys, 'typed', M.left, y), writing(does, 'typed', col, y)); });
  items.push(backWord());
  return { items, controls: ['back'] };
}

/** A confirmation (the owner, 2026-12-13: RESET PROGRESS "Requires confirmation"; mock-ups 5 and 6): the head typed, the
 * question's title lettered, what it does typed under it, the two choices lettered; the safe one (`no`) is the one
 * the keys start on. */
export function confirmSlide(p: { head: Head; title: string; lines: readonly string[]; yes: { id: string; text: string }; no: { id: string; text: string } }): Slide {
  const M = SHEET_MM, items: Item[] = [...headLine(p.head), writing(p.title, 'lettered', M.left, M.title)];
  p.lines.forEach((l, k) => items.push(writing(l, 'typed', M.left, 62 + k * M.line)));
  items.push(word(p.yes.id, p.yes.text, 'lettered', M.left, 112), word(p.no.id, p.no.text, 'lettered', M.left + 100, 112));
  return { items, controls: [p.yes.id, p.no.id] };
}

/** The slide change between two sheets (the owner, 2026-12-13: "the old slide slides out, the new one slides in"), in
 * its beats, s: the old sheet slid out sideways, eased in; bare light; the new one pushed in from the other side by a
 * hand (handPush.ts, the owner of 2026-12-14: "slide it in quickly and the adjust its position"): laid on in `inS`,
 * its trailing side lifted, let fall flat a little off its place, a pause, one correction onto it. Its travel (a share of the slide's
 * width: the sheet wholly out of the light), the skew at the push's start, rad. */
export const SLIDE_CHANGE = { outS: 0.12, bareS: 0.04, inS: 0.18, travel: 1.05, skewRad: (0.8 * Math.PI) / 180 } as const;

/** The slide change at `t` s, going `dir` (1 deeper: out to the left, in from the right; -1 back: the other way), the
 * new sheet landing with error `e`: which sheet is on the glass (`old`, `none` or `new`), how far across it lies and
 * how far down (shares of the slide's width, + to the right, + down), its skew (rad), how far its trailing side is
 * lifted (0 to 1), and whether it lies on its place. */
export function slideChangeAt(t: number, dir: 1 | -1, e: HandError = NO_HAND_ERROR): { sheet: 'old' | 'none' | 'new'; x: number; y: number; skew: number; lift: number; isDone: boolean } {
  const C = SLIDE_CHANGE;
  if (t < C.outS) { const u = Math.max(0, t / C.outS); return { sheet: 'old', x: -dir * C.travel * u * u * u, y: 0, skew: 0, lift: 0, isDone: false }; }
  if (t < C.outS + C.bareS) return { sheet: 'none', x: 0, y: 0, skew: 0, lift: 0, isDone: false };
  const h = handPushAt(t - C.outS - C.bareS, C.travel, C.skewRad, C.inS, e);
  return h.isDone ? { sheet: 'new', x: 0, y: 0, skew: 0, lift: 0, isDone: true } : { sheet: 'new', x: dir * h.x, y: h.y, skew: dir * h.turn, lift: h.lift, isDone: false };
}

/** The presets' words: their rung and label (the graphics panel's: 0 the full look … 5, L70, L100). */
const PRESETS: readonly { k: number; label: string }[] = [0, 1, 2, 3, 4, 5].map(k => ({ k, label: `${k}` })).concat([{ k: 6, label: 'L70' }, { k: 7, label: 'L100' }]);

/** A lever's figure as written (a fraction to two places, a count whole). */
const figureOf = (s: Extract<Setting, { kind: 'lever' }>, v: number): string => (s.step >= 1 ? String(v) : v.toFixed(2));

/** What the graphics' slide is laid out from: the settings held, the preset they match (-1 none), the stats overlay,
 * and the live numbers (the GPU's ms where it is timed, the frames' average ms, the picture's size). */
interface GraphicsSlideModel { rung: Rung; preset: number; stats: boolean; live: { gpuMs: number | null; cpuMs: number; w: number; h: number } }

/** The columns of the graphics' slide: the picture, light and shadow, the world (src/render/core/graphicsSettings.ts
 * groups), each its left edge (mm on the sheet). */
const COLUMNS = [['picture', 24], ['light', 109], ['world', 194]] as const;

/** GRAPHICS (reached from OPTIONS only: the owner, 2026-12-13, "Escape only"; mock-up 4-graphics-worst.png): the head
 * typed, OPTIONS at its left and the live numbers at its right; GRAPHICS lettered; the presets and stats typed on a
 * line (the one matching underlined); under them three columns, each its scale and its settings typed, the ones on
 * underlined; BACK lettered at the foot. */
export function graphicsSlide(g: GraphicsSlideModel): Slide {
  const M = SHEET_MM, items: Item[] = [], controls: string[] = [], pitch = HANDS.typed.pitchMm;
  // (The live numbers, typed at the head's right: the times, then the picture's size.)
  const live = [...(g.live.gpuMs === null ? [] : [`GPU ${g.live.gpuMs.toFixed(1)}`]), `MS ${g.live.cpuMs.toFixed(1)}`].join('  ');
  items.push(writing('OPTIONS', 'typed', M.left, M.head), writing(`${live}  ${g.live.w}×${g.live.h}`, 'typed', M.right, M.head, { align: 'right', isFigure: true }));
  items.push(writing('GRAPHICS', 'lettered', M.left, M.title));
  const presetY = 62;
  items.push(writing('PRESET', 'typed', M.left, presetY));
  let x = M.left + 9 * pitch;
  for (const p of PRESETS) {
    items.push(word(`preset${p.k}`, p.label, 'typed', x, presetY, { chosen: p.k === g.preset }));
    controls.push(`preset${p.k}`);
    x += (p.label.length + 2) * pitch;
  }
  items.push(word('stats', 'STATS', 'typed', M.right, presetY, { align: 'right', chosen: g.stats }));
  controls.push('stats');
  items.push(ruleAt(70));
  for (const [group, cx] of COLUMNS) {
    let y = 84;
    for (const s of SETTINGS) {
      if (s.group !== group || s.kind !== 'lever') continue;
      const value = g.rung[s.key], n = Math.round((s.max - s.min) / s.step), marks = n <= 10 ? Array.from({ length: n + 1 }, (_, k) => s.min + k * s.step) : [s.min, (s.min + s.max) / 2, s.max];
      items.push(writing(s.label, 'typed', cx, y));
      items.push({ kind: 'scale', id: s.key, u0: uOfMm(cx + 1), u1: uOfMm(cx + 49), v: vOfMm(y + 12), min: s.min, max: s.max, step: s.step, value, figure: figureOf(s, value), marks });
      controls.push(s.key);
      y += 23;
    }
    for (const s of SETTINGS) {
      if (s.group !== group || s.kind !== 'cap') continue;
      items.push(word(s.key, s.label, 'typed', cx, y, { chosen: !!g.rung[s.key] }));
      controls.push(s.key);
      y += M.line;
    }
  }
  for (const x of [105, 190]) items.push({ kind: 'rule', u0: uOfMm(x), v0: vOfMm(76), u1: uOfMm(x), v1: vOfMm(178), ink: 'black' });
  items.push(backWord());
  controls.push('back');
  return { items, controls };
}

/** A chapter as the map menu lists it: its id, its name, its year (none: none given), whether it is open to play, and
 * whether its map is the one in the case now. */
interface MapLine { id: string; name: string; year: number | null; isOpen: boolean; isHere: boolean }

/** A chapter's word's id on the map menu. */
export const mapWordOf = (id: string): string => `map:${id}`;

/** CHAPTERS, the map menu's slide (the owner, 2026-12-12: "Map choice will be controlled from a menu on the wall"; on
 * the map's ESC list since 2026-12-13, "Yes, add CHAPTERS"): the head typed; each chapter in order of play a lettered
 * word to click, its year typed beside it; the map in the case (or the one `chosen`, loading) underlined; a chapter not
 * yet open lettered but struck through, taking no press; BACK lettered at the foot. The one in the case last in the
 * keys' order (its word closes the menu). */
export function mapsSlide(lines: readonly MapLine[], chosen: string | null = null): Slide {
  const M = SHEET_MM, items: Item[] = [...headOf('CHAPTERS'), backWord()], controls: string[] = ['back'];
  const step = Math.min(26, 120 / Math.max(1, lines.length)), first = 112 - ((lines.length - 1) * step) / 2, x = M.left + 30;
  lines.forEach((l, k) => {
    const y = first + k * step, isChosen = chosen ? l.id === chosen : l.isHere, name = l.name.toUpperCase();
    if (l.isOpen) { items.push(word(mapWordOf(l.id), name, 'lettered', x, y, { chosen: isChosen })); controls.push(mapWordOf(l.id)); }
    else {
      const mid = y - HANDS.lettered.capMm / 2, w = widthOf(name, 'lettered') / MM_U;
      items.push(writing(name, 'lettered', x, y));
      items.push({ kind: 'rule', u0: uOfMm(x - 2), v0: vOfMm(mid + 1.5), u1: uOfMm(x + w + 2), v1: vOfMm(mid - 1.5), ink: 'black' });
    }
    if (l.year !== null) items.push(writing(`${l.year}`, 'typed', M.right - 30, y, { align: 'right' }));
  });
  const here = lines.find(l => l.isHere && l.isOpen);
  return { items, controls: here ? [...controls.filter(c => c !== mapWordOf(here.id)), mapWordOf(here.id)] : controls };
}

/** The opening's logo sheet (the owner's pick of 2026-12-13, "A, outlined fez": the art director's
 * intro-redraw/fez-a-mark-and-name.png): the studio's fez B in one felt-tip outline (boardArt.ts draws it), sitting as a
 * hat on FEZ, its foot a little narrower than the word (0.82 of it), GAMES under it; FEZ and GAMES lettered, all on the
 * sheet's middle line. */
export function logoSlide(): Slide {
  const mid = A4.wMm / 2, foot = 104, cap = HANDS.lettered.capMm, h = (0.82 * widthOf('FEZ', 'lettered')) / MM_U / 0.92;
  return { items: [{ kind: 'fez', u: uOfMm(mid), v: vOfMm(foot), size: mmV(h), ink: 'black' }, writing('FEZ', 'lettered', mid, foot + 4 + cap, { align: 'center' }), writing('GAMES', 'lettered', mid, foot + 4 + cap + 14, { align: 'center' })], controls: [] };
}

/** The line typed under the opening's title. */
const TITLE_LINE = 'OBSERVATION POST ALPHA - RASDORF - GEISA';

/** The opening's title sheet (the owner's pick of 2026-12-13, "A, briefing head": the art director's
 * intro-redraw/pa-a-briefing-head.png): a typed head line, the game's title and 1985 lettered on two lines in the middle,
 * and under them a typed line (`line`; whole: the owner's typing-out as the loading's measure was replaced by the
 * loading sheet, 2026-12-15, src/ui/table/loadingSheet.ts). */
export function titleSlide(title: string): { slide: Slide; line: Text } {
  const mid = A4.wMm / 2;
  return {
    slide: { items: [writing('EXERCISE ONLY', 'typed', SHEET_MM.left, SHEET_MM.head), writing('DTG 140430Z JUN 85', 'typed', SHEET_MM.right, SHEET_MM.head, { align: 'right' }), writing(title, 'lettered', mid, 96, { align: 'center' }), writing('1985', 'lettered', mid, 122, { align: 'center' })], controls: [] },
    line: writing(TITLE_LINE, 'typed', mid, 150, { align: 'center' }),
  };
}
