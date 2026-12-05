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
import { dismountSquads, type DismountSpec } from './dismount';
import { isInSmoke, setOffSmoke, type Smoke, type SmokeSpec } from './smoke';
import { collapseHouses, dropTargets, isHeld, groundFire, hurtUnits, isFree, landTeam, queueMoves, roadsOf, unitPlace, type FriendlyHit, type GroundFire, type Spot, type Unit, type UnitRow, type UnitShot } from './ground';
import { flightAt, flightHeight, flightOf, flightPose, flightTo, reaches, type AaSpec, type Flight, type PassSpec } from './air';
import { advance, isAfloat, seaRoute, WATER_SHARE } from './water';
import { advanceClimbing, climbShareAt } from './climb';
import { isCovered } from './cover';
import { afterFall, hurtBridges, throughSlow, type BridgeSpec, type Crossing } from './bridges';
import { floodStep, hurtDam, isWading, type DamBalance } from './dam';
import { hurtBuildings, stageBookOf, type BlastRing, type BuildingsSpec, type Fallen, type Staged, type Structure, type Wrecks } from './buildings';

/** A guided weapon's flight (src/balance.json `assets[].weapon.guided`): how long before launch the aircraft appears,
 * s, how far short of its target it launches, m, the missile's speed, m/s, what it can take (`aa`: only an
 * anti-aircraft vehicle, a radar-hunting missile; `any` or absent: any vehicle, at full damage; a tree node may set
 * `any`, the WEASEL's multi-role path, the owner 2026-11-30), the share of its damage on a vehicle that is not
 * anti-aircraft (`share`, 1 when absent: the WEASEL's path A takes them at half, then full damage, the owner
 * 2026-11-30), and whether it is wire-guided (its glyph trails a wire; no rule reads it). */
export interface GuidedSpec { lead: number; standOff: number; speed: number; only?: 'aa' | 'any'; share?: number; wire?: boolean }

/** A weapon (src/balance.json `assets[].weapon`): its name, its pattern, its time to impact, s (a guided one's is
 * worked out from its flight), its scatter, m, the radius of each hit's area, m, its damage, the rounds an asset
 * carries per sortie, and, for a guided missile, its flight. */
export interface WeaponSpec { id: string; name: string; pattern: Pattern; toImpact: number; scatter: number; radius: number; damage: number; rounds: number; guided?: GuidedSpec;
  /** A guided weapon's vehicles a call: the player presses once a vehicle while the card is picked, up to this many
   * (and the rounds left), then the pass flies, one round on each (the owner, 2026-11-30, R1: "one press per vehicle
   * while the card is picked, then it flies"). 1 or absent: one press flies it. */
  picks?: number;
  /** Paratroopers (the C-130's, src/rules/ground.ts landTeam): each impact is a team landing, which takes the nearest
   * free building place within `glide` m as a unit of row `row`, or is lost; each drop costs `cost` (refused without it). */
  drop?: DropSpec;
  /** Its share of its damage that a building takes (src/rules/buildings.ts; the owner's destruction rule of
   * 2026-12-01): big bombs above 1, the cannon and the TOW well under, the anti-radar missile 0. 1 when absent. */
  structure?: number;
  /** A bomb's blast on buildings by distance from their walls (src/rules/buildings.ts BlastRing; the owner, 2026-12-02):
   * when given, each of its hits takes these rings in place of its radius, damage and structure factor. */
  blast?: BlastRing[] }

/** A drop of paratroopers: the unit row a team becomes, its glide reach under canopy, m, and the money a drop costs. */
export interface DropSpec { row: string; glide: number; cost: number }

/** An asset's numbers (src/balance.json `assets`, one row per type): its one weapon, its approach for a click, deg, the
 * time it needs between passes while it has rounds left, s, its rearm once its weapon is empty, s (which refills it),
 * for an aircraft its pass and its 3D model's id (`model`, for the picture only), and its price and delay in the shop
 * (not sold when it has no price). */
export interface AssetSpec { id: string; name: string; model?: string; weapon: WeaponSpec; approach: number; turn: number; rearm: number; pass?: PassSpec; template?: string; price?: number; delay?: number }

/** A vehicle type (src/balance.json `types`): its hit points, the money it pays when knocked out, its anti-aircraft
 * weapon if it has one, and its fire on our ground units if it has any (src/rules/ground.ts). */
export interface VehicleType { hp: number; reward?: number; aa?: AaSpec; ground?: GroundFire;
  /** Whether it can come in from the sea (src/rules/water.ts): slow in water, it leaves it only at a beach. */
  amphibious?: boolean;
  /** Its speed as a share of the column’s, 1 when absent (the BMP-2’s 1.3). A column keeps its gap, so a fast
   * vehicle behind a slow one waits (src/rules/ground.ts queueMoves). */
  speed?: number;
  /** The squad it carries, dropped into the buildings it reaches as nests (src/rules/dismount.ts; the BMP-2). */
  dismount?: DismountSpec;
  /** Its smoke, fired once when a hit lands near it, hiding the forecast of the vehicles in its cloud
   * (src/rules/smoke.ts; the BTR-80). */
  smoke?: SmokeSpec }

/** The waves (src/balance.json `waves`): when the first comes and the time between waves, s (or before wave n, `before[n]`, where a mission sets it); each wave's vehicles in
 * order (`mixes`, one list a wave); past the last, the last again with `growth` added once more for every wave further;
 * the money for beating a wave (every vehicle of it knocked out), growing by `bonusGrowth` a wave; and the pace: the
 * first wave drives at `pace.start` of the column's speed, building to the whole of it over `pace.waves` waves (a
 * newcomer finds his feet before the pace is full). */
export interface WavesSpec { first: number; every: number; before?: number[]; mixes: string[][]; growth: string[]; bonus: number; bonusGrowth: number; pace?: { start: number; waves: number };
  /** The most waves sent (a mission's: its list), none after; every wave sent, the next column is never due. Absent:
   * no end (the balance tables' endless waves). */
  last?: number;
  /** The early call's bonus, as a share of the skipped seconds' worth of the next wave's bonus (src/rules/earlyCall.ts);
   * absent or 0: no call. */
  early?: number }

/** The heaviest shell's blast radius, m: the largest of the artillery's (the assets that fly no pass). The picture and
 * the sound measure "the biggest blast" by it, so they follow the table (the heavy's 60 -> 40 m, 2026-11-28). */
