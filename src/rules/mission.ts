/**
 * The missions (a video game's rules; the outer loop's OL1, docs in the shared notes' outer-loop-scope.md): a mission
 * file (src/missions/<chapter>/m<n>.json) laid over the balance table, which it never edits. It names its entries,
 * lists its waves (each one's entry and vehicles, in order), may move the position, and sets the money, fleet, spots
 * and its three star conditions (src/rules/stars.ts). A mission is won when its last wave is beaten with the position
 * still held (every one of them, when it holds several). Pure.
 *
 * The battle (src/rules/state.ts, step.ts) takes its entries in turn, wave n on route n modulo their count; the mission's
 * balance therefore lists one entry a wave, wave n's own, so every wave comes in where its file says without the
 * battle knowing about missions. Past the last wave the battle would go on sending the last mix: the caller stops at
 * `outcomeOf`.
 *
 * @module
 */
import { isLost } from './refusal';
import { newBattle, routesOf } from './state';
import type { Balance, Position, WavesSpec } from './spec';
import type { Battle } from './state';
import { placesNear, PLACE_REACH } from './ground';
import { structuresOf, type StructureRow } from './buildings';
import { withDetours, type BridgeSpec } from './bridges';
import { withBreach, type DamBalance, type DamSpec } from './dam';
import { FLOODS } from '../missions/floods';
import { withHeights } from './climb';
import { withCover } from './cover';
import { LAND, type River, type Road } from '../area/area';
import type { Route } from './road';
import type { RoadGraph } from './roadGraph';
import type { Condition } from './stars';
import { isFrontWon } from './front';
import { groundMade, type FrontGround } from './frontGround';
import { banksOf } from './frontRiver';
import { heldCells, holdsOf, type ObjectivePlan } from './frontObjective';
import { landOf, type ActGround, type FrontAct, type FrontPlan, type FrontRules, type PlatoonPlan } from './frontFrame';
import { ourRoadOf } from './frontArrive';
import { limitCells, limitsOf } from './frontLimit';
import { heldPostsOf, postsOf } from './frontPush';
import { wheelOf } from './frontWheel';
import type { ObjectivesPlan } from './objectives';

/** One wave of a mission: the entry it comes in at (one of the mission's `entries`), its vehicles in order, and the
 * position it drives to (one of the mission's `positions` by id; the main one when absent), and the time since the
 * wave before it, s (the mission's `every` when absent); `with`: it is sent together with the wave before it, each on
 * its own road (a front mission's pincers: the columns of one move feed different stretches, src/rules/frontArrive.ts);
 * `counter`: a front mission's counter-attack column, which drives at the base of a bulge of ours to cut it off;
 * `flank`: a column that comes in by the front's open flank and stands round the end of our line there
 * (src/rules/frontFlank.ts); `stretches`: on a front, the first and the last stretch it may join (its sector: where
 * its road leads; any when absent, src/rules/frontArrive.ts). */
interface MissionWave { entry: string; mix: string[]; to?: string; before?: number; with?: boolean; counter?: boolean; flank?: boolean; assault?: boolean; stretches?: [number, number];
  /** The source it rolls out of (one of its front's `sources` by id, src/rules/frontSources.ts): not sent once that
   * source is flattened. */
  from?: string;
  /** One of the columns of the enemy's push (src/rules/frontSources.ts): the front is won by breaking it. */
  push?: boolean;
  /** How far along its road its lead starts, m: already on its way when it is sent (the first wave's `waves.ahead`
   * when absent). */
  ahead?: number }

/** One act of a front mission in acts (src/rules/front.ts, "Acts"): its goal (`hold`: stand while pressed; `advance`:
 * take all the ground: the only goal that wins, so the last act's); when it ends (every act but the last: `until.t`,
 * at a game time, s; or on ground our line reaches, src/rules/frontFrame.ts ActGround: `until.across`, so many
 * stretches standing across the river, or `until.line`, `of` stretches, all when absent, at least so far along the
 * strip, m); and, in every act after the first (which is the mission's own `front` and `waves`): the front's
 * rules' numbers it sets for itself, our platoons' schedule in it (`first` counted from its beginning), its own
 * objective (src/rules/frontObjective.ts: which stretches push and which hold what line in this act; the mission's
 * `front.objective` when absent), and its waves (the first `first` s after it begins; the last act's list repeats,
 * with the mission's `growth`). */
