/**
 * Buildings that can be destroyed (a video game's rules; the owner, 2026-12-01: "We WILL have to implement destruction
 * of buildings", and no cheating scenery: docs/STRIKE-GAME-CONCEPT.md, "Buildings"). Every building of a mission's
 * patch (the area's structures.json, tools/bake/structures.ts) has hit points from its size: `base` plus `perFloor` a
 * square metre of floor (its footprint times its storeys), `cap` at most (src/balance.json `buildings`). A hit's burst
 * reaches every building whose footprint lies within its radius and takes its damage times the weapon's `structure`
 * factor; the enemy's guns firing at our team in a house wear that house down by `fireShare` of their damage. A building
 * at 0 is destroyed: the enemy nest in it dies (and pays as a kill), our team in it is lost, and its place is no one's
 * any more (src/rules/ground.ts isFree). Its stages before that (damaged, then burning: parts crumbling before the
 * collapse, the owner's "damaged in stages") are kept like its fall (`Staged`), for the picture to play each from its own
 * time on the hit's side. Roads stay open
 * under rubble. Pure: the battle keeps only the damage done, by building, so a copy of it (the forecasts) stays cheap,
 * and when and where each fell (`Fall`), so the picture plays a fall from its own time (replays, scrubbing, a restored
 * black box) and throws its rubble away from the hit.
 *
 * @module
 */
import type { XY } from './pattern';

/** The buildings' numbers (src/balance.json `buildings`): hit points from size, the enemy's fire on a held house, and
 * the stages' thresholds (a share of the hit points left) for the picture. */
export interface BuildingsSpec { base: number; perFloor: number; cap: number; fireShare: number; damaged: number; burning: number }

/** A building of a battle (the mission's patch's): its index in the area's buildings (the picture's outline), its
 * middle and its reach from it, m, and its hit points. */
export interface Structure { index: number; x: number; y: number; reach: number; hp: number }

/** A structures file's row (tools/bake/structures.ts): middle, reach, floor area (m²), index. */
export type StructureRow = readonly [x: number, y: number, reach: number, floor: number, index: number];

/** A building's hit points from its floor area under table `t`. */
export const hpOf = (floor: number, t: BuildingsSpec): number => Math.min(t.cap, Math.round(t.base + t.perFloor * floor));

/** The battle's buildings from a patch's rows under table `t`. */
export const structuresOf = (rows: readonly StructureRow[], t: BuildingsSpec): Structure[] =>
  rows.map(([x, y, reach, floor, index]) => ({ index, x, y, reach, hp: hpOf(floor, t) }));

/** The damage done so far to each building, by its index (a battle's `wrecks`). */
export type Wrecks = Record<number, number>;

/** When a building fell (game time, s) and the point of the burst that brought it down, m; x and y are null when the
 * enemy's fire wore it down (no burst to throw it from). */
export interface Fall { t: number; x: number | null; y: number | null }

/** The buildings fallen so far, by index (a battle's `fallen`). */
export type Fallen = Record<number, Fall>;

/** When a building crossed each stage before its fall (its hit points left below `damaged`, then below `burning`, of
 * BuildingsSpec), and the burst that did it, as a Fall; a burst that crosses both records both at its time. */
export interface Stages { damaged?: Fall; burning?: Fall }

/** The buildings' stages so far, by index (a battle's `staged`). */
export type Staged = Record<number, Stages>;

/** Where a battle keeps its buildings' stages, and the thresholds that set them (src/balance.json `buildings`). */
export interface StageBook { staged: Staged; spec: BuildingsSpec }

/** Where a battle records its buildings' stages, and its table's thresholds (none when the table has no buildings). */
export const stageBookOf = (s: { staged?: Staged; cfg: { buildings?: BuildingsSpec } }): StageBook | undefined =>
  (s.cfg.buildings ? { staged: (s.staged ??= {}), spec: s.cfg.buildings } : undefined);

/** Records the stages building `st` crossed as its damage went from `before` to `after`, at time `t` from burst point
 * (x, y) (null: the enemy's fire). */
function markStages(book: StageBook | undefined, st: Structure, before: number, after: number, fall: Fall): void {
  if (!book) return;
  const crossed = (share: number) => before < st.hp * (1 - share) && after >= st.hp * (1 - share);
  const was = book.staged[st.index] ?? {};
  const now: Stages = { ...was, ...(crossed(book.spec.damaged) ? { damaged: fall } : {}), ...(crossed(book.spec.burning) ? { burning: fall } : {}) };
  if (now.damaged !== was.damaged || now.burning !== was.burning) book.staged[st.index] = now;
}

/** Each list's buildings by index, made once a list (the rules and the picture look a building up many times a frame). */
const maps = new WeakMap<readonly Structure[], Map<number, Structure>>();

