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
import type { HousePaint, Trim } from '../houses/houseShapes';
import { bandsOf, charredCore, charredInside, painter, type Bands, type PaintData, type Painter } from './collapsePaint';
import type { LoosePuff } from '../units/smoke';
import type { FallenPose } from '../view';
import { ARCHETYPES, collapsePlan, type Archetype, type BakeSize, type CollapsePiece } from './collapsePlan';
import { blowApart, type Burst } from './blowApart';
import { rubbleGround } from './rubbleGround';
import { HEAP, collapseHeap, heapHeight, rise, type Heap } from './collapseHeap';
import { heapPool, type HeapPool } from './heapPool';
import { settle, settledMesh } from './settle';
import { boneClip, pose, type BoneClip } from './boneClip';
import { ringArea } from '../houses/houseShapes';
import type { StagePose } from './houseStages';
import type { FirePoint } from '../units/houseFlames';
import { ONE_BLOW_S, loadStaged, sideOf, stagedClipAt, stagesOf, type StagedBakes, type StagedTimes } from './stagedFalls';

/** (For the measures: `?collapseOff=load,pool,pieces,dust,cover,heap,settle,warm,shadow,anim` leaves those parts out, one cost told from another;
 * `?collapseTiming` logs each bake's preparation.) */
const TIMING = new URLSearchParams(globalThis.location?.search ?? '').has('collapseTiming');
const OFF = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('collapseOff') ?? '').split(',').filter(Boolean));

/** The dust: when it starts after the fall begins, s; how long it hangs, s; a building's puffs at most, all buildings' at most and a piece's at least; their size (m) from and
 * to; how fast it rises (m/s); its drift with the wind (m/s, x and y); its colour (linear) and density. */
const DUST = { after: 0.6, s: 10, most: 36, all: 72, least: 6, from: 5, to: 22, rise: 0.9, drift: [0.9, 0.45], colour: [0.5, 0.47, 0.42], density: 0.75 } as const;

/** One piece falling: its bones' clip (boneClip.ts), the clip's length, s, and where it stands (its middle, its ground,
 * its half reach, m). */
interface Piece { clip: BoneClip; duration: number; x: number; y: number; z: number; r: number; /** Its fall's start after the building's, s, and the time last posed (-1: never). */ delay: number; shown: number;
  /** Its bake's root (its skinned meshes), and whether it has settled into still meshes (settle.ts). */ root?: THREE.Object3D; isSettled?: boolean;
  /** A staged bake's stages before the collapse (stagedFalls.ts), and the clip and time last posed. */ stages?: { damaged: BoneClip; burning: BoneClip; posed: string };
  /** A staged bake's fire points (fire_0 the blown wall, fire_1 the crumbling gable, fire_2 the roof's hole). */ fires?: THREE.Object3D[] }
/** A building down: its pieces' group, its pieces (or its burst, blown apart), when it fell (game time, s) and the time
 * last drawn. */
interface Down { group: THREE.Group; pieces: Piece[]; burst: Burst | null; t: number; shown: number; /** Its house faces' paint (its look), one an archetype (the painter's one material reads it from each mesh). */ paints?: Map<Archetype, PaintData>; painted?: THREE.Material;
  /** A big building's heap (collapseHeap.ts), the pool its pieces go to, and whether they have. */ heap?: Heap & { pool: HeapPool | null; isHeaped: boolean };
  /** A staged building (stagedFalls.ts): its stages' times, and whether it has fallen (`t` its fall's time then; till
   * then Infinity). */ staged?: StagedTimes & { isFallen: boolean };
  /** Whether the village left its house out (false: it draws no such house; unset: not yet). */ hidden?: boolean }
/** The archetypes' bakes (variants a, b and c) and standing sizes, and the most bones of any (every skeleton is padded
 * to it). */
type Bakes = Record<Archetype, { variants: GLTF[]; size: BakeSize; bands: Bands }> & { bones: number };

/** The fallen houses' collapses: their group (in the scene), `sync` (each frame, with the snapshot's fallen and the
 * battle's time), the dust's puffs this frame (for the smoke layer) and how many buildings stand fallen. */
export interface HouseCollapses { group: THREE.Group; /** Each frame: the snapshot's fallen, the battle's time and the camera's place (three's axes; the farthest pieces past
 * LIVE.most falling at once settle at once). */ sync(fallen: readonly FallenPose[], time: number, eye?: THREE.Vector3, staged?: readonly StagePose[]): void;
  /** The staged houses' fire points burning this frame (houseFlames.ts), made by sync. */ readonly fires: FirePoint[];
  /** A staged house's roof hole (the area's frame, m; z its height, three's y), where its smoke rises, or null. */ openingOf(index: number): { x: number; y: number; z: number } | null; readonly dust: LoosePuff[]; count(): number; /** Settled once the bakes are loaded and the warm-up stands (or they failed): the scene's build waits
 * for it, so the view's warm-up behind the table builds them with the world. */ ready: Promise<void>;
  /** Settled once the ready clones made in idle time from the first sync on (fillPool) are all made (at once with
   * `?collapseOff=pool`): what a check waits on, not the wall clock. */ pooled: Promise<void> }

