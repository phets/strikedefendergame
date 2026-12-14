/**
 * A collapse's fall posed without three's animation mixer (in the strike video game): the bake's one clip (every
 * piece's bone, its position and turn at 15 keys a second, the straight lines between already dropped) bound once to
 * the clone's bones, and each frame each track's key found and its value interpolated straight into the bone (a line
 * for a position, a slerp for a turn). Sixteen falling pieces through the mixer's general path took 40 % of the main
 * thread (a Mk 84's block: four big buildings at once). A track whose bone already holds the value it would set (before
 * its first change, after its last, or never changing) is passed over, and a skeleton none of whose bones moved is
 * not worked out again: a staged house's damaged clip moves about a quarter of its bones at a time, and the staged
 * houses standing up posed 6,000 to 9,000 tracks a frame for some 5 s (the 3070, 2026-12-09: frames 4 to 5 ms longer).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { OFF } from './collapseShared';

/** One bound track: its bone, the bone's position or turn, its keys' times and values; the times up to which it holds
 * its first key's value and from which its last's (Infinity: it never changes), and the key it last set its bone to
 * and held (0, its last key's index; -1 between keys). */
interface Track { node: THREE.Object3D; target: number[] | THREE.Quaternion | THREE.Vector3; isTurn: boolean; times: ArrayLike<number>; values: ArrayLike<number>; last: number; from: number; to: number; held: number; /** Its target's setter cell (SETTER). */ cell: { setter: Track | null } }

/** A clip bound to a clone's bones: its tracks and length, s, and the skeletons under its root (each told when posed). */
export interface BoneClip { tracks: Track[]; duration: number; skeletons: THREE.Skeleton[] }

/** `clip` bound to the bones under `root` (each track named `<bone>.position` or `<bone>.quaternion`). */
export function boneClip(root: THREE.Object3D, clip: THREE.AnimationClip): BoneClip {
  const byName = new Map<string, THREE.Object3D>(), skeletons: THREE.Skeleton[] = [];
  root.traverse(o => { if (o.name) byName.set(o.name, o); const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !skeletons.includes(m.skeleton)) skeletons.push(m.skeleton); });
  const tracks: Track[] = [];
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), node = byName.get(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
    if (!node || (prop !== 'position' && prop !== 'quaternion')) continue;
    const isTurn = prop === 'quaternion', { from, to } = spanOf(t.times, t.values, isTurn ? 4 : 3);
    const target = isTurn ? node.quaternion : node.position;
    let cell = SETTER.get(target);
    if (!cell) { cell = { setter: null }; SETTER.set(target, cell); }
    tracks.push({ node, target, isTurn, times: t.times, values: t.values, last: 0, from, to, held: -1, cell });
  }
  return { tracks, duration: clip.duration, skeletons };
}

/** The times up to which keys `values` (`size` numbers each, at `times`) hold their first value, and from which their
 * last (Infinity both: they never change). */
function spanOf(times: ArrayLike<number>, values: ArrayLike<number>, size: number): { from: number; to: number } {
  const n = times.length, same = (a: number, b: number) => { for (let c = 0; c < size; c++) if (values[a * size + c] !== values[b * size + c]) return false; return true; };
  let a = 0;
  while (a < n - 1 && same(a + 1, 0)) a++;
  if (a >= n - 1) return { from: Infinity, to: Infinity };
  let b = n - 1;
  while (b > 0 && same(b - 1, n - 1)) b--;
  return { from: times[a]!, to: times[b]! };
}

/** Each bone's position's or turn's cell holding the track that last set it (its `held` the key it set): one that would
 * set it to that key again is passed over. Looked up as a clip is bound, every clip's tracks on one bone sharing it
 * (a WeakMap read and written for every track of every falling piece each frame was a steady part of the collapses'
 * frame work). */
const SETTER = new WeakMap<object, { setter: Track | null }>();

/** The bones of `c` posed at `t` s (held at its ends); a bone held still (core/stillMatrices.ts) composed again where
 * it was posed, so a pose that moves nothing costs three's matrix walk nothing. */
export function pose(c: BoneClip, t: number): void {
  let isMoved = false;
  const isEvery = OFF.has('idle');
  for (const tr of c.tracks) {
    const times = tr.times, n = times.length, size = tr.isTurn ? 4 : 3;
    // (Held at its first or last key: set only if its bone holds something else.)
    const at = isEvery ? (t <= times[0]! || n === 1 ? 0 : t >= times[n - 1]! ? n - 1 : -1) : t <= tr.from ? 0 : t >= tr.to ? n - 1 : -1;
    if (at >= 0) {
      if (!isEvery && tr.held === at && tr.cell.setter === tr) continue;
      set(tr, size, at, at, 0);
      tr.held = at; tr.cell.setter = tr; isMoved = true;
      continue;
    }
    tr.held = -1; tr.cell.setter = tr; isMoved = true;
    // (The key before t: from the last one found, as time mostly runs forward; else a search.)
    let k = tr.last < n - 1 && times[tr.last]! <= t ? tr.last : 0;
    if (times[k + 1]! <= t) { let lo = k, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid]! <= t) lo = mid; else hi = mid; } k = lo; }
    tr.last = k;
    set(tr, size, k, k + 1, (t - times[k]!) / (times[k + 1]! - times[k]!));
  }
  if (isMoved) for (const s of c.skeletons) MOVED.get(s)?.();
}

