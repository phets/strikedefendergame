/**
 * The balance table's shape (a video game's rules): the types of src/balance.json that the battle reads (its weapons,
 * assets, vehicle types, waves, positions and fleet), and the few figures worked out from it alone. Types and pure
 * look-ups, and loadBalance, which checks the table as it is read; split out of the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import type { Pattern } from './pattern';
import type { GroundFire, Spot, UnitRow } from './ground';
import type { AaSpec, PassSpec } from './air';
import type { DismountSpec } from './dismount';
import type { SmokeSpec } from './smoke';
import type { BridgeSpec, Crossing } from './bridges';
import type { DamBalance } from './dam';
import type { BlastRing, BuildingsSpec, Structure } from './buildings';
import type { FrontRules, FrontSpec } from './frontFrame';
import type { ArmourSpec } from './armour';
import { checkArray, checkBoolean, checkIds, checkNumber, checkObject, checkPoint, checkString, fieldsOf, throwProblems, type Problems } from './check';

/** A guided weapon's flight (src/balance.json `assets[].weapon.guided`): how long before launch the aircraft appears,
 * s, how far short of its target it launches, m, the missile's speed, m/s, what it can take (`aa`: only an
 * anti-aircraft vehicle, a radar-hunting missile; `any` or absent: any vehicle, at full damage; a tree node may set
 * `any`, the WEASEL's multi-role path), the share of its damage on a vehicle that is not anti-aircraft (`share`, 1
 * when absent: the WEASEL's path A takes them at half, then full damage), and whether it is wire-guided (its glyph trails a wire; no rule reads it). */
export interface GuidedSpec { lead: number; standOff: number; speed: number; only?: 'aa' | 'any'; share?: number; wire?: boolean }

/** A weapon (src/balance.json `assets[].weapon`): its name, its pattern, its time to impact, s (a guided one's is
 * worked out from its flight), its scatter, m, the radius of each hit's area, m, its damage, and, for a guided
 * missile, its flight (the charges an asset carries are the asset's: AssetSpec `charges`). */
export interface WeaponSpec { id: string; name: string; pattern: Pattern; toImpact: number; scatter: number; radius: number; damage: number; guided?: GuidedSpec;
  /** A guided weapon's vehicles a call: the player presses once a vehicle while the card is picked, up to this many
   * (and the charges left), then the pass flies, one charge on each. 1 or absent: one press flies it. */
  picks?: number;
  /** Its share of its damage that a building takes (src/rules/buildings.ts): big bombs above 1, the cannon and the TOW well under, the anti-radar missile 0. 1 when absent. */
  structure?: number;
  /** A bomb's blast on buildings by distance from their walls (src/rules/buildings.ts BlastRing):
   * when given, each of its hits takes these rings in place of its radius, damage and structure factor. */
  blast?: BlastRing[];
  /** A direct hit (a gun's, a guided missile's): into a vehicle's side or rear it does the table's `armour.sideShare`
   * of its damage (src/rules/armour.ts). Bombs and shells burst flat all round. */
  direct?: boolean }

/** An asset's numbers (src/balance.json `assets`, one row per type): its one weapon, its approach for a click, deg, its
 * one cooldown and its charges (src/rules/cooldown.ts: the owner's rule of 2026-12-12), for an aircraft its pass and its
 * 3D model's id (`model`, for the picture only), and its price and delay in the shop (not sold when it has no price). */
export interface AssetSpec { id: string; name: string; model?: string; weapon: WeaponSpec; approach: number;
  /** The cooldown, s: it starts when the last charge is spent and refills every charge when it ends. */
  cooldown: number;
  /** The charges a full load holds (1 when absent). */
  charges?: number;
  /** The wait after a charge spent while others are left, s (CHARGE_GAP_S when absent). */
  chargeGap?: number;
  pass?: PassSpec; template?: string; price?: number; delay?: number }

/** The wait between charges when an asset names none, s. */
const CHARGE_GAP_S = 1;

/** The charges asset `a` holds when full. */
export const chargesOf = (a: AssetSpec): number => a.charges ?? 1;

