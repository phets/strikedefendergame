/**
 * The farm, village, garden and border kits drawn where propPlan.ts and borderCourse.ts place them (in the strike video
 * game): each kit material's meshes, whole and wrecked, of every piece one batch (three's BatchedMesh: one draw's set-up,
 * each piece's run of places a draw call in it) over the patch, set on the drawn ground. (One instanced draw a piece's
 * mesh was some 55 draws, and as many again in the shadows, EAST QUARTER on the 3070, 2026-12-12: three's set-up of a
 * draw some 18 µs of the frame's script each.) A prop
 * within a burst's reach shows its wreck from the burst's time (the READMEs' cheap damaged look, on the same
 * footprint); before it, its whole self, so a replay and a scrub draw the same. The border fence's panels a vehicle
 * drove through fall flat from the crossing's time (fenceFall.ts). A kit that does not load leaves its props out, with a warning.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import type { BurstPose, FenceBreakPose } from '../../contract/snapshot';
import { fallsOf, tipOf, type PanelFall } from './fenceFall';
import type { PropPlace } from './propPlacement';
import { FAR_FORCED } from '../farForced';
import type { HeightFn } from '../types';

/** A burst's reach for a prop: its radius times this, and this much more for the prop's own size, m. */
const REACH = { share: 1.1, more: 1.5 } as const;

/** A piece's mesh in its batch: the batch, and its instance there a place of the piece's. */
interface Draw { batch: THREE.BatchedMesh; ids: number[] }

/** One piece's draws: its whole and wrecked meshes' instances, and its props (their places and matrices). */
interface Piece { whole: Draw[]; wrecked: Draw[]; places: PropPlace[]; matrices: THREE.Matrix4[] }

/** A mesh of a piece to batch: its geometry (its place in the piece baked in), its material, and its places. */
interface Part { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: readonly THREE.Matrix4[]; isShown: boolean; into: Draw[] }

/** The props' layer: its group, `update` (each frame: the battle's landed bursts, its time, and where vehicles have
 * driven through the border fence) and how many stand wrecked. */
export interface Props { group: THREE.Group; update(bursts: readonly BurstPose[], time: number, breaks?: readonly FenceBreakPose[]): void; wrecked(): number; ready: Promise<void> }

/** The border kit's fence panel (fenceFall.ts lays those a vehicle drove through flat). */
const FENCE = 'border_fence';
/** No crossing of the fence. */
const NO_BREAKS: readonly FenceBreakPose[] = [];

