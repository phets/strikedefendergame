/**
 * Where the farm and village kits' props stand (in the strike video game; the lead, 2026-12-02: "place them at the
 * READMEs' real-world densities"): a pure, seeded plan from the patch's own data, the same every battle.
 *
 * - **Farm** (assets/props/farm/README.md): round bales in loose rows along the baler's path in every stubble field,
 *   8 to 15 a hectare; a tractor at work in about one field in five; firewood against nearly every house's and barn's
 *   sunny (south) side; one or two bale stacks and, at most farms, a tractor in each barn's yard.
 * - **Village** (assets/props/village/README.md): a car or two in front of or beside about one house in three, on its
 *   street side; a corrugated shed behind about one house in four; in each village (a cluster of a dozen houses or
 *   more) a telephone box near its middle on the through road, two bus shelters facing each other across it, and a
 *   place-name sign on each road where it leaves the village.
 *
 * Every prop's footprint (its half sizes along its own axes, a row of circles along its long side) clear of the houses,
 * the hedges, the roads and every prop placed before it; a car only on a yard plot or a parking strip beside the road
 * (the lead's review of #422: a car in a hedge, another across the kerb). Pasture fences wait for the meadows that hold
 * livestock (no data says which); the border kit for the border's course.
 *
 * @module
 */

import { toDrive, type Drive } from '../houses/drives';

/** A prop placed: its kit, its piece (the kit's node), where (the area's frame, m) and its turn about the vertical
 * (three's rotation.y, rad). */
export interface PropPlace { kit: 'farm' | 'village' | 'garden'; piece: string; x: number; y: number; turn: number }

/** What the plan reads of a patch: its houses (each its outline, x and y pairs, m, and whether it is a barn), its
 * fields (the cells' grid and its list: crop, rows' angle, ...), the distance to a road's edge and to the nearest house
 * (m; less than 0 inside), the garden's use at a place (plots.bin: 0 none, 1 lawn, 2 yard, 3 beds, 4 orchard), and
 * its roads (points and width, m). */
