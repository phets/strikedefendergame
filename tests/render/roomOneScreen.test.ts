/**
 * The operations room's one screen (src/ui/room/opsRoom.ts propSpots, `?room=ops`; the owner, 2026-12-18: one
 * pull-down screen does everything, on the north wall in front of the dark perspex plotting board, centred on the
 * table's north side; the room mirrored, the shelving on an east wall facing it across the table), and its projector
 * following it (roomScreens.ts projectorOf: out in front of it and over it).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { propSpots } from '../../src/ui/room/opsRoom';
import { projectorOf, screenPlaceOf } from '../../src/ui/room/roomScreens';

// A map 2.4 x 1.8 m with its middle at the origin, its level 1 m over the floor at 0.1.
const spots = propSpots({ x: 0, z: 0, hx: 1.2, hz: 0.9, y: 1, floor: 0.1 });
const spot = (prop: string, keep?: string) => spots.find(s => s.prop === prop && (keep === undefined || s.keep === keep))!;

describe('the ops room\'s one screen', () => {
  const fabric = spot('roller_screen_fabric', 'ops room middle screen fabric'), board = spot('plotting_board');

  it('is the only screen: no left screen, whiteboard or DISPLAY E', () => {
    expect(spots.filter(s => s.prop === 'roller_screen_fabric')).toHaveLength(1);
    for (const gone of ['whiteboard', 'whiteboard_face', 'display_plate_e']) expect(spots.some(s => s.prop === gone)).toBe(false);
  });
  it('hangs on the north wall facing the room (south), centred on the table\'s north side', () => {
    expect(fabric.yaw).toBe(0); expect(board.yaw).toBe(0);
    expect(fabric.at.z).toBeLessThan(-0.9 - 1);
    expect(fabric.at.x).toBeCloseTo(0);
  });
  it('is centred on the plotting board, in front of it, its roller over the board\'s top (2.1 m high)', () => {
    expect(fabric.at.x).toBeCloseTo(board.at.x);
    expect(fabric.at.z).toBeGreaterThan(board.at.z + 0.06);
    expect(fabric.at.y).toBeGreaterThan(board.at.y + 2.1);
  });
  it('has the shelving on the east wall, facing west into the room', () => {
    const shelf = spot('shelving');
    expect(shelf.yaw).toBeCloseTo(-Math.PI / 2);
    expect(shelf.at.x).toBeGreaterThan(1.2 + 1);
  });
  it('keeps the north wall\'s phone between the board and the east wall', () => {
    const shelfX = spot('shelving').at.x + 0.13, phone = spot('wall_phone');
    expect(phone.at.x).toBeGreaterThan(board.at.x + 1.25); expect(phone.at.x).toBeLessThan(shelfX - 0.2);
  });
  it('keeps the chairs and the desk clear of the walls and the shelving', () => {
    const eastX = spot('shelving').at.x + 0.13, northZ = board.at.z - 0.14, chair = spot('chair_orange'), shelf = spot('shelving');
    expect(eastX - (chair.at.x + 0.3)).toBeGreaterThan(0.1);
    expect(shelf.at.z - 0.35 - (chair.at.z + 0.3)).toBeGreaterThan(0);
    expect(chair.at.x).toBeGreaterThan(1.2 + 0.12);
    expect(spot('desk').at.z - 0.3 - northZ).toBeGreaterThan(0.5);
  });
  it('has its projector out in the room in front of it and over it', () => {
    const box = new THREE.Box3(new THREE.Vector3(fabric.at.x - 1.15, fabric.at.y - 1.6, fabric.at.z), new THREE.Vector3(fabric.at.x + 1.15, fabric.at.y, fabric.at.z + 0.01));
    const place = screenPlaceOf(box, new THREE.Vector3(0, 0, 1)), lens = projectorOf(place);
    expect(place.w).toBeCloseTo(2.3);
    expect(lens.z).toBeGreaterThan(place.mid.z + 2); expect(lens.y).toBeGreaterThan(place.top);
    expect(lens.x).toBeCloseTo(place.mid.x);
  });
});
