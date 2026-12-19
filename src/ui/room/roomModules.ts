/**
 * The operations room's modules laid out (in the strike video game; the ops-room main screen, `?room=ops`, P4): 3D
 * Models' shell pieces (packed/room/ops-room.glb, assets/room/README.md) placed by a layout the room's code gives (its
 * walls' runs, its floor's rectangle), then merged into one mesh a material, so the whole shell is two draws however
 * many pieces it takes.
 *
 * - **A wall run** goes from `a` to `b` on the floor with the room on its left as one walks it (the wall's face looks
 *   there): `wall_bay` pieces a bay apart from `a` (the last one running on past `b`, behind the next wall), and, where it
 *   has bays, the cream steel `bay` pieces that fit whole, closed by a `bay_post`.
 * - **The floor and the ceiling:** `floor_tile` and `ceiling_tile` squares over the rectangle, the ceiling MODULE.ceil
 *   over the floor.
 * - **The map table** stands alone at the map's middle (its file's origin), on its own material.
 * - **The lightmap's UV (uv1):** each placed piece gets a cell of its own in a square grid over 0..1 (P6's bake).
 * - **The carpet's worn path** (the AAA round, 2026-12-19): the floor's vertex colour (its pieces a grid, the file's
 *   COLOR_0) lifted and greyed where feet go (`floorWear`): in from the doorway, round the map table, along the
 *   see-through map; a little darker along the walls' foot.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { opsLayout } from './opsLayout';

/** The file's modules' measures, m (assets/room/tools/gen_ops_room.py MODULE): a bay's width, the ceiling's height. */
export const MODULE = { bay: 2.3, ceil: 5.6 } as const;

/** The map table's well bed's holder's name. */
const BED = 'ops room map table bed';
/** The table's top under the relief's lowest ground, m (the gap), and its depths under the map's level, m: at least
 * and at most (the York table, the owner's of 2026-12-18: its whole top, legs and frame the bed, set so the relief
 * stands on it: assets/room/tools/gen_ops_room.py). */
const BED_DROP = { gap: 0.004, least: 0.15, most: 0.6 } as const;

/** The table's top as the room is built (its depth under the map's level: the bed's least), and the names' start of the
 * kept props lying on it (opsRoom.ts propSpots: the phone and the papers on its phone panel), which bedUnder carries
 * up and down with it. */
export const TABLE_TOP = { drop: BED_DROP.least, carried: 'ops room on the table: ' } as const;

/** The map table's well bed in `room` set just under world height `footY` (the relief's lowest ground), so no low ground
 * is covered; held between the rim's foot and the tub's bottom. */
export function bedUnder(room: THREE.Object3D, footY: number): void {
  const bed = room.getObjectByName(BED), holder = bed?.parent;
  if (!bed || !holder) return;
  holder.updateWorldMatrix(true, false);
  const mapY = new THREE.Vector3().setFromMatrixPosition(holder.matrixWorld).y;
  bed.position.y = THREE.MathUtils.clamp(footY - BED_DROP.gap - mapY, -BED_DROP.most, -BED_DROP.least);
  // (What lies on the table's top, built on it at its least drop, carried with it.)
  // (Its height as built kept once: a kept mesh's is 0, its geometry in the room's frame; a placed node tree's its own.)
  room.traverse(o => { if (o.name.startsWith(TABLE_TOP.carried)) o.position.y = (o.userData.builtY ??= o.position.y) + bed.position.y + TABLE_TOP.drop; });
}

/** A point on the floor (x east, z south), m. */
interface FloorPoint { x: number; z: number }
/** A wall run, the room on its left from `a` to `b`, with the cream steel bays standing along it or not. */
interface WallRun { a: FloorPoint; b: FloorPoint; bays: boolean }
/** The room's layout: the floor's level (y), its rectangle, its walls' runs. */
export interface RoomLayout { floor: number; x0: number; x1: number; z0: number; z1: number; walls: readonly WallRun[] }

