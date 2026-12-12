/**
 * A scripted player, for balance runs by script (docs/HOUSE-RULES.md 3: balance is checked by scripts that play as the
 * game plays). It reads only what the player sees (every enemy is visible) and orders through the same rules the page
 * does. Three ways to play:
 *
 * - `idle`: never strikes, never buys (how long the position holds on its own);
 * - `careful`: anti-aircraft first (artillery on them, missiles on them), then bombs on the column's lead where it will be;
 *   buys a light and a heavy artillery battery, a WEASEL once a missile launcher is seen, then the aircraft it has
 *   fewest of while a flight slot is free, keeping a reserve;
 * - `greedy`: bombs the column's lead whatever covers it, and saves up for the best value for money among what its
 *   own play can use (`valueOf`: the damage it can deliver a minute, per unit of price; never a missile that takes
 *   only anti-aircraft, since it never strikes those), buying nothing else meanwhile. The owner, 2026-11-28: "This is a
 *   stupid tactic, not a greedy one", of the old greedy, which bought the dearest thing it could at once and filled
 *   BRIDGE with WEASELs it never flew;
 * - `aaFirst`: the anti-aircraft first with whatever can reach it from where it cannot shoot back (artillery, a missile),
 *   and every other asset ready bombs the column's lead at once (no aircraft held back); it reads the warning drawn
 *   while dragging, as a player does (src/rules/forecast.ts forecastPass), and flies the approach that costs least: for a
 *   missile, one of eight directions; for bombs, along the road either way or across it. Buys as `careful` does.
 *
 * - `defender`: plays as `aaFirst` but drops paratroopers first (`dropTeams`: a C-130 bought, then drops on the houses
 *   ahead of the next column; the owner's paratroopers of 2026-11-28 replaced the prepared spots and their units). Before, it filled the spots (an anti-tank team, then a
 *   tank, by turns), then buys as `aaFirst` does;
 * - `unitsOnly`: never strikes; drops paratroopers whenever it can (ground forces alone must never win);
 * - `caller`: plays as `careful` and calls the next wave early whenever the call is open (src/rules/earlyCall.ts);
 * - `breacher`: plays as `aaFirst`, but keeps a bomber heavy enough for the mission's dam (src/rules/dam.ts: a PIG bought
 *   if it has none) and bombs the crest once a column of the crest's entry is on it, so the flood takes it (the lead,
 *   2026-12-02: is breaching a tactic or a trap?).
 *
 * Any of them may also chase a mission's stars (`chase`, before `play`): it calls early for a star that counts calls,
 * and lets the waves pile up for a star that counts waves at once. And any of them may spare the town (`play`'s
 * `spare`, for a mission with the spare-the-town star): it never orders a strike one of whose hits could reach an empty
 * house standing (src/rules/buildings.ts; a house is empty when neither a nest nor our team has held it), trying its
 * other ways of laying it first and holding it when none is clear, so it kills less, as a player sparing the town
 * does.
 *
 * Pure and seeded like the rules; used by tools/economy.ts and the tests.
 *
 * @module
 */
import { approachOf, orderStrike } from '../../src/rules/order';
import { buy, canBuy, shopOf } from '../../src/rules/shop';
import { forecastPass } from '../../src/rules/forecast';
import { isReady } from '../../src/rules/refusal';
import { seenPlaceAfter, typeOf } from '../../src/rules/vehicles';
import { chargeGapOf, chargesOf, type AssetSpec, type Balance, type WeaponSpec } from '../../src/rules/spec';
import { waveRouteOf, type Battle, type Vehicle } from '../../src/rules/state';
import { callEarly } from '../../src/rules/earlyCall';
import type { Condition } from '../../src/rules/stars';
import type { Tally } from '../../src/rules/tally';
import { isFree, isHeld } from '../../src/rules/ground';
import { aimsOf, layPattern, offset, patternSizeOf, type XY } from '../../src/rules/pattern';
import { isStanding } from '../../src/rules/buildings';
import { createRng } from '../../src/rules/rng';
import { placeAlong } from '../../src/rules/road';

/** A way to play. */
export type Strategy = 'idle' | 'careful' | 'greedy' | 'aaFirst' | 'defender' | 'unitsOnly' | 'liner' | 'caller' | 'breacher';

/** The running vehicles on the map. */
const running = (s: Battle) => s.vehicles.filter(v => v.hp > 0 && v.along > 0);

/** How a bot orders: through the rules (orderStrike), or, sparing the town, only a strike none of whose hits could
 * reach an empty house standing. */
type Order = (a: AssetSpec, w: WeaponSpec, start: XY, end: XY, dry?: boolean) => boolean;

