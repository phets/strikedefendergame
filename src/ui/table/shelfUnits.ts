/**
 * The chapter table's shelf as units (a video game; the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES. This way
 * the vehicle stand along the bottom must hold exactly the 8 different units we have today"): one stand per unit type,
 * in the shop's order. A unit the shop sells keeps its offer (bought on a press, as before); a unit the shop only
 * upgrades (the HOG, the player's from the start) gets a stand of its own, owned. Offers that are no unit (the extra
 * stand) and upgrade offers (another card, another weapon) are left off the shelf's view: Gameplay takes them out of the
 * shop's data in its own PR. Pure.
 *
 * @module
 */
import type { OfferTile } from '../../game/outerModel';

/** The shelf's stands from the chapter's offers `offers`: `unitOf` an offer's unit type (its asset row's id), `hasModel`
 * whether a unit has a model to stand on the shelf. */
export function shelfUnits(offers: readonly OfferTile[], unitOf: (o: OfferTile) => string, hasModel: (unit: string) => boolean): OfferTile[] {
  const stands: OfferTile[] = [], seen = new Set<string>();
  // (A unit the shop sells stands as its offer wherever an upgrade of it comes first.)
  const sold = new Map(offers.filter(o => o.kind !== 'upgrade').map(o => [unitOf(o), o] as const));
  for (const o of offers) {
    const unit = unitOf(o);
    if (!hasModel(unit) || seen.has(unit)) continue;
    seen.add(unit);
    // (A unit only upgraded here is the player's already: its stand owned, nothing to buy.)
    stands.push(sold.get(unit) ?? { id: unit, kind: 'unit', price: 0, isHad: true, canBuy: false, asset: unit });
  }
  return stands;
}
