/**
 * The houses the battle brings down, drawn falling (in the strike video game; the owner, 2026-12-01: the walls and roof
 * break and fall, the dust rises and hangs about ten seconds, the rubble stays). Each building in the snapshot's
 * `fallen` (src/rules/buildings.ts, Battle.fallen) is left out of the village (its hide) and the baked collapses of
 * assets/destruction/house-collapse (the archetype nearest it) stand in its place, as collapsePlan.ts lays them (a
 * building too small for one is blown apart: blowApart.ts), each playing its fall from the
 * moment the rules say it fell (the battle's time less the fall's, so a pause holds it and a faster clock speeds it); its
 * last frame, the rubble, stays. Each piece is the bake's skinned mesh cloned (its geometry shared, its own bones), two
 * draws; the house's faces on the trim sheet the houses are drawn from.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { gltfLoader } from '../look/ktx2';
import type { Footprint } from '../houses/houseShapes';
import type { TrimTextures } from '../houses/houseMaterial';
import type { LoosePuff } from '../units/smoke';
import type { FallenPose } from '../view';
import { ARCHETYPES, collapsePlan, type Archetype, type BakeSize, type CollapsePiece } from './collapsePlan';
import { blowApart, type Burst } from './blowApart';
import { rubbleGround } from './rubbleGround';

/** (For the measures: `?collapseOff=load,pieces,dust,cover,warm,shadow,anim` leaves those parts out, one cost told from another;
 * `?collapseTiming` logs each bake's preparation.) */
const TIMING = new URLSearchParams(globalThis.location?.search ?? '').has('collapseTiming');
const OFF = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('collapseOff') ?? '').split(',').filter(Boolean));

/** The dust: when it starts after the fall begins, s; how long it hangs, s; its puffs a piece; their size (m) from and
 * to; how fast it rises (m/s); its drift with the wind (m/s, x and y); its colour (linear) and density. */
const DUST = { after: 0.6, s: 10, puffs: 18, from: 5, to: 22, rise: 0.9, drift: [0.9, 0.45], colour: [0.5, 0.47, 0.42], density: 0.75 } as const;

/** One piece falling: its bones' mixer and action, the clip's length, s, and where it stands (its middle, its ground,
 * its half reach, m). */
interface Piece { mixer: THREE.AnimationMixer; action: THREE.AnimationAction; duration: number; x: number; y: number; z: number; r: number }
/** A building down: its pieces' group, its pieces (or its burst, blown apart), when it fell (game time, s) and the time
 * last drawn. */
interface Down { group: THREE.Group; pieces: Piece[]; burst: Burst | null; t: number; shown: number }
/** The archetypes' bakes (variants a, b and c) and standing sizes, and the most bones of any (every skeleton is padded
 * to it). */
type Bakes = Record<Archetype, { variants: GLTF[]; size: BakeSize }> & { bones: number };

/** The fallen houses' collapses: their group (in the scene), `sync` (each frame, with the snapshot's fallen and the
 * battle's time), the dust's puffs this frame (for the smoke layer) and how many buildings stand fallen. */
export interface HouseCollapses { group: THREE.Group; sync(fallen: readonly FallenPose[], time: number): void; readonly dust: LoosePuff[]; count(): number; /** Settled once the bakes are loaded (or failed to). */ ready: Promise<void>; /** Settled once their
 * pipelines are built (or the bakes failed): the scene's build waits for it, so they are built behind the table. */ compiled: Promise<void> }

/** The materials the bake's two are replaced by: `house`, its faces on the trim sheet; `core`, the cut faces, timbers and
 * rubble. */
export interface CollapseLook { house: THREE.Material; core: THREE.Material }

/** The look on the houses' trim sheet `t`: the house's faces drawn from it as the chimneys are (the bake's uvs are the
 * sheet's), the cut faces, timbers and rubble a broken brick and plaster. */