interface Act { goal: 'hold' | 'advance'; until?: { t?: number; across?: number; line?: number; of?: number }; front?: Partial<FrontRules>; objective?: ObjectivePlan; arrive?: PlatoonPlan; waves?: { first: number; list: MissionWave[] } }

/** One call of a profiling mission's timetable (src/game/profileDirector.ts): the asset type that makes it, when the
 * first is made and how long after each the next, s (game time), and what it is laid on: `column`, the lead of an
 * enemy column on its road (each call the next road in turn); `line`, the enemy's line on a stretch of the front (each
 * call the next stretch). */
export interface ProfileCall { asset: string; first: number; every: number; on: 'column' | 'line' }

/** One point of a profiling mission's camera path: the game time, s, the point looked at (m, the area's frame), the
 * distance, m, the heading and the tilt, rad. The camera moves straight from each to the next. */
export interface ProfileKey { t: number; at: [number, number]; dist: number; az: number; el: number }

/** What makes a mission a profiling scene (`profile-1`; the owner, 2026-12-10: "a dedicated mission with lots and lots
 * of units and action ... for profiling"): the calls made with no player, on a fixed timetable, and the camera's fixed
 * path. A stress scene for the frame-time measures (tools/profileMission.mjs), never a player's mission: it has no
 * outcome (outcomeOf), and its chapter is a trial one (off the sand table, never saved). */
export interface ProfilePlan { calls: ProfileCall[]; camera: ProfileKey[] }

/** A mission's file. */
export interface Mission {
  id: string;
  /** Its short name, one word in capitals (the screens' title: GATE, FARM). */
  name?: string;
  /** The battle's seed: a mission is the same mission every time it is played the same way. */
  seed: number;
  /** The hour and the weather, and the battle's opening camera (src/game/opening.ts): the picture only, no rule reads
   * them. */
  look?: { hour?: number; weather?: string; camera?: 'frame' | { at: [number, number]; dist: number } };
  /** The main position's figures it changes (the table's otherwise), and the other positions held, each with its id. */
  position?: Partial<Balance['position']>;
  positions?: (Position & { id: string })[];
  /** Its entries by name (m, the area's frame). */
  entries: Record<string, [number, number]>;
  /** What the radio's controller calls each entry (src/game/radioEvents.ts; the Writer's radio-lines.md): "from the
   * south road", said after "Column" or "Amphibians". One per entry. */
  spoken?: Record<string, string>;
  /** What the controller calls each position held: `main` the main one, else a position's id ("the post", "the
   * farm"). */
  spokenAt?: Record<string, string>;
  /** Its entries from the sea, by name: the beach each lands at (m, the area's frame; src/rules/water.ts). Only
   * amphibious types come in at them. */
  landings?: Record<string, [number, number]>;
  /** Its entries' ways out of their yards, by name: the points a column drives through, off the roads, from the first
   * (in the yard of the source's buildings its entry stands on, src/rules/frontSources.ts) until it is on the road its
   * route takes from the last (m, the area's frame; BORDER's farm, area B, whose yard's tracks the map leaves unjoined
   * to the road beside it). */
  ways?: Record<string, [number, number][]>;
  /** Its destructible bridges (src/rules/bridges.ts): each one's span, hit points and the point
   * on the next crossing its detours go by. */
  bridges?: BridgeSpec[];
  /** Its dam that can be breached, and the flood that follows (src/rules/dam.ts). */
  dam?: DamSpec;
  /** When the first wave comes and the time between waves, s; the waves in order; a wave's money when it differs;
   * the early call's share when it differs (0: no call in this mission; src/rules/earlyCall.ts). */
  waves: { first: number; every: number; list: MissionWave[]; bonus?: number; bonusGrowth?: number; early?: number;
    /** A front mission's: the vehicles added to the last mix past the list, once more every `growthEvery` waves. */
    growth?: string[]; growthEvery?: number;
    /** Its own pace when it differs from the table's (src/rules/spec.ts WavesSpec `pace`): a meeting's first column
     * drives in at the whole of its speed (`start` 1). */
    pace?: { start: number; waves: number };
    /** How far along its road the first wave's lead starts, m (src/rules/spec.ts WavesSpec `ahead`). */
    ahead?: number;
    /** A front mission's: past the list, its rows from this one repeat in turn (the first rows, the opening and the
     * push, come once); absent, the last row repeats. */
    loopFrom?: number };
  economy?: { start: number };
  /** The fleet at the start and its limits (the table's when absent; the types sold come from the player's progress). */
  fleet?: { start?: string[]; slots?: number; batteries?: number; stands?: number };
  /** The types a player is expected to have bought by this mission, beyond the chapter's start (the bots' tables and
   * the third star's proof play with exactly these, tools/missions.ts). */
  expects?: string[];
  /** The hi-fi patch it is played on, of its chapter's area (the chapter's `patch` when absent): a chapter may spread
   * its missions over more than one (Lübeck Bay: the Trave mouth and the Herrenbrücke). */
  patch?: string;
  /** The star conditions shown, in order (two under `winIsFirst`, src/rules/chapter.ts: the win is
   * the first star, these the second and third). */
  stars: Condition[];
  /** `pending`: its radio lines wait to be recorded; its calls are silent until then, and the voices test lists them
   * as owed. The lines' words come from its `spoken` and `spokenAt`. */
  voice?: 'pending';
  /** The fewest building places its routes must pass, when fewer than the usual (tests/mission.test.ts),
   * and why. */
  roofs?: { least: number; why: string };
  /** What a win pays, every run, and each star (the chapter's when absent; src/rules/progress.ts `payOf`). */
  pay?: { win: number; star: number };
  /** The node of the units' trees (its id in src/missions/trees.json) its last star is balanced against: out of reach
   * for most players without it (tests/thirdStar.test.ts). None: the last star needs no upgrade (as the thrift
   * stars). */
  thirdStarNeeds?: string;
  /** Its front, when it is a front mission (src/rules/front.ts FrontPlan): the strip, its stretches, the two lines,
   * our platoons' schedule; and any of the front's rules' numbers it sets for itself (the table's `frontRules`
   * otherwise). A front mission's waves never end: its list, then the last again with its `growth`. */
  front?: FrontPlan & Partial<FrontRules>;
  /** A front mission in acts, in order (the first is the mission's own `front` and `waves`). */
  acts?: Act[];
  /** A profiling scene's timetable and camera path (ProfilePlan): only `profile-1`. */
  profiling?: ProfilePlan;
  /** Its objectives as the battle map marks them (src/rules/objectives.ts): the picture's only, no rule reads them. */
  objectives?: ObjectivesPlan;
}

