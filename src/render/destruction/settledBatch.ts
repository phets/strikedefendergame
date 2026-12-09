/**
 * The fallen houses' settled piles drawn together (in the strike video game; C2 of the graphics plan, cut 2: in GEISA
 * NIGHTFALL's battle view after 30 strikes the collapses drew 249 draws, two or three a fallen house). Once a piece's
 * fall is over (settle.ts), its still meshes are copied into one mesh a face's material for every house (house faces,
 * cut faces, insides), and hidden where they were. Each vertex carries its house's paint (the painter's values, as the
 * painter reads them from a mesh: collapsePaint.ts PaintNodes) and its slot, whose texel holds its house's ember heat
 * (it dies out as the painter's did) and whether it still stands: a pile taken away (a scrub back, a new battle) has its
 * slot dead, its vertices folded to a point, until the batch is made again without it. The same shaders as the
 * piles' own (paintedMaterial, charredCore, charredInside), so the look is theirs.
 *
 * What is not settled (a piece still falling, a staged house standing in its stages) is drawn as before.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, int, ivec2, positionLocal, textureLoad, vec3 } from 'three/tsl';
import type { TrimTextures } from '../houses/houseMaterial';
import { charredCore, charredInside, paintedMaterial, type PaintData, type PaintNodes } from './collapsePaint';

/** The slot texture's width (texels a row) and rows: the most pile paints at once. */
const SLOTS = { across: 256, rows: 16 } as const;
/** The batch's first room, vertices and indices; it doubles as it fills. */
const FIRST_ROOM = 1 << 15;
/** The share of a batch's vertices dead (piles taken away) past which it is made again. */
const COMPACT_DEAD = 0.5;

/** A pile's paint when it has none (the painter's own: its bands none, its tints white, so its faces as baked). */
const UNPAINTED: PaintData = { wallA: new THREE.Vector2(-1, -1), wallB: new THREE.Vector2(-1, -1), roof: new THREE.Vector2(-1, -1), toWall: new THREE.Vector2(-1, -1), toRoof: new THREE.Vector2(-1, -1),
  wallTint: new THREE.Vector3(1, 1, 1), roofTint: new THREE.Vector3(1, 1, 1), middle: new THREE.Vector3(), reach: 1, heat: 0 };

/** The faces a pile's meshes are on. */
export type Face = 'house' | 'core' | 'inside';

/** The attributes a batch keeps a vertex, and their sizes: the pile's own and its paint's. */
const ATTRS = { position: 3, normal: 3, uv: 2, slot: 1, bandsA: 4, bandsB: 4, bandsC: 4, wallTint: 3, roofTint: 3, middle: 3 } as const;
type AttrName = keyof typeof ATTRS;

/** A mesh copied in: its batch, its slot, its run of vertices and indices. */
interface Entry { face: Face; slot: number; v0: number; vn: number; i0: number; in: number; source: THREE.Mesh }

/** One face's batch: its mesh and its geometry's arrays, how full, its entries. */
interface Batch { mesh: THREE.Mesh; arrays: Record<AttrName, Float32Array>; index: Uint32Array; vertices: number; indices: number; dead: number; entries: Entry[] }

/** Whether the settled piles are drawn together (the measures' switch, `__strike.setPileBatch`; never play). */
let isBatching = true;
/** The measures' switch: `false` draws each settled pile on its own again, as before; `true` together again (the
 * pictures of both from one paused page, tools/pileShots.mjs). */
export function setPileBatch(on: boolean): void { isBatching = on; }
/** Whether the settled piles are drawn together now. */
export function isPileBatching(): boolean { return isBatching; }

