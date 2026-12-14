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
import type { Footprint, HousePaint, Trim } from '../houses/houseTypes';
import type { TrimTextures } from '../houses/houseMaterial';
import { charredCore, charredInside, painter } from './collapsePaint';
import type { LoosePuff } from '../units/smokeTypes';
import type { FallenPose } from '../view';
import { createHeapPool } from './heapPool';
import { settle } from './settle';
import { createSettledBatch, isPileBatching, type Face } from './settledBatch';
import { createStillBatch } from './stillBatch';
import { coverMaterial } from './rubbleGround';
import { HEAP_ATTRS, heapValues, moundCellMaterial } from './collapseHeap';
import { holdOne, walkedWhileShown } from '../core/stillMatrices';
import { pose } from './boneClip';
import type { StagePose } from '../../contract/snapshot';
import type { FirePoint } from '../units/houseFlames';
import { ARCHETYPES } from './collapsePlan';
import { ONE_BLOW_S, loadStaged, stagesOf, type StagedBakes, type StagedTimes } from './stagedFalls';
import type { HeightFn } from '../types';
import { OFF, TIMING, type CollapseLook, type Down, type Piece } from './collapseShared';
import { fillPool, loadBakes, type Bakes, type Prepared } from './collapseBakes';
import { groundJobs, placeDown } from './collapsePieces';
import { EMBERS, firesOf, parkedMeshes, placeStaged, poseStaged, unparkStaged, type Freed } from './stagedDamage';
import { WARM, warmRest, warmStaged, warmUp } from './collapseWarm';
import { DUST, playDown } from './collapsePlay';

/** The fallen houses' collapses: their group (in the scene), `sync` (each frame, with the snapshot's fallen and the
 * battle's time), the dust's puffs this frame (for the smoke layer) and how many buildings stand fallen. */
export interface HouseCollapses { group: THREE.Group; /** Each frame: the snapshot's fallen, the battle's time and the camera's place (three's axes; the farthest pieces past
 * LIVE.most falling at once settle at once). */ sync(fallen: readonly FallenPose[], time: number, eye?: THREE.Vector3, staged?: readonly StagePose[]): void;
  /** The staged houses' fire points burning this frame (houseFlames.ts), made by sync. */ readonly fires: FirePoint[];
  /** A staged house's roof hole (the area's frame, m; z its height, three's y), where its smoke rises, or null. */ openingOf(index: number): { x: number; y: number; z: number } | null; readonly dust: LoosePuff[]; count(): number; /** Settled once the bakes are loaded and the warm-up stands (or they failed): the scene's build waits
 * for it, so the view's warm-up behind the table builds them with the world. */ ready: Promise<void>;
  /** Settled once the ready clones made in idle time from the first sync on (fillPool) are all made (at once with
   * `?collapseOff=pool`): what a check waits on, not the wall clock. */ pooled: Promise<void>;
  /** The staged bakes' warm-up for the view's, behind the table (a hidden group; `done` once it is built, the battle's own
   * then left out), or null. */ warmParts(): Promise<{ parts: THREE.Object3D; done(): void } | null> }

/** The look on the houses' trim sheet `t`: the house's faces drawn from it as the chimneys are (the bake's uvs are the
 * sheet's), the cut faces, timbers and rubble a broken brick and plaster. */
export function collapseLook(t: TrimTextures, trim?: Trim, kit?: readonly THREE.BufferGeometry[]): CollapseLook {
  const house = new THREE.MeshStandardNodeMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.orm, aoMap: t.orm, metalness: 0, side: THREE.DoubleSide });
  const core = charredCore(), inside = charredInside(t.albedo);
  return { house, core, inside, albedo: t.albedo, textures: t, ...(trim ? { trim, paint: painter(t, trim) } : {}), ...(kit ? { kit } : {}) };
}

/** The collapses from the archetypes' bakes under `dir` (`<archetype>_<variant>.glb`), drawn in `look`; `houseOf` the
 * house of a building's index (null: not drawn here), `hide` leaves a building out of the village or puts it back,
 * `groundAt` the drawn ground (where a blown building's fragments land). */
