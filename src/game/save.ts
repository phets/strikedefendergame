/**
 * The save (a video game; OL1): the player's progress (src/rules/progress.ts) kept under one key of the browser's
 * storage. A save that does not parse, or of another version, starts a new game and is kept aside under `BAD_KEY`, never
 * lost. The storage is handed in, so the tests use a plain map.
 *
 * @module
 */
import { newProgress, parseProgress, type Progress } from '../rules/progress';

/** The storage key of the progress. */
export const SAVE_KEY = 'strikedefender.progress.v1';
/** Where a save that could not be read is kept aside. */
export const BAD_KEY = `${SAVE_KEY}.unread`;

/** What the save needs of a storage (the browser's localStorage has it). */
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The progress saved in `store`, or a new game with `start` unlocked (a save that could not be read kept aside). */
export function loadProgress(store: Store, start: readonly string[]): Progress {
  const text = store.getItem(SAVE_KEY), p = parseProgress(text);
  if (p) return p;
  if (text) store.setItem(BAD_KEY, text);
  return newProgress(start);
}

/** Progress `p` written to `store`. */
export const saveProgress = (store: Store, p: Progress): void => store.setItem(SAVE_KEY, JSON.stringify(p));
