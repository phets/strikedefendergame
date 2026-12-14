/**
 * The old shelf's ends' arithmetic (a video game; the owner's design of 2026-11-28): the money's counters and the
 * mission stars' pennants and cards. The white ruler (2026-12-14, ruler.ts) shows neither: the money is its tally
 * counter, and the stars are not on it (the owner's mock-up has none). The pure rules stay for their checks and for
 * the stars' next place.
 *
 * No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing only: the money and the stars are the panels' model's
 * (src/game/hudModel.ts).
 *
 * @module
 */
import type { StarView } from '../../game/starView';

/** The money's counters: dollars each, how many to a well, the wells, a counter's drop when it lands, m, and how long
 * one takes to land or lift, s. */
export const COUNTERS = { each: 100, perWell: 10, wells: 5, drop: 0.03, landS: 0.05 } as const;
/** The stars' pennants: how many pins, the heights on a pin of a pennant open, met and failed, m (to its hoist's top),
 * and how fast one runs up or slides down, m/s. */
export const PENNANTS = { pins: 4, open: 0.1, met: 0.148, failed: 0.034, speed: 0.16, xs: [-0.94, -0.64, -0.34, -0.04], fly: 0.06, scale: 2.2, yaw: -0.55 } as const;
/** (The pins spread 0.3 m apart over the stars' room, standing in the foam, its label under its pennant; the pennants
 * drawn larger than the file's, flying a little toward the view: the file's 5 cm pennants were 20 px on the screen,
 * their pictograms unread. `fly`: a pin stands that far left of its card, so its pennant flies over it.) */
/** How many counters `money` dollars is (floored to a hundred, at most the tray's). */
export const counterCount = (money: number): number => Math.max(0, Math.min(COUNTERS.wells * COUNTERS.perWell, Math.floor(money / COUNTERS.each)));

/** Where the `n`-th counter lies: its well and its place in the stack (both from 0). */
export const counterSlot = (n: number): { well: number; level: number } => ({ well: Math.floor(n / COUNTERS.perWell), level: n % COUNTERS.perWell });

/** A pennant's height on its pin for its star's state, m. */
export const mastHeightM = (state: StarView['state']): number => PENNANTS[state === 'met' ? 'met' : state === 'failed' ? 'failed' : 'open'];

/** A star's figure as printed: its number alone (the pennant's pictogram says what it counts). */
export const printedFigure = (now: string): string => now.replace(/\s*(LOST|IN|WAVES|EARLY|AT ONCE|s|%)$/i, '').replace(/\s+/g, '');

/** Seconds as m:ss. */
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/** A star's card: its figure against its target ("2/6", "$1200/3500", "0:52/0:45", "1/1"), the pennant's pictogram
 * saying what they count; the win's own "beaten/waves" as it is. */
export function cardText(s: { id: string; now: string; target: string }): string {
  if (s.id === 'win' || !/\d/.test(s.target)) return s.now.replace(/\s+/g, '');
  const num = (t: string) => Number((t.match(/\d+(\.\d+)?/) ?? ['0'])[0]);
  if (/\ds$/.test(s.target.replace(/\s+/g, ''))) return `${mmss(num(s.now))}/${mmss(num(s.target))}`;
  return `${s.now.includes('$') ? '$' : ''}${num(s.now)}/${num(s.target)}`;
}