/** Whether `w` of `a` laid from `start` to `end` could reach an empty house standing: each hit's area (its radius, and
 * its scatter on top) against each house's footprint (its reach). A guided weapon bursts on its vehicle, at `start`; a
 * drop and a weapon that never hurts a building (its structure factor 0) reach none. The seeded spread a cluster or a
 * salvo has is drawn once here, so the bot's answer is the same every time. */
export function reachesEmptyHouse(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY): boolean {
  const list = s.cfg.structures;
  if (!list?.length || w.drop || (!w.blast && (w.structure ?? 1) <= 0)) return false;
  const aims = w.guided ? [start] : aimsOf(w.pattern, layPattern(w.pattern, start, end, approachOf(a)), createRng(1));
  // (A blast reaches as far as its last ring, src/rules/buildings.ts; but a salvo's or a cluster's real spread is the
  // battle's own draw, not this one, so the weapon's radius stays the least it looks.)
  const r = Math.max(w.radius, w.blast ? w.blast[w.blast.length - 1]!.m : 0) + w.scatter;
  // (The distance first: of a patch's thousand houses only a few are near the hits.)
  for (const st of list) {
    if (!aims.some(p => Math.abs(p.x - st.x) < r + st.reach && Math.abs(p.y - st.y) < r + st.reach && Math.hypot(p.x - st.x, p.y - st.y) < r + st.reach)) continue;
    if (isStanding(list, s.wrecks, st.index) && !isHeld(s, s.cfg, st.index)) return true;
  }
  return false;
}

/** Orders `w` of `a` drawn over where `v` will be when its hits land, along its road; a barrage centred on it (its
 * pillbox starts at the press, so the press goes half its length back along the road, as a player would lay it). Laid
 * the other way along the road when that way is refused (sparing the town). */
function strikeAt(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle, order: Order): boolean {
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = seenPlaceAfter(s, b, v, t - 2), q = seenPlaceAfter(s, b, v, t + 6);
  if (w.pattern.shape !== 'barrage') return order(a, w, p, q) || (!w.guided && order(a, w, q, p));
  const at = seenPlaceAfter(s, b, v, t), d = Math.hypot(q.x - p.x, q.y - p.y), heading = d > 1 ? Math.atan2(q.x - p.x, q.y - p.y) : approachOf(a);
  const from = offset(at, heading, -w.pattern.length / 2, 0);
  return order(a, w, from, offset(from, heading, w.pattern.length, 0));
}

/** A line weapon (a strafe, a stick, a cluster, a barrage) laid along the column behind `v`, at its least length: from where `v`
 * will be when the hits land back along its road, over the vehicles following it (the lesson of a road a column
 * cannot leave: chapter 2's SPIT). Another weapon as strikeReading. */
function strikeAlong(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle, order: Order): boolean {
  const shape = w.pattern.shape;
  if (w.guided || (shape !== 'strafe' && shape !== 'stick' && shape !== 'cluster' && shape !== 'barrage')) return strikeReading(s, b, a, w, v, order);
  const t = w.toImpact, back = patternSizeOf(w.pattern) / Math.max(1, b.column.speed);
  return order(a, w, seenPlaceAfter(s, b, v, t), seenPlaceAfter(s, b, v, t - back));
}

/** Like strikeAt, but drawn the way the warning says costs the aircraft least (a player reading the hot line): a
 * missile's approach from one of eight directions, bombs along the road either way or across it. */
function strikeReading(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, v: Vehicle, order: Order): boolean {
  if (!a.pass) return strikeAt(s, b, a, w, v, order);
  const t = w.guided ? w.guided.lead + w.guided.standOff / w.guided.speed : w.toImpact;
  const p = seenPlaceAfter(s, b, v, t), q = seenPlaceAfter(s, b, v, t + 6), along = Math.atan2(q.x - p.x, q.y - p.y);
  const headings = w.guided ? Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4) : [along, along + Math.PI, along + Math.PI / 2, along - Math.PI / 2];
  let best: { from: { x: number; y: number }; to: { x: number; y: number }; loss: number } | null = null;
  for (const h of headings) {
    const L = w.guided ? 100 : 160, from = w.guided ? { x: p.x, y: p.y } : { x: p.x - Math.sin(h) * L / 2, y: p.y - Math.cos(h) * L / 2 };
    const to = { x: from.x + Math.sin(h) * L, y: from.y + Math.cos(h) * L };
    // (Sparing the town: a way that would reach an empty house is no way.)
    if (!order(a, w, from, to, true)) continue;
    const f = forecastPass(s, b, a, w, from, to);
    // Never a pass the warning shows as a cross (shot down): a player would not fly it.
    if (f && !f.isDown && (!best || f.loss < best.loss)) best = { from, to, loss: f.loss };
  }
  return best ? order(a, w, best.from, best.to) : false;
}

