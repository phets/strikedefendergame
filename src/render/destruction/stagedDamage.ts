/**
 * @module
 * A damaged building before its fall (collapse.ts): its staged bakes stood for the side the blow came from, posed at
 * their stage (damaged, burning), and their fire points burning. A piece whose stage's clip is done is parked: drawn
 * as still meshes at its held pose (settle.ts settledMesh), its skinned meshes hidden and its bones out of three's
 * walks, until its stage changes or it falls (the lead, 2026-12-08: two staged houses cost the 3070 about 3 ms a frame,
 * their bone matrices uploaded and their ~6,000 bones walked every frame while they stand still). Its still meshes go
 * into the settled piles' batch as a fallen house's do (collapse.ts, parkedMeshes): drawn apart, EAST QUARTER's
 * standing staged houses grew to some 385 draws and 277 shadow draws five minutes in (the 3070, 2026-12-12).
 */

import * as THREE from 'three/webgpu';
import type { Footprint, HousePaint } from '../houses/houseTypes';
import type { FirePoint } from '../units/houseFlames';
import { ARCHETYPES, collapsePlan, type Archetype, type BakeSize } from './collapsePlan';
import { boneClip, pose } from './boneClip';
import { sideOf, stagedClipAt, type StagedBakes } from './stagedFalls';
import { prepareFrom, type Bakes } from './collapseBakes';
import { paintDown, stand, type Jobs } from './collapsePieces';
import { OFF, type CollapseLook, type Down, type Piece } from './collapseShared';
import { boneTreesOf, settledMesh } from './settle';
import { holdOne } from '../core/stillMatrices';

/** The staged bakes' fire points: each its size, m, and whether it smoulders from damaged on (else it burns only once
 * its house burns). */
const FIRES = [{ name: 'fire_0', size: 9, smoulders: false }, { name: 'fire_1', size: 12, smoulders: false }, { name: 'fire_2', size: 10, smoulders: true }] as const;
/** A smouldering roof hole's size and strength. */
const SMOULDER = { size: 4.5, heat: 0.4 } as const;

/** A burning house's embers: how long they take to kindle, and to die out in its pile once it has fallen, s. */
export const EMBERS = { kindle: 2, die: 30 } as const;

/** A staged building's pieces stood for `house`, damaged by a blow at `hit`: each its archetype's staged bake for the
 * side the hit came from, made ready one a job (the house hidden with the first); false when the house is too small for
 * a bake (it stands, sooted, and is blown apart when it falls). */
export function placeStaged(down: Down, house: Footprint, hit: { x: number; y: number } | null, bakes: Bakes, staged: StagedBakes, look: CollapseLook, paint: HousePaint | null, jobs: Jobs): boolean {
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
      if (d && b) piece.stages = { damaged: boneClip(ready.root, d), burning: boneClip(ready.root, b), posed: '', posedMs: -1 };
      piece.fires = FIRES.map(f => ready.root.getObjectByName(f.name)).filter((o): o is THREE.Object3D => !!o);
    };
    if (k === 0) jobs.soon(job); else jobs.later(job);
  }
  return true;
}

/** Still meshes about to be freed (their piece skinned again): taken out of the batch holding them first. */
export type Freed = (meshes: readonly THREE.Mesh[]) => void;

/** A staged building before its fall posed at `time`: its pieces at their stage's clip (only when that changes), and
 * those whose clip is done parked while `can.park` lasts (one a frame: each a few ms of skinning on the CPU); `freed`
 * told of a parked piece's still meshes before they go. */
export function poseStaged(down: Down, time: number, can: { park: number } = { park: 0 }, freed?: Freed): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  // (Its broken insides glowing as it burns: collapsePaint.ts.)
  const heat = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  down.paints?.forEach(p => { p.heat = heat; });
  for (const p of down.pieces) {
    if (!p.stages) continue;
    // (Its clip and its time to the millisecond, as numbers: a string of them made for every piece of every staged house
    // each frame was a fallen town's steady garbage.)
    const clip = p.stages[at.clip], t = Math.min(at.t, clip.duration), ms = Math.round(t * 1000);
    if (at.clip === p.stages.posed && ms === p.stages.posedMs) {
      if (can.park > 0 && t >= clip.duration && !PARKED.has(p) && !OFF.has('park')) { park(p); can.park--; }
      continue;
    }
    unpark(p, freed);
    p.stages.posed = at.clip; p.stages.posedMs = ms;
    pose(clip, OFF.has('anim') ? 0 : t);
  }
}

