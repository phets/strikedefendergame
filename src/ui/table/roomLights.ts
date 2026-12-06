/**
 * The map room's lights (a video game's chapter screen): the lamps hung over the seats, and the room's own light (the
 * sky's fill, the ceiling's tubes, the full table's shadow lamp, the red lamp by the door).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { normalView, positionViewDirection, uniform, uv, vec3 } from 'three/tsl';
import { box } from './tableArt';
import { TABLE } from './tableScene';
import { CEILING_M } from './roomShell';

/** The lamps: where the shade hangs (y, m), their colour (the look's sun: the battle's light), power, cone (its half angle,
 * rad), penumbra and decay, every table's the same (the shadow lamp moved over the table in focus is one of them, so
 * focusing a table changes nothing on it but its shadows, faded in); the fill's. */
export const ROOM_LAMP = { y: 2.85, color: 0xfff1dc, power: 36, angle: 0.8, penumbra: 0.55, decay: 1.6 } as const;
/** The fill (the sky's, from above, and the ground's): its colours and power. */
const FILL = { sky: 0xc8ccc4, ground: 0x2e261c, power: 0.32 } as const;
/** A lit bulb's colour, an unlit one's. */
const BULB_ON = new THREE.Color(4, 3.6, 3), BULB_OFF = new THREE.Color(0.05, 0.045, 0.04);

/** A lamp hung on its cord from the ceiling: the shade, the bulb, its spot (no shadow: the room's one shadow lamp is
 * moved over the full table), and the haze in its cone (`haze` its strength, 0 off; the cone for the room's haze
 * layer, `Room.haze`, not the rig: the occlusion must not see it). */
export function hungLamp(on: boolean): { rig: THREE.Group; spot: THREE.SpotLight; bulb: THREE.MeshBasicMaterial; haze: { value: number }; cone: THREE.Mesh } {
  const rig = new THREE.Group(), shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.6, side: THREE.DoubleSide }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.5, metalness: 0.3 }));
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, CEILING_M - ROOM_LAMP.y, 6), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }));
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x2a2c28, roughness: 0.6 }));
  const bulb = new THREE.MeshBasicMaterial({ color: (on ? BULB_ON : BULB_OFF).clone(), toneMapped: false }), bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), bulb);
  // (The shadow lamp's light exactly: over the table in focus, `shadowSpot` stands in for it.)
  const spot = new THREE.SpotLight(ROOM_LAMP.color, on ? ROOM_LAMP.power : 0, 9, ROOM_LAMP.angle, ROOM_LAMP.penumbra, ROOM_LAMP.decay);
  // (The rig hangs from the ceiling's rose: it sways about it.)
  rig.position.set(0, CEILING_M, 0.1);
  rose.position.y = -0.015; cord.position.y = -(CEILING_M - ROOM_LAMP.y) / 2; cap.position.y = -(CEILING_M - ROOM_LAMP.y) + 0.12; shade.position.y = -(CEILING_M - ROOM_LAMP.y); bulbMesh.position.y = -(CEILING_M - ROOM_LAMP.y) - 0.06;
  spot.position.y = -(CEILING_M - ROOM_LAMP.y) - 0.08; spot.target.position.set(0, -CEILING_M, -0.05);
  // The haze: an open cone under the shade, faint, brighter toward the lamp and where it is seen edge on.
  const haze = uniform(on ? 1 : 0, 'float'), hazeMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  hazeMaterial.colorNode = vec3(1.0, 0.9, 0.76);
  // as a pale triangle on the wall.)
  // (Strongest about two thirds up, fading to nothing at the shade and at the table: no hard apex, no hard foot.)
  const along = uv().y, swell = along.mul(along.oneMinus()).mul(4).pow(0.7);
  hazeMaterial.opacityNode = normalView.dot(positionViewDirection).abs().pow(3).mul(swell).mul(haze).mul(0.022);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.25, ROOM_LAMP.y - TABLE.top - 0.15, 40, 1, true), hazeMaterial);
  cone.position.y = ROOM_LAMP.y - (ROOM_LAMP.y - TABLE.top - 0.15) / 2 - 0.05; cone.visible = on;
  rig.add(rose, cord, cap, shade, bulbMesh, spot, spot.target);
  return { rig, spot, bulb, haze, cone };
}

/** The room's light in `scene` (its end wall at `end`): the fill, the tubes, the red lamp by the door, and the shadow
 * lamp, returned (casting shadows where `shadows`; moved over the table in focus, shadowLamp.ts). */
export function lightRoom(scene: THREE.Scene, shadows: boolean, end: number): THREE.SpotLight {
  // The light: the sky's fill, the ceiling's tubes, the full table's shadow lamp (moved to it), the map's picture light, the desk lamp, the
  // red lamp by the door. (The light count never changes: a lamp off is a lamp at 0.)
  scene.add(new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.power));
  // The bunker's ceiling tubes, low and cool, from the walk: what models a sheet's folds under a lamp that is off.
  const tubes = new THREE.DirectionalLight(0xcfd8e0, 0.32);
  tubes.position.set(-3, 5, 5); tubes.target.position.set(0, 0, -1);
  scene.add(tubes, tubes.target);
  const shadowSpot = new THREE.SpotLight(ROOM_LAMP.color, ROOM_LAMP.power, 9, ROOM_LAMP.angle, ROOM_LAMP.penumbra, ROOM_LAMP.decay);
  shadowSpot.castShadow = shadows; shadowSpot.shadow.mapSize.set(1024, 1024); shadowSpot.shadow.bias = -0.0008; shadowSpot.shadow.camera.near = 0.5; shadowSpot.shadow.camera.far = 6;
  scene.add(shadowSpot, shadowSpot.target);
  const alarm = new THREE.PointLight(0xff3b28, 2.4, 7, 2), alarmBulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.35, 0.25), toneMapped: false })), cage = box(0.2, 0.2, 0.12, 0x2a2c28, { r: 0.02 });
  alarm.position.set(end - 0.3, 2.65, 2.7); alarmBulb.position.set(end - 0.08, 2.65, 2.7); cage.position.set(end - 0.04, 2.65, 2.7);
  scene.add(alarm, alarmBulb, cage);
  return shadowSpot;
}
