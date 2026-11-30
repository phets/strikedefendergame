/**
 * The chapter table's shelf as units (a video game; the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES ... the
 * vehicle stand along the bottom must hold exactly the 8 different units we have today"): one stand per unit type,
 * sold units as their offers, a unit only upgraded as its own owned stand, no extra-stand or upgrade cards.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type { OfferTile } from '../src/game/outerModel';
import { shelfUnits } from '../src/ui/table/shelfUnits';
import geisa from '../src/missions/geisa/chapter.json';

const offer = (id: string, kind: string, asset?: string): OfferTile => ({ id, kind, price: 100, isHad: false, canBuy: true, ...(asset ? { asset } : {}) });
const MODELS = ['viper', 'heavy', 'pig', 'cobra', 'weasel', 'buff', 'c130', 'hog', 'light'];
const unitOf = (o: OfferTile) => o.asset ?? o.id.split('-').find(w => MODELS.includes(w)) ?? o.id;

describe('the shelf as units', () => {
  it('GEISA today: exactly the 8 unit types, one stand each, in the shop order', () => {
    const offers = (geisa as unknown as { offers: { id: string; kind: string; asset?: string }[] }).offers.map(o => offer(o.id, o.kind, o.asset));
    const stands = shelfUnits(offers, unitOf, u => MODELS.includes(u));
    expect(stands.map(unitOf)).toEqual(['viper', 'heavy', 'pig', 'cobra', 'weasel', 'buff', 'c130', 'hog']);
    // The HOG is only upgraded here: its own stand, owned, nothing to buy.
    expect(stands.find(o => o.id === 'hog')).toMatchObject({ kind: 'unit', isHad: true, canBuy: false, asset: 'hog' });
  });

  it('a sold unit keeps its offer even when an upgrade of it comes first; no extra-stand card', () => {
    const stands = shelfUnits([offer('light-rearm', 'upgrade', 'light'), offer('stand-7', 'upgrade'), offer('light', 'battery')], unitOf, u => MODELS.includes(u));
    expect(stands).toHaveLength(1);
    expect(stands[0]).toMatchObject({ id: 'light', kind: 'battery' });
  });
});
