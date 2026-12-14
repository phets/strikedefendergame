/**
 * What the battle's watch shows (a video game's HUD; the owner's 12-hour watch of 2026-12-14): plain data from the
 * clock and the mission's clock (src/ui/missionClock.ts), for the watch's hands and the checks. It shows the time of
 * day, nothing else: no wave's number, nothing counting down to a wave (the owner: "There has to be no countdown to
 * enemy waves").
 *
 * @module
 */
import { clockAt } from './missionClock';

/** The watch for one frame: the time as HH:MM:SS; its hands' turns (each 0 to 1 from the 12, clockwise: the hour's
 * on the 12-hour dial, the minute's, the second's), stepping a whole second at a time as a quartz watch's; the speed
 * as the readout writes it; whether the clock is stopped (paused, the battle not lost). */
interface WatchLook { time: string; hour: number; minute: number; second: number; speed: string; isStopped: boolean }

/** The speed as the readout writes it. */
const speedText = (s: number): string => (s === 0.5 ? '×½' : `×${s}`);

/** The watch's look at game time `time` from the mission's clock start `startS` (s after midnight), for the clock's
 * `speed` and pause and the battle lost or not. */
export function watchLook(time: number, startS: number, speed: number, isPaused: boolean, isLost: boolean): WatchLook {
  const c = clockAt(startS, Math.floor(Math.max(0, time)));
  return { time: c.text, hour: c.h / 12, minute: c.m / 60, second: c.s / 60, speed: speedText(speed), isStopped: isPaused && !isLost };
}
