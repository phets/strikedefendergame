/**
 * @module
 * What the props' plan (propPlan.ts) and its kits share: a patch's data as the plan reads it, a prop placed, each
 * piece's footprint as circles, the clearances and densities, a house's shape and drive, and the ways toward and away
 * from a road.
 */

import { toDrive, type Drive } from '../houses/drives';

/** A prop placed: its kit, its piece (the kit's node), where (the area's frame, m) and its turn about the vertical
 * (three's rotation.y, rad). */
export interface PropPlace { kit: 'farm' | 'village' | 'garden' | 'border'; piece: string; x: number; y: number; turn: number }

/** What the plan reads of a patch: its houses (each its outline, x and y pairs, m, and whether it is a barn), its
 * fields (the cells' grid and its list: crop, rows' angle, ...), the distance to a road's edge and to the nearest house
 * (m; less than 0 inside), the garden's use at a place (plots.bin: 0 none, 1 lawn, 2 yard, 3 beds, 4 orchard), and
 * its roads (points and width, m). */
export interface PropSite {
  houses: readonly { index: number; ring: ArrayLike<number>; isBarn: boolean }[];
  fields: { x0: number; y0: number; step: number; n: number; ny?: number; cells: Uint8Array; list: readonly (readonly number[])[]; edgeUnit: number };
  roadAt(x: number, y: number): number;
  houseAt(x: number, y: number): number;
  plotAt(x: number, y: number): number;
  roads: readonly { pts: readonly (readonly [number, number])[]; width?: number }[];
  /** The hedges (hedges.bin's runs: each its points, m); none where the patch has none. */
  hedges?: readonly (readonly (readonly [number, number])[])[];
  /** The yards' drives from their houses' walls to the roads (drives.ts): a car parks only on one. */
  drives?: readonly Drive[];
}

/** Each piece's half sizes along its own X and Z, m (the kits' READMEs' footprints). */
export const HALF: Readonly<Record<string, readonly [number, number]>> = {
  bale_round: [0.6, 0.75], bale_stack: [1.8, 0.45], firewood: [1.5, 0.5], tractor: [1.05, 2.05],
  car_trabant: [0.76, 1.78], car_wartburg: [0.82, 2.11], car_lada: [0.8, 2.04], phone_box: [0.5, 0.5], bus_shelter: [2.1, 0.8],
  sign_town: [0.5, 0.15], shed_corrugated: [1.5, 2.0],
  // (The garden kit, assets/props/garden/README.md.)
  wheelbarrow: [0.32, 0.75], picket_fence: [1.25, 0.2], garden_gate: [0.69, 0.07], wire_fence: [1.5, 0.06], mailbox_post: [0.18, 0.16],
  postbox_wall: [0.21, 0.24], washing_line: [2, 0.62], dustbins: [0.65, 0.33], bicycle: [0.28, 0.9], garden_bench: [0.8, 0.45],
  rabbit_hutch: [0.8, 0.41], compost_heap: [0.65, 0.7], flower_tubs: [0.6, 0.27], hand_cart: [0.43, 1.1], rain_barrel: [0.26, 0.28],
  hedge_hornbeam: [2.5, 0.48], hedge_privet: [2.5, 0.47],
};
/** The clearances, m: from a house (a stack set against its wall may touch it), a hedge (its half width and a little),
 * a road's edge, another prop; how far from the road's edge a parking strip reaches; from a drive's line (any prop but a
 * car, so every car has its way out). */
export const CLEAR = { house: 0.3, wall: -0.35, hedge: 0.55, road: 0.3, prop: 0.2, strip: 3, drive: 1.4 } as const;

/** Prop `piece` at (x, y) turned `turn` as circles: along its long side, each the radius of its short half. */
export function circlesOf(piece: string, x: number, y: number, turn: number): { x: number; y: number; r: number }[] {
  const [hx, hz] = HALF[piece] ?? [0.5, 0.5], alongX = hx >= hz, long = Math.max(hx, hz), r = Math.min(hx, hz);
  // (Its own X in the area's frame (cos, sin of the turn), its own Z (sin, −cos).)
  const ux = alongX ? Math.cos(turn) : Math.sin(turn), uy = alongX ? Math.sin(turn) : -Math.cos(turn), n = Math.max(1, Math.ceil((long - r) / r) + 1), out = [];
  for (let k = 0; k < n; k++) { const t = n === 1 ? 0 : -(long - r) + ((2 * (long - r)) * k) / (n - 1); out.push({ x: x + ux * t, y: y + uy * t, r }); }
  return out;
}

