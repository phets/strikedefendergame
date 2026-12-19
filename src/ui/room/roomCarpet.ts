/**
 * The operations room's carpet aged (in the strike video game; the AAA round, 2026-12-19, the owner: "The floor looks
 * pristine, like it was just installed"): each 0.575 m carpet tile of the floor mapped onto a cell of the carpet's atlas
 * (assets/room/tools/trim_sheet.py CARPET: plain, worn, heavily worn, a replacement dye lot, a lifted edge, a coffee
 * ring, cigarette burns, castor rings, chair-leg dents, a dark patch) by where it lies, and its vertex colour aged:
 *
 * - **The worn path** (`wearAt`): in from the doorway, round the map table, along the see-through map; its tiles worn
 *   or heavily worn cells, the pile lifted and greyed between them (vertex colour, smooth across tiles).
 * - **The marks where things happen** (`specials`): castor rings under the office chairs, dents under the shell chair,
 *   coffee rings and cigarette burns by the table, a dark patch by the bin, two replacement tiles, two lifted edges.
 * - **Grime:** darker along the walls' foot and darker still in the corners; each tile its own dye lot.
 *
 * The cell's turn is its checker parity, (column + row) odd, as the tile's on the floor: the checker runs on.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { opsLayout } from './opsLayout';

/** A carpet tile's side, m (assets/room/tools/gen_ops_room.py: a quarter bay; the floor's grid cells halve it). */
const TILE = 0.575;
/** The carpet's atlas on the trim sheet (trim_sheet.py CARPET): its columns and rows of tiles, and its content's v
 * range in three's UV (from the image's top, inside the row's 16 px padding). */
const ATLAS = { cols: 16, rows: 4, v0: 16 / 2048, v1: 528 / 2048 } as const;
/** A carpet cell's kind. */
type CarpetKind = 'plain' | 'worn' | 'heavy' | 'replaced' | 'lifted' | 'coffee' | 'burns' | 'castor' | 'dents' | 'patch';
/** The kinds of each parity's 32 cells, in order, raster from the atlas's foot row up (trim_sheet.py CARPET_KINDS). */
const CARPET_KINDS: readonly CarpetKind[] = [
  ...Array<CarpetKind>(12).fill('plain'), ...Array<CarpetKind>(3).fill('worn'), ...Array<CarpetKind>(3).fill('heavy'),
  ...(['replaced', 'lifted', 'coffee', 'burns', 'castor', 'dents', 'patch'] as const).flatMap(k => [k, k]),
];
/** The carpet's wear: the path's half width and the ring's distance out from the map table's edge, m; the most it
 * lifts each channel of the carpet's colour (worn pile: lighter, greyer); the wear past which a tile is worn, heavily
 * worn; the walls' dirty foot, its width (m) and darkening, the corners' (m, more darkening); a tile's dye lot (±). */
const WEAR = { half: 0.5, ring: 0.6, lift: [1.1, 0.55, 0.36], worn: 0.2, heavy: 0.5, wall: 0.35, wallDark: 0.25, corner: 0.7, cornerDark: 0.2, lot: 0.03 } as const;
/** The York map table's top round the map's middle once turned (assets/room/tools/gen_ops_room.py: its long side
 * north-south, the phone panel's end south), m: half its width (x), its north and south ends (z). */
const TABLE_TOP_AT = { hx: 1.12, north: -1.48, south: 2.03 } as const;

/** A point on the floor (x east, z south), m. */
interface FloorPoint { x: number; z: number }
/** The floor's rectangle, m. */
interface FloorRect { x0: number; x1: number; z0: number; z1: number }

/** The atlas's cells by parity and kind: [column, row from the foot]. */
const CELLS: Record<CarpetKind, [number, number][]>[] = [0, 1].map(p => {
  const out = {} as Record<CarpetKind, [number, number][]>, cells: [number, number][] = [];
  for (let k = 0; k < ATLAS.rows; k++) for (let i = 0; i < ATLAS.cols; i++) if ((i + k) % 2 === p) cells.push([i, k]);
  cells.forEach((c, n) => (out[CARPET_KINDS[n]!] ??= []).push(c));
  return out;
});

/** A small hash of tile (i, j), 0..1. */
const hash = (i: number, j: number, salt = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Distance from (x, z) to the segment a..b on the floor, m. */
function toSegment(x: number, z: number, a: FloorPoint, b: FloorPoint): number {
  const dx = b.x - a.x, dz = b.z - a.z, t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** The feet's wear at (x, z), 0..1: the path in from the doorway, the ring round the map table at `map`, the strip
 * along the see-through map, broken up a little (trodden pile, not a painted band). */
function wearAt(x: number, z: number, room: FloorRect, map: THREE.Vector3): number {
  const lay = opsLayout(), door = map.x + lay.doorway.along, boardX = room.x1 - lay.board.out - 0.6, boardZ = map.z + lay.board.along;
  const T = TABLE_TOP_AT, r = { x0: map.x - T.hx - WEAR.ring, x1: map.x + T.hx + WEAR.ring, z0: map.z + T.north - WEAR.ring, z1: map.z + T.south + WEAR.ring };
  const path: [FloorPoint, FloorPoint][] = [
    [{ x: door, z: room.z0 }, { x: door, z: room.z0 + 0.9 }], [{ x: door, z: room.z0 + 0.9 }, { x: r.x0, z: r.z0 }],
    [{ x: r.x1, z: boardZ }, { x: boardX, z: boardZ }], [{ x: boardX, z: boardZ - lay.board.w / 2 }, { x: boardX, z: boardZ + lay.board.w / 2 }],
    // (Round the table's south-east corner from the gallery's stair to the board's foot: the strip the gallery sees.)
    [{ x: r.x1, z: r.z1 }, { x: boardX + 0.5, z: r.z1 + 1.0 }], [{ x: r.x1, z: r.z1 }, { x: boardX, z: boardZ + lay.board.w / 2 }],
  ];
  // (The ring: the distance to the rectangle round the table, its corners rounded by the falloff.)
  const inside = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
  let d = (inside > 0 ? inside : Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1))) / 0.8;
  for (const [a, b] of path) d = Math.min(d, toSegment(x, z, a, b) / WEAR.half);
  const breakup = 0.8 + 0.2 * Math.sin(x * 2.6 + Math.sin(z * 1.6)) * Math.sin(z * 2.1 + 0.6);
  return (1 - THREE.MathUtils.smoothstep(d, 0, 1)) * breakup;
}