/** One piece placed: its module's name, its mesh and its matrix in the room. */
interface Piece { name: string; mesh: THREE.Mesh; at: THREE.Matrix4 }

/** The pieces of `layout` from the file's modules `file` (by node name). */
function piecesOf(file: THREE.Object3D, layout: RoomLayout): Piece[] {
  const mesh = (name: string) => { const o = file.getObjectByName(name); let m: THREE.Mesh | undefined; o?.traverse(q => { if (!m && (q as THREE.Mesh).isMesh) m = q as THREE.Mesh; }); return m; };
  const out: Piece[] = [], B = MODULE.bay, yaw = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const put = (name: string, x: number, y: number, z: number, turn = 0) => {
    const m = mesh(name);
    if (m) out.push({ name, mesh: m, at: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), yaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), one) });
  };
  for (let x = layout.x0; x < layout.x1; x += B) for (let z = layout.z0; z < layout.z1; z += B) {
    put('floor_tile', x, layout.floor, z);
    put('ceiling_tile', x, layout.floor + MODULE.ceil, z);
  }
  for (const w of layout.walls) {
    // (Its pieces' x along the run: the turn that takes +X to the run's way, whose +Z is then the room's side.)
    const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, len = Math.hypot(dx, dz), turn = Math.atan2(-dz, dx), ux = dx / len, uz = dz / len;
    for (let k = 0; k * B < len; k++) put('wall_bay', w.a.x + ux * k * B, layout.floor, w.a.z + uz * k * B, turn);
    if (!w.bays) continue;
    const whole = Math.floor(len / B);
    for (let k = 0; k < whole; k++) put('bay', w.a.x + ux * k * B, layout.floor, w.a.z + uz * k * B, turn);
    put('bay_post', w.a.x + ux * whole * B, layout.floor, w.a.z + uz * whole * B, turn);
  }
  return out;
}

/** `g` with every attribute as plain floats (meshopt's quantized ones read through their normalisation). */
export function floats(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  if (g.index) out.setIndex(Array.from(g.index.array));
  return out;
}

/** The carpet's wear: the path's half width and the ring's distance out from the map table's edge, m; the most it
 * lifts each channel of the carpet's colour (worn pile: lighter, greyer); the walls' dirty foot, its width (m) and
 * darkening; the breakup's size, m. */
const WEAR = { half: 0.45, ring: 0.6, lift: [0.45, 0.2, 0.12], wall: 0.3, wallDark: 0.14, patch: 0.8 } as const;
/** The York map table's top round the map's middle once turned (assets/room/tools/gen_ops_room.py: its long side
 * north-south, the phone panel's end south), m: half its width (x), its north and south ends (z). */
const TABLE_TOP_AT = { hx: 1.12, north: -1.48, south: 2.03 } as const;