/** The materials the bake's two are replaced by: `house`, its faces on the trim sheet; `core`, the cut faces, timbers and
 * rubble. */
export interface CollapseLook { house: THREE.Material; core: THREE.Material;
  /** A staged bake's insides (its walls' inner sides, the roof's undersides, the attic floor, the battens: its `inside`
   * material), charred on the sheet's own grain (collapsePaint.ts charredInside). */ inside: THREE.Material; /** The trim sheet's description and the
 * painter of a fallen house's own look (collapsePaint.ts), when the village gives it. */ trim?: Trim; paint?: Painter;
  /** The trim sheet's colour and the rubble kit (#383's), for a big building's heap (collapseHeap.ts), when loaded. */
  albedo?: THREE.Texture; kit?: readonly THREE.BufferGeometry[] }

/** The look on the houses' trim sheet `t`: the house's faces drawn from it as the chimneys are (the bake's uvs are the
 * sheet's), the cut faces, timbers and rubble a broken brick and plaster. */
export function collapseLook(t: TrimTextures, trim?: Trim, kit?: readonly THREE.BufferGeometry[]): CollapseLook {
  const house = new THREE.MeshStandardNodeMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.orm, aoMap: t.orm, metalness: 0, side: THREE.DoubleSide });
  const core = charredCore(), inside = charredInside(t.albedo);
  return { house, core, inside, albedo: t.albedo, ...(trim ? { trim, paint: painter(t, trim) } : {}), ...(kit ? { kit } : {}) };
}

/** The collapses from the archetypes' bakes under `dir` (`<archetype>_<variant>.glb`), drawn in `look`; `houseOf` the
 * house of a building's index (null: not drawn here), `hide` leaves a building out of the village or puts it back,
 * `groundAt` the drawn ground (where a blown building's fragments land). */