export const heaviestShellM = (b: Pick<Balance, 'assets'>): number => Math.max(0, ...b.assets.filter(a => !a.pass).map(a => a.weapon.radius));

/** A shop item: another of an asset (by its template's id), its price, and how long it takes to arrive, s (the asset's
 * row's; shopOf). */
export interface ShopItem { id: string; asset: string; price: number; delay: number }

/** The shop: one item for each unlocked asset type with a price, in the table's order, its id `buy-` and the type's
 * id. */
export const shopOf = (b: Balance): ShopItem[] => b.assets.flatMap(a => (a.price === undefined || (b.fleet?.unlocked && !b.fleet.unlocked.includes(a.id)) ? [] : [{ id: `buy-${a.id}`, asset: a.id, price: a.price, delay: a.delay ?? 0 }]));

/** The 3D model's id of asset `asset` (one of the fleet, or one gone from it: its template's), for the picture. */
export const modelOf = (s: Battle, asset: string): string | undefined => (s.fleet.find(a => a.id === asset) ?? s.cfg.assets.find(a => a.id === asset || asset.startsWith(`${a.id}-`)))?.model;

/** The stands taken on the shelf (the owner's unit shelf, 2026-11-28): every unit of the fleet, aircraft and artillery,
 * those on their way and those shot down counted (a lost aircraft's stand goes dark for the rest of the mission). */
export const standsTaken = (s: Battle): number => s.fleet.length + s.arriving.length;

/** The flight slots taken (`air`: the aircraft in the fleet and on their way) or the batteries (the artillery). */
export const slotsTaken = (s: Battle, air = true): number => s.fleet.filter(a => !!a.pass === air).length + s.arriving.filter(r => !!r.asset.pass === air).length;

/** The units of type `type` (an asset row's id) taken: in the fleet (shot down too) and on their way. */
export const typeTaken = (s: Battle, type: string): number => s.fleet.filter(a => (a.template ?? a.id) === type).length + s.arriving.filter(r => r.asset.id === type).length;

/** Whether shop item `i` can be bought now: the money is there and a place is free, a flight slot for an aircraft, a
 * battery's for artillery, a stand, and the type is under its most (`fleet.perType`). */
export const canBuy = (s: Battle, i: ShopItem): boolean => {
  const t = s.cfg.assets.find(a => a.id === i.asset), most = t?.pass ? s.cfg.fleet?.slots : s.cfg.fleet?.batteries;
  const stands = s.cfg.fleet?.stands, perType = s.cfg.fleet?.perType;
  return !isLost(s) && s.money >= i.price && !!t && (most === undefined || slotsTaken(s, !!t.pass) < most) && (stands === undefined || standsTaken(s) < stands) && (perType === undefined || typeTaken(s, t.id) < perType);
};

/** A position held: its id (a mission's), its centre (m, the area's frame), its radius, m, its hold, and how much each
 * enemy vehicle inside it takes from the hold each second. */
export interface Position { id?: string; x: number; y: number; radius: number; hold: number; drain: number }

/** Every position held: the main one first, then the others. */
export const positionsOf = (b: Balance): Position[] => (b.positions?.length ? [b.position, ...b.positions] : [b.position]);

/** The balance table's numbers the battle reads (src/balance.json). */
export interface Balance {
  /** The columns: their vehicles' types in order (src/balance.json `types`), the gap between them, m, their speed, m/s,
   * the radius of a vehicle's body, m (a hit's area touching it hurts it; one size for every type), and when they
   * come, s. */
  column: { types: string[]; gap: number; speed: number; body: number; every: number; firstAt: number;
    /** How close a vehicle comes behind a stopped one, m: a column halted by our unit or at our position jams up to
     * it (src/rules/ground.ts queueMoves); half the gap when absent. Driving, a column keeps the whole gap. */
    jam?: number;
    /** How far onto the map, m along its road, a vehicle is before it fights our ground units or they fire at it
     * (src/rules/ground.ts EDGE_M when absent). */
    edge?: number;
    /** The share of its speed a vehicle keeps afloat (src/rules/water.ts WATER_SHARE when absent). */
    waterShare?: number;
    /** The share of its speed a vehicle loses per unit of a climb's grade (src/rules/climb.ts; 4: −32 % on 8 %, the
     * Harz design's climbs, 2026-11-30); no climbs read when absent. */
    climb?: number;
    /** Whether a vehicle under forest is hidden from a call that picks a vehicle (src/rules/cover.ts; the Harz
     * design's forest cover, 2026-11-30). */
    cover?: boolean };
  types: Record<string, VehicleType>;
  /** The position held: its centre (m, the area's frame), its radius, m, its hold, and how much each enemy vehicle
   * inside it takes from the hold each second; the other positions held, when there are several (a mission's,
   * src/rules/mission.ts); and for each entry the position its columns drive to (its index in positionsOf; the main
   * one when absent). */
  position: Position;
  positions?: Position[];
  entryTo?: number[];
  /** Where the columns come in (m, the area's frame), taken in turn. */
  entries: [number, number][];
  /** For each entry from the sea, the beach it lands at (m, the area's frame); null for one on land (src/rules/water.ts). */
  landings?: ([number, number] | null)[];
  /** The assets' templates; the player's fleet is made of copies of them (`fleet.start` at the start, bought later). */
  assets: AssetSpec[];
  /** Waves of columns in place of the fixed column (absent: one column of `column.types` every `column.every` s). */
  waves?: WavesSpec;
  /** The money at the start; the fleet at the start (template ids), its flight slots (the most aircraft at once, those
   * on their way counted; none: no limit), its artillery batteries (the most at once, apart from the slots) and the
   * types the shop sells (all when absent); the shop is the assets'
   * prices (shopOf). */
  economy?: { start: number };
  fleet?: { start: string[]; slots?: number; batteries?: number; unlocked?: string[];
    /** The most units of one type at once (the owner, 2026-11-29: "at most 2 of every unit type, artillery
     * included"), counted as the stands are: those on their way and those shot down too; none: no limit. */
    perType?: number;
    /** The shelf's stands: the most units at once, aircraft and artillery together (standsTaken); none: no limit. */
    stands?: number };
  /** Our ground units' types (one row by role) and the prepared spots they are placed on (src/rules/ground.ts; the
   * spots move to the mission's files with the outer loop). */
  units?: UnitRow[];
  spots?: Spot[];
  /** The buildings' numbers (src/rules/buildings.ts), and the battle's own buildings: every building of its mission's
   * patch, set at its start (src/rules/mission.ts startMission; the page: src/game/app.ts). */
  buildings?: BuildingsSpec;
  structures?: Structure[];
  /** The mission's destructible bridges, the routes that run over them with their detours (src/rules/bridges.ts;
   * set at its start: src/rules/mission.ts withDetours), and how many of the battle's routes are its waves' (the
   * detours come after them). */
  bridges?: BridgeSpec[];
  crossings?: Crossing[];
  /** The mission's dam and its flood (src/rules/dam.ts), set at its start. */
  dam?: DamBalance;
  waveRoutes?: number;
  /** The look's own figures, laid over the table where it plays (src/lookMain.ts): for now the vehicles' body. */
  look?: { column?: Partial<Balance['column']> };
}

