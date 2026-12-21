/**
 * One step of the battle (a video game's rules): columns sent, vehicles driven, holds worn, the anti-aircraft's fire,
 * flights shot down or done, hits and missiles landing with their damage, money paid. Pure and seeded; at the clock's
 * fixed STEP. Split out of the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import { STEP } from './clock';
import { rocketsOf, type XY } from './pattern';
import { dismountSquads } from './dismount';
import { setOffSmoke } from './smoke';
import { collapseHouses, groundFire, hurtUnits, isFree, isHeld, queueMoves, roadsOf } from './ground';
import { type Flight, flightAt, flightHeight, flightPose, reaches } from './air';
import { afterFall, hurtBridges } from './bridges';
import { floodStep, hurtDam, isWading } from './dam';
import { type BlastRing, hurtBuildings, stageBookOf } from './buildings';
import { type Balance, type GuidedSpec, positionsOf, type WeaponSpec } from './spec';
import { type Battle, fullRounds, addToFleet, isTogether, type Vehicle, waveMix, waveRouteOf, waveRow } from './state';
import { alongAfter, typeOf, vehiclePlace } from './vehicles';
import { sideShareOn } from './armour';
import { isLost } from './refusal';
import { changeAct, frontInside, isActSpent, stepFront } from './front';
import { hurtOurs } from './frontFire';
import { hasReserve, sendReserve } from './frontReserve';
import { isWaveCut } from './frontSources';
import { isBorderCrossed } from './frontObjective';
import { isKeepLost } from './frontStand';
import { noteFence, watchFence } from './fence';

/** One step: a column sent when due, the vehicles driven on along their roads into the position, the hold worn down by
 * the enemy inside it, the anti-aircraft's fire on the flights, the flights that are shot down or done taken away, the
 * strikes landed when due (an aircraft's only if it lived to let go) and their damage dealt. */