export function houseCollapses(dir: string, look: CollapseLook, houseOf: (index: number) => Footprint | null, hide: (index: number, isHidden: boolean) => boolean, groundAt: (x: number, y: number) => number, paintOf: (index: number) => HousePaint | null = () => null): HouseCollapses {
  // (Loaded behind the battle's start: until they are, a fallen house stands; it falls, from its time, once they are.)
  let bakes: Bakes | null = null;
  const t0 = performance.now();
  const group = new THREE.Group(), downs = new Map<number, Down>(), dust: LoosePuff[] = [], pool = new Map<string, Prepared[]>();
  // (Each clone made for the pool drawn once under the ground, a frame, as it is made: its bones' buffer and bindings
  // made then, not on the fall.)
  const primer = new THREE.Group(), primed: THREE.Object3D[] = [];
  primer.position.y = -WARM.under;
  primer.name = 'primer';
  group.add(primer);
  const prime = (ready: Prepared) => { primer.add(ready.root); primed.push(ready.root); return ready; };
  // (Every heap's kit pieces and stubs in one pool, made once.)
  const rubble = look.kit && look.albedo ? heapPool(look.kit, look.albedo) : null;
  if (rubble) group.add(rubble.group);
  group.name = 'collapses';
  // (For the checks: the group, read by tools/collapseShots.mjs.)
  (globalThis as unknown as { __collapses?: THREE.Group }).__collapses = group;
  // (For the checks: each building fallen or staged, whether it has its collapse (pieces or a burst), a house drawn here,
  // and its house left out of the village, read by the shots' tools.)
  (globalThis as unknown as { __collapseReport?: () => unknown }).__collapseReport = () => [...(seen ?? [])].map(f => { const d = downs.get(f.index); return { i: f.index, t: f.t, down: !!d, house: !!houseOf(f.index), pieces: d?.pieces.length ?? 0, burst: !!d?.burst, hidden: d?.hidden ?? null, staged: !!d?.staged }; });
  // (Once loaded: two clones of each bake made ready in idle time, and the warm-up (warmUp) stood far under the ground,
  // so the first real fall finds its pipelines built, its geometry uploaded and its dust's buffers grown.)
  let warm: Down | null = null, warmFrames = -1, warmNext = -1, isFilling = false;
  const ready = (OFF.has('load') ? new Promise<Bakes>(() => undefined) : loadBakes(dir, look.trim)).then(b => {
    bakes = b;
    console.info(`collapses: the bakes loaded in ${Math.round(performance.now() - t0)} ms`);
    // (The pool filled from the battle's first frame (sync), not behind the table: each clone drawn once as it is made,
    // which the view's warm-up behind the table drew too, 42 skinned clones costing its build 20 s.)
    if (OFF.has('warm')) return;
    warm = { group: new THREE.Group(), pieces: [], burst: null, t: 0, shown: -1 };
    warmUp(warm, b, look, rubble);
    group.add(warm.group);
    warmFrames = WARM.frames;
    warmNext = 0;
  }, e => { console.warn(`the houses' collapses did not load, fallen houses left standing: ${String(e)}`); });
  // (The staged bakes, loaded after the collapses: until they are, or if they fail, a damaged house stands sooted.)
  let staged: StagedBakes | null = null;
  void ready.then(() => (bakes && !OFF.has('staged') ? loadStaged(dir) : null)).then(b => { staged = b; }, e => { console.warn(`the houses' staged falls did not load, damaged houses stand whole: ${String(e)}`); });
  const stageMap = new Map<number, StagedTimes>(), fallenAt = new Map<number, FallenPose>();
  let poolDone: () => void = () => undefined;
  const pooled = new Promise<void>(done => { poolDone = done; });
  let seen: readonly FallenPose[] | null = null;
  // (The work a fall brings, a queue of jobs done one a frame (each puts something new on the screen, whose first draw
  // costs: four big buildings placed at once made a frame of 31 ms, a building a frame still 18 to 26 ms): first every
  // building's first piece (the house hidden with it), so a blow's buildings start a frame apart, a ripple the flash
  // and the dust hide; then their other pieces, their ground's cover, their heaps and the clones refilling the pool.)
  const places: (() => void)[] = [], firsts: (() => void)[] = [], chores: (() => void)[] = [], later = (job: () => void) => { chores.push(job); }, soon = (job: () => void) => { firsts.push(job); };
  // (The placings, which draw nothing, all at once; then one drawing job.)
  const runChores = () => { for (const job of places.splice(0)) job(); (firsts.shift() ?? chores.shift())?.(); };
  const place = (f: FallenPose, down: Down) => () => {
    const house = houseOf(f.index);
    if (!downs.has(f.index) || !house) return;
    placeDown(down, house, f, bakes!, look, groundAt, pool, paintOf(f.index), rubble, { later, soon, prime, hide: () => { down.hidden = hide(f.index, true); } });
    group.add(down.group);
  };
  const reconcile = (fallen: readonly FallenPose[]) => {
    const now = new Set<number>();
    for (const f of fallen) {
      now.add(f.index);
      const was = downs.get(f.index);
      // (A staged building falling: its collapse played on from its burning pose, its ground and heap from now.)
      if (was?.staged && !was.staged.isFallen) { was.staged.isFallen = true; was.t = f.t; const house = houseOf(f.index); if (house) groundJobs(was, house, f, look, groundAt, paintOf(f.index), rubble, later); continue; }
      if (was) continue;
      const down: Down = { group: new THREE.Group(), pieces: [], burst: null, t: f.t, shown: -1 };
      downs.set(f.index, down);
      places.push(place(f, down));
    }
    for (const [index, down] of downs) if (!now.has(index) && !(down.staged && !down.staged.isFallen)) { hide(index, false); group.remove(down.group); freeGround(down); downs.delete(index); }
    // (None fallen (a new battle): the pool's rooms free again.)
    if (!downs.size) rubble?.reset();
  };
  // (Each frame: the buildings staged and not fallen stood in their staged bakes from their first stage; one no longer
  // staged nor fallen (a scrub back, a new battle) stands whole again.)
  const reconcileStaged = (list: readonly StagePose[], time: number) => {
    stagesOf(list, time, stageMap);
    for (const [index, st] of stageMap) {
      const down = downs.get(index), f = fallenAt.get(index);
      if (down?.staged) { down.staged.tB = st.tB; continue; }
      if (down || !staged || (f && f.t - st.tD < ONE_BLOW_S)) continue;
      const house = houseOf(index);
      if (!house) continue;
      const fresh: Down = { group: new THREE.Group(), pieces: [], burst: null, t: Infinity, shown: -1, staged: { ...st, isFallen: false } };
      downs.set(index, fresh);
      const bakesNow = bakes!, stagedNow = staged;
      places.push(() => { if (downs.get(index) !== fresh) return; if (!placeStaged(fresh, house, st.hit, bakesNow, stagedNow, look, paintOf(index), { later, soon, prime, hide: () => { fresh.hidden = hide(index, true); } })) { downs.delete(index); return; } group.add(fresh.group); });
    }
    for (const [index, down] of downs) if (down.staged && !down.staged.isFallen && !stageMap.has(index)) { hide(index, false); group.remove(down.group); downs.delete(index); }
  };
  const fires: FirePoint[] = [], spot = new THREE.Vector3();
  return {
    group, dust, ready, pooled, fires, count: () => downs.size,
    openingOf(index) {
      const p = downs.get(index)?.pieces.find(q => q.fires?.length);
      const hole = p?.fires?.find(o => o.name === 'fire_2') ?? p?.fires?.[0];
      if (!hole) return null;
      hole.getWorldPosition(spot);
      return { x: spot.x, y: -spot.z, z: spot.y };
    },
    sync(fallen, time, eye, stagedList = []) {
      if (!bakes) return;
      if (!isFilling) { isFilling = true; if (OFF.has('pool')) poolDone(); else fillPool(bakes, pool, look, prime, poolDone); }
      if (fallen !== seen) { seen = fallen; fallenAt.clear(); for (const f of fallen) fallenAt.set(f.index, f); reconcile(fallen); }
      if (stagedList.length || stageMap.size) reconcileStaged(stagedList, time);
      // (Clones drawn once under the ground leave it.)
      for (const r of primed.splice(0)) if (r.parent === primer) primer.remove(r);
      if (places.length || firsts.length || chores.length) runChores();
      dust.length = 0;
      // (The warm-up: its bakes one a frame, then its last frames, every bake drawn at once, its dust risen, then gone.)
      if (warm && warmNext >= 0) { if (!warmRest(warm, bakes, look, ++warmNext)) warmNext = -1; } else if (warm && warmFrames > 0) playDown(warm, WARM.at + warmFrames-- * 0.1, dust);
      else if (warm && warmFrames === 0) { group.remove(warm.group); freeGround(warm); warm = null; if (!downs.size) rubble?.reset(); }
      // (The dust shared among the buildings raising it: DUST.all puffs at most in all.)
      let dusty = 0;
      for (const down of downs.values()) { const a = time - down.t - DUST.after; if (a >= 0 && a <= DUST.s && down.pieces.length) dusty++; }
      const share = Math.floor(Math.min(DUST.most, DUST.all / Math.max(1, dusty)));
      fires.length = 0;
      for (const down of downs.values()) {
        if (down.staged && !down.staged.isFallen) { poseStaged(down, time); firesOf(down, time, fires); continue; }
        playDown(down, time - down.t, dust, share);
        // (A burnt house's pile glowing on, dying out.)
        if (down.staged?.tB != null) { const heat = Math.max(0, 1 - (time - down.t) / EMBERS.die); down.paints?.forEach(p => { p.heat = heat; }); }
      }
      // (One piece whose fall is over settled into still meshes a frame: the GPU skins only what falls; past LIVE.most
      // falling at once, the farthest from the camera skip to their piles.)
      if (!OFF.has('settle')) { settleOne(downs.values()); if (eye) capLive(downs.values(), eye); }
    },
  };
}