/** The table as the look plays it: its `look` figures laid over it (a copy; the table itself untouched). */
export function lookBalance(b: Balance): Balance {
  return { ...b, column: { ...b.column, ...(b.look?.column ?? {}) } };
}

/** A vehicle: its id, its type, its route, its place in its column (0 the lead), how far along its route, m, its hit
 * points (out of action at 0), and when its missile is ready again (game time, s). */
export interface Vehicle { id: string; type: string; route: number; slot: number; along: number; hp: number; reloadAt: number; wave: number;
  /** The order that knocked it out (its strike's or missile's id, or our unit's), once it is. */
  by?: string;
  /** Held this step: fighting one of our units, or queued behind a vehicle that is (src/rules/ground.ts). */
  isHalted?: boolean;
  /** Where it stands, when it does not drive (a nest in its building, src/rules/dismount.ts): its place, not its road’s. */
  at?: XY;
  /** The building place it holds (a nest). */
  spot?: string;
  /** Whether its squad has got out (a carrier, src/rules/dismount.ts). */
  isEmptied?: boolean;
  /** Whether it has fired its smoke (src/rules/smoke.ts). */
  hasSmoked?: boolean }
/** A strike on its way: which asset, the pattern as laid, where each hit was aimed and will land, when (s), and the
 * flight that carries it (an aircraft asset's). */
export interface Strike { id: string; asset: string; weapon: string; laid: Laid; aims: XY[]; impacts: XY[]; at: number; flight?: string;
  /** A drop's planned house for each team, in the impacts' order (dropHouses, at the order): each
   * canopy glides from its release over the line to this roof (the picture), and lands there if it is still free. */
  houses?: string[] }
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
  /** Each asset's rounds left, by weapon id. */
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
  /** The paratroopers lost: where each team's canopy came down short of a building (game time, s; the picture leaves a
   * white cloth there). */
  chutes?: { x: number; y: number; t: number }[];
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
}

/** The routes from each entry to its position along the roads (b.entryTo; the main one when absent), each entry
 * snapped to the nearest road joined to the position's. */
export function routesOf(g: RoadGraph, b: Balance): Route[] {
  const ps = positionsOf(b);
  return b.entries.flatMap(([x, y], i) => {
    const k = b.entryTo?.[i] ?? 0, p = ps[k] ?? b.position, to = nearestNode(g, p.x, p.y), land = b.landings?.[i] ?? null;
    // From the sea: straight over the water to its beach, then by road from the beach (src/rules/water.ts).
    const from = land ?? [x, y], w = shortestWay(g, nearestNode(g, from[0], from[1], joinedTo(g, to)), to);
    if (!w || w.length < 2) return [];
    const sea = land ? seaRoute([x, y], land, w) : null;
    return [{ ...routeOf(sea?.pts ?? w), ...(sea ? { water: sea.water } : {}), ...(k ? { to: k } : {}) }];
  });
}

/** A battle at its start, its columns on `routes`, seeded. */
export function newBattle(routes: Route[], b: Balance, seed: number): Battle {
  if (!routes.length) throw new Error('no entry reaches the position by road');
  const s: Battle = { time: 0, rng: createRng(seed), routes, vehicles: [], strikes: [], flights: [], airHp: {}, shots: [], gunsOn: {}, falls: [], missiles: [], rounds: {}, bursts: [], readyAt: {}, hold: b.position.hold, holds: positionsOf(b).map(p => p.hold), insides: positionsOf(b).map(() => 0), sent: 0, kills: 0, inside: 0, lost: 0, flown: 0, nextColumn: b.waves?.first ?? b.column.firstAt, cfg: b, fleet: [], arriving: [], ordered: 0, units: [], unitShots: [], money: b.economy?.start ?? 0, earned: [], beaten: [], called: [], wrecks: {}, fallen: {}, staged: {}, razed: 0, bridgeDamage: {}, bridgesDown: {}, detoured: {} };
  // The fleet at the start: the templates named (all of them when the table names none).
  for (const id of b.fleet?.start ?? b.assets.map(a => a.id)) { const t = b.assets.find(a => a.id === id); if (t) join(s, t); }
  return s;
}

/** An asset's rounds when it is rearmed. */
const fullRounds = (a: AssetSpec): Record<string, number> => ({ [a.weapon.id]: a.weapon.rounds });

/** A copy of template `t` joins the fleet under its own id (the template's for the first, then numbered), its hit points
 * and its rounds full. */
function join(s: Battle, t: AssetSpec): AssetSpec {
  // The template's own id the first time; then numbered by every asset the battle has had (never used twice).
  const id = s.rounds[t.id] === undefined ? t.id : `${t.id}-${Object.keys(s.rounds).length + 1}`;
  const a: AssetSpec = { ...structuredClone(t), id, template: t.id };
  s.fleet.push(a);
  if (a.pass) s.airHp[a.id] = a.pass.hp;
  s.rounds[a.id] = fullRounds(a);
  return a;
}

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

/** Whether the battle is lost: a position has fallen (any of them, the owner's choice). */
export const isLost = (s: Battle): boolean => s.hold <= 0 || s.holds.some(h => h <= 0);

/** Whether an aircraft asset has been shot down (gone for the mission). */
export const isDown = (s: Battle, a: AssetSpec): boolean => !!a.pass && (s.airHp[a.id] ?? 0) <= 0;

