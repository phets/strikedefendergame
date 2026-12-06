/**
 * The sun of the battle's day (a video game): its height and bearing, and its direction in three's axes. Read by the
 * day's light (daylight.ts), the water (waterLook.ts), the woods' shading, the summit and the aircraft's skin.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { tuned } from './flags';

/** The sun: its height above the horizon and its bearing (from north, clockwise), degrees. (Low, 20°: long shadows
 * anchor every house and hedge at every zoom.) */
export const SUN = { el: 20, az: 200 } as const;

/** The sun's direction (towards it) in three's axes (`?sunEl=`, `?sunAz=` for the look pages). */
export function sunDirection(): THREE.Vector3 {
  const el = (tuned('sunEl', SUN.el) * Math.PI) / 180, az = (tuned('sunAz', SUN.az) * Math.PI) / 180;
  // Bearing from north clockwise: east is +x, north is −z in three.
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}
