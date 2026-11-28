/**
 * A scripted player, for balance runs by script (docs/HOUSE-RULES.md 3: balance is checked by scripts that play as the
 * game plays). It reads only what the player sees (every enemy is visible) and orders through the same rules the page
 * does. Three ways to play:
 *
 * - `idle`: never strikes, never buys (how long the position holds on its own);
 * - `careful`: anti-aircraft first (artillery on them, missiles on them), then bombs on the column's lead where it will be;
 *   buys a light and a heavy artillery battery, a WEASEL once a missile launcher is seen, then the aircraft it has
 *   fewest of while a flight slot is free, keeping a reserve;
 * - `greedy`: bombs the column's lead whatever covers it, and saves up for the dearest thing its own play can use (no
 *   missile that takes only anti-aircraft: it never strikes those), buying nothing cheaper meanwhile (the trace of
 *   2026-11-28: buying the dearest thing it could at once, it filled BRIDGE with WEASELs it never flew);
 * - `aaFirst`: the anti-aircraft first with whatever can reach it from where it cannot shoot back (artillery, a missile),
 *   and every other asset ready bombs the column's lead at once (no aircraft held back); it reads the warning drawn
 *   while dragging, as a player does (src/rules/battle.ts forecastPass), and flies the approach that costs least: for a
 *   missile, one of eight directions; for bombs, along the road either way or across it. Buys as `careful` does.
 *
 * - `defender`: plays as `aaFirst` but fills the prepared spots with ground units first (an anti-tank team, then a
 *   tank, by turns), then buys as `aaFirst` does;
 * - `unitsOnly`: never strikes; fills the spots with ground units whenever it can (units alone must never win).
 *
 * Pure and seeded like the rules; used by tools/economy.ts and the tests.
 *
 * @module
 */
import { buy, canBuy, shopOf, forecastPass, isReady, orderStrike, placeIn, typeOf, vehiclePlace, type AssetSpec, type Balance, type Battle, type Vehicle, type WeaponSpec } from './battle';
import { isFree, placeUnit } from './ground';
import { limitsOf } from './pattern';

/** A way to play. */
export type Strategy = 'idle' | 'careful' | 'greedy' | 'aaFirst' | 'defender' | 'unitsOnly' | 'liner';

/** The running vehicles on the map. */
const running = (s: Battle) => s.vehicles.filter(v => v.hp > 0 && v.along > 0);

/** Orders `w` of `a` drawn over where `v` will be when its hits land, along its road. */
function strikeAt(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle): boolean {
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = placeIn(s, b, v, t - 2), q = placeIn(s, b, v, t + 6);
  return orderStrike(s, a, w, p, q);
}

/** A line weapon (a strafe, a stick, a cluster) laid along the column behind `v`, at its least length: from where `v`
 * will be when the hits land back along its road, over the vehicles following it (the lesson of a road a column
 * cannot leave: chapter 2's SPIT). Another weapon as strikeReading. */
function strikeAlong(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle): boolean {
  const shape = w.pattern.shape;
  if (w.guided || (shape !== 'strafe' && shape !== 'stick' && shape !== 'cluster')) return strikeReading(s, b, a, w, v);
  const t = w.toImpact, back = limitsOf(w.pattern).min / Math.max(1, b.column.speed);
  return orderStrike(s, a, w, placeIn(s, b, v, t), placeIn(s, b, v, t - back));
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
export function play(s: Battle, b: Balance, given: Strategy): void {
  if (given === 'idle') return;
  if (given === 'unitsOnly') { fillSpots(s, b, 0); return; }
  if (given === 'defender') fillSpots(s, b, 200);
  const how = given === 'defender' ? 'aaFirst' : given, isLiner = given === 'liner';
  const enemies = running(s);
  const aa = enemies.filter(v => typeOf(b, v).aa), lead = [...enemies].sort((p, q) => q.along - p.along)[0];
  for (const a of s.fleet) {
    if (!isReady(s, a)) continue;
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    if ((how === 'careful' || how === 'aaFirst' || isLiner) && aa.length) {
      // The anti-aircraft first: artillery (nothing can shoot it) or a missile (from stand-off).
      const w = has(a.weapon) && (a.weapon.guided || a.weapon.pattern.shape === 'salvo') ? a.weapon : null;
      if (w && (how === 'aaFirst' || isLiner ? strikeReading(s, b, a, w, aa[0]!) : strikeAt(s, b, a, w, aa[0]!))) continue;
      // Careful: an aircraft with no answer to them waits rather than flies into them; aaFirst flies at once.
      if (how === 'careful' && a.pass) continue;
    }
    if (!lead) continue;
    // (A missile that takes only anti-aircraft has nothing to do on the lead.)
    const w = has(a.weapon) && a.weapon.guided?.only !== 'aa' ? a.weapon : null;
    if (w) { if (isLiner) strikeAlong(s, b, a, w, lead); else if (how === 'aaFirst') strikeReading(s, b, a, w, lead); else strikeAt(s, b, a, w, lead); }
  }
  const shop = shopOf(b);
  if (how === 'greedy') {
    // The dearest item it would use that has a place free (canBuy at no price: the money is what it saves for).
    const dear = shop.filter(i => b.assets.find(a => a.id === i.asset)?.weapon.guided?.only !== 'aa' && canBuy(s, { ...i, price: 0 })).sort((p, q) => q.price - p.price)[0];
    if (dear && s.money >= dear.price) buy(s, dear.id);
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

/** Fills the free field spots with ground units while the money covers one and `reserve` more: an anti-tank team
 * and a tank by turns, the spots in the table's order. */
function fillSpots(s: Battle, b: Balance, reserve: number): void {
  const rows = b.units ?? [];
  for (const sp of b.spots ?? []) {
    if (sp.kind !== 'field' || !isFree(s, sp.id)) continue;
    const r = rows[s.units.length % Math.max(1, rows.length)];
    if (!r || s.money < r.price + reserve) return;
    placeUnit(s, r.id, sp.id);
  }
}

/** Where the bot plays from: the vehicle's place now (for the tests' prints). */
export const placeOf = (s: Battle, v: Vehicle) => vehiclePlace(s, v);
