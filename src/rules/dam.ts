/**
 * A dam that can be breached, and its flood (a video game's rules; the owner, 2026-12-02: "We are working on the dam
 * breaking and flooding animations. This means we will keep the DAM mission!"; the design review in the side notes,
 * dam-flood-plan.md). A mission's `dam` is a masonry crest from `from` to `to` with hit points: a burst that reaches
 * the crest wears it down by its damage times its weapon's structure factor, but only a heavy hit counts (one of at
 * least `least` to a building: the bombs and the heavy guns, never the cannon or a missile). At 0 it is breached: once,
 * for the rest of the battle (`Battle.breach`, when and the hit that did it, for the picture's flood).
 *
 * The flood is the area's baked table (tools/bake/floodRules.ts, from Rendering's dam-break solver): each cell it wets,
 * with when the water first stands there after the breach, its deepest and when it is dry again. From the breach on:
 * - a vehicle in a cell under at least SWEEP_M of water is swept away (knocked out, paid as a kill: the player's doing),
 *   one that floats (amphibious) only where the water front reaches it; in shallower water a vehicle that does not float
 *   waits until it is dry (`isWading`);
 * - the waves of the crest's entry (`closes`) come by `opens` from then on (their routes are built at the start,
 *   withBreach), as a fallen bridge's do by its detour;
 * - our team in a house the water stands over a storey deep (UNIT_M) is lost;
 * - every building it reaches takes depth x HOUSE_PER_M as the water arrives, and a bridge whose middle it covers
 *   UNIT_M deep falls.
 * Pure: the same table, the same breach time, the same flood; a forecast's copy of the battle sees it alike.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import { isActive, unitPlace } from './ground';
import { stageBookOf, wearBuilding } from './buildings';

/** The water over which a vehicle is swept away, m. */
export const SWEEP_M = 1.2;
/** The water over which our team in a house is lost and a bridge falls (a storey), m. */
const UNIT_M = 3;
/** The damage a building takes a metre of water as the flood arrives. */
export const HOUSE_PER_M = 150;

/** One wetted cell: its row (south to north) and column, the water's arrival (s after the breach), its deepest (cm),
 * dry again (s). */
export type FloodCell = [row: number, col: number, arrive: number, deepest: number, dry: number];
/** A flood's table (the area's flood-<name>.json, tools/bake/floodRules.ts): its grid's corner (m), cell (m) and size,
 * the depth a cell counts as wet from (m), and its wetted cells. */
export interface FloodFile { version: string; about: string; x0: number; y0: number; cell: number; n: number; wet: number; cells: FloodCell[] }

/** A mission's dam: its id, its crest's two ends, its hit points, the least hit (damage times structure factor) that
 * wears it, its flood's name (src/missions/floods.ts), and the entry whose waves come by another once it is breached. */
export interface DamSpec { id: string; from: [number, number]; to: [number, number]; hp: number; least: number; flood: string; closes: string; opens: string }
/** A dam as the battle reads it (src/rules/mission.ts missionBalance): its spec with its flood's table, the waves of
 * the entry it closes, where they come in once it is breached, and (set with the routes) the route each takes then. */
export interface DamBalance extends Omit<DamSpec, 'flood' | 'closes' | 'opens'> { flood: FloodFile; waves: number[]; opensAt: [number, number]; routes?: Record<number, number> }

/** Each table's cells by row and column, made once a table. */
const grids = new WeakMap<FloodFile, Map<number, FloodCell>>();

/** The water at (x, y) after the breach: when it comes (s), its deepest (m), when it is dry again (s); null where the
 * flood never reaches (or the cell was under water before). */
export function floodAt(f: FloodFile, x: number, y: number): { arrive: number; deepest: number; dry: number } | null {
  let g = grids.get(f);
  if (!g) grids.set(f, (g = new Map(f.cells.map(c => [c[0] * f.n + c[1], c]))));
  const row = Math.floor((y - f.y0) / f.cell), col = Math.floor((x - f.x0) / f.cell);
  if (row < 0 || col < 0 || row >= f.n || col >= f.n) return null;
  const c = g.get(row * f.n + col);
  return c ? { arrive: c[2], deepest: c[3] / 100, dry: c[4] } : null;
}

