/**
 * The battle (a video game's rules): columns of enemy vehicles enter at the area's entries at a set interval and drive
 * the roads (src/rules/roadGraph.ts) to the position the player holds; each vehicle inside the position wears its hold
 * down, and at zero the position falls and the battle is lost. A column mixes vehicle types, some of them
 * anti-aircraft (src/rules/air.ts). The player has assets: each ordered by a press and a drag (src/rules/pattern.ts),
 * its hits landing after its time to impact, scattered, each burst taking hit points from the vehicles near it; then
 * it rearms. An aircraft asset flies its strike on a pass the anti-aircraft can reach; shot down, it is gone for the
 * mission. Every number comes from the balance table (src/balance.json). Pure and seeded; stepped at the clock's
 * fixed STEP.
 *
 * @module
 */
import { createRng, type Rng } from './rng';
import { placeAlong, routeOf, type Route } from './road';
import { STEP } from './clock';
import { aimsOf, layPattern, type Laid, type Pattern, type XY } from './pattern';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';
import { flightAt, flightHeight, flightOf, flightPose, flightTo, reaches, type AaSpec, type Flight, type PassSpec } from './air';

/** A guided weapon's flight (src/balance.json `weapons[].guided`): how long before launch the aircraft appears, s, how
 * far short of its target it launches, m, and the missile's speed, m/s. */
export interface GuidedSpec { lead: number; standOff: number; speed: number }

/** A weapon (src/balance.json `assets[].weapons`): its name, its pattern, its time to impact, s (a guided one's is
 * worked out from its flight), its scatter, m, the radius of each hit's area, m, its damage, the rounds an asset
 * carries per sortie, and, for a guided missile, its flight. */
export interface WeaponSpec { id: string; name: string; pattern: Pattern; toImpact: number; scatter: number; radius: number; damage: number; rounds: number; guided?: GuidedSpec }

/** An asset's numbers (src/balance.json `assets`): its weapons, its approach for a click, deg, the time it needs between
 * passes while it has rounds left, s, its rearm once every weapon is empty, s (which refills them all), and, for an
 * aircraft, its pass. */
export interface AssetSpec { id: string; name: string; weapons: WeaponSpec[]; approach: number; turn: number; rearm: number; pass?: PassSpec; template?: string }

/** A vehicle type (src/balance.json `types`): its hit points, the money it pays when knocked out, and its
 * anti-aircraft weapon if it has one. */
export interface VehicleType { hp: number; reward?: number; aa?: AaSpec }

/** The waves (src/balance.json `waves`): when the first comes and the time between waves, s; each wave's vehicles in
 * order (`mixes`, one list a wave); past the last, the last again with `growth` added once more for every wave further;
 * the money for beating a wave (every vehicle of it knocked out), growing by `bonusGrowth` a wave; and the pace: the
 * first wave drives at `pace.start` of the column's speed, building to the whole of it over `pace.waves` waves (a
 * newcomer finds his feet before the pace is full). */
export interface WavesSpec { first: number; every: number; mixes: string[][]; growth: string[]; bonus: number; bonusGrowth: number; pace?: { start: number; waves: number } }

/** A shop item (src/balance.json `shop`): another of an asset (by its template's id) or an upgrade (one more round of a
 * weapon for every asset that carries it, now and bought later), its price, and how long a bought asset takes to
 * arrive, s. */
export interface ShopItem { id: string; asset?: string; upgrade?: { weapon: string; rounds: number }; price: number; delay: number }

/** The balance table's numbers the battle reads (src/balance.json). */
export interface Balance {
  /** The columns: their vehicles' types in order (src/balance.json `types`), the gap between them, m, their speed, m/s,
   * the radius of a vehicle's body, m (a hit's area touching it hurts it; one size for every type), and when they
   * come, s. */
  column: { types: string[]; gap: number; speed: number; body: number; every: number; firstAt: number };
  types: Record<string, VehicleType>;
  /** The position held: its centre (m, the area's frame), its radius, m, its hold, and how much each enemy vehicle
   * inside it takes from the hold each second. */
  position: { x: number; y: number; radius: number; hold: number; drain: number };
  /** Where the columns come in (m, the area's frame), taken in turn. */
  entries: [number, number][];
  /** The assets' templates; the player's fleet is made of copies of them (`fleet.start` at the start, bought later). */
  assets: AssetSpec[];
  /** Waves of columns in place of the fixed column (absent: one column of `column.types` every `column.every` s). */
  waves?: WavesSpec;
  /** The money at the start, the fleet at the start (template ids), and the shop. */
  economy?: { start: number };
  fleet?: { start: string[] };
  shop?: ShopItem[];
  /** The look's own figures, laid over the table where it plays (src/lookMain.ts): for now the vehicles' body. */
  look?: { column?: Partial<Balance['column']> };
}