/** `down`'s ground cover's and heap's geometry freed (the bakes' geometry and every material are shared and stay). */
function freeGround(down: Down): void {
  down.group.traverse(o => { if (o.name === 'rubble ground') (o as THREE.Mesh).geometry.dispose(); });
  down.heap?.mound.geometry.dispose();
}

/** The staged bakes' fire points: each its size, m, and whether it smoulders from damaged on (else it burns only once
 * its house burns). */
const FIRES = [{ name: 'fire_0', size: 9, smoulders: false }, { name: 'fire_1', size: 12, smoulders: false }, { name: 'fire_2', size: 10, smoulders: true }] as const;
/** A smouldering roof hole's size and strength. */
const SMOULDER = { size: 4.5, heat: 0.4 } as const;

/** A burning house's embers: how long they take to kindle, and to die out in its pile once it has fallen, s. */
const EMBERS = { kindle: 2, die: 30 } as const;

/** The most pieces falling (skinned, animated) at once; past them, the farthest from the camera settle straight into
 * their piles, one a frame (a Mk 84 levels a block: four big buildings at once made frames of 17 to 24 ms). */
const LIVE = { most: 8 } as const;

/** Past LIVE.most pieces of `downs` still falling, the one farthest from `eye` posed at its fall's end and settled. */
function capLive(downs: Iterable<Down>, eye: THREE.Vector3): void {
  const live: Piece[] = [];
  for (const down of downs) if (!down.staged || down.staged.isFallen) for (const p of down.pieces) if (!p.isSettled && p.root && p.shown < p.duration) live.push(p);
  if (live.length <= LIVE.most) return;
  const far = live.reduce((a, b) => (Math.hypot(b.x - eye.x, -b.y - eye.z) > Math.hypot(a.x - eye.x, -a.y - eye.z) ? b : a));
  pose(far.clip, far.duration);
  far.shown = far.duration;
  settle(far.root!);
  far.isSettled = true;
}

/** The first piece of `downs` whose fall is over and that is still skinned, settled (settle.ts). */
function settleOne(downs: Iterable<Down>): void {
  for (const down of downs) {
    if (down.staged && !down.staged.isFallen) continue;
    for (const p of down.pieces) {
      if (p.isSettled || !p.root || p.shown < p.duration) continue;
      const t0 = performance.now();
      settle(p.root);
      if (TIMING) console.info(`collapses: a piece settled in ${(performance.now() - t0).toFixed(1)} ms`);
      p.isSettled = true;
      return;
    }
  }
}

