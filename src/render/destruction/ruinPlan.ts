/**
 * Where a fallen landmark's ruin lies (in the strike video game; pure, no three): the rubble kit's pieces (3D Models'
 * collapse bake: three rubble shapes, a roof tile, two wall pieces, a rafter) scattered over the footprint, heaped
 * toward its middle; jagged wall stubs left standing at its corners; and, for a church, its tower's broken base. The
 * lead (2026-12-01): "the mound reads as a smooth flat grey disc, like a concrete pad, not a ruin".
 *
 * @module
 */

/** An outline: [x, y] points, m, the area's frame. */
export type Ring = readonly (readonly [number, number])[];

/** The kit's pieces, in the order of its file's meshes (assets/destruction/rubble-kit). */
export const KIT = ['rubble_0', 'rubble_1', 'rubble_2', 'tile', 'wall_0', 'wall_1', 'beam'] as const;
/** A kit piece's kind (its index in KIT). */
export type KitKind = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** How many pieces a m² of footprint, the fewest and the most; each kind's share (KIT's order); each kind's size, from
 * and to (its scale on the kit's); a piece's share sunk in the heap. */
const SCATTER = { perM2: 1.8, least: 200, most: 1100, share: [0.25, 0.25, 0.24, 0.1, 0.08, 0.06, 0.02], scale: [[1.6, 4.6], [1.6, 4.6], [1.6, 4.6], [0.8, 1.3], [1.2, 2.6], [1, 2], [0.5, 1]], sunk: 0.45, lying: 0.5 } as const;
/** The corner stubs: the sharpest corners kept, the least turn (rad); their length along each wall (m, at most a share
 * of the wall), their height (m) and thickness (m). */
const STUB = { corners: 6, turn: 0.8, length: [1.5, 4], wallShare: 0.4, height: [1, 3], thick: 0.7 } as const;
/** The tower's base: its walls' thickness, their height (m), and the lowest share of a wall broken down. */
const TOWER = { thick: 1.1, height: [4, 8], broken: 0.3, falloff: 0.35 } as const;

/** One scattered piece: its kind, its place (m; z over the ground), its size, its turn (three's Euler, rad), and its
 * soot (1 clean, lower darker) and a seed for its colour's pick. */
export interface RuinPiece { kind: KitKind; x: number; y: number; z: number; scale: number; rx: number; ry: number; rz: number; soot: number; pick: number }
/** A broken wall left standing: its foot's ends (m) and its blocks' heights (m) along it, each STUB_STEP m long, and its
 * thickness. */
export interface Stub { ax: number; ay: number; bx: number; by: number; heights: number[]; thick: number; soot: number; pick: number }
/** Each standing block of a broken wall, m. */
export const STUB_STEP = 0.6;

/** A seeded number in 0 … 1. */
export const hash = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Whether (x, y) lies in `ring`. */
export function isInside(ring: Ring, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** (x, y)'s distance in from `ring`'s outline, m (0 outside). */
export function inwardOf(ring: Ring, x: number, y: number): number {
  if (!isInside(ring, x, y)) return 0;
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j]!, [bx, by] = ring[i]!, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
}

/** `ring`'s area, m², and its deepest point's distance in, m (on a 1 m grid). */
function measure(ring: Ring): { area: number; deepest: number; x0: number; y0: number; x1: number; y1: number } {
  let a = 0, deepest = 1e-6;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) deepest = Math.max(deepest, inwardOf(ring, x, y));
  return { area: Math.abs(a / 2), deepest, x0, y0, x1, y1 };
}

/** The heap's height at (x, y), m over the ground: `height` at the deepest point, rounded toward the outline. */
export function heapAt(ring: Ring, deepest: number, height: number, x: number, y: number): number {
  return height * Math.sqrt(inwardOf(ring, x, y) / deepest);
}

/** The kind of the `k`-th piece, by SCATTER.share. */
function kindOf(u: number): KitKind {
  let sum = 0;
  for (let k = 0; k < SCATTER.share.length; k++) { sum += SCATTER.share[k]!; if (u < sum) return k as KitKind; }
  return 0;
}

/** The pieces over `ring`, heaped `height` m at the middle, seeded by `seed`, at most `most`: denser toward the middle, the larger
 * there, the darker with soot there. */
