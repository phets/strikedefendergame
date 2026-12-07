/**
 * A collapse's fall posed without three's animation mixer (in the strike video game): the bake's one clip (every
 * piece's bone, its position and turn at 15 keys a second, the straight lines between already dropped) bound once to
 * the clone's bones, and each frame each track's key found and its value interpolated straight into the bone (a line
 * for a position, a slerp for a turn). Sixteen falling pieces through the mixer's general path took 40 % of the main
 * thread (a Mk 84's block: four big buildings at once).
 *
 * @module
 */

import * as THREE from 'three/webgpu';

/** One bound track: its bone, the bone's position or turn, its keys' times and values. */
interface Track { node: THREE.Object3D; target: number[] | THREE.Quaternion | THREE.Vector3; isTurn: boolean; times: ArrayLike<number>; values: ArrayLike<number>; last: number }

/** A clip bound to a clone's bones: its tracks and length, s. */
export interface BoneClip { tracks: Track[]; duration: number }

/** `clip` bound to the bones under `root` (each track named `<bone>.position` or `<bone>.quaternion`). */
export function boneClip(root: THREE.Object3D, clip: THREE.AnimationClip): BoneClip {
  const byName = new Map<string, THREE.Object3D>();
  root.traverse(o => { if (o.name) byName.set(o.name, o); });
  const tracks: Track[] = [];
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), node = byName.get(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
    if (!node || (prop !== 'position' && prop !== 'quaternion')) continue;
    tracks.push({ node, target: prop === 'quaternion' ? node.quaternion : node.position, isTurn: prop === 'quaternion', times: t.times, values: t.values, last: 0 });
  }
  return { tracks, duration: clip.duration };
}

/** The bones of `c` posed at `t` s (held at its ends); a bone held still (core/stillMatrices.ts) composed again where
 * it was posed, so a pose that moves nothing costs three's matrix walk nothing. */
export function pose(c: BoneClip, t: number): void {
  for (const tr of c.tracks) {
    const times = tr.times, n = times.length, size = tr.isTurn ? 4 : 3;
    if (t <= times[0]! || n === 1) { set(tr, size, 0, 0, 0); continue; }
    if (t >= times[n - 1]!) { set(tr, size, n - 1, n - 1, 0); continue; }
    // (The key before t: from the last one found, as time mostly runs forward; else a search.)
    let k = tr.last < n - 1 && times[tr.last]! <= t ? tr.last : 0;
    if (times[k + 1]! <= t) { let lo = k, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid]! <= t) lo = mid; else hi = mid; } k = lo; }
    tr.last = k;
    set(tr, size, k, k + 1, (t - times[k]!) / (times[k + 1]! - times[k]!));
  }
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
