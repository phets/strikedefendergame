/**
 * The fallen houses' settled piles drawn together (in the strike video game; C2 of the graphics plan, cut 2: in GEISA
 * NIGHTFALL's battle view after 30 strikes the collapses drew 249 draws, two or three a fallen house). Once a piece's
 * fall is over (settle.ts), its still meshes are copied into one mesh a face's material for every house (house faces,
 * cut faces, insides), and hidden where they were. Each vertex carries its house's slot, whose row of a small texture
 * holds its house's paint (the painter's values, as the painter reads them from a mesh: collapsePaint.ts PaintNodes),
 * its ember heat (it dies out as the painter's did) and whether it still stands: a pile taken away (a scrub back, a new battle) has its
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

/** The slot texture: a row a slot (the most pile paints at once), TEXELS texels a row. */
const SLOTS = { rows: 2048 } as const;
/** A slot's texels: 0 its wall bands (A, B), 1 its roof band and the wall band it moves onto, 2 the roof band it moves
 * onto, its reach and its heat, 3 its wall tint and whether it stands, 4 its roof tint, 5 the heap's middle. (In a
 * texture, not on each vertex: a vertex holding them all took ten vertex buffers, and WebGPU allows eight.) */
const TEXELS = 6;
/** Where a slot's heat and standing lie in its row (floats from its start). */
const HEAT = 2 * 4 + 3, STANDS = 3 * 4 + 3;
/** The heat's steps (a slot's heat sent rounded to one: stepless, the slot texture was sent every frame). */
const HEAT_STEPS = 64;
/** The batch's first room, vertices and indices; it doubles as it fills. */
const FIRST_ROOM = 1 << 15;
/** A batch's most vertices (and three times as many indices), 24 MB: a cell's chunk that full, its next piles go to a
 * new chunk (EAST QUARTER, 2026-12-12: a cell doubled without end, to 2M vertices, its whole contents copied into new
 * arrays and sent again as new buffers in one frame, frames of 100 to 280 ms on the 3070 two hundred seconds in; made
 * that size from the start, a cell would hold some 100 MB for what might never fall). */
const CHUNK = 1 << 19;
/** The most vertices copied into the batches a frame (their copy and upload a millisecond or two on the tower): what
 * settles together (a Mk 84 levels a block) or a batch made again goes in over the next frames, each pile drawn on its
 * own till then (the reverted props merge, #533, built its one mesh in one task of 1.5 s). */
const BUDGET = { vertices: 20_000 } as const;
/** The longest a frame's copying took, ms, and the frames that copied (the measures': `__strike.pileBatchMs`). */
const COPYING = { worst: 0, frames: 0 };
/** The standing piles' middles now (the world's frame; the measures' pictures look at them, `__strike.pileSpots`). */
let spotsNow: () => THREE.Vector3[] = () => [];
/** The measures' read of the standing piles' middles (never play). */
export function pileSpots(): THREE.Vector3[] { return spotsNow(); }
/** The batched meshes whose slot's paint is not their own now (the measures' check; never play): each its face, slot,
 * and the first values that differ. */
let probeNow: () => { face: Face; slot: number; differs: string }[] = () => [];
/** The measures' read of probeNow. */
export function pileProbe(): { face: Face; slot: number; differs: string }[] { return probeNow(); }
/** The measures' read of COPYING (never play). */
export function pileBatchMs(): { worst: number; frames: number } { return { ...COPYING }; }

/** The share of a batch's vertices dead (piles taken away) past which it is made again. */
const COMPACT_DEAD = 0.5;

/** A pile's paint when it has none (the painter's own: its bands none, its tints white, so its faces as baked). */
const UNPAINTED: PaintData = { wallA: new THREE.Vector2(-1, -1), wallB: new THREE.Vector2(-1, -1), roof: new THREE.Vector2(-1, -1), toWall: new THREE.Vector2(-1, -1), toRoof: new THREE.Vector2(-1, -1),
  wallTint: new THREE.Vector3(1, 1, 1), roofTint: new THREE.Vector3(1, 1, 1), middle: new THREE.Vector3(), reach: 1, heat: 0 };

/** A batch's cell, m: one batch a face's material and a cell, its vertices about the cell's middle (the map's piles
 * lie kilometres out; stored from the world's middle, float32 kept them to half a millimetre, and a wall's faces and
 * its inside a few millimetres behind fought: speckled plaster, the first shots of 2026-12-09). */