/** The waves as the battle reads them: the mission's mixes, and none past its last (a slow player is not fed an
 * endless tail). */
function wavesOf(b: Balance, m: Mission): WavesSpec {
  const w = m.waves, list = allWaves(m), later = (m.acts ?? []).slice(1), loopFrom = list.length - (later[later.length - 1]?.waves?.list.length ?? 0);
  return { first: w.first, every: w.every, before: list.map(q => (q.with ? 0 : q.before ?? w.every)), mixes: list.map(q => q.mix), ...(list.some(q => q.with) ? { together: list.map(q => !!q.with) } : {}), ...(list.some(q => q.counter) ? { counter: list.map(q => !!q.counter) } : {}), ...(list.some(q => q.flank) ? { flank: list.map(q => !!q.flank) } : {}), ...(list.some(q => q.assault) ? { assault: list.map(q => !!q.assault) } : {}), ...(list.some(q => q.stretches) ? { sectors: list.map(q => q.stretches ?? null) } : {}), ...(list.some(q => q.from) ? { sources: list.map(q => q.from ?? null) } : {}), ...(list.some(q => q.push) ? { push: list.map(q => !!q.push) } : {}), ...(list.some(q => q.ahead !== undefined) ? { aheads: list.map(q => q.ahead ?? null) } : {}), ...(later.length ? { loopFrom } : w.loopFrom !== undefined ? { loopFrom: w.loopFrom } : {}), growth: w.growth ?? [], bonus: w.bonus ?? b.waves?.bonus ?? 0,
    // (A front mission's columns keep coming: the owner, 2026-12-09.)
    bonusGrowth: w.bonusGrowth ?? b.waves?.bonusGrowth ?? 0, ...(m.front ? { growthEvery: w.growthEvery ?? 1 } : { last: list.length }), early: w.early ?? b.waves?.early ?? 0, ...(w.pace ?? b.waves?.pace ? { pace: w.pace ?? b.waves!.pace! } : {}), ...(w.ahead ? { ahead: w.ahead } : {}) };
}

