/**
 * The endless table's shadow lamp (a video game's chapter screen): moved over the first seat focused, then handed over to
 * the next with the shadows faded out and in, each seat's own lamp off while the shadow lamp stands in for it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createShadowLamp } from '../src/ui/table/shadowLamp';
import { lampPower, ROOM_LAMP } from '../src/ui/table/roomLights';
import type { Built } from '../src/ui/table/roomSeat';

/** A seat as the shadow lamp reads it: its x, its own lamp lit while open, its state. */
const seatAt = (x: number, state: 'open' | 'locked'): Built => ({ x, spot: new THREE.SpotLight(0xffffff, lampPower(state === 'open')), seat: { n: 1, name: '', state } }) as unknown as Built;

describe('the shadow lamp', () => {
  it('stands over the first seat focused at once, that seat\'s own lamp off', () => {
    const spot = new THREE.SpotLight(), seats = [seatAt(0, 'open'), seatAt(4.6, 'open')], lamp = createShadowLamp(spot, seats);
    expect(lamp.fullAt).toBe(-1);
    lamp.focus(0, 0);
    expect(lamp.fullAt).toBe(0);
    expect(spot.intensity).toBe(ROOM_LAMP.power);
    expect(seats[0]!.spot.intensity).toBe(0);
    expect(spot.position.x).toBe(0);
  });

  it('hands over to the next seat: shadows out, the light moved, shadows in, the last seat\'s own lamp back on', () => {
    const spot = new THREE.SpotLight(), seats = [seatAt(0, 'open'), seatAt(4.6, 'open')], lamp = createShadowLamp(spot, seats);
    lamp.focus(0, 0);
    lamp.focus(1, 1);
    lamp.update(1.2);
    expect(lamp.fullAt).toBe(0);
    expect(spot.shadow.intensity).toBeCloseTo(1 - 0.2 / 0.45);
    lamp.update(1.6);
    expect(lamp.fullAt).toBe(1);
    expect(seats[0]!.spot.intensity).toBe(ROOM_LAMP.power);
    expect(seats[1]!.spot.intensity).toBe(0);
    expect(spot.shadow.intensity).toBeCloseTo((0.6 - 0.45) / 0.45);
    lamp.update(2);
    expect(spot.shadow.intensity).toBe(1);
    lamp.focus(1, 3);
    lamp.update(3.1);
    expect(spot.shadow.intensity).toBe(1);
  });

  it('keeps a locked seat\'s lamp low', () => {
    const spot = new THREE.SpotLight(), lamp = createShadowLamp(spot, [seatAt(0, 'locked')]);
    lamp.focus(0, 0);
    expect(spot.intensity).toBe(0.15 * ROOM_LAMP.power);
  });
});
