/**
 * The operations room's York layout (src/ui/room/opsRoom.ts propSpots, `?room=ops`; the owner's York round,
 * 2026-12-18): laid round the map table turned a quarter (its long side north-south), the see-through map centred on
 * the north wall, one pane, with a phone on its right-hand stile, the one big pull-down screen on the east wall in the bay the table faces,
 * the cabinets with their clipboards in the north-east bay, three troughs, and the screen's projector following it
 * (roomScreens.ts projectorOf).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { propSpots } from '../../src/ui/room/opsRoom';
import { projectorOf, screenPlaceOf } from '../../src/ui/room/roomScreens';

// A map 2.4 x 1.8 m (unturned, as the case's lid holds it) with its middle at the origin, its level 1 m over the floor
// at 0.1: turned, 1.8 east-west and 2.4 north-south.
const spots = propSpots({ x: 0, z: 0, hx: 1.2, hz: 0.9, y: 1, floor: 0.1 });
const spot = (prop: string, keep?: string) => spots.find(s => s.prop === prop && (keep === undefined || s.keep === keep))!;
const all = (prop: string) => spots.filter(s => s.prop === prop);
const TURNED = { hx: 0.9, hz: 1.2 } as const;

describe('the ops room\'s York layout', () => {
  const fabric = spot('roller_screen_fabric', 'ops room middle screen fabric'), board = spot('york_board'), cabinets = all('cabinet');

  it('has one screen, on the east wall facing the table (west), in the bay the table\'s middle faces', () => {
    expect(all('roller_screen_fabric')).toHaveLength(1);
    expect(fabric.yaw).toBeCloseTo(-Math.PI / 2);
    expect(fabric.at.x).toBeGreaterThan(TURNED.hx + 1);
    expect(Math.abs(fabric.at.z)).toBeLessThan(1.15);
  });
  it('has the see-through map centred on the north wall, its perspex with it, a phone on its right-hand stile', () => {
    expect(board.yaw).toBe(0); expect(board.at.x).toBeCloseTo(0);
    expect(board.at.z).toBeLessThan(-TURNED.hz - 1);
    expect(spot('york_board_map').at.distanceTo(board.at)).toBeCloseTo(0);
    // (One pane, no mullion: the owner, 2026-12-18; the phone on the right-hand stile, 0.16 wide, of the 4.1 m frame.)
    expect(all('wall_phone').some(p => Math.abs(p.at.x - (board.at.x + 4.1 / 2 - 0.08)) < 1e-6 && p.at.z > board.at.z)).toBe(true);
  });
  it('puts the cabinets and their clipboards on the east wall south of the screen, clear of it', () => {
    expect(cabinets).toHaveLength(2); expect(all('clipboards')).toHaveLength(2);
    for (const c of cabinets) { expect(c.yaw).toBeCloseTo(-Math.PI / 2); expect(c.at.z - 0.45).toBeGreaterThan(fabric.at.z + 1.1); }
  });
  it('hangs three troughs, each with its lit cover kept apart', () => {
    expect(all('fluorescent_trough')).toHaveLength(3);
    expect(all('fluorescent_trough_diffuser').every(d => d.keep?.startsWith('ops room trough diffuser'))).toBe(true);
  });
  it('keeps the desk clear of the map\'s ledge and the chairs clear of the table', () => {
    expect(spot('desk').at.z - 0.3).toBeGreaterThan(board.at.z + 0.1 + 0.12);
    expect(spot('desk').at.z + 0.3).toBeLessThan(-TURNED.hz - 0.12);
    expect(spot('chair_orange').at.z - 0.3).toBeGreaterThan(TURNED.hz + 0.12);
    expect(spot('chair_green').at.x + 0.3).toBeLessThan(-TURNED.hx - 0.12);
  });
  it('has its projector out in the room in front of the screen and over it', () => {
    const box = new THREE.Box3(new THREE.Vector3(fabric.at.x - 0.01, fabric.at.y - 1.9, fabric.at.z - 1.1), new THREE.Vector3(fabric.at.x, fabric.at.y, fabric.at.z + 1.1));
    const place = screenPlaceOf(box, new THREE.Vector3(-1, 0, 0)), lens = projectorOf(place);
    expect(place.w).toBeCloseTo(2.2);
    expect(lens.x).toBeLessThan(place.mid.x - 2); expect(lens.y).toBeGreaterThan(place.top);
    expect(lens.z).toBeCloseTo(place.mid.z);
  });
});