/** Mission `m`'s waves in one list: its own, then each later act's in order (a mission in acts). */
const allWaves = (m: Mission): MissionWave[] => [...m.waves.list, ...(m.acts ?? []).slice(1).flatMap(a => a.waves?.list ?? [])];

/** The balance table with mission `m` laid over it (a copy): one entry a wave, the mission's waves, position, money,
 * and fleet (its building places come with its routes: startMission); `unlocked`, the types the player has, is what the shop sells (all the table's when absent). The
 * upgrades the player has are laid over the table before (withTrees, src/rules/trees.ts). */
export function missionBalance(b: Balance, m: Mission, unlocked?: readonly string[]): Balance {
  const list = allWaves(m);
  const entries = list.map(w => {
    const at = m.entries[w.entry];
    if (!at) throw new Error(`mission ${m.id}: no entry ${w.entry}`);
    return at;
  });
  const entryTo = list.map(w => {
    if (!w.to) return 0;
    const k = (m.positions ?? []).findIndex(p => p.id === w.to);
    if (k < 0) throw new Error(`mission ${m.id}: no position ${w.to}`);
    return k + 1;
  });
  const landings = list.map(w => {
    const at = m.landings?.[w.entry];
    if (at) for (const t of w.mix) if (!b.types[t]?.amphibious) throw new Error(`mission ${m.id}: ${t} cannot come in from the sea`);
    return at ?? null;
  });
  const ways = m.ways ? list.map(w => m.ways![w.entry] ?? null) : undefined;
  const dam = m.dam ? damOf(m, m.dam) : undefined;
  const fleet = { ...b.fleet, ...m.fleet, start: [...(m.fleet?.start ?? b.fleet?.start ?? [])], ...(unlocked ? { unlocked: [...unlocked] } : {}) };
  return { ...b, position: { ...b.position, ...m.position }, positions: m.positions ?? [], entryTo, entries, landings, ...(ways ? { ways } : {}), ...(m.bridges ? { bridges: m.bridges } : {}), ...(dam ? { dam } : {}), waves: wavesOf(b, m), economy: m.economy ?? b.economy, fleet, spots: [], ...(m.front ? { front: frontOf(b, m) } : {}) };
}

/** Mission `m`'s front as the battle reads it: its own figures over the table's rules for the front. */
function frontOf(b: Balance, m: Mission): NonNullable<Balance['front']> {
  if (!b.frontRules) throw new Error(`mission ${m.id}: the table has no frontRules`);
  const base: NonNullable<Balance['front']> = { ...structuredClone(b.frontRules), ...structuredClone(m.front!) };
  if (!m.acts) return base;
  let wave = 0;
  const acts = m.acts.map((a, k): FrontAct => {
    const first = wave;
    wave += k ? a.waves?.list.length ?? 0 : m.waves.list.length;
    const spec = k ? { ...base, ...structuredClone(a.front ?? {}), ...(a.objective ? { objective: structuredClone(a.objective) } : {}), ours: { ...base.ours, ...(a.arrive ? { arrive: { ...a.arrive } } : {}) } } : undefined;
    return { goal: a.goal, ...(a.until?.t !== undefined ? { until: a.until.t } : {}), ...(a.until && a.until.t === undefined ? { ground: groundOf(a.until) } : {}), wave: first, ...(k && a.waves ? { first: a.waves.first } : {}), ...(spec ? { spec } : {}) };
  });
  return { ...base, acts };
}

/** The ground an act ends on (`until`, with no time): so many stretches across the river, or so many (all when
 * absent) at least `line` m along the strip. */
const groundOf = (u: NonNullable<Act['until']>): ActGround => (u.across !== undefined ? { across: u.across } : { line: u.line ?? 0, ...(u.of !== undefined ? { of: u.of } : {}) });

/** Mission `m`'s dam `d` as the battle reads it: its flood's table, the waves of the entry it closes, and where they
 * come in once it is breached. */