/** Asset `a`'s wait after a charge spent while others are left, s. */
export const chargeGapOf = (a: AssetSpec): number => a.chargeGap ?? CHARGE_GAP_S;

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
export interface WavesSpec { first: number; every: number; before?: number[]; mixes: string[][];
  /** How far along its road the first wave's lead starts, m (already on its way when it comes, as our platoons'
   * `arrive.ahead`: a meeting's enemy column on the picture from the first seconds); 0 when absent. */
  ahead?: number;
  /** The waves sent together with the one before them, on their own roads at once (a front mission's pincers,
   * src/rules/frontArrive.ts moveOf): one a mix; past the list it repeats where the waves have no end. */
  together?: boolean[];
  /** The waves that are counter-attack columns (a front mission's, src/rules/frontArrive.ts): one a mix, repeating as
   * `together`. */
  counter?: boolean[];
  /** The waves that are flank columns (a front mission's with an open flank, src/rules/frontFlank.ts): one a mix,
   * repeating as `together`. */
  flank?: boolean[];
  /** The waves that are assault columns (a front mission's, src/rules/frontStand.ts: they drive their whole road and
   * stand and fight at its end): one a mix, repeating as `together`. */
  assault?: boolean[];
  /** The stretches each wave may join on a front (a mission's `stretches`: the first and the last; null, any;
   * src/rules/frontArrive.ts): one a mix, repeating as `together`. */
  sectors?: ([number, number] | null)[];
  /** The source each wave rolls out of (a mission's `from`: one of its front's `sources` by id; null, none;
   * src/rules/frontSources.ts): one a mix, repeating as `together`. A flattened source's waves are not sent. */
  sources?: (string | null)[];
  /** The waves of the enemy's push (a mission's `push`, src/rules/frontSources.ts): one a mix, repeating as `together`. */
  push?: boolean[];
  /** How far along its road each wave's lead starts, m (a mission's wave `ahead`: already on its way at the start;
   * null, as `ahead` says): one a mix, by its own row. */
  aheads?: (number | null)[];
  /** A mission in acts: the first row of its last act's waves; past the list, the rows from there repeat (waveRow).
   * Absent: past the list the last mix comes again, on the list's roads in turn. */
  loopFrom?: number; growth: string[]; bonus: number; bonusGrowth: number; pace?: { start: number; waves: number };
  /** Past the last mix, the growth is added once every this many waves (1 when absent: every wave). */
  growthEvery?: number;
  /** The most waves sent (a mission's: its list), none after; every wave sent, the next column is never due. Absent:
   * no end (the balance tables' endless waves). */
  last?: number;
  /** The early call's bonus, as a share of the skipped seconds' worth of the next wave's bonus (src/rules/earlyCall.ts);
   * absent or 0: no call. */
  early?: number }

/** The heaviest shell's blast radius, m: the largest of the artillery's (the assets that fly no pass). The picture and
 * the sound measure "the biggest blast" by it, so they follow the table. */
export const heaviestShellM = (b: Pick<Balance, 'assets'>): number => Math.max(0, ...b.assets.filter(a => !a.pass).map(a => a.weapon.radius));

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
    /** The share of its speed a vehicle loses per unit of a climb's grade (src/rules/climb.ts; 4: −32 % on 8 %); no
     * climbs read when absent. */
    climb?: number;
    /** Whether a vehicle under forest is hidden from a call that picks a vehicle (src/rules/cover.ts). */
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
  /** For each entry, its way out of its yard (m, the area's frame): the points its columns drive through, off the
   * roads, from the first, before the road from the last; null for one that starts on its road (a mission's `ways`). */
  ways?: ([number, number][] | null)[];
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
    /** The most units of one type at once, artillery included, counted as the stands are: those on their way and those shot down too; none: no limit. */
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
  /** A front mission's front (src/rules/front.ts FrontSpec; its file's `front`, src/rules/mission.ts): the strip, its
   * stretches and the two lines at the start. Absent in every other mission and in the table itself. */
  front?: FrontSpec;
  /** The front's rules' numbers (src/rules/front.ts FrontRules): the fire at the line, a stretch's speed, the
   * arrivals' joining, the win's margin. A front mission's `front` is laid over them. */
  frontRules?: FrontRules;
  /** The side-hit rule's numbers (src/rules/armour.ts): the front arc, deg, and the side's share of a direct hit's
   * damage; none: every hit flat. */
  armour?: ArmourSpec;
  /** The look's own figures, laid over the table where it plays (src/lookMain.ts): for now the vehicles' body. */
  look?: { column?: Partial<Balance['column']> };
}

/** The table as the look plays it: its `look` figures laid over it (a copy; the table itself untouched). */
export function balanceForLook(b: Balance): Balance {
  return { ...b, column: { ...b.column, ...(b.look?.column ?? {}) } };
}

