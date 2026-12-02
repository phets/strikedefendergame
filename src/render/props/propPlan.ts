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
 * Every prop clear of the houses and the roads (the patch's distance fields). Pasture fences wait for the meadows that
 * hold livestock (no data says which); the border kit for the border's course.
 *
 * @module
 */

/** A prop placed: its kit, its piece (the kit's node), where (the area's frame, m) and its turn about the vertical
 * (three's rotation.y, rad). */
export interface PropPlace { kit: 'farm' | 'village'; piece: string; x: number; y: number; turn: number }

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
  const out: PropPlace[] = [], r = rng(seed), counts = new Map<string, number>();
  const put = (kit: PropPlace['kit'], piece: string, x: number, y: number, turn: number) => {
    const c = counts.get(piece) ?? 0;
    if (c >= MOST) return;
    counts.set(piece, c + 1);
    out.push({ kit, piece, x, y, turn });
  };
  fieldProps(site, r, put);
  const shapes = site.houses.map(h => shapeOf(h.ring));
  site.houses.forEach((h, k) => houseProps(site, h.isBarn, shapes[k]!, r, put));
  for (const v of villages(site.houses, shapes)) villageProps(site, v, r, put);
  return out;
}

/** What placing a prop takes. */
type Put = (kit: PropPlace['kit'], piece: string, x: number, y: number, turn: number) => void;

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

/** Whether a prop at (x, y) of half reach `half` m is clear of the houses by `house` m and the roads by `road` m. */
function isClear(site: PropSite, x: number, y: number, house: number, road: number): boolean {
  return site.houseAt(x, y) > house && site.roadAt(x, y) > road;
}

/** A house's own props: firewood on its sunny side; a barn's bale stacks and yard tractor; a house's cars on its street
 * side and a shed behind it. */
function houseProps(site: PropSite, isBarn: boolean, s: Shape, r: () => number, put: Put): void {
  // Firewood against the wall facing south most nearly (its outward normal's y the least), 0.7 m out.
  const south = s.walls.filter(w => w.len >= 3.5).sort((a, b) => a.ny - b.ny)[0];
  if (south && south.ny < -0.3 && r() < FARM.firewood) {
    const x = south.x + south.nx * 0.7, y = south.y + south.ny * 0.7;
    if (site.roadAt(x, y) > 1) put('farm', 'firewood', x, y, alongX(south.ux, south.uy));
  }
  const toRoad = roadward(site, s.x, s.y);
  if (isBarn) {
    // Bale stacks against its longest wall but the south one, a tractor in the yard before its longest wall.
    const walls = s.walls.filter(w => w !== south).sort((a, b) => b.len - a.len), long = walls[0];
    if (!long) return;
    const stacks = r() < FARM.stackTwo ? 2 : 1;
    for (let k = 0; k < stacks; k++) {
      const off = (k - (stacks - 1) / 2) * 4.2, x = long.x + long.nx * 0.65 + long.ux * off, y = long.y + long.ny * 0.65 + long.uy * off;
      if (site.roadAt(x, y) > 1.5) put('farm', 'bale_stack', x, y, alongX(long.ux, long.uy));
    }
    if (r() < FARM.yardTractor) for (const w of walls.slice(0, 2)) {
      const x = w.x + w.nx * 6, y = w.y + w.ny * 6;
      if (isClear(site, x, y, 3, 2)) { put('farm', 'tractor', x, y, alongZ(w.ux, w.uy) + (r() < 0.5 ? Math.PI : 0)); break; }
    }
    return;
  }
  if (!toRoad) return;
  // Cars on the street side: from the house toward the road, past its wall, parked along the road.
  if (r() < VILLAGE.cars) {
    const cars = r() < VILLAGE.carsTwo ? 2 : 1, model = ['car_trabant', 'car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 4)]!;
    const spot = walkTo(site, s.x, s.y, toRoad.x, toRoad.y, (x, y) => site.houseAt(x, y) > 1.6 && site.roadAt(x, y) < 2.5, 25);
    if (spot) for (let k = 0; k < cars; k++) {
      const x = spot.x - toRoad.y * 4.8 * k, y = spot.y + toRoad.x * 4.8 * k;
      if (isClear(site, x, y, 1.4, -0.5)) put('village', k ? ['car_trabant', 'car_wartburg', 'car_lada'][Math.floor(r() * 3)]! : model, x, y, alongZ(-toRoad.y, toRoad.x) + (r() < 0.5 ? Math.PI : 0));
    }
  }
  // A shed behind it: away from the road, in its garden, clear of the houses and the roads.
  if (r() < VILLAGE.sheds) {
    const spot = walkTo(site, s.x, s.y, -toRoad.x, -toRoad.y, (x, y) => site.houseAt(x, y) > 4, 30);
    if (spot && site.plotAt(spot.x, spot.y) > 0 && isClear(site, spot.x, spot.y, 3, 4)) put('village', 'shed_corrugated', spot.x, spot.y, alongX(-toRoad.y, toRoad.x));
  }
}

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
    const box = side(1, 12, 2.5);
    if (isClear(site, box.x, box.y, 1, 0.5)) put('village', 'phone_box', box.x, box.y, alongX(best.ux, best.uy));
    for (const s of [1, -1]) {
      const at = side(s, -40, 2.2);
      // (Its back to the houses, its open side to the road: facing each other across it.)
      if (isClear(site, at.x, at.y, 1.5, 0.3)) put('village', 'bus_shelter', at.x, at.y, alongX(best.ux, best.uy) + (s > 0 ? Math.PI : 0));
    }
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
          if (site.houseAt(hx, hy) > 1) put('village', 'sign_town', hx, hy, alongX(-uy, ux) + (r() - 0.5) * 0.1);
        }
        was = is;
      }
    }
  }
}
