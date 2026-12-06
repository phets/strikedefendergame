/**
 * What the audio has played, by name (a video game's audio): the last 200 sounds, the newest last, read by the headless
 * checks as `window.__audio.heard`, never by the game.
 *
 * @module
 */

/** The sounds played, by name, the newest last (the last 200). */
export const heardLog: string[] = [];

/** Notes that sound `name` was played. */
export function noteHeard(name: string): void {
  heardLog.push(name);
  if (heardLog.length > 200) heardLog.shift();
}
