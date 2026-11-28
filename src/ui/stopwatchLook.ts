/**
 * What the battle's stopwatch shows (a video game's HUD; the owner's pick of 2026-11-27): plain data from the clock
 * and the panels' model, for the watch's dial (src/ui/stopwatch.ts) and the checks. It does the work the clock plate
 * and the wave's strip did: the game time, the speed, the pause, the wave's number, the time to the next wave, its
 * last seconds.
 *
 * @module
 */
import type { HudModel } from '../game/hudModel';

/** The seconds from which the next wave's countdown is "soon" (the sub-dial's red, Sound's tick-tick). */
export const SOON_S = 5;
/** One turn of the main hand, game s: the dial's 0 to 9 are minutes. */
export const TURN_S = 600;

/** The watch for one frame: the time as mm:ss, the speed as printed, whether the clock is stopped (paused, the battle
 * not lost), the wave's number (none before the first), the seconds to the next wave (none: none to come), the
 * sub-dial's scale (s a turn), and whether the countdown is in its last seconds. */
export interface WatchLook { time: string; speed: string; isStopped: boolean; wave: string; toNext: number | null; scale: number; isSoon: boolean }

/** Seconds as mm:ss. */
const mmss = (s: number) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** The speed as printed on the dial. */
export const speedText = (s: number): string => (s === 0.5 ? '×½' : `×${s}`);

/** The watch's look for game time `time`, the clock's `speed` and pause, the battle lost or not, and the panels'
 * model's wave and next wave. The sub-dial's scale is the shortest of 30, 60 and 120 s that holds the countdown. */
export function watchLook(time: number, speed: number, isPaused: boolean, isLost: boolean, m: Pick<HudModel, 'wave' | 'next'>): WatchLook {
  const toNext = m.next ? Math.max(0, m.next.inS) : null;
  const scale = toNext === null || toNext <= 30 ? 30 : toNext <= 60 ? 60 : 120;
  return { time: mmss(time), speed: speedText(speed), isStopped: isPaused && !isLost, wave: m.wave > 0 ? `${m.wave}` : '', toNext, scale, isSoon: toNext !== null && toNext <= SOON_S };
}
