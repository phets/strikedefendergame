/**
 * Which baked collapse stands in a fallen building's place, and where (in the strike video game; pure, no three). The
 * building is read as the house generator reads it (houseShapes.ts: by its area a shed, a garage, a house or a barn; a
 * house's storeys by its height; an outline far from its box an L), and given the nearest of 3D Models' seven
 * archetypes (assets/destruction/house-collapse/archetypes). Its oriented box is cut into pieces so no piece stretches
 * its archetype more than MOST_STRETCH along a side (at most MOST_CUTS a side); each piece's variant comes from where the blow landed: none, it
 * crumbles in place (`a`); inside it, the blast (`b`); beside it, the street hit (`c`), turned so its front faces the
 * blow. Below SMALLEST m² a building has no bake: it is blown apart.
 *
 * @module
 */

import { orientedBox, ringArea } from '../houses/houseShapes';

/** The archetypes, as the files name them. */
export const ARCHETYPES = ['house1', 'house2', 'house3', 'houseL', 'barn', 'garage', 'shed'] as const;
/** An archetype's name. */
export type Archetype = (typeof ARCHETYPES)[number];
/** A bake's standing size, read from its file: its box's middle (three's x and z, m), its length along x, its depth
 * along z and its height, m. */
export interface BakeSize { cx: number; cz: number; length: number; depth: number; height: number }

/** Below this outline area, m², a building is blown apart, not collapsed (the lead: "below about 20 m², blow it apart"). */
export const SMALLEST = 20;
/** The most a bake is stretched (or shrunk) along a side or in height. */
export const MOST_STRETCH = 1.5;
/** The house generator's own thresholds (houseShapes.ts): a shed below, a garage below, a barn above, m²; a garage's
 * area taller than SMALL_HOUSE m is a small house; an outline filling less than FILL of its box keeps its own outline. */
const READ = { shed: 25, garage: 60, house: 400, smallHouse: 4.5, fill: 0.82, twoStoreys: 7, threeStoreys: 10.5 } as const;
/** How far outside a piece a blow still counts as inside it (the blast), m; how far off it still throws its front in
 * (the street hit), m: beyond, the piece crumbles in place. */
const BLOW = { inside: 1, beside: 25 } as const;

/** A fallen building as the plan reads it: its outline (x, y pairs, m), its base and top (m) and whether it is in the
 * old town. */
export interface Fallen { ring: ArrayLike<number>; base: number; top: number; oldTown?: boolean }

/** One collapse standing in a fallen building's place: its archetype and variant, its middle (the area's frame, m), its
 * turn (rad, three's about the vertical: the bake's x from the area's x, counter-clockwise) and its stretch along the
 * bake's x, up and z. */
export interface CollapsePiece { archetype: Archetype; variant: 'a' | 'b' | 'c'; cx: number; cy: number; turn: number; sx: number; sy: number; sz: number;
  /** When it starts to fall after the building did, s (a long building's pieces one after another). */
  delay: number }

/** A long building's pieces broken up, so the repetition does not show (the lead, 2026-12-02: "rows of identical roof
 * strips side by side"): each turned a little (rad) and moved a little (m) its own way, made longer so neighbours'
 * piles overlap (a share), mirrored at random, a variant of its own where the blow did not choose it, and falling
 * after the first by up to `delay` s. */
const BREAK = { yaw: 0.3, shift: 1.5, overlap: 0.1, delay: [0.1, 0.6] } as const;
/** The archetypes a long building's segments may take besides its own (each a different shape of ruin; the house's own
 * walls and roof painted on any of them: collapsePaint.ts), and how often its own. */
const KIN: Readonly<Partial<Record<Archetype, readonly Archetype[]>>> = { barn: ['house3', 'house2'], house1: ['house2'], house2: ['house1', 'house3'], house3: ['house2', 'barn'] };
const OWN_SHARE = 0.5;

/** A seeded number in 0 … 1. */
const hash = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** The archetype nearest `f`, or null below SMALLEST m² (blown apart). */
export function archetypeOf(f: Fallen): Archetype | null {
  const area = ringArea(f.ring).area, high = f.top - f.base;
  if (area < SMALLEST) return null;
  if (area < READ.shed) return 'shed';
  if (area < READ.garage && high <= READ.smallHouse) return 'garage';
  if (area >= READ.house) return 'barn';
  if (orientedBox(f.ring).fill < READ.fill) return 'houseL';
  return high >= READ.threeStoreys ? 'house3' : f.oldTown || high >= READ.twoStoreys ? 'house2' : 'house1';
}

/** The most pieces along a side (a very long building's pieces stretch further rather than multiply). */
const MOST_CUTS = 4;

/** How many pieces cut a side of `length` m from a bake's `baked` m, so none stretches it past MOST_STRETCH (at most
 * MOST_CUTS). */
function cuts(length: number, baked: number): number {
  return Math.min(MOST_CUTS, Math.max(1, Math.round(length / baked), Math.ceil(length / (baked * MOST_STRETCH))));
}