export function stepBattle(s: Battle, b: Balance): void {
  s.time += STEP;
  // A front mission in acts: the next act begins when it is due (src/rules/front.ts).
  if (s.front) changeAct(s, b);
  // (None once the enemy's attack is called off: src/rules/frontCallOff.ts.)
  if (!isLost(s) && s.time >= s.nextColumn && s.front?.calledOffAt === undefined) {
    // Its entry's route, or that route's detour once its bridge is down (src/rules/bridges.ts, waveRouteOf).
    const route = waveRouteOf(s), types = b.waves ? waveMix(b.waves, s.sent) : b.column.types;
    // It queues behind the last vehicle still on its road (convoy spacing: a column never comes on into another; the
    // waves of one entry are separate routes on one road, src/rules/ground.ts roadsOf). The first wave of a mission
    // that says so starts `waves.ahead` m along its road, already on its way.
    let tail = b.column.gap;
    const road = roadsOf(s.routes);
    for (const v of s.vehicles) if (v.hp > 0 && road[v.route] === road[route]) tail = Math.min(tail, v.along);
    const first = Math.min(0, tail - b.column.gap) + aheadOf(b, s.sent);
    // (A wave from a source flattened passes with no column, src/rules/frontSources.ts; a front with the enemy's
    // reserve takes the column from it, src/rules/frontReserve.ts.)
    if (isWaveCut(s, s.sent)) { /* (Its turn passes.) */ } else if (b.front?.reserve) sendReserve(s, b, route, types.length, first);
    else types.forEach((type, k) => s.vehicles.push({ id: `c${s.sent}-${k}`, type, route, slot: k, along: first - k * b.column.gap, hp: b.types[type]?.hp ?? 100, reloadAt: 0, wave: s.sent }));
    s.sent++;
    // (None after a mission's last wave, nor after the last of an act that is not the last: src/rules/front.ts.)
    const isOver = (b.waves?.last !== undefined && s.sent >= b.waves.last) || isActSpent(s) || (!!b.front?.reserve && !hasReserve(s));
    s.nextColumn = isOver ? Infinity : s.nextColumn + (b.waves && isTogether(b.waves, s.sent) ? 0 : b.waves?.before?.[b.waves.loopFrom === undefined ? s.sent : waveRow(b.waves, s.sent, b.waves.mixes.length)] ?? b.waves?.every ?? b.column.every);
  }
  // The assets bought join the fleet when they arrive.
  for (const r of s.arriving.filter(q => q.at <= s.time)) addToFleet(s, r.asset);
  s.arriving = s.arriving.filter(q => q.at > s.time);
  // Convoy spacing (src/rules/ground.ts queueMoves): no vehicle passes another, each keeps the gap behind the one
  // ahead; behind a stopped one (fighting our units, or at the road's end at our position) the column jams up.
  for (const v of s.vehicles) v.isHalted = false;
  // (One waiting in floodwater too shallow to sweep it away stays where it is: src/rules/dam.ts.)
  noteFence(s, b.front);
  queueMoves(s, b, v => (s.breach && isWading(s, b, v, vehiclePlace(s, v)) ? v.along : Math.min(s.routes[v.route]!.length, alongAfter(s, b, v, STEP))), v => vehiclePlace(s, v));
  // A front mission's stretches move and its two lines fire (src/rules/front.ts); nothing in any other battle.
  if (s.front) stepFront(s, b, (v, by) => { v.by = by; s.kills++; payReward(s, v); });
  // (Where a vehicle drove through the border fence this step: src/rules/fence.ts.)
  watchFence(s, b.front);
  dismountSquads(s, b, v => vehiclePlace(s, v), id => isFree(s, id));
  wearHolds(s, b);
  fireAa(s, b);
  groundFire(s, b, v => vehiclePlace(s, v), (v, by) => { v.by = by; s.kills++; payReward(s, v); });
  runFlood(s, b);
  // A flight shot down is gone, and so is its load if it had not let go yet; a flight done leaves.
  const downed = new Set(s.flights.filter(f => (s.airHp[f.asset] ?? 0) <= 0).map(f => f.id));
  s.strikes = s.strikes.filter(k => !(k.flight && downed.has(k.flight) && s.time < s.flights.find(f => f.id === k.flight)!.releaseAt));
  // (Counted by aircraft: one aircraft with two passes in the air is one aircraft lost.)
  s.lost += new Set(s.flights.filter(f => downed.has(f.id)).map(f => f.asset)).size;
  for (const f of s.flights.filter(q => downed.has(q.id))) { const p = flightPose(f, s.time); s.falls.push({ x: p.x, y: p.y, heading: p.heading, height: p.height, speed: f.speed, t: s.time, asset: f.asset }); }
  for (const f of s.flights) if (!downed.has(f.id) && s.time >= f.endAt) (s.landedAt ??= {})[f.asset] = f.endAt;
  s.flights = s.flights.filter(f => !downed.has(f.id) && s.time < f.endAt);
  // An aircraft shot down leaves the fleet (it can be bought again).
  if (downed.size) s.fleet = s.fleet.filter(a => !a.pass || (s.airHp[a.id] ?? 0) > 0);
  for (const k of s.strikes.filter(q => q.at <= s.time)) {
    const w = weaponOfAsset(s, k.asset);
    // (A strafe's last hits are its rockets, if it has any: src/rules/pattern.ts rocketsOf.)
    const firstRocket = k.impacts.length - rocketsOf(w.pattern);
    k.impacts.forEach((p, j) => { applyBurst(s, w.radius, w.damage, p, b.column.body, k.id, w.structure ?? 1, w.blast, w.direct ? k.laid.heading : undefined, j >= firstRocket); });
  }
  s.strikes = s.strikes.filter(q => q.at > s.time);
  flyMissiles(s, b, downed);
  // An asset emptied and past its cooldown has all its charges again (src/rules/cooldown.ts).
  for (const a of s.fleet) if (s.time >= (s.readyAt[a.id] ?? 0) && !Object.values(s.rounds[a.id] ?? {}).some(n => n > 0)) s.rounds[a.id] = fullRounds(a);
  payWaves(s, b);
}