/** Each pattern shape's sizes (src/rules/pattern.ts Pattern), all numbers from 0. */
const PATTERN_SIZES: Record<Pattern['shape'], readonly string[]> = {
  stick: ['count', 'spacing'], cluster: ['count', 'length', 'widthRatio'], point: [], salvo: ['count', 'radius'],
  strafe: ['count', 'length', 'width'], barrage: ['count', 'length', 'width'],
};

/** Notes the problems of weapon row `v` at `path`. */
function checkWeapon(out: Problems, path: string, v: unknown): void {
  const w = checkObject(out, path, v);
  if (!w) return;
  checkString(out, `${path}.id`, w.id);
  checkString(out, `${path}.name`, w.name);
  for (const k of ['toImpact', 'scatter', 'radius', 'damage']) checkNumber(out, `${path}.${k}`, w[k], 0);
  for (const k of ['picks', 'structure']) checkNumber(out, `${path}.${k}`, w[k], 0, Infinity, true);
  checkBoolean(out, `${path}.direct`, w.direct, true);
  const p = checkObject(out, `${path}.pattern`, w.pattern);
  if (p && checkString(out, `${path}.pattern.shape`, p.shape, Object.keys(PATTERN_SIZES))) {
    for (const k of PATTERN_SIZES[p.shape as Pattern['shape']]) checkNumber(out, `${path}.pattern.${k}`, p[k], 0);
    // (A strafe's rockets, of its count: src/rules/pattern.ts rocketsOf.)
    if (p.shape === 'strafe') checkNumber(out, `${path}.pattern.rockets`, p.rockets, 0, typeof p.count === 'number' ? p.count : Infinity, true);
  }
  const g = checkObject(out, `${path}.guided`, w.guided, true);
  if (g) {
    for (const k of ['lead', 'standOff']) checkNumber(out, `${path}.guided.${k}`, g[k], 0);
    checkNumber(out, `${path}.guided.speed`, g.speed, Number.MIN_VALUE);
    checkString(out, `${path}.guided.only`, g.only, ['aa', 'any'], true);
    checkNumber(out, `${path}.guided.share`, g.share, 0, 1, true);
  }
}

/** Notes the problems of asset row `v` at `path`. */
function checkAsset(out: Problems, path: string, v: unknown): void {
  const a = checkObject(out, path, v);
  if (!a) return;
  checkString(out, `${path}.id`, a.id);
  checkString(out, `${path}.name`, a.name);
  checkNumber(out, `${path}.approach`, a.approach);
  checkNumber(out, `${path}.cooldown`, a.cooldown, 0);
  checkNumber(out, `${path}.charges`, a.charges, 1, Infinity, true);
  checkNumber(out, `${path}.chargeGap`, a.chargeGap, 0, Infinity, true);
  for (const k of ['price', 'delay']) checkNumber(out, `${path}.${k}`, a[k], 0, Infinity, true);
  checkWeapon(out, `${path}.weapon`, a.weapon);
  const p = checkObject(out, `${path}.pass`, a.pass, true);
  if (p) {
    for (const k of ['height', 'fall', 'runOut']) checkNumber(out, `${path}.pass.${k}`, p[k], 0);
    for (const k of ['speed', 'hp']) checkNumber(out, `${path}.pass.${k}`, p[k], Number.MIN_VALUE);
    checkNumber(out, `${path}.pass.gunShare`, p.gunShare, 0, Infinity, true);
  }
}

/** Notes the problems of the column (`c`, the table's `column`), its types named in `types`. */
function checkColumn(out: Problems, c: Record<string, unknown>, types: ReadonlySet<string>): void {
  checkIds(out, 'column.types', c.types, types);
  for (const k of ['gap', 'speed', 'every']) checkNumber(out, `column.${k}`, c[k], Number.MIN_VALUE);
  for (const k of ['body', 'firstAt']) checkNumber(out, `column.${k}`, c[k], 0);
  for (const k of ['jam', 'edge', 'climb']) checkNumber(out, `column.${k}`, c[k], 0, Infinity, true);
  checkNumber(out, 'column.waterShare', c.waterShare, 0, 1, true);
  checkBoolean(out, 'column.cover', c.cover, true);
}

/** Notes the problems of position `v` at `path` (every figure required, or, `isPartial`, each optional: a mission's
 * changes to the table's). */