/** The settled piles' batches, over trim sheet `t` (the house faces' look). */
/** (`isShadowed`: whether its meshes cast shadows, as the piles' own: collapseBakes.ts.) */
export function createSettledBatch(t: TrimTextures, isShadowed = true) {
  const group = new THREE.Group();
  group.name = 'settled piles';
  // (Each slot's ember heat (r) and whether its pile stands (g): read per vertex by its slot.)
  const data = new Float32Array(SLOTS.across * SLOTS.rows * 4), slots = new THREE.DataTexture(data, SLOTS.across, SLOTS.rows, THREE.RGBAFormat, THREE.FloatType);
  slots.needsUpdate = true;
  const slot = attribute<'float'>('slot', 'float'), texel = textureLoad(slots, ivec2(int(slot).mod(SLOTS.across), int(slot).div(SLOTS.across)));
  const heat = texel.r as unknown as THREE.Node<'float'>, stands = texel.g as unknown as THREE.Node<'float'>;
  const a4 = (name: string) => attribute<'vec4'>(name, 'vec4'), a3 = (name: string) => attribute<'vec3'>(name, 'vec3');
  const A = a4('bandsA'), B = a4('bandsB'), C = a4('bandsC');
  const nodes = { wallA: A.xy, wallB: A.zw, roof: B.xy, toWall: B.zw, toRoof: C.xy, reach: C.z, wallTint: a3('wallTint'), roofTint: a3('roofTint'), middle: a3('middle') } as unknown as PaintNodes;
  /** A face's material: the pile's own shader, a vertex folded away where its pile no longer stands. */
  const standing = <M extends THREE.Material>(m: M) => { (m as unknown as THREE.MeshStandardNodeMaterial).positionNode = stands.greaterThan(0.5).select(positionLocal, vec3(0, 0, 0)); return m; };
  const materials: Record<Face, THREE.Material> = { house: standing(paintedMaterial(t, nodes)), core: standing(charredCore(heat)), inside: standing(charredInside(t.albedo, heat)) };
  const batches = new Map<Face, Batch>(), entries = new Map<THREE.Mesh, Entry>(), slotOf = new Map<object, number>(), paintOfSlot: (PaintData | null)[] = [];
  let isDirty = false;

  /** A new batch for `face`, `room` vertices and `rooms` indices. */
  const batchOf = (face: Face, room = FIRST_ROOM, rooms = FIRST_ROOM * 3): Batch => {
    const geometry = new THREE.BufferGeometry(), arrays = {} as Record<AttrName, Float32Array>;
    for (const [name, size] of Object.entries(ATTRS) as [AttrName, number][]) { arrays[name] = new Float32Array(room * size); geometry.setAttribute(name, new THREE.BufferAttribute(arrays[name], size)); }
    const index = new Uint32Array(rooms);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geometry, materials[face]);
    mesh.name = `settled ${face}`;
    mesh.castShadow = isShadowed;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, arrays, index, vertices: 0, indices: 0, dead: 0, entries: [] };
  };

  /** Batch `b` made with room for `vertices` and `indices` more (doubled; its contents kept). */
  const grow = (face: Face, b: Batch, vertices: number, indices: number): Batch => {
    let room = b.arrays.position.length / 3, rooms = b.index.length;
    if (b.vertices + vertices <= room && b.indices + indices <= rooms) return b;
    while (b.vertices + vertices > room) room *= 2;
    while (b.indices + indices > rooms) rooms *= 2;
    const bigger = batchOf(face, room, rooms);
    for (const name of Object.keys(ATTRS) as AttrName[]) bigger.arrays[name].set(b.arrays[name].subarray(0, b.vertices * ATTRS[name]));
    bigger.index.set(b.index.subarray(0, b.indices));
    Object.assign(bigger, { vertices: b.vertices, indices: b.indices, dead: b.dead, entries: b.entries });
    group.remove(b.mesh); b.mesh.geometry.dispose();
    for (const name of Object.keys(ATTRS) as AttrName[]) (bigger.mesh.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    bigger.mesh.geometry.getIndex()!.needsUpdate = true;
    bigger.mesh.geometry.setDrawRange(0, bigger.indices);
    batches.set(face, bigger);
    return bigger;
  };

  /** Pile paint `paint` (or, with none, the pile's own `key`) its slot: its heat and standing written. */
  const slotFor = (paint: PaintData | null, key: object): number => {
    const k = paint ?? key;
    let s = slotOf.get(k);
    if (s === undefined) {
      s = paintOfSlot.length;
      if (s >= SLOTS.across * SLOTS.rows) return -1;
      slotOf.set(k, s); paintOfSlot.push(paint);
      data[4 * s] = paint?.heat ?? 0; data[4 * s + 1] = 1;
      isDirty = true;
    }
    return s;
  };

  return {
    group,
    /** Settled mesh `m` (on face `face`, its pile's paint in userData.paint, `key` its pile when it has none) copied
     * into its face's batch and hidden; false (left as it is) when it cannot be (no room for its slot). */
    add(m: THREE.Mesh, face: Face, key: object): boolean {
      if (entries.has(m)) return true;
      const paint = (m.userData.paint as PaintData | undefined) ?? null, s = slotFor(paint, key);
      if (s < 0) return false;
      const g = m.geometry, pos = g.getAttribute('position'), n = pos.count, idx = g.getIndex(), count = idx ? idx.count : n;
      const b = grow(face, batches.get(face) ?? batchOf(face), n, count);
      batches.set(face, b);
      // (Into the batch's own frame: the pile's place under the collapses' group.)
      m.updateWorldMatrix(true, false); group.updateWorldMatrix(true, false);
      const world = new THREE.Matrix4().copy(group.matrixWorld).invert().multiply(m.matrixWorld), turn = new THREE.Matrix3().getNormalMatrix(world), v = new THREE.Vector3(), nor = g.getAttribute('normal'), uv = g.getAttribute('uv');
      const p = paint ?? UNPAINTED, at = b.vertices;
      for (let i = 0; i < n; i++) {
        const o = at + i;
        v.fromBufferAttribute(pos, i).applyMatrix4(world).toArray(b.arrays.position, 3 * o);
        if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(turn).normalize().toArray(b.arrays.normal, 3 * o);
        if (uv) { b.arrays.uv[2 * o] = uv.getX(i); b.arrays.uv[2 * o + 1] = uv.getY(i); }
        b.arrays.slot[o] = s;
        {
          b.arrays.bandsA.set([p.wallA.x, p.wallA.y, p.wallB.x, p.wallB.y], 4 * o);
          b.arrays.bandsB.set([p.roof.x, p.roof.y, p.toWall.x, p.toWall.y], 4 * o);
          b.arrays.bandsC.set([p.toRoof.x, p.toRoof.y, p.reach, 0], 4 * o);
          p.wallTint.toArray(b.arrays.wallTint, 3 * o); p.roofTint.toArray(b.arrays.roofTint, 3 * o); p.middle.toArray(b.arrays.middle, 3 * o);
        }
      }
      for (let j = 0; j < count; j++) b.index[b.indices + j] = at + (idx ? idx.getX(j) : j);
      const e: Entry = { face, slot: s, v0: at, vn: n, i0: b.indices, in: count, source: m };
      b.vertices += n; b.indices += count;
      b.entries.push(e); entries.set(m, e);
      for (const name of Object.keys(ATTRS) as AttrName[]) { const attr = b.mesh.geometry.getAttribute(name) as THREE.BufferAttribute; attr.addUpdateRange(at * ATTRS[name], n * ATTRS[name]); attr.needsUpdate = true; }
      const index = b.mesh.geometry.getIndex()!; index.addUpdateRange(e.i0, count); index.needsUpdate = true;
      b.mesh.geometry.setDrawRange(0, b.indices);
      m.visible = false;
      return true;
    },
    /** The piles of `meshes` taken away (their house stands again, or the battle is new): their slots dead, their
     * meshes shown where they are; a batch mostly dead made again. */
    remove(meshes: Iterable<THREE.Mesh>): void {
      for (const m of meshes) {
        const e = entries.get(m);
        if (!e) continue;
        entries.delete(m);
        m.visible = true;
        const b = batches.get(e.face)!;
        b.dead += e.vn;
        b.entries.splice(b.entries.indexOf(e), 1);
        // (Its slot dead once none of its meshes is left in any batch.)
        if (![...entries.values()].some(q => q.slot === e.slot)) { data[4 * e.slot + 1] = 0; isDirty = true; }
      }
      for (const [face, b] of batches) if (b.dead > COMPACT_DEAD * b.vertices) this.rebuild(face);
    },
    /** Face `face`'s batch made again from its standing entries only. */
    rebuild(face: Face): void {
      const b = batches.get(face);
      if (!b) return;
      const keep = b.entries.map(e => e.source);
      for (const m of keep) entries.delete(m);
      group.remove(b.mesh); b.mesh.geometry.dispose();
      batches.delete(face);
      for (const m of keep) { m.visible = true; this.add(m, face, m); }
    },
    /** Each frame: the slots' heats from their paints (their houses' embers dying out), sent when one changed. */
    update(): void {
      paintOfSlot.forEach((p, s) => { const h = p?.heat ?? 0; if (data[4 * s] !== h) { data[4 * s] = h; isDirty = true; } });
      if (isDirty) { slots.needsUpdate = true; isDirty = false; }
    },
    /** Everything taken away (a new battle): the batches emptied and the slots freed. */
    reset(): void {
      for (const m of entries.keys()) m.visible = true;
      entries.clear(); slotOf.clear(); paintOfSlot.length = 0; data.fill(0); slots.needsUpdate = true;
      for (const b of batches.values()) { group.remove(b.mesh); b.mesh.geometry.dispose(); }
      batches.clear();
    },
    /** How many meshes the batches hold (for the checks). */
    count: () => entries.size,
  };
}