/** Distance from (x, z) to the segment a..b on the floor, m. */
function toSegment(x: number, z: number, a: FloorPoint, b: FloorPoint): number {
  const dx = b.x - a.x, dz = b.z - a.z, t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** The floor's vertex colours in geometry `geo` (placed in the room) worn by feet: the path in from the doorway, the
 * ring round the map table at `map`, the strip along the see-through map; darker at the walls' foot. */
function floorWear(geo: THREE.BufferGeometry, layout: RoomLayout, map: THREE.Vector3): void {
  const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined, pos = geo.getAttribute('position');
  if (!col) return;
  const lay = opsLayout(), door = map.x + lay.doorway.along, boardX = layout.x1 - lay.board.out - 0.6, boardZ = map.z + lay.board.along;
  const T = TABLE_TOP_AT, ring = { x0: map.x - T.hx - WEAR.ring, x1: map.x + T.hx + WEAR.ring, z0: map.z + T.north - WEAR.ring, z1: map.z + T.south + WEAR.ring };
  const path: [FloorPoint, FloorPoint][] = [
    [{ x: door, z: layout.z0 }, { x: door, z: layout.z0 + 0.9 }],
    [{ x: door, z: layout.z0 + 0.9 }, { x: ring.x0, z: ring.z0 }],
    [{ x: ring.x1, z: boardZ }, { x: boardX, z: boardZ }],
    [{ x: boardX, z: boardZ - lay.board.w / 2 }, { x: boardX, z: boardZ + lay.board.w / 2 }],
  ];
  for (let i = 0; i < col.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // (The ring: the distance to the rectangle round the table, its corners rounded by the falloff.)
    const rx = Math.max(ring.x0 - x, 0, x - ring.x1), rz = Math.max(ring.z0 - z, 0, z - ring.z1);
    const inside = Math.min(x - ring.x0, ring.x1 - x, z - ring.z0, ring.z1 - z);
    const dRing = inside > 0 ? inside : Math.hypot(rx, rz);
    let d = dRing / 0.8;
    for (const [a, b] of path) d = Math.min(d, toSegment(x, z, a, b) / WEAR.half);
    // (Broken up a little, so it reads as trodden pile, not a painted band.)
    const patch = 0.75 + 0.25 * Math.sin(x / WEAR.patch * 2.1 + Math.sin(z / WEAR.patch * 1.3)) * Math.sin(z / WEAR.patch * 1.7 + 0.6);
    const w = (1 - THREE.MathUtils.smoothstep(d, 0, 1)) * patch;
    const edge = Math.min(x - layout.x0, layout.x1 - x, z - layout.z0, layout.z1 - z);
    const dirt = 1 - WEAR.wallDark * (1 - THREE.MathUtils.smoothstep(edge, 0, WEAR.wall));
    col.setXYZ(i, col.getX(i) * (1 + WEAR.lift[0] * w) * dirt, col.getY(i) * (1 + WEAR.lift[1] * w) * dirt, col.getZ(i) * (1 + WEAR.lift[2] * w) * dirt);
  }
}

/** The room of `layout` built from the file `file`: the shell's pieces merged into one mesh, the map table at
 * `map` (its file's origin there). */
export function roomOf(file: THREE.Object3D, layout: RoomLayout, map: THREE.Vector3): THREE.Group {
  const g = new THREE.Group(), pieces = piecesOf(file, layout), side = Math.ceil(Math.sqrt(pieces.length)) || 1;
  file.updateMatrixWorld(true);
  const parts = pieces.map((p, k) => {
    const geo = floats(p.mesh.geometry).applyMatrix4(p.at.clone().multiply(p.mesh.matrixWorld));
    // (Its lightmap's UV moved into its own cell of the grid.)
    const uv1 = geo.getAttribute('uv1') as THREE.BufferAttribute | undefined, cx = (k % side) / side, cy = Math.floor(k / side) / side;
    if (uv1) for (let i = 0; i < uv1.count; i++) uv1.setXY(i, cx + uv1.getX(i) / side, cy + uv1.getY(i) / side);
    if (p.name === 'floor_tile') floorWear(geo, layout, map);
    return geo;
  });
  const material = pieces[0]?.mesh.material as THREE.Material | undefined, merged = parts.length ? mergeGeometries(parts) : null;
  if (merged && material) {
    const shell = new THREE.Mesh(merged, material);
    shell.name = 'ops room shell'; shell.castShadow = shell.receiveShadow = true;
    g.add(shell);
  }
  const table = file.getObjectByName('map_table');
  if (table) {
    // (Held at the map: the node's own transform is kept, meshopt's dequantisation in it.)
    const holder = new THREE.Group(), t = table.clone(true), bed = file.getObjectByName('map_table_bed')?.clone(true);
    holder.name = 'ops room map table'; holder.position.copy(map); holder.add(t);
    // (The well's bed in a holder of its own, its top at the holder's origin: bedUnder moves it.)
    if (bed) { const b = new THREE.Group(); b.name = BED; b.position.y = -BED_DROP.least; b.add(bed); holder.add(b); }
    holder.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
    g.add(holder);
  }
  return g;
}