/** The buildings of `list` by index. */
export function structureMap(list: readonly Structure[]): ReadonlyMap<number, Structure> {
  let m = maps.get(list);
  if (!m) maps.set(list, (m = new Map(list.map(st => [st.index, st]))));
  return m;
}

/** Building `index` of `list`, or none. */
export const structureAt = (list: readonly Structure[] | undefined, index: number): Structure | undefined => (list ? structureMap(list).get(index) : undefined);

/** Whether building `index` still stands. */
export function isStanding(list: readonly Structure[] | undefined, wrecks: Wrecks | undefined, index: number): boolean {
  const d = wrecks?.[index];
  if (!d) return true;
  const st = structureAt(list, index);
  return !st || d < st.hp;
}

/** A building's stage, for the picture: intact, damaged, burning or destroyed, by the share of its hit points left. */
export function stageOf(st: Structure, wrecks: Wrecks | undefined, t: BuildingsSpec): 'intact' | 'damaged' | 'burning' | 'destroyed' {
  const left = 1 - (wrecks?.[st.index] ?? 0) / st.hp;
  return left <= 0 ? 'destroyed' : left < t.burning ? 'burning' : left < t.damaged ? 'damaged' : 'intact';
}

/** A bomb's blast on buildings, by distance (the owner, 2026-12-02: "a single mk82 can only knock down a house if it
 * enters through the roof and explodes inside, or if it explodes within a few feet of the house"; a Mk 84 obliterates
 * the house it hits and leaves its neighbours rubble): rings out from the burst, each the damage a building whose walls
 * lie within `m` metres takes (the first ring that reaches them), nothing beyond the last. */
export interface BlastRing { m: number; damage: number }

/** A building's walls from its middle, as a share of its reach (its farthest corner): a rectangle's walls lie nearer
 * than its corners. */
export const WALL_SHARE = 0.7;

/** How far the walls of `st` are from `p`, m (0 on its footprint). */
export const wallsFrom = (st: Structure, p: XY): number => Math.max(0, Math.hypot(st.x - p.x, st.y - p.y) - st.reach * WALL_SHARE);

/** The damage blast `rings` does to a building whose walls are `m` metres off (0 beyond the last ring). */
export const blastAt = (rings: readonly BlastRing[], m: number): number => rings.find(r => m <= r.m)?.damage ?? 0;

/** A burst at `p` at time `t` on the buildings `list`: with a `blast` (a bomb's, by distance), each building takes the
 * ring its walls lie in; else each whose footprint the area (radius `radius`) reaches takes `damage` times the weapon's
 * `structure` factor (the cannon's rounds, a missile, a shell). Each it destroys is recorded in `fallen` with the time
 * and the burst's point, and each stage it crosses in `book` (if given). Returns the indices of those it destroyed. */
export function hurtBuildings(list: readonly Structure[] | undefined, wrecks: Wrecks, fallen: Fallen, t: number, p: XY, radius: number, damage: number, structure: number, book?: StageBook, blast?: readonly BlastRing[]): number[] {
  if (!list || (!blast && structure <= 0)) return [];
  const out: number[] = [], reach = blast ? blast[blast.length - 1]!.m : radius;
  for (const st of list) {
    const dx = st.x - p.x, dy = st.y - p.y, far = reach + st.reach;
    if (Math.abs(dx) >= far || Math.abs(dy) >= far || Math.hypot(dx, dy) >= far) continue;
    const hit = blast ? blastAt(blast, wallsFrom(st, p)) : damage * structure, before = wrecks[st.index] ?? 0;
    if (hit <= 0 || before >= st.hp) continue;
    wrecks[st.index] = Math.min(st.hp, before + hit);
    markStages(book, st, before, wrecks[st.index]!, { t, x: p.x, y: p.y });
    if (wrecks[st.index]! >= st.hp) { out.push(st.index); fallen[st.index] = { t, x: p.x, y: p.y }; }
  }
  return out;
}

/** Building `index` worn down by `damage` at time `t` (the enemy's fire on our team in it); true if that destroyed it,
 * recorded in `fallen` with no burst point (and each stage it crosses in `book`, if given, so too). */
export function wearBuilding(list: readonly Structure[] | undefined, wrecks: Wrecks, fallen: Fallen, t: number, index: number, damage: number, book?: StageBook): boolean {
  const st = structureAt(list, index);
  if (!st || damage <= 0) return false;
  const before = wrecks[index] ?? 0;
  if (before >= st.hp) return false;
  wrecks[index] = Math.min(st.hp, before + damage);
  markStages(book, st, before, wrecks[index]!, { t, x: null, y: null });
  if (wrecks[index]! < st.hp) return false;
  fallen[index] = { t, x: null, y: null };
  return true;
}
