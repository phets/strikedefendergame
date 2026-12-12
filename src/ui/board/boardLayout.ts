/**
 * The whiteboard's slides laid out (in the strike video game; the owner's design of 2026-12-12, a draft behind
 * `?panels=whiteboard`: "I want a whiteboard to slide in over the map/case and the data to be displayed by being drawn
 * on an acetate slide that is projected onto the whiteboard"). Pure: what each panel's slide carries and where, the
 * drawn word a press lands on, and a scale's tick dragged to its value. Painting is boardArt.ts's, the board's 3D and
 * its light whiteboard.ts's.
 *
 * The slide's frame: `u` across (0 left, 1 right), `v` down (0 top, 1 bottom), the board's melamine whole; a size is a
 * share of the slide's height (the slide is ASPECT wide for each unit high).
 *
 * - **A choice is a drawn word you click** (the owner's answer 1: "Click the drawn words"): again, map, go on, mute, the
 *   presets, the graphics' on/off settings and stats. A setting that is on is ringed.
 * - **A value on a scale is a tick you drag** (his answer 2: "Drag a mark on a scale"): a ruled line, the tick on it,
 *   the figure beside it; the volume, the resolution, the fire lights and the trees.
 * - **The inks are the manual's:** black for text and rules, red for a loss, blue for ours.
 * - **One face for all the text:** `SLIDE_FACE`, a typewriter's, monospaced.
 *
 * @module
 */
import { SETTINGS, type Setting } from '../../render/core/graphicsSettings';
import type { Rung } from '../../render/core/quality';

/** The slides' one face (the owner, 2026-12-12: every slide's text in a worn typewriter face, capitals, a slashed zero,
 * ↑ and → arrows; his sample in the lead's notes, whiteboard/owner-menu-font.png; his pick: Special Elite,
 * Astigmatic, Apache 2.0, src/ui/fonts/special-elite.woff, loaded by boardArt.ts slideFaceIn). One setting: its CSS
 * family, its weight, its advance (a character's width, a share of its size: monospaced, which the layout is sized
 * for), and whether the painter slashes its zeros (the sample's; Special Elite's own zero is plain). */
export const SLIDE_FACE = { family: '"Special Elite", "Courier New", monospace', weight: 'normal', advance: 0.6, slashedZero: true } as const;

/** A text's width on the slide (u) at `size` (a share of the slide's height) in the slides' face: its characters by
 * their advance. */
export const widthOf = (text: string, size: number): number => ([...text].length * SLIDE_FACE.advance * size) / ASPECT;

/** A scale's figure: its size and its gap after the line's end (u). */
export const FIGURE = { size: 0.042, gap: 0.03 } as const;

/** The slide's width for each unit of its height (the board's face: 4 by 3). */
export const ASPECT = 4 / 3;

/** The felt tips' inks (the manual's): black for text and rules, red for a loss, blue for ours. */
export type Ink = 'black' | 'red' | 'blue';

/** Writing that is only read: its text, where it stands (`u` at `align`'s end, `v` its middle line), its size, ink;
 * `isFigure` for figures that change while the slide is up (laid from kept characters: boardArt.ts). */
interface Text { kind: 'text'; text: string; u: number; v: number; size: number; ink: Ink; align: 'left' | 'center' | 'right'; isFigure?: boolean }
/** A drawn word you click (`id` says what it does), as Text; `ring` when the setting it names is on. */
interface Word { kind: 'word'; id: string; text: string; u: number; v: number; size: number; ink: Ink; align: 'left' | 'center' | 'right'; ring?: boolean }
/** A scale: its ruled line from `u0` to `u1` at `v`, its range and step, the value it stands at, the figure written
 * beside it, its graduations (the values marked on the line). */
interface Scale { kind: 'scale'; id: string; u0: number; u1: number; v: number; min: number; max: number; step: number; value: number; figure: string; marks: readonly number[] }
/** A ruled line, from (u0, v0) to (u1, v1). */
interface Rule { kind: 'rule'; u0: number; v0: number; u1: number; v1: number; ink: Ink }
/** A star drawn at (u, v), `size` across, its inside filled once earned. */
interface Star { kind: 'star'; u: number; v: number; size: number; isFilled: boolean; ink: Ink }
/** A tick (met) or a cross (failed), drawn at (u, v), `size` across. */
interface Check { kind: 'tick' | 'cross'; u: number; v: number; size: number; ink: Ink }
/** Anything on a slide. */
export type Item = Text | Word | Scale | Rule | Star | Check;

