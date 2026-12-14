/**
 * The case chooser's keys (a video game's chapter screen, src/ui/table/tableScreen.ts), a listener of src/ui/keymap.ts:
 * a digit hatches that mission's area on the slide and brings its briefing down on the wall (no key starts one from the
 * table: the owner, 2026-12-07; the briefing's START does, src/ui/table/tableBrief.ts). Escape is the ESC menu's (src/ui/board/boardKeys.ts pauseKeys: its CHAPTERS sheet is the map's
 * menu; BACK on a briefing). None while the case is not drawn or busy (the opening, a dive), held, or with Alt, Ctrl or
 * Meta; no digit while the menu is up (a briefing up takes one: another mission's briefing).
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** What the table's keys read and move. */
interface TableKeyParts {
  /** Drawn, the case open and nothing under way (the opening, a dive). */
  isLive(): boolean;
  missions(): readonly { id: string; isOpen: boolean }[];
  /** Hatches a mission's area (its pick) and brings its briefing down. */
  pick(id: string): void;
  /** Whether the ESC menu is up on the wall (a briefing is not). */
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
