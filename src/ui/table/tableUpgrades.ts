/**
 * The upgrade sheet at the table (in the strike video game, a 1985 tower defence on a painted sand table; the owner,
 * 2026-12-14, "HOG only first"): the table's ESC list's UPGRADES, the HOG's sheet (src/ui/board/upgradeLayout.ts) laid
 * from the chapter's model (its funds, the HOG's tree as the progress has it) and bought from with the table's controls
 * (src/game/tableControls.ts buyTree: the progress saved). A purchase is shown on the case as one is (chapterTable.ts
 * `show`), and the hatched mission's battle laid ahead again at the progress after it.
 *
 * @module
 */
import { TREES } from '../../missions';
import type { Balance } from '../../rules/spec';
import balanceTable from '../../balance.json';
import { nodeWordOf, SHEET_UNITS, upgradeModelOf, upgradeSlide } from '../board/upgradeLayout';
import type { Slide } from '../board/boardLayout';
import { modelAt, type TableParts } from './tableState';

/** The units' own figures, before any upgrade (the effects' "before" and "after" are laid over it). */
const BASE = balanceTable as unknown as Balance;

/** The sheet's unit: the one unit with a sheet (the owner: the HOG first; the others wait for his call). */
const UNIT = SHEET_UNITS[0]!;

/** The upgrade sheet over the screen's parts `p` (null where the game has no tree for its unit). */
export function createTableUpgrades(p: TableParts) {
  const tree = TREES.find(t => t.asset === UNIT);
  if (!tree) return null;
  const modelNow = (shown: string | null) => {
    const m = modelAt(p.st), view = m.trees.find(t => t.asset === UNIT)!;
    return upgradeModelOf(tree, view, m.currency, BASE, shown ?? undefined);
  };
  return {
    slide: (shown: string | null): Slide => upgradeSlide(modelNow(shown)),
    /** Word `id` pressed with node `shown` in view: a node put in view; BUY (the node in view, on its path) or REFIT
     * (to its path). The node in view after it. */
    press(id: string, shown: string | null): string | null {
      const m = modelNow(shown);
      const node = [m.standard, ...m.paths.flatMap(q => q.nodes)].find(n => nodeWordOf(n.id) === id);
      if (node) return node.id;
      if ((id === 'buy' || id === 'refit') && m.action?.id === id && m.action.canPay) {
        const path = m.paths.find(q => q.nodes.some(n => n.id === m.shown))?.id ?? 'a', chapter = modelAt(p.st).id;
        const next = p.st.controls.buyTree?.(UNIT, id === 'refit' ? 'refit' : path, chapter);
        if (next) {
          p.table.show(next);
          // (The hatched mission's battle laid ahead again: the one laid before it is of the table before the purchase.)
          if (p.st.picked) p.st.controls.pick(p.st.picked);
        }
      }
      return m.shown;
    },
    /** Every node's sheet, as it is now, for the ESC menu to paint ahead (a press on a node then lays kept marks). */
    ahead(): Slide[] {
      const m = modelNow(null);
      return [m.standard, ...m.paths.flatMap(q => q.nodes)].map(n => upgradeSlide(modelNow(n.id)));
    },
  };
}
