/**
 * The game's keys in one place (in the strike video game): every listener of the page's keys, the screens it lives in,
 * the keys it acts on, and the order a pressed key is offered to them. One registry hears the page's keys and offers
 * each to the listeners bound to it, in `KEYMAP`'s order, whatever order the screens set them up in.
 *
 * The order has two halves, as the page's own listeners had: the `first` rows hear a key before anything else on the
 * page (the capture phase), and one of them may take it, so that nothing after it hears it (`down` returns true); the
 * `last` rows hear it after the page's elements (the bubble phase: a key typed in the balance table never reaches them).
 * A key released (`up`) is offered to every listener in the same order, and none takes it.
 *
 * A new key: add its code to its row (or a new row where its order puts it), and name in `shares` every row of the same
 * screen that acts on the same code on purpose; `tests/keymap.test.ts` fails on a code two rows of a screen claim
 * without saying so. No row uses the Alt key (it opens the browser's menus).
 *
 * @module
 */

/** Where a listener lives: every page of the game, the chapter table, the battle, the plain chapter screen (no
 * WebGPU table), the look's trial pages (src/dev/look/lookGame.ts, patchPage.ts). */
type KeyScope = 'page' | 'table' | 'battle' | 'chapter' | 'trial';

/** Every scope live together on each screen. */
export const SCREENS: Readonly<Record<string, readonly KeyScope[]>> = {
  table: ['page', 'table'],
  battle: ['page', 'battle'],
  chapter: ['page', 'chapter'],
  trial: ['trial'],
};

/** One listener: its id, the screens it lives in, its half of the order, the codes it acts on (`*`: every key, while
 * it is open), the rows it shares a code with on purpose, and what it does. */
export interface KeyRow {
  id: string;
  scopes: readonly KeyScope[];
  phase: 'first' | 'last';
  codes: readonly string[];
  shares?: readonly string[];
  does: string;
}

/** The digit keys 1 to 9 (the shelf, the table and the chapter screen read the key's character, `e.key`). */
const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'] as const;

/** Every listener of the page's keys, in the order a key is offered to them. */
export const KEYMAP = [
  { id: 'result', scopes: ['battle'], phase: 'first', codes: ['Enter', 'NumpadEnter', 'KeyM', 'KeyN'], shares: ['audio', 'pause'],
    does: 'src/ui/board/boardKeys.ts: while the result is on the wall\'s screen, Enter plays the mission again, M goes back to the map, N plays the next mission (before M mutes)' },
  { id: 'audio', scopes: ['page'], phase: 'first', codes: [...DIGITS, 'KeyR', 'KeyM', 'Minus', 'Equal'], shares: ['shelf', 'table', 'chapter', 'pause'],
    does: 'src/audio/audio.ts: any key starts the sound; a digit latches as a card, R as a tile; M mutes, - and = step the volume' },
  { id: 'orderDrag', scopes: ['battle'], phase: 'first', codes: ['Escape'], shares: ['store', 'pause', 'watch'],
    does: 'src/ui/orderInput.ts: Escape during a call\'s drag cancels it, and only that' },
  { id: 'store', scopes: ['battle'], phase: 'first', codes: ['Escape'], shares: ['pause', 'watch'],
    does: 'src/ui/shelf/storeUi.ts: Escape while the store is open closes it, and only that' },
  { id: 'brief', scopes: ['table'], phase: 'first', codes: ['Enter', 'NumpadEnter', 'Escape', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], shares: ['pause'],
    does: 'src/ui/table/tableBrief.ts: while a mission\'s briefing is on the wall\'s screen, Enter presses the choice (START first), Escape and Backspace BACK (the screen up), the arrows move the choice' },
  { id: 'pause', scopes: ['table', 'battle'], phase: 'first', codes: ['Escape', 'Space', 'KeyP', 'Enter', 'NumpadEnter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Minus', 'Equal', '*'], shares: ['watch', 'table'],
    does: 'src/ui/board/boardKeys.ts: Escape pulls the wall\'s screen down with the ESC menu (the battle held); while open every key is its own: Escape back one sheet (on the list, up again), Space, P up again, the arrows move the focus, - and = the volume, Enter presses' },
  { id: 'balance', scopes: ['page'], phase: 'last', codes: ['F2'],
    does: 'src/ui/balancePanel.ts: F2 shows and hides the balance table' },
  { id: 'style', scopes: ['page'], phase: 'last', codes: ['F4'],
    does: 'src/ui/style.ts: F4 steps to the next style' },
  { id: 'table', scopes: ['table'], phase: 'last', codes: [...DIGITS],
    does: 'src/ui/table/tableKeys.ts: a digit hatches that mission on the mission slide of the case chooser (none while the ESC menu is up)' },
  { id: 'liveReadout', scopes: ['table'], phase: 'last', codes: ['Backquote'],
    does: 'src/ui/room/roomLiveDev.ts: the ops room\'s live mode only (?room=ops&live=1), ` shows and hides the frame-time readout' },
  { id: 'camera', scopes: ['battle', 'trial'], phase: 'last', codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD'],
    does: 'src/ui/camera.ts: W, A, S, D pan while held' },
  { id: 'shelf', scopes: ['battle'], phase: 'last', codes: ['KeyR', ...DIGITS],
    does: 'src/ui/shelf/shelf.ts: R opens and closes the store while a stand is empty; a digit picks that unit' },
  { id: 'watch', scopes: ['battle'], phase: 'last', codes: ['KeyP', 'Space', 'BracketLeft', 'BracketRight', 'Escape'],
    does: 'src/ui/stopwatchInput.ts: P and Space press the crown, [ normal speed, ] fast; Escape sinks the menu pusher' },
  { id: 'chapter', scopes: ['chapter'], phase: 'last', codes: [...DIGITS],
    does: 'src/ui/outer/outerScreens.ts: a digit plays that mission on the plain chapter screen' },
  { id: 'trialPause', scopes: ['trial'], phase: 'last', codes: ['KeyP'],
    does: 'src/dev/look/lookGame.ts: P pauses and resumes the trial' },
] as const satisfies readonly KeyRow[];

