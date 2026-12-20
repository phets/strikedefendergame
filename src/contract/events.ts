/**
 * The page's `strike:*` events, typed (the code review's C14, F-M7): one map of every event's name to what it carries,
 * and `emitStrike` / `onStrike` over the window, so a misspelt name or a wrong detail is a type error instead of an
 * event nobody hears. The events are still plain window events (the headless tools in `tools/` listen to them by name).
 *
 * @module
 */

/** Every `strike:*` event and its detail (`undefined`: a bare event). */
export interface StrikeEvents {
  /** The battle's picture has landed (the look's fade from the table done, or a battle's first frame without one):
   * the HUD comes in. `at`: performance.now() then. */
  'strike:landed': { at: number };
  /** A press the game refused (a card not ready, a call it can't make): the denied click sounds. */
  'strike:refused': undefined;
  /** A unit seated on the shelf as it reloads: the seat's latch sounds. */
  'strike:seat': undefined;
  /** A chapter unlocked on the chooser: which, and the beat of its seal, print, string and label (room.ts UNLOCK), s. */
  'strike:unlock': { chapter: string | null; beat: { lock: readonly [number, number]; lamp: readonly [number, number]; sheet: readonly [number, number]; board: number } };
  /** A chapter's sand map rising out of the endless table (its dossier chosen) or sinking back into it (to the
   * chooser): the table's mechanism sounds. */
  'strike:table': { move: 'rise' | 'sink' };
  /** A projector's lamp switched on in the ops room's opening (src/ui/table/tableOpening.ts): its switch's click. */
  'strike:lamp': { lamp: 'left' | 'table' };
  /** A part of the watch pressed. */
  'strike:watch': { part: string };
}

/** A `strike:*` event's name. */
type StrikeEvent = keyof StrikeEvents;

/** Sends event `name` on the window, with `detail` when it carries one (a bare `Event` when it carries none). */
export function emitStrike<K extends StrikeEvent>(name: K, ...detail: StrikeEvents[K] extends undefined ? [] : [StrikeEvents[K]]): void {
  window.dispatchEvent(detail.length ? new CustomEvent(name, { detail: detail[0] }) : new Event(name));
}

/** Calls `fn` with event `name`'s detail each time it is sent on `target` (the window by default); `options` as
 * addEventListener's (`once`, `signal`). */
export function onStrike<K extends StrikeEvent>(name: K, fn: (detail: StrikeEvents[K]) => void, options: AddEventListenerOptions & { target?: EventTarget } = {}): void {
  const { target = window, ...rest } = options;
  target.addEventListener(name, e => fn((e as CustomEvent<StrikeEvents[K]>).detail), rest);
}