/** A box on the slide: its left, top, right and bottom (u, v). */
export interface Box { u0: number; v0: number; u1: number; v1: number }

/** A laid-out slide: its items, and the ids a press can land on in the keys' order (the default last). */
export interface Slide { items: readonly Item[]; controls: readonly string[] }

/** How far round a word a press still lands on it (a share of the slide's height). */
const REACH = 0.02;
/** How far over and under its line a scale takes a press (a share of the slide's height). */
const SCALE_REACH = 0.045;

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

/** The result's slide: the mission's line and its time, WON in blue or LOST in red, each star with its label, its
 * figure against its need and a tick or a cross (filled once earned), the pay and the funds; again, next (when there is
 * a next mission) and map, the words to click. `reveal`: how much is drawn in yet (all, when not given). */
export function resultSlide(m: ResultSlideModel, reveal: Reveal = { rows: 3, pay: m.pay }): Slide {
  const items: Item[] = [];
  const head = [m.chapter.toUpperCase(), `${m.n}`, m.name === `${m.n}` ? '' : m.name.toUpperCase()].filter(Boolean).join('  ');
  items.push({ kind: 'text', text: head, u: 0.07, v: 0.1, size: 0.058, ink: 'black', align: 'left' });
  items.push({ kind: 'text', text: m.time, u: 0.93, v: 0.1, size: 0.058, ink: 'black', align: 'right' });
  items.push({ kind: 'rule', u0: 0.06, v0: 0.165, u1: 0.94, v1: 0.165, ink: 'black' });
  items.push({ kind: 'text', text: m.won ? 'WON' : 'LOST', u: 0.5, v: 0.29, size: 0.15, ink: m.won ? 'blue' : 'red', align: 'center' });
  m.stars.slice(0, Math.min(3, reveal.rows)).forEach((s, k) => {
    const v = 0.46 + k * 0.1, isMet = s.state === 'met';
    items.push({ kind: 'star', u: 0.1, v, size: 0.07, isFilled: s.earned, ink: 'black' });
    if (s.label) items.push({ kind: 'text', text: s.label, u: 0.16, v, size: 0.05, ink: 'black', align: 'left' });
    const fig = s.now ? `${s.now} / ${s.target}` : s.target;
    if (fig) items.push({ kind: 'text', text: fig, u: 0.83, v, size: 0.045, ink: 'black', align: 'right' });
    // (As the old result: a win ticks or crosses each; a loss crosses the win only, the others left unmarked.)
    if (m.won && isMet) items.push({ kind: 'tick', u: 0.9, v, size: 0.06, ink: 'blue' });
    else if ((m.won && s.state === 'failed') || (!m.won && k === 0)) items.push({ kind: 'cross', u: 0.9, v, size: 0.055, ink: 'red' });
  });
  items.push({ kind: 'rule', u0: 0.06, v0: 0.76, u1: 0.94, v1: 0.76, ink: 'black' });
  items.push({ kind: 'text', text: `PAY  +${reveal.pay}`, u: 0.07, v: 0.82, size: 0.05, ink: 'black', align: 'left', isFigure: true });
  items.push({ kind: 'text', text: `FUNDS  ${m.currency - m.pay + reveal.pay}`, u: 0.93, v: 0.82, size: 0.05, ink: 'black', align: 'right', isFigure: true });
  const words: [string, string][] = [['again', 'AGAIN'], ...(m.hasNext ? [['next', 'NEXT'] as [string, string]] : []), ['map', 'MAP']];
  words.forEach(([id, text], k) => items.push({ kind: 'word', id, text, u: words.length === 3 ? 0.2 + k * 0.3 : 0.3 + k * 0.4, v: 0.92, size: 0.075, ink: 'black', align: 'center' }));
  // (The control a player most likely wants last, the keys' default: the next mission, the map after the last one,
  // again after a loss.)
  const main = m.hasNext ? 'next' : m.won ? 'map' : 'again';
  return { items, controls: [...words.map(([id]) => id).filter(id => id !== main), main] };
}