/** The tiles with a mark of their own (by "i,j" from the floor's corner), from where things stand round the map `map`;
 * most of the stains, burns and odd tiles in the strip the gallery's camera sees, east of the map table. */
function specials(room: FloorRect, map: THREE.Vector3): Map<string, CarpetKind> {
  const lay = opsLayout(), D = lay.dressing, at = (dx: number, dz: number) => ({ x: map.x + dx, z: map.z + dz });
  const marks: [FloorPoint, CarpetKind][] = [
    [at(lay.chairs.green.x, lay.chairs.green.z), 'castor'], [at(D.chair2.x, D.chair2.z), 'castor'],
    [at(lay.chairs.orange.x, lay.chairs.orange.z), 'dents'],
    [at(lay.desk.x + lay.bin.dx, lay.desk.z + lay.bin.dz), 'patch'],
    // (Most in the strip the gallery sees, between the map table's east side and the see-through map.)
    [at(1.55, 2.45), 'coffee'], [at(2.3, 2.0), 'coffee'], [at(-1.4, -0.3), 'coffee'],
    [at(1.5, 3.05), 'burns'], [at(2.1, 2.75), 'burns'], [at(0.7, 2.45), 'burns'],
    [at(2.65, 3.1), 'replaced'], [at(-2.6, 0.9), 'replaced'],
    [at(2.75, 2.4), 'lifted'], [{ x: map.x + lay.doorway.along + 0.6, z: room.z0 + 1.2 }, 'lifted'],
  ];
  return new Map(marks.map(([p, k]) => [`${Math.floor((p.x - room.x0) / TILE)},${Math.floor((p.z - room.z0) / TILE)}`, k]));
}

/** Tile (i, j)'s cell in the atlas: its mark, else its wear's kind, one of that kind's cells of its parity. */
function cellOf(i: number, j: number, wear: number, marked: Map<string, CarpetKind>): [number, number] {
  const kind = marked.get(`${i},${j}`) ?? (wear > WEAR.heavy ? 'heavy' : wear > WEAR.worn ? 'worn' : 'plain');
  const cells = CELLS[(i + j) % 2]![kind];
  return cells[Math.floor(hash(i, j) * cells.length)]!;
}

/** The grime at (x, z): darker toward the walls' foot, darker still in the corners (a factor, 1 clean). */
function grimeAt(x: number, z: number, room: FloorRect): number {
  const dx = Math.min(x - room.x0, room.x1 - x), dz = Math.min(z - room.z0, room.z1 - z);
  const wall = 1 - THREE.MathUtils.smoothstep(Math.min(dx, dz), 0, WEAR.wall);
  const corner = (1 - THREE.MathUtils.smoothstep(dx, 0, WEAR.corner)) * (1 - THREE.MathUtils.smoothstep(dz, 0, WEAR.corner));
  return (1 - WEAR.wallDark * wall) * (1 - WEAR.cornerDark * corner);
}

/** The floor's geometry `geo` (placed in the room `room`, the map's middle at `map`) aged: each triangle (inside one
 * tile: the file's grid halves a tile) mapped onto its tile's cell of the carpet's atlas, its vertex colour worn,
 * grimed and dyed. Returns a new geometry, indexed (as the shell's other pieces) one vertex a corner. */
export function agedCarpet(geo: THREE.BufferGeometry, room: FloorRect, map: THREE.Vector3): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined, marked = specials(room, map);
  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const i = Math.floor((cx - room.x0) / TILE), j = Math.floor((cz - room.z0) / TILE);
    const [ci, ck] = cellOf(i, j, wearAt((i + 0.5) * TILE + room.x0, (j + 0.5) * TILE + room.z0, room, map), marked);
    const lot = 1 + WEAR.lot * (2 * hash(i, j, 1) - 1);
    for (let v = t; v < t + 3; v++) {
      const x = pos.getX(v), z = pos.getZ(v), fx = THREE.MathUtils.clamp((x - room.x0) / TILE - i, 0, 1), fz = THREE.MathUtils.clamp((z - room.z0) / TILE - j, 0, 1);
      // (U east, V north as the file maps it; three's v runs down the image from the row's top.)
      uv.setXY(v, (ci + fx) / ATLAS.cols, ATLAS.v1 - ((ck + 1 - fz) / ATLAS.rows) * (ATLAS.v1 - ATLAS.v0));
      if (!col) continue;
      const w = wearAt(x, z, room, map), k = grimeAt(x, z, room) * lot;
      col.setXYZ(v, col.getX(v) * (1 + WEAR.lift[0] * w) * k, col.getY(v) * (1 + WEAR.lift[1] * w) * k, col.getZ(v) * (1 + WEAR.lift[2] * w) * k);
    }
  }
  g.setIndex(Array.from({ length: pos.count }, (_, n) => n));
  return g;
}
