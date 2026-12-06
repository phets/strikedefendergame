/**
 * The chapter table's keys (a video game's menu table, src/ui/table/tableScreen.ts), a listener of src/ui/keymap.ts:
 * Escape drops the upgrade tree up, else goes back (the seat to the room, the table to its seat); in the room a digit
 * sits at that chapter; at the table Enter or Space starts the mission picked, a digit that mission if it is open. None
 * while the table is not drawn or busy, held, or with Alt, Ctrl or Meta.
 *
 * @module
 */
import type { KeyListener } from '../keymap';

/** What the table's keys read and move. */
interface TableKeyParts {
  /** Drawn and not busy (a move or a dive under way). */
  isLive(): boolean;
  view(): 'table' | 'room' | 'seat';
  hasTree(): boolean;
  dropTree(): void;
  back(): void;
  seatCount(): number;
  toSeat(k: number): void;
  picked(): string | null;
  missions(): readonly { id: string; isOpen: boolean }[];
  start(id: string): void;
}

/** The table's keys over `p`. */
export function tableKeys(p: TableKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isLive() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      const view = p.view(), picked = p.picked();
      if (e.key === 'Escape') { if (p.hasTree()) p.dropTree(); else p.back(); }
      else if (view === 'room') { const k = Number(e.key) - 1; if (k >= 0 && k < p.seatCount()) p.toSeat(k); }
      else if (view === 'table' && (e.key === 'Enter' || e.key === ' ') && picked) { e.preventDefault(); p.start(picked); }
      else if (view === 'table') { const t = p.missions()[Number(e.key) - 1]; if (t?.isOpen) p.start(t.id); }
    },
  };
}