/** The bakes of every archetype under `dir`, and each one's standing size (its first variant's box at rest). */
async function loadBakes(dir: string, trim?: Trim): Promise<Bakes> {
  const entries = await Promise.all(ARCHETYPES.map(async name => {
    const variants = await Promise.all(['a', 'b', 'c'].map(v => gltfLoader().loadAsync(`${dir}/${name}_${v}.glb`)));
    return [name, { variants, size: sizeOf(variants[0]!.scene), bands: trim ? bandsOf(trim, houseUvs(variants[0]!.scene)) : NO_BANDS }] as const;
  }));
  // (The most bones of any bake: every skeleton padded to it, one skinned shader for all.)
  let bones = 0;
  for (const [, { variants }] of entries) for (const g of variants) g.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) bones = Math.max(bones, m.skeleton.bones.length); });
  return { ...(Object.fromEntries(entries) as Record<Archetype, { variants: GLTF[]; size: BakeSize; bands: Bands }>), bones };
}

/** No bands (no trim description: the bakes as they are). */
const NO_BANDS: Bands = { wallA: [-1, -1], wallB: [-1, -1], roof: [-1, -1] };

/** The uv pairs of a bake's house faces (its `house` material's mesh), a face's first corner each. */
export function houseUvs(scene: THREE.Object3D): number[] {
  const out: number[] = [];
  scene.traverse(o => {
    const m = o as THREE.Mesh, uv = m.isMesh && (m.material as THREE.Material).name === 'house' ? m.geometry.getAttribute('uv') : null;
    if (!uv) return;
    const idx = m.geometry.index;
    for (let k = 0; k < (idx ? idx.count : uv.count); k += 3) { const i = idx ? idx.getX(k) : k; out.push(uv.getX(i), uv.getY(i)); }
  });
  return out;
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
function placeDown(down: Down, house: Footprint, f: FallenPose, bakes: Bakes, look: CollapseLook, groundAt: (x: number, y: number) => number, pool?: Map<string, Prepared[]>, paint: HousePaint | null = null, rubble: HeapPool | null = null, jobs: Jobs = NOW): void {
  const { later, soon, prime } = jobs;
  const base = house.ground?.min ?? house.base, sizes = Object.fromEntries(ARCHETYPES.map(n => [n, bakes[n].size])) as Record<Archetype, BakeSize>;
  const plan = collapsePlan(house, f.x === null || f.y === null ? null : { x: f.x, y: f.y }, sizes);
  if (!plan.length) {
    if (!OFF.has('cover')) later(() => down.group.add(rubbleGround(house.ring, groundAt)));
    soon(() => { jobs.hide(); down.burst = blowApart(house.ring, house.top - house.base, groundAt, look.core, f.index); down.group.add(down.burst.mesh); });
    return;
  }
  groundJobs(down, house, f, look, groundAt, paint, rubble, later);
  paintDown(down, plan, bakes, look, paint, base);
  for (const [k, p] of (OFF.has('pieces') ? [] : plan).entries()) {
    const key = `${p.archetype}_${p.variant}`, size = bakes[p.archetype].size;
    // (Each piece a job of its own, its clone the pool's if it has one; the first ahead of other buildings' work, the
    // house hidden with it.)
    const job = () => { if (k === 0) jobs.hide(); stand(down, p, pool?.get(key)?.pop() ?? prepare(bakes, p.archetype, p.variant, look), size, base); };
    if (k === 0) soon(job); else later(job);
    if (pool) later(() => (pool.get(key) ?? pool.set(key, []).get(key)!).push(prime(prepare(bakes, p.archetype, p.variant, look))));
  }
}

/** The ground a fall leaves (dirt and scorch over its outline, not the floor the ground's shading paints there) and a
 * big building's heap, rising as it falls, in its own look: `later` jobs. */
function groundJobs(down: Down, house: Footprint, f: FallenPose, look: CollapseLook, groundAt: (x: number, y: number) => number, paint: HousePaint | null, rubble: HeapPool | null, later: (job: () => void) => void): void {
  if (!OFF.has('cover')) later(() => down.group.add(rubbleGround(house.ring, groundAt)));
  const high = heapHeight(ringArea(house.ring).area);
  if (high > 0 && look.kit && look.trim && look.albedo && !OFF.has('heap')) {
    const pairs = Array.from({ length: house.ring.length / 2 }, (_, k) => [house.ring[2 * k]!, house.ring[2 * k + 1]!] as [number, number]), { albedo, trim } = look;
    later(() => { down.heap = { ...collapseHeap(albedo, trim, paint, pairs, high, groundAt, f.index), pool: rubble, isHeaped: false }; down.group.add(down.heap.mound); });
  }
}

/** `down`'s own look for `plan`: its walls' and roof's strips and tints on the bakes' faces (one an archetype), soot
 * toward the building's middle. */
function paintDown(down: Down, plan: readonly CollapsePiece[], bakes: Bakes, look: CollapseLook, paint: HousePaint | null, base: number): void {
  const reach = Math.max(...plan.map(p => Math.hypot(p.cx - plan[0]!.cx, p.cy - plan[0]!.cy)), 0) + 8, mid = plan.reduce((m, p) => m.add(new THREE.Vector3(p.cx / plan.length, 0, -p.cy / plan.length)), new THREE.Vector3());
  mid.y = base;
  const paints = new Map<Archetype, PaintData>();
  if (look.paint) for (const p of plan) if (!paints.has(p.archetype)) paints.set(p.archetype, look.paint.dataFor(bakes[p.archetype].bands, paint, mid, reach));
  down.paints = paints;
  down.painted = look.paint?.material;
}

/** A staged building's pieces stood for `house`, damaged by a blow at `hit`: each its archetype's staged bake for the
 * side the hit came from, made ready one a job (the house hidden with the first); false when the house is too small for
 * a bake (it stands, sooted, and is blown apart when it falls). */
function placeStaged(down: Down, house: Footprint, hit: { x: number; y: number } | null, bakes: Bakes, staged: StagedBakes, look: CollapseLook, paint: HousePaint | null, jobs: Jobs): boolean {
  const base = house.ground?.min ?? house.base, sizes = Object.fromEntries(ARCHETYPES.map(n => [n, bakes[n].size])) as Record<Archetype, BakeSize>;
  const plan = collapsePlan(house, hit, sizes);
  if (!plan.length) return false;
  paintDown(down, plan, bakes, look, paint, base);
  for (const [k, p] of plan.entries()) {
    const size = bakes[p.archetype].size, bake = staged[p.archetype][sideOf(p, size, hit)];
    const job = () => {
      if (k === 0) jobs.hide();
      const ready = prepareFrom(bake, bakes.bones, look);
      stand(down, p, ready, size, base);
      const clipOf = (name: string) => bake.animations.find(c => c.name === name);
      const d = clipOf('damaged'), b = clipOf('burning');
      const piece = down.pieces[down.pieces.length - 1]!;
      if (d && b) piece.stages = { damaged: boneClip(ready.root, d), burning: boneClip(ready.root, b), posed: '' };
      piece.fires = FIRES.map(f => ready.root.getObjectByName(f.name)).filter((o): o is THREE.Object3D => !!o);
    };
    if (k === 0) jobs.soon(job); else jobs.later(job);
  }
  return true;
}

/** A staged building before its fall posed at `time`: its pieces at their stage's clip (only when that changes). */
function poseStaged(down: Down, time: number): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  // (Its broken insides glowing as it burns: collapsePaint.ts.)
  const heat = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  down.paints?.forEach(p => { p.heat = heat; });
  for (const p of down.pieces) {
    if (!p.stages) continue;
    const clip = p.stages[at.clip], t = Math.min(at.t, clip.duration), key = `${at.clip}${t.toFixed(3)}`;
    if (key === p.stages.posed) continue;
    p.stages.posed = key;
    pose(clip, OFF.has('anim') ? 0 : t);
  }
}

