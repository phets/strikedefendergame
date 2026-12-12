/**
 * The buildings the battle brings down, drawn falling (in the strike video game; src/render/destruction): which
 * archetype stands for a building, where each collapse stands, how far it stretches and which variant the blow
 * chooses; and a fallen house hidden, its collapse played from its fall, a hut blown apart, all undone for a new battle.
 *
 * @module
 */
import { expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { ARCHETYPES, MOST_STRETCH, archetypeOf, collapsePlan, type Archetype, type BakeSize } from '../../src/render/destruction/collapsePlan';
import { signedInward } from '../../src/render/destruction/rubbleGround';

/** A rectangle `l` × `w` m round (`cx`, `cy`), its long side along x. */
const box = (cx: number, cy: number, l: number, w: number) => [cx - l / 2, cy - w / 2, cx + l / 2, cy - w / 2, cx + l / 2, cy + w / 2, cx - l / 2, cy + w / 2];
/** The archetypes' sizes as their README gives them (houseL deeper than long, its box off its origin). */
const SIZES: Record<Archetype, BakeSize> = {
  house1: { cx: 0, cz: 0, length: 10, depth: 8, height: 8 }, house2: { cx: 0, cz: 0, length: 12, depth: 10, height: 11 }, house3: { cx: 0, cz: 0, length: 14, depth: 10, height: 14 },
  houseL: { cx: 0, cz: -1.5, length: 12, depth: 13, height: 7 }, barn: { cx: 0, cz: 0, length: 24, depth: 14, height: 10 }, garage: { cx: 0, cz: 0, length: 7, depth: 5, height: 3 }, shed: { cx: 0, cz: 0, length: 4, depth: 3, height: 3 },
};
/** A house of outline `ring`, `high` m tall. */
const house = (ring: number[], high: number, oldTown = false) => ({ ring, base: 300, top: 300 + high, oldTown });

test('each building gets the nearest archetype, by area, height and outline; a hut has none', () => {
  expect(archetypeOf(house(box(0, 0, 4, 4), 3))).toBeNull();
  expect(archetypeOf(house(box(0, 0, 5, 4.5), 3))).toBe('shed');
  expect(archetypeOf(house(box(0, 0, 7, 5), 3))).toBe('garage');
  expect(archetypeOf(house(box(0, 0, 7, 5), 6))).toBe('house1');
  expect(archetypeOf(house(box(0, 0, 10, 8), 5))).toBe('house1');
  expect(archetypeOf(house(box(0, 0, 10, 8), 5, true))).toBe('house2');
  expect(archetypeOf(house(box(0, 0, 12, 10), 8))).toBe('house2');
  expect(archetypeOf(house(box(0, 0, 14, 10), 12))).toBe('house3');
  expect(archetypeOf(house([-6, -5, 6, -5, 6, 8, 1, 8, 1, 2, -6, 2], 8))).toBe('houseL');
  expect(archetypeOf(house(box(0, 0, 30, 15), 9))).toBe('barn');
  expect(ARCHETYPES).toHaveLength(7);
});

test('no piece stretches its bake past MOST_STRETCH: a long row falls as several', () => {
  for (const [l, w] of [[12, 10], [17, 10], [40, 10], [12, 15], [9, 7]] as const) {
    const pieces = collapsePlan(house(box(0, 0, l, w), 8), null, SIZES);
    for (const p of pieces) for (const s of [p.sx, p.sy, p.sz].map(Math.abs)) { expect(s).toBeLessThanOrEqual(MOST_STRETCH * 1.1 + 1e-9); expect(s).toBeGreaterThan(0.5); }
  }
  expect(collapsePlan(house(box(0, 0, 36, 10), 8), null, SIZES)).toHaveLength(3);
  expect(collapsePlan(house(box(0, 0, 40, 12), 8), null, SIZES).map(p => p.archetype)).toEqual(['barn', 'barn']);
  expect(collapsePlan(house(box(0, 0, 4, 4), 3), null, SIZES)).toHaveLength(0);
});

test('the variant comes from the blow; the street hit faces it, on either side', () => {
  const ring = box(100, 200, 12, 10), at = (hit: { x: number; y: number } | null) => collapsePlan(house(ring, 8), hit, SIZES)[0]!;
  expect(at(null).variant).toBe('a');
  expect(at({ x: 101, y: 201 }).variant).toBe('b');
  expect(at({ x: 100, y: 120 }).variant).toBe('a');
  // The bake's front (three's +z) under the turn, in the area's frame (y north = three's −z).
  const front = (turn: number) => ({ x: Math.sin(turn), y: -Math.cos(turn) });
  const south = at({ x: 100, y: 191 }), north = at({ x: 100, y: 209 });
  expect([south.variant, north.variant]).toEqual(['c', 'c']);
  expect(front(south.turn).y).toBeLessThan(-0.99);
  expect(front(north.turn).y).toBeGreaterThan(0.99);
});

test("an archetype deeper than long turns a quarter, its long side along the house's", () => {
  const p = collapsePlan(house([-6, -5, 6, -5, 6, 8, 1, 8, 1, 2, -6, 2], 8), null, SIZES)[0]!;
  expect(p.archetype).toBe('houseL');
  // (The bake's z, its 13 m, along the outline's long side.)
  expect(p.sz * SIZES.houseL.depth).toBeGreaterThan(p.sx * SIZES.houseL.length - 1e-6);
});

/** A bake as the loader gives it: one skinned mesh of one bone, one clip that drops its bone 3 m in 2 s. */
function fakeBake() {
  const bone = new THREE.Bone(), root = new THREE.Group(), geo = new THREE.BoxGeometry(12, 10, 10), n = geo.getAttribute('position').count;
  geo.translate(0, 5, 0);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4 * n), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(4 * n).map((_, k) => (k % 4 ? 0 : 1)), 4));
  const mat = new THREE.MeshStandardMaterial();
  mat.name = 'house';
  const mesh = new THREE.SkinnedMesh(geo, mat), insideMat = new THREE.MeshStandardMaterial(), inside = new THREE.SkinnedMesh(geo, insideMat);
  insideMat.name = 'inside';
  bone.name = 'piece';
  root.add(bone, mesh, inside);
  mesh.bind(new THREE.Skeleton([bone]));
  inside.bind(mesh.skeleton);
  const clip = new THREE.AnimationClip('collapse', 2, [new THREE.VectorKeyframeTrack('piece.position', [0, 2], [0, 0, 0, 0, -3, 0])]);
  return { scene: root, animations: [clip] };
}