export function collapseLook(t: TrimTextures): CollapseLook {
  const house = new THREE.MeshStandardNodeMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.orm, aoMap: t.orm, metalness: 0, side: THREE.DoubleSide });
  const core = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, color: new THREE.Color(0.24, 0.215, 0.19) });
  return { house, core };
}

/** The collapses from the archetypes' bakes under `dir` (`<archetype>_<variant>.glb`), drawn in `look`; `houseOf` the
 * house of a building's index (null: not drawn here), `hide` leaves a building out of the village or puts it back,
 * `groundAt` the drawn ground (where a blown building's fragments land). */
export function houseCollapses(dir: string, look: CollapseLook, houseOf: (index: number) => Footprint | null, hide: (index: number, isHidden: boolean) => boolean, groundAt: (x: number, y: number) => number, compile?: (o: THREE.Object3D) => Promise<unknown>): HouseCollapses {
  // (Loaded behind the battle's start: until they are, a fallen house stands; it falls, from its time, once they are.)
  let bakes: Bakes | null = null;
  const t0 = performance.now();
  const group = new THREE.Group(), downs = new Map<number, Down>(), dust: LoosePuff[] = [], pool = new Map<string, Prepared[]>();
  group.name = 'collapses';
  // (For the checks: the group, read by tools/collapseShots.mjs.)
  (globalThis as unknown as { __collapses?: THREE.Group }).__collapses = group;
  // (Once loaded: a clone of each bake made ready in idle time, and a hidden fall of every archetype played a few frames
  // far under the ground, so the first real fall finds its pipelines built (shadows too) and its dust's buffers grown.)
  let warm: Down | null = null, warmFrames = -1;
  let compiledNow: () => void = () => undefined;
  const compiled = new Promise<void>(done => { compiledNow = done; });
  const ready = (OFF.has('load') ? new Promise<Bakes>(() => undefined) : loadBakes(dir)).then(async b => {
    bakes = b;
    console.info(`collapses: the bakes loaded in ${Math.round(performance.now() - t0)} ms`);
    fillPool(b, pool, look);
    if (OFF.has('warm')) { compiledNow(); return; }
    const t2 = performance.now();
    warm = { group: new THREE.Group(), pieces: [], burst: null, t: 0, shown: -1 };
    group.add(warm.group);
    await warmUp(warm, b, look, compile, () => { console.info(`collapses: compiled in ${Math.round(performance.now() - t2)} ms`); compiledNow(); });
    warmFrames = WARM.frames;
    console.info(`collapses: warmed in ${Math.round(performance.now() - t2)} ms`);
  }, e => { compiledNow(); console.warn(`the houses' collapses did not load, fallen houses left standing: ${String(e)}`); });
  let seen: readonly FallenPose[] | null = null;
  const reconcile = (fallen: readonly FallenPose[]) => {
    const now = new Set<number>();
    for (const f of fallen) {
      now.add(f.index);
      if (downs.has(f.index)) continue;
      const house = houseOf(f.index), down: Down = { group: new THREE.Group(), pieces: [], burst: null, t: f.t, shown: -1 };
      downs.set(f.index, down);
      if (!house || !hide(f.index, true)) continue;
      placeDown(down, house, f, bakes!, look, groundAt, pool);
      group.add(down.group);
    }
    for (const [index, down] of downs) if (!now.has(index)) { hide(index, false); group.remove(down.group); freeGround(down); downs.delete(index); }
  };
  return {
    group, dust, ready, compiled, count: () => downs.size,
    sync(fallen, time) {
      if (!bakes) return;
      if (fallen !== seen) { const t1 = performance.now(), before = downs.size; seen = fallen; reconcile(fallen); if (downs.size > before) console.info(`collapses: ${downs.size - before} building(s) placed in ${(performance.now() - t1).toFixed(1)} ms`); }
      dust.length = 0;
      // (The warm-up's last frames: every bake drawn at once, its dust risen, then gone.)
      if (warm && warmFrames > 0) playDown(warm, WARM.at + warmFrames-- * 0.1, dust);
      else if (warm && warmFrames === 0) { group.remove(warm.group); freeGround(warm); warm = null; }
      for (const down of downs.values()) playDown(down, time - down.t, dust);
    },
  };
}