/** Whether an asset can be ordered now (with weapon `w`, when given: it must have rounds of it left). */
export const isReady = (s: Battle, a: AssetSpec, w?: WeaponSpec): boolean => !isLost(s) && !isDown(s, a) && s.time >= (s.readyAt[a.id] ?? 0) && (!w || (s.rounds[a.id]?.[w.id] ?? 0) > 0);

/** The running vehicle a guided weapon `w` pressed at `at` takes: the nearest it could take (for one that takes only
 * anti-aircraft, the nearest anti-aircraft vehicle), or null when none runs or that one is under forest: then the press
 * is refused and nothing is fired, never handed to another in the open (the owner, 2026-12-02: "Refuse, fire
 * nothing"). */
export const guidedTarget = (s: Battle, at: XY, w?: WeaponSpec): Vehicle | null => {
  const v = nearestVehicle(s, at, w?.guided?.only === 'aa' ? q => !!typeOf(s.cfg, q).aa : undefined, true);
  return v && isPickable(s, v) ? v : null;
};

/** The vehicle under forest that refuses weapon `w` pressed at `at` (src/rules/cover.ts): a weapon that picks one
 * vehicle (guided, or a point weapon) takes the one nearest the press, and when that one is covered nothing is fired.
 * Null when the press would be taken, or `w` does not pick. */
export const refusingVehicle = (s: Battle, at: XY, w: WeaponSpec): Vehicle | null => {
  if (!w.guided && w.pattern.shape !== 'point') return null;
  const v = nearestVehicle(s, at, w.guided?.only === 'aa' ? q => !!typeOf(s.cfg, q).aa : undefined, true);
  return v && !isPickable(s, v) ? v : null;
};

/** Why an order is refused (the owner, 2026-12-02: "no limiting rule without an in-world cue; silent refusals are
 * bugs"): the mission is lost; the asset is not ready (turning, rearming, inbound) or has no rounds of the weapon; its
 * pick is a vehicle under forest (src/rules/cover.ts); its guided weapon has no running vehicle of its class (the
 * WEASEL takes only anti-aircraft); every one it could take is in smoke (src/rules/smoke.ts); a drop costs more than
 * the money in hand, or a team would find no free roof in its glide. */
export type Refusal = 'lost' | 'notReady' | 'noRounds' | 'covered' | 'noTarget' | 'inSmoke' | 'noMoney' | 'noRoof';

/** Why asset `a`'s weapon `w` pressed at `start` (dragged to `end`) would be refused, with the vehicle it concerns
 * (`at`: the covered or smoked one), or null when orderStrike would take it (one press; orderStrike's own reasons, in
 * its order). The page marks and sounds each (src/game/app.ts). */
export function refusalOf(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY): { why: Refusal; at?: XY } | null {
  if (isLost(s)) return { why: 'lost' };
  if (!isReady(s, a)) return { why: 'notReady' };
  if ((s.rounds[a.id]?.[w.id] ?? 0) <= 0) return { why: 'noRounds' };
  if (w.drop && s.money < w.drop.cost) return { why: 'noMoney' };
  const place = (v: Vehicle) => { const p = vehiclePlace(s, v); return { x: p.x, y: p.y }; };
  const covered = refusingVehicle(s, start, w);
  if (covered) return { why: 'covered', at: place(covered) };
  if (w.drop && dropHouses(s, { ...w, drop: w.drop }, start).some(h => !h)) return { why: 'noRoof' };
  if (w.guided && a.pass && !guidedTarget(s, start, w)) {
    // (None of its class runs, or every one it could take is in smoke: the nearest of those, then.)
    const can = (v: Vehicle) => v.hp > 0 && v.along >= 0 && (w.guided?.only !== 'aa' || !!typeOf(s.cfg, v).aa) && isPickable(s, v);
    const smoked = s.vehicles.filter(can).map(v => ({ v, p: place(v) })).sort((p, q) => Math.hypot(p.p.x - start.x, p.p.y - start.y) - Math.hypot(q.p.x - start.x, q.p.y - start.y))[0];
    return smoked ? { why: 'inSmoke', at: smoked.p } : { why: 'noTarget' };
  }
  return null;
}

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

/** The aims the next order of weapon `w` on pattern `laid` will draw (orderStrike draws them from the battle's random
 * stream; this reads them from a copy of it, so nothing is drawn): what a preview shows is what the order takes, as
 * long as nothing draws in between (the battle stepped). */
export function orderAims(s: Battle, w: WeaponSpec, laid: Laid): XY[] {
  const rng = createRng(1);
  rng.state = s.rng.state;
  return aimsOf(w.pattern, laid, rng);
}

/** The houses a drop by weapon `w` pressed at `at` plans its teams into: the free ones nearest the press, one a team
 * (the owner, 2026-11-29: "nearest houses to the click"; src/rules/ground.ts dropTargets, every team aimed at the
 * press), or null for a team with none in its reach. */
function dropHouses(s: Battle, w: WeaponSpec & { drop: NonNullable<WeaponSpec['drop']> }, at: XY): (Spot | null)[] {
  const teams = w.pattern.shape === 'point' ? 1 : w.pattern.count;
  return dropTargets(s, s.cfg, Array.from({ length: teams }, () => at), w.drop, w.scatter);
}

/** A drop's preview while it is pressed at `start` (the drag sets only the C-130's heading): the house each
 * team will be planned into, exactly as orderStrike will plan it (dropHouses), or null for a team that would find none
 * (then the order is refused); empty for a weapon that drops nothing. */
export function dropPreview(s: Battle, w: WeaponSpec, start: XY): (Spot | null)[] {
  return w.drop ? dropHouses(s, { ...w, drop: w.drop }, start) : [];
}

/** The presses a call of asset `a`'s weapon `w` takes now (R1): its picks, at most the rounds left; 1 for a weapon
 * that is not guided. The page collects that many presses, then orders them (orderStrike's `more`). */
export const picksOf = (s: Battle, a: AssetSpec, w: WeaponSpec): number => (w.guided ? Math.max(1, Math.min(w.picks ?? 1, s.rounds[a.id]?.[w.id] ?? 0)) : 1);

/** The vehicles a guided call pressed at `presses` takes: the one nearest each press that the weapon can take (two
 * presses near one vehicle take it twice: the player's choice), or null where none runs. */