export interface PropSite {
  houses: readonly { index: number; ring: ArrayLike<number>; isBarn: boolean }[];
  fields: { x0: number; y0: number; step: number; n: number; cells: Uint8Array; list: readonly (readonly number[])[]; edgeUnit: number };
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
const CLEAR = { house: 0.3, wall: -0.35, hedge: 0.55, road: 0.3, prop: 0.2, strip: 3, drive: 1.4 } as const;

/** Prop `piece` at (x, y) turned `turn` as circles: along its long side, each the radius of its short half. */
export function circlesOf(piece: string, x: number, y: number, turn: number): { x: number; y: number; r: number }[] {
  const [hx, hz] = HALF[piece] ?? [0.5, 0.5], alongX = hx >= hz, long = Math.max(hx, hz), r = Math.min(hx, hz);
  // (Its own X in the area's frame (cos, sin of the turn), its own Z (sin, −cos).)
  const ux = alongX ? Math.cos(turn) : Math.sin(turn), uy = alongX ? Math.sin(turn) : -Math.cos(turn), n = Math.max(1, Math.ceil((long - r) / r) + 1), out = [];
  for (let k = 0; k < n; k++) { const t = n === 1 ? 0 : -(long - r) + ((2 * (long - r)) * k) / (n - 1); out.push({ x: x + ux * t, y: y + uy * t, r }); }
  return out;
}

/** The distance to the nearest hedge from (x, y), m, over a grid of its runs' segments. */
function hedgeField(runs: PropSite['hedges']): (x: number, y: number) => number {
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
const STUBBLE = 6, PLOUGHED = 7;
/** The densities and spacings (the READMEs'): bales a hectare, the baler's rows apart (m), a bale's clearance from its
 * field's edge (m); a field at work's share and its tractor's clearance; firewood's share; cars' and sheds' shares of
 * houses; a village's least houses and its houses' greatest gap (m). */
const FARM = { bales: [8, 15], rows: 22, edge: 5, atWork: 0.2, workEdge: 18, firewood: 0.85, stackTwo: 0.5, yardTractor: 0.8 } as const;
const VILLAGE = { cars: 0.34, carsTwo: 0.3, sheds: 0.25, least: 12, gap: 45, through: 5, reach: 180 } as const;
/** The most of any one piece (the bales of a big patch). */
const MOST = 2500;

/** A seeded random number source (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The turn that lays a piece's own +X along (dx, dy) (the area's frame). */
export const alongX = (dx: number, dy: number): number => Math.atan2(dy, dx);
/** The turn that lays a piece's own +Z along (dx, dy). */
export const alongZ = (dx: number, dy: number): number => Math.atan2(dx, -dy);

/** The props of `site`, seeded by `seed`. */
export function propPlan(site: PropSite, seed = 1985): PropPlace[] {
  const out: PropPlace[] = [], r = rng(seed), counts = new Map<string, number>(), hedgeAt = hedgeField(site.hedges);
  // (The drives by cells of 16 m: a prop other than a car keeps off them, so every car has its way out.)
  const driveCells = new Map<string, Drive[]>(), DC = 16;
  for (const d of site.drives ?? []) for (let i = Math.floor(Math.min(d.ax, d.bx) / DC) - 1; i <= Math.floor(Math.max(d.ax, d.bx) / DC) + 1; i++) for (let j = Math.floor(Math.min(d.ay, d.by) / DC) - 1; j <= Math.floor(Math.max(d.ay, d.by) / DC) + 1; j++) (driveCells.get(`${i},${j}`) ?? driveCells.set(`${i},${j}`, []).get(`${i},${j}`)!).push(d);
  const offDrives = (q: { x: number; y: number; r: number }) => (driveCells.get(`${Math.floor(q.x / DC)},${Math.floor(q.y / DC)}`) ?? []).every(d => toDrive(d, q.x, q.y) > q.r + CLEAR.drive);
  // (Every circle placed so far, in cells of 8 m, for the props' own overlaps.)
  const placed = new Map<string, { x: number; y: number; r: number }[]>(), CELL = 8;
  const isFree = (c: { x: number; y: number; r: number }) => {
    const i0 = Math.floor(c.x / CELL), j0 = Math.floor(c.y / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const o of placed.get(`${i},${j}`) ?? []) if (Math.hypot(o.x - c.x, o.y - c.y) < o.r + c.r + CLEAR.prop) return false;
    return true;
  };
  const put: Put = (kit, piece, x, y, turn, how = {}) => {
    const c = counts.get(piece) ?? 0;
    if (c >= MOST) return false;
    const circles = circlesOf(piece, x, y, turn), house = how.wall ? CLEAR.wall : CLEAR.house;
    if (!circles.every(q => site.houseAt(q.x, q.y) > q.r + house && hedgeAt(q.x, q.y) > q.r + CLEAR.hedge && site.roadAt(q.x, q.y) > q.r + CLEAR.road && isFree(q) && (how.car || offDrives(q)))) return false;
    // (A car only on a yard plot or a parking strip beside the road.)
    if (how.car && site.plotAt(x, y) !== 2 && site.roadAt(x, y) > CLEAR.strip) return false;
    for (const q of circles) { const key = `${Math.floor(q.x / CELL)},${Math.floor(q.y / CELL)}`; (placed.get(key) ?? placed.set(key, []).get(key)!).push(q); }
    counts.set(piece, c + 1);
    out.push({ kit, piece, x, y, turn });
    return true;
  };
  fieldProps(site, r, put);
  const shapes = site.houses.map(h => shapeOf(h.ring));
  site.houses.forEach((h, k) => houseProps(site, h.isBarn, shapes[k]!, r, put));
  site.houses.forEach((h, k) => { if (!h.isBarn) gardenProps(site, shapes[k]!, r, put); });
  for (const v of villages(site.houses, shapes)) villageProps(site, v, r, put);
  return out;
}

/** What placing a prop takes: whether it stands against a wall (its house's), whether it is a car; true when placed. */
type Put = (kit: PropPlace['kit'], piece: string, x: number, y: number, turn: number, how?: { wall?: boolean; car?: boolean }) => boolean;

/** A footprint's middle and its walls: each its middle, its direction along it and its outward normal, and length. */
interface Shape { x: number; y: number; walls: { x: number; y: number; ux: number; uy: number; nx: number; ny: number; len: number }[] }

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

/** The bales in each stubble field and a tractor at work in about one field in five. */
function fieldProps(site: PropSite, r: () => number, put: Put): void {
  const f = site.fields, n = f.n, idAt = (x: number, y: number) => {
    const i = Math.round((x - f.x0) / f.step), j = Math.round((y - f.y0) / f.step);
    if (i < 0 || j < 0 || i >= n || j >= n) return { id: 0, edge: 0 };
    const c = 4 * (j * n + i);
    return { id: f.cells[c]! + 256 * f.cells[c + 1]!, edge: f.cells[c + 2]! * f.edgeUnit };
  };
  // (Each field's cells' box and count.)
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; cells: number }>();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = 4 * (j * n + i), id = f.cells[c]! + 256 * f.cells[c + 1]!;
    if (!id) continue;
    const x = f.x0 + i * f.step, y = f.y0 + j * f.step, b = boxes.get(id);
    if (!b) boxes.set(id, { x0: x, y0: y, x1: x, y1: y, cells: 1 });
    else { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); b.cells++; }
  }
  for (const [id, b] of [...boxes].sort((p, q) => p[0] - q[0])) {
    const row = f.list[id - 1];
    if (!row) continue;
    const crop = row[0]!, angle = row[1] ?? 0, ux = Math.cos(angle), uy = Math.sin(angle), hectares = (b.cells * f.step * f.step) / 10000;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, reach = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + f.step;
    if (crop === STUBBLE) {
      // (Rows along the field's own rows, a bale every `along` m of them.)
      const density = FARM.bales[0] + (FARM.bales[1] - FARM.bales[0]) * r(), along = 10000 / (density * FARM.rows), shift = r() * FARM.rows;
      for (let s = -reach + shift; s <= reach; s += FARM.rows) for (let t = -reach + r() * along; t <= reach; t += along) {
        const x = cx + ux * t - uy * s + (r() - 0.5) * 3, y = cy + uy * t + ux * s + (r() - 0.5) * 3, at = idAt(x, y);
        if (at.id === id && at.edge > FARM.edge) put('farm', 'bale_round', x, y, alongX(ux, uy) + (r() - 0.5) * 0.6);
      }
    } else if (crop !== PLOUGHED && hectares > 1 && r() < FARM.atWork) {
      for (let tries = 0; tries < 20; tries++) {
        const x = cx + (r() - 0.5) * 2 * reach, y = cy + (r() - 0.5) * 2 * reach, at = idAt(x, y);
        if (at.id === id && at.edge > FARM.workEdge) { put('farm', 'tractor', x, y, alongZ(ux, uy) + (r() < 0.5 ? Math.PI : 0)); break; }
      }
    }
  }
}

