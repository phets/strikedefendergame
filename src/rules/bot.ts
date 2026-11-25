/**
 * A scripted player, for balance runs by script (docs/HOUSE-RULES.md 3: balance is checked by scripts that play as the
 * game plays). It reads only what the player sees (every enemy is visible) and orders through the same rules the page
 * does. Three ways to play:
 *
 * - `idle`: never strikes, never buys (how long the position holds on its own);
 * - `careful`: anti-aircraft first (GUNS on them, missiles on them), then bombs on the column's lead where it will be;
 *   buys a GUNS battery, then a HOG, keeping a reserve;
 * - `greedy`: bombs the column's lead whatever covers it, and buys the dearest thing it can whenever it can.
 *
 * Pure and seeded like the rules; used by tools/economy.ts and the tests.
 *
 * @module
 */
import { buy, isReady, orderStrike, placeIn, typeOf, vehiclePlace, type AssetSpec, type Balance, type Battle, type Vehicle, type WeaponSpec } from './battle';

/** A way to play. */
export type Strategy = 'idle' | 'careful' | 'greedy';

/** The running vehicles on the map. */
const running = (s: Battle) => s.vehicles.filter(v => v.hp > 0 && v.along > 0);

/** Orders `w` of `a` drawn over where `v` will be when its hits land, along its road. */
function strikeAt(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle): boolean {
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = placeIn(s, b, v, t - 2), q = placeIn(s, b, v, t + 6);
  return orderStrike(s, a, w, p, q);
}

/** One decision, made once a second: strikes with every asset ready, then the shopping. */
export function play(s: Battle, b: Balance, how: Strategy): void {
  if (how === 'idle') return;
  const enemies = running(s);
  const aa = enemies.filter(v => typeOf(b, v).aa), lead = [...enemies].sort((p, q) => q.along - p.along)[0];
  for (const a of s.fleet) {
    if (!isReady(s, a)) continue;
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    if (how === 'careful' && aa.length) {
      // The anti-aircraft first: GUNS (nothing can shoot it) or a missile (from stand-off).
      const w = a.weapons.find(q => has(q) && (q.guided || q.pattern.shape === 'salvo'));
      if (w && strikeAt(s, b, a, w, aa[0]!)) continue;
      // An aircraft with no answer to them waits rather than flies into them.
      if (a.pass) continue;
    }
    if (!lead) continue;
    const w = a.weapons.find(q => has(q) && !q.guided) ?? a.weapons.find(has);
    if (w) strikeAt(s, b, a, w, lead);
  }
  const shop = b.shop ?? [];
  if (how === 'greedy') {
    const dear = [...shop].sort((p, q) => q.price - p.price).find(i => i.price <= s.money);
    if (dear) buy(s, dear.id);
  } else {
    // A GUNS battery first, then aircraft, keeping a reserve to buy back a lost one.
    const want = s.fleet.filter(a => a.template === 'guns').length < 2 ? 'buy-guns' : 'buy-hog';
    const item = shop.find(i => i.id === want);
    if (item && s.money >= item.price + 200) buy(s, want);
  }
}

/** Where the bot plays from: the vehicle's place now (for the tests' prints). */
export const placeOf = (s: Battle, v: Vehicle) => vehiclePlace(s, v);