/** The volume's steps (the pause panel's lever: 0 to 10). */
export const VOLUME_STEPS = 10;

/** The pause's slide: the volume's scale (its figure the step) and mute (ringed when muted); map, again and go on. */
export function pauseSlide(p: { volumeStep: number; isMuted: boolean }): Slide {
  const items: Item[] = [];
  items.push({ kind: 'text', text: 'VOLUME', u: 0.1, v: 0.3, size: 0.065, ink: 'black', align: 'left' });
  items.push({ kind: 'scale', id: 'volume', u0: 0.12, u1: 0.62, v: 0.42, min: 0, max: VOLUME_STEPS, step: 1, value: p.volumeStep, figure: `${p.volumeStep}`, marks: Array.from({ length: VOLUME_STEPS + 1 }, (_, k) => k) });
  items.push({ kind: 'word', id: 'mute', text: 'MUTE', u: 0.84, v: 0.42, size: 0.075, ink: 'black', align: 'center', ring: p.isMuted });
  items.push({ kind: 'rule', u0: 0.06, v0: 0.58, u1: 0.94, v1: 0.58, ink: 'black' });
  items.push({ kind: 'word', id: 'map', text: 'MAP', u: 0.18, v: 0.76, size: 0.085, ink: 'black', align: 'center' });
  items.push({ kind: 'word', id: 'again', text: 'AGAIN', u: 0.45, v: 0.76, size: 0.085, ink: 'black', align: 'center' });
  items.push({ kind: 'word', id: 'resume', text: 'GO ON', u: 0.77, v: 0.76, size: 0.1, ink: 'black', align: 'center' });
  return { items, controls: ['volume', 'mute', 'map', 'again', 'resume'] };
}

/** The presets' words: their rung and label (the graphics panel's: 0 the full look … 5, L70, L100). */
const PRESETS: readonly { k: number; label: string }[] = [0, 1, 2, 3, 4, 5].map(k => ({ k, label: `${k}` })).concat([{ k: 6, label: 'L70' }, { k: 7, label: 'L100' }]);

/** A lever's figure as written (a fraction to two places, a count whole). */
const figureOf = (s: Extract<Setting, { kind: 'lever' }>, v: number): string => (s.step >= 1 ? String(v) : v.toFixed(2));

/** What the graphics' slide is laid out from: the settings held, the preset they match (-1 none), the stats overlay,
 * and the live numbers (the GPU's ms where it is timed, the frames' average ms, the picture's size). */
interface GraphicsSlideModel { rung: Rung; preset: number; stats: boolean; live: { gpuMs: number | null; cpuMs: number; w: number; h: number } }

/** The columns of the graphics' slide: the picture, light and shadow, the world (src/render/core/graphicsSettings.ts
 * groups), each its left edge (u). */
const COLUMNS = [['picture', 0.06], ['light', 0.375], ['world', 0.69]] as const;

/** The graphics' slide: the presets (the one matching ringed) and stats along the top with the live numbers; under them
 * three columns, each its scale and its settings, ringed when on. */