/** The table as the look plays it: its `look` figures laid over it (a copy; the table itself untouched). */
export function lookBalance(b: Balance): Balance {
  return { ...b, column: { ...b.column, ...(b.look?.column ?? {}) } };
}

/** A vehicle: its id, its type, its route, its place in its column (0 the lead), how far along its route, m, its hit
 * points (out of action at 0), and when its missile is ready again (game time, s). */
export interface Vehicle { id: string; type: string; route: number; slot: number; along: number; hp: number; reloadAt: number; wave: number }
/** A strike on its way: which asset, the pattern as laid, where each hit was aimed and will land, when (s), and the
 * flight that carries it (an aircraft asset's). */
export interface Strike { asset: string; weapon: string; laid: Laid; aims: XY[]; impacts: XY[]; at: number; flight?: string }
/** A burst: where, when (game time, s), and the radius of its area, m (what it hurts, and the mark drawn for it). */
export interface Burst { x: number; y: number; t: number; radius: number }
/** A guided missile due to be launched (when its flight reaches its launch point, if it is still flying), or in the air:
 * its asset and weapon, its target, its flight, when it is launched, and where it is (m; z its height above the ground)
 * once launched. */
export interface Missile { id: string; asset: string; weapon: string; target: string; flight: string; launchAt: number; at?: { x: number; y: number; z: number } }

/** An aircraft shot down: where it was hit, its heading, height and speed, and when (s) (the picture draws it
 * falling). */
export interface Fall { x: number; y: number; heading: number; height: number; speed: number; t: number;
  /** The asset it was (Flight.asset): the picture's aircraft window finds its own falling by it. */
  asset: string }
/** A missile fired: from where, at which flight, when (s) (the picture draws its trail by time). */
export interface Shot { from: XY; flight: string; t: number }

/** The battle's state. */
export interface Battle {
  time: number;
  rng: Rng;
  /** A route from each entry to the position. */
  routes: Route[];
  vehicles: Vehicle[];
  strikes: Strike[];
  /** The aircraft on their passes now. */
  flights: Flight[];
  /** Each aircraft asset's hit points left (by asset id); destroyed at 0. */
  airHp: Record<string, number>;
  /** The missiles fired so far, and which guns fire at which flight this step (vehicle id to flight id). */
  shots: Shot[];
  gunsOn: Record<string, string>;
  /** The aircraft shot down so far. */
  falls: Fall[];
  /** The guided missiles due or in the air. */
  missiles: Missile[];
  /** Each asset's rounds left, by weapon id. */
  rounds: Record<string, Record<string, number>>;
  /** The bursts so far (the picture draws the recent ones by time, and a mark for each). */
  bursts: Burst[];
  /** When each asset is ready again (game time, s), by its id. */
  readyAt: Record<string, number>;
  /** The position's hold left; the battle is lost at 0. */
  hold: number;
  /** Columns sent, vehicles knocked out, enemy vehicles in the position now, aircraft lost, flights flown. */
  sent: number;
  kills: number;
  inside: number;
  lost: number;
  flown: number;
  /** When the next column enters (game time, s). */
  nextColumn: number;
  /** The balance table the battle runs on. */
  cfg: Balance;
  /** The player's fleet now (copies of the asset templates, each under its own id), and the assets bought on their way
   * (each arriving at its time). */
  fleet: AssetSpec[];
  arriving: { asset: AssetSpec; at: number }[];
  /** The upgrades bought (src/balance.json `shop[].upgrade`), applied to every asset of the fleet now and later. */
  upgrades: { weapon: string; rounds: number }[];
  /** The money now, and each sum earned (where, how much, when: the picture shows it rising from the wreck). */
  money: number;
  earned: { x: number; y: number; amount: number; t: number }[];
  /** The waves beaten. */
  beaten: number[];
}

/** The routes from each entry to the position along the roads, each entry snapped to the nearest road joined to the
 * position's. */
