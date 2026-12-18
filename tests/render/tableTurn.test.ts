/**
 * The operations room's map table turned a quarter clockwise (in the strike video game; src/ui/table/mapTurn.ts,
 * `?room=ops`, the owner's of 2026-12-18): a pick on a mission's area of the turned table still lands on that mission's
 * place on its slide (the slide is painted unturned, the light reads it in the turned frame: projector.ts frameUv), and
 * the dive from the gallery lands on the battle's north-up camera, its heading turning one way only, never through a
 * half turn.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { frameUv, frameReach, type Frame } from '../../src/ui/table/projector';
import { mapTurnAbout, OPS_MAP_TURN } from '../../src/ui/table/mapTurn';
import { galleryShot } from '../../src/ui/room/opsRoom';
import { onTable, ease } from '../../src/ui/table/tableShots';
import { tableCamera } from '../../src/render/core/tableWorld';
import { zargesLayout } from '../../src/ui/table/zargesLayout';
import type { TableScene } from '../../src/ui/table/tableScene';

const TOP = 0.9, LENS_Y = TOP + 6.5, L = zargesLayout(0, -0.42);
/** The map's middle, the turn's pivot (room.ts: the open lid's map). */
const pivot = new THREE.Vector3(0, 0, L.lidZ);
/** The table's light's pool over the map, unturned and turned (room.ts's ops pool). */
const flat: Frame = { x: 0, z: L.lidZ, hx: L.innerW / 2, hz: L.innerD / 2 }, turned: Frame = { ...flat, turn: OPS_MAP_TURN };
const toRoom = mapTurnAbout(pivot, OPS_MAP_TURN);

describe('the ops room\'s turned map table', () => {
  it('turns the map a quarter clockwise seen from above: its north to the room\'s east', () => {
    const north = new THREE.Vector3(0, TOP, L.lidZ - 0.5).applyMatrix4(toRoom);
    expect(north.x).toBeCloseTo(0.5, 9); expect(north.z).toBeCloseTo(L.lidZ, 9);
    // (The light's pool round the turned map: its long and short sides swapped in the room.)
    const r = frameReach(turned);
    expect(r.hx).toBeCloseTo(flat.hz, 9); expect(r.hz).toBeCloseTo(flat.hx, 9);
  });
  it('picks the same place on the slide wherever a mission\'s area lies on the turned map', () => {
    for (const [x, y, z] of [[0.6, TOP + 0.02, L.lidZ - 0.3], [-0.9, TOP + 0.05, L.lidZ + 0.4], [0.2, TOP, L.lidZ + 0.7], [-0.3, TOP + 0.1, L.lidZ - 0.6]] as const) {
      // (The place on the slide as painted, in the map's own frame; the same place on the turned table in the room.)
      const painted = frameUv(x, y, z, flat, LENS_Y, TOP), room = new THREE.Vector3(x, y, z).applyMatrix4(toRoom);
      const picked = frameUv(room.x, room.y, room.z, turned, LENS_Y, TOP);
      expect(picked[0]).toBeCloseTo(painted[0], 9); expect(picked[1]).toBeCloseTo(painted[1], 9);
      // (Unturned, the light would read another place.)
      const wrong = frameUv(room.x, room.y, room.z, flat, LENS_Y, TOP);
      expect(Math.hypot(wrong[0] - painted[0], wrong[1] - painted[1])).toBeGreaterThan(0.05);
    }
  });

  // The table: its holder turned as room.ts's map holder, the relief's frame at the map's middle (relief.ts `at`: x
  // east, -z north, 1/1000 scale).
  const holder = new THREE.Group(), mesh = new THREE.Object3D(), scale = 1e-4, cut = { x0: 0, y1: 20000 }, w = 2.4, d = 2;
  holder.matrixAutoUpdate = false; holder.matrix.copy(toRoom);
  mesh.position.set(0, TOP + 0.05, L.lidZ); holder.add(mesh); holder.updateMatrixWorld(true);
  const relief = { scale, at: (x: number, y: number, lift = 0) => new THREE.Vector3((x - cut.x0) * scale - w / 2, lift, (cut.y1 - y) * scale - d / 2) };
  const scene = { relief, world: (v: THREE.Vector3) => mesh.localToWorld(v.clone()) } as unknown as TableScene;
  const battle = { at: { x: 12000, y: 9000 }, az: 0, el: 0.75, dist: 1500 };

  it('lands the dive on the battle\'s north-up camera', () => {
    const land = onTable(scene, battle, 1), cam = new THREE.PerspectiveCamera(land.fov, 16 / 9, 0.01, 100);
    cam.position.copy(land.pos); cam.lookAt(land.look); cam.updateMatrixWorld();
    // (In the room the camera looks along the map's north: the room's east.)
    const dir = land.look.clone().sub(land.pos);
    expect(dir.x).toBeGreaterThan(0); expect(Math.abs(dir.z)).toBeLessThan(1e-9);
    // (Seen in the battle's world, as the world pass draws it (tableCamera): looking north (-z), no roll.)
    const world = tableCamera(new THREE.PerspectiveCamera(), cam, { mesh, w, d, scale, low: 0, exaggeration: 1, cut });
    const ahead = world.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(world.quaternion);
    expect(Math.abs(ahead.x)).toBeLessThan(1e-6); expect(ahead.z).toBeLessThan(0);
    expect(Math.abs(up.x)).toBeLessThan(1e-6); expect(up.y).toBeGreaterThan(0);
  });
  it('turns the camera one way only from the gallery to the landing, less than a half turn, no snap', () => {
    const from = galleryShot(L, TOP), to = onTable(scene, battle, 1);
    const headingAt = (u: number) => {
      const e = ease(u), pos = from.pos.clone().lerp(to.pos, e), look = from.look.clone().lerp(to.look, e);
      return Math.atan2(look.x - pos.x, -(look.z - pos.z));
    };
    let was = headingAt(0), sign = 0, total = 0;
    for (let k = 1; k <= 200; k++) {
      const now = headingAt(k / 200), step = now - was;
      // (No jump between two frames, and never back the other way.)
      expect(Math.abs(step)).toBeLessThan(0.05);
      if (Math.abs(step) > 1e-9) { if (sign === 0) sign = Math.sign(step); expect(Math.sign(step)).toBe(sign); }
      total += step; was = now;
    }
    expect(Math.abs(total)).toBeLessThan(Math.PI);
    // (Ending on the room's east: the turned map's north.)
    expect(was).toBeCloseTo(Math.PI / 2, 6);
  });
});