export const pickedTargets = (s: Battle, w: WeaponSpec, presses: readonly XY[]): (Vehicle | null)[] => presses.map(p => guidedTarget(s, p, w));

/** How far from where it hovers a hovering aircraft takes a vehicle without a new pass: twice its launch stand-off. */
export const HOVER_REACH = 2;

/** Asset `a`'s flight hovering now (its hold not yet over, src/rules/air.ts Flight.holdUntil), or null. */
export const hoverOf = (s: Battle, a: AssetSpec): Flight | null =>
  s.flights.find(f => f.asset === a.id && f.holdUntil !== undefined && s.time >= f.releaseAt && s.time < f.holdUntil) ?? null;

/** Flight `f` hovering until `until` (game time, s): its leaving moved by as much. */
function holdTo(f: Flight, until: number): void {
  f.endAt += until - (f.holdUntil ?? f.releaseAt);
  f.holdUntil = until;
}

/** Orders asset `a`'s weapon `w` on the pattern drawn from `start` to `end` (src/rules/pattern.ts layPattern): its hits
 * land after its time to impact, each scattered; an aircraft asset flies the pass that carries them. A guided weapon
 * takes the vehicle nearest the press, and one more for each of `more` (the further presses of a call that picks
 * several, picksOf); its aircraft launches them short of the first vehicle (the drag, if any, sets the approach), all
 * at once, and each missile follows its own. An aircraft that hovers (its pass's `hover`, R4) stays over its launch
 * point until `hover` s after its missiles strike while it has rounds left, and a call in that time launches from there
 * at once, at vehicles within HOVER_REACH stand-offs (a call further off ends the hover and flies a new pass); it leaves
 * when its last missile strikes. One round of the weapon is spent a vehicle (one for an unguided order);
 * the asset then turns, or rearms once it is empty. False (and nothing done) while it is not ready, has too few rounds
 * of `w`, is given more presses than it picks (any for an unguided weapon), or a press has nothing to take. */
export function orderStrike(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): boolean {
  if (!isReady(s, a, w) || (w.drop && s.money < w.drop.cost)) return false;
  if (more.length && (!w.guided || 1 + more.length > picksOf(s, a, w))) return false;
  const laid = layPattern(w.pattern, start, end, approachOf(a));
  // (A point weapon pressed nearest a vehicle under forest is refused, nothing fired: the owner, 2026-12-02. A guided one
  // finds no target there, below.)
  if (w.pattern.shape === 'point' && !w.guided && refusingVehicle(s, start, w)) return false;
  // A drop only where every team has a free roof near the press (dropHouses, what the preview showed); then it is paid
  // for, and each team is aimed at its house.
  const houses = w.drop ? dropHouses(s, { ...w, drop: w.drop }, start) : null;
  const plan = houses && houses.every(h => h) ? (houses as Spot[]) : null;
  if (w.drop && !plan) return false;
  const dropAims = plan ? plan.map(h => ({ x: h.x, y: h.y })) : null;
  if (w.drop) s.money -= w.drop.cost;
  let impactAt = s.time + w.toImpact, spent = 1;
  if (w.guided && a.pass) {
    const targets = pickedTargets(s, w, [start, ...more]);
    if (targets.some(v => !v)) return false;
    const first = targets[0]!, g = w.guided, launchAt = s.time + g.lead, then = placeIn(s, s.cfg, first, g.lead);
    let flight = hoverOf(s, a);
    const over = flight ? flightAt(flight, flight.releaseAt) : null;
    const far = (v: Vehicle) => { const p = vehiclePlace(s, v); return over ? Math.hypot(p.x - over.x, p.y - over.y) : 0; };
    if (flight && targets.some(v => far(v!) > HOVER_REACH * g.standOff)) { holdTo(flight, s.time); flight = null; }
    if (flight) impactAt = launchAt + Math.max(...targets.map(v => far(v!))) / g.speed;
    else {
      const at = { x: then.x - Math.sin(laid.heading) * g.standOff, y: then.y - Math.cos(laid.heading) * g.standOff };
      flight = flightTo(`f${s.flown++}`, a.id, a.pass, at, laid.heading, s.time, launchAt, 200);
      flight.side = breakSide(s, flight);
      s.flights.push(flight);
      impactAt = launchAt + g.standOff / g.speed;
    }
    const f = flight, tick = Math.round(s.time / STEP), letter = (k: number) => (k ? String.fromCharCode(96 + k) : '');
    // The first missile keeps the id it always had (m and the flights flown); the others follow it, lettered; a
    // hover's later calls by their flight and their step.
    targets.forEach((v, k) => s.missiles.push({ id: over ? `m${f.id}h${tick}${letter(k)}` : `m${s.flown}${letter(k)}`, asset: a.id, weapon: w.id, target: v!.id, flight: f.id, launchAt }));
    spent = targets.length;
    // It hovers while it has rounds left (until its hover is over), and stays until its last missile strikes.
    const left = (s.rounds[a.id]?.[w.id] ?? 0) - spent;
    if (a.pass.hover && left > 0) holdTo(f, impactAt + a.pass.hover);
    else if (f.holdUntil !== undefined) holdTo(f, Math.max(s.time, impactAt));
  } else {
    // A point weapon unguided takes the vehicle nearest the press (the owner's "one chosen vehicle").
    const target = w.pattern.shape === 'point' ? nearestVehicle(s, start) : null;
    const aims = target ? [vehiclePlace(s, target)] : dropAims ?? aimsOf(w.pattern, laid, s.rng);
    const impacts = aims.map(p => {
      const r = w.scatter * Math.sqrt(s.rng.next()), t = s.rng.next() * 2 * Math.PI;
      return { x: p.x + Math.sin(t) * r, y: p.y + Math.cos(t) * r };
    });
    const flight = a.pass ? flightOf(`f${s.flown++}`, a.id, a.pass, laid, s.time, impactAt) : null;
    if (flight) { flight.side = breakSide(s, flight); s.flights.push(flight); }
    s.strikes.push({ id: `k${s.ordered++}`, asset: a.id, weapon: w.id, laid, aims: aims.map(p => ({ x: p.x, y: p.y })), impacts, at: impactAt, ...(flight ? { flight: flight.id } : {}), ...(plan ? { houses: plan.map(h => h.id) } : {}) });
  }
  const left = s.rounds[a.id]!;
  left[w.id] = (left[w.id] ?? 0) - spent;
  s.readyAt[a.id] = Object.values(left).some(n => n > 0) ? s.time + a.turn : impactAt + a.rearm;
  return true;
}

