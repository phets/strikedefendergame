/**
 * The world as the sand table's model (a video game; the table–battle match, the owner of 2026-11-27: "The table
 * terrain model has to be much more detailed and much more similar to the gameplay terrain"): the world built behind
 * the table drawn on the table's top in its place, the same ground, paint, roads, water, houses and trees, by a second
 * pass of the table's chain from a camera derived from the table's (tableCamera), so the dive flies down into the very
 * geometry it lands on (the lead's review of its frames, 2026-11-27).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { PatchBox } from '../../area/patchBox';

/** What the table needs of a built world to draw it as its model. */
export interface TableWorld {
  /** The world's scene (drawn by the table's chain while the table shows; the battle's own after). */
  scene: THREE.Scene;
  /** The patch's square (m, the area's frame): the part of the table the world stands in for. */
  box: PatchBox;
  /** How far round the patch's middle its ground reaches, m: past it the table's bake (the world fades out before it). */
  reach: number;
  /** On the table, cut to `cut` (the table's box of the area, m: the far ground round the patch drawn inside it; the
   * static sun's shadows, no haze) or back to the battle's own. */
  setOnTable(on: boolean, cut?: { x0: number; y0: number; x1: number; y1: number }): void;
  /** The static sun's map drawn again with the next frame (the warm-up's slices: each one's casters built). */
  shadowsAgain(): void;
  /** Before each table frame drawn from `camera` (tableCamera's): the woods' bands chosen for it. */
  update(camera: THREE.PerspectiveCamera): void;
  /** The battle's other likely rungs' shaders built behind the table while it shows the world (after its lamp is lit),
   * a slice a frame, until `signal`; rejected when stopped. */
  warmMore?(signal: AbortSignal): Promise<void>;
  /** What the battle builds later than the world (the staged collapses' bakes) built behind the table, once laid in,
   * until `signal`; rejected when stopped. */
  warmLater?(signal: AbortSignal): Promise<void>;
}

/** The relief's frame as the world's: what tableCamera needs of the table's model (relief.ts). */
interface ReliefFrame { mesh: THREE.Object3D; w: number; d: number; scale: number; low: number; exaggeration: number; cut: { x0: number; y1: number } }

const toRelief = new THREE.Matrix4(), toRoom = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3();

/** Sets `out` to see the world as `table` (the room's camera) sees the relief `r`, its heights at their true size (the
 * relief's mesh held at 1 / `exaggeration` up: three's cameras keep no scale, so a raise cannot be carried by one): the
 * world's frame (x east, y up, z south, m) mapped onto the relief's (relief.ts `at`) and on into the room by the relief's
 * own matrix, a uniform scale `k`; `out` at the table camera's place in the world, turned as it is, its near and far
 * 1 / k as far, so its picture and its depths are the table camera's (the nearer of the two passes wins). */
export function tableCamera(out: THREE.PerspectiveCamera, table: THREE.PerspectiveCamera, r: ReliefFrame): THREE.PerspectiveCamera {
  const s = r.scale, sy = s * r.exaggeration;
  toRelief.set(s, 0, 0, -r.cut.x0 * s - r.w / 2, 0, sy, 0, -r.low * sy, 0, 0, s, r.cut.y1 * s - r.d / 2, 0, 0, 0, 1);
  r.mesh.scale.y = 1 / r.exaggeration;
  r.mesh.updateWorldMatrix(true, false);
  table.updateMatrixWorld();
  toRoom.multiplyMatrices(r.mesh.matrixWorld, toRelief);
  toRoom.decompose(size.set(0, 0, 0), out.quaternion, size);
  const k = size.x;
  toRoom.invert();
  turn.multiplyMatrices(toRoom, table.matrixWorld);
  out.position.setFromMatrixPosition(turn);
  turn.extractRotation(turn);
  out.quaternion.setFromRotationMatrix(turn);
  out.scale.set(1, 1, 1);
  out.matrixAutoUpdate = true;
  out.updateMatrixWorld(true);
  Object.assign(out, { fov: table.fov, aspect: table.aspect, zoom: table.zoom, near: table.near / k, far: table.far / k, coordinateSystem: table.coordinateSystem });
  out.view = table.view ? { ...table.view } : null;
  out.updateProjectionMatrix();
  return out;
}