/** The distance to the nearest hedge from (x, y), m, over a grid of its runs' segments. */
export function hedgeField(runs: PropSite['hedges']): (x: number, y: number) => number {
  const CELL = 20, grid = new Map<string, number[][]>();
  for (const run of runs ?? []) for (let k = 1; k < run.length; k++) {
    const [ax, ay] = run[k - 1]!, [bx, by] = run[k]!;
    for (let i = Math.floor(Math.min(ax, bx) / CELL); i <= Math.floor(Math.max(ax, bx) / CELL); i++) for (let j = Math.floor(Math.min(ay, by) / CELL); j <= Math.floor(Math.max(ay, by) / CELL); j++) (grid.get(`${i},${j}`) ?? grid.set(`${i},${j}`, []).get(`${i},${j}`)!).push([ax, ay, bx, by]);
  }
  return (x, y) => {
    let best = Infinity;
    const i0 = Math.floor(x / CELL), j0 = Math.floor(y / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [ax, ay, bx, by] of grid.get(`${i},${j}`) ?? []) {
      const dx = bx! - ax!, dy = by! - ay!, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax!) * dx + (y - ay!) * dy) / l2));
      best = Math.min(best, Math.hypot(x - ax! - dx * t, y - ay! - dy * t));
    }
    return best;
  };
}

/** The crops' indices the plan reads (patch.json fields.crops). */
export const STUBBLE = 6, PLOUGHED = 7;
/** The farm kit's densities and spacings (its README's): bales a hectare, the baler's rows apart (m), a bale's
 * clearance from its field's edge (m); a field at work's share and its tractor's clearance; firewood's share; two bale
 * stacks' share; a barn yard's tractor's share. */
export const FARM = { bales: [8, 15], rowsM: 22, edgeM: 5, atWork: 0.2, workEdgeM: 18, firewood: 0.85, stackTwo: 0.5, yardTractor: 0.8 } as const;
/** The village kit's (its README's): cars' share of houses and two cars' share of those, sheds' share; a village's least
 * houses and its houses' greatest gap (m); a through road's least width (m) and its reach from the middle (m). */
export const VILLAGE = { cars: 0.34, carsTwo: 0.3, sheds: 0.25, least: 12, gap: 45, through: 5, reach: 180 } as const;

/** The turn that lays a piece's own +X along (dx, dy) (the area's frame). */
export const alongX = (dx: number, dy: number): number => Math.atan2(dy, dx);
/** The turn that lays a piece's own +Z along (dx, dy). */
export const alongZ = (dx: number, dy: number): number => Math.atan2(dx, -dy);

/** What placing a prop takes: whether it stands against a wall (its house's), whether it is a car; true when placed. */
export type Put = (kit: PropPlace['kit'], piece: string, x: number, y: number, turn: number, how?: { wall?: boolean; car?: boolean }) => boolean;

/** A footprint's middle and its walls: each its middle, its direction along it and its outward normal, and length. */
export interface Shape { x: number; y: number; walls: { x: number; y: number; ux: number; uy: number; nx: number; ny: number; len: number }[] }

/** `ring`'s shape (Shape). */
export function shapeOf(ring: ArrayLike<number>): Shape {
  const n = ring.length / 2;
  let x = 0, y = 0, area = 0;
  for (let k = 0; k < n; k++) { const ax = ring[2 * k]!, ay = ring[2 * k + 1]!, bx = ring[2 * ((k + 1) % n)]!, by = ring[2 * ((k + 1) % n) + 1]!; x += ax; y += ay; area += ax * by - bx * ay; }
  x /= n; y /= n;
  const ccw = area > 0 ? 1 : -1, walls: Shape['walls'] = [];
  for (let k = 0; k < n; k++) {
    const ax = ring[2 * k]!, ay = ring[2 * k + 1]!, bx = ring[2 * ((k + 1) % n)]!, by = ring[2 * ((k + 1) % n) + 1]!, len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-3) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    walls.push({ x: (ax + bx) / 2, y: (ay + by) / 2, ux, uy, nx: uy * ccw, ny: -ux * ccw, len });
  }
  return { x, y, walls };
}

/** The drive of the house shaped `s`: the one starting on its walls (within its reach of its middle, the nearest). */
export function driveOf(drives: PropSite['drives'], s: Shape): Drive | null {
  const reach = Math.max(...s.walls.map(w => Math.hypot(w.x - s.x, w.y - s.y))) + 0.5;
  let best: Drive | null = null, bestD = Infinity;
  for (const d of drives ?? []) { const dist = Math.hypot(d.ax - s.x, d.ay - s.y); if (dist <= reach && dist < bestD && toDrive(d, s.x, s.y) < reach) { best = d; bestD = dist; } }
  return best;
}

/** The way toward the nearest road from (x, y) (its distance field's slope downhill), or null where none is near. */
export function roadward(site: PropSite, x: number, y: number): { x: number; y: number } | null {
  if (site.roadAt(x, y) > 40) return null;
  const dx = site.roadAt(x - 2, y) - site.roadAt(x + 2, y), dy = site.roadAt(x, y - 2) - site.roadAt(x, y + 2), len = Math.hypot(dx, dy);
  return len < 1e-3 ? null : { x: dx / len, y: dy / len };
}

/** The first point from (x, y) along (dx, dy), each metre, where `ok` holds, within `most` m; else null. */
export function walkTo(site: PropSite, x: number, y: number, dx: number, dy: number, ok: (x: number, y: number) => boolean, most: number): { x: number; y: number } | null {
  void site;
  for (let d = 1; d <= most; d++) if (ok(x + dx * d, y + dy * d)) return { x: x + dx * d, y: y + dy * d };
  return null;
}
