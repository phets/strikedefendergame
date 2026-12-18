/**
 * The operations room's second screen on the right wall (src/ui/room/opsRoom.ts propSpots, `?room=ops`; the owner,
 * 2026-12-18: the pull-down screen that shows UNITS, upgrades, chapters and briefings hangs on the north wall, the
 * gallery's right, in front of the dark perspex plotting board, centred on it and facing the room; both screens near the
 * north-west corner, framing it, the walls brought in toward the table, the same day), and its projector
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

describe('the ops room\'s second screen', () => {
  const fabric = spot('roller_screen_fabric', 'ops room middle screen fabric'), board = spot('plotting_board');
  const left = spot('roller_screen_fabric', 'ops room left screen fabric');

  it('hangs on the north wall, facing the room (south), as the plotting board does', () => {
    expect(fabric.yaw).toBe(0); expect(board.yaw).toBe(0);
    expect(fabric.at.z).toBeLessThan(-0.9 - 1);
  });
  it('is centred on the plotting board, in front of it, its roller over the board\'s top (2.1 m high)', () => {
    expect(fabric.at.x).toBeCloseTo(board.at.x);
    expect(fabric.at.z).toBeGreaterThan(board.at.z + 0.06);
    expect(fabric.at.y).toBeGreaterThan(board.at.y + 2.1);
  });
  it('leaves the left screen on the west wall, facing east', () => {
    expect(left.yaw).toBeCloseTo(Math.PI / 2);
    expect(left.at.x).toBeLessThan(-1.2 - 1);
  });
  it('frames the north-west corner with the left one, close to it, a gap and the corner post between them', () => {
    // (The walls' faces: the props on them stand off by their own depth; the whiteboard and the board behind the screens.)
    const westX = spot('whiteboard').at.x - 0.14, northZ = board.at.z - 0.14, half = 1.15;
    const leftNorth = left.at.z - half, rightWest = fabric.at.x - half;
    expect(leftNorth - northZ).toBeGreaterThan(0.3); expect(leftNorth - northZ).toBeLessThan(0.7);
    expect(rightWest - westX).toBeGreaterThan(0.3); expect(rightWest - westX).toBeLessThan(0.7);
    // (Neither one reaches past the other's face into the corner: each fabric clear of the other's line by 0.15 m.)
    expect(rightWest - left.at.x).toBeGreaterThan(0.15); expect(leftNorth - fabric.at.z).toBeGreaterThan(0.15);
  });
  it('keeps the chair at the table\'s far end and the desk clear of the walls brought in', () => {
    const westX = spot('whiteboard').at.x - 0.14, northZ = board.at.z - 0.14;
    expect(spot('chair_orange').at.x - 0.3 - (westX + 0.14)).toBeGreaterThan(0.1);
    expect(spot('desk').at.z - 0.3 - northZ).toBeGreaterThan(0.5);
    expect(spot('chair_orange').at.x).toBeLessThan(-1.2 - 0.12);
  });
  it('has its projector out in the room in front of it and over it', () => {
    const box = new THREE.Box3(new THREE.Vector3(fabric.at.x - 1.15, fabric.at.y - 1.6, fabric.at.z), new THREE.Vector3(fabric.at.x + 1.15, fabric.at.y, fabric.at.z + 0.01));
    const place = screenPlaceOf(box, new THREE.Vector3(0, 0, 1)), lens = projectorOf(place);
    expect(place.w).toBeCloseTo(2.3);
    expect(lens.z).toBeGreaterThan(place.mid.z + 2); expect(lens.y).toBeGreaterThan(place.top);
    expect(lens.x).toBeCloseTo(place.mid.x);
  });
});