/** A staged house's fire points burning at `time` into `out`: its roof hole smouldering once damaged, every opening
 * burning (kindling over EMBERS.kindle s) once it burns. */
function firesOf(down: Down, time: number, out: FirePoint[]): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  const burn = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  for (const p of down.pieces) for (const o of p.fires ?? []) {
    const f = FIRES.find(q => q.name === o.name);
    const heat = Math.max(burn, f?.smoulders ? SMOULDER.heat : 0);
    if (!f || heat <= 0) continue;
    o.getWorldPosition(FIRE_AT);
    out.push({ x: FIRE_AT.x, y: FIRE_AT.y, z: FIRE_AT.z, size: burn > 0 ? f.size * (0.6 + 0.4 * burn) : SMOULDER.size, heat });
  }
}

/** A fire point's place, worked out in place. */
const FIRE_AT = new THREE.Vector3();

/** Where a fall's work goes (houseCollapses' queue): `later` the queue, `soon` ahead of it (a building's first piece),
 * `prime` a new pool clone drawn once, `hide` the house left out. */
interface Jobs { later(job: () => void): void; soon(job: () => void): void; prime(r: Prepared): Prepared; hide(): void }

/** Every job done at once (the warm-up's and the checks' own placing). */
const NOW: Jobs = { later: job => job(), soon: job => job(), prime: r => r, hide: () => undefined };