export function routesOf(g: RoadGraph, b: Balance): Route[] {
  const to = nearestNode(g, b.position.x, b.position.y), joined = joinedTo(g, to);
  return b.entries.map(([x, y]) => shortestWay(g, nearestNode(g, x, y, joined), to)).filter((w): w is [number, number][] => !!w && w.length > 1).map(routeOf);
}

/** A battle at its start, its columns on `routes`, seeded. */
export function newBattle(routes: Route[], b: Balance, seed: number): Battle {
  if (!routes.length) throw new Error('no entry reaches the position by road');
  const s: Battle = { time: 0, rng: createRng(seed), routes, vehicles: [], strikes: [], flights: [], airHp: {}, shots: [], gunsOn: {}, falls: [], missiles: [], rounds: {}, bursts: [], readyAt: {}, hold: b.position.hold, sent: 0, kills: 0, inside: 0, lost: 0, flown: 0, nextColumn: b.waves?.first ?? b.column.firstAt, cfg: b, fleet: [], arriving: [], upgrades: [], money: b.economy?.start ?? 0, earned: [], beaten: [] };
  // The fleet at the start: the templates named (all of them when the table names none).
  for (const id of b.fleet?.start ?? b.assets.map(a => a.id)) { const t = b.assets.find(a => a.id === id); if (t) join(s, t); }
  return s;
}

/** An asset's rounds when it is rearmed. */
const fullRounds = (a: AssetSpec): Record<string, number> => Object.fromEntries(a.weapons.map(w => [w.id, w.rounds]));

/** A copy of template `t` joins the fleet under its own id (the template's for the first, then numbered), with the
 * upgrades bought so far, its hit points and its rounds full. */
function join(s: Battle, t: AssetSpec): AssetSpec {
  // The template's own id the first time; then numbered by every asset the battle has had (never used twice).
  const id = s.rounds[t.id] === undefined ? t.id : `${t.id}-${Object.keys(s.rounds).length + 1}`;
  const a: AssetSpec = { ...structuredClone(t), id, template: t.id };
  for (const u of s.upgrades) for (const w of a.weapons) if (w.id === u.weapon) w.rounds += u.rounds;
  s.fleet.push(a);
  if (a.pass) s.airHp[a.id] = a.pass.hp;
  s.rounds[a.id] = fullRounds(a);
  return a;
}

/** Buys shop item `id` if the money is there: an asset on its way (it arrives after the item's delay), or an upgrade
 * applied at once. False (and nothing done) when it cannot be afforded or the battle is lost. */
export function buy(s: Battle, id: string): boolean {
  const item = s.cfg.shop?.find(q => q.id === id);
  if (!item || isLost(s) || s.money < item.price) return false;
  s.money -= item.price;
  const t = item.asset ? s.cfg.assets.find(a => a.id === item.asset) : undefined;
  if (t) s.arriving.push({ asset: t, at: s.time + item.delay });
  if (item.upgrade) {
    s.upgrades.push(item.upgrade);
    for (const a of s.fleet) for (const w of a.weapons) if (w.id === item.upgrade.weapon) { w.rounds += item.upgrade.rounds; const left = s.rounds[a.id]; if (left) left[w.id] = (left[w.id] ?? 0) + item.upgrade.rounds; }
  }
  return true;
}

/** The vehicles of wave `n` (from 0): its mix, or past the last the last with the growth added once more a wave. */
export function waveMix(w: WavesSpec, n: number): string[] {
  const last = w.mixes.length - 1;
  if (n <= last) return w.mixes[n]!;
  return [...w.mixes[last]!, ...Array.from({ length: n - last }, () => w.growth).flat()];
}

/** A copy of the battle that can be stepped on without touching it (the forecast while ordering). */
export function cloneBattle(s: Battle): Battle {
  const rng = createRng(1);
  rng.state = s.rng.state;
  return { ...structuredClone({ ...s, rng: undefined, routes: [], cfg: undefined }), routes: s.routes, rng, cfg: s.cfg };
}

/** Whether the battle is lost: the position has fallen. */
export const isLost = (s: Battle): boolean => s.hold <= 0;

/** Whether an aircraft asset has been shot down (gone for the mission). */
export const isDown = (s: Battle, a: AssetSpec): boolean => !!a.pass && (s.airHp[a.id] ?? 0) <= 0;