/** How far along its road wave `n`'s lead starts, m: its own `ahead` (by its row in the list), else the first
 * wave's `waves.ahead`, else 0 (src/rules/spec.ts WavesSpec). */
function aheadOf(b: Balance, n: number): number {
  const w = b.waves, own = w?.aheads?.[n];
  return own ?? (n ? 0 : w?.ahead ?? 0);
}

/** The flood once the dam is breached: what it sweeps away, drowns and brings down (src/rules/dam.ts); the buildings
 * it destroys bring down what was in them, as a burst's do. */
function runFlood(s: Battle, b: Balance): void {
  const by = `flood ${b.dam?.id}`;
  const drowned = floodStep(s, b, STEP, v => vehiclePlace(s, v), v => { s.kills++; payReward(s, v); }, (id, p) => dropBridge(s, id, p, by));
  if (!drowned.length) return;
  s.razed += drowned.filter(i => !isHeld(s, b, i)).length;
  collapseHouses(s, b, drowned, by, v => { s.kills++; payReward(s, v); });
}

/** The enemy inside the positions: each vehicle counted in the one its road leads to, each position's hold worn down
 * by those inside it; `inside` the count over all of them, `hold` the main one's. On a front only the line wears it:
 * the enemy's line tanks on a stretch pushed back onto our edge (src/rules/front.ts frontInside); no vehicle counts by
 * where it stands, so the position is no place on the table there, only the loss counter (the owner, 2026-12-11). */
function wearHolds(s: Battle, b: Balance): void {
  const ps = positionsOf(b);
  let inside = 0;
  const lost = isLost(s);
  for (let k = 0; k < ps.length; k++) {
    const pos = ps[k]!;
    // (On a front, the enemy's line tanks on a stretch pushed back onto our edge wear the main position, and nothing
    // else does: src/rules/front.ts.)
    let here = !k && s.front ? frontInside(s) : 0;
    // (A front lost at the border: the enemy's line across it ends the hold at once, src/rules/frontObjective.ts.)
    if (!k && s.front && b.front?.lose === 'border' && isBorderCrossed(s)) s.holds[0] = 0;
    // (A point the front keeps taken by the enemy ends it at once too: src/rules/frontStand.ts.)
    if (!k && s.front && b.front?.keep && isKeepLost(s, b.front)) s.holds[0] = 0;
    if (!s.front) for (const v of s.vehicles) {
      if (v.hp <= 0 || v.along < 0 || v.at || (s.routes[v.route]!.to ?? 0) !== k) continue;
      const p = vehiclePlace(s, v);
      if (Math.hypot(p.x - pos.x, p.y - pos.y) <= pos.radius) here++;
    }
    inside += here;
    s.insides[k] = here;
    if (!lost) s.holds[k] = Math.max(0, (s.holds[k] ?? pos.hold) - here * pos.drain * STEP);
  }
  s.inside = inside;
  s.hold = s.holds[0] ?? s.hold;
}

/** A wave beaten (all of it sent and every vehicle of it knocked out) pays its bonus, once. */
function payWaves(s: Battle, b: Balance): void {
  if (!b.waves) return;
  for (let n = 0; n < s.sent; n++) {
    if (s.beaten.includes(n)) continue;
    const of = s.vehicles.filter(v => v.wave === n);
    if (!of.length || of.some(v => v.hp > 0)) continue;
    s.beaten.push(n);
    const bonus = b.waves.bonus + b.waves.bonusGrowth * n;
    s.money += bonus;
    s.earned.push({ x: b.position.x, y: b.position.y, amount: bonus, t: s.time });
  }
}

/** The weapon of asset `asset` (by its id: one of the fleet, or a template's copy). */
export const weaponOfAsset = (s: Battle, asset: string): WeaponSpec => (s.fleet.find(q => q.id === asset) ?? s.cfg.assets.find(q => q.id === asset || asset.startsWith(`${q.id}-`))!).weapon;