/** A staged building's pieces all skinned again, as they were before parking (its fall plays from their pose); `freed`
 * told of their still meshes before they go. */
export function unparkStaged(down: Down, freed?: Freed): void {
  for (const p of down.pieces) unpark(p, freed);
}

/** A staged building's parked pieces' still meshes (for the settled piles' batch). */
export function parkedMeshes(down: Down): THREE.Mesh[] {
  return down.pieces.flatMap(p => PARKED.get(p)?.still ?? []);
}

/** A parked piece's still meshes, and its skinned meshes and bone trees set aside. */
const PARKED = new WeakMap<Piece, { still: THREE.Mesh[]; skinned: THREE.SkinnedMesh[]; bones: { bone: THREE.Object3D; parent: THREE.Object3D }[] }>();

/** Piece `p` drawn as still meshes at its pose: each skinned mesh hidden beside its settled mesh, and each of its
 * bone trees (those holding no mesh) taken out of the scene graph, out of every walk (settle.ts). */
function park(p: Piece): void {
  if (!p.root) return;
  const skinned: THREE.SkinnedMesh[] = [];
  p.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); });
  const still = skinned.flatMap(m => {
    if (!m.parent) return [];
    const s = settledMesh(m);
    m.parent.add(s);
    holdOne(s);
    m.visible = false;
    return [s];
  });
  const bones = boneTreesOf(skinned).flatMap(bone => (bone.parent ? [{ bone, parent: bone.parent }] : []));
  for (const { bone } of bones) bone.removeFromParent();
  PARKED.set(p, { still, skinned, bones });
}

/** Piece `p` skinned again (if parked): its settled meshes gone (`freed` told first), its skinned meshes and bones back. */
function unpark(p: Piece, freed?: Freed): void {
  const was = PARKED.get(p);
  if (!was) return;
  freed?.(was.still);
  for (const s of was.still) { s.removeFromParent(); s.geometry.dispose(); }
  for (const m of was.skinned) m.visible = true;
  // (Back where they were, their world matrices made again on the next walk.)
  for (const { bone, parent } of was.bones) { parent.add(bone); bone.matrixWorldNeedsUpdate = true; }
  PARKED.delete(p);
}

/** A staged house's fire points burning at `time` into `out`: its roof hole smouldering once damaged, every opening
 * burning (kindling over EMBERS.kindle s) once it burns. */
export function firesOf(down: Down, time: number, out: FirePoint[]): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  const burn = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  for (const p of down.pieces) for (const o of p.fires ?? []) {
    const f = FIRES.find(q => q.name === o.name);
    const heat = Math.max(burn, f?.smoulders ? SMOULDER.heat : 0);
    if (!f || heat <= 0) continue;
    const at = fireAt(p, o);
    out.push({ x: at.x, y: at.y, z: at.z, size: burn > 0 ? f.size * (0.6 + 0.4 * burn) : SMOULDER.size, heat });
  }
}

/** Each fire point's place, and the pose it was worked out at (its piece's clip, time and parking). */
const FIRE_AT = new WeakMap<THREE.Object3D, { x: number; y: number; z: number; clip: string; ms: number; isParked: boolean }>();
/** Fire point `o` of piece `p`, where it is: worked out again only when its piece's pose has changed (its world place
 * for every fire of every staged house each frame was a matrix walk up its bones, the house standing still). */
function fireAt(p: Piece, o: THREE.Object3D): { x: number; y: number; z: number } {
  const clip = p.stages?.posed ?? '', ms = p.stages?.posedMs ?? -1, isParked = PARKED.has(p), was = FIRE_AT.get(o);
  if (was && was.clip === clip && was.ms === ms && was.isParked === isParked && clip !== '') return was;
  o.getWorldPosition(SPOT);
  const now = { x: SPOT.x, y: SPOT.y, z: SPOT.z, clip, ms, isParked };
  FIRE_AT.set(o, now);
  return now;
}
/** A fire point's place, worked out in place. */
const SPOT = new THREE.Vector3();