/** Whether an asset can be ordered now (with weapon `w`, when given: it must have rounds of it left). */
export const isReady = (s: Battle, a: AssetSpec, w?: WeaponSpec): boolean => !isLost(s) && !isDown(s, a) && s.time >= (s.readyAt[a.id] ?? 0) && (!w || (s.rounds[a.id]?.[w.id] ?? 0) > 0);

/** An asset's weapon `k` (the first when out of range). */
export const weaponOf = (a: AssetSpec, k: number): WeaponSpec => a.weapons[k] ?? a.weapons[0]!;

/** The running vehicle a guided weapon pressed at `at` takes: the nearest (never a refusal), or null when none runs. */
export const guidedTarget = (s: Battle, at: XY): Vehicle | null => nearestVehicle(s, at);

/** An asset's approach for a click, rad (`approach`, degrees clockwise from north). */
export const approachOf = (a: AssetSpec): number => (a.approach * Math.PI) / 180;

/** A vehicle's type. */
export const typeOf = (b: Balance, v: Vehicle): VehicleType => b.types[v.type] ?? { hp: 100 };

/** The side an aircraft breaks to after its release: away from the nearest running anti-aircraft vehicle within half
 * again its reach of the release point (the threat it turns its back on); with none, to the right for the first of its
 * kind and alternating (an even asset number left), so a combined strike's aircraft fan out. */
function breakSide(s: Battle, f: Flight): 1 | -1 {
  const at = flightAt(f, f.releaseAt);
  let best = Infinity, side: 1 | -1 = (Number(f.asset.split('-')[1] ?? 1) % 2 === 0 ? -1 : 1);
  for (const v of s.vehicles) {
    const aa = typeOf(s.cfg, v).aa;
    if (!aa || v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d > 1.5 * aa.range || d >= best) continue;
    best = d;
    // The vehicle to the right of the heading (its cross product negative here): break left, and the other way.
    const cross = Math.sin(f.heading) * (p.y - at.y) - Math.cos(f.heading) * (p.x - at.x);
    side = cross < 0 ? -1 : 1;
  }
  return side;
}

/** Orders asset `a`'s weapon `w` on the pattern drawn from `start` to `end` (src/rules/pattern.ts layPattern): its hits
 * land after its time to impact, each scattered; an aircraft asset flies the pass that carries them. A guided weapon
 * takes the vehicle nearest the press; its aircraft launches it short of that vehicle (the drag, if any, sets the
 * approach) and the missile follows its target. One round of the weapon is spent; the asset then turns, or rearms once
 * it is empty. False (and nothing done) while it is not ready or has no round of `w`. */
export function orderStrike(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY): boolean {
  if (!isReady(s, a, w)) return false;
  const laid = layPattern(w.pattern, start, end, approachOf(a));
  let impactAt = s.time + w.toImpact;
  if (w.guided && a.pass) {
    const target = guidedTarget(s, start);
    if (!target) return false;
    const g = w.guided, launchAt = s.time + g.lead, then = placeIn(s, s.cfg, target, g.lead);
    const at = { x: then.x - Math.sin(laid.heading) * g.standOff, y: then.y - Math.cos(laid.heading) * g.standOff };
    const flight = flightTo(`f${s.flown++}`, a.id, a.pass, at, laid.heading, s.time, launchAt, 200);
    flight.side = breakSide(s, flight);
    s.flights.push(flight);
    s.missiles.push({ id: `m${s.flown}`, asset: a.id, weapon: w.id, target: target.id, flight: flight.id, launchAt });
    impactAt = launchAt + g.standOff / g.speed;
  } else {
    // A point weapon unguided takes the vehicle nearest the press (the owner's "one chosen vehicle").
    const target = w.pattern.shape === 'point' ? nearestVehicle(s, start) : null;
    const aims = target ? [vehiclePlace(s, target)] : aimsOf(w.pattern, laid, s.rng);
    const impacts = aims.map(p => {
      const r = w.scatter * Math.sqrt(s.rng.next()), t = s.rng.next() * 2 * Math.PI;
      return { x: p.x + Math.sin(t) * r, y: p.y + Math.cos(t) * r };
    });
    const flight = a.pass ? flightOf(`f${s.flown++}`, a.id, a.pass, laid, s.time, impactAt) : null;
    if (flight) { flight.side = breakSide(s, flight); s.flights.push(flight); }
    s.strikes.push({ asset: a.id, weapon: w.id, laid, aims: aims.map(p => ({ x: p.x, y: p.y })), impacts, at: impactAt, ...(flight ? { flight: flight.id } : {}) });
  }
  const left = s.rounds[a.id]!;
  left[w.id] = (left[w.id] ?? 0) - 1;
  s.readyAt[a.id] = Object.values(left).some(n => n > 0) ? s.time + a.turn : impactAt + a.rearm;
  return true;
}

