/**
 * The mission's clock (in the strike video game: the battle's 12-hour watch, src/ui/stopwatch.ts): the time of day the
 * watch shows, worked out from the mission's own data so the wave its briefing times arrives on the watch at the
 * briefed time (the owner, 2026-12-14: "the wave arrives after 8 minutes, but in the briefing we say it arrives at
 * 0800, the mission would start at 0752"). Pure: the rules are not touched, the watch reads game time plus the start.
 *
 * - **The briefed time** is the battle's hour (`look.hour`, local summer time) in Zulu, on the hour: the briefings
 *   are typed in Zulu (src/ui/board/briefLayout.ts dtgOf, two hours before it), and their "ABOUT 08:00" is it.
 * - **The briefed wave** is the one the briefing names: the mission's first counter-attack column, else the first
 *   column of its push, else its first wave. Only the mission's own list counts: an act's waves come when the player's
 *   ground is reached, at no time the data can say.
 * - **The start** is the briefed time less the game time that wave is due (its `first`, then each wave's `before`,
 *   the mission's `every` when absent, 0 for one sent `with` the one before: src/rules/mission.ts, src/rules/step.ts).
 *
 * @module
 */
import type { Mission } from '../rules/mission';

/** Seconds in an hour, and in the watch's twelve. */
const HOUR_S = 3600, DIAL_S = 12 * HOUR_S;
/** Local summer time in 1985 West Germany, hours ahead of Zulu. */
const CEST_H = 2;
/** The battle's hour when a mission sets none (src/ui/board/briefLayout.ts's). */
const HOUR_DEFAULT = 10;

/** The hour the briefing times its wave at, Zulu: the battle's own hour (`look.hour`, local) less two. */
export const briefedHourZ = (m: Pick<Mission, 'look'>): number => (m.look?.hour ?? HOUR_DEFAULT) - CEST_H;

/** The wave of mission `m` its briefing times: its first counter-attack, else the first of its push, else its first. */
function briefedWave(m: Pick<Mission, 'waves'>): number {
  const list = m.waves.list, counter = list.findIndex(q => q.counter), push = list.findIndex(q => q.push);
  return counter >= 0 ? counter : push >= 0 ? push : 0;
}

/** The game time wave `n` of mission `m` is due, s, as its schedule stands (no early call). */
function waveDueS(m: Pick<Mission, 'waves'>, n: number): number {
  const w = m.waves;
  let t = w.first;
  for (let k = 1; k <= n; k++) { const q = w.list[k]; t += q?.with ? 0 : q?.before ?? w.every; }
  return t;
}

/** The watch's time of day at the battle's start (game time 0), s after midnight Zulu. */
export const clockStartS = (m: Pick<Mission, 'look' | 'waves'>): number => briefedHourZ(m) * HOUR_S - waveDueS(m, briefedWave(m));

/** The watch's start for a battle's mission `m` (clockStartS), or, for a battle with none (the balance table's own),
 * the default hour itself. */
export const clockStartOf = (m: Pick<Mission, 'look' | 'waves'> | undefined): number => (m ? clockStartS(m) : (HOUR_DEFAULT - CEST_H) * HOUR_S);

/** The watch's hands at game time `t` from a start of `startS`: hours on the 12-hour dial, minutes, seconds (each
 * with its fraction, so the hands sweep), and the time as HH:MM:SS. */
export function clockAt(startS: number, t: number): { h: number; m: number; s: number; text: string } {
  const day = (((startS + t) % (2 * DIAL_S)) + 2 * DIAL_S) % (2 * DIAL_S), s = day % 60, m = (day / 60) % 60, h = (day / HOUR_S) % 12;
  const two = (v: number) => String(Math.floor(v)).padStart(2, '0');
  return { h, m, s, text: `${two(day / HOUR_S)}:${two(m)}:${two(s)}` };
}