vi.mock('../../src/render/core/ktx2', () => ({ createGltfLoader: () => ({ loadAsync: async () => fakeBake() }) }));

test('a fallen house is hidden, its collapse played from its fall, a hut blown apart, all undone for a new battle', async () => {
  const { createHouseCollapses } = await import('../../src/render/destruction/collapse');
  const hidden = new Set<number>(), houses: Record<number, { ring: number[]; base: number; top: number; index: number }> = { 7: { ring: box(0, 0, 12, 10), base: 300, top: 309, index: 7 }, 9: { ring: box(40, 0, 3, 3), base: 300, top: 302.5, index: 9 } };
  const look = { house: new THREE.MeshStandardMaterial(), core: new THREE.MeshStandardMaterial(), inside: new THREE.MeshStandardMaterial() };
  const c = createHouseCollapses('packed/destruction/archetypes', look, k => houses[k] ?? null, (k, on) => { if (on) hidden.add(k); else hidden.delete(k); return k in houses; }, () => 300);
  await c.ready;
  // (The warm-up: its bakes one a frame, a hidden fall of them all for a few frames, gone after; the ready clones made
  // in idle time from the first sync, as a battle's opening gives them, waited for themselves, not for the clock.)
  const falls = () => c.group.children.filter(o => o.name !== 'primer' && o.name !== 'heap pool' && o.name !== 'staged warm-up' && !o.name.endsWith(' cells')), before = falls().length;
  c.sync([], 0);
  await c.pooled;
  for (let k = 1; k < 30; k++) c.sync([], 0);
  expect(before).toBe(1);
  expect(falls()).toHaveLength(0);
  // (The staged bakes' warm-up after it, only from WARM.stagedFrom on, one a frame, then gone too.)
  for (let k = 0; k < 10; k++) c.sync([], 0);
  expect(c.group.children.some(o => o.name === 'staged warm-up' && o.children.length === 0)).toBe(true);
  const { WARM } = await import('../../src/render/destruction/collapseWarm');
  for (let k = 0; k < 130; k++) c.sync([], WARM.stagedFrom);
  expect(c.group.children.some(o => o.name === 'staged warm-up')).toBe(false);
  const fallen = [{ index: 7, t: 10, x: null, y: null }, { index: 8, t: 10, x: null, y: null }, { index: 9, t: 10, x: 40, y: 0 }];
  // (Buildings fallen together placed a frame apart, then their other work, a job a frame.)
  for (let k = 0; k < 16; k++) c.sync(fallen, 11);
  expect([...hidden].sort()).toEqual([7, 9]);
  expect(c.count()).toBe(3);
  // (Each fallen building's ground covered with dirt and scorch: the house's and the hut's.)
  expect(c.group.getObjectsByProperty('name', 'rubble ground')).toHaveLength(2);
  const bone = c.group.getObjectByName('piece')!;
  expect(bone.position.y).toBeCloseTo(-1.5, 6);
  expect(c.dust.length).toBeGreaterThan(0);
  const burst = c.group.getObjectsByProperty('isInstancedMesh', true)[0] as THREE.InstancedMesh, m = new THREE.Matrix4(), p = new THREE.Vector3();
  burst.getMatrixAt(0, m);
  expect(p.setFromMatrixPosition(m).distanceTo(new THREE.Vector3(40, 300, 0))).toBeGreaterThan(0.5);
  c.sync(fallen, 20);
  expect(bone.position.y).toBeCloseTo(-3, 6);
  c.sync(fallen, 40);
  expect(c.dust).toHaveLength(0);
  c.sync([], 0);
  expect(hidden.size).toBe(0);
  expect(falls()).toHaveLength(0);
}, 30_000);

