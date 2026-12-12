/**
 * Still meshes of one material drawn together (in the strike video game; the late plateau, 2026-12-12): the fallen and
 * staged houses' ground covers (rubbleGround.ts) and heaps (collapseHeap.ts), each a draw of its own, were some 280 of
 * EAST QUARTER's draws five minutes in (and the heaps as many again in the shadow pass), the frame's median 25 ms on the
 * 3070, 21 with none of them drawn. Each mesh given here is copied into one mesh a cell of CELL m (in the collapses'
 * frame), its own values (`extra`: what its material read from the mesh) on each of its vertices, and hidden where it
 * was; taken away (a scrub back, a new battle), its cell is made again without it over the next frames.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A cell's side, m (as settledBatch.ts's). */
const CELL = 256;
/** The most vertices copied a frame (a Mk 84 levels a block: what lands together goes in over the next frames). */
const BUDGET = { vertices: 20_000 } as const;
/** A cell's first room, vertices and indices; it doubles as it fills. */
const FIRST_ROOM = 1 << 14;
/** A cell's most vertices (and three times as many indices): that full, its next meshes go to a new chunk, so a grown
 * cell is never copied whole in one frame (as settledBatch.ts: a cell doubled without end made frames of 100 to 280 ms). */
const CHUNK = 1 << 17;

/** A still batch's attributes: each name's size, position and normal first (moved into the batch's frame); the others
 * copied from the mesh's own geometry, or given by `extra` for the whole mesh. */
type StillAttrs = Record<string, number>;

/** One cell's mesh and what it holds. */
interface Cell { mesh: THREE.Mesh; arrays: Record<string, Float32Array>; index: Uint32Array; vertices: number; indices: number; box: THREE.Box3; held: Set<THREE.Mesh>; origin: THREE.Vector3 }

/** A batch of still meshes drawn in `material` with attributes `attrs` (position and normal, plus the material's own),
 * `extra(m)` the values a mesh gives every one of its vertices (those `attrs` its geometry lacks); its cells cast shadows
 * when `isShadowed`. Its group goes under the collapses' group (the frame its cells are in). */
