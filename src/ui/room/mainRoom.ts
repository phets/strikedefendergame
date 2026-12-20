/**
 * The game's main screen's room (in the strike video game; the owner, 2026-12-20: "the main screen room can go into
 * main and become the game's main screen"): the operations room with no flag, the old sand table in its Zarges case
 * only when the page asks for it (`?room=table`).
 *
 * @module
 */

/** The main screen's room for the page's `room` flag `flag` (null: none given): the operations room, the default,
 * unless the page asks for the old sand table (`?room=table`). */
export function roomAsked(flag: string | null): 'ops' | 'table' {
  return flag === 'table' ? 'table' : 'ops';
}
