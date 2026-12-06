/**
 * The yarn and marks on the sand table's relief (a video game's chapter screen): the picked mission's ring of light,
 * the position held (a blue block in its ring), the red yarn of its enemy roads and the small tanks creeping along them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { loaded } from './deskModel';
import { box } from './tableArt';

/** The picked mission's ring, the position held, the yarn and the tanks laid in `table` (the relief's frame), hidden
 * until a mission is picked (tableScene.ts moves them to it). */
export async function layYarn(table: THREE.Group) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.0045, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.9), toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  // (No light of its own: every chapter's table stands in the room at once, and a light more or less made three build
  // every material in the room again.)
  const fort = box(0.045, 0.03, 0.045, 0x1f6fd0, { rough: 0.5 }), homeRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.003, 6, 32), new THREE.MeshStandardMaterial({ color: 0x2a7fe6, roughness: 0.6, emissive: 0x1f6fd0, emissiveIntensity: 0.6 }));
  homeRing.rotation.x = Math.PI / 2;
  const yarn = new THREE.Group(), tanks: { tank: THREE.Group; k: number; phase: number }[] = [];
  table.add(ring, fort, homeRing, yarn);
  const t72 = await loadEnemy();
  for (let n = 0; n < 12 && t72; n++) { const copy = t72.clone(true); copy.visible = false; table.add(copy); tanks.push({ tank: copy, k: n % 4, phase: Math.floor(n / 4) * 0.06 + (n % 4) * 0.017 }); }
  return { ring, fort, homeRing, yarn, tanks };
}

/** The enemy's tank for the yarn (the T-72, the waves' own), 5 cm long. */
async function loadEnemy(): Promise<THREE.Group | null> {
  const url = Object.values(import.meta.glob<string>('../../../packed/vehicles/t72.glb', { query: '?url', import: 'default', eager: true }))[0];
  if (!url) return null;
  const root = (await loaded(url)).clone(true), g = new THREE.Group();
  for (const name of ['middle', 'far']) { const l = root.getObjectByName(name); if (l) l.visible = false; }
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  const b = new THREE.Box3().setFromObject(root), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = 0.05 / Math.max(size.x, size.z);
  root.position.set(-c.x * k, -b.min.y * k, -c.z * k); root.scale.setScalar(k);
  g.add(root);
  return g;
}
