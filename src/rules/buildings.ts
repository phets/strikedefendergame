/**
 * Buildings that can be destroyed (a video game's rules; the owner, 2026-12-01: "We WILL have to implement destruction
 * of buildings", and no cheating scenery: docs/STRIKE-GAME-CONCEPT.md, "Buildings"). Every building of a mission's
 * patch (the area's structures.json, tools/bake/structures.ts) has hit points from its size: `base` plus `perFloor` a
 * square metre of floor (its footprint times its storeys), `cap` at most (src/balance.json `buildings`). A hit's burst
 * reaches every building whose footprint lies within its radius and takes its damage times the weapon's `structure`
 * factor; the enemy's guns firing at our team in a house wear that house down by `fireShare` of their damage. A building
 * at 0 is destroyed: the enemy nest in it dies (and pays as a kill), our team in it is lost, and its place is no one's
 * any more (src/rules/ground.ts isFree). Its stages before that (damaged, burning) are the picture's. Roads stay open
 * under rubble. Pure: the battle keeps only the damage done, by building, so a copy of it (the forecasts) stays cheap.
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

/** Whether building `index` still stands. */
export function isStanding(list: readonly Structure[] | undefined, wrecks: Wrecks | undefined, index: number): boolean {
  const d = wrecks?.[index];
  if (!d) return true;
  const st = list?.find(q => q.index === index);
  return !st || d < st.hp;
}

/** A building's stage, for the picture: intact, damaged, burning or destroyed, by the share of its hit points left. */
export function stageOf(st: Structure, wrecks: Wrecks | undefined, t: BuildingsSpec): 'intact' | 'damaged' | 'burning' | 'destroyed' {
  const left = 1 - (wrecks?.[st.index] ?? 0) / st.hp;
  return left <= 0 ? 'destroyed' : left < t.burning ? 'burning' : left < t.damaged ? 'damaged' : 'intact';
}

/** A burst at `p` (radius `radius`, `damage`, the weapon's `structure` factor) on the buildings `list`: each one whose
 * footprint the area reaches takes the damage times the factor. Returns the indices of those it destroyed. */
export function hurtBuildings(list: readonly Structure[] | undefined, wrecks: Wrecks, p: XY, radius: number, damage: number, structure: number): number[] {
  if (!list || structure <= 0) return [];
  const out: number[] = [], hit = damage * structure;
  for (const st of list) {
    const dx = st.x - p.x, dy = st.y - p.y, far = radius + st.reach;
    if (Math.abs(dx) >= far || Math.abs(dy) >= far || Math.hypot(dx, dy) >= far) continue;
    const before = wrecks[st.index] ?? 0;
    if (before >= st.hp) continue;
    wrecks[st.index] = Math.min(st.hp, before + hit);
    if (wrecks[st.index]! >= st.hp) out.push(st.index);
  }
  return out;
}

/** Building `index` worn down by `damage` (the enemy's fire on our team in it); true if that destroyed it. */
export function wearBuilding(list: readonly Structure[] | undefined, wrecks: Wrecks, index: number, damage: number): boolean {
  const st = list?.find(q => q.index === index);
  if (!st || damage <= 0) return false;
  const before = wrecks[index] ?? 0;
  if (before >= st.hp) return false;
  wrecks[index] = Math.min(st.hp, before + damage);
  return wrecks[index]! >= st.hp;
}
