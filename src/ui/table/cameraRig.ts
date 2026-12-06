/**
 * The chapter screen's camera (a video game's map room of sand tables, tableScreen.ts): eased from one view to the
 * next, a slow drift once there, its near plane following its height over the model, a callback along each move (the
 * dive's flattening) and one once it ends.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { TABLE } from './tableScene';
import { ease, NEAR_PLANE, type Shot } from './tableShots';

/** How long the camera takes to a mission and back over the table, s (a move's default). */
const MOVE_S = 1.1;
/** How far the camera drifts once arrived, m: over the table, and in the room or at a seat. */
const DRIFT_M = { table: 0.012, room: 0.03 } as const;

/** The camera's rig: its moves and where it stands now. */
interface CameraRig {
  /** The point the camera looks at now. */
  readonly look: THREE.Vector3;
  /** Eases from where the camera is to `shot` over `seconds`, calling `along` with the move's share (0 to 1) each
   * frame and `then` once it has ended. */
  moveTo(shot: Shot, seconds?: number, along?: (u: number) => void, then?: () => void): void;
  /** Puts the camera at `shot` at once. */
  jumpTo(shot: Shot): void;
  /** The camera placed for now (the clock's): the move's eased share, the drift once arrived (none while `busy`; the
   * table's or the room's), its near plane; the move's `along` called. */
  place(busy: boolean, atTable: boolean): void;
  /** Calls the move's `then` once it has ended (once). */
  arriveIfDone(): void;
  /** The move started again at `s` (the clock's): its first frame's cost not counted as the move's. */
  restartAt(s: number): void;
  /** Drops the move's callbacks (the screen freed). */
  drop(): void;
}

/** The rig of `camera`, standing at `start`, its time read from `clock` (s). */
export function createCameraRig(camera: THREE.PerspectiveCamera, start: Shot, clock: () => number): CameraRig {
  let from = start, to = start, movedAtS = 0, moveS = MOVE_S;
  let flatten: ((u: number) => void) | null = null, arrived: (() => void) | null = null;
  const look = new THREE.Vector3().copy(start.look);
  return {
    look,
    moveTo(shot, seconds = MOVE_S, along, then) {
      from = { pos: camera.position.clone(), look: look.clone(), fov: camera.fov };
      to = shot; movedAtS = clock(); moveS = seconds; flatten = along ?? null; arrived = then ?? null;
    },
    jumpTo(shot) { from = to = shot; camera.position.copy(shot.pos); look.copy(shot.look); },
    place(busy, atTable) {
      const now = clock(), u = ease((now - movedAtS) / moveS), drift = u >= 1 && !busy ? (atTable ? DRIFT_M.table : DRIFT_M.room) : 0;
      camera.position.lerpVectors(from.pos, to.pos, u);
      camera.position.x += Math.sin(now * 0.31) * drift; camera.position.y += Math.sin(now * 0.23 + 1) * drift * 0.5;
      look.lerpVectors(from.look, to.look, u);
      camera.lookAt(look);
      camera.fov = from.fov + (to.fov - from.fov) * u;
      // (The near plane a share of the camera's height over the model's top: 8 mm only where the dive needs it, at the
      // model's ground; at 8 mm everywhere, the depth's precision at the back wall was some 0.5 mm, the boards' faces
      // 0.5 mm off their frames, and they fought on the owner's laptop.)
      camera.near = THREE.MathUtils.clamp((camera.position.y - TABLE.top - NEAR_PLANE.model) * NEAR_PLANE.share, NEAR_PLANE.least, NEAR_PLANE.most);
      camera.updateProjectionMatrix();
      flatten?.(Math.min(1, (now - movedAtS) / moveS));
    },
    arriveIfDone() { if (arrived && clock() - movedAtS >= moveS) { const a = arrived; arrived = null; a(); } },
    restartAt(s) { movedAtS = s; },
    drop() { flatten = null; arrived = null; },
  };
}
