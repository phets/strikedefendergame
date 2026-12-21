/**
 * The battle's state (a video game's rules): the vehicles, strikes, flights, missiles and everything else a battle
 * holds, and how one is made (its routes, its start, its waves' mixes) and copied for a forecast. Split out of
 * the old src/rules/battle.ts (now gone). Pure and seeded.
 *
 * @module
 */
import type { FenceBreak } from './fence';
import { createRng, type Rng } from './rng';
import { routeOf, type Route } from './road';
import type { Laid, XY } from './pattern';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';
import type { Smoke } from './smoke';
import type { Unit, UnitShot } from './ground';
import type { Flight } from './air';
import { seaRoute } from './water';
import type { Fallen, Staged, Wrecks } from './buildings';
import { chargesOf, positionsOf, type AssetSpec, type Balance, type WavesSpec } from './spec';
import { newFront, type FrontState } from './front';

/** A vehicle: its id, its type, its route, its place in its column (0 the lead), how far along its route, m, its hit
 * points (out of action at 0), and when its missile is ready again (game time, s). */
export interface Vehicle { id: string; type: string; route: number; slot: number; along: number; hp: number; reloadAt: number; wave: number;
  /** The order that knocked it out (its strike's or missile's id, or our unit's), once it is. */
  by?: string;
  /** Held this step: fighting one of our units, or queued behind a vehicle that is (src/rules/ground.ts). */
  isHalted?: boolean;
  /** Where it stands, when it does not drive (a nest in its building, src/rules/dismount.ts): its place, not its road’s. */
  at?: XY;
  /** The way it faces where it stands `at`, rad clockwise from north (a tank of the enemy's line, src/rules/front.ts;
   * north when absent), and the front's stretch it stands on (from 0). */
  facing?: number;
  stretch?: number;
  /** A line tank's: whether it is driving after its line (a standing tank takes less of a shot), and the bearing of
   * its last shot at the front (rad, clockwise from north: its turret's, for the picture). */
  isMoving?: boolean;
  aim?: number;
  /** A line tank's place in its line: m across the front's axis, and m behind its line (src/rules/front.ts). */
  across?: number;
  behind?: number;
  /** A line tank's moves (src/rules/frontBound.ts Mover): how far along the front's strip its place is, m; the places
   * it still passes on its way there; when it sets off (game time, s); whether its move is a bound of its line; the
   * place across the strip it shifts toward to close a gap; and, knocked out, whether its gap has been seen to. */
  depth?: number;
  path?: number[];
  goAt?: number;
  isBounding?: boolean;
  shift?: number;
  fell?: true;
  /** One of the enemy's tanks that stand round the end of our line on the front's open flank
   * (src/rules/frontFlank.ts): its place is beyond the strip's side, and it faces into the strip. */
  flank?: true;
  /** One of the enemy's that stands off the strip (src/rules/frontStand.ts): on a post of his held lines, or at its
   * assault column's road's end. It belongs to no stretch. */
  stand?: 'post' | 'assault';
  /** One of the tanks sent to fill the enemy's line (src/rules/frontRefill.ts): the stretch it fills (it chooses
   * nothing on its way). */
  refill?: number;
  /** The building place it holds (a nest). */
  spot?: string;
  /** Whether its squad has got out (a carrier, src/rules/dismount.ts). */
  isEmptied?: boolean;
  /** Whether it has fired its smoke (src/rules/smoke.ts). */
  hasSmoked?: boolean;
  /** Turned back once the enemy's attack is called off (src/rules/frontCallOff.ts): it drives back down its road,
   * facing the way it came, and leaves the table at its road's start. */
  isTurned?: true }
/** A strike on its way: which asset, the pattern as laid, where each hit was aimed and will land, when (s), and the
 * flight that carries it (an aircraft asset's). */
interface Strike { id: string; asset: string; weapon: string; laid: Laid; aims: XY[]; impacts: XY[]; at: number; flight?: string }
/** A burst: where, when (game time, s), and the radius of its area, m (what it hurts, and the mark drawn for it);
 * `isRocket` a rocket's of a strafe (src/rules/pattern.ts rocketsOf: the picture draws it as one). */