const CELL = 256;

/** The faces a pile's meshes are on. */
export type Face = 'house' | 'core' | 'inside';
/** The faces in the bakes' own order (collapseBakes.ts: the bake's meshes, house, then its core and its inside). */
const FACES: readonly Face[] = ['house', 'core', 'inside'];

/** The attributes a batch keeps a vertex, and their sizes: the pile's own and its paint's. */
const ATTRS = { position: 3, normal: 3, uv: 2, slot: 1 } as const;
type AttrName = keyof typeof ATTRS;

/** A mesh copied in: its batch, its slot, its run of vertices and indices. */
/** The piles' far detail (a prototype, the owner's call from the pictures): a cell's batch further than LOD.near m
 * from the camera drawn from its own second index, each pile's corners within one LOD.grid m cube (the batch's frame)
 * drawn as one (the first of them, its own normal and texture place), the triangles folded to nothing left out. The
 * same vertices, the GPU's work the piles' triangles and their corners (notes 2026-12-13). */
const LOD = { near: 150, grid: 0.4, band: 0.1 };
/** Scratch for the far-detail choice. */
const SEEN = new THREE.Box3(), EYE = new THREE.Vector3();
/** Whether far cells are drawn with their far detail (setPileLod). */
let isLod = true;
/** The measures' switch: `false` draws every cell in full, as before; `near` the distance it starts at (m). Never play. */
export function setPileLod(on: boolean, near: number = LOD.near): void { isLod = on; LOD.near = near; }
/** The batches' triangles now, in full and with their far detail (indices / 3), and the cells drawn far last frame. */
let lodNow: () => { full: number; far: number; cellsFar: number; cells: number } = () => ({ full: 0, far: 0, cellsFar: 0, cells: 0 });
export function pileLodStats() { return lodNow(); }

/** Whether the triangle of positions `a`, `b`, `c` (in `P`, three floats each) has no area: its sides' cross product
 * nothing (under 1e-12 m², a square micrometre). */
export function isFlat(P: ArrayLike<number>, a: number, b: number, c: number): boolean {
  const ux = P[3 * b]! - P[3 * a]!, uy = P[3 * b + 1]! - P[3 * a + 1]!, uz = P[3 * b + 2]! - P[3 * a + 2]!;
  const vx = P[3 * c]! - P[3 * a]!, vy = P[3 * c + 1]! - P[3 * a + 1]!, vz = P[3 * c + 2]! - P[3 * a + 2]!;
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  return x * x + y * y + z * z < 1e-24;
}
interface Entry { face: Face; /** Its batch's key (face and cell). */ cell: string; slot: number; v0: number; vn: number; i0: number; in: number; source: THREE.Mesh }