export function ruinPieces(ring: Ring, height: number, seed: number, most: number = SCATTER.most): RuinPiece[] {
  const m = measure(ring), n = Math.round(Math.min(most, SCATTER.most, Math.max(Math.min(SCATTER.least, most), m.area * SCATTER.perM2))), out: RuinPiece[] = [];
  for (let tries = 0, k = 0; out.length < n && tries < n * 40; tries++) {
    const x = m.x0 + (m.x1 - m.x0) * hash(tries + seed, 1.7), y = m.y0 + (m.y1 - m.y0) * hash(tries + seed, 5.3), u = inwardOf(ring, x, y) / m.deepest;
    // (Heaped: a place near the outline kept less often than one in the middle.)
    if (u <= 0 || hash(tries, seed + 9.1) > 0.3 + 0.7 * u) continue;
    const kind = kindOf(hash(k, seed + 3.3)), [lo, hi] = SCATTER.scale[kind]!, r = hash(k, seed + 4.4), scale = lo + (hi - lo) * r * (0.6 + 0.4 * u);
    const lying = kind >= 3, tilt = lying ? SCATTER.lying : Math.PI;
    out.push({ kind, x, y, z: heapAt(ring, m.deepest, height, x, y) - SCATTER.sunk * scale * 0.5, scale, rx: (hash(k, seed + 6.6) - 0.5) * tilt, ry: hash(k, seed + 7.7) * Math.PI * 2, rz: (hash(k, seed + 8.8) - 0.5) * tilt, soot: 0.95 - 0.55 * u * hash(k, seed + 2.2), pick: hash(k, seed + 1.1) });
    k++;
  }
  return out;
}

/** The broken wall from (ax, ay) to (bx, by): its blocks highest at its start, ragged, falling by `falloff` of its
 * height toward its end. */
function brokenWall(ax: number, ay: number, bx: number, by: number, high: number, thick: number, seed: number, falloff = 0.75): Stub {
  const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / STUB_STEP)), heights: number[] = [];
  // (Ragged, not stepped: a walk that wanders a little block to block, now and then broken down by a fallen piece.)
  let walk = 1;
  for (let k = 0; k < steps; k++) {
    walk = Math.min(1, Math.max(0.55, walk + (hash(k, seed) - 0.5) * 0.25));
    const broken = hash(k, seed + 5) < 0.12 ? 0.55 : 1;
    heights.push(Math.max(0.3, high * (1 - (falloff * k) / steps) * walk * broken));
  }
  return { ax, ay, bx, by, heights, thick, soot: 0.55 + 0.4 * hash(seed, 3), pick: hash(seed, 7) };
}

/** The stubs at `ring`'s sharpest corners: from each, a broken wall along both its walls, inside the outline. */
export function cornerStubs(ring: Ring, seed: number): Stub[] {
  const n = ring.length, corners: { k: number; turn: number }[] = [];
  for (let k = 0; k < n; k++) {
    const [px, py] = ring[(k + n - 1) % n]!, [x, y] = ring[k]!, [qx, qy] = ring[(k + 1) % n]!;
    const turn = Math.abs(Math.atan2((x - px) * (qy - y) - (y - py) * (qx - x), (x - px) * (qx - x) + (y - py) * (qy - y)));
    if (turn >= STUB.turn) corners.push({ k, turn });
  }
  const out: Stub[] = [];
  for (const { k } of corners.sort((a, b) => b.turn - a.turn).slice(0, STUB.corners)) {
    const [x, y] = ring[k]!, high = STUB.height[0] + (STUB.height[1] - STUB.height[0]) * hash(k, seed);
    for (const other of [ring[(k + n - 1) % n]!, ring[(k + 1) % n]!]) {
      const dx = other[0] - x, dy = other[1] - y, d = Math.hypot(dx, dy) || 1, len = Math.min(d * STUB.wallShare, STUB.length[0] + (STUB.length[1] - STUB.length[0]) * hash(k + other[0], seed));
      // (Set in by half its thickness, so it stands on the footprint, not beside it.)
      const ix = (-dy / d) * STUB.thick * 0.5, iy = (dx / d) * STUB.thick * 0.5, side = isInside(ring, x + dx * 0.5 / d + ix, y + dy * 0.5 / d + iy) ? 1 : -1;
      out.push(brokenWall(x + ix * side, y + iy * side, x + (dx / d) * len + ix * side, y + (dy / d) * len + iy * side, high, STUB.thick, seed + k * 7 + other[1]));
    }
  }
  return out;
}

/** A tower's broken base: a square of `side` m round (cx, cy), turned `turn` rad, its four walls standing TOWER.height
 * m, ragged along their tops, one of them broken low. */
export function towerBase(cx: number, cy: number, side: number, turn: number, seed: number): Stub[] {
  const h = side / 2 - TOWER.thick / 2, c = Math.cos(turn), s = Math.sin(turn), at = (u: number, v: number): [number, number] => [cx + u * c - v * s, cy + u * s + v * c];
  const corners = [at(-h, -h), at(h, -h), at(h, h), at(-h, h)], low = Math.floor(hash(seed, 11) * 4);
  return corners.map((p, k) => {
    const q = corners[(k + 1) % 4]!, high = (TOWER.height[0] + (TOWER.height[1] - TOWER.height[0]) * hash(k, seed)) * (k === low ? TOWER.broken + 0.2 * hash(seed, k) : 1);
    return brokenWall(p[0], p[1], q[0], q[1], high, TOWER.thick, seed + 31 * k, TOWER.falloff);
  });
}
