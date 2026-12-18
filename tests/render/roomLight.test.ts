/**
 * The operations room's screens and bounce (src/ui/room/roomScreens.ts, roomBounce.ts, `?room=ops` P1-P3): a screen's
 * board stands on its fabric and rolls it about its top edge; each projector's bounce follows its state, so a
 * projector off takes its bounce away (the owner's rule of 2026-12-17: only the three projectors light the room).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BOUNCE, bounceOf } from '../../src/ui/room/roomBounce';
import { boardOnScreen, rollScreen, screenPlaceOf } from '../../src/ui/room/roomScreens';

const WHITE = [1, 1, 1] as const, OFF = { on: 0, rgb: WHITE }, ON = { on: 1, rgb: WHITE };

describe('the ops room bounce', () => {
  it('is nothing with every projector off', () => {
    const b = bounceOf(OFF, OFF, { on: 0 });
    expect([...b.left, ...b.middle, ...b.table].every(v => v === 0)).toBe(true);
  });
  it('loses a projector\'s bounce when it goes off, and keeps the others\'', () => {
    const b = bounceOf(ON, OFF, { on: 1 });
    expect(b.middle).toEqual([0, 0, 0]);
    expect(b.left[1]).toBeCloseTo(BOUNCE.screen * BOUNCE.cool[1]);
    expect(b.table[1]).toBeCloseTo(BOUNCE.map[1] * BOUNCE.table);
  });
  it('takes a screen\'s colour from its slide, and grows with its light', () => {
    const red = bounceOf({ on: 0.5, rgb: [1, 0, 0] }, OFF, { on: 0 });
    expect(red.left[0]).toBeCloseTo(0.5 * BOUNCE.screen * BOUNCE.cool[0]);
    expect(red.left[1]).toBe(0);
  });
});

describe('the ops room screens', () => {
  // A 2.3 x 1.6 m fabric on the west wall, facing east, its top at 3 m.
  const box = new THREE.Box3(new THREE.Vector3(-0.01, 1.4, -1.15), new THREE.Vector3(0.01, 3, 1.15));
  const place = screenPlaceOf(box, new THREE.Vector3(1, 0, 0));

  it('reads the fabric\'s size and top', () => {
    expect(place.w).toBeCloseTo(2.3); expect(place.h).toBeCloseTo(1.6); expect(place.top).toBeCloseTo(3);
  });
  it('stands the board in front of the fabric, facing out, as tall as it', () => {
    const b = boardOnScreen(place, null, null);
    expect(b.at.x).toBeGreaterThan(0);
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(b.turn).x).toBeCloseTo(1);
    expect(b.scale * 0.93).toBeCloseTo(1.6);
    expect(b.lamp.y).toBeGreaterThan(0);
  });
  it('rolls the fabric about its top edge and lifts the slat with its foot', () => {
    const fabric = new THREE.Object3D(), slat = new THREE.Object3D();
    rollScreen(fabric, slat, place, 0.25);
    // (A point at the top stays; the foot rises to a quarter of the height under it.)
    expect(3 * fabric.scale.y + fabric.position.y).toBeCloseTo(3);
    expect(1.4 * fabric.scale.y + fabric.position.y).toBeCloseTo(3 - 0.4);
    expect(slat.position.y).toBeCloseTo(1.2);
    rollScreen(fabric, slat, place, 0);
    expect(fabric.visible).toBe(false);
  });
});
