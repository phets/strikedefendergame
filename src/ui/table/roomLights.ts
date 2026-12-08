/**
 * The endless table's light (a video game's chapter screen): one warm lamp over each seat, out of sight above the
 * picture, its pool falling off into the dark; a faint fill; and the full table's shadow lamp.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** The lamps: how high over the floor they hang (y, m), their colour (the look's sun: the battle's light), power, cone
 * (its half angle, rad), penumbra and decay, every seat's the same (the shadow lamp moved over the table in focus is one
 * of them, so focusing a table changes nothing on it but its shadows, faded in). */
export const ROOM_LAMP = { y: 2.85, color: 0xfff1dc, power: 36, angle: 0.8, penumbra: 0.75, decay: 1.6 } as const;
/** A locked or coming seat's lamp, a share of an open one's: turned low, its sheet just seen in the dark. */
const LOCKED_SHARE = 0.15;

/** A seat's lamp's power while it is open or not. */
export const lampPower = (isOpen: boolean): number => ROOM_LAMP.power * (isOpen ? 1 : LOCKED_SHARE);
/** The fill (the sky's, from above, and the ground's): its colours and power. Faint: away from the lamps' pools the
 * table falls off into the dark. */
const FILL = { sky: 0xc8ccc4, ground: 0x2e261c, power: 0.12 } as const;

/** A seat's lamp, out of sight above the table: its spot (no shadow: the one shadow lamp is moved over the full table),
 * in a rig that sways a little about the lamp's own place. */
export function seatLamp(isOpen: boolean): { rig: THREE.Group; spot: THREE.SpotLight } {
  const rig = new THREE.Group();
  // (The shadow lamp's light exactly: over the table in focus, `shadowSpot` stands in for it.)
  const spot = new THREE.SpotLight(ROOM_LAMP.color, lampPower(isOpen), 9, ROOM_LAMP.angle, ROOM_LAMP.penumbra, ROOM_LAMP.decay);
  rig.position.set(0, ROOM_LAMP.y, 0.1);
  spot.target.position.set(0, -ROOM_LAMP.y, -0.05);
  rig.add(spot, spot.target);
  return { rig, spot };
}

/** The light in `scene`: the faint fill, and the shadow lamp, returned (casting shadows where `shadows`; moved over the
 * table in focus, shadowLamp.ts). (The light count never changes: a lamp off is a lamp at 0.) */
export function lightRoom(scene: THREE.Scene, shadows: boolean): THREE.SpotLight {
  scene.add(new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.power));
  const shadowSpot = new THREE.SpotLight(ROOM_LAMP.color, ROOM_LAMP.power, 9, ROOM_LAMP.angle, ROOM_LAMP.penumbra, ROOM_LAMP.decay);
  shadowSpot.castShadow = shadows; shadowSpot.shadow.mapSize.set(1024, 1024); shadowSpot.shadow.bias = -0.0008; shadowSpot.shadow.camera.near = 0.5; shadowSpot.shadow.camera.far = 6;
  scene.add(shadowSpot, shadowSpot.target);
  return shadowSpot;
}
