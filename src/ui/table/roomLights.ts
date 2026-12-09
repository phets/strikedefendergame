/**
 * The endless table's light (a video game's chapter screen): one warm lamp out of sight above the middle of the table,
 * its pool falling off into the dark, casting the shadows; and a faint fill.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** The lamp: how high over the floor it hangs (y, m), its colour (the look's sun: the battle's light), power, cone (its
 * half angle, rad), penumbra and decay. Its full light reaches as far as the room's lamps' did (a half angle of 0.38
 * rad), so the map's edges are lit as before; past that it falls off softly into the dark. */
const ROOM_LAMP = { y: 2.85, color: 0xfff1dc, power: 36, angle: 0.95, penumbra: 0.6, decay: 1.6 } as const;
/** The fill (the sky's, from above, and the ground's): its colours and power. Faint: away from the lamp's pool the
 * table falls off into the dark. */
const FILL = { sky: 0xc8ccc4, ground: 0x2e261c, power: 0.12 } as const;

/** The lamp over a sand table (the owner's pick with the display case, 2026-12-09): a little dimmer than over the
 * chooser (`dim`, a share of its power) and aimed further up the table, toward the map: its place and its target (z, m)
 * over the chooser, and over a table. */
const OVER = { chooser: { z: 0.1, aimZ: 0.05 }, table: { z: 0.05, aimZ: -0.25, dim: 0.82 } } as const;

/** Lamp `lamp` set `gone` of the way from the chooser's (0) to a sand table's (1). */
export function aimLamp(lamp: THREE.SpotLight, gone: number): void {
  const u = Math.min(1, Math.max(0, gone));
  lamp.position.z = OVER.chooser.z + (OVER.table.z - OVER.chooser.z) * u;
  lamp.target.position.z = OVER.chooser.aimZ + (OVER.table.aimZ - OVER.chooser.aimZ) * u;
  lamp.intensity = ROOM_LAMP.power * (1 + (OVER.table.dim - 1) * u);
}

/** The light in `scene`: the faint fill, and the lamp over the table's middle (the chooser's: `aimLamp`), both
 * returned (the lamp casting shadows where `shadows`). */
export function lightRoom(scene: THREE.Scene, shadows: boolean): { lamp: THREE.SpotLight; fill: THREE.HemisphereLight } {
  const fill = new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.power);
  scene.add(fill);
  const lamp = new THREE.SpotLight(ROOM_LAMP.color, ROOM_LAMP.power, 9, ROOM_LAMP.angle, ROOM_LAMP.penumbra, ROOM_LAMP.decay);
  lamp.castShadow = shadows; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0008; lamp.shadow.camera.near = 0.5; lamp.shadow.camera.far = 6;
  lamp.position.set(0, ROOM_LAMP.y - 0.08, OVER.chooser.z); lamp.target.position.set(0, 0, OVER.chooser.aimZ);
  scene.add(lamp, lamp.target);
  return { lamp, fill };
}