/** The water standing at (x, y) at `since` s after the breach, m (its deepest while it stands; 0 before or after). */
export function waterAt(f: FloodFile, x: number, y: number, since: number): number {
  const w = floodAt(f, x, y);
  return w && since >= w.arrive && since < w.dry ? w.deepest : 0;
}

/** Distance from `p` to the crest from `a` to `b`, m. */
function toCrest(p: XY, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - (a[0] + u * dx), p.y - (a[1] + u * dy));
}

/** A burst at `p` (radius, damage, the weapon's structure factor) on battle `s`'s dam: one that reaches the crest
 * with a heavy enough hit wears it down; true when that breaches it (recorded with the time and the point). */
export function hurtDam(s: Battle, p: XY, radius: number, damage: number, structure: number): boolean {
  const d = s.cfg.dam, hit = damage * structure;
  if (!d || s.breach || hit < d.least || toCrest(p, d.from, d.to) >= radius) return false;
  s.damDamage = Math.min(d.hp, (s.damDamage ?? 0) + hit);
  if (s.damDamage < d.hp) return false;
  s.breach = { t: s.time, x: p.x, y: p.y };
  // The crest's entry closed: its waves still to come take their routes from the other.
  for (const n of d.waves) if (n >= s.sent && d.routes?.[n] !== undefined) s.detoured[n] = d.routes[n]!;
  return true;
}

/** Routes `routes` (the battle's: its waves', then any detours) with, for each wave of dam `d`'s closed entry, its route
 * from the entry it comes by once the dam is breached (`route(n)`, null where none reaches), added after them. */
export function withBreach<R>(routes: readonly R[], d: DamBalance, route: (wave: number) => R | null): R[] {
  const all = [...routes], into: Record<number, number> = {};
  for (const n of d.waves) { const r = route(n); if (r) { into[n] = all.length; all.push(r); } }
  d.routes = into;
  return all;
}

/** Whether vehicle `v` (at `p`) stands in water too deep to drive on and too shallow to be swept: it waits there. */
export function isWading(s: Battle, b: Balance, v: Vehicle, p: XY): boolean {
  if (!s.breach || !b.dam || b.types[v.type]?.amphibious) return false;
  const w = waterAt(b.dam.flood, p.x, p.y, s.time - s.breach.t);
  return w > b.dam.flood.wet && w < SWEEP_M;
}

/** One step of the flood on battle `s` (none before the breach): what it sweeps away (`knockOut`, paid as a kill), our
 * teams it drowns, the buildings it hits as it arrives and the bridges it takes (`dropBridge`). `place` a vehicle's
 * place, `dt` the step. Returns the buildings it destroyed (for the caller to bring down what was in them). */
export function floodStep(s: Battle, b: Balance, dt: number, place: (v: Vehicle) => XY, knockOut: (v: Vehicle) => void, dropBridge: (id: string, p: XY) => void): number[] {
  const d = b.dam, gone: number[] = [];
  if (!d || !s.breach) return gone;
  const f = d.flood, since = s.time - s.breach.t, before = since - dt;
  const arrives = (w: { arrive: number } | null) => !!w && before < w.arrive && since >= w.arrive;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const p = place(v), w = floodAt(f, p.x, p.y), deep = waterAt(f, p.x, p.y, since);
    if (deep >= SWEEP_M && (!b.types[v.type]?.amphibious || arrives(w))) { v.hp = 0; v.by = `flood ${d.id}`; knockOut(v); }
  }
  for (const u of s.units) {
    if (!isActive(s, u)) continue;
    const p = unitPlace(b, u);
    if (waterAt(f, p.x, p.y, since) >= UNIT_M) u.hp = 0;
  }
  for (const st of b.structures ?? []) {
    const w = floodAt(f, st.x, st.y);
    if (w && arrives(w) && wearBuilding(b.structures, s.wrecks, s.fallen, s.time, st.index, w.deepest * HOUSE_PER_M, stageBookOf(s))) gone.push(st.index);
  }
  for (const br of b.bridges ?? []) {
    const mid = { x: (br.from[0] + br.to[0]) / 2, y: (br.from[1] + br.to[1]) / 2 }, w = floodAt(f, mid.x, mid.y);
    if (!s.bridgesDown[br.id] && w && arrives(w) && w.deepest >= UNIT_M) dropBridge(br.id, mid);
  }
  return gone;
}