/** Track `tr`'s target set between keys `a` and `b` by `f` (0: a), its bone composed again if it is held still. */
function set(tr: Track, size: number, a: number, b: number, f: number): void {
  setValue(tr, size, a, b, f);
  if (!tr.node.matrixAutoUpdate) tr.node.updateMatrix();
}

/** Track `tr`'s target set between keys `a` and `b` by `f` (0: a). */
function setValue(tr: Track, size: number, a: number, b: number, f: number): void {
  const v = tr.values;
  if (tr.isTurn) {
    const q = tr.target as THREE.Quaternion, out = SCRATCH;
    THREE.Quaternion.slerpFlat(out, 0, v as number[], a * size, v as number[], b * size, f);
    q.set(out[0]!, out[1]!, out[2]!, out[3]!).normalize();
  } else {
    const p = tr.target as THREE.Vector3, i = a * size, j = b * size;
    p.set(v[i]! + (v[j]! - v[i]!) * f, v[i + 1]! + (v[j + 1]! - v[i + 1]!) * f, v[i + 2]! + (v[j + 2]! - v[i + 2]!) * f);
  }
}

/** A quaternion's four numbers, reused. */
const SCRATCH: number[] = [0, 0, 0, 1];

/** The held skeletons' "posed" calls (holdSkeleton). */
const MOVED = new WeakMap<THREE.Skeleton, () => void>();

/** `m`'s skeleton held (the strike video game's DAM flood, 2026-12-08): three works out every bone's matrix of every
 * skinned mesh on every frame (Skeleton.update, from its skinning node), posed or not; a staged house's pieces held at
 * their damaged pose, padded to the most bones of any bake, cost the 3070 about a millisecond a frame from two houses
 * on. Held, it is worked out again only once a frame after its bones were posed (pose) or after `m` moved in the world
 * (stood in its place, a pool clone taken from under the ground), else its last matrices are drawn again. */
export function holdSkeleton(m: THREE.SkinnedMesh): void {
  const s = m.skeleton;
  if (MOVED.has(s)) return;
  const update = s.update.bind(s), last = new THREE.Matrix4(), real = REAL.get(s) ?? s.bones.length;
  let isPosed = true, isFirst = true;
  MOVED.set(s, () => { isPosed = true; });
  s.update = () => {
    if (!isPosed && last.equals(m.matrixWorld)) return;
    isPosed = false;
    last.copy(m.matrixWorld);
    // (Its idle bones (padSkeleton) worked out once, the first time: never in the scene, they and their inverses stay
    // the identity, and so do their matrices.)
    if (isFirst || real >= s.bones.length) { isFirst = false; update(); } else updateReal(s, real);
  };
}

/** The bone count of a skeleton padded with idle bones (collapseBakes.ts padSkeleton): its bones before the idle ones.
 * Padded to 512, a bake's real bones are 84 to 489, and three's Skeleton.update worked out every one of the 512 each
 * time it was posed: about 13 % of the frames of a mass collapse on geisa-south (some 25 staged houses falling at once,
 * frames of 25 to 90 ms: the RTX 3070 laptop, 2026-12-14). */
const REAL = new WeakMap<THREE.Skeleton, number>();

/** `s`'s first `real` bones are its own and the rest idle (holdSkeleton then works out only those). */
export function markPadded(s: THREE.Skeleton, real: number): void { REAL.set(s, real); }

/** three's Skeleton.update for `s`'s first `real` bones only (the same matrices, the same order). */
function updateReal(s: THREE.Skeleton, real: number): void {
  const bones = s.bones, inverses = s.boneInverses, out = s.boneMatrices!;
  for (let i = 0; i < real; i++) {
    OFFSET.multiplyMatrices(bones[i] ? bones[i]!.matrixWorld : IDENTITY, inverses[i]!);
    OFFSET.toArray(out, i * 16);
  }
  if (s.boneTexture !== null) s.boneTexture.needsUpdate = true;
}

/** updateReal's matrices, reused. */
const OFFSET = new THREE.Matrix4(), IDENTITY = new THREE.Matrix4();

/** Whether `s` is held (holdSkeleton). */
export function isHeld(s: THREE.Skeleton): boolean { return MOVED.has(s); }

/** `s` worked out again at its next update, held or not (a settle reads its matrices: settle.ts). */
export function touchSkeleton(s: THREE.Skeleton): void { MOVED.get(s)?.(); }