/** `down`'s ground cover's geometry freed (its own; the bakes' geometry is shared and stays). */
function freeGround(down: Down): void {
  down.group.traverse(o => { if (o.name === 'rubble ground') (o as THREE.Mesh).geometry.dispose(); });
}

/** The bakes of every archetype under `dir`, and each one's standing size (its first variant's box at rest). */
async function loadBakes(dir: string): Promise<Bakes> {
  const entries = await Promise.all(ARCHETYPES.map(async name => {
    const variants = await Promise.all(['a', 'b', 'c'].map(v => gltfLoader().loadAsync(`${dir}/${name}_${v}.glb`)));
    return [name, { variants, size: sizeOf(variants[0]!.scene) }] as const;
  }));
  // (The most bones of any bake: every skeleton padded to it, one skinned shader for all.)
  let bones = 0;
  for (const [, { variants }] of entries) for (const g of variants) g.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) bones = Math.max(bones, m.skeleton.bones.length); });
  return { ...(Object.fromEntries(entries) as Record<Archetype, { variants: GLTF[]; size: BakeSize }>), bones };
}

/** A bake's standing size: the box of its meshes at rest (three's axes). A skinned mesh's box with its bones at rest
 * (its bind matrices carry the meshopt quantisation's scale: its raw vertices' box is in quantised units). */
export function sizeOf(scene: THREE.Object3D): BakeSize {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(), part = new THREE.Box3();
  scene.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) { m.skeleton.update(); m.computeBoundingBox(); part.copy(m.boundingBox!); } else { m.geometry.computeBoundingBox(); part.copy(m.geometry.boundingBox!); }
    box.union(part.applyMatrix4(m.matrixWorld));
  });
  return { cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2, length: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y };
}

/** `down`'s pieces built for `house`, fallen as `f`: each its archetype's bake of its variant, stretched to its piece
 * and its height, turned and set on the house's lowest ground; or, too small for a bake, its burst. */
function placeDown(down: Down, house: Footprint, f: FallenPose, bakes: Bakes, look: CollapseLook, groundAt: (x: number, y: number) => number, pool?: Map<string, Prepared[]>): void {
  const base = house.ground?.min ?? house.base, sizes = Object.fromEntries(ARCHETYPES.map(n => [n, bakes[n].size])) as Record<Archetype, BakeSize>;
  const plan = collapsePlan(house, f.x === null || f.y === null ? null : { x: f.x, y: f.y }, sizes);
  // (The ground it leaves: dirt and scorch over its outline, not the floor the ground's shading paints there.)
  if (!OFF.has('cover')) down.group.add(rubbleGround(house.ring, groundAt));
  if (!plan.length) {
    down.burst = blowApart(house.ring, house.top - house.base, groundAt, look.core, f.index);
    down.group.add(down.burst.mesh);
    return;
  }
  let late = 0;
  for (const p of OFF.has('pieces') ? [] : plan) {
    const key = `${p.archetype}_${p.variant}`, ready = pool?.get(key)?.pop(), size = bakes[p.archetype].size;
    if (pool) setTimeout(() => (pool.get(key) ?? pool.set(key, []).get(key)!).push(prepare(bakes, p.archetype, p.variant, look)), 0);
    // (One the pool lacks (a big building takes several of one bake) made a frame apart after this one, not all now.)
    if (ready) stand(down, p, ready, size, base);
    else setTimeout(() => stand(down, p, prepare(bakes, p.archetype, p.variant, look), size, base), WARM.gapMs * ++late);
  }
}