/** The share of guided weapon `g`'s damage on its target `v`: `g.share` on a vehicle that is not anti-aircraft, else
 * the whole. Public for the target ring, which shows the share on the vehicle picked (the rules-must-show audit's
 * row 14). */
export const missileShare = (s: Battle, g: GuidedSpec, v: Vehicle | undefined): number => (v && g.share !== undefined && !typeOf(s.cfg, v).aa ? g.share : 1);

/** The guided missiles: launched from their aircraft when it reaches its launch point (none if it was shot down first),
 * then flown straight at their target's place each step; a hit bursts on the target (where it was, if it is gone). */
function flyMissiles(s: Battle, b: Balance, downed: Set<string>): void {
  const done = new Set<string>();
  for (const m of s.missiles) {
    if (!m.at) {
      if (s.time < m.launchAt) continue;
      const f = s.flights.find(q => q.id === m.flight);
      if (!f || downed.has(f.id)) { done.add(m.id); continue; }
      const p = flightAt(f, m.launchAt);
      m.at = { x: p.x, y: p.y, z: flightHeight(f, m.launchAt) };
    }
    const w = weaponOfAsset(s, m.asset), g = w.guided!, v = s.vehicles.find(q => q.id === m.target);
    const to = v ? vehiclePlace(s, v) : { x: m.at.x, y: m.at.y }, dx = to.x - m.at.x, dy = to.y - m.at.y, d = Math.hypot(dx, dy, m.at.z), stepM = g.speed * STEP;
    if (d <= stepM) { applyBurst(s, w.radius, w.damage * missileShare(s, g, v), { x: to.x, y: to.y }, b.column.body, m.id, w.structure ?? 1, undefined, w.direct ? Math.atan2(dx, dy) : undefined); done.add(m.id); continue; }
    m.at = { x: m.at.x + (dx / d) * stepM, y: m.at.y + (dy / d) * stepM, z: m.at.z - (m.at.z / d) * stepM };
  }
  s.missiles = s.missiles.filter(m => !done.has(m.id));
}

/** The share of a gun's damage aircraft `asset` takes (its pass's `gunShare`; the PIG's guns path, R2). */
export const gunShareOf = (s: Battle, asset: string): number => s.fleet.find(q => q.id === asset)?.pass?.gunShare ?? 1;

/** The anti-aircraft's fire this step: each running anti-aircraft vehicle at the nearest flight it reaches (its range
 * on the ground and its ceiling); a gun's damage flows by the second, a missile's comes as one hit each reload. */
function fireAa(s: Battle, b: Balance): void {
  s.gunsOn = {};
  if (!s.flights.length) return;
  for (const v of s.vehicles) {
    const aa = typeOf(b, v).aa;
    if (!aa || v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v);
    let target: Flight | null = null, best = Infinity;
    for (const f of s.flights) {
      if ((s.airHp[f.asset] ?? 0) <= 0) continue;
      const p = flightAt(f, s.time), d = Math.hypot(p.x - at.x, p.y - at.y);
      if (reaches(aa, at, p, flightHeight(f, s.time)) && d < best) { target = f; best = d; }
    }
    if (!target) continue;
    if (aa.kind === 'gun') {
      s.gunsOn[v.id] = target.id;
      s.airHp[target.asset] = (s.airHp[target.asset] ?? 0) - aa.dps * STEP * gunShareOf(s, target.asset);
    } else if (s.time >= v.reloadAt) {
      s.shots.push({ from: { x: at.x, y: at.y }, flight: target.id, t: s.time });
      s.airHp[target.asset] = (s.airHp[target.asset] ?? 0) - aa.damage;
      v.reloadAt = s.time + aa.reload;
    }
  }
}