test("the ground's cover knows in from out: positive inside the outline, negative outside", () => {
  const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  expect(signedInward(sq, 5, 5)).toBeCloseTo(5, 6);
  expect(signedInward(sq, 1, 5)).toBeCloseTo(1, 6);
  expect(signedInward(sq, -2, 5)).toBeCloseTo(-2, 6);
});

test("the fallen building's ground and a landmark's heap face up, seen from above (not culled as back faces)", async () => {
  const { rubbleGround } = await import('../../src/render/destruction/rubbleGround');
  const { rubbleMound } = await import('../../src/render/destruction/landmarkFall');
  const ring: [number, number][] = [[0, 0], [12, 0], [12, 10], [0, 10]];
  for (const geo of [rubbleGround(ring.flat(), () => 300).geometry, rubbleMound(ring, 3, () => 300)]) {
    const p = geo.getAttribute('position'), idx = geo.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    a.fromBufferAttribute(p, idx.getX(0)); b.fromBufferAttribute(p, idx.getX(1)); c.fromBufferAttribute(p, idx.getX(2));
    expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
  }
});

test("a long building's pieces are broken up: turned, mirrored, staggered, not a grid of one", () => {
  const pieces = collapsePlan(house(box(0, 0, 36, 10), 8), null, SIZES);
  expect(pieces.length).toBe(3);
  expect(new Set(pieces.map(p => p.turn.toFixed(3))).size).toBe(pieces.length);
  expect(pieces.some(p => p.sx < 0)).toBe(true);
  expect(pieces[0]!.delay).toBe(0);
  for (const p of pieces.slice(1)) { expect(p.delay).toBeGreaterThanOrEqual(0.1); expect(p.delay).toBeLessThanOrEqual(0.6); }
  expect(collapsePlan(house(box(0, 0, 36, 10), 8), null, SIZES)).toEqual(pieces);
  // (A single house stays as its bake stands.)
  expect(collapsePlan(house(box(0, 0, 12, 10), 8), null, SIZES)[0]).toMatchObject({ delay: 0, turn: 0 });
});