function damOf(m: Mission, d: DamSpec): DamBalance {
  const flood = FLOODS[d.flood], opensAt = m.entries[d.opens];
  if (!flood) throw new Error(`mission ${m.id}: no flood ${d.flood}`);
  if (!opensAt || !m.entries[d.closes]) throw new Error(`mission ${m.id}: the dam's entries ${d.closes} and ${d.opens} must be its entries`);
  return { id: d.id, from: d.from, to: d.to, hp: d.hp, least: d.least, flood, opensAt, waves: m.waves.list.flatMap((w, n) => (w.entry === d.closes ? [n] : [])) };
}

/** The area's ground as a battle reads it once at its start: its height and its land class at a point (src/area/area.ts
 * Area). */
interface Ground { heightAt(x: number, y: number): number; classAt(x: number, y: number): number | null; rivers?: readonly River[]; roads?: readonly Road[]; border?: readonly (readonly [number, number])[][] }

/** `routes` as table `b` reads them on `ground`: with `column.climb`, each with its ground's heights (src/rules/climb.ts);
 * with `column.cover`, each with its stretches under forest (src/rules/cover.ts); as they are without a ground. */
export function routesOnGround(routes: Route[], b: Pick<Balance, 'column'>, ground?: Ground): Route[] {
  if (!ground) return routes;
  const { climb, cover } = b.column;
  return routes.map(r => {
    const high = climb ? withHeights(r, (x, y) => ground.heightAt(x, y)) : r;
    return cover ? withCover(high, (x, y) => ground.classAt(x, y) === LAND.forest) : high;
  });
}

/** Table `b`'s front, when it has one, given each stretch's land from `ground` (src/rules/front.ts landOf), in place:
 * read once, before the battle is made (startMission, and the page's src/game/battleSetup.ts layBattle). */
export function frontOnGround(b: Balance, ground?: Ground, g?: RoadGraph): void {
  if (b.front && ground) b.front.land = landOf(b.front, (x, y) => ground.classAt(x, y));
  // (And the strip's ground as the crews read it, with the battle's buildings: src/rules/frontGround.ts.)
  const water = ground?.rivers?.length ? { rivers: ground.rivers, roads: [...(ground.roads ?? []), ...crossingRoads(b.front?.crossings)] } : undefined;
  if (b.front && ground) b.front.ground = groundMade(b.front, b.structures ?? [], (x, y) => ground.classAt(x, y), water);
  // (And where the area's river crosses each stretch: src/rules/frontRiver.ts.)
  if (b.front && water) b.front.banks = banksOf(b.front, water, b.front.ground?.bridges ?? []);
  const road = b.front && g ? ourRoadOf(g, b) : undefined;
  if (b.front && road) b.front.road = road;
  // (And each stretch's hold line by the mission's objective, on the area's border: src/rules/frontObjective.ts.)
  const holds = b.front ? holdsOf(b.front, ground?.border) : undefined;
  // (And the border's fence, broken where a vehicle drives through it: src/rules/fence.ts.)
  if (b.front && ground?.border?.length) b.front.fence = ground.border;
  if (b.front && holds) b.front.holds = holds;
  const held = b.front?.ground && holds ? heldCells(b.front, b.front.ground, holds) : undefined;
  if (held) b.front!.ground!.held = held;
  // (And the limit of advance: each stretch's furthest line and the cells beyond, src/rules/frontLimit.ts; and the
  // push's posts on our road, src/rules/frontPush.ts.)
  const limits = b.front ? limitsOf(b.front) : undefined, beyond = b.front?.ground ? limitCells(b.front, b.front.ground) : undefined;
  if (limits) b.front!.limits = limits;
  if (beyond) b.front!.ground!.limit = beyond;
  const posts = b.front ? [...(b.front.push && b.front.road ? postsOf(b.front.push, b.front.road, b.front.fire.range) : []), ...heldPostsOf(b.front.held ?? [], b.front.fire.range)] : [];
  if (posts.length) b.front!.posts = posts;
  if (b.front?.theirs.held) b.front.theirPosts = heldPostsOf(b.front.theirs.held, b.front.fire.range);
  const wheel = b.front ? wheelOf(b.front) : undefined;
  if (wheel) b.front!.wheelNow = wheel;
  // (Each act reads the same ground, road and hold lines as the mission; an act with its own objective, its own hold
  // lines and the ground's cells past them.)
  for (const act of b.front?.acts ?? []) if (act.spec) {
    const f = b.front!, own = act.spec.objective !== f.objective ? holdsOf(act.spec, ground?.border) : holds;
    Object.assign(act.spec, { ...(f.limits ? { limits: f.limits } : {}), ...(f.posts ? { posts: f.posts } : {}), ...(f.land ? { land: f.land } : {}), ...(f.ground ? { ground: own === holds ? f.ground : groundHeld(act.spec, f.ground, own) } : {}), ...(f.banks ? { banks: f.banks } : {}), ...(f.road ? { road: f.road } : {}), ...(own ? { holds: own } : {}) });
  }
}