/** A house's own props: firewood on its sunny side; a barn's bale stacks and yard tractor; a house's cars on its street
 * side and a shed behind it. */
function houseProps(site: PropSite, isBarn: boolean, s: Shape, r: () => number, put: Put): void {
  // Firewood against the wall facing south most nearly (its outward normal's y the least), 0.7 m out.
  const south = s.walls.filter(w => w.len >= 3.5).sort((a, b) => a.ny - b.ny)[0];
  if (south && south.ny < -0.3 && r() < FARM.firewood) {
    // (At the wall's middle, else slid along it either way, off the drive leaving it.)
    for (const along of [0, 3.4, -3.4, 2.6, -2.6]) {
      if (Math.abs(along) + 1.5 > south.len / 2 + 0.05) continue;
      const x = south.x + south.nx * 0.7 + south.ux * along, y = south.y + south.ny * 0.7 + south.uy * along;
      if (put('farm', 'firewood', x, y, alongX(south.ux, south.uy), { wall: true })) break;
    }
  }
  const toRoad = roadward(site, s.x, s.y);
  if (isBarn) {
    // Bale stacks against its longest wall but the south one, a tractor in the yard before its longest wall.
    const walls = s.walls.filter(w => w !== south).sort((a, b) => b.len - a.len), long = walls[0];
    if (!long) return;
    const stacks = r() < FARM.stackTwo ? 2 : 1;
    for (let k = 0; k < stacks; k++) {
      const off = (k - (stacks - 1) / 2) * 4.2, x = long.x + long.nx * 0.65 + long.ux * off, y = long.y + long.ny * 0.65 + long.uy * off;
      put('farm', 'bale_stack', x, y, alongX(long.ux, long.uy), { wall: true });
    }
    if (r() < FARM.yardTractor) for (const w of walls.slice(0, 2)) {
      const x = w.x + w.nx * 6, y = w.y + w.ny * 6;
      if (put('farm', 'tractor', x, y, alongZ(w.ux, w.uy) + (r() < 0.5 ? Math.PI : 0))) break;
    }
    return;
  }
  if (!toRoad) return;
  // Cars on the street side: from the house toward the road, past its wall, parked along the road.
  if (r() < VILLAGE.cars) {
    const cars = r() < VILLAGE.carsTwo ? 2 : 1, model = ['car_trabant', 'car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 4)]!;
    // (On the house's own drive, from just off its wall toward the road, nose to the house: its way out open.)
    const drive = driveOf(site.drives, s);
    if (drive) {
      const len = Math.hypot(drive.bx - drive.ax, drive.by - drive.ay), ux = (drive.bx - drive.ax) / (len || 1), uy = (drive.by - drive.ay) / (len || 1);
      let k = 0;
      for (let d = 2.6; k < cars && d <= len; d += 0.5) {
        const x = drive.ax + ux * d, y = drive.ay + uy * d;
        if (put('village', k ? ['car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 3)]! : model, x, y, alongZ(-ux, -uy), { car: true })) { k++; d += 4.5; }
      }
      // (A drive too short for one: on the strip at its mouth, along the road, off its edge and outside any hedge.)
      for (const side of [0, 4.8, -4.8]) {
        if (k >= cars) break;
        const x = drive.bx - ux * 1.3 - uy * side, y = drive.by - uy * 1.3 + ux * side;
        if (put('village', k ? ['car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 3)]! : model, x, y, alongZ(-uy, ux) + (r() < 0.5 ? Math.PI : 0), { car: true })) k++;
      }
    }
  }
  // A shed behind it: away from the road, in its garden, clear of the houses and the roads.
  if (r() < VILLAGE.sheds) {
    const spot = walkTo(site, s.x, s.y, -toRoad.x, -toRoad.y, (x, y) => site.houseAt(x, y) > 4, 30);
    if (spot && site.plotAt(spot.x, spot.y) > 0) put('village', 'shed_corrugated', spot.x, spot.y, alongX(-toRoad.y, toRoad.x));
  }
}

/** The drive of the house shaped `s`: the one starting on its walls (within its reach of its middle, the nearest). */
function driveOf(drives: PropSite['drives'], s: Shape): Drive | null {
  const reach = Math.max(...s.walls.map(w => Math.hypot(w.x - s.x, w.y - s.y))) + 0.5;
  let best: Drive | null = null, bestD = Infinity;
  for (const d of drives ?? []) { const dist = Math.hypot(d.ax - s.x, d.ay - s.y); if (dist <= reach && dist < bestD && toDrive(d, s.x, s.y) < reach) { best = d; bestD = dist; } }
  return best;
}

/** The garden kit round a house with a drive (the village study's A, 3D Models' rules, assets/props/garden/README.md):
 * - **the front:** a run across the drive's line GARDEN.front m in from the road's edge, 8-14 m long, open where the
 *   drive passes (cars get out) with a gate and a letterbox beside the opening: picket fence twice in three, wire once,
 *   a hornbeam hedge on about a third of the houses instead; the yellow postbox at about one house in five;
 * - **a side:** from one end of the front, a run back along the plot, 8-15 m (privet three times in ten);
 * - **the yard:** bins and a bicycle by the house's road side, tubs at the front, the washing line, hutch and compost
 *   behind, and one or two more, each turned at random.
 * Every piece goes through `put`, so it stays clear of the houses, hedges, roads, the drive and each other. */
function gardenProps(site: PropSite, s: Shape, r: () => number, put: Put): void {
  const drive = driveOf(site.drives, s);
  if (!drive) return;
  const len = Math.hypot(drive.bx - drive.ax, drive.by - drive.ay);
  if (len < GARDEN.front + 2) return;
  // (u toward the road along the drive, v across it.)
  const ux = (drive.bx - drive.ax) / len, uy = (drive.by - drive.ay) / len, vx = -uy, vy = ux;
  const fx = drive.bx - ux * GARDEN.front, fy = drive.by - uy * GARDEN.front;
  const hedge = r() < 0.33, piece = hedge ? 'hedge_hornbeam' : r() < 0.67 ? 'picket_fence' : 'wire_fence', seg = 2 * HALF[piece]![0];
  const half = (8 + r() * 6) / 2, gap = GARDEN.opening / 2;
  // (The front run's segments either side of the opening, each along v.)
  const sides: (1 | -1)[] = [1, -1];
  for (const side of sides) for (let d = gap + seg / 2; d + seg / 2 <= half; d += seg) put('garden', piece, fx + vx * d * side, fy + vy * d * side, alongX(vx, vy));
  // (The gate and the letterbox beside the opening, on the side the run's first segment stands.)
  const gx = fx + vx * (gap + 0.75), gy = fy + vy * (gap + 0.75);
  if (!hedge) put('garden', 'garden_gate', gx, gy, alongX(vx, vy));
  put('garden', r() < 0.2 ? 'postbox_wall' : 'mailbox_post', fx - vx * (gap + 0.4) + ux * 0.4, fy - vy * (gap + 0.4) + uy * 0.4, alongX(vx, vy) + Math.PI);
  // (A side run back from one end, toward the house.)
  const end = r() < 0.5 ? 1 : -1, ex = fx + vx * half * end, ey = fy + vy * half * end, sideLen = 8 + r() * 7;
  const sp = r() < 0.3 ? 'hedge_privet' : piece === 'hedge_hornbeam' ? 'picket_fence' : piece, ss = 2 * HALF[sp]![0];
  for (let d = ss / 2; d + ss / 2 <= sideLen; d += ss) put('garden', sp, ex - ux * d, ey - uy * d, alongX(ux, uy));
  // (The yard: each piece its spot, tried a few times.)
  const front = { x: drive.ax, y: drive.ay }, back = { x: s.x - (drive.ax - s.x), y: s.y - (drive.ay - s.y) };
  const yard: [string, { x: number; y: number }, number][] = [
    ['dustbins', front, 3], ['bicycle', front, 3], ['flower_tubs', { x: fx - ux * 2, y: fy - uy * 2 }, 3],
    ['washing_line', back, 6], ['rabbit_hutch', back, 5], ['compost_heap', back, 7],
  ];
  const more = ['wheelbarrow', 'garden_bench', 'hand_cart', 'rain_barrel'];
  for (let k = Math.floor(r() * 2) + 1; k > 0; k--) yard.push([more[Math.floor(r() * more.length)]!, r() < 0.5 ? front : back, 5]);
  for (const [name, at, spread] of yard) {
    if (r() < 0.25) continue;
    for (let t = 0; t < GARDEN.tries; t++) {
      const a = r() * Math.PI * 2, d = 1 + r() * spread;
      if (put('garden', name, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, r() * Math.PI * 2)) break;
    }
  }
}

/** The garden kit's numbers: the front run in from the road's edge, m; its opening for the drive, m; tries a yard piece. */
const GARDEN = { front: 1.8, opening: 3.4, tries: 6 } as const;

/** The way toward the nearest road from (x, y) (its distance field's slope downhill), or null where none is near. */
function roadward(site: PropSite, x: number, y: number): { x: number; y: number } | null {
  if (site.roadAt(x, y) > 40) return null;
  const dx = site.roadAt(x - 2, y) - site.roadAt(x + 2, y), dy = site.roadAt(x, y - 2) - site.roadAt(x, y + 2), len = Math.hypot(dx, dy);
  return len < 1e-3 ? null : { x: dx / len, y: dy / len };
}

/** The first point from (x, y) along (dx, dy), each metre, where `ok` holds, within `most` m; else null. */
function walkTo(site: PropSite, x: number, y: number, dx: number, dy: number, ok: (x: number, y: number) => boolean, most: number): { x: number; y: number } | null {
  void site;
  for (let d = 1; d <= most; d++) if (ok(x + dx * d, y + dy * d)) return { x: x + dx * d, y: y + dy * d };
  return null;
}

/** A village: its houses' middles and its middle. */
interface Village { middle: { x: number; y: number }; members: { x: number; y: number }[] }

/** The villages: the houses joined wherever two stand within VILLAGE.gap m, those of VILLAGE.least or more. */
export function villages(houses: readonly unknown[], shapes: readonly Shape[]): Village[] {
  const parent = shapes.map((_, k) => k), find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  const cell = VILLAGE.gap, grid = new Map<string, number[]>();
  shapes.forEach((s, k) => { const key = `${Math.floor(s.x / cell)},${Math.floor(s.y / cell)}`; (grid.get(key) ?? grid.set(key, []).get(key)!).push(k); });
  shapes.forEach((s, k) => {
    const i = Math.floor(s.x / cell), j = Math.floor(s.y / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(`${i + a},${j + b}`) ?? []) if (o > k && Math.hypot(shapes[o]!.x - s.x, shapes[o]!.y - s.y) < VILLAGE.gap) parent[find(o)] = find(k);
  });
  const groups = new Map<number, number[]>();
  shapes.forEach((_, k) => (groups.get(find(k)) ?? groups.set(find(k), []).get(find(k))!).push(k));
  void houses;
  return [...groups.values()].filter(g => g.length >= VILLAGE.least).map(g => {
    const members = g.map(k => ({ x: shapes[k]!.x, y: shapes[k]!.y }));
    return { members, middle: { x: members.reduce((a, m) => a + m.x, 0) / members.length, y: members.reduce((a, m) => a + m.y, 0) / members.length } };
  });
}

/** A village's telephone box and bus shelters on its through road near its middle, and its place-name signs where its
 * roads leave it. */
function villageProps(site: PropSite, v: Village, r: () => number, put: Put): void {
  // The through road: the widest road passing within VILLAGE.reach m of the middle, its nearest point.
  let best: { x: number; y: number; ux: number; uy: number; half: number; d: number } | null = null;
  for (const road of site.roads) {
    if ((road.width ?? 0) < VILLAGE.through) continue;
    for (let k = 1; k < road.pts.length; k++) {
      const [ax, ay] = road.pts[k - 1]!, [bx, by] = road.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-3) continue;
      const ux = (bx - ax) / len, uy = (by - ay) / len, t = Math.max(0, Math.min(len, (v.middle.x - ax) * ux + (v.middle.y - ay) * uy));
      const x = ax + ux * t, y = ay + uy * t, d = Math.hypot(x - v.middle.x, y - v.middle.y);
      if (d < VILLAGE.reach && (!best || d < best.d)) best = { x, y, ux, uy, half: (road.width ?? 6) / 2, d };
    }
  }
  if (best) {
    const side = (s: number, along: number, out: number) => ({ x: best!.x + best!.ux * along - best!.uy * s * (best!.half + out), y: best!.y + best!.uy * along + best!.ux * s * (best!.half + out) });
    // (Each at the first clear spot of a few along the road and off its edge.)
    const ALONG = [12, 20, 30, -12, -20, 45], OUT = [2.5, 1.6, 3.5];
    tryAt: for (const along of ALONG) for (const s of [1, -1]) for (const out of OUT) { const box = side(s, along, out); if (put('village', 'phone_box', box.x, box.y, alongX(best.ux, best.uy))) break tryAt; }
    // (Its back to the houses, its open side to the road: facing each other across it.)
    for (const s of [1, -1]) shelter: for (const along of [-40, -50, -60, -30]) for (const out of [2.2, 1.6, 3.2]) { const at = side(s, along, out); if (put('village', 'bus_shelter', at.x, at.y, alongX(best.ux, best.uy) + (s > 0 ? Math.PI : 0))) break shelter; }
  }
  // Place-name signs: along each road, where it passes from within 60 m of a house of the village to beyond it.
  const near = (x: number, y: number) => v.members.some(m => Math.hypot(m.x - x, m.y - y) < 60);
  for (const road of site.roads) {
    if ((road.width ?? 0) < 4) continue;
    let was: boolean | null = null;
    for (let k = 1; k < road.pts.length; k++) {
      const [ax, ay] = road.pts[k - 1]!, [bx, by] = road.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += 10) {
        const x = ax + ((bx - ax) * t) / len, y = ay + ((by - ay) * t) / len, is = near(x, y);
        if (was !== null && is !== was) {
          // (On the right of the way out, facing the traffic coming in.)
          const ux = (bx - ax) / len, uy = (by - ay) / len, out = is ? -1 : 1, hx = x - uy * out * ((road.width ?? 6) / 2 + 2), hy = y + ux * out * ((road.width ?? 6) / 2 + 2);
          put('village', 'sign_town', hx, hy, alongX(-uy, ux) + (r() - 0.5) * 0.1);
        }
        was = is;
      }
    }
  }
}