export function checkPosition(out: Problems, path: string, v: unknown, isPartial = false): void {
  const p = checkObject(out, path, v);
  if (!p) return;
  for (const k of ['x', 'y']) checkNumber(out, `${path}.${k}`, p[k], -Infinity, Infinity, isPartial);
  for (const k of ['radius', 'hold']) checkNumber(out, `${path}.${k}`, p[k], Number.MIN_VALUE, Infinity, isPartial);
  checkNumber(out, `${path}.drain`, p.drain, 0, Infinity, isPartial);
}

/** Notes the problems of the vehicle types (`v`, the table's `types`), and gives their ids. */
function checkTypes(out: Problems, v: unknown): Set<string> {
  const types = checkObject(out, 'types', v) ?? {};
  for (const [id, t] of Object.entries(types)) {
    const row = checkObject(out, `types.${id}`, t);
    if (!row) continue;
    checkNumber(out, `types.${id}.hp`, row.hp, Number.MIN_VALUE);
    checkNumber(out, `types.${id}.reward`, row.reward, 0, Infinity, true);
    checkNumber(out, `types.${id}.speed`, row.speed, Number.MIN_VALUE, Infinity, true);
  }
  return new Set(Object.keys(types));
}

/** Notes the problems of the waves (`v`, the table's `waves`, when it has them), their vehicles named in `types`. */
function checkWaves(out: Problems, v: unknown, types: ReadonlySet<string>): void {
  const w = checkObject(out, 'waves', v, true);
  if (!w) return;
  checkNumber(out, 'waves.first', w.first, 0);
  checkNumber(out, 'waves.every', w.every, Number.MIN_VALUE);
  checkArray(out, 'waves.mixes', w.mixes).forEach((m, k) => checkIds(out, `waves.mixes[${k}]`, m, types));
  checkIds(out, 'waves.growth', w.growth, types);
  for (const k of ['bonus', 'bonusGrowth']) checkNumber(out, `waves.${k}`, w[k], 0);
  checkNumber(out, 'waves.early', w.early, 0, Infinity, true);
}

/** Notes the problems of the fleet (`v`, the table's `fleet`, when it has one), its assets named in `assets`. */
function checkFleet(out: Problems, v: unknown, assets: ReadonlySet<string>): void {
  const fleet = checkObject(out, 'fleet', v, true);
  if (!fleet) return;
  checkIds(out, 'fleet.start', fleet.start, assets);
  checkIds(out, 'fleet.unlocked', fleet.unlocked, assets, true);
  for (const k of ['slots', 'batteries', 'perType', 'stands']) checkNumber(out, `fleet.${k}`, fleet[k], 0, Infinity, true);
}

/** Notes the problems of the front's rules' numbers (`v`, the table's `frontRules`, when it has them;
 * src/rules/front.ts FrontRules). */
function checkFrontRules(out: Problems, v: unknown): void {
  const f = checkObject(out, 'frontRules', v, true);
  if (!f) return;
  for (const k of ['clear', 'won', 'border']) checkNumber(out, `frontRules.${k}`, f[k], 0);
  const fire = checkObject(out, 'frontRules.fire', f.fire), move = checkObject(out, 'frontRules.move', f.move), join = checkObject(out, 'frontRules.join', f.join);
  if (fire) {
    for (const k of ['range', 'reload']) checkNumber(out, `frontRules.fire.${k}`, fire[k], Number.MIN_VALUE);
    checkNumber(out, 'frontRules.fire.damage', fire.damage, 0);
    checkNumber(out, 'frontRules.fire.standing', fire.standing, 0, 1);
  }
  if (move) {
    checkNumber(out, 'frontRules.move.step', move.step, 0);
    for (const k of ['max', 'free', 'join']) checkNumber(out, `frontRules.move.${k}`, move[k], Number.MIN_VALUE);
    checkNumber(out, 'frontRules.move.forest', move.forest, 0, 1);
    const fan = checkObject(out, 'frontRules.move.fan', move.fan, true);
    if (fan) { checkNumber(out, 'frontRules.move.fan.speed', fan.speed, Number.MIN_VALUE); checkNumber(out, 'frontRules.move.fan.for', fan.for, 0); }
  }
  if (join) for (const k of ['choose', 'leave']) checkNumber(out, `frontRules.join.${k}`, join[k], 0);
  const shape = checkObject(out, 'frontRules.shape', f.shape);
  if (shape) {
    for (const k of ['flank', 'wait', 'behind']) checkNumber(out, `frontRules.shape.${k}`, shape[k], 0);
    checkNumber(out, 'frontRules.shape.hurry', shape.hurry, 1);
    checkNumber(out, 'frontRules.shape.back', shape.back, 0, 1);
  }
  checkFrontOrganic(out, f);
  const hold = checkObject(out, 'frontRules.hold', f.hold);
  if (hold) { for (const k of ['slack', 'stand', 'out']) checkNumber(out, `frontRules.hold.${k}`, hold[k], 0); checkNumber(out, 'frontRules.hold.apart', hold.apart, Number.MIN_VALUE); }
}