/** Ground `g` of a front `f` with its own hold lines `holds` (an act's objective): the same cells, with those past
 * its hold lines held (heldCells), none when it holds nothing. */
function groundHeld(f: FrontPlan, g: FrontGround, holds: readonly (number | null)[] | undefined): FrontGround {
  const own = holds ? heldCells(f, g, holds) : undefined, out: FrontGround = { ...g };
  if (own) out.held = own;
  else delete out.held;
  return out;
}

/** A front's crossings made for the game (`front.crossings`, lines bank to bank) as the roads the front's ground reads
 * as bridges (src/rules/frontRiver.ts riverCells). */
const crossingRoads = (lines: FrontPlan['crossings']): Road[] => (lines ?? []).map((pts, k) => ({ id: `crossing-${k}`, kind: 'minor', bridge: true, width: CROSSING_WIDTH_M, pts }));

/** How wide a crossing made for the game is, m (a military ribbon bridge's deck: src/render/units/pontoonParts.ts). */
const CROSSING_WIDTH_M = 8;

/** Mission `m` ready to play on the roads `g`: its balance and its battle at the start. Every wave's entry must reach
 * the position by road (a route lost would shift the waves onto the wrong roads). Of the area's `places` (its
 * houses.json), those near its routes are the battle's building places (src/rules/ground.ts).
 * The area's `ground` gives each route its climbs and its stretches under trees (routesOnGround). `structures` are the
 * mission's patch's buildings (the area's structures.json): the battle's buildings, which its strikes can destroy
 * (src/rules/buildings.ts). */
export function startMission(g: RoadGraph, b: Balance, m: Mission, unlocked?: readonly string[], places: readonly (readonly [number, number, number?])[] = [], ground?: Ground, structures: readonly StructureRow[] = []): { balance: Balance; battle: Battle } {
  const balance = missionBalance(b, m, unlocked), waves = routesOf(g, balance);
  if (waves.length !== balance.entries.length) throw new Error(`mission ${m.id}: an entry does not reach the position by road`);
  const routes = routesOnGround(battleRoutes(g, waves, balance), balance, ground);
  balance.spots = placesNear(routes.slice(0, waves.length), places, PLACE_REACH);
  if (balance.buildings) balance.structures = structuresOf(structures, balance.buildings);
  frontOnGround(balance, ground, g);
  return { balance, battle: newBattle(routes, balance, m.seed) };
}

/** The battle's routes: its waves' routes `waves`, then the detours of those that run over one of the table's
 * destructible bridges (src/rules/bridges.ts), which it sets on `b` (`crossings`, `waveRoutes`). The page and
 * startMission both make them here, so a battle has the same routes wherever it is played. */
export function battleRoutes(g: RoadGraph, waves: readonly Route[], b: Balance): Route[] {
  const { routes, crossings } = withDetours(g, waves, b.bridges);
  b.waveRoutes = waves.length;
  b.crossings = crossings;
  // A dam's closed entry: each of its waves' route from the entry it comes by once the dam is breached.
  const d = b.dam;
  return d ? withBreach(routes, d, n => routesOf(g, { ...b, entries: [d.opensAt], entryTo: [b.entryTo?.[n] ?? 0], landings: [null], ways: [null] })[0] ?? null) : routes;
}

/** How mission `m` stands: `won` once every one of its waves is beaten with the position held (a front mission: once
 * all the ground is ours, every stretch at the far edge, src/rules/front.ts), `lost` once the position falls,
 * undefined while it goes on. A profiling scene has no outcome: it goes on for as long as it is measured. */
export function outcomeOf(s: Battle, m: Mission): 'won' | 'lost' | undefined {
  if (m.profiling) return undefined;
  if (isLost(s)) return 'lost';
  if (m.front) return isFrontWon(s) ? 'won' : undefined;
  for (let n = 0; n < m.waves.list.length; n++) if (!s.beaten.includes(n)) return undefined;
  return 'won';
}