/** The running vehicle nearest `at` (of those `can` takes, when given; those under forest too with `isCoveredToo`), or
 * null. */
function nearestVehicle(s: Battle, at: XY, can?: (v: Vehicle) => boolean, isCoveredToo = false): Vehicle | null {
  let best: Vehicle | null = null, bestD = Infinity;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || (can && !can(v)) || (!isCoveredToo && !isPickable(s, v))) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    // (One in smoke can't be taken: src/rules/smoke.ts.)
    if (isInSmoke(s, p)) continue;
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

/** Whether vehicle `v` can be picked by a call that picks a vehicle: not under forest, with the table's cover on
 * (src/rules/cover.ts); a nest stands in a building, never under trees. */
export const isPickable = (s: Battle, v: Vehicle): boolean => !s.cfg.column.cover || !!v.at || !isCovered(s.routes[v.route]!, v.along);

/** The running vehicle on the map nearest `at` within `reach` m, pickable or not (the picture's: what the pointer is
 * over), or null. */
export function vehicleUnder(s: Battle, at: XY, reach: number): Vehicle | null {
  let best: Vehicle | null = null, bestD = reach;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d <= bestD) { best = v; bestD = d; }
  }
  return best;
}

/** A vehicle's ground speed now, m/s: the column's while it drives, 0 once stopped at its road's end or knocked out. */
export const speedOf = (s: Battle, b: Balance, v: Vehicle): number => {
  const r = s.routes[v.route]!;
  if (v.hp <= 0 || v.isHalted || v.at || v.along < 0 || v.along >= r.length) return 0;
  return driveSpeed(b, v) * (isAfloat(r, v.along) ? shareOf(b) : 1) * (b.column.climb && r.zs ? climbShareAt(r, v.along, b.column.climb) : 1) * (r.slow && v.along >= r.slow.from && v.along < r.slow.to ? r.slow.share : 1);
};

/** The share of its speed a vehicle keeps afloat (the table's, else src/rules/water.ts WATER_SHARE). */
const shareOf = (b: Balance): number => b.column.waterShare ?? WATER_SHARE;

/** How far along its route vehicle `v` gets in `dt` s, slowed afloat (src/rules/water.ts) and, with the table's
 * `column.climb`, on its route's climbs (src/rules/climb.ts); a nest, nowhere. */
export function aheadIn(s: Battle, b: Balance, v: Vehicle, dt: number): number {
  if (v.at) return v.along;
  const r = s.routes[v.route]!, o = { speed: driveSpeed(b, v), share: shareOf(b), dt };
  const next = b.column.climb && r.zs ? advanceClimbing(r, v.along, { ...o, climb: b.column.climb }) : advance(r, v.along, o);
  // (Slowed through a crossing made for the game: src/rules/bridges.ts.)
  return throughSlow(r, v.along, next, dt);
}

/** A vehicle's tactical number: its column's digit (1 to 9, round again) then its place in the column, from 1. */
export const numberOf = (v: Vehicle): number => { const col = Number(v.id.slice(1, v.id.indexOf('-'))); return (col % 9 + 1) * 100 + v.slot + 1; };

/** A vehicle's speed while it drives on the level, m/s: the column's, times its type's share and its wave's pace
 * (src/balance.json waves.pace). */
export function driveSpeed(b: Balance, v: Vehicle): number {
  const pace = b.waves?.pace;
  return b.column.speed * (typeOf(b, v).speed ?? 1) * (pace ? Math.min(1, pace.start + ((1 - pace.start) * v.wave) / Math.max(1, pace.waves)) : 1);
}

/** Where a vehicle is (m, the area's frame) and its heading. */
export const vehiclePlace = (s: Battle, v: Vehicle) => (v.at ? { x: v.at.x, y: v.at.y, heading: 0 } : placeAlong(s.routes[v.route]!, v.along));

/** Where a player can tell a vehicle will be in `dt` s: placeIn, or, for one in smoke (src/rules/smoke.ts), where it is
 * now. */
export const seenIn = (s: Battle, b: Balance, v: Vehicle, dt: number) => { const now = vehiclePlace(s, v); return isInSmoke(s, now) ? now : placeIn(s, b, v, dt); };

/** Where a vehicle will be in `dt` s at the column's speed if nothing stops it. */
export const placeIn = (s: Battle, b: Balance, v: Vehicle, dt: number) => (v.at ? vehiclePlace(s, v) : placeAlong(s.routes[v.route]!, Math.min(s.routes[v.route]!.length, aheadIn(s, b, v, dt))));

/** Each running vehicle on the map: where it is now and where it will be in `dt` s if nothing stops it. */
export function vehiclesIn(s: Battle, b: Balance, dt: number): { now: XY; then: XY }[] {
  return s.vehicles.filter(v => v.hp > 0 && aheadIn(s, b, v, dt) >= 0).map(v => { const n = vehiclePlace(s, { ...v, along: Math.max(0, v.along) }), t = placeIn(s, b, v, dt); return { now: { x: n.x, y: n.y }, then: { x: t.x, y: t.y } }; });
}

/** One step: a column sent when due, the vehicles driven on along their roads into the position, the hold worn down by
 * the enemy inside it, the anti-aircraft's fire on the flights, the flights that are shot down or done taken away, the
 * strikes landed when due (an aircraft's only if it lived to let go) and their damage dealt. */
