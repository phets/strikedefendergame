/**
 * The case chooser's keys (a video game's chapter screen, src/ui/table/tableScreen.ts), a listener of src/ui/keymap.ts:
 * a digit hatches that mission's area on the slide (no key starts one: the owner, 2026-12-07; a second press on the
 * hatched area does). Escape is the ESC menu's (src/ui/board/boardKeys.ts pauseKeys: its CHAPTERS sheet is the map's
 * menu). None while the case is not drawn or busy (the opening, a dive), held, or with Alt, Ctrl or Meta; no digit while
 * the menu is up.
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** What the table's keys read and move. */
interface TableKeyParts {
  /** Drawn, the case open and nothing under way (the opening, a dive). */
  isLive(): boolean;
  missions(): readonly { id: string; isOpen: boolean }[];
  /** Hatches a mission's area (its pick). */
  pick(id: string): void;
  /** Whether the ESC menu is up on the wall. */
  isMenuUp(): boolean;
}

/** The table's keys over `p`. */
export function tableKeys(p: TableKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isLive() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (p.isMenuUp()) return;
      const t = p.missions()[Number(e.key) - 1];
      if (t) p.pick(t.id);
    },
  };
}