/** Piece `p` of `down` stood from `ready`, stretched, turned and set on the ground `base`. */
function stand(down: Down, p: CollapsePiece, ready: Prepared, size: BakeSize, base: number): void {
  const holder = new THREE.Group();
  // (Its box's middle on the piece's: the L's is off its origin.)
  ready.root.scale.set(p.sx, p.sy, p.sz);
  ready.root.position.set(-size.cx * p.sx, 0, -size.cz * p.sz);
  holder.add(ready.root);
  holder.position.set(p.cx, base, -p.cy);
  holder.rotation.y = p.turn;
  down.group.add(holder);
  // (Joined late, it takes up its fall where the others are: the pose is the time's, not the piece's.)
  down.shown = -1;
  down.pieces.push({ mixer: ready.mixer, action: ready.action, duration: ready.duration, x: p.cx, y: p.cy, z: base, r: (Math.max(size.length * p.sx, size.depth * p.sz)) / 2 });
}

/** `m`'s skeleton made `count` bones long with idle bones at the end (none of its vertices names them): three's
 * skinning writes the bone count into the shader, so seven archetypes of seven counts made seven times the pipelines,
 * each built in the battle (120 to 200 ms a frame on the 5080); padded alike, every bake shares one. */
function padSkeleton(m: THREE.SkinnedMesh, count: number): void {
  const bones = m.skeleton.bones, inverses = m.skeleton.boneInverses;
  if (bones.length >= count) return;
  const idle = Array.from({ length: count - bones.length }, () => new THREE.Bone());
  m.skeleton = new THREE.Skeleton([...bones, ...idle], [...inverses, ...idle.map(() => new THREE.Matrix4())]);
}

/** A bake made ready to stand: its skinned mesh cloned (geometry shared, its own bones) in `look`'s materials, its
 * mixer and its fall's action at its start. */
interface Prepared { root: THREE.Object3D; mixer: THREE.AnimationMixer; action: THREE.AnimationAction; duration: number }

/** Archetype `name`'s bake of `variant` made ready (Prepared). */
function prepare(bakes: Bakes, name: Archetype, variant: 'a' | 'b' | 'c', look: CollapseLook): Prepared {
  const t0 = performance.now(), bake = bakes[name].variants['abc'.indexOf(variant)]!, root = cloneSkinned(bake.scene), t1 = performance.now();
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) padSkeleton(m, bakes.bones);
    m.material = (m.material as THREE.Material).name === 'core' ? look.core : look.house;
    m.castShadow = !OFF.has('shadow');
    m.receiveShadow = true;
    m.frustumCulled = false;
  });
  const mixer = new THREE.AnimationMixer(root), clip = bake.animations.find(c => c.name === 'collapse') ?? bake.animations[0]!, action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  if (TIMING) console.info(`collapses: ${name}_${variant} cloned in ${(t1 - t0).toFixed(1)} ms, bound in ${(performance.now() - t1).toFixed(1)} ms`);
  return { root, mixer, action, duration: clip.duration };
}

/** Two ready clones of every bake in `pool` (a big building takes several of one), made one a task (in idle time, not
 * all in one frame). */
function fillPool(bakes: Bakes, pool: Map<string, Prepared[]>, look: CollapseLook): void {
  const keys = [1, 2].flatMap(() => ARCHETYPES.flatMap(n => (['a', 'b', 'c'] as const).map(v => [n, v] as const)));
  const next = (k: number) => { if (k >= keys.length) return; const [n, v] = keys[k]!; (pool.get(`${n}_${v}`) ?? pool.set(`${n}_${v}`, []).get(`${n}_${v}`)!).push(prepare(bakes, n, v, look)); setTimeout(() => next(k + 1), 0); };
  setTimeout(() => next(0), 0);
}

/** The warm-up: how many frames it plays all at once, the time into the fall it shows (s, the dust risen), how far
 * under the ground it stands (m), and the wait between its pieces (ms, a frame or two). */
