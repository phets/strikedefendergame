/**
 * The plain chapter screen's keys (a video game's menu, src/ui/outer/outerScreens.ts, where the 3D table is missing), a
 * listener of src/ui/keymap.ts: a digit plays that mission if it is open, while the screen is shown; never held, nor
 * with Alt, Ctrl or Meta.
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** The chapter screen's keys: `isShown`, its missions in their keys' order, and `play`. */
export function chapterKeys(p: { isShown(): boolean; missions(): readonly { id: string; isOpen: boolean }[]; play(id: string): void }): KeyListener {
  return {
    down(e) {
      if (!p.isShown() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const t = p.missions()[Number(e.key) - 1];
      if (t?.isOpen) p.play(t.id);
    },
  };
}