export function step(s: Battle, b: Balance): void {
  s.time += STEP;
  if (!isLost(s) && s.time >= s.nextColumn) {
    // Its entry's route, or that route's detour once its bridge is down (src/rules/bridges.ts).
    const wave = s.sent % (b.waveRoutes ?? s.routes.length), route = s.detoured[wave] ?? wave, types = b.waves ? waveMix(b.waves, s.sent) : b.column.types;
    // It queues behind the last vehicle still on its road (convoy spacing: a column never comes on into another; the
    // waves of one entry are separate routes on one road, src/rules/ground.ts roadsOf).
    let tail = b.column.gap;
    const road = roadsOf(s.routes);
    for (const v of s.vehicles) if (v.hp > 0 && road[v.route] === road[route]) tail = Math.min(tail, v.along);
    const first = Math.min(0, tail - b.column.gap);
    types.forEach((type, k) => s.vehicles.push({ id: `c${s.sent}-${k}`, type, route, slot: k, along: first - k * b.column.gap, hp: b.types[type]?.hp ?? 100, reloadAt: 0, wave: s.sent }));
    s.sent++;
    s.nextColumn = b.waves?.last !== undefined && s.sent >= b.waves.last ? Infinity : s.nextColumn + (b.waves?.before?.[s.sent] ?? b.waves?.every ?? b.column.every);
  }
  // The assets bought join the fleet when they arrive.
  for (const r of s.arriving.filter(q => q.at <= s.time)) join(s, r.asset);
  s.arriving = s.arriving.filter(q => q.at > s.time);
  // Convoy spacing (src/rules/ground.ts queueMoves): no vehicle passes another, each keeps the gap behind the one
  // ahead; behind a stopped one (fighting our units, or at the road's end at our position) the column jams up.
  for (const v of s.vehicles) v.isHalted = false;
  // (One waiting in floodwater too shallow to sweep it away stays where it is: src/rules/dam.ts.)
  queueMoves(s, b, v => (s.breach && isWading(s, b, v, vehiclePlace(s, v)) ? v.along : Math.min(s.routes[v.route]!.length, aheadIn(s, b, v, STEP))), v => vehiclePlace(s, v));
  dismountSquads(s, b, v => vehiclePlace(s, v), id => isFree(s, id));
  wearHolds(s, b);
  fireAa(s, b);
  groundFire(s, b, v => vehiclePlace(s, v), (v, by) => { v.by = by; s.kills++; pay(s, v); });
  // The flood once the dam is breached: what it sweeps away, drowns and brings down (src/rules/dam.ts).
  const drowned = floodStep(s, b, STEP, v => vehiclePlace(s, v), v => { s.kills++; pay(s, v); }, (id, p) => dropBridge(s, id, p, `flood ${b.dam?.id}`));
  if (drowned.length) { s.razed += drowned.filter(i => !isHeld(s, b, i)).length; collapseHouses(s, b, drowned, `flood ${b.dam?.id}`, v => { s.kills++; pay(s, v); }); }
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
    // Paratroopers land (each glides to a building, or is lost); anything else bursts.
    k.impacts.forEach((p, i) => { if (w.drop) landTeam(s, b, p, w.drop, k.houses?.[i]); else burst(s, w.radius, w.damage, p, b.column.body, k.id, w.structure ?? 1, w.blast); });
  }
  s.strikes = s.strikes.filter(q => q.at > s.time);
  flyMissiles(s, b, downed);
  // An asset emptied and past its rearm has all its rounds again.
  for (const a of s.fleet) if (s.time >= (s.readyAt[a.id] ?? 0) && !Object.values(s.rounds[a.id] ?? {}).some(n => n > 0)) s.rounds[a.id] = fullRounds(a);
  payWaves(s, b);
}

/** The enemy inside the positions: each vehicle counted in the one its road leads to, each position's hold worn down
 * by those inside it; `inside` the count over all of them, `hold` the main one's. */