const WARM = { frames: 4, at: 1.2, under: 5000, gapMs: 40 } as const;

/** The warm-up laid into `down` (in the scene, far under the ground): first one piece, a cover and a burst, precompiled
 * with `compile` (every bake shares their pipelines: padSkeleton), `onCompiled` told; then every other bake, every
 * archetype in each variant (each its own geometry), added a frame apart, so their uploads fall one to a frame. Never
 * culled, though far under the ground: every pass, shadows too, draws it. */
async function warmUp(down: Down, bakes: Bakes, look: CollapseLook, compile: ((o: THREE.Object3D) => Promise<unknown>) | undefined, onCompiled: () => void): Promise<void> {
  const z = -WARM.under, frame = () => new Promise(done => setTimeout(done, WARM.gapMs));
  const put = (o: THREE.Object3D) => { o.traverse(q => { q.frustumCulled = false; }); down.group.add(o); return o; };
  const piece = (k: number, name: Archetype, j: number, v: 'a' | 'b' | 'c') => {
    const ready = prepare(bakes, name, v, look), holder = new THREE.Group();
    holder.add(ready.root);
    holder.position.set(k * 40, z, j * 40);
    down.pieces.push({ mixer: ready.mixer, action: ready.action, duration: ready.duration, x: k * 40, y: -j * 40, z, r: 10 });
    return put(holder);
  };
  down.burst = blowApart([0, 0, 3, 0, 3, 3, 0, 3], 2.5, () => z, look.core, 1);
  const first = [piece(0, ARCHETYPES[0], 0, 'a'), put(rubbleGround([0, 0, 10, 0, 10, 10, 0, 10], () => z)), put(down.burst.mesh)];
  await Promise.all(first.map(o => compile?.(o).catch(() => undefined)));
  onCompiled();
  for (const [k, name] of ARCHETYPES.entries()) {
    for (const [j, v] of (['a', 'b', 'c'] as const).entries()) {
      if (k === 0 && j === 0) continue;
      piece(k, name, j, v);
      await frame();
    }
  }
}

/** `down` drawn `t` s into its fall (before it, standing whole): its pieces posed (only while the pose changes) and its
 * dust added to `dust`. */
function playDown(down: Down, t: number, dust: LoosePuff[]): void {
  const at = Math.max(0, t);
  for (const p of down.pieces) {
    const shown = Math.min(at, p.duration);
    if (shown === Math.min(down.shown, p.duration)) continue;
    p.action.time = OFF.has('anim') ? 0 : shown;
    p.mixer.update(0);
  }
  if (down.burst && at !== down.shown) down.burst.at(t);
  down.shown = at;
  if (!OFF.has('dust')) for (const p of down.pieces) dustOf(p, t - DUST.after, dust);
}

/** The dust of piece `p`, `a` s after it starts: puffs from the heap, rising slowly, drifting, spreading and thinning
 * over DUST.s. */
function dustOf(p: Piece, a: number, dust: LoosePuff[]): void {
  if (a < 0 || a > DUST.s) return;
  const f = a / DUST.s, spread = 0.6 + 0.8 * Math.sqrt(f), size = DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), density = DUST.density * (1 - f) ** 0.7;
  for (let k = 0; k < DUST.puffs; k++) {
    const u = seeded(k, p.x), w = seeded(k + 101, p.y), turn = u * Math.PI * 2, reach = p.r * (0.3 + 1.4 * w) * spread;
    dust.push({ x: p.x + Math.cos(turn) * reach + DUST.drift[0] * a, y: p.y + Math.sin(turn) * reach + DUST.drift[1] * a, z: p.z + 1 + DUST.rise * a * (0.4 + w), size, f, colour: DUST.colour, density, seed: (u + w) % 1 });
  }
}

/** A seeded number in 0 … 1 from a puff and a place. */
function seeded(k: number, at: number): number {
  const v = Math.sin(k * 12.9898 + at * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
