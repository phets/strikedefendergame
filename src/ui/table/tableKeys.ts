/**
 * The chapter table's keys (a video game's menu table, src/ui/table/tableScreen.ts), a listener of src/ui/keymap.ts:
 * Escape drops the upgrade tree up, else goes back (a mission to its table, the table to the chooser); on the chooser a
 * digit presses that chapter's dossier; at the table a digit zooms to that mission (no key starts one: the owner, 2026-12-07). None
 * while the table is not drawn or busy, held, or with Alt, Ctrl or Meta.
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** What the table's keys read and move. */
interface TableKeyParts {
  /** Drawn and not busy (a move or a dive under way). */
  isLive(): boolean;
  view(): 'table' | 'chooser';
  hasTree(): boolean;
  dropTree(): void;
  back(): void;
  seatCount(): number;
  /** Presses dossier `k` on the chooser. */
  choose(k: number): void;
  missions(): readonly { id: string; isOpen: boolean }[];
  /** Zooms to a mission (no key starts one: the owner, 2026-12-07; only the start strip does). */
  pick(id: string): void;
}

/** The table's keys over `p`. */
export function tableKeys(p: TableKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isLive() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const view = p.view();
      if (e.key === 'Escape') { if (p.hasTree()) p.dropTree(); else p.back(); }
      else if (view === 'chooser') { const k = Number(e.key) - 1; if (k >= 0 && k < p.seatCount()) p.choose(k); }
      else if (view === 'table') { const t = p.missions()[Number(e.key) - 1]; if (t) p.pick(t.id); }
    },
  };
}
