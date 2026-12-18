/**
 * The operations room's map table turned (in the strike video game; `?room=ops` only, the owner's of 2026-12-18): the
 * table a quarter turn clockwise seen from above in the room, its map with it, so the map's long side runs north-south
 * in the room and its own north points to the room's east. Everything on the table turns as one: the relief and its
 * paint, the projected mission slide and its ink (the slide is painted unturned and the table's light reads it in the
 * turned frame: projector.ts Frame `turn`), the table's projector's pool, the map table, and the pointer's pick on the
 * map. The case room's map is never turned, and the battle keeps its own north up: the dive lands on the battle's
 * north-up camera through the turned map (src/render/core/tableWorld.ts tableCamera reads the map's own frame).
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** The ops room's map table's turn about the vertical through the map's middle, rad (three's rotation.y: negative is
 * clockwise seen from above): a quarter clockwise, the map's north toward the room's east. */
export const OPS_MAP_TURN = -Math.PI / 2;

/** The matrix turning the room's points `turn` rad about the vertical through `pivot` (its y not read). */
export function mapTurnAbout(pivot: THREE.Vector3, turn: number): THREE.Matrix4 {
  const at = new THREE.Vector3(pivot.x, 0, pivot.z);
  return new THREE.Matrix4().makeTranslation(at).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeTranslation(at.clone().negate()));
}