/** The running vehicle nearest `at`, or null. */
function nearestVehicle(s: Battle, at: XY): Vehicle | null {
  let best: Vehicle | null = null, bestD = Infinity;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

/** A vehicle's ground speed now, m/s: the column's while it drives, 0 once stopped at its road's end or knocked out. */
export const speedOf = (s: Battle, b: Balance, v: Vehicle): number => (v.hp > 0 && v.along >= 0 && v.along < s.routes[v.route]!.length - v.slot * b.column.gap * 0.5 ? driveSpeed(b, v) : 0);

/** A vehicle's tactical number: its column's digit (1 to 9, round again) then its place in the column, from 1. */
export const numberOf = (v: Vehicle): number => { const col = Number(v.id.slice(1, v.id.indexOf('-'))); return (col % 9 + 1) * 100 + v.slot + 1; };

/** A vehicle's speed while it drives, m/s: the column's, times its wave's pace (src/balance.json waves.pace). */
export function driveSpeed(b: Balance, v: Vehicle): number {
  const pace = b.waves?.pace;
  return b.column.speed * (pace ? Math.min(1, pace.start + ((1 - pace.start) * v.wave) / Math.max(1, pace.waves)) : 1);
}

/** Where a vehicle is (m, the area's frame) and its heading. */
export const vehiclePlace = (s: Battle, v: Vehicle) => placeAlong(s.routes[v.route]!, v.along);

/** Where a vehicle will be in `dt` s at the column's speed if nothing stops it. */
export const placeIn = (s: Battle, b: Balance, v: Vehicle, dt: number) => placeAlong(s.routes[v.route]!, Math.min(s.routes[v.route]!.length, v.along + driveSpeed(b, v) * dt));

/** Each running vehicle on the map: where it is now and where it will be in `dt` s if nothing stops it. */
export function vehiclesIn(s: Battle, b: Balance, dt: number): { now: XY; then: XY }[] {
  return s.vehicles.filter(v => v.hp > 0 && v.along + driveSpeed(b, v) * dt >= 0).map(v => { const n = vehiclePlace(s, { ...v, along: Math.max(0, v.along) }), t = placeIn(s, b, v, dt); return { now: { x: n.x, y: n.y }, then: { x: t.x, y: t.y } }; });
}

/** One step: a column sent when due, the vehicles driven on along their roads into the position, the hold worn down by
 * the enemy inside it, the anti-aircraft's fire on the flights, the flights that are shot down or done taken away, the
 * strikes landed when due (an aircraft's only if it lived to let go) and their damage dealt. */
export function step(s: Battle, b: Balance): void {
  s.time += STEP;
  if (!isLost(s) && s.time >= s.nextColumn) {
    const route = s.sent % s.routes.length, types = b.waves ? waveMix(b.waves, s.sent) : b.column.types;
    types.forEach((type, k) => s.vehicles.push({ id: `c${s.sent}-${k}`, type, route, slot: k, along: -k * b.column.gap, hp: b.types[type]?.hp ?? 100, reloadAt: 0, wave: s.sent }));
    s.sent++;
    s.nextColumn += b.waves?.every ?? b.column.every;
  }
  // The assets bought join the fleet when they arrive.
  for (const r of s.arriving.filter(q => q.at <= s.time)) join(s, r.asset);
  s.arriving = s.arriving.filter(q => q.at > s.time);
  let inside = 0;
  for (const v of s.vehicles) {
    if (v.hp <= 0) continue;
    // Each stops at the road's end behind the one before it in its column, so a column fills the position.
    v.along = Math.min(s.routes[v.route]!.length - v.slot * b.column.gap * 0.5, v.along + driveSpeed(b, v) * STEP);
    const p = vehiclePlace(s, v);
    if (v.along >= 0 && Math.hypot(p.x - b.position.x, p.y - b.position.y) <= b.position.radius) inside++;
  }
  s.inside = inside;
  if (!isLost(s)) s.hold = Math.max(0, s.hold - inside * b.position.drain * STEP);
  fireAa(s, b);
  // A flight shot down is gone, and so is its load if it had not let go yet; a flight done leaves.
  const downed = new Set(s.flights.filter(f => (s.airHp[f.asset] ?? 0) <= 0).map(f => f.id));
  s.strikes = s.strikes.filter(k => !(k.flight && downed.has(k.flight) && s.time < s.flights.find(f => f.id === k.flight)!.releaseAt));
  s.lost += downed.size;
  for (const f of s.flights.filter(q => downed.has(q.id))) { const p = flightPose(f, s.time); s.falls.push({ x: p.x, y: p.y, heading: p.heading, height: p.height, speed: f.speed, t: s.time, asset: f.asset }); }
  s.flights = s.flights.filter(f => !downed.has(f.id) && s.time < f.endAt);
  // An aircraft shot down leaves the fleet (it can be bought again).
  if (downed.size) s.fleet = s.fleet.filter(a => !a.pass || (s.airHp[a.id] ?? 0) > 0);
  for (const k of s.strikes.filter(q => q.at <= s.time)) { const w = weaponById(s, k.asset, k.weapon); for (const p of k.impacts) burst(s, w.radius, w.damage, p, b.column.body); }
  s.strikes = s.strikes.filter(q => q.at > s.time);
  flyMissiles(s, b, downed);
  // An asset emptied and past its rearm has all its rounds again.
  for (const a of s.fleet) if (s.time >= (s.readyAt[a.id] ?? 0) && !Object.values(s.rounds[a.id] ?? {}).some(n => n > 0)) s.rounds[a.id] = fullRounds(a);
  payWaves(s, b);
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

/** An asset's weapon by its id. */
const weaponById = (s: Battle, asset: string, weapon: string): WeaponSpec => { const a = s.fleet.find(q => q.id === asset) ?? s.cfg.assets.find(q => q.id === asset || asset.startsWith(`${q.id}-`))!; return a.weapons.find(w => w.id === weapon) ?? a.weapons[0]!; };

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
    const w = weaponById(s, m.asset, m.weapon), g = w.guided!, v = s.vehicles.find(q => q.id === m.target);
    const to = v ? vehiclePlace(s, v) : { x: m.at.x, y: m.at.y }, dx = to.x - m.at.x, dy = to.y - m.at.y, d = Math.hypot(dx, dy, m.at.z), stepM = g.speed * STEP;
    if (d <= stepM) { burst(s, w.radius, w.damage, { x: to.x, y: to.y }, b.column.body); done.add(m.id); continue; }
    m.at = { x: m.at.x + (dx / d) * stepM, y: m.at.y + (dy / d) * stepM, z: m.at.z - (m.at.z / d) * stepM };
  }
  s.missiles = s.missiles.filter(m => !done.has(m.id));
}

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
      s.airHp[target.asset] = (s.airHp[target.asset] ?? 0) - aa.dps * STEP;
    } else if (s.time >= v.reloadAt) {
      s.shots.push({ from: { x: at.x, y: at.y }, flight: target.id, t: s.time });
      s.airHp[target.asset] = (s.airHp[target.asset] ?? 0) - aa.damage;
      v.reloadAt = s.time + aa.reload;
    }
  }
}