/** The props `places` from the kits at `kits` (each kit's file's URL), set on `groundAt`. */
export function createProps(places: readonly PropPlace[], kits: Readonly<Record<PropPlace['kit'], string>>, groundAt: HeightFn): Props {
  const group = new THREE.Group(), pieces = new Map<string, Piece>();
  group.name = 'props';
  // (Which props show their wreck now, as last drawn; changed only when a burst lands or the time goes back.)
  let shown = '', wreckedCount = 0;
  // (The fence's falls, worked out again only when a crossing is added or the battle starts again; and each falling
  // panel's tip as last drawn, so a panel lying still is not set again.)
  const falls = new Map<number, PanelFall>(), fallen: number[] = [], tipped = new Map<number, number>(), tip = new THREE.Matrix4(), laid = new THREE.Matrix4();
  let breaksFor: readonly FenceBreakPose[] | null = null, breaksSeen = -1;
  /** Fence panel `i` of `piece` drawn tipped `angle` rad about its run (0: standing). */
  const tipPanel = (piece: Piece, i: number, angle: number) => {
    laid.multiplyMatrices(piece.matrices[i]!, tip.makeRotationX(angle));
    for (const d of piece.whole) d.batch.setMatrixAt(d.ids[i]!, laid);
    for (const d of piece.wrecked) d.batch.setMatrixAt(d.ids[i]!, laid);
  };
  /** The fence's panels laid as the crossings `breaks` have it at game time `time`. */
  const layFence = (breaks: readonly FenceBreakPose[], time: number) => {
    const fence = pieces.get(FENCE);
    if (!fence) return;
    if (breaks !== breaksFor || breaks.length !== breaksSeen) {
      breaksFor = breaks; breaksSeen = breaks.length;
      fallsOf(fence.places, breaks, falls);
      // (A panel no crossing lays any more, the battle begun again: standing.)
      for (const i of tipped.keys()) if (!falls.has(i)) tipPanel(fence, i, 0);
      tipped.clear();
      fallen.length = 0;
      for (const i of falls.keys()) fallen.push(i);
    }
    for (const i of fallen) {
      const angle = tipOf(falls.get(i)!, time);
      if (tipped.get(i) === angle) continue;
      tipped.set(i, angle);
      tipPanel(fence, i, angle);
    }
  };
  const ready = Promise.all((['farm', 'village', 'garden', 'border'] as const).map(async kit => {
    const mine = places.filter(p => p.kit === kit);
    if (!mine.length) return;
    try {
      const g = await createGltfLoader().loadAsync(kits[kit]), parts: Part[] = [];
      for (const name of new Set(mine.map(p => p.piece))) {
        // (A piece's `_lod1` where its kit has one, the garden kit's: from the closest zoom, 150 m, it is all that reads.)
        // (Its card, the far level, when the page asks for the far levels: farForced.ts.)
        const card = FAR_FORCED.has('props') ? g.scene.getObjectByName(`${name}_card`) : undefined;
        const whole = card ?? g.scene.getObjectByName(`${name}_lod1`) ?? g.scene.getObjectByName(name), wreck = (FAR_FORCED.has('props') ? g.scene.getObjectByName(`${name}_wrecked_card`) : undefined) ?? g.scene.getObjectByName(`${name}_wrecked`);
        if (!whole) { console.warn(`props: ${kit}_kit has no ${name}`); continue; }
        const at = mine.filter(p => p.piece === name), matrices = at.map(p => placeOf(p, groundAt));
        const piece: Piece = { whole: [], wrecked: [], places: at, matrices };
        partsOf(whole, matrices, true, piece.whole, parts);
        if (wreck) partsOf(wreck, matrices, false, piece.wrecked, parts);
        pieces.set(name, piece);
      }
      for (const b of batchesOf(parts)) group.add(b);
    } catch (e) { console.warn(`props: the ${kit} kit did not load, its props left out: ${String(e)}`); }
  })).then(() => { shown = ''; });
  return {
    group, ready, wrecked: () => wreckedCount,
    update(bursts, time, breaks = NO_BREAKS) {
      layFence(breaks, time);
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
        let w = 0;
        piece.places.forEach((p, i) => {
          const isWreck = piece.wrecked.length > 0 && isHit(p.x, p.y);
          for (const d of piece.whole) d.batch.setVisibleAt(d.ids[i]!, !isWreck);
          for (const d of piece.wrecked) d.batch.setVisibleAt(d.ids[i]!, isWreck);
          if (isWreck) w++;
        });
        wreckedCount += w;
      }
    },
  };
}

/** Prop `p`'s matrix: on the ground under it, turned. */
function placeOf(p: PropPlace, groundAt: HeightFn): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, groundAt(p.x, p.y), -p.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.turn), new THREE.Vector3(1, 1, 1));
}

/** Node `node`'s meshes put in `parts` at `matrices` (their own place in the node baked in), each one's draw in `into`. */
function partsOf(node: THREE.Object3D, matrices: readonly THREE.Matrix4[], isShown: boolean, into: Draw[], parts: Part[]): void {
  node.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(node.matrixWorld).invert();
  node.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    parts.push({ geometry: m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld)), material: m.material as THREE.Material, matrices, isShown, into });
  });
}

/** `parts` in batches, one a material and attribute set (a batch's geometries share them): each part's geometry added
 * once and its places in a run of instances, so a run standing whole is one draw call. Culled and sorted as a whole,
 * as the instanced draws were: so a batch's draws are worked out again only when a prop is wrecked or stands again. */
function batchesOf(parts: readonly Part[]): THREE.BatchedMesh[] {
  const kinds = new Map<string, Part[]>();
  for (const part of parts) {
    const g = part.geometry, attrs = Object.entries(g.attributes).map(([n, a]) => `${n}:${a.itemSize}:${a.array.constructor.name}:${a.normalized}`).sort().join(',');
    const key = `${part.material.uuid}|${g.index ? 'i' : '-'}|${attrs}`;
    (kinds.get(key) ?? kinds.set(key, []).get(key)!).push(part);
  }
  return [...kinds.values()].map(same => {
    const vertices = same.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0), indices = same.reduce((n, p) => n + (p.geometry.index?.count ?? 0), 0);
    const batch = new THREE.BatchedMesh(same.reduce((n, p) => n + p.matrices.length, 0), vertices, indices, same[0]!.material);
    batch.perObjectFrustumCulled = false;
    batch.sortObjects = false;
    batch.castShadow = batch.receiveShadow = true;
    for (const part of same) {
      const geometry = batch.addGeometry(part.geometry), ids = part.matrices.map(mx => { const id = batch.addInstance(geometry); batch.setMatrixAt(id, mx); batch.setVisibleAt(id, part.isShown); return id; });
      part.into.push({ batch, ids });
    }
    batch.computeBoundingSphere();
    return batch;
  });
}