/** Piece `p` of `down` stood from `ready`, stretched, turned and set on the ground `base`. */
function stand(down: Down, p: CollapsePiece, ready: Prepared, size: BakeSize, base: number): void {
  const holder = new THREE.Group();
  const own = down.paints?.get(p.archetype), shared = own ? down.painted : undefined;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  // (Its cut faces read its paint too: their embers' heat, charredCore.)
  if (own) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.userData.face === 'core' || m.userData.face === 'inside')) m.userData.paint = own; });
  // (Its box's middle on the piece's: the L's is off its origin.)
  ready.root.scale.set(p.sx, p.sy, p.sz);
  ready.root.position.set(-size.cx * p.sx, 0, -size.cz * p.sz);
  holder.add(ready.root);
  holder.position.set(p.cx, base, -p.cy);
  holder.rotation.y = p.turn;
  down.group.add(holder);
  down.pieces.push({ clip: ready.clip, duration: ready.duration, x: p.cx, y: p.cy, z: base, r: (Math.max(Math.abs(size.length * p.sx), size.depth * p.sz)) / 2, delay: p.delay, shown: -1, root: ready.root });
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
 * fall's clip bound to its bones (boneClip.ts). */
interface Prepared { root: THREE.Object3D; clip: BoneClip; duration: number }

/** Archetype `name`'s bake of `variant` made ready (Prepared). */
function prepare(bakes: Bakes, name: Archetype, variant: 'a' | 'b' | 'c', look: CollapseLook): Prepared {
  const t0 = performance.now(), ready = prepareFrom(bakes[name].variants['abc'.indexOf(variant)]!, bakes.bones, look);
  if (TIMING) console.info(`collapses: ${name}_${variant} made ready in ${(performance.now() - t0).toFixed(1)} ms`);
  return ready;
}

/** `bake` made ready (Prepared), its skeleton padded to `bones`, its `collapse` clip bound. */
function prepareFrom(bake: GLTF, bones: number, look: CollapseLook): Prepared {
  const root = cloneSkinned(bake.scene);
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) padSkeleton(m, bones);
    const named = (m.material as THREE.Material).name;
    m.userData.face = named === 'core' || named === 'inside' ? named : 'house';
    // (Its house faces in the painted material from the start (its paint set when it stands): a material changed at the
    // fall made its drawing anew there.)
    m.material = m.userData.face === 'core' ? look.core : m.userData.face === 'inside' ? look.inside : look.paint?.material ?? look.house;
    m.castShadow = !OFF.has('shadow');
    m.receiveShadow = true;
    m.frustumCulled = false;
  });
  const clip = bake.animations.find(c => c.name === 'collapse');                  // (never the first clip: see landmarkBakes.ts)
  if (!clip) throw new Error(`collapse bake: no clip named "collapse" (has: ${bake.animations.map(c => c.name).join(', ') || 'none'})`);
  return { root, clip: boneClip(root, clip), duration: clip.duration };
}

/** Two ready clones of every bake in `pool` (a big building takes several of one), made one a task (in idle time, not
 * all in one frame). */
function fillPool(bakes: Bakes, pool: Map<string, Prepared[]>, look: CollapseLook, prime: (r: Prepared) => Prepared, done: () => void = () => undefined): void {
  const keys = [1, 2].flatMap(() => ARCHETYPES.flatMap(n => (['a', 'b', 'c'] as const).map(v => [n, v] as const)));
  const next = (k: number) => { if (k >= keys.length) return done(); const [n, v] = keys[k]!; (pool.get(`${n}_${v}`) ?? pool.set(`${n}_${v}`, []).get(`${n}_${v}`)!).push(prime(prepare(bakes, n, v, look))); setTimeout(() => next(k + 1), 0); };
  setTimeout(() => next(0), 0);
}

/** The warm-up: how many frames it plays all at once, the time into the fall it shows (s, the dust risen), how far
 * under the ground it stands (m), and the wait between its pieces (ms, a frame or two). */
const WARM = { frames: 4, at: 1.2, under: 5000 } as const;

/** A warm-up piece: bake `name` of variant `v` stood in `down` (far under the ground, never culled), the `k`-th
 * archetype's `j`-th. */
function warmPiece(down: Down, bakes: Bakes, look: CollapseLook, k: number, j: number): void {
  const z = -WARM.under, name = ARCHETYPES[k]!, ready = prepare(bakes, name, (['a', 'b', 'c'] as const)[j]!, look), holder = new THREE.Group();
  holder.add(ready.root);
  holder.position.set(k * 40, z, j * 40);
  // (In the painted look a fallen house takes, so its pipeline is the one built.)
  const own = look.paint?.dataFor(bakes[name].bands, null, new THREE.Vector3(0, z, 0), 40), shared = look.paint?.material;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  holder.traverse(q => { q.frustumCulled = false; });
  down.pieces.push({ clip: ready.clip, duration: ready.duration, x: k * 40, y: -j * 40, z, r: 10, delay: 0, shown: -1 });
  down.group.add(holder);
}

/** The warm-up laid into `down` (in the scene, far under the ground, never culled): one piece, a cover and a burst,
 * every material and pipeline a fall uses (every bake shares one skinned shader: padSkeleton). The view's own warm-up
 * behind the table (lookView.ts warmBehind: the world drawn off the screen through the battle's passes, its pipelines
 * built by the GPU's compiler in the background) builds them with the world's. (All 21 bakes there cost the table's
 * build 20 s: the rest come one a frame in the battle's opening, warmRest.) */