function wearHolds(s: Battle, b: Balance): void {
  const ps = positionsOf(b);
  let inside = 0;
  const lost = isLost(s);
  for (let k = 0; k < ps.length; k++) {
    const pos = ps[k]!;
    let here = 0;
    for (const v of s.vehicles) {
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
const weaponOfAsset = (s: Battle, asset: string): WeaponSpec => (s.fleet.find(q => q.id === asset) ?? s.cfg.assets.find(q => q.id === asset || asset.startsWith(`${q.id}-`))!).weapon;

/** The share of guided weapon `g`'s damage on its target `v`: `g.share` on a vehicle that is not anti-aircraft, else
 * the whole. */
const missileShare = (s: Battle, g: GuidedSpec, v: Vehicle | undefined): number => (v && g.share !== undefined && !typeOf(s.cfg, v).aa ? g.share : 1);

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
    if (d <= stepM) { burst(s, w.radius, w.damage * missileShare(s, g, v), { x: to.x, y: to.y }, b.column.body, m.id, w.structure ?? 1); done.add(m.id); continue; }
    m.at = { x: m.at.x + (dx / d) * stepM, y: m.at.y + (dy / d) * stepM, z: m.at.z - (m.at.z / d) * stepM };
  }
  s.missiles = s.missiles.filter(m => !done.has(m.id));
}

/** The share of a gun's damage aircraft `asset` takes (its pass's `gunShare`; the PIG's guns path, R2). */
const gunShareOf = (s: Battle, asset: string): number => s.fleet.find(q => q.id === asset)?.pass?.gunShare ?? 1;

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
 * touches a vehicle means that vehicle was hurt. */
function burst(s: Battle, radius: number, damage: number, p: XY, body: number, by: string, structure: number, blast?: readonly BlastRing[]): void {
  s.bursts.push({ x: p.x, y: p.y, t: s.time, radius });
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v), gap = Math.max(0, Math.hypot(at.x - p.x, at.y - p.y) - body);
    if (gap >= radius) continue;
    v.hp -= damage;
    if (v.hp <= 0) { v.hp = 0; v.by = by; s.kills++; pay(s, v); }
  }
  // A carrier of smoke near it, still running, fires it (src/rules/smoke.ts).
  setOffSmoke(s, p, v => vehiclePlace(s, v), v => typeOf(s.cfg, v));
  // Our own units are hurt alike (the owner: our bombs and shells hurt our own).
  hurtUnits(s, s.cfg, p, radius, damage, body, () => 1);
  // The buildings it reaches (the owner, 2026-12-01: everything drawn can be destroyed).
  const gone = hurtBuildings(s.cfg.structures, s.wrecks, s.fallen, s.time, p, radius, damage, structure, stageBookOf(s), blast);
  if (gone.length) {
    s.razed += gone.filter(i => !isHeld(s, s.cfg, i)).length;
    collapseHouses(s, s.cfg, gone, by, v => { s.kills++; pay(s, v); });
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
    if (next === 'lost') { v.hp = 0; v.by = by; s.kills++; pay(s, v); } else if (next) { v.route = next.route; v.along = next.along; }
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
 * down, the stretches of its flight within reach of an anti-aircraft weapon that can hit it with the vehicles that reach
 * it, when its weapon would hit, and the vehicle a guided weapon would follow. */
export interface PassForecast { flight: Flight; loss: number; isDown: boolean; hot: HotStretch[]; impactAt: number; target: string | null;
  /** The loss split by the kind of weapon that does it (guns' fire by the second, missiles' hits), hit points; the two
   * sum to `loss` (shared out in proportion when the hits are more than the aircraft has left). */
  lossBy: LossBy }
/** Hit points lost to anti-aircraft guns and to anti-aircraft missiles. */
export interface LossBy { gun: number; missile: number }

/** What a pass drawn now would cost its aircraft, by running the rules on a copy of the battle: the hit points it would
 * lose, whether it would be shot down, and the stretches of its flight within reach of an anti-aircraft weapon that can
 * hit it (distances along it from where it comes in, m; each starts where the flight enters a reach), with the vehicles
 * that reach it. The same rules as the battle, so the warning is what happens unless the player changes things first. */
export function forecastPass(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): PassForecast | null {
  if (!a.pass || !isReady(s, a, w)) return null;
  const c = cloneBattle(s);
  if (!orderStrike(c, a, w, start, end, more)) return null;
  return flightsOf(c, b, [c.flights[c.flights.length - 1]!])[0]!;
}

/** What an order drawn now would do to our own units (src/rules/ground.ts FriendlyHit): the battle run on two copies,
 * with the order and without it, until its hits have landed; each unit that would lose more with it, by how much. Empty
 * when it hurts none of ours or could not be given. */
export function forecastFriendly(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): FriendlyHit[] {
  if (!s.units.some(u => u.hp > 0)) return [];
  const withIt = cloneBattle(s), without = cloneBattle(s), was = withIt.missiles.length;
  if (!orderStrike(withIt, a, w, start, end, more)) return [];
  const k = withIt.strikes[withIt.strikes.length - 1], ms = w.guided ? withIt.missiles.slice(was) : [];
  const isDone = () => !(k && withIt.strikes.includes(k)) && !ms.some(m => withIt.missiles.includes(m));
  for (let n = 0; n < 120 / STEP && !isDone(); n++) { step(withIt, b); step(without, b); }
  return withIt.units.flatMap((u, n) => {
    const loss = (without.units[n]?.hp ?? 0) - u.hp;
    return loss > 1e-9 ? [{ id: u.id, at: unitPlace(b, u), loss, isDown: u.hp <= 0 }] : [];
  });
}

/** What every pass in the air now will cost its aircraft (forecastPass's warning for the orders already given: while
 * the clock is paused, each queued order keeps its line and its cost drawn). */
export function forecastFlights(s: Battle, b: Balance): PassForecast[] {
  const c = cloneBattle(s);
  return flightsOf(c, b, [...c.flights]);
}

/** A loss of `loss` hit points split between guns and missiles: of `dealt` dealt in all (more than the loss when the
 * hits overkill the aircraft), `fromGuns` by guns and the rest by missiles, each scaled to the loss. */
function lossSplit(loss: number, dealt: number, fromGuns: number): LossBy {
  if (dealt <= 0 || loss <= 0) return { gun: 0, missile: 0 };
  const gun = Math.min(fromGuns, dealt) * (loss / dealt);
  return { gun, missile: loss - gun };
}

/** The forecasts of `flights` (of `c`, a copy of the battle), the copy run on until each has ended or been shot down. */
function flightsOf(c: Battle, b: Balance, flights: Flight[]): PassForecast[] {
  const before = flights.map(f => c.airHp[f.asset] ?? 0);
  const impacts = flights.map(f => {
    const m = c.missiles.find(q => q.flight === f.id), k = c.strikes.find(q => q.flight === f.id), g = m && weaponOfAsset(c, m.asset).guided;
    return { at: m && g ? m.launchAt + g.standOff / g.speed : k?.at ?? f.endAt, target: m ? m.target : null };
  });
  type Open = { from: number; to: number; by: Map<string, XY> };
  const hot = flights.map(() => [] as HotStretch[]), open: (Open | null)[] = flights.map(() => null);
  const close = (k: number) => { const o = open[k]; if (o) hot[k]!.push({ from: o.from, to: o.to, by: [...o.by].map(([id, at]) => ({ id, at })) }); open[k] = null; };
  const isFlying = (f: Flight) => c.time < f.endAt && c.flights.some(q => q.id === f.id);
  // Each flight's damage from guns (a gun's fire is by the second, at the flight it is on: gunsOn); the rest of its loss
  // is the missiles'.
  const fromGuns = flights.map(() => 0);
  while (flights.some(isFlying)) {
    step(c, b);
    for (const [id, on] of Object.entries(c.gunsOn)) {
      const k = flights.findIndex(f => f.id === on), v = k < 0 ? undefined : c.vehicles.find(q => q.id === id), aa = v && typeOf(b, v).aa;
      if (aa?.kind === 'gun') fromGuns[k] = fromGuns[k]! + aa.dps * STEP * gunShareOf(c, flights[k]!.asset);
    }
    flights.forEach((f, k) => {
      if (!isFlying(f)) { close(k); return; }
      const p = flightAt(f, c.time), d = f.speed * (c.time - f.t0), by = new Map<string, XY>();
      for (const v of c.vehicles) {
        const aa = typeOf(b, v).aa;
        if (!aa || v.hp <= 0 || v.along < 0) continue;
        const at = vehiclePlace(c, v);
        if (reaches(aa, at, p, flightHeight(f, c.time))) by.set(v.id, { x: at.x, y: at.y });
      }
      if (!by.size) { close(k); return; }
      const o = open[k] ?? { from: d, to: d, by: new Map<string, XY>() };
      o.to = d;
      for (const [id, at] of by) if (!o.by.has(id)) o.by.set(id, at);
      open[k] = o;
    });
  }
  return flights.map((f, k) => {
    close(k);
    const left = c.airHp[f.asset] ?? 0, after = Math.max(0, left), loss = before[k]! - after;
    return { flight: f, loss, isDown: after <= 0, hot: hot[k]!, impactAt: impacts[k]!.at, target: impacts[k]!.target, lossBy: lossSplit(loss, before[k]! - left, fromGuns[k]!) };
  });
}