/** One face's batch: its mesh and its geometry's arrays, how full, its entries. */
interface Batch { face: Face; /** Its cell's middle (the collapses' frame): the mesh's place, its vertices about it. */ origin: THREE.Vector3;
  /** Its vertices' bounds (the batch's frame), so it is culled as its piles were. */ box: THREE.Box3; mesh: THREE.Mesh; arrays: Record<AttrName, Float32Array>; index: Uint32Array; vertices: number; indices: number; dead: number; entries: Entry[];
  /** Its geometry in full and with its far detail (the same attributes; `lodIndex` the far one's), the mesh drawing one. */ full: THREE.BufferGeometry; far: THREE.BufferGeometry; lodIndex: Uint32Array; lodIndices: number }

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
  // (Each slot's paint, heat and standing: its row of the slot texture, read by the vertex's slot.)
  const data = new Float32Array(TEXELS * SLOTS.rows * 4), slots = new THREE.DataTexture(data, TEXELS, SLOTS.rows, THREE.RGBAFormat, THREE.FloatType);
  slots.needsUpdate = true;
  const slot = int(attribute<'float'>('slot', 'float')), texel = (k: number) => textureLoad(slots, ivec2(k, slot)) as unknown as THREE.Node<'vec4'> & Record<'xy' | 'zw' | 'xyz', THREE.Node<'vec2'>> & Record<'z' | 'w', THREE.Node<'float'>>;
  const [A, B, C, D, E, F] = [0, 1, 2, 3, 4, 5].map(texel) as [ReturnType<typeof texel>, ReturnType<typeof texel>, ReturnType<typeof texel>, ReturnType<typeof texel>, ReturnType<typeof texel>, ReturnType<typeof texel>];
  const heat = C.w, stands = D.w;
  const nodes = { wallA: A.xy, wallB: A.zw, roof: B.xy, toWall: B.zw, toRoof: C.xy, reach: C.z, wallTint: D.xyz, roofTint: E.xyz, middle: F.xyz } as unknown as PaintNodes;
  /** A face's material: the pile's own shader, a vertex folded away where its pile no longer stands. */
  const standing = <M extends THREE.Material>(m: M) => { (m as unknown as THREE.MeshStandardNodeMaterial).positionNode = stands.greaterThan(0.5).select(positionLocal, vec3(0, 0, 0)); return m; };
  const materials: Record<Face, THREE.Material> = { house: standing(paintedMaterial(t, nodes)), core: standing(charredCore(heat)), inside: standing(charredInside(t.albedo, heat)) };
  const batches = new Map<string, Batch>(), entries = new Map<THREE.Mesh, Entry>(), queued = new Map<THREE.Mesh, { face: Face; key: object }>(), slotOf = new Map<object, number>(), paintOfSlot: (PaintData | null)[] = [];
  let isDirty = false, sent = 0;
  /** Each slot's pile's middle (the world's frame), for the measures' pictures (pileSpots). */
  const spotOf = new Map<number, THREE.Vector3>();
  probeNow = () => [...entries].flatMap(([m, e]) => {
    const p = (m.userData.paint as PaintData | undefined) ?? UNPAINTED, at = TEXELS * 4 * e.slot;
    const own = [p.wallA.x, p.wallA.y, p.wallB.x, p.wallB.y, p.roof.x, p.roof.y, p.toWall.x, p.toWall.y, p.toRoof.x, p.toRoof.y, p.reach, -1, p.wallTint.x, p.wallTint.y, p.wallTint.z, -1, p.roofTint.x, p.roofTint.y, p.roofTint.z, -1, p.middle.x, p.middle.y, p.middle.z, -1];
    const bad = own.flatMap((v, k) => (v !== -1 || k % 4 !== 3) && k !== 11 && Math.abs(data[at + k]! - v) > 1e-4 ? [`${k}: ${data[at + k]!.toFixed(3)} not ${v.toFixed(3)}`] : []);
    return bad.length ? [{ face: e.face, slot: e.slot, differs: `${m.name} ${bad.slice(0, 4).join(', ')}` }] : [];
  }).concat((() => {
    // (And the settled meshes drawn on their own still, outside the batch and its line: by face and material.)
    const out = new Map<string, number>();
    group.parent?.traverseVisible(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.isSettled && !entries.has(m) && !queued.has(m)) { const k = `${String(m.userData.face)} ${(m.material as THREE.Material).type}:${(m.material as THREE.Material).name || '-'} ${m.parent?.name || m.parent?.type}`; out.set(k, (out.get(k) ?? 0) + 1); } });
    return [...out].map(([k, n]) => ({ face: 'apart' as Face, slot: n, differs: k }));
  })());
  lodNow = () => {
    let full = 0, far = 0, cellsFar = 0, cells = 0;
    for (const b of batches.values()) if (b.indices) { full += b.indices / 3; far += b.lodIndices / 3; cells++; if (b.mesh.geometry === b.far) cellsFar++; }
    return { full, far, cellsFar, cells };
  };
  spotsNow = () => [...spotOf].filter(([s]) => data[TEXELS * 4 * s + STANDS] === 1).map(([, c]) => c.clone());

  /** A new batch for `face` about `origin`, `room` vertices and `rooms` indices. */
  const batchOf = (face: Face, origin: THREE.Vector3, room = FIRST_ROOM, rooms = FIRST_ROOM * 3): Batch => {
    const geometry = new THREE.BufferGeometry(), arrays = {} as Record<AttrName, Float32Array>;
    for (const [name, size] of Object.entries(ATTRS) as [AttrName, number][]) { arrays[name] = new Float32Array(room * size); geometry.setAttribute(name, new THREE.BufferAttribute(arrays[name], size)); }
    const index = new Uint32Array(rooms);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geometry, materials[face]);
    mesh.name = `settled ${face}`;
    mesh.position.copy(origin);
    // (Hidden till it holds a pile: a cell's faces are made together, not all of them used.)
    mesh.visible = false;
    mesh.castShadow = isShadowed;
    mesh.receiveShadow = true;
    const box = new THREE.Box3();
    geometry.boundingBox = box; geometry.boundingSphere = new THREE.Sphere();
    // (Its far detail: the same attributes (one GPU buffer each), its own index; culled by the same bounds.)
    const far = new THREE.BufferGeometry(), lodIndex = new Uint32Array(rooms);
    for (const name of Object.keys(ATTRS)) far.setAttribute(name, geometry.getAttribute(name));
    far.setIndex(new THREE.BufferAttribute(lodIndex, 1));
    far.setDrawRange(0, 0);
    far.boundingBox = box; far.boundingSphere = geometry.boundingSphere;
    const b: Batch = { face, origin, box, mesh, arrays, index, vertices: 0, indices: 0, dead: 0, entries: [], full: geometry, far, lodIndex, lodIndices: 0 };
    mesh.userData.batch = b;
    // (Chosen in the main pass from its camera, before the draw: the shadow pass next frame draws the same.)
    mesh.onBeforeRender = (_r, scene, camera) => {
      if ((scene as THREE.Scene).overrideMaterial) return;
      const at = mesh.userData.batch as Batch;
      // (With a band either side, LOD.band of the distance: a cell at the line doesn't flicker as the camera sways.)
      const wasFar = mesh.geometry === at.far, d = at.box.isEmpty() ? 0 : SEEN.copy(at.box).applyMatrix4(mesh.matrixWorld).distanceToPoint(EYE.setFromMatrixPosition(camera.matrixWorld));
      const isFar = isLod && d > LOD.near * (wasFar ? 1 - LOD.band : 1 + LOD.band);
      const g = isFar ? at.far : at.full;
      if (mesh.geometry !== g) mesh.geometry = g;
    };
    group.add(mesh);
    return b;
  };

  // A face's batch made now, one triangle folded to nothing and hidden, for the warm-up to draw (its colour and shadow
  // pipelines on the batches' own attributes): the batches themselves are made by the first pile settled, and their
  // shaders were built in the battle then, 40 to 60 ms frames on the 3070 (profile-1 at 35.7 s). Never shown after.
  // (In a group of their own, beside the batches': the batches' group holds only the batches.)
  const warm = new THREE.Group();
  warm.name = 'settled warm-up';
  for (const f of FACES) { const w = batchOf(f, new THREE.Vector3(), 3, 3); w.mesh.name = `settled warm ${f}`; w.full.setDrawRange(0, 3); w.mesh.onBeforeRender = () => {}; warm.add(w.mesh); }

  /** Cell `cx`, `cz`'s batches, a face's each, made together in the bakes' own order (house, core, inside): where a
   * face and an inside lie on each other the same one is drawn last, as it was. */
  const cellOf = (cx: number, cz: number, k: number) => {
    const origin = new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
    for (const f of FACES) { const key = `${f}:${cx}:${cz}:${k}`; if (!batches.has(key)) batches.set(key, batchOf(f, origin)); }
  };
  /** Each cell's chunk now filling (its next piles go there; a full one's next, the faces' together, so a pile's face
   * and its inside never go to chunks drawn the other way round). */
  const chunkOf = new Map<string, number>();

  /** Batch `b` made with room for `vertices` and `indices` more (doubled; its contents kept). */
  const grow = (key: string, b: Batch, vertices: number, indices: number): Batch => {
    let room = b.arrays.position.length / 3, rooms = b.index.length;
    if (b.vertices + vertices <= room && b.indices + indices <= rooms) return b;
    while (b.vertices + vertices > room) room *= 2;
    while (b.indices + indices > rooms) rooms *= 2;
    const bigger = batchOf(b.face, b.origin, room, rooms);
    for (const name of Object.keys(ATTRS) as AttrName[]) bigger.arrays[name].set(b.arrays[name].subarray(0, b.vertices * ATTRS[name]));
    bigger.index.set(b.index.subarray(0, b.indices));
    bigger.lodIndex.set(b.lodIndex.subarray(0, b.lodIndices));
    bigger.box.copy(b.box); bigger.box.getBoundingSphere(bigger.full.boundingSphere!);
    Object.assign(bigger, { vertices: b.vertices, indices: b.indices, lodIndices: b.lodIndices, dead: b.dead, entries: b.entries });
    // (Its own mesh kept, the bigger geometry in it: where a face and an inside lie on each other at one depth, the
    // renderer draws them in their meshes' ids' order, the order the cell's faces were made; a new mesh's later id
    // drew a grown house over its core and inside.)
    group.remove(bigger.mesh);
    b.full.dispose(); b.far.dispose();
    b.mesh.geometry = b.mesh.geometry === b.far ? bigger.far : bigger.full; bigger.mesh = b.mesh; b.mesh.userData.batch = bigger;
    for (const name of Object.keys(ATTRS) as AttrName[]) (bigger.full.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    bigger.full.getIndex()!.needsUpdate = true; bigger.far.getIndex()!.needsUpdate = true;
    bigger.full.setDrawRange(0, bigger.indices); bigger.far.setDrawRange(0, bigger.lodIndices);
    bigger.mesh.visible = bigger.indices > 0;
    batches.set(key, bigger);
    return bigger;
  };

  /** Pile paint `paint` (or, with none, the pile's own `key`) its slot: its heat and standing written. */
  const slotFor = (paint: PaintData | null, key: object): number => {
    const k = paint ?? key;
    let s = slotOf.get(k);
    if (s === undefined) {
      s = paintOfSlot.length;
      if (s >= SLOTS.rows) return -1;
      slotOf.set(k, s); paintOfSlot.push(paint);
      const p = paint ?? UNPAINTED;
      data.set([p.wallA.x, p.wallA.y, p.wallB.x, p.wallB.y, p.roof.x, p.roof.y, p.toWall.x, p.toWall.y, p.toRoof.x, p.toRoof.y, p.reach, p.heat,
        p.wallTint.x, p.wallTint.y, p.wallTint.z, 1, p.roofTint.x, p.roofTint.y, p.roofTint.z, 0, p.middle.x, p.middle.y, p.middle.z, 0], TEXELS * 4 * s);
      isDirty = true;
    }
    return s;
  };

  return {
    group,
    /** The faces' warm-up meshes (hidden, folded away), for the world's warm-up: added beside `group`. */
    warm,
    /** Settled mesh `m` (on face `face`, its pile's paint in userData.paint, `key` its pile when it has none) put in
     * line to be copied into its face's batch (update, under BUDGET), drawn on its own till then. */
    add(m: THREE.Mesh, face: Face, key: object): void {
      if (entries.has(m) || queued.has(m)) return;
      queued.set(m, { face, key });
    },
    /** The piles of `meshes` taken away (their house stands again, or the battle is new): out of the line, their slots
     * dead, their meshes shown where they are; a batch mostly dead made again (over the next frames). */
    remove(meshes: Iterable<THREE.Mesh>): void {
      for (const m of meshes) {
        queued.delete(m);
        const e = entries.get(m);
        if (!e) continue;
        entries.delete(m);
        m.visible = true;
        const b = batches.get(e.cell)!;
        b.dead += e.vn;
        b.entries.splice(b.entries.indexOf(e), 1);
        // (Its slot dead once none of its meshes is left in any batch.)
        if (![...entries.values()].some(q => q.slot === e.slot)) { data[TEXELS * 4 * e.slot + STANDS] = 0; isDirty = true; }
      }
      for (const [key, b] of batches) if (b.dead > COMPACT_DEAD * b.vertices) rebuild(key);
    },
    /** Each frame: meshes in line copied in, up to BUDGET's vertices; the slots' heats from their paints (their houses'
     * embers dying out), sent when one changed. */
    update(): void {
      if (queued.size) {
        const t0 = performance.now();
        let spent = 0;
        for (const [m, q] of queued) {
          if (spent && spent + m.geometry.getAttribute('position').count > BUDGET.vertices) break;
          queued.delete(m);
          spent += m.geometry.getAttribute('position').count;
          put(m, q.face, q.key);
        }
        const ms = performance.now() - t0;
        COPYING.worst = Math.max(COPYING.worst, ms); COPYING.frames++;
      }
      // (In HEAT_STEPS steps: the texture is sent whole when one changes; the embers dying over 30 s changed it every
      // frame, a burning house's heat in steps of 1/64 changes it twice a second.)
      paintOfSlot.forEach((p, s) => { const h = Math.round((p?.heat ?? 0) * HEAT_STEPS) / HEAT_STEPS, at = TEXELS * 4 * s + HEAT; if (data[at] !== h) { data[at] = h; isDirty = true; } });
      if (isDirty) { slots.needsUpdate = true; isDirty = false; sent++; }
    },
    /** Everything taken away (a new battle): the line and the batches emptied, the slots freed. */
    reset(): void {
      for (const m of entries.keys()) m.visible = true;
      queued.clear(); entries.clear(); slotOf.clear(); spotOf.clear(); chunkOf.clear(); paintOfSlot.length = 0; data.fill(0); slots.needsUpdate = true;
      for (const b of batches.values()) { group.remove(b.mesh); b.full.dispose(); b.far.dispose(); }
      batches.clear();
    },
    /** How many meshes the batches hold, and how many wait in line (for the checks). */
    count: () => entries.size,
    waiting: () => queued.size,
    /** How many times the slot texture was sent (for the checks). */
    sends: () => sent,
  };

  /** Settled mesh `m` copied into face `face`'s batch and hidden; left as it is when there is no room for its slot. */
  function put(m: THREE.Mesh, face: Face, key: object): void {
      const paint = (m.userData.paint as PaintData | undefined) ?? null, s = slotFor(paint, key);
      if (s < 0) return;
      // (Standing again, if its slot died while it waited in line: a batch made again.)
      if (data[TEXELS * 4 * s + STANDS] !== 1) { data[TEXELS * 4 * s + STANDS] = 1; isDirty = true; }
      const g = m.geometry, pos = g.getAttribute('position'), n = pos.count, idx = g.getIndex(), count = idx ? idx.count : n;
      // (Its cell by its own place (in the collapses' frame), a piece's meshes all at one: its faces and their insides
      // sharing corners stay exactly on each other, as they were drawn apart.)
      m.updateWorldMatrix(true, false); group.updateWorldMatrix(true, false);
      if (!g.boundingSphere) g.computeBoundingSphere();
      const inGroup = new THREE.Matrix4().copy(group.matrixWorld).invert().multiply(m.matrixWorld), place = new THREE.Vector3().setFromMatrixPosition(inGroup);
      const cx = Math.floor(place.x / CELL), cz = Math.floor(place.z / CELL), at0 = `${cx}:${cz}`;
      let k = chunkOf.get(at0) ?? 0, cell = `${face}:${at0}:${k}`;
      if (!batches.has(cell)) cellOf(cx, cz, k);
      let b = batches.get(cell)!;
      if (b.vertices && (b.vertices + n > CHUNK || b.indices + count > CHUNK * 3)) {
        // (Full: the cell's next chunk, its faces' together.)
        chunkOf.set(at0, ++k); cell = `${face}:${at0}:${k}`;
        cellOf(cx, cz, k);
        b = batches.get(cell)!;
      }
      b = grow(cell, b, n, count);
      batches.set(cell, b);
      // (Into the batch's own frame: the pile's place under the collapses' group, about its cell's middle.)
      const world = new THREE.Matrix4().makeTranslation(-b.origin.x, -b.origin.y, -b.origin.z).multiply(inGroup), turn = new THREE.Matrix3().getNormalMatrix(world), nor = g.getAttribute('normal'), uv = g.getAttribute('uv');
      const at = b.vertices;
      // (Three's own sums, on the arrays: a Vector3's read, turn and write for each vertex was most of the frames' copying,
      // up to BUDGET's 20,000 vertices a frame as a town's piles settle. The matrix is a placing (no projection), so its
      // w is 1, as applyMatrix4 works it out.)
      const E = world.elements, q = turn.elements, P = b.arrays.position, N = b.arrays.normal, U = b.arrays.uv, S = b.arrays.slot;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const o = at + i, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const px = E[0]! * x + E[4]! * y + E[8]! * z + E[12]!, py = E[1]! * x + E[5]! * y + E[9]! * z + E[13]!, pz = E[2]! * x + E[6]! * y + E[10]! * z + E[14]!;
        P[3 * o] = px; P[3 * o + 1] = py; P[3 * o + 2] = pz;
        if (px < x0) x0 = px; if (py < y0) y0 = py; if (pz < z0) z0 = pz;
        if (px > x1) x1 = px; if (py > y1) y1 = py; if (pz > z1) z1 = pz;
        if (nor) {
          const a = nor.getX(i), c = nor.getY(i), d = nor.getZ(i);
          const nx = q[0]! * a + q[3]! * c + q[6]! * d, ny = q[1]! * a + q[4]! * c + q[7]! * d, nz = q[2]! * a + q[5]! * c + q[8]! * d, k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          N[3 * o] = nx * k; N[3 * o + 1] = ny * k; N[3 * o + 2] = nz * k;
        }
        if (uv) { U[2 * o] = uv.getX(i); U[2 * o + 1] = uv.getY(i); }
        S[o] = s;
      }
      if (n) { b.box.expandByPoint(new THREE.Vector3(x0, y0, z0)); b.box.expandByPoint(new THREE.Vector3(x1, y1, z1)); }
      // (A mirrored piece (collapsePlan.ts mirrors half of them) baked in turns its triangles over: three draws a mirrored
      // mesh with its front faces swapped; baked into the batch, each triangle's winding is turned back instead, or its
      // double-sided faces are lit from behind, dark.)
      // (A triangle with no area left out: it covers no pixel, drawn or in the shadow, but the GPU still shaded its
      // corners. The bakes' pieces carry many, 8 % of the piles' triangles (geisa-town at 200 s, notes 2026-12-13),
      // their cost the piles' triangles on the GPU.)
      const flip = world.determinant() < 0, of = (j: number) => at + (idx ? idx.getX(j) : j);
      let kept = 0, far = 0;
      // (Each corner's stand-in for the far detail: the first of the pile's corners in its LOD.grid cube.)
      const firstIn = new Map<number, number>(), standIn = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        const o = at + i, key = ((Math.floor(P[3 * o]! / LOD.grid) + 4096) * 8192 + Math.floor(P[3 * o + 1]! / LOD.grid) + 4096) * 8192 + Math.floor(P[3 * o + 2]! / LOD.grid) + 4096;
        let f = firstIn.get(key);
        if (f === undefined) { f = o; firstIn.set(key, o); }
        standIn[i] = f;
      }
      for (let j = 0; j < count; j += 3) {
        const a = of(j), c = of(flip ? j + 2 : j + 1), d = of(flip ? j + 1 : j + 2);
        if (isFlat(P, a, c, d)) continue;
        const o = b.indices + kept;
        b.index[o] = a; b.index[o + 1] = c; b.index[o + 2] = d;
        kept += 3;
        const fa = standIn[a - at]!, fc = standIn[c - at]!, fd = standIn[d - at]!;
        if (fa === fc || fc === fd || fa === fd) continue;
        const q = b.lodIndices + far;
        b.lodIndex[q] = fa; b.lodIndex[q + 1] = fc; b.lodIndex[q + 2] = fd;
        far += 3;
      }
      const e: Entry = { face, cell, slot: s, v0: at, vn: n, i0: b.indices, in: kept, source: m };
      const lod0 = b.lodIndices;
      b.vertices += n; b.indices += kept; b.lodIndices += far;
      b.entries.push(e); entries.set(m, e);
      for (const name of Object.keys(ATTRS) as AttrName[]) { const attr = b.full.getAttribute(name) as THREE.BufferAttribute; attr.addUpdateRange(at * ATTRS[name], n * ATTRS[name]); attr.needsUpdate = true; }
      const index = b.full.getIndex()!; if (kept) { index.addUpdateRange(e.i0, kept); index.needsUpdate = true; }
      const lodIndex = b.far.getIndex()!; if (far) { lodIndex.addUpdateRange(lod0, far); lodIndex.needsUpdate = true; }
      b.full.setDrawRange(0, b.indices); b.far.setDrawRange(0, b.lodIndices);
      b.mesh.visible = true;
      b.box.getBoundingSphere(b.full.boundingSphere!);
      spotOf.set(s, g.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld));
      m.visible = false;
  }
  /** Batch `key`'s cell made again from its standing piles, its faces' batches together (their order kept): each pile
   * shown on its own and put first in line. */
  function rebuild(key: string): void {
    const at = key.slice(key.indexOf(':')), keep = new Map<THREE.Mesh, { face: Face; key: object }>();
    for (const f of FACES) {
      const b = batches.get(f + at);
      if (!b) continue;
      for (const e of b.entries) { keep.set(e.source, { face: f, key: e.source }); entries.delete(e.source); e.source.visible = true; }
      group.remove(b.mesh); b.full.dispose(); b.far.dispose();
      batches.delete(f + at);
    }
    for (const [m, q] of queued) keep.set(m, q);
    queued.clear();
    for (const [m, q] of keep) queued.set(m, q);
  }
}