interface Burst { x: number; y: number; t: number; radius: number; isRocket?: boolean }
/** A guided missile due to be launched (when its flight reaches its launch point, if it is still flying), or in the air:
 * its asset and weapon, its target, its flight, when it is launched, and where it is (m; z its height above the ground)
 * once launched. */
interface Missile { id: string; asset: string; weapon: string; target: string; flight: string; launchAt: number; at?: { x: number; y: number; z: number } }

/** An aircraft shot down: where it was hit, its heading, height and speed, and when (s) (the picture draws it
 * falling). */
export interface Fall { x: number; y: number; heading: number; height: number; speed: number; t: number;
  /** The asset it was (Flight.asset): the picture's aircraft window finds its own falling by it. */
  asset: string }
/** A missile fired: from where, at which flight, when (s) (the picture draws its trail by time). */
interface Shot { from: XY; flight: string; t: number }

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
  /** When each aircraft's last flight left the world (by asset id), s: the picture's ring of its reload runs from it;
   * the rules decide nothing by it. */
  landedAt?: Record<string, number>;
  /** Each aircraft asset's hit points left (by asset id); destroyed at 0. */
  airHp: Record<string, number>;
  /** The missiles fired so far, and which guns fire at which flight this step (vehicle id to flight id). */
  shots: Shot[];
  gunsOn: Record<string, string>;
  /** The aircraft shot down so far. */
  falls: Fall[];
  /** The guided missiles due or in the air. */
  missiles: Missile[];
  /** Each asset's charges left, by weapon id (src/rules/cooldown.ts). */
  rounds: Record<string, Record<string, number>>;
  /** The bursts so far (the picture draws the recent ones by time, and a mark for each). */
  bursts: Burst[];
  /** The smoke clouds fired so far (src/rules/smoke.ts; the picture draws those still standing). */
  smokes?: Smoke[];
  /** When each asset is ready again (game time, s), by its id. */
  readyAt: Record<string, number>;
  /** The main position's hold left, and every position's (positionsOf's order); the battle is lost when any reaches 0
   * (the owner's choice of 2026-11-26). */
  hold: number;
  holds: number[];
  /** The enemy vehicles inside each position now (positionsOf's order). */
  insides: number[];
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
  /** The strikes ordered so far (each strike's id, `k` and its number). */
  ordered: number;
  /** Our ground units placed (src/rules/ground.ts), those destroyed kept at 0 hit points, and their shots of the last
   * SHOT_S s (for the picture). */
  units: Unit[];
  unitShots: UnitShot[];
  /** The money now, and each sum earned (where, how much, when: the picture shows it rising from the wreck). */
  money: number;
  earned: { x: number; y: number; amount: number; t: number }[];
  /** The waves beaten. */
  beaten: number[];
  /** The waves called early (src/rules/earlyCall.ts), by number. */
  called: number[];
  /** The damage done so far to its buildings, by building index (src/rules/buildings.ts); a building whose damage
   * reaches its hit points is destroyed. */
  wrecks: Wrecks;
  /** The buildings fallen, by index: when, and the burst's point (src/rules/buildings.ts Fall), for the picture. */
  fallen: Fallen;
  /** The buildings' stages before their fall (damaged, burning), by index: when each was crossed and the burst's point
   * (src/rules/buildings.ts Staged), for the picture; absent in a black box written before stages were kept. */
  staged?: Staged;
  /** Where a vehicle has driven through the border fence (src/rules/fence.ts), in order: absent until one has. */
  fenceBreaks?: FenceBreak[];
  /** The empty houses destroyed so far: neither an enemy nest nor our team in them as they fell (the spare-the-town
   * star, src/rules/stars.ts). */
  razed: number;
  /** The damage done so far to each destructible bridge (src/rules/bridges.ts), by id; those down, with when they fell
   * and the burst's point (for the picture); and each wave route whose bridge is down, with the detour its waves take
   * from then on. */
  bridgeDamage: Record<string, number>;
  bridgesDown: Record<string, { t: number; x: number; y: number }>;
  detoured: Record<number, number>;
  /** The damage done so far to the mission's dam, and its breach once it gives: when, and the hit's point (for the
   * picture's flood; src/rules/dam.ts). */
  damDamage?: number;
  breach?: { t: number; x: number; y: number };
  /** A front mission's front (src/rules/front.ts): our line on each stretch and our tanks. Absent in every other
   * battle, which steps exactly as it did without it. */
  front?: FrontState;
}

