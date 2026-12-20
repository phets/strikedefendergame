/**
 * The UNITS sheet (in the strike video game, a 1985 tower defence on a painted sand table; the owner, 2026-12-17: in
 * the operations room, `?room=ops`, units are bought from a UNITS sheet on the middle screen, the Zarges case's foam
 * tray gone). Reached from the left screen's list, UNITS (src/ui/board/escMenu.ts). Pure, in the sheet's millimetres
 * (boardLayout.ts uOfMm, vOfMm), in the upgrade sheets' style (upgradeLayout.ts).
 *
 * - **Head:** UNITS lettered, a ruled line under it.
 * - **The roster** in the tray's order, in two columns of four parted by a ruled line: each unit's name lettered (as
 *   its DYMO label had it) and its price lettered at the column's end, or a tick once owned; what it does typed under
 *   its name. A unit not owned is a word to press (it buys it, by the tray's own rule: src/ui/table/tableInput.ts
 *   `buy`); its price struck through while the funds do not pay for it.
 * - **Foot:** FUNDS lettered on the left, BACK lettered on the right.
 *
 * No instruction text anywhere (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import type { OfferTile } from '../../game/outerModel';
import { HANDS, mmV, uOfMm, vOfMm, widthOf, wordAt, writingAt, type Item, type Slide } from './boardLayout';

/** What each unit does, one typed line (from the roster's rows, src/balance.json about_assets); a unit without one
 * shows its name alone. */
const ABOUT: Readonly<Record<string, string>> = {
  hog: 'STRAFES A LANE OF GROUND', light: 'FOUR 105 MM SHELLS', heavy: 'TWELVE 203 MM SHELLS',
  viper: 'GUIDED MISSILE, ONE TARGET', pig: 'TEN BOMBS IN A STICK, LOW', cobra: 'WIRE-GUIDED MISSILES',
  weasel: 'HUNTS AIR DEFENCE', buff: 'CARPET OF BOMBS FROM HIGH',
};

/** The sheet's places, mm on the A4: the margins; UNITS's baseline, the ruled line under it; the two
 * columns' lefts and the ruled line between them (x, its top and foot); a unit's name's first baseline, the step down
 * to the next, what it does's drop under its name; a column's right (the price's end), FUNDS's and BACK's baseline (the foot: the
 * projector's light falls off at the sheet's top corners). Names and
 * prices lettered (read from the gallery), what a unit does typed under its name. */
const UN = { left: 24, right: 273, title: 30, rule: 40, cols: [24, 154], split: 148.5, splitTop: 50, splitFoot: 180, first: 64, step: 34, about: 10, colW: 117, foot: 198 } as const;

/** The units in a column (the roster's first half in the left one, the rest in the right). */
const PER_COL = 4;
/** A unit's word's id on the sheet. */
export const unitWordOf = (id: string): string => `unit:${id}`;

/** The offer a word of the sheet buys (null: another word). */
export const offerOfWord = (word: string): string | null => (word.startsWith('unit:') ? word.slice('unit:'.length) : null);

/** A unit's name on the sheet: its DYMO label's (src/ui/table/tableScene.ts). */
const unitNameOf = (id: string): string => id.replace(/-/g, ' ').toUpperCase();

/** The UNITS sheet for the chapter's offers `offers` and funds `funds`, word `shown` underlined (none: none). */
export function unitsSlide(offers: readonly OfferTile[], funds: number, shown: string | null = null): Slide {
  const U = UN, items: Item[] = [], controls: string[] = [], cap = HANDS.lettered.capMm, mmU = uOfMm(1) - uOfMm(0);
  items.push(writingAt('UNITS', 'lettered', U.left, U.title), writingAt(`FUNDS ${funds}`, 'lettered', U.left, U.foot));
  items.push({ kind: 'rule', u0: uOfMm(U.left), v0: vOfMm(U.rule), u1: uOfMm(U.right), v1: vOfMm(U.rule), ink: 'black' });
  items.push({ kind: 'rule', u0: uOfMm(U.split), v0: vOfMm(U.splitTop), u1: uOfMm(U.split), v1: vOfMm(U.splitFoot), ink: 'black' });
  offers.forEach((o, k) => {
    const x = U.cols[Math.min(1, Math.floor(k / PER_COL))]!, y = U.first + (k % PER_COL) * U.step, end = x + U.colW;
    const id = unitWordOf(o.id), name = unitNameOf(o.id), about = ABOUT[o.id];
    if (o.isHad) items.push(writingAt(name, 'lettered', x, y));
    else { items.push(wordAt(id, name, 'lettered', x, y, { chosen: id === shown })); controls.push(id); }
    if (about) items.push(writingAt(about, 'typed', x, y + U.about));
    if (o.isHad) { items.push({ kind: 'tick', u: uOfMm(end - 4), v: vOfMm(y - cap / 2), size: mmV(7), ink: 'black' }); return; }
    const price = `${o.price}`;
    items.push(writingAt(price, 'lettered', end, y, { align: 'right' }));
    // (Too dear: struck through, as the upgrade sheets' BUY is.)
    if (!o.canBuy) {
      const w = widthOf(price, 'lettered') / mmU, mid = y - cap / 2;
      items.push({ kind: 'rule', u0: uOfMm(end - w - 2), v0: vOfMm(mid + 1.5), u1: uOfMm(end + 2), v1: vOfMm(mid - 1.5), ink: 'black' });
    }
  });
  items.push(wordAt('back', 'BACK', 'lettered', U.right - widthOf('BACK', 'lettered') / mmU, U.foot));
  controls.push('back');
  return { items, controls };
}

/** The word the keys start on: the first unit the funds pay for, else BACK. */
export function unitsFocusOf(offers: readonly OfferTile[]): string {
  const o = offers.find(q => !q.isHad && q.canBuy);
  return o ? unitWordOf(o.id) : 'back';
}
