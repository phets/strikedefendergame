/**
 * The balance table's shape (a video game's rules): the types of src/balance.json that the battle reads (its weapons,
 * assets, vehicle types, waves, positions and fleet), and the few figures worked out from it alone. Types and pure
 * look-ups only; split out of src/rules/battle.ts, which re-exports them.
 *
 * @module
 */
import type { Pattern } from './pattern';
import type { GroundFire, Spot, UnitRow } from './ground';
import type { AaSpec, PassSpec } from './air';
import type { DismountSpec } from './dismount';
import type { SmokeSpec } from './smoke';
import type { BridgeSpec, Crossing } from './bridges';
import type { BlastRing, BuildingsSpec, Structure } from './buildings';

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
interface DropSpec { row: string; glide: number; cost: number }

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
  waveRoutes?: number;
  /** The look's own figures, laid over the table where it plays (src/lookMain.ts): for now the vehicles' body. */
  look?: { column?: Partial<Balance['column']> };
}

/** The table as the look plays it: its `look` figures laid over it (a copy; the table itself untouched). */
export function lookBalance(b: Balance): Balance {
  return { ...b, column: { ...b.column, ...(b.look?.column ?? {}) } };
}
