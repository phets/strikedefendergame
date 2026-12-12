/**
 * The case chooser's keys (a video game's chapter screen, src/ui/table/tableScreen.ts), a listener of src/ui/keymap.ts:
 * a digit hatches that mission's area on the slide (no key starts one: the owner, 2026-12-07; a second press on the
 * hatched area does); Escape puts the map's menu up on the wall's screen, or takes it away (the owner, 2026-12-12: "Map
 * choice will be controlled from a menu on the wall"). None while the case is not drawn or busy (the opening, a dive),
 * held, or with Alt, Ctrl or Meta; no digit while the menu is up.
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
  /** The map's menu on the wall put up or taken away, and whether it is up. */
  menu(): void;
  isMenuUp(): boolean;
}

/** The table's keys over `p`. */
export function tableKeys(p: TableKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isLive() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.code === 'Escape') { e.preventDefault(); p.menu(); return true; }
      if (p.isMenuUp()) return;
      const t = p.missions()[Number(e.key) - 1];
      if (t) p.pick(t.id);
    },
  };
}
