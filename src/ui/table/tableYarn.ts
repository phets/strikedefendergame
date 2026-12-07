/**
 * The marks on the sand table's relief (a video game's chapter screen): the picked mission's ring of light, the
 * position held (a blue block in its ring) and the group its enemy preview is laid in (enemyPreview.ts: one painted
 * arrow an entry point, its columns' bands and chips; it took the place of the red yarn and the small tanks creeping
 * along it, the owner's "worms squirming around").
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { box } from './tableArt';

/** The picked mission's ring, the position held and the preview's group laid in `table` (the relief's frame), hidden
 * until a mission is picked (tableScene.ts moves them to it and lays the preview in the group). `tanks` is empty: the
 * preview has no moving models. */
export async function layYarn(table: THREE.Group) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.0045, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.9), toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  // (No light of its own: every chapter's table stands in the room at once, and a light more or less made three build
  // every material in the room again.)
  const fort = box(0.045, 0.03, 0.045, 0x1f6fd0, { rough: 0.5 }), homeRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.003, 6, 32), new THREE.MeshStandardMaterial({ color: 0x2a7fe6, roughness: 0.6, emissive: 0x1f6fd0, emissiveIntensity: 0.6 }));
  homeRing.rotation.x = Math.PI / 2;
  const yarn = new THREE.Group(), tanks: { tank: THREE.Group; k: number; phase: number }[] = [];
  table.add(ring, fort, homeRing, yarn);
  return { ring, fort, homeRing, yarn, tanks };
}

/** Everything laid in `yarn` freed (its geometries, materials and their pictures) and taken out: a pick lays its own. */
export function disposeYarn(yarn: THREE.Group): void {
  yarn.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
      (material as THREE.MeshStandardMaterial).map?.dispose();
      material.dispose();
    }
  });
  yarn.clear();
}