export function createHouseCollapses(dir: string, look: CollapseLook, houseOf: (index: number) => Footprint | null, hide: (index: number, isHidden: boolean) => boolean, groundAt: HeightFn, paintOf: (index: number) => HousePaint | null = () => null): HouseCollapses {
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
  const rubble = look.kit && look.albedo ? createHeapPool(look.kit, look.albedo) : null;
  if (rubble) group.add(rubble.group);
  group.name = 'collapses';
  // (The settled piles drawn together, a face's material for every house: settledBatch.ts. `?collapseOff=batch` draws
  // each pile on its own, as before, to compare.)
  const batch = look.textures && look.paint && !OFF.has('batch') ? createSettledBatch(look.textures, !OFF.has('shadow')) : null;
  let batched = new WeakSet<Piece>();
  if (batch) group.add(batch.group, batch.warm);
  const faceOf = (m: THREE.Mesh): Face | null => (m.material === look.paint?.material ? 'house' : m.material === look.core ? 'core' : m.material === look.inside ? 'inside' : null);
  /** Down `down`'s settled pieces not yet in the batch put in it (their meshes on the batch's faces). */
  const batchSettled = (down: Down) => {
    if (!batch) return;
    for (const p of down.pieces) {
      if (!p.isSettled || !p.root || batched.has(p)) continue;
      batched.add(p);
      p.root.traverse(o => { const m = o as THREE.Mesh, face = m.isMesh && m.userData.isSettled ? faceOf(m) : null; if (face) batch.add(m, face, down); });
    }
  };
  /** Staged down `down`'s parked pieces' still meshes in the batch too (standing, they stay till their stage changes). */
  const batchParked = (down: Down) => { if (!batch || OFF.has('parkBatch')) return; for (const m of parkedMeshes(down)) { const face = faceOf(m); if (face) batch.add(m, face, down); } };
  /** A parked piece's still meshes out of the batch before they are freed. */
  const freed: Freed = meshes => { unfoldAll(); batch?.remove(meshes); };
  // (The ground covers and the heaps drawn together too, a cell's each, once laid and risen: stillBatch.ts. Each was a
  // draw of its own, some 280 of EAST QUARTER's five minutes in, the heaps as many again in the shadow pass.
  // `?collapseOff=stillBatch` draws them apart.)
  const covers = OFF.has('stillBatch') ? null : createStillBatch('cover cells', coverMaterial(), { position: 3, normal: 3, aIn: 1 });
  const heaps = OFF.has('stillBatch') || !look.albedo ? null : createStillBatch('heap cells', moundCellMaterial(look.albedo), HEAP_ATTRS, heapValues, !OFF.has('shadow'));
  for (const b of [covers, heaps]) if (b) group.add(b.group);
  /** Down `down`'s cover and risen heap put in line for their cells; a heap moved again (a scrub) taken out. */
  const batchStill = (down: Down) => {
    for (const o of down.group.children) { const m = o as THREE.Mesh; if (m.isMesh && m.name === 'rubble ground' && covers && !covers.holds(m)) covers.add(m); }
    const mound = down.heap?.mound;
    if (!mound || !heaps) return;
    if (mound.position.y === 0) { if (!heaps.holds(mound)) heaps.add(mound); } else if (heaps.holds(mound)) { unfoldAll(); heaps.remove([mound]); }
  };
  // (A fallen house drawn wholly by the batches folded: its group hidden, so the cull's walks pass over it in one step,
  // and passed over by the matrix walk (walkedWhileShown) till shown again. Unfolded whenever a batch takes meshes out
  // (a cell made again shows its meshes till they are copied back) and when its group gains a child (a cover or heap
  // laid by a later job). EAST QUARTER's fallen houses held some 3,000 objects five minutes in, each entered by the
  // matrix walk and both passes' culls. `?collapseOff=fold` leaves them shown.)
  const folded = new Map<Down, number>();
  const unfoldAll = () => { for (const d of folded.keys()) d.group.visible = true; folded.clear(); };
  /** Whether anything under `g` (shown) draws on its own. */
  const drawsApart = (g: THREE.Object3D): boolean => {
    const walk = (o: THREE.Object3D): boolean => { if (!o.visible) return false; const r = o as THREE.Mesh & { isSprite?: boolean; isPoints?: boolean; isLine?: boolean }; if (r.isMesh || r.isSprite || r.isPoints || r.isLine) return true; return o.children.some(walk); };
    return g.children.some(walk);
  };
  /** Each frame: fallen downs folded once settled and drawn by the batches; a folded one given a child unfolded. */
  const fold = () => {
    if (OFF.has('fold') || !batch || !isPileBatching()) { unfoldAll(); return; }
    for (const [d, n] of folded) if (d.group.children.length !== n) { d.group.visible = true; folded.delete(d); }
    for (const down of downs.values()) {
      if (folded.has(down) || (down.staged && !down.staged.isFallen) || !down.pieces.length || !down.pieces.every(p => p.isSettled) || drawsApart(down.group)) continue;
      down.group.visible = false;
      folded.set(down, down.group.children.length);
    }
  };
  /** Down `down`'s meshes taken out of the batches (it is taken away). */
  const unbatch = (down: Down) => { const meshes: THREE.Mesh[] = []; down.group.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); }); unfoldAll(); batch?.remove(meshes); covers?.remove(meshes); heaps?.remove(meshes); };
  // (The collapses' group and each building's never move: held still, so a settled pile under them is only passed over
  // by three's matrix walk: stillMatrices.ts.)
  holdOne(group);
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
  // (Once loaded, their warm-up too: each staged bake stood far under the ground one a frame, after the collapses'.)
  let stagedWarm: THREE.Group | null = null, stagedNext = 0;
  const stagedLoaded = ready.then(() => (bakes && !OFF.has('staged') ? loadStaged(dir) : null)).then(b => {
    staged = b;
    if (!b || OFF.has('warm')) return;
    stagedWarm = new THREE.Group();
    stagedWarm.name = 'staged warm-up';
    stagedWarm.position.y = -WARM.under;
    group.add(stagedWarm);
  }, e => { console.warn(`the houses' staged falls did not load, damaged houses stand whole: ${String(e)}`); });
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
      if (was?.staged && !was.staged.isFallen) { unparkStaged(was, freed); was.staged.isFallen = true; was.t = f.t; const house = houseOf(f.index); if (house) groundJobs(was, house, f, look, groundAt, paintOf(f.index), rubble, later); continue; }
      if (was) continue;
      const down: Down = { group: new THREE.Group(), pieces: [], burst: null, t: f.t, shown: -1 };
      walkedWhileShown(down.group);
      holdOne(down.group);
      down.group.name = 'fallen house';
      downs.set(f.index, down);
      places.push(place(f, down));
    }
    for (const [index, down] of downs) if (!now.has(index) && !(down.staged && !down.staged.isFallen)) { unbatch(down); hide(index, false); group.remove(down.group); freeGround(down); downs.delete(index); }
    // (None fallen (a new battle): the pool's rooms free again, the batch emptied.)
    if (!downs.size) { rubble?.reset(); batch?.reset(); covers?.reset(); heaps?.reset(); }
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
      walkedWhileShown(fresh.group);
      holdOne(fresh.group);
      // (Its name for the census: a staged house standing in its stages, then fallen.)
      fresh.group.name = 'staged house';
      downs.set(index, fresh);
      const bakesNow = bakes!, stagedNow = staged;
      places.push(() => { if (downs.get(index) !== fresh) return; if (!placeStaged(fresh, house, st.hit, bakesNow, stagedNow, look, paintOf(index), { later, soon, prime, hide: () => { fresh.hidden = hide(index, true); } })) { downs.delete(index); return; } group.add(fresh.group); });
    }
    for (const [index, down] of downs) if (down.staged && !down.staged.isFallen && !stageMap.has(index)) { unparkStaged(down, freed); unbatch(down); hide(index, false); group.remove(down.group); downs.delete(index); }
  };
  const fires: FirePoint[] = [], spot = new THREE.Vector3();
  return {
    group, dust, ready, pooled, fires, count: () => downs.size,
    /** The staged bakes' whole warm-up (each bake each way: plain, mirrored, settled, settled and mirrored) in a group
     * never shown in play: shown only by the view's warm-up behind the table (lookView.ts warmLater), so their
     * pipelines are made by the GPU's compiler, and their buffers, while the table stands. In the battle, from 2.5 s,
     * its pipelines took 2.2 s of the compiler's threads and its first draws held a frame's buffer writes some 90 ms:
     * frames of 120 to 180 ms (the RTX 3070 laptop, 2026-12-13). `done()` once the view has built it: the battle's own
     * staged warm-up left out. Null where they never load. */
    async warmParts() {
      await stagedLoaded;
      // (Once: none once built, here or by the battle's own.)
      if (!staged || !bakes || !stagedWarm || OFF.has('warm')) return null;
      const parts = new THREE.Group(), all = ARCHETYPES.length * 16;
      parts.name = 'staged warm-up behind the table';
      parts.position.y = -WARM.under;
      for (let n = 0; n < all; n++) warmStaged(parts, staged, bakes, look, n);
      parts.visible = false;
      group.add(parts);
      return { parts, done: () => { if (stagedWarm) group.remove(stagedWarm); stagedWarm = null; } };
    },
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
      // (The staged bakes' warm-up once the collapses' is done and the battle's opening is past (WARM.stagedFrom): one a
      // frame, then gone.)
      if (!warm && time >= WARM.stagedFrom && stagedWarm && staged && bakes && !warmStaged(stagedWarm, staged, bakes, look, stagedNext++)) { group.remove(stagedWarm); stagedWarm = null; }
      // (The dust shared among the buildings raising it: DUST.all puffs at most in all.)
      let dusty = 0;
      for (const down of downs.values()) { const a = time - down.t - DUST.after; if (a >= 0 && a <= DUST.s && down.pieces.length) dusty++; }
      const share = Math.floor(Math.min(DUST.most, DUST.all / Math.max(1, dusty)));
      fires.length = 0;
      // (One staged piece standing still parked a frame: stagedDamage.ts.)
      const can = { park: 1 };
      for (const down of downs.values()) {
        if (down.staged && !down.staged.isFallen) { poseStaged(down, time, can, freed); firesOf(down, time, fires); continue; }
        playDown(down, time - down.t, dust, share);
        // (A burnt house's pile glowing on, dying out.)
        if (down.staged?.tB != null) { const heat = Math.max(0, 1 - (time - down.t) / EMBERS.die); down.paints?.forEach(p => { p.heat = heat; }); }
      }
      // (One piece whose fall is over settled into still meshes a frame: the GPU skins only what falls; past LIVE.most
      // falling at once, the farthest from the camera skip to their piles.)
      if (!OFF.has('settle')) { settleOne(downs.values()); if (eye) capLive(downs.values(), eye); }
      // (The pieces settled now into the batch; the batch's embers as their houses' are.)
      // (The covers and heaps with the piles: apart while the measures' switch draws the piles apart.)
      if (isPileBatching()) { for (const down of downs.values()) batchStill(down); covers?.update(); heaps?.update(); } else { if (covers?.count()) { unfoldAll(); covers.reset(); } if (heaps?.count()) { unfoldAll(); heaps.reset(); } }
      if (batch && !isPileBatching()) { if (batch.count()) { batch.reset(); batched = new WeakSet(); } } else if (batch) { for (const down of downs.values()) if (!down.staged || down.staged.isFallen) batchSettled(down); else batchParked(down); batch.update(); }
      fold();
    },
  };
}

/** `down`'s ground cover's and heap's geometry freed (the bakes' geometry and every material are shared and stay). */
function freeGround(down: Down): void {
  down.group.traverse(o => { if (o.name === 'rubble ground') (o as THREE.Mesh).geometry.dispose(); });
  down.heap?.mound.geometry.dispose();
}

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
