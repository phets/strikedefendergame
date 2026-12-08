/**
 * The chapter screen's camera views (a video game's map room of sand tables, tableScreen.ts): over the whole table, a
 * mission's flag, the battle's camera on the table, the room and a seat in it; and the ease the camera moves with.
 * Pure: each takes what it looks at as its arguments.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { CameraState } from '../../contract/snapshot';
import { EXAGGERATION } from './relief';
import type { Room } from './room';
import { TABLE, type TableScene } from './tableScene';

/** A view of the camera: where it stands, what it looks at, its field of view (deg). */
export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/** The battle's field of view (src/render/view.ts), deg. */
export const BATTLE_FOV = 35;
/** How long the camera takes to and from the room, s. */
export const ROOM_S = 2.0;

/** The room camera's near plane, m: `share` of its height over the model's highest ground (TABLE.top + `model`),
 * between `least` (the dive's end, at the model's ground) and `most`. */
export const NEAR_PLANE = { model: 0.12, share: 0.25, least: 0.008, most: 0.2 } as const;

/** Eases 0 to 1 (smoother step). */
export const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * v * (v * (6 * v - 15) + 10); };

/** The table's relief as tableCamera reads it. */
export const reliefFrame = (scene: TableScene) => ({ mesh: scene.relief.mesh, w: scene.relief.w, d: scene.relief.d, scale: scene.relief.scale, low: scene.relief.low, exaggeration: EXAGGERATION, cut: scene.relief.cut });

/** The battle's camera `c` (the area's frame) as a camera on the table, the heights raised `exaggeration` times. */
export function onTable(scene: TableScene, c: CameraState, exaggeration: number): Shot {
  const r = scene.relief, h = Math.cos(c.el) * c.dist, at = r.at(c.at.x, c.at.y, 0, exaggeration);
  const from = r.at(c.at.x - Math.sin(c.az) * h, c.at.y - Math.cos(c.az) * h, 0, exaggeration);
  from.y = at.y + Math.sin(c.el) * c.dist * r.scale;
  return { pos: scene.world(from), look: scene.world(at), fov: BATTLE_FOV };
}

/** The view over the whole table at `x` along the room (the shelf along the frame's bottom, the plates at its sides). */
export function overview(aspect: number, x: number): Shot {
  // (A narrower screen stands back, so the plates stay in.)
  const back = Math.max(1, 1.78 / aspect);
  return { pos: new THREE.Vector3(x - 0.08, 0.95 + 1.45 * back, 0.4 + 2.5 * back), look: new THREE.Vector3(x - 0.08, TABLE.top, -0.02), fov: 40 };
}

/** The view of mission `id`: its sign and every road its enemies come in on, framed from the front and above, close
 * enough that the shelf leaves the frame (the owner, 2026-12-07: the camera frames the mission's area). */
export function focusOf(scene: TableScene, id: string, aspect = 16 / 9): Shot {
  const f = scene.flags.get(id), sign = new THREE.Vector3();
  if (!f) return overview(aspect, 0);
  f.group.getWorldPosition(sign);
  const area = new THREE.Box3().expandByPoint(sign);
  for (const road of f.roads) area.expandByPoint(scene.world(road.getPoint(0))).expandByPoint(scene.world(road.getPoint(1)));
  const look = area.getCenter(new THREE.Vector3()), size = area.getSize(new THREE.Vector3());
  // (The sign stands up from the sand, open in focus: the look raised toward its panel; the distance from the area's
  // spread, wider screens a little nearer.)
  look.y = TABLE.top + 0.34;
  const spread = Math.max(0.55, size.x / Math.min(1.6, aspect / 1.1), size.z * 1.4), dist = 0.7 + spread * 1.15;
  return { pos: look.clone().add(new THREE.Vector3(-0.08, 0.62, 0.78).normalize().multiplyScalar(dist)), look, fov: 40 };
}

/** The room's view: down the row of tables from its near end, the first table near, the rest going into the room, the
 * boards over them (a narrower screen stands back). */
export function roomShot(room: Pick<Room, 'x'>, n: number, aspect: number): Shot {
  const mid = room.x(n - 1) / 2, back = Math.max(1, 1.78 / aspect);
  // (From beside the first table, looking down the row: the near tables fill the frame's foot, the rest and the end
  // wall's map close it; no empty floor.)
  return { pos: new THREE.Vector3(room.x(0) - 4.6 * back, 3.4, 3.9 * back), look: new THREE.Vector3(mid + 2.2, 1.15, -1.1), fov: 46 };
}

/** The look at seat `k`'s table from the room (a locked one under its sheet, its board over it); `near` closer, for the
 * end of the unlock's push-in. */
export function seatShot(room: Pick<Room, 'x'>, k: number, near = false): Shot {
  const x = room.x(k);
  return near ? { pos: new THREE.Vector3(x - 0.7, 2.75, 3.7), look: new THREE.Vector3(x, 1.45, -1.2), fov: 44 } : { pos: new THREE.Vector3(x - 0.9, 2.6, 3.9), look: new THREE.Vector3(x, 1.25, -0.9), fov: 44 };
}