/** A hit bursts at `p` with its weapon's area (radius `radius`) and damage: every vehicle whose body (radius `body`) the area
 * touches loses all of the damage, the same anywhere inside (the owner, 2026-11-29: flat inside the footprint); a
 * vehicle it knocks out keeps `by`, the order it came from. Every building whose footprint it reaches takes the damage
 * times the weapon's `structure` factor, and one it destroys takes down the nest or the team in it
 * (src/rules/buildings.ts).
 * One rule for what is seen and what happens: the mark drawn for the hit is its area at its true size, so a mark that
 * touches a vehicle means that vehicle was hurt. A direct hit (`travel`: its heading, rad) into a vehicle's side or rear
 * does the table's side share of its damage (src/rules/armour.ts). */
function applyBurst(s: Battle, radius: number, damage: number, p: XY, body: number, by: string, structure: number, blast?: readonly BlastRing[], travel?: number, isRocket = false): void {
  s.bursts.push({ x: p.x, y: p.y, t: s.time, radius, ...(isRocket ? { isRocket } : {}) });
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v), gap = Math.max(0, Math.hypot(at.x - p.x, at.y - p.y) - body);
    if (gap >= radius) continue;
    // (A direct hit, travelling along `travel`, into its side or rear: src/rules/armour.ts.)
    v.hp -= travel === undefined ? damage : damage * sideShareOn(s, v, travel);
    if (v.hp <= 0) { v.hp = 0; v.by = by; s.kills++; payReward(s, v); }
  }
  // A carrier of smoke near it, still running, fires it (src/rules/smoke.ts).
  setOffSmoke(s, p, v => vehiclePlace(s, v), v => typeOf(s.cfg, v));
  // Our own units are hurt alike (the owner: our bombs and shells hurt our own).
  hurtUnits(s, s.cfg, p, radius, damage, body, () => 1);
  hurtOurs(s, p, radius, damage, body);
  // The buildings it reaches (the owner, 2026-12-01: everything drawn can be destroyed).
  const gone = hurtBuildings(s.cfg.structures, s.wrecks, s.fallen, s.time, p, radius, damage, structure, stageBookOf(s), blast);
  if (gone.length) {
    s.razed += gone.filter(i => !isHeld(s, s.cfg, i)).length;
    collapseHouses(s, s.cfg, gone, by, v => { s.kills++; payReward(s, v); });
  }
  // The dam, if it reaches its crest with a heavy enough hit (src/rules/dam.ts).
  hurtDam(s, p, radius, damage, structure);
  // The bridges it reaches; one it brings down drops what is on it and sends the rest round (src/rules/bridges.ts).
  for (const id of hurtBridges(s.cfg.bridges, s.bridgeDamage, s.bridgesDown, p, radius, damage, structure)) dropBridge(s, id, p, by);
}

/** Bridge `id` down at `p` (the burst's point), by order `by`: what is on its span is lost with it (paid as knocked out),
 * each vehicle behind it on a road over it takes its detour from where it stands, and every wave sent after on such a
 * road takes the detour (src/rules/bridges.ts). */
function dropBridge(s: Battle, id: string, p: XY, by: string): void {
  s.bridgesDown[id] = { t: s.time, x: p.x, y: p.y };
  const crossings = s.cfg.crossings ?? [];
  for (const c of crossings) if (c.bridge === id) s.detoured[c.route] = c.detour;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.at) continue;
    const next = afterFall(crossings, id, v.route, v.along);
    if (next === 'lost') { v.hp = 0; v.by = by; s.kills++; payReward(s, v); } else if (next) { v.route = next.route; v.along = next.along; }
  }
}

/** A vehicle knocked out pays its type's reward, shown rising from where it stands. */
function payReward(s: Battle, v: Vehicle): void {
  const reward = s.cfg.types[v.type]?.reward ?? 0;
  if (!reward) return;
  s.money += reward;
  const p = vehiclePlace(s, v);
  s.earned.push({ x: p.x, y: p.y, amount: reward, t: s.time });
}