/** The least share of a hit's damage a vehicle takes when the hit's area only grazes its body. */
const GRAZE = 0.25;

/** A hit bursts at `p` with its weapon's area (radius `radius`) and damage: every vehicle whose body (radius `body`) the area
 * touches loses hit points, all of the damage at the centre down to GRAZE of it where the area only grazes the body.
 * One rule for what is seen and what happens: the mark drawn for the hit is its area at its true size, so a mark that
 * touches a vehicle means that vehicle was hurt. */
function burst(s: Battle, radius: number, damage: number, p: XY, body: number): void {
  s.bursts.push({ x: p.x, y: p.y, t: s.time, radius });
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v), gap = Math.max(0, Math.hypot(at.x - p.x, at.y - p.y) - body);
    if (gap >= radius) continue;
    v.hp -= damage * (1 - (1 - GRAZE) * (gap / radius));
    if (v.hp <= 0) { v.hp = 0; s.kills++; pay(s, v); }
  }
}

/** A vehicle knocked out pays its type's reward, shown rising from where it stands. */
function pay(s: Battle, v: Vehicle): void {
  const reward = s.cfg.types[v.type]?.reward ?? 0;
  if (!reward) return;
  s.money += reward;
  const p = vehiclePlace(s, v);
  s.earned.push({ x: p.x, y: p.y, amount: reward, t: s.time });
}

