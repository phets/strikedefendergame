/**
 * The unit shelf's keys (a video game's HUD, src/ui/shelf/shelf.ts, its store src/ui/shelf/storeUi.ts), each a
 * listener of src/ui/keymap.ts: Escape closes the open store and takes the key; R opens and closes the store while a
 * stand is empty; a digit picks that unit.
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** The store's key: Escape while it is open closes it, and nothing after it hears the key. */
export function storeKeys(p: { isOpen(): boolean; close(): void }): KeyListener {
  return { down: e => { if (e.code !== 'Escape' || !p.isOpen()) return false; p.close(); return true; } };
}

/** The shelf's keys: R (not with Ctrl or Meta) toggles the store while `canStore`; the digit k picks the unit k when
 * there are more than k (`count`). */
export function shelfKeys(p: { canStore(): boolean; toggleStore(): void; count(): number; pick(k: number): void }): KeyListener {
  return {
    down(e) {
      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && p.canStore()) p.toggleStore();
      const k = Number(e.key) - 1;
      if (k >= 0 && k < p.count()) p.pick(k);
    },
  };
}