export function createStillBatch(name: string, material: THREE.Material, attrs: StillAttrs, extra: (m: THREE.Mesh) => Record<string, ArrayLike<number>> = () => ({}), isShadowed = false) {
  const group = new THREE.Group(), cells = new Map<string, Cell>(), cellOf = new Map<THREE.Mesh, string>(), queued = new Set<THREE.Mesh>();
  group.name = name;

  /** A cell's mesh about `origin`, `room` vertices and `rooms` indices, hidden till it holds a mesh. */
  const make = (origin: THREE.Vector3, room = FIRST_ROOM, rooms = FIRST_ROOM * 3): Cell => {
    const geometry = new THREE.BufferGeometry(), arrays: Record<string, Float32Array> = {};
    for (const [k, size] of Object.entries(attrs)) { arrays[k] = new Float32Array(room * size); geometry.setAttribute(k, new THREE.BufferAttribute(arrays[k], size)); }
    const index = new Uint32Array(rooms);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    geometry.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name} cell`;
    mesh.position.copy(origin);
    mesh.visible = false;
    mesh.castShadow = isShadowed;
    mesh.receiveShadow = true;
    return { mesh, arrays, index, vertices: 0, indices: 0, box: new THREE.Box3(), held: new Set(), origin };
  };

  // Its material's pipelines built by the world's warm-up: a cell of one folded triangle, hidden (the warm-up shows what
  // is hidden while it builds). Never shown after.
  const warm = make(new THREE.Vector3(), 3, 3);
  warm.mesh.name = `${name} warm-up`;
  warm.mesh.geometry.setDrawRange(0, 3);
  group.add(warm.mesh);

  /** Each cell's chunk now filling. */
  const chunkOf = new Map<string, number>();
  /** Mesh `m` copied into its cell (made or grown as needed) and hidden. */
  const put = (m: THREE.Mesh): void => {
    const g = m.geometry, pos = g.getAttribute('position'), n = pos.count, idx = g.getIndex(), count = idx ? idx.count : n;
    m.updateWorldMatrix(true, false); group.updateWorldMatrix(true, false);
    const inGroup = new THREE.Matrix4().copy(group.matrixWorld).invert().multiply(m.matrixWorld);
    if (!g.boundingSphere) g.computeBoundingSphere();
    const middle = g.boundingSphere!.center.clone().applyMatrix4(inGroup), cx = Math.floor(middle.x / CELL), cz = Math.floor(middle.z / CELL), at0 = `${cx}:${cz}`;
    let k = chunkOf.get(at0) ?? 0, key = `${at0}:${k}`, cell = cells.get(key);
    if (cell && cell.vertices && (cell.vertices + n > CHUNK || cell.indices + count > CHUNK * 3)) { chunkOf.set(at0, ++k); key = `${at0}:${k}`; cell = undefined; }
    if (!cell) { cell = make(new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL)); cells.set(key, cell); group.add(cell.mesh); }
    cell = grow(key, cell, n, count);
    const toCell = new THREE.Matrix4().makeTranslation(-cell.origin.x, -cell.origin.y, -cell.origin.z).multiply(inGroup), turn = new THREE.Matrix3().getNormalMatrix(toCell), v = new THREE.Vector3();
    const at = cell.vertices, own = extra(m), nor = g.getAttribute('normal');
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toCell).toArray(cell.arrays.position!, 3 * (at + i));
      cell.box.expandByPoint(v);
      if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(turn).normalize().toArray(cell.arrays.normal!, 3 * (at + i));
    }
    for (const [k, size] of Object.entries(attrs)) {
      if (k === 'position' || k === 'normal') continue;
      const from = g.getAttribute(k), given = own[k], into = cell.arrays[k]!;
      for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) into[(at + i) * size + c] = from ? from.getComponent(i, c) : (given?.[c] ?? 0);
    }
    // (A mirrored mesh's triangles turned back, as settledBatch.ts does.)
    const flip = toCell.determinant() < 0, of = (j: number) => at + (idx ? idx.getX(j) : j);
    for (let j = 0; j < count; j += 3) { cell.index[cell.indices + j] = of(j); cell.index[cell.indices + j + 1] = of(flip ? j + 2 : j + 1); cell.index[cell.indices + j + 2] = of(flip ? j + 1 : j + 2); }
    for (const [k, size] of Object.entries(attrs)) { const a = cell.mesh.geometry.getAttribute(k) as THREE.BufferAttribute; a.addUpdateRange(at * size, n * size); a.needsUpdate = true; }
    const index = cell.mesh.geometry.getIndex()!; index.addUpdateRange(cell.indices, count); index.needsUpdate = true;
    cell.vertices += n; cell.indices += count;
    cell.mesh.geometry.setDrawRange(0, cell.indices);
    cell.box.getBoundingSphere(cell.mesh.geometry.boundingSphere!);
    cell.mesh.visible = true;
    cell.held.add(m); cellOf.set(m, key);
    m.visible = false;
  };

  /** Cell `key` with room for `vertices` and `indices` more: made again, bigger, its contents kept, when it has none. */
  const grow = (key: string, c: Cell, vertices: number, indices: number): Cell => {
    let room = c.arrays.position!.length / 3, rooms = c.index.length;
    if (c.vertices + vertices <= room && c.indices + indices <= rooms) return c;
    while (c.vertices + vertices > room) room *= 2;
    while (c.indices + indices > rooms) rooms *= 2;
    const bigger = make(c.origin, room, rooms);
    for (const [k, size] of Object.entries(attrs)) { bigger.arrays[k]!.set(c.arrays[k]!.subarray(0, c.vertices * size)); (bigger.mesh.geometry.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true; }
    bigger.index.set(c.index.subarray(0, c.indices));
    bigger.mesh.geometry.getIndex()!.needsUpdate = true;
    Object.assign(bigger, { vertices: c.vertices, indices: c.indices, held: c.held });
    bigger.box.copy(c.box); bigger.box.getBoundingSphere(bigger.mesh.geometry.boundingSphere!);
    bigger.mesh.geometry.setDrawRange(0, bigger.indices);
    bigger.mesh.visible = bigger.indices > 0;
    group.remove(c.mesh); c.mesh.geometry.dispose(); group.add(bigger.mesh);
    cells.set(key, bigger);
    return bigger;
  };

  /** Cell `key` emptied, what it still holds shown where it is and put first in line. */
  const remake = (key: string): void => {
    const c = cells.get(key);
    if (!c) return;
    const keep = [...c.held];
    for (const m of keep) { m.visible = true; cellOf.delete(m); }
    group.remove(c.mesh); c.mesh.geometry.dispose(); cells.delete(key);
    const rest = [...queued]; queued.clear();
    for (const m of [...keep, ...rest]) queued.add(m);
  };

  return {
    group,
    /** Still mesh `m` put in line to be copied in (update, under BUDGET), drawn on its own till then. */
    add(m: THREE.Mesh): void { if (!cellOf.has(m)) queued.add(m); },
    /** Whether `m` is drawn in a cell (not on its own). */
    holds: (m: THREE.Mesh): boolean => cellOf.has(m),
    /** The meshes of `meshes` taken away (shown where they are): their cells made again without them. */
    remove(meshes: Iterable<THREE.Mesh>): void {
      const again = new Set<string>();
      for (const m of meshes) {
        queued.delete(m);
        const key = cellOf.get(m);
        if (key === undefined) continue;
        cells.get(key)?.held.delete(m); cellOf.delete(m); m.visible = true;
        again.add(key);
      }
      for (const key of again) remake(key);
    },
    /** Each frame: meshes in line copied in, up to BUDGET's vertices (one at least). */
    update(): void {
      let spent = 0;
      for (const m of queued) {
        const n = m.geometry.getAttribute('position').count;
        if (spent && spent + n > BUDGET.vertices) break;
        queued.delete(m);
        // (Gone from the scene meanwhile: not copied.)
        if (!m.parent) continue;
        spent += n;
        put(m);
      }
    },
    /** Everything shown on its own again and the cells freed (a new battle, or the measures' switch). */
    reset(): void {
      for (const m of cellOf.keys()) m.visible = true;
      cellOf.clear(); queued.clear();
      for (const c of cells.values()) { group.remove(c.mesh); c.mesh.geometry.dispose(); }
      cells.clear(); chunkOf.clear();
    },
    /** How many meshes the cells hold, and how many cells there are (for the checks). */
    count: () => cellOf.size,
    cells: () => cells.size,
  };
}
