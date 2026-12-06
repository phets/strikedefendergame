/**
 * The shop (a video game's rules): what can be bought in battle, the stands and slots taken, and buying. Split out of
 * src/rules/battle.ts, which re-exports it.
 *
 * @module
 */
import type { Balance } from './spec';
import type { Battle } from './state';
import { isLost } from './refusal';

/** A shop item: another of an asset (by its template's id), its price, and how long it takes to arrive, s (the asset's
 * row's; shopOf). */
interface ShopItem { id: string; asset: string; price: number; delay: number }

/** The shop: one item for each unlocked asset type with a price, in the table's order, its id `buy-` and the type's
 * id. */
export const shopOf = (b: Balance): ShopItem[] => b.assets.flatMap(a => (a.price === undefined || (b.fleet?.unlocked && !b.fleet.unlocked.includes(a.id)) ? [] : [{ id: `buy-${a.id}`, asset: a.id, price: a.price, delay: a.delay ?? 0 }]));

/** The 3D model's id of asset `asset` (one of the fleet, or one gone from it: its template's), for the picture. */
export const modelOf = (s: Battle, asset: string): string | undefined => (s.fleet.find(a => a.id === asset) ?? s.cfg.assets.find(a => a.id === asset || asset.startsWith(`${a.id}-`)))?.model;

/** The stands taken on the shelf (the owner's unit shelf, 2026-11-28): every unit of the fleet, aircraft and artillery,
 * those on their way and those shot down counted (a lost aircraft's stand goes dark for the rest of the mission). */
export const standsTaken = (s: Battle): number => s.fleet.length + s.arriving.length;

/** The flight slots taken (`air`: the aircraft in the fleet and on their way) or the batteries (the artillery). */
const slotsTaken = (s: Battle, air = true): number => s.fleet.filter(a => !!a.pass === air).length + s.arriving.filter(r => !!r.asset.pass === air).length;

/** The units of type `type` (an asset row's id) taken: in the fleet (shot down too) and on their way. */
const typeTaken = (s: Battle, type: string): number => s.fleet.filter(a => (a.template ?? a.id) === type).length + s.arriving.filter(r => r.asset.id === type).length;

/** Whether shop item `i` can be bought now: the money is there and a place is free, a flight slot for an aircraft, a
 * battery's for artillery, a stand, and the type is under its most (`fleet.perType`). */
export const canBuy = (s: Battle, i: ShopItem): boolean => {
  const t = s.cfg.assets.find(a => a.id === i.asset), most = t?.pass ? s.cfg.fleet?.slots : s.cfg.fleet?.batteries;
  const stands = s.cfg.fleet?.stands, perType = s.cfg.fleet?.perType;
  return !isLost(s) && s.money >= i.price && !!t && (most === undefined || slotsTaken(s, !!t.pass) < most) && (stands === undefined || standsTaken(s) < stands) && (perType === undefined || typeTaken(s, t.id) < perType);
};

/** Buys shop item `id` (shopOf) if it can be bought (canBuy): an asset on its way, arriving after the item's delay.
 * False (and nothing done) when it cannot be afforded, no place is free (a flight slot, a battery's), or the battle
 * is lost. */
export function buy(s: Battle, id: string): boolean {
  const item = shopOf(s.cfg).find(q => q.id === id), t = item && s.cfg.assets.find(a => a.id === item.asset);
  if (!item || !t || !canBuy(s, item)) return false;
  s.money -= item.price;
  s.arriving.push({ asset: t, at: s.time + item.delay });
  return true;
}
