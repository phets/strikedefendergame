/**
 * A scripted player, for balance runs by script (docs/HOUSE-RULES.md 3: balance is checked by scripts that play as the
 * game plays). It reads only what the player sees (every enemy is visible) and orders through the same rules the page
 * does. Three ways to play:
 *
 * - `idle`: never strikes, never buys (how long the position holds on its own);
 * - `careful`: anti-aircraft first (artillery on them, missiles on them), then bombs on the column's lead where it will be;
 *   buys a light and a heavy artillery battery, a WEASEL once a missile launcher is seen, then the aircraft it has
 *   fewest of while a flight slot is free, keeping a reserve;
 * - `greedy`: bombs the column's lead whatever covers it, and buys the dearest thing it can whenever it can;
 * - `aaFirst`: the anti-aircraft first with whatever can reach it from where it cannot shoot back (artillery, a missile),
 *   and every other asset ready bombs the column's lead at once (no aircraft held back); it reads the warning drawn
 *   while dragging, as a player does (src/rules/battle.ts forecastPass), and flies the approach that costs least: for a
 *   missile, one of eight directions; for bombs, along the road either way or across it. Buys as `careful` does.
 *
 * Pure and seeded like the rules; used by tools/economy.ts and the tests.
 *
 * @module
 */
import { buy, shopOf, forecastPass, isReady, orderStrike, placeIn, typeOf, vehiclePlace, type AssetSpec, type Balance, type Battle, type Vehicle, type WeaponSpec } from './battle';

/** A way to play. */
export type Strategy = 'idle' | 'careful' | 'greedy' | 'aaFirst';

/** The running vehicles on the map. */
const running = (s: Battle) => s.vehicles.filter(v => v.hp > 0 && v.along > 0);

/** Orders `w` of `a` drawn over where `v` will be when its hits land, along its road. */
function strikeAt(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle): boolean {
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = placeIn(s, b, v, t - 2), q = placeIn(s, b, v, t + 6);
  return orderStrike(s, a, w, p, q);
}

/** Like strikeAt, but drawn the way the warning says costs the aircraft least (a player reading the hot line): a
 * missile's approach from one of eight directions, bombs along the road either way or across it. */
function strikeReading(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle): boolean {
  if (!a.pass) return strikeAt(s, b, a, w, v);
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = placeIn(s, b, v, t), q = placeIn(s, b, v, t + 6), along = Math.atan2(q.x - p.x, q.y - p.y);
  const headings = w.guided ? Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4) : [along, along + Math.PI, along + Math.PI / 2, along - Math.PI / 2];
  let best: { from: { x: number; y: number }; to: { x: number; y: number }; loss: number } | null = null;
  for (const h of headings) {
    const L = w.guided ? 100 : 160, from = w.guided ? { x: p.x, y: p.y } : { x: p.x - Math.sin(h) * L / 2, y: p.y - Math.cos(h) * L / 2 };
    const to = { x: from.x + Math.sin(h) * L, y: from.y + Math.cos(h) * L }, f = forecastPass(s, b, a, w, from, to);
    // Never a pass the warning shows as a cross (shot down): a player would not fly it.
    if (f && !f.isDown && (!best || f.loss < best.loss)) best = { from, to, loss: f.loss };
  }
  return best ? orderStrike(s, a, w, best.from, best.to) : false;
}

/** One decision, made once a second: strikes with every asset ready, then the shopping. */
export function play(s: Battle, b: Balance, how: Strategy): void {
  if (how === 'idle') return;
  const enemies = running(s);
  const aa = enemies.filter(v => typeOf(b, v).aa), lead = [...enemies].sort((p, q) => q.along - p.along)[0];
  for (const a of s.fleet) {
    if (!isReady(s, a)) continue;
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    if ((how === 'careful' || how === 'aaFirst') && aa.length) {
      // The anti-aircraft first: artillery (nothing can shoot it) or a missile (from stand-off).
      const w = has(a.weapon) && (a.weapon.guided || a.weapon.pattern.shape === 'salvo') ? a.weapon : null;
      if (w && (how === 'aaFirst' ? strikeReading(s, b, a, w, aa[0]!) : strikeAt(s, b, a, w, aa[0]!))) continue;
      // Careful: an aircraft with no answer to them waits rather than flies into them; aaFirst flies at once.
      if (how === 'careful' && a.pass) continue;
    }
    if (!lead) continue;
    // (A missile that takes only anti-aircraft has nothing to do on the lead.)
    const w = has(a.weapon) && a.weapon.guided?.only !== 'aa' ? a.weapon : null;
    if (w) { if (how === 'aaFirst') strikeReading(s, b, a, w, lead); else strikeAt(s, b, a, w, lead); }
  }
  const shop = shopOf(b);
  if (how === 'greedy') {
    const dear = [...shop].sort((p, q) => q.price - p.price).find(i => i.price <= s.money);
    if (dear) buy(s, dear.id);
  } else {
    // A battery of each kind first, a WEASEL once a missile launcher is seen, then the aircraft it has fewest of,
    // keeping a reserve to buy back a lost one.
    const count = (id: string) => s.fleet.filter(a => a.template === id).length + s.arriving.filter(r => r.asset.id === id).length;
    const launcher = enemies.some(v => typeOf(b, v).aa?.kind === 'missile');
    const aircraft = shop.filter(i => b.assets.find(a => a.id === i.asset)?.pass && i.asset !== 'weasel');
    const fewest = [...aircraft].sort((p, q) => count(p.asset) - count(q.asset))[0];
    const want = count('light') < 1 ? 'buy-light' : count('heavy') < 1 ? 'buy-heavy' : launcher && count('weasel') < 1 ? 'buy-weasel' : fewest?.id ?? 'buy-hog';
    const item = shop.find(i => i.id === want);
    if (item && s.money >= item.price + 200) buy(s, want);
  }
}

/** Where the bot plays from: the vehicle's place now (for the tests' prints). */
export const placeOf = (s: Battle, v: Vehicle) => vehiclePlace(s, v);
