/**
 * The near miss's wreck parts (a video game; 3D Models' #154, assets/debris/wreck.glb, packed to
 * packed/debris/wreck.glb): a torn plate, a wheel with its links, a hatch on a piece of roof, each at real size with
 * its origin at its middle. One at a time is thrown past the camera (debris.ts's near miss), its torn edges (the
 * file's hot mask, the vertex attribute `_hot`) glowing hot and cooling as it flies. Decides nothing.
 *
 * All three are in the scene from the start, hidden, so the loading's warm-up builds their shader (warmUp.ts shows
 * what is hidden): the first near miss builds nothing.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, uniform, vec3 } from 'three/tsl';
import { createGltfLoader } from '../core/ktx2';

/** The parts in the file, by node name. */
export const PARTS = ['plate', 'wheel', 'hatch'] as const;
/** A part's name. */
export type PartName = (typeof PARTS)[number];
/** The torn edges' glow at their hottest (linear, over 1: they read against the sky as the part flies). */
const GLOW = [3.4, 1.2, 0.3] as const;
/** The packed file (not in git: `npm run pack:assets`). */
const FILE = new URL('../../../packed/debris/wreck.glb', import.meta.url).href;

/** The part thrown for a near miss of seed `seed` (0 to 1): each as often as the others. */
export function partOf(seed: number): PartName {
  return PARTS[Math.min(PARTS.length - 1, Math.floor(seed * PARTS.length))]!;
}

/** The scale that draws a part of size `size` (m, its box) with its largest side `longestM` m. */
export function partScale(size: readonly number[], longestM: number): number {
  return longestM / Math.max(1e-3, ...size);
}

/** The loaded parts: shown one at a time. */
export interface WreckParts {
  /** Shows part `name` at `matrix` (scaled to its size already), its edges glowing by `heat` (0 cold to 1 hottest),
   * and hides the others. */
  show(name: PartName, matrix: THREE.Matrix4, heat: number): void;
  /** Hides them all. */
  hide(): void;
  /** Each part's box, m (the file's `size`, or its geometry's). */
  sizes: Record<PartName, readonly number[]>;
  dispose(): void;
}

/** Loads the parts into `scene`, hidden; null when the file is missing or fails (the near miss is then not thrown). */
export async function wreckParts(scene: THREE.Scene): Promise<WreckParts | null> {
  // (Any failure, the loader's too (no KTX2 loader yet), is no parts, not a broken page.)
  const gltf = await Promise.resolve().then(() => createGltfLoader().loadAsync(FILE)).catch((e: unknown) => { console.warn(`wreckParts: ${String(e)}`); return null; });
  if (!gltf) return null;
  const heat = uniform(0);
  const group = new THREE.Group();
  group.name = 'wreckParts';
  const meshes = {} as Record<PartName, THREE.Mesh>, sizes = {} as Record<PartName, readonly number[]>;
  let made: THREE.MeshStandardNodeMaterial | null = null;
  for (const name of PARTS) {
    const node = gltf.scene.getObjectByName(name);
    let src: THREE.Mesh | null = null;
    node?.traverse(o => { if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
    if (!src) { console.warn(`wreckParts: no ${name} in the file`); return null; }
    const from = src as THREE.Mesh, was = from.material as THREE.MeshStandardMaterial;
    // (One material for the three, as in the file: its maps, and the torn edges' glow by the hot mask and the heat.)
    made ??= Object.assign(new THREE.MeshStandardNodeMaterial(), { map: was.map, normalMap: was.normalMap, roughnessMap: was.roughnessMap, metalnessMap: was.metalnessMap, aoMap: was.aoMap, roughness: was.roughness, metalness: was.metalness, color: was.color.clone() });
    if (!made.emissiveNode) made.emissiveNode = vec3(...GLOW).mul(attribute<'float'>('_hot', 'float')).mul(heat);
    const mesh = new THREE.Mesh(from.geometry, made);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.visible = false;
    group.add(mesh);
    meshes[name] = mesh;
    from.geometry.computeBoundingBox();
    const box = from.geometry.boundingBox!.getSize(new THREE.Vector3());
    sizes[name] = (node!.userData.size as number[] | undefined) ?? [box.x, box.y, box.z];
  }
  scene.add(group);
  return {
    show(name, matrix, h) {
      for (const k of PARTS) meshes[k].visible = k === name;
      meshes[name].matrix.copy(matrix);
      meshes[name].matrixWorldNeedsUpdate = true;
      heat.value = THREE.MathUtils.clamp(h, 0, 1);
    },
    hide() { for (const k of PARTS) meshes[k].visible = false; },
    sizes,
    dispose() {
      scene.remove(group);
      for (const k of PARTS) meshes[k].geometry.dispose();
      made?.dispose();
      for (const t of [made?.map, made?.normalMap, made?.roughnessMap, made?.metalnessMap, made?.aoMap]) t?.dispose();
    },
  };
}
