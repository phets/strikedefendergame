/**
 * The operations room's York layout (src/ui/room/opsRoom.ts propSpots, `?room=ops`; the owner's York round,
 * 2026-12-18; swapped by the owner live, 2026-12-19): laid round the map table turned a quarter (its long side
 * north-south), the one big pull-down screen on the north wall facing the table's end, the see-through map on the east
 * wall in front of it, one pane, with a phone on its right-hand stile, the cabinets with their clipboards on the east
 * wall south of the map, at least three troughs, nothing standing on the map, and the screen's projector following it
 * (roomScreens.ts projectorOf). Rules, not the file's numbers: the owner moves things live in opsLayout.json.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { propSpots } from '../../src/ui/room/opsRoom';
import { opsLayout } from '../../src/ui/room/opsLayout';
import { projectorOf, screenPlaceOf } from '../../src/ui/room/roomScreens';

// A map 2.4 x 1.8 m (unturned, as the case's lid holds it) with its middle at the origin, its level 1 m over the floor
// at 0.1: turned, 1.8 east-west and 2.4 north-south.
const spots = propSpots({ x: 0, z: 0, hx: 1.2, hz: 0.9, y: 1, floor: 0.1 });
const spot = (prop: string, keep?: string) => spots.find(s => s.prop === prop && (keep === undefined || s.keep === keep))!;
const all = (prop: string) => spots.filter(s => s.prop === prop);
const TURNED = { hx: 0.9, hz: 1.2 } as const;
const LAY = opsLayout();

describe('the ops room\'s York layout', () => {
  const fabric = spot('roller_screen_fabric', 'ops room middle screen fabric'), board = spot('york_board'), cabinets = all('cabinet');

  it('has one screen, on the north wall facing the table (south), across from the table\'s end', () => {
    expect(all('roller_screen_fabric')).toHaveLength(1);
    expect(fabric.yaw).toBeCloseTo(0);
    expect(fabric.at.z).toBeLessThan(-TURNED.hz - 1);
    expect(fabric.at.z).toBeGreaterThan(LAY.walls.north);
    // (Its width meets the table's: slid along the wall, it still faces the table.)
    expect(Math.abs(fabric.at.x)).toBeLessThan(LAY.screen.w / 2 + TURNED.hx);
  });
  it('has the see-through map on the east wall in front of it, its perspex with it, a phone on its right-hand stile', () => {
    expect(board.yaw).toBeCloseTo(-Math.PI / 2);
    expect(board.at.x).toBeGreaterThan(TURNED.hx + 1);
    expect(board.at.x).toBeLessThan(LAY.walls.east);
    expect(spot('york_board_map').at.distanceTo(board.at)).toBeCloseTo(0);
    // (One pane, no mullion: the owner, 2026-12-18; the phone on the right-hand stile, 0.16 wide (turned to face west,
    // its right hand is south), in front of the frame.)
    const stileZ = board.at.z + LAY.board.w / 2 - 0.08;
    expect(all('wall_phone').some(p => Math.abs(p.at.z - stileZ) < 1e-6 && p.at.x < board.at.x)).toBe(true);
  });
  it('puts the cabinets and their clipboards on the east wall south of the map, clear of it', () => {
    expect(cabinets).toHaveLength(2); expect(all('clipboards')).toHaveLength(2);
    for (const c of cabinets) { expect(c.yaw).toBeCloseTo(-Math.PI / 2); expect(c.at.z - 0.45).toBeGreaterThan(board.at.z + LAY.board.w / 2); }
  });
  it('hangs at least three troughs, each with its lit cover kept apart', () => {
    expect(all('fluorescent_trough').length).toBeGreaterThanOrEqual(3);
    expect(all('fluorescent_trough_diffuser').every(d => d.keep?.startsWith('ops room trough diffuser'))).toBe(true);
  });
  it('keeps the desk clear of the map\'s ledge, the screen and the table, and the chairs clear of the table', () => {
    const desk = spot('desk');
    expect(desk.at.x + 0.45).toBeLessThan(board.at.x - LAY.board.depth - 0.12);
    expect(desk.at.z - 0.3).toBeGreaterThan(fabric.at.z + 0.12);
    expect(desk.at.z + 0.3).toBeLessThan(-TURNED.hz - 0.12);
    expect(spot('chair_orange').at.z - 0.3).toBeGreaterThan(TURNED.hz + 0.12);
    expect(spot('chair_green').at.x + 0.3).toBeLessThan(-TURNED.hx - 0.12);
  });
  it('stands nothing on the map: its markers stay clear (the table\'s things on its phone panel past the near end)', () => {
    const over = spots.filter(s => s.at.y < 0.1 + LAY.walls.high && Math.abs(s.at.x) < TURNED.hx && Math.abs(s.at.z) < TURNED.hz);
    expect(over.map(s => s.prop)).toEqual([]);
  });
  it('has its projector out in the room in front of the screen and over it', () => {
    const box = new THREE.Box3(new THREE.Vector3(fabric.at.x - 1.1, fabric.at.y - 1.9, fabric.at.z), new THREE.Vector3(fabric.at.x + 1.1, fabric.at.y, fabric.at.z + 0.01));
    const place = screenPlaceOf(box, new THREE.Vector3(0, 0, 1)), lens = projectorOf(place);
    expect(place.w).toBeCloseTo(2.2);
    expect(lens.z).toBeGreaterThan(place.mid.z + 2); expect(lens.y).toBeGreaterThan(place.top);
    expect(lens.x).toBeCloseTo(place.mid.x);
  });
});