/** Notes the problems of the front's rules' numbers for where a tank stands, how it moves and what is spread in time
 * (`f`, the table's `frontRules`: its `spots`, `bound` and `stagger`; src/rules/frontFrame.ts). */
function checkFrontOrganic(out: Problems, f: Record<string, unknown>): void {
  const spots = checkObject(out, 'frontRules.spots', f.spots), bound = checkObject(out, 'frontRules.bound', f.bound), stagger = checkObject(out, 'frontRules.stagger', f.stagger);
  if (spots) {
    for (const k of ['cell', 'step', 'apart', 'shift', 'seek']) checkNumber(out, `frontRules.spots.${k}`, spots[k], Number.MIN_VALUE);
    for (const k of ['fwd', 'back', 'taste', 'spread', 'pull', 'far']) checkNumber(out, `frontRules.spots.${k}`, spots[k], 0);
    const worth = checkObject(out, 'frontRules.spots.worth', spots.worth);
    if (worth) for (const k of ['edge', 'house', 'wood', 'open']) checkNumber(out, `frontRules.spots.worth.${k}`, worth[k], -Infinity);
  }
  if (bound) {
    for (const k of ['movers', 'wood']) checkNumber(out, `frontRules.bound.${k}`, bound[k], 1);
    for (const k of ['delay', 'wander', 'reverseDeg']) checkNumber(out, `frontRules.bound.${k}`, bound[k], 0);
    checkNumber(out, 'frontRules.bound.turn', bound.turn, Number.MIN_VALUE);
    for (const k of ['reverse', 'close']) checkNumber(out, `frontRules.bound.${k}`, bound[k], 0, 1);
    for (const k of ['speed', 'closeAfter']) checkArray(out, `frontRules.bound.${k}`, bound[k]).forEach((v, n) => checkNumber(out, `frontRules.bound.${k}[${n}]`, v, 0));
  }
  if (stagger) {
    checkNumber(out, 'frontRules.stagger.reload', stagger.reload, 0, 0.9);
    for (const k of ['peel', 'fan']) checkNumber(out, `frontRules.stagger.${k}`, stagger[k], 0);
  }
}

/** The balance table read from its JSON (src/balance.json), checked: every field the battle reads is there with a
 * number in its range, every shape known, and every vehicle type and asset it names a row of the table. Throws every
 * problem at once (a typo in the table fails at load, not mid-battle); the table itself is given back untouched. */
export function loadBalance(json: unknown): Balance {
  const out: Problems = [], b = checkObject(out, 'the table', json);
  if (!b) { throwProblems('src/balance.json', out); return json as Balance; }
  const typeIds = checkTypes(out, b.types);
  const column = checkObject(out, 'column', b.column);
  if (column) checkColumn(out, column, typeIds);
  checkPosition(out, 'position', b.position);
  checkArray(out, 'positions', b.positions, true).forEach((p, k) => checkPosition(out, `positions[${k}]`, p));
  checkArray(out, 'entries', b.entries).forEach((p, k) => checkPoint(out, `entries[${k}]`, p));
  const assets = checkArray(out, 'assets', b.assets);
  assets.forEach((a, k) => checkAsset(out, `assets[${k}]`, a));
  const assetIds = new Set(assets.map(a => fieldsOf(a)?.id).filter((id): id is string => typeof id === 'string'));
  if (assetIds.size < assets.length) out.push('assets: two rows with one id');
  checkWaves(out, b.waves, typeIds);
  const economy = checkObject(out, 'economy', b.economy, true);
  if (economy) checkNumber(out, 'economy.start', economy.start, 0);
  checkFleet(out, b.fleet, assetIds);
  checkFrontRules(out, b.frontRules);
  const armour = checkObject(out, 'armour', b.armour, true);
  if (armour) { checkNumber(out, 'armour.frontDeg', armour.frontDeg, 0, 180); checkNumber(out, 'armour.sideShare', armour.sideShare, 0); }
  throwProblems('src/balance.json', out);
  return json as Balance;
}