function warmUp(down: Down, bakes: Bakes, look: CollapseLook, rubble: HeapPool | null): void {
  const z = -WARM.under, put = (o: THREE.Object3D) => { o.traverse(q => { q.frustumCulled = false; }); down.group.add(o); };
  warmPiece(down, bakes, look, 0, 0);
  // (A mirrored one too: a mirrored object draws with its faces' winding reversed, its own pipelines (brokenUp mirrors
  // a long building's pieces).)
  warmPiece(down, bakes, look, 0, 1);
  down.group.children[down.group.children.length - 1]!.scale.x = -1;
  // (Settled pieces too, plain and mirrored: still meshes in the same materials, their own pipelines.)
  for (const holder of down.group.children.slice(0, 2)) {
    const still = new THREE.Group();
    holder.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) still.add(settledMesh(o as THREE.SkinnedMesh)); });
    still.position.copy(holder.position).add(new THREE.Vector3(0, 0, 80));
    still.scale.copy(holder.scale);
    still.traverse(q => { q.frustumCulled = false; });
    down.group.add(still);
  }
  put(rubbleGround([0, 0, 10, 0, 10, 10, 0, 10], () => z));
  down.burst = blowApart([0, 0, 3, 0, 3, 3, 0, 3], 2.5, () => z, look.core, 1);
  put(down.burst.mesh);
  // (A heap's mound, and its pieces in the pool (freed again once the warm-up is done).)
  if (look.trim && look.albedo) {
    const heap = collapseHeap(look.albedo, look.trim, null, [[0, 0], [16, 0], [16, 14], [0, 14]], 1.6, () => z, 1);
    down.heap = { ...heap, pool: rubble, isHeaped: true };
    put(heap.mound);
    rubble?.add(heap.pieces);
  }
}

/** The warm-up's next bake (after the first, one a frame: each its own geometry, uploaded so, not on a fall), or false
 * when every bake has stood. */
function warmRest(down: Down, bakes: Bakes, look: CollapseLook, n: number): boolean {
  const k = Math.floor(n / 3), j = n % 3;
  if (k >= ARCHETYPES.length) return false;
  if (k > 0 || j > 1) warmPiece(down, bakes, look, k, j);
  return true;
}

/** `down` drawn `t` s into its fall (before it, standing whole): its pieces posed (only while the pose changes) and its
 * dust added to `dust`. */
function playDown(down: Down, t: number, dust: LoosePuff[], share: number = DUST.most): void {
  const at = Math.max(0, t);
  for (const p of down.pieces) {
    const shown = Math.min(Math.max(0, t - p.delay), p.duration);
    if (shown === p.shown || p.isSettled) continue;
    p.shown = shown;
    pose(p.clip, OFF.has('anim') ? 0 : shown);
  }
  if (down.burst && at !== down.shown) down.burst.at(t);
  if (down.heap && at !== down.shown) {
    rise(down.heap.mound, down.heap.height, t);
    // (Its kit pieces and stubs heaped on it as it finishes rising, in the dust.)
    if (!down.heap.isHeaped && t >= HEAP.rise * HEAP.piecesAt) { down.heap.pool?.add(down.heap.pieces); down.heap.isHeaped = true; }
  }
  down.shown = at;
  // (A building's dust shared among its pieces, at most DUST.most puffs: four barn pieces' 72 puffs, close to the camera,
  // made frames of 16 to 23 ms at their thickest.)
  const each = Math.max(DUST.least, Math.floor(share / Math.max(1, down.pieces.length)));
  if (!OFF.has('dust')) for (const p of down.pieces) dustOf(p, t - p.delay - DUST.after, dust, each);
}

/** The dust of piece `p`, `a` s after it starts: `puffs` puffs from the heap, rising slowly, drifting, spreading and thinning
 * over DUST.s. */
function dustOf(p: Piece, a: number, dust: LoosePuff[], puffs: number): void {
  if (a < 0 || a > DUST.s) return;
  const f = a / DUST.s, spread = 0.6 + 0.8 * Math.sqrt(f), size = DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), density = DUST.density * (1 - f) ** 0.7;
  for (let k = 0; k < puffs; k++) {
    const u = seeded(k, p.x), w = seeded(k + 101, p.y), turn = u * Math.PI * 2, reach = p.r * (0.3 + 1.4 * w) * spread;
    dust.push({ x: p.x + Math.cos(turn) * reach + DUST.drift[0] * a, y: p.y + Math.sin(turn) * reach + DUST.drift[1] * a, z: p.z + 1 + DUST.rise * a * (0.4 + w), size, f, colour: DUST.colour, density, seed: (u + w) % 1 });
  }
}

/** A seeded number in 0 … 1 from a puff and a place. */
function seeded(k: number, at: number): number {
  const v = Math.sin(k * 12.9898 + at * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