/** Whether asset `a`'s last call is still on its way (its hits not landed, its missiles not struck). */
const isInbound = (s: Battle, a: AssetSpec): boolean => s.strikes.some(k => k.asset === a.id) || s.missiles.some(m => m.asset === a.id);

/** One decision, made once a second: strikes with every asset ready, then the shopping. With `spare`, it spares the
 * town: no strike that could reach an empty house standing (reachesEmptyHouse). */
export function play(s: Battle, b: Balance, given: Strategy, spare = false): void {
  if (given === 'idle') return;
  if (given === 'unitsOnly') { dropTeams(s, b, 0); return; }
  if (given === 'defender') dropTeams(s, b, 200);
  if (given === 'caller') callEarly(s, b);
  const isBreaching = given === 'breacher' && !!b.dam && !s.breach;
  const how = given === 'defender' || given === 'breacher' ? 'aaFirst' : given === 'caller' ? 'careful' : given, isLiner = given === 'liner';
  // How it orders: `dry`, only whether it may (the way a reading bot weighs its approaches).
  const order = (a: AssetSpec, w: WeaponSpec, start: XY, end: XY, dry = false): boolean => (spare && reachesEmptyHouse(s, a, w, start, end) ? false : dry || orderStrike(s, a, w, start, end));
  const enemies = running(s);
  // The lead: the foremost driving vehicle; a nest (src/rules/dismount.ts) only once none drives.
  const aa = enemies.filter(v => typeOf(b, v).aa), lead = [...enemies].sort((p, q) => Number(!!p.at) - Number(!!q.at) || q.along - p.along)[0];
  if (isBreaching) breachDam(s, b, order);
  for (const a of s.fleet) {
    if (!isReady(s, a) || (isBreaching && breaks(b, a))) continue;
    // (A charge left waits for the last call's hits, as a player watches a pass land before the next: src/rules/cooldown.ts.)
    if (isInbound(s, a)) continue;
    const has = (w: WeaponSpec) => (s.rounds[a.id]?.[w.id] ?? 0) > 0;
    if ((how === 'careful' || how === 'aaFirst' || isLiner) && aa.length) {
      // The anti-aircraft first: artillery (nothing can shoot it) or a missile (from stand-off).
      const w = has(a.weapon) && (a.weapon.guided || a.weapon.pattern.shape === 'salvo' || a.weapon.pattern.shape === 'barrage') ? a.weapon : null;
      if (w && (how === 'aaFirst' || isLiner ? strikeReading(s, b, a, w, aa[0]!, order) : strikeAt(s, b, a, w, aa[0]!, order))) continue;
      // Careful: an aircraft with no answer to them waits rather than flies into them; aaFirst flies at once.
      if (how === 'careful' && a.pass) continue;
    }
    if (!lead) continue;
    // (A missile that takes only anti-aircraft has nothing to do on the lead.)
    const w = has(a.weapon) && a.weapon.guided?.only !== 'aa' ? a.weapon : null;
    if (w) { if (isLiner) strikeAlong(s, b, a, w, lead, order); else if (how === 'aaFirst') strikeReading(s, b, a, w, lead, order); else strikeAt(s, b, a, w, lead, order); }
  }
  const shop = shopOf(b);
  if (how === 'greedy') {
    // The best value for money it would use, among the items with a place free (canBuy at no price: the money is what
    // it saves for).
    const best = shop.filter(i => canBuy(s, { ...i, price: 0 })).map(i => ({ i, v: valueOf(b, i.asset) / Math.max(1, i.price) })).filter(q => q.v > 0).sort((p, q) => q.v - p.v)[0]?.i;
    if (best && s.money >= best.price) buy(s, best.id);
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

/** Whether asset `a`'s weapon wears the mission's dam (a hit of at least its least, src/rules/dam.ts). */
const breaks = (b: Balance, a: AssetSpec): boolean => !!b.dam && a.weapon.damage * (a.weapon.structure ?? 1) >= b.dam.least;

/** How many vehicles of the dam's crest entry the bot waits for on the crest's stretch before it bombs, and that
 * stretch (m along their road from the entry). */
const BREACH = { vehicles: 4, from: -150, to: 250 } as const;

/** The breacher's dam: with a bomber that wears it ready, its stick laid along the crest once a column of the crest's
 * entry is on its stretch; with none, one bought (the cheapest that would do) when the money is there. */
function breachDam(s: Battle, b: Balance, order: (a: AssetSpec, w: WeaponSpec, start: XY, end: XY) => boolean): void {
  const d = b.dam!, bomber = s.fleet.find(a => breaks(b, a) && isReady(s, a) && (s.rounds[a.id]?.[a.weapon.id] ?? 0) > 0);
  if (!bomber) {
    if (s.fleet.some(a => breaks(b, a)) || s.arriving.some(r => breaks(b, r.asset))) return;
    const item = shopOf(b).filter(i => { const a = b.assets.find(q => q.id === i.asset); return !!a && breaks(b, a); }).sort((p, q) => p.price - q.price)[0];
    if (item && s.money >= item.price) buy(s, item.id);
    return;
  }
  const on = s.vehicles.filter(v => v.hp > 0 && d.waves.includes(v.wave) && v.along > BREACH.from && v.along < BREACH.to).length;
  if (on >= BREACH.vehicles) order(bomber, bomber.weapon, { x: d.from[0], y: d.from[1] }, { x: d.to[0], y: d.to[1] });
}

/** What an asset is worth to a bot that strikes the column's lead: the damage it can deliver a minute, its weapon's
 * damage times its hits a release (the pattern's count, and the vehicles at the column's gap one hit's radius reaches)
 * times its charges, over a full load's cycle (the charges a gap apart, then the cooldown: src/rules/cooldown.ts). 0 for a missile that takes only
 * anti-aircraft (it never strikes those) and for an asset the table does not have. */
export function valueOf(b: Balance, asset: string): number {
  const a = b.assets.find(q => q.id === asset);
  if (!a || a.weapon.guided?.only === 'aa') return 0;
  const w = a.weapon, hits = ('count' in w.pattern ? w.pattern.count : 1) * Math.max(1, (2 * w.radius) / b.column.gap);
  const n = chargesOf(a);
  return (60 * w.damage * hits * n) / Math.max(1, (n - 1) * chargeGapOf(a) + a.cooldown);
}

/** The most houses a bot holds before it stops dropping. */
const MOST_HELD = 6;

/** Paratroopers (the owner's, 2026-11-28): a C-130 bought once the money covers it and `reserve` more; then, ready and
 * with the drop's cost in hand, a drop over the free houses nearest the road of the wave to come (or the one on the
 * map) 55 % of the way in, the line along the road through one of them, the first that every team can glide from
 * (src/rules/ground.ts dropPlan: a drop elsewhere is refused), while fewer than MOST_HELD houses are held. */
function dropTeams(s: Battle, b: Balance, reserve: number): void {
  const c130 = s.fleet.find(a => a.weapon.drop);
  if (!c130) {
    const item = shopOf(b).find(i => b.assets.find(a => a.id === i.asset)?.weapon.drop);
    if (item && !s.arriving.some(r => r.asset.weapon.drop) && s.money >= item.price + reserve) buy(s, item.id);
    return;
  }
  const r = s.routes[waveRouteOf(s)];
  if (!r || !isReady(s, c130) || s.units.filter(u => u.hp > 0).length >= MOST_HELD) return;
  const mid = placeAlong(r, r.length * 0.55), dx = Math.sin(mid.heading), dy = Math.cos(mid.heading), half = 60;
  const near = (b.spots ?? []).filter(sp => sp.kind === 'building' && isFree(s, sp.id)).sort((p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y)).slice(0, 8);
  for (const sp of near) if (orderStrike(s, c130, c130.weapon, { x: sp.x - dx * half, y: sp.y - dy * half }, { x: sp.x + dx * half, y: sp.y + dy * half })) return;
}

/** How far the enemy's lead may be from its route's end while a bot daring `overlap` holds its strikes, m. */
export const DARE_SAFE_M = 700;

/** The waves with a vehicle running past its entry now. */
function wavesOnMap(s: Battle): number {
  let n = 0, last = -1;
  for (const v of s.vehicles) if (v.hp > 0 && v.along >= 0 && v.wave !== last) { n++; last = v.wave; }
  return n;
}

/** A bot chasing the stars of its mission, called once a second before `play`: it calls early for a star that counts
 * calls (`early`), and for one that counts waves at once (`overlap`, not yet met) holds its strikes while fewer waves
 * are on the map and the enemy's lead is more than DARE_SAFE_M from its route's end (a player letting a wave live, not
 * one who loses the position for it); with nothing on the map it plays (shops). Returns whether to play this second. */
export function chase(s: Battle, b: Balance, stars: readonly Condition[], t: Tally): boolean {
  if (stars.some(c => c.is === 'early')) callEarly(s, b);
  const dare = stars.find(c => c.is === 'overlap');
  if (!dare || t.overlap >= dare.n || wavesOnMap(s) >= dare.n) return true;
  let left = Infinity;
  for (const v of s.vehicles) if (v.hp > 0 && v.along >= 0) left = Math.min(left, s.routes[v.route]!.length - v.along);
  return left === Infinity || left <= DARE_SAFE_M;
}
