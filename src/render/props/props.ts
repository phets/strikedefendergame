/**
 * The farm, village, garden and border kits drawn where propPlan.ts and borderCourse.ts place them (in the strike video
 * game): each piece's whole and wrecked meshes one instanced draw each over the patch, set on the drawn ground. A prop
 * within a burst's reach shows its wreck from the burst's time (the READMEs' cheap damaged look, on the same
 * footprint); before it, its whole self, so a replay and a scrub draw the same. A kit that does not load leaves its props out, with a warning.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import type { BurstPose } from '../../contract/snapshot';
import type { PropPlace } from './propPlacement';
import { FAR_FORCED } from '../farForced';
import type { HeightFn } from '../types';

/** A burst's reach for a prop: its radius times this, and this much more for the prop's own size, m. */
const REACH = { share: 1.1, more: 1.5 } as const;

/** One piece's draws: its whole and wrecked instanced meshes, and its props (their places and matrices). */
interface Piece { whole: THREE.InstancedMesh[]; wrecked: THREE.InstancedMesh[]; places: PropPlace[]; matrices: THREE.Matrix4[] }

/** The props' layer: its group, `update` (each frame: the battle's landed bursts and its time) and how many stand
 * wrecked. */
export interface Props { group: THREE.Group; update(bursts: readonly BurstPose[], time: number): void; wrecked(): number; ready: Promise<void> }

/** The props `places` from the kits at `kits` (each kit's file's URL), set on `groundAt`. */
export function createProps(places: readonly PropPlace[], kits: Readonly<Record<PropPlace['kit'], string>>, groundAt: HeightFn): Props {
  const group = new THREE.Group(), pieces = new Map<string, Piece>();
  group.name = 'props';
  // (Which props show their wreck now, as last drawn; changed only when a burst lands or the time goes back.)
  let shown = '', wreckedCount = 0;
  const ready = Promise.all((['farm', 'village', 'garden', 'border'] as const).map(async kit => {
    const mine = places.filter(p => p.kit === kit);
    if (!mine.length) return;
    try {
      const g = await createGltfLoader().loadAsync(kits[kit]);
      for (const name of new Set(mine.map(p => p.piece))) {
        // (A piece's `_lod1` where its kit has one, the garden kit's: from the closest zoom, 150 m, it is all that reads.)
        // (Its card, the far level, when the page asks for the far levels: farForced.ts.)
        const card = FAR_FORCED.has('props') ? g.scene.getObjectByName(`${name}_card`) : undefined;
        const whole = card ?? g.scene.getObjectByName(`${name}_lod1`) ?? g.scene.getObjectByName(name), wreck = (FAR_FORCED.has('props') ? g.scene.getObjectByName(`${name}_wrecked_card`) : undefined) ?? g.scene.getObjectByName(`${name}_wrecked`);
        if (!whole) { console.warn(`props: ${kit}_kit has no ${name}`); continue; }
        const at = mine.filter(p => p.piece === name), matrices = at.map(p => placeOf(p, groundAt));
        const piece: Piece = { whole: drawsOf(whole, matrices), wrecked: wreck ? drawsOf(wreck, matrices) : [], places: at, matrices };
        for (const m of [...piece.whole, ...piece.wrecked]) group.add(m);
        for (const m of piece.wrecked) m.count = 0;
        pieces.set(name, piece);
      }
    } catch (e) { console.warn(`props: the ${kit} kit did not load, its props left out: ${String(e)}`); }
  })).then(() => { shown = ''; });
  return {
    group, ready, wrecked: () => wreckedCount,
    update(bursts, time) {
      // (The bursts landed by now: a key of their count, so a new one or a scrub back redraws.)
      let n = 0;
      for (const b of bursts) if (b.t <= time) n++;
      const key = `${n} ${pieces.size}`;
      if (key === shown) return;
      shown = key;
      wreckedCount = 0;
      // (The landed bursts in cells as wide as the widest reach, so a prop tests only the bursts of its own cell and its
      // neighbours': every prop against every burst was some 16 ms a landing with 4,000 props and 300 bursts.)
      let cell = 1;
      for (const b of bursts) if (b.t <= time) cell = Math.max(cell, b.radius * REACH.share + REACH.more);
      const cells = new Map<number, BurstPose[]>(), keyOf = (i: number, j: number) => i * 65536 + j;
      for (const b of bursts) {
        if (b.t > time) continue;
        const c = keyOf(Math.floor(b.x / cell), Math.floor(b.y / cell));
        (cells.get(c) ?? cells.set(c, []).get(c)!).push(b);
      }
      const isHit = (x: number, y: number) => {
        const i0 = Math.floor(x / cell), j0 = Math.floor(y / cell);
        for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const b of cells.get(keyOf(i, j)) ?? []) if (Math.hypot(b.x - x, b.y - y) < b.radius * REACH.share + REACH.more) return true;
        return false;
      };
      for (const piece of pieces.values()) {
        let w = 0, k = 0;
        piece.places.forEach((p, i) => {
          const hit = isHit(p.x, p.y);
          const m = piece.matrices[i]!;
          if (hit && piece.wrecked.length) { for (const d of piece.wrecked) d.setMatrixAt(w, m); w++; } else { for (const d of piece.whole) d.setMatrixAt(k, m); k++; }
        });
        for (const d of piece.whole) { d.count = k; d.instanceMatrix.needsUpdate = true; }
        for (const d of piece.wrecked) { d.count = w; d.instanceMatrix.needsUpdate = true; }
        wreckedCount += w;
      }
    },
  };
}

/** Prop `p`'s matrix: on the ground under it, turned. */
function placeOf(p: PropPlace, groundAt: HeightFn): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, groundAt(p.x, p.y), -p.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.turn), new THREE.Vector3(1, 1, 1));
}

/** Node `node`'s meshes as instanced draws of `matrices.length` (their own place in the node baked in). */
function drawsOf(node: THREE.Object3D, matrices: readonly THREE.Matrix4[]): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  node.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(node.matrixWorld).invert();
  node.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geometry = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
    const d = new THREE.InstancedMesh(geometry, m.material, matrices.length);
    matrices.forEach((mx, i) => d.setMatrixAt(i, mx));
    d.castShadow = d.receiveShadow = true;
    d.computeBoundingSphere();
    out.push(d);
  });
  return out;
}