/** The pieces for `f`, the blow at `hit` (null: no one blow), from bakes of `sizes`; none when it is blown apart. */
export function collapsePlan(f: Fallen, hit: { x: number; y: number } | null, sizes: Readonly<Record<Archetype, BakeSize>>): CollapsePiece[] {
  const archetype = archetypeOf(f);
  if (!archetype) return [];
  const box = orientedBox(f.ring), size = sizes[archetype], long = size.length >= size.depth;
  // The bake's long side along the box's long side (a quarter turn when the bake is deeper than long).
  const bakeLong = long ? size.length : size.depth, bakeShort = long ? size.depth : size.length, base = Math.atan2(box.uy, box.ux) + (long ? 0 : Math.PI / 2);
  const along = cuts(box.length, bakeLong), across = cuts(box.width, bakeShort), length = box.length / along, width = box.width / across;
  const sy = Math.min(MOST_STRETCH, Math.max(1 / MOST_STRETCH, (f.top - f.base) / size.height));
  const sLong = length / bakeLong, sShort = width / bakeShort, vx = -box.uy, vy = box.ux, out: CollapsePiece[] = [];
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const s = (i + 0.5) * length - box.length / 2, q = (j + 0.5) * width - box.width / 2;
      const cx = box.cx + box.ux * s + vx * q, cy = box.cy + box.uy * s + vy * q;
      const { variant, turn } = variantOf(cx, cy, box.ux, box.uy, length, width, base, hit);
      out.push({ archetype, variant, cx, cy, turn, sx: long ? sLong : sShort, sy, sz: long ? sShort : sLong, delay: 0 });
    }
  }
  return out.length > 1 ? out.map((p, k) => brokenUp(p, k, box.cx + box.cy, !!hit, long, sizes)) : out;
}

/** Piece `p` (the `k`-th of a building seeded `seed`) broken up (BREAK): turned, moved, lengthened, perhaps mirrored,
 * given its own variant where no blow chose one (`isHit`: a blow chose them all) and perhaps a kindred archetype
 * (KIN; its stretch kept: a near size), and delayed. Mirroring flips the
 * bake's x (`long`: its long side), so its stretch's sign. */
function brokenUp(p: CollapsePiece, k: number, seed: number, isHit: boolean, long: boolean, sizes: Readonly<Record<Archetype, BakeSize>>): CollapsePiece {
  const r = (n: number) => hash(k + n * 17, seed), yaw = (r(1) - 0.5) * 2 * BREAK.yaw, mirror = r(2) < 0.5 ? -1 : 1;
  const variant = isHit && p.variant !== 'a' ? p.variant : (['a', 'b', 'a'] as const)[Math.floor(r(3) * 3)]!, kindred = KIN[p.archetype] ?? [];
  const archetype = k === 0 || !kindred.length || r(7) < OWN_SHARE ? p.archetype : kindred[Math.floor(r(8) * kindred.length)]!;
  // (A kindred archetype stretched to the same piece: its own size's ratio to the building's, within MOST_STRETCH.)
  const own = sizes[p.archetype], kin = sizes[archetype], fit = (v: number) => Math.min(MOST_STRETCH, Math.max(1 / MOST_STRETCH, v));
  const bx = fit((p.sx * own.length) / kin.length), bz = fit((p.sz * own.depth) / kin.depth), by = fit((p.sy * own.height) / kin.height);
  const grow = 1 + BREAK.overlap, sx = bx * mirror * (long ? grow : 1), sz = bz * (long ? 1 : grow);
  return { ...p, archetype, variant, sy: by, turn: p.turn + yaw, cx: p.cx + (r(4) - 0.5) * 2 * BREAK.shift, cy: p.cy + (r(5) - 0.5) * 2 * BREAK.shift, sx, sz, delay: k === 0 ? 0 : BREAK.delay[0] + (BREAK.delay[1] - BREAK.delay[0]) * r(6) };
}

/** The variant and turn of the piece at (`cx`, `cy`), its long side along (`ux`, `uy`), turned `turn`, for the blow at
 * `hit`. The bake's street hit comes from its front, three's +z, which the turn lays along (sin turn, −cos turn) in the
 * area's frame: a blow behind it turns the piece half round. */
function variantOf(cx: number, cy: number, ux: number, uy: number, length: number, width: number, turn: number, hit: { x: number; y: number } | null): { variant: CollapsePiece['variant']; turn: number } {
  if (!hit) return { variant: 'a', turn };
  const dx = hit.x - cx, dy = hit.y - cy, s = dx * ux + dy * uy, q = dx * -uy + dy * ux;
  if (Math.abs(s) <= length / 2 + BLOW.inside && Math.abs(q) <= width / 2 + BLOW.inside) return { variant: 'b', turn };
  if (Math.hypot(dx, dy) > BLOW.beside + Math.max(length, width) / 2) return { variant: 'a', turn };
  return { variant: 'c', turn: dx * Math.sin(turn) - dy * Math.cos(turn) >= 0 ? turn : turn + Math.PI };
}