/** A listener's id in `KEYMAP`. */
export type KeyOwner = (typeof KEYMAP)[number]['id'];

/** A listener's keys: `down` hears each key pressed and returns true to take it (no later listener hears it, the page's
 * elements included); `up` hears each key released. */
export interface KeyListener {
  down?(e: KeyboardEvent): boolean | void;
  up?(e: KeyboardEvent): void;
}

/** What the registry listens on: the page's window, or a test's stand-in. */
type KeyTarget = Pick<EventTarget, 'addEventListener'>;

/** A listener bound: its place in `KEYMAP`, and whether it has been unbound (a listener unbound while a key is being
 * offered is skipped, as the page skips a listener removed during an event). */
interface Bound { rank: number; phase: 'first' | 'last'; keys: KeyListener; isGone: boolean }

/** A registry of keys on `target`: `bind` binds a listener of `KEYMAP` until `signal` aborts. Its two page listeners are
 * added at the first bind. */
export function createKeyRegistry(target: KeyTarget): { bind(id: KeyOwner, keys: KeyListener, signal?: AbortSignal): void } {
  let bound: Bound[] = [], isListening = false;
  /** Offers the event `e` of `type` to every listener of `phase`, in order. */
  const offer = (phase: 'first' | 'last', type: 'down' | 'up', e: KeyboardEvent) => {
    for (const b of bound.filter(x => x.phase === phase)) {
      if (b.isGone) continue;
      if (type === 'up') { b.keys.up?.(e); continue; }
      if (b.keys.down?.(e) === true) { e.stopImmediatePropagation(); return; }
    }
  };
  const listen = () => {
    for (const phase of ['first', 'last'] as const) {
      const capture = phase === 'first';
      target.addEventListener('keydown', e => offer(phase, 'down', e as KeyboardEvent), { capture });
      target.addEventListener('keyup', e => offer(phase, 'up', e as KeyboardEvent), { capture });
    }
    isListening = true;
  };
  return {
    bind(id, keys, signal) {
      if (signal?.aborted) return;
      if (!isListening) listen();
      const rank = KEYMAP.findIndex(r => r.id === id), b: Bound = { rank, phase: KEYMAP[rank]!.phase, keys, isGone: false };
      // (Kept in KEYMAP's order, the bind order within a row: a fresh array, so a key being offered keeps its list.)
      bound = [...bound, b].sort((x, y) => x.rank - y.rank);
      signal?.addEventListener('abort', () => { b.isGone = true; bound = bound.filter(x => x !== b); });
    },
  };
}

/** The page's registry, made at its first use (one a window: a test's stand-in window has its own). */
const pageKeys = new WeakMap<object, ReturnType<typeof createKeyRegistry>>();

/** Binds `keys` as the `KEYMAP` listener `id` on the page until `signal` aborts. */
export function bindKeys(id: KeyOwner, keys: KeyListener, signal?: AbortSignal): void {
  let keysOf = pageKeys.get(window);
  if (!keysOf) { keysOf = createKeyRegistry(window); pageKeys.set(window, keysOf); }
  keysOf.bind(id, keys, signal);
}