test("a settled piece stands where its skinned mesh drew it: every vertex moved by its own bone, its normal turned", async () => {
  const { settledMesh } = await import('../../src/render/destruction/settle');
  const bake = fakeBake(), mesh = bake.scene.children.find(o => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh, bone = mesh.skeleton.bones[0]!;
  bone.position.set(1, -2, 0.5);
  bone.rotation.set(0.3, 0.2, -0.4);
  bake.scene.updateMatrixWorld(true);
  const still = settledMesh(mesh), p = still.geometry.getAttribute('position'), v = new THREE.Vector3(), want = new THREE.Vector3();
  for (const i of [0, 5, 17]) {
    want.fromBufferAttribute(mesh.geometry.getAttribute('position'), i);
    mesh.applyBoneTransform(i, want);
    expect(v.fromBufferAttribute(p, i).distanceTo(want)).toBeLessThan(1e-4);
  }
  expect(still.userData.isSettled).toBe(true);
  expect(still.material).toBe(mesh.material);
});

test('a piece posed and settled in one frame, never drawn, settles at its pose (not its rest)', async () => {
  const { settledMesh } = await import('../../src/render/destruction/settle');
  const bake = fakeBake(), mesh = bake.scene.children.find(o => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
  bake.scene.updateMatrixWorld(true);
  // (Posed after the last draw, as capLive does: no world matrices brought up to it.)
  mesh.skeleton.bones[0]!.position.set(0, -3, 0);
  const still = settledMesh(mesh);
  still.geometry.computeBoundingBox();
  expect(still.geometry.boundingBox!.min.y).toBeCloseTo(-3, 4);
});

test('every fallen building ends hidden with its pile, past the falling pieces cap (45 at once from one PIG stick)', async () => {
  const { createHouseCollapses } = await import('../../src/render/destruction/collapse');
  const hidden = new Set<number>(), houses: Record<number, { ring: number[]; base: number; top: number; index: number }> = {};
  for (let k = 0; k < 14; k++) houses[100 + k] = { ring: box(30 * k, 0, 12, 10), base: 300, top: 309, index: 100 + k };
  const look = { house: new THREE.MeshStandardMaterial(), core: new THREE.MeshStandardMaterial(), inside: new THREE.MeshStandardMaterial() };
  const c = createHouseCollapses('packed/destruction/archetypes', look, k => houses[k] ?? null, (k, on) => { if (on) hidden.add(k); else hidden.delete(k); return k in houses; }, () => 300);
  await c.ready;
  c.sync([], 0);
  await c.pooled;
  for (let k = 1; k < 30; k++) c.sync([], 0);
  const fallen = Object.keys(houses).map(k => ({ index: Number(k), t: 10, x: null, y: null }));
  // (The camera at one end: the far ones capped straight to their piles.)
  const eye = new THREE.Vector3(0, 400, 0);
  for (let k = 0; k < 120; k++) c.sync(fallen, 10.2 + k * 0.1, eye);
  for (const f of fallen) expect(hidden.has(f.index)).toBe(true);
  // (Every piece at its pile: its bone 3 m down while skinned, or its settled mesh's floor 3 m down.)
  const falls = c.group.children.filter(o => o.name !== 'primer' && o.name !== 'heap pool' && o.name !== 'staged warm-up' && !o.name.endsWith(' cells'));
  let piles = 0;
  for (const g of falls) g.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.face !== 'house') return;
    piles++;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) { expect((m as THREE.SkinnedMesh).skeleton.bones[0]!.position.y).toBeCloseTo(-3, 4); return; }
    m.geometry.computeBoundingBox();
    expect(m.geometry.boundingBox!.min.y).toBeCloseTo(-3, 4);
  });
  expect(piles).toBe(14);
  // (Each bake's insides, its `inside` material, drawn charred: the look's own.)
  let insides = 0;
  for (const g of falls) g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'inside') { insides++; expect(m.material).toBe(look.inside); } });
  expect(insides).toBe(14);
}, 30_000);

test('the settled piles drawn together, taken out on a scrub back to before the fall, together again once fallen again', async () => {
  const { createHouseCollapses, collapseLook } = await import('../../src/render/destruction/collapse');
  const tex = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const trim = { strips: [{ name: 'wall_plaster', v0: 0, v1: 0.5 }, { name: 'roof_clay', v0: 0.5, v1: 1 }], openings: [], tints: {} } as never;
  const look = collapseLook({ albedo: tex(), normal: tex(), orm: tex() } as never, trim);
  const houses: Record<number, { ring: number[]; base: number; top: number; index: number }> = { 7: { ring: box(0, 0, 12, 10), base: 300, top: 309, index: 7 } };
  const c = createHouseCollapses('packed/destruction/archetypes', look, k => houses[k] ?? null, k => k in houses, () => 300);
  await c.ready;
  c.sync([], 0);
  await c.pooled;
  for (let k = 0; k < 160; k++) c.sync([], 100);
  const fallen = [{ index: 7, t: 10, x: null, y: null }];
  const batchOf = () => c.group.getObjectByName('settled piles')!;
  const drawn = () => batchOf().children.reduce((n, o) => n + (o as THREE.Mesh).geometry.drawRange.count, 0);
  const shownPiles = () => c.group.getObjectsByProperty('isMesh', true).filter(o => o.userData.isSettled && o.visible).length;
  // (Its fall over: its pieces settle one a frame, then go into the batch, hidden where they were.)
  for (let k = 0; k < 20; k++) c.sync(fallen, 11 + k);
  for (let k = 0; k < 20; k++) c.sync(fallen, 40);
  expect(drawn()).toBeGreaterThan(0);
  expect(shownPiles()).toBe(0);
  // (Scrubbed back to before its fall: gone from the batch.)
  c.sync([], 5);
  expect(drawn()).toBe(0);
  // (Played on: fallen again, settled again, in the batch again.)
  for (let k = 0; k < 20; k++) c.sync(fallen, 11 + k);
  for (let k = 0; k < 20; k++) c.sync(fallen, 40);
  expect(drawn()).toBeGreaterThan(0);
  expect(shownPiles()).toBe(0);
}, 30_000);
