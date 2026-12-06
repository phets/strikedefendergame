/**
 * Seconds written as m:ss for the video game's screens (the countdowns by a call, the next wave's strip and the
 * money board, the result sheet's time). One place for the format; three roundings, because the callers round
 * differently on purpose: a countdown floors or rounds its seconds up, the result sheet rounds to the nearest.
 *
 * The stopwatch's window (`stopwatchLook.ts`) writes mm:ss with both parts padded: a different format, not here.
 *
 * @module
 */

/** Seconds as m:ss, the seconds floored (a call's countdown, the money board's next wave). Below zero the minutes go
 * negative while the seconds stay at 00 (the callers never pass one). */
export const mmssFloor = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Seconds as m:ss, rounded up to the whole second and never below 0:00 (the wave board's strip: 39.2 s left reads
 * 0:40). */
export const mmssCeil = (s: number): string => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** Seconds as m:ss, rounded to the nearest whole second and never below 0:00 (the result sheet's time): the time is
 * rounded first, then split, so 59.6 s reads 1:00 (it read 0:00 until the owner's fix of 2026-12-06). */
export const mmssRound = (s: number): string => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
