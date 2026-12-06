/**
 * The map room's furniture (a video game's chapter screen): the extinguisher and the ceiling's caged lamps, the
 * situation map under its picture light, the door and the crates, and along the back wall the cable tray, the radio
 * desk and its lamp, the filing cabinets, the clock and the status board (each piece's model in roomKit.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { bunkerDoor, cableTray, cageLamp, chair, crates, droppedCable, extinguisher, filingCabinet, radioDesk, situationMap, buildStatusBoard, buildWallClock } from './roomKit';
import { SPACING_M, CEILING_M, WALL_Z_M } from './roomShell';
import type { Seat } from './room';

/** The extinguisher by the door and the ceiling's caged lamps in `scene`, from `start` to `end` along the room. */
export function cagesAndExtinguisher(scene: THREE.Scene, start: number, end: number): void {
  // The ceiling's caged lamps over the tables, dimmed for the night (light enough to give the ceiling a shape); the
  // extinguisher by the door.
  const ext = extinguisher();
  ext.rotation.y = -Math.PI / 2; ext.position.set(end - 0.02, 0.55, 3.6);
  scene.add(ext);
  for (let x = start + 1.2 + SPACING_M * 1.25; x < end - 1; x += SPACING_M) { const cage = cageLamp(); cage.position.set(x, CEILING_M - 0.4, 1.4); scene.add(cage); }
}

/** The end wall's situation map in `scene` (the wall at `end`), its chapters' places of `seats`, under its light. */
export function hangMap(scene: THREE.Scene, seats: readonly Seat[], end: number): void {
  // The end wall's situation map, lit by its own picture light; the chapters' places ringed on it.
  const map = situationMap(3.6, 2.2, seats.filter(s => s.chapter).map((s, k) => ({ u: 0.38 + 0.12 * k, v: 0.62 - 0.36 * k, n: s.n })));
  map.rotation.y = -Math.PI / 2; map.position.set(end - 0.03, 2.35, -0.6);
  const mapLight = new THREE.SpotLight(0xffe6c0, 14, 7, 0.75, 0.6, 1.4);
  mapLight.position.set(end - 2.2, 4.4, -0.6); mapLight.target.position.set(end, 2.35, -0.6);
  scene.add(map, mapLight, mapLight.target);
}

/** The door and the crates in `scene` by the end wall at `end` (its number from the `seats`). */
export function doorAndCrates(scene: THREE.Scene, seats: readonly Seat[], end: number): void {
  // By the end wall: the door under the red lamp, crates stacked beside it.
  const door = bunkerDoor(seats.length + 7), stack = crates(5, 3);
  door.rotation.y = -Math.PI / 2; door.position.set(end - 0.02, 0, 2.7);
  stack.rotation.y = -Math.PI / 2 + 0.08; stack.position.set(end - 0.55, 0, 4.4);
  scene.add(door, stack);
}

/** The back wall's furniture in `scene`, from `start` the room's `span` m, for `n` seats (seat `k`'s middle at
 * `xOf(k)`): its clock and status board returned, to keep the time and be written. */
export function furnishBackWall(scene: THREE.Scene, start: number, span: number, n: number, xOf: (k: number) => number) {
  // Along the back wall: cable trays near the ceiling, a radio desk, filing cabinets, the status board and the clock.
  const tray = cableTray(span - 0.4);
  tray.position.set(start + span / 2, 4.15, WALL_Z_M + 0.16);
  scene.add(tray);
  const desk = radioDesk(), seatAt = chair(), deskAt = xOf(0) + SPACING_M / 2;
  desk.position.set(deskAt, 0, WALL_Z_M + 0.42);
  seatAt.position.set(deskAt - 0.15, 0, WALL_Z_M + 1.05); seatAt.rotation.y = Math.PI + 0.5;
  const deskLamp = new THREE.PointLight(0xffd9a0, 1.6, 2.6, 2);
  deskLamp.position.set(deskAt - 0.62, 1.0, WALL_Z_M + 0.3);
  // (The radio's cable drops from the tray in the gap between two chapters' boards (each 3 m wide over its seat): one
  // hung in front of the next board hid a letter of its name, LÜBECK's C.)
  const gap = SPACING_M / 2 - 1.5;
  scene.add(desk, seatAt, deskLamp, droppedCable(new THREE.Vector3(deskAt + gap * 0.6, 4.12, WALL_Z_M + 0.1), new THREE.Vector3(deskAt + gap * 0.75, 0.95, WALL_Z_M + 0.12)));
  for (let k = 1; k < n; k++) {
    for (let j = 0; j < (k % 2 ? 2 : 1); j++) { const cab = filingCabinet(k * 2 + j); cab.position.set(xOf(k) + SPACING_M / 2 - 0.26 + j * 0.5, 0, WALL_Z_M + 0.33); scene.add(cab); }
  }
  const clock = buildWallClock();
  clock.group.position.set(deskAt + 1.05, 2.75, WALL_Z_M + 0.04);
  const board = buildStatusBoard([]);
  board.group.position.set(deskAt - 0.15, 2.05, WALL_Z_M + 0.03);
  board.group.scale.setScalar(1.3);
  scene.add(clock.group, board.group);
  return { clock, board };
}