export function graphicsSlide(g: GraphicsSlideModel): Slide {
  const items: Item[] = [], controls: string[] = [];
  PRESETS.forEach((p, j) => {
    items.push({ kind: 'word', id: `preset${p.k}`, text: p.label, u: j < 6 ? 0.06 + j * 0.04 : j === 6 ? 0.325 : 0.425, v: 0.1, size: 0.052, ink: 'black', align: 'center', ring: p.k === g.preset });
    controls.push(`preset${p.k}`);
  });
  items.push({ kind: 'word', id: 'stats', text: 'STATS', u: 0.555, v: 0.1, size: 0.052, ink: 'black', align: 'center', ring: g.stats });
  controls.push('stats');
  // (The live numbers on two lines at the right: the times, then the picture's size.)
  items.push({ kind: 'text', text: [...(g.live.gpuMs === null ? [] : [`GPU ${g.live.gpuMs.toFixed(1)}`]), `MS ${g.live.cpuMs.toFixed(1)}`].join('  '), u: 0.905, v: 0.09, size: 0.034, ink: 'black', align: 'right', isFigure: true });
  items.push({ kind: 'text', text: `${g.live.w}×${g.live.h}`, u: 0.905, v: 0.135, size: 0.034, ink: 'black', align: 'right' });
  items.push({ kind: 'rule', u0: 0.05, v0: 0.165, u1: 0.95, v1: 0.165, ink: 'black' });
  for (const [group, u] of COLUMNS) {
    let v = 0.225;
    for (const s of SETTINGS) {
      if (s.group !== group || s.kind !== 'lever') continue;
      const value = g.rung[s.key], n = Math.round((s.max - s.min) / s.step), marks = n <= 10 ? Array.from({ length: n + 1 }, (_, k) => s.min + k * s.step) : [s.min, (s.min + s.max) / 2, s.max];
      items.push({ kind: 'text', text: s.label, u: u + 0.005, v, size: 0.045, ink: 'black', align: 'left' });
      items.push({ kind: 'scale', id: s.key, u0: u + 0.01, u1: u + 0.15, v: v + 0.075, min: s.min, max: s.max, step: s.step, value, figure: figureOf(s, value), marks });
      controls.push(s.key);
      v += 0.16;
    }
    for (const s of SETTINGS) {
      if (s.group !== group || s.kind !== 'cap') continue;
      items.push({ kind: 'word', id: s.key, text: s.label, u: u + 0.005, v, size: 0.045, ink: 'black', align: 'left', ring: !!g.rung[s.key] });
      controls.push(s.key);
      v += 0.068;
    }
  }
  items.push({ kind: 'rule', u0: 0.36, v0: 0.21, u1: 0.36, v1: 0.93, ink: 'black' });
  items.push({ kind: 'rule', u0: 0.675, v0: 0.21, u1: 0.675, v1: 0.93, ink: 'black' });
  return { items, controls };
}

/** A chapter as the map menu lists it: its id, its name, its year (none: none given), whether it is open to play, and
 * whether its map is the one in the case now. */
interface MapLine { id: string; name: string; year: number | null; isOpen: boolean; isHere: boolean }

/** A chapter's word's id on the map menu. */
export const mapWordOf = (id: string): string => `map:${id}`;

/** The map menu's slide (the owner, 2026-12-12: "Map choice will be controlled from a menu on the wall"): each chapter
 * in order of play a typed word to click, its year beside it; the map in the case (or the one `chosen`, loading)
 * ringed; a chapter not yet open typed but struck through, taking no press. The one in the case last in the keys'
 * order (its word closes the menu). */
export function mapsSlide(lines: readonly MapLine[], chosen: string | null = null): Slide {
  const items: Item[] = [], controls: string[] = [], step = Math.min(0.14, 0.7 / Math.max(1, lines.length)), first = 0.5 - ((lines.length - 1) * step) / 2;
  lines.forEach((l, k) => {
    const v = first + k * step, size = 0.085, ring = chosen ? l.id === chosen : l.isHere;
    if (l.isOpen) { items.push({ kind: 'word', id: mapWordOf(l.id), text: l.name.toUpperCase(), u: 0.22, v, size, ink: 'black', align: 'left', ring }); controls.push(mapWordOf(l.id)); }
    else {
      items.push({ kind: 'text', text: l.name.toUpperCase(), u: 0.22, v, size, ink: 'black', align: 'left' });
      items.push({ kind: 'rule', u0: 0.2, v0: v + 0.012, u1: 0.24 + widthOf(l.name, size), v1: v - 0.008, ink: 'black' });
    }
    if (l.year !== null) items.push({ kind: 'text', text: `${l.year}`, u: 0.8, v, size: 0.07, ink: 'black', align: 'right' });
  });
  const here = lines.find(l => l.isHere && l.isOpen);
  return { items, controls: here ? [...controls.filter(c => c !== mapWordOf(here.id)), mapWordOf(here.id)] : controls };
}
