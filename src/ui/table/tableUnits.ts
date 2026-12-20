/**
 * The UNITS sheet at the table (in the strike video game, a 1985 tower defence on a painted sand table; the owner,
 * 2026-12-17: in the operations room, `?room=ops`, units are bought from a UNITS sheet on the middle screen, picked
 * there and then placed on the map): the left screen's list's UNITS, the roster's sheet (src/ui/board/unitsLayout.ts)
 * laid from the chapter's model (its funds, its offers as the progress has them), bought from with the Zarges tray's
 * own buy (src/ui/table/tableInput.ts `buy`: the table's controls, src/game/tableControls.ts buy, the rule
 * src/rules/progress.ts buyOffer, the progress saved). Nothing of the tray's rule is copied here.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import type { Slide } from '../board/boardLayout';
import { offerOfWord, unitsFocusOf, unitsSlide } from '../board/unitsLayout';

/** What the sheet reads and acts on: the chapter's model now, and the tray's buy of an offer. */
interface UnitsParts { model(): ChapterModel; buy(offer: string): void }

/** The UNITS sheet over `p`. */
export function createTableUnits(p: UnitsParts) {
  return {
    /** The sheet as it is now, word `shown` underlined. */
    slide: (shown: string | null = null): Slide => { const m = p.model(); return unitsSlide(m.offers, m.currency, shown); },
    /** The word the keys start on, as the sheet is now. */
    focus: (): string => unitsFocusOf(p.model().offers),
    /** Word `id` pressed: a unit's buys it as the tray's label did (the rule refuses one too dear or owned). */
    press(id: string): void {
      const offer = offerOfWord(id);
      if (offer) p.buy(offer);
    },
  };
}