/** A stretch of a pass under fire: from and to, m along the flight from where it comes in, and the anti-aircraft
 * vehicles that reach it there (where each stands at the stretch's middle). */
export interface HotStretch { from: number; to: number; by: { id: string; at: XY }[] }

/** What a pass drawn now would cost its aircraft: its flight, the hit points it would lose, whether it would be shot
 * down, the stretches of its flight within reach of an anti-aircraft weapon that can hit it (distances along it from
 * where it comes in, m; each starts where the flight enters a reach) with the vehicles that reach it, when its weapon
 * would hit, and the vehicle a guided weapon would follow. */
export interface PassForecast { flight: Flight; loss: number; isDown: boolean; hot: HotStretch[]; impactAt: number; target: string | null }

/** One order of a plan: an asset, its weapon, and the drawing's press and release. */
export interface PlannedOrder { a: AssetSpec; w: WeaponSpec; start: XY; end: XY }

/** What a pass drawn now would cost its aircraft, by running the rules on a copy of the battle (forecastPlan with the
 * one order). The same rules as the battle, so the warning is what happens unless the player changes things first. */
export function forecastPass(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY): PassForecast | null {
  return forecastPlan(s, b, [{ a, w, start, end }])[0] ?? null;
}

/** What orders given together now would cost each aircraft (a combined strike, all sent in the same instant): every
 * order laid on one copy of the battle, in turn, then the rules run until each flight has ended or been shot down. The
 * aircraft share the anti-aircraft's fire (a gun fires at one at a time, a missile launcher's reload goes on whichever
 * it shoots first) and one aircraft's weapon may knock out a vehicle before the next comes in reach, so each forecast is
 * the plan's, not its order's alone. Null for an order that is not an aircraft's pass or could not be given. */
export function forecastPlan(s: Battle, b: Balance, orders: readonly PlannedOrder[]): (PassForecast | null)[] {
  const c = cloneBattle(s);
  type Open = { from: number; to: number; by: Map<string, XY> };
  const laid = orders.map(o => {
    if (!o.a.pass || !isReady(c, o.a, o.w)) return null;
    const before = c.airHp[o.a.id] ?? 0;
    if (!orderStrike(c, o.a, o.w, o.start, o.end)) return null;
    const g = o.w.guided, missile = g ? c.missiles[c.missiles.length - 1] : undefined, strike = c.strikes[c.strikes.length - 1];
    const impactAt = g ? s.time + g.lead + g.standOff / g.speed : strike?.at ?? s.time + o.w.toImpact;
    return { o, before, flight: c.flights[c.flights.length - 1]!, impactAt, target: missile ? missile.target : null, hot: [] as HotStretch[], open: null as Open | null, isDone: false };
  });
  const close = (p: { hot: HotStretch[]; open: Open | null }) => { if (p.open) p.hot.push({ from: p.open.from, to: p.open.to, by: [...p.open.by].map(([id, at]) => ({ id, at })) }); p.open = null; };
  const live = laid.filter(p => p !== null);
  while (live.some(p => !p.isDone)) {
    step(c, b);
    for (const p of live) {
      if (p.isDone) continue;
      const f = p.flight;
      if (!(c.time < f.endAt && c.flights.some(q => q.id === f.id))) { p.isDone = true; continue; }
      const at = flightAt(f, c.time), d = f.speed * (c.time - f.t0), by = new Map<string, XY>();
      for (const v of c.vehicles) {
        const aa = typeOf(b, v).aa;
        if (!aa || v.hp <= 0 || v.along < 0) continue;
        const where = vehiclePlace(c, v);
        if (reaches(aa, where, at, flightHeight(f, c.time))) by.set(v.id, { x: where.x, y: where.y });
      }
      if (by.size) {
        p.open ??= { from: d, to: d, by: new Map() };
        p.open.to = d;
        for (const [id, w] of by) if (!p.open.by.has(id)) p.open.by.set(id, w);
      } else close(p);
    }
  }
  return laid.map(p => {
    if (!p) return null;
    close(p);
    const after = Math.max(0, c.airHp[p.o.a.id] ?? 0);
    return { flight: p.flight, loss: p.before - after, isDown: after <= 0, hot: p.hot, impactAt: p.impactAt, target: p.target };
  });
}
