/**
 * A scripted player, for balance runs by script (docs/HOUSE-RULES.md 3: balance is checked by scripts that play as the
 * game plays). It reads only what the player sees (every enemy is visible) and orders through the same rules the page
 * does. Three ways to play:
 *
 * - `idle`: never strikes, never buys (how long the position holds on its own);
 * - `careful`: anti-aircraft first (GUNS on them, missiles on them), then bombs on the column's lead where it will be;
 *   buys a GUNS battery, then a HOG, keeping a reserve;
 * - `greedy`: bombs the column's lead whatever covers it, and buys the dearest thing it can whenever it can;
 * - `aaFirst`: the anti-aircraft first with whatever can reach it from where it cannot shoot back (GUNS, a missile),
 *   and every other asset ready bombs the column's lead at once (no aircraft held back); it reads the warning drawn
 *   while dragging, as a player does (src/rules/battle.ts forecastPass), and flies the approach that costs least: for a
 *   missile, one of eight directions; for bombs, along the road either way or across it. Buys as `careful` does.
 * - `chained`: `aaFirst` with the combined strike (src/game/chain.ts): while anti-aircraft is up it holds a ready
 *   aircraft for another due within CHAIN_WAIT s, then sends every ready aircraft at the anti-aircraft in the same
 *   instant, each on the approach the plan's warning (forecastPlan, all of them together) says costs least, none on a
 *   pass the plan shows shot down. Buys as `careful` does.
 *
 * Pure and seeded like the rules; used by tools/economy.ts and the tests.
 *
 * @module
 */
import { buy, forecastPass, forecastPlan, isReady, orderStrike, placeIn, typeOf, vehiclePlace, type AssetSpec, type Balance, type Battle, type Vehicle, type WeaponSpec } from './battle';

/** A way to play. */
export type Strategy = 'idle' | 'careful' | 'greedy' | 'aaFirst' | 'chained';

/** How long `chained` holds a ready aircraft for another to be ready, s. */
const CHAIN_WAIT = 12;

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

/** The drawings an aircraft's weapon `w` may fly over vehicle `v` (a missile from eight directions, bombs along the road
 * either way or across it), as `strikeReading` tries them. */
function approaches(s: Battle, b: Balance, w: WeaponSpec, v: Vehicle): { start: { x: number; y: number }; end: { x: number; y: number } }[] {
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = placeIn(s, b, v, t), q = placeIn(s, b, v, t + 6), along = Math.atan2(q.x - p.x, q.y - p.y);
  const headings = w.guided ? Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4) : [along, along + Math.PI, along + Math.PI / 2, along - Math.PI / 2];
  return headings.map(h => {
    const L = w.guided ? 100 : 160, start = w.guided ? { x: p.x, y: p.y } : { x: p.x - Math.sin(h) * L / 2, y: p.y - Math.cos(h) * L / 2 };
    return { start, end: { x: start.x + Math.sin(h) * L, y: start.y + Math.cos(h) * L } };
  });
}

/** The combined strike at the anti-aircraft: each ready aircraft in turn takes an anti-aircraft vehicle (the next one,
 * round again when there are fewer) and the approach that costs it least in the plan with those chosen before it; a
 * pass the plan shows shot down is left out; the rest are ordered in the same instant. Returns the aircraft sent. */
function chainAt(s: Battle, b: Balance, aircraft: AssetSpec[], aa: Vehicle[]): Set<string> {
  type O = { a: AssetSpec; w: WeaponSpec; start: { x: number; y: number }; end: { x: number; y: number } };
  let chosen: O[] = [];
  aircraft.forEach((a, k) => {
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    const w = a.weapons.find(q => has(q) && q.guided) ?? a.weapons.find(q => has(q) && !q.guided && q.pattern.shape !== 'strafe') ?? a.weapons.find(has);
    if (!w) return;
    let best: { o: O; loss: number } | null = null;
    for (const d of approaches(s, b, w, aa[k % aa.length]!)) {
      const o = { a, w, ...d }, f = forecastPlan(s, b, [...chosen, o]).at(-1);
      if (f && !f.isDown && (!best || f.loss < best.loss)) best = { o, loss: f.loss };
    }
    if (best) chosen = [...chosen, best.o];
  });
  // The whole plan once more: any pass it shows shot down is left out (the others may have changed its odds).
  const plan = forecastPlan(s, b, chosen);
  chosen = chosen.filter((_, k) => plan[k] && !plan[k]!.isDown);
  return new Set(chosen.filter(o => orderStrike(s, o.a, o.w, o.start, o.end)).map(o => o.a.id));
}

/** One decision, made once a second: strikes with every asset ready, then the shopping. */
export function play(s: Battle, b: Balance, how: Strategy): void {
  if (how === 'idle') return;
  const enemies = running(s);
  const aa = enemies.filter(v => typeOf(b, v).aa), lead = [...enemies].sort((p, q) => q.along - p.along)[0];
  // The combined strike: the aircraft ready together at the anti-aircraft; one alone waits a little for a second.
  const done = new Set<string>();
  if (how === 'chained' && aa.length) {
    const flying = s.fleet.filter(a => a.pass), ready = flying.filter(a => isReady(s, a));
    const soon = flying.some(a => !isReady(s, a) && (s.readyAt[a.id] ?? 0) - s.time < CHAIN_WAIT && (s.airHp[a.id] ?? 0) > 0);
    if (ready.length >= 2) for (const id of chainAt(s, b, ready, aa)) done.add(id);
    else if (ready.length === 1 && soon) done.add(ready[0]!.id);
  }
  for (const a of s.fleet) {
    if (!isReady(s, a) || done.has(a.id)) continue;
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    if ((how === 'careful' || how === 'aaFirst' || how === 'chained') && aa.length) {
      // The anti-aircraft first: GUNS (nothing can shoot it) or a missile (from stand-off).
      const w = a.weapons.find(q => has(q) && (q.guided || q.pattern.shape === 'salvo'));
      if (w && (how !== 'careful' ? strikeReading(s, b, a, w, aa[0]!) : strikeAt(s, b, a, w, aa[0]!))) continue;
      // Careful: an aircraft with no answer to them waits rather than flies into them; aaFirst flies at once.
      if (how === 'careful' && a.pass) continue;
    }
    if (!lead) continue;
    const w = a.weapons.find(q => has(q) && !q.guided) ?? a.weapons.find(has);
    if (w) { if (how === 'aaFirst' || how === 'chained') strikeReading(s, b, a, w, lead); else strikeAt(s, b, a, w, lead); }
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