/** The routes from each entry to its position along the roads (b.entryTo; the main one when absent), each entry
 * snapped to the nearest road joined to the position's. */
export function routesOf(g: RoadGraph, b: Balance): Route[] {
  const ps = positionsOf(b);
  return b.entries.flatMap(([x, y], i) => {
    const k = b.entryTo?.[i] ?? 0, p = ps[k] ?? b.position, to = nearestNode(g, p.x, p.y), land = b.landings?.[i] ?? null, out = b.ways?.[i] ?? null;
    // From the sea: straight over the water to its beach, then by road from the beach (src/rules/water.ts). Out of a
    // yard: through its way's points from the first (its building's yard; the entry is the building it rolls out of, as
    // a road's node near its entry is where any other column starts), then by road from the last.
    const from = land ?? out?.[out.length - 1] ?? [x, y], w = shortestWay(g, nearestNode(g, from[0], from[1], joinedTo(g, to)), to);
    if (!w || w.length < 2) return [];
    const sea = land ? seaRoute([x, y], land, w) : null;
    return [{ ...routeOf(sea?.pts ?? (out ? [...out, ...w] : w)), ...(sea ? { water: sea.water } : {}), ...(k ? { to: k } : {}) }];
  });
}

/** A battle at its start, its columns on `routes`, seeded. */
export function newBattle(routes: Route[], b: Balance, seed: number): Battle {
  if (!routes.length) throw new Error('no entry reaches the position by road');
  const s: Battle = { time: 0, rng: createRng(seed), routes, vehicles: [], strikes: [], flights: [], airHp: {}, shots: [], gunsOn: {}, falls: [], missiles: [], rounds: {}, bursts: [], readyAt: {}, hold: b.position.hold, holds: positionsOf(b).map(p => p.hold), insides: positionsOf(b).map(() => 0), sent: 0, kills: 0, inside: 0, lost: 0, flown: 0, nextColumn: b.waves?.first ?? b.column.firstAt, cfg: b, fleet: [], arriving: [], ordered: 0, units: [], unitShots: [], money: b.economy?.start ?? 0, earned: [], beaten: [], called: [], wrecks: {}, fallen: {}, staged: {}, razed: 0, bridgeDamage: {}, bridgesDown: {}, detoured: {} };
  // The fleet at the start: the templates named (all of them when the table names none).
  for (const id of b.fleet?.start ?? b.assets.map(a => a.id)) { const t = b.assets.find(a => a.id === id); if (t) addToFleet(s, t); }
  // A front mission's two lines, standing (src/rules/front.ts): ours in the front's state, the enemy's as vehicles.
  if (b.front) { const lines = newFront(b, routes, seed); s.front = lines.front; s.vehicles.push(...lines.theirs); }
  return s;
}

/** An asset's charges when its cooldown has refilled them. */
export const fullRounds = (a: AssetSpec): Record<string, number> => ({ [a.weapon.id]: chargesOf(a) });

/** A copy of template `t` joins the fleet under its own id (the template's for the first, then numbered), its hit points
 * and its rounds full. */
