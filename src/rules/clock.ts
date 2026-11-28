/**
 * The game's clock: the rules step at a fixed STEP; real time with pause and speed is only how many steps a frame
 * takes (docs/HOUSE-RULES.md). There are no turns. Pure.
 *
 * @module
 */

/** One step of the rules, s (50 Hz). */
export const STEP = 1 / 50;
/** The speeds the player may set: real time and four times it, one toggle (the owner, 2026-11-28, after a new player's
 * playtest: the other speeds were never found or needed). The rules never read the speed; it is only how many steps a
 * frame takes. */
export const SPEEDS = [1, 4] as const;
/** Never more steps than this in one frame: a long stall (a dragged window) is not caught up all at once. */
const MAX_STEPS = 40;

/** The clock: the game time, s, the real time owed to the rules but not yet stepped, s, paused or not, the speed. */
export interface Clock { time: number; owed: number; isPaused: boolean; speed: number }

/** A clock at the game's start. */
export const newClock = (): Clock => ({ time: 0, owed: 0, isPaused: false, speed: 1 });

/** How many steps a frame of `dt` s real time asks for; the clock moves on by them (the part of a step left, owed). */
export function frameSteps(c: Clock, dt: number): number {
  if (c.isPaused) return 0;
  c.owed += Math.max(0, dt) * c.speed;
  const n = Math.min(MAX_STEPS, Math.floor(c.owed / STEP + 1e-9));
  c.owed = n === MAX_STEPS ? 0 : Math.max(0, c.owed - n * STEP);
  c.time += n * STEP;
  return n;
}

/** The share of the next step already owed, 0 to 1: the picture draws between the last two steps by it. */
export const betweenSteps = (c: Clock): number => Math.min(1, c.owed / STEP);

/** The next speed up or down the list (SPEEDS), held at its ends; a speed not on it counts as real time. */
export function nextSpeed(speed: number, dir: 1 | -1): number {
  const k = SPEEDS.findIndex(s => s === speed);
  return SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (k < 0 ? 0 : k) + dir))]!;
}

/** The other speed: four times real time from real time, real time from anything else (the watch's one toggle). */
export const toggledSpeed = (speed: number): number => (speed === SPEEDS[0] ? SPEEDS[1] : SPEEDS[0]);
