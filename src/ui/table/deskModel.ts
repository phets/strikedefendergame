/**
 * The game's units as desk models (a video game): the packed aircraft and guns, loaded once a page, cloned at a desk
 * size with their near detail only, gear up and no muzzle flash. The sand table's depot (tableScene.ts) and the battle's
 * unit shelf (src/ui/shelf) stand them on their stands.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../../render/core/ktx2';

/** Each model file as loaded, kept for the page (the table is built again after every battle, from clones: their
 * geometries and materials the file's, freed on the GPU with the table and sent again when drawn). */
const LOADED = new Map<string, Promise<THREE.Group>>();
/** Model file `url`'s scene, loaded once a page. */
export function loaded(url: string): Promise<THREE.Group> {
  let q = LOADED.get(url);
  if (!q) {
    // (Its meshes marked shared, and so every clone's: the table frees none of them, sceneMemory.ts `freeScene`.)
    q = createGltfLoader().loadAsync(url).then(g => { g.scene.traverse(o => { o.userData.shared = true; }); return g.scene; });
    LOADED.set(url, q); q.catch(() => LOADED.delete(url));
  }
  return q;
}

/** Packed model `id` (an aircraft or a gun of the game), its longest side `length` m, standing on y = 0 with its middle
 * over the origin; its gear up when it is an aircraft. Null when the game has no such model. */
export async function deskModel(id: string, length: number): Promise<THREE.Group | null> {
  const url = MODELS[id];
  if (!url) return null;
  const root = (await loaded(url)).clone(true), g = new THREE.Group();
  // (Every part shown first: the file's scene may be cloned while a warm-up has its meshes hidden (warmInSlices hides
  // all but a batch), and a clone keeps those flags: most of each model was missing from the case.)
  root.traverse(o => { o.visible = true; });
  for (const name of ['middle', 'far']) { const l = root.getObjectByName(name); if (l) l.visible = false; }
  root.traverse(o => {
    if ((o.userData as { hiddenByDefault?: boolean }).hiddenByDefault) o.visible = false;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) { mesh.castShadow = true; if ((mesh.material as THREE.Material).name.endsWith('muzzle_flash')) o.visible = false; }
    const limits = (o.userData as { hingeLimits?: readonly number[] }).hingeLimits;
    if (o.name.startsWith('gear_') && limits) o.rotateX(THREE.MathUtils.degToRad(limits[1]!));
  });
  root.updateMatrixWorld(true);
  const b = new THREE.Box3();
  root.traverse(o => { let shown = (o as THREE.Mesh).isMesh === true; for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible; if (shown) b.expandByObject(o); });
  const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = length / Math.max(size.x, size.z);
  root.position.set(-c.x * k, -b.min.y * k, -c.z * k);
  root.scale.setScalar(k);
  g.add(root);
  return g;
}
/** Each packed model's URL by its id (an aircraft's, or the guns m102 and m110). */
const MODELS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>(['../../../packed/aircraft/*.glb', '../../../packed/vehicles/m102.glb', '../../../packed/vehicles/m110.glb'], { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]));