export function addToFleet(s: Battle, t: AssetSpec): AssetSpec {
  // The template's own id the first time; then numbered by every asset the battle has had (never used twice).
  const id = s.rounds[t.id] === undefined ? t.id : `${t.id}-${Object.keys(s.rounds).length + 1}`;
  const a: AssetSpec = { ...structuredClone(t), id, template: t.id };
  s.fleet.push(a);
  if (a.pass) s.airHp[a.id] = a.pass.hp;
  s.rounds[a.id] = fullRounds(a);
  return a;
}

/** The vehicles of wave `n` (from 0): its mix, or past the last the last with the growth added once more a wave (or
 * every `growthEvery` waves). */
export function waveMix(w: WavesSpec, n: number): string[] {
  const last = w.mixes.length - 1;
  if (n <= last) return w.mixes[n]!;
  return [...w.mixes[w.loopFrom === undefined ? last : waveRow(w, n, last + 1)]!, ...Array.from({ length: Math.floor((n - last) / (w.growthEvery ?? 1)) }, () => w.growth).flat()];
}

/** The row of a list of `rows` rows that wave `n` (from 0) reads past the list's end: where the waves repeat their
 * last act's rows (`loopFrom`), its row among those; else the rows in turn from the first. Its own row inside the list. */
export const waveRow = (w: WavesSpec, n: number, rows: number): number => (n < rows ? n : w.loopFrom === undefined || w.loopFrom >= rows ? n % rows : w.loopFrom + ((n - w.loopFrom) % (rows - w.loopFrom)));

/** Whether wave `n` (from 0) is sent together with the wave before it (a mission's `with`): by its row in the list,
 * which repeats past its end where the waves have none (a front mission's). */
export const isTogether = (w: WavesSpec, n: number): boolean => !!w.together && n > 0 && !!w.together[w.last === undefined ? waveRow(w, n, w.together.length) : n];

/** Whether wave `n` (from 0) is a counter-attack column (a mission's `counter`), by its row as `isTogether`. */
export const isCounter = (w: WavesSpec, n: number): boolean => !!w.counter?.[w.last === undefined ? waveRow(w, n, w.counter.length) : n];

/** Whether wave `n` (from 0) is a flank column (a mission's `flank`: it comes in by the front's open flank,
 * src/rules/frontFlank.ts), by its row as `isTogether`. */
export const isFlank = (w: WavesSpec, n: number): boolean => !!w.flank?.[w.last === undefined ? waveRow(w, n, w.flank.length) : n];

/** Whether wave `n` (from 0) is an assault column (a mission's `assault`: it drives its whole road and stands at its
 * end, src/rules/frontStand.ts), by its row as `isTogether`. */
export const isAssault = (w: WavesSpec, n: number): boolean => !!w.assault?.[w.last === undefined ? waveRow(w, n, w.assault.length) : n];

/** The stretches wave `n` (from 0) may join on a front, a bit a stretch (a mission's `stretches`, by its row as
 * `isTogether`): every one when it names none. */
export function sectorOf(w: WavesSpec, n: number): number {
  const s = w.sectors?.[w.last === undefined ? waveRow(w, n, w.sectors.length) : n];
  return s ? ((1 << (s[1] + 1)) - 1) & ~((1 << s[0]) - 1) : ~0;
}

/** The route wave `n` (the next to come when not given) drives: its entry's, or that route's detour once its bridge is
 * down or its dam breached (Battle.detoured); the index into Battle.routes. The rules send the wave on it
 * (src/rules/step.ts), and the entry's marks stand on it (the rules-must-show audit's row 18). */
export const waveRouteOf = (s: Battle, n = s.sent): number => { const routes = s.cfg.waveRoutes ?? s.routes.length, wave = s.cfg.waves ? waveRow(s.cfg.waves, n, routes) : n % routes; return s.detoured[wave] ?? wave; };

/** A copy of the battle that can be stepped on without touching it (the forecast while ordering). */
export function cloneBattle(s: Battle): Battle {
  const rng = createRng(1);
  rng.state = s.rng.state;
  return { ...structuredClone({ ...s, rng: undefined, routes: [], cfg: undefined }), routes: s.routes, rng, cfg: s.cfg };
}
