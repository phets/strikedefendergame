/**
 * Frees all a scene holds on the GPU (a video game; the one-page plan's way back, 2026-11-27: every trip from the
 * table to the battle and back left about 1 GB, the look scene's trees, ground and textures, Architect's measure
 * one-page-leak-2026-11-27.md). three frees nothing by itself: a geometry, a material, a texture and a light's shadow
 * map each need their own dispose(). So: every object of the scene, its geometry, its materials, every texture they hold
 * (as a property, or deep in a node material's graph, a TextureNode's value), its light's shadow (and a CSM shadow
 * node's own maps), each freed once.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** What may be freed (a geometry, a material, a texture, a render target, a node with targets). */
type Freeable = { dispose(): void };

/** Every texture reachable from `root` (a material or a node), into `out`: its properties, and its nodes' values, at
 * most `depth` steps down (a node graph is a DAG, `seen` keeps it to one visit a node). */
function texturesOf(root: unknown, out: Set<THREE.Texture>, seen: Set<unknown>, depth = 200, buffers?: Set<THREE.BufferAttribute>): void {
  if (!root || typeof root !== 'object' || seen.has(root) || depth < 0) return;
  seen.add(root);
  if ((root as THREE.Texture).isTexture) { out.add(root as THREE.Texture); return; }
  // (A buffer a node reads, an instanced attribute node's: three frees it with no geometry.)
  if ((root as THREE.BufferAttribute).isBufferAttribute) { buffers?.add(root as THREE.BufferAttribute); return; }
  // (A node's own children and values; a material's maps and nodes. Arrays walked too: a node's inputs.)
  for (const key of Object.keys(root)) {
    if (key === 'parent' || key === '_cacheKey' || key.startsWith('_listeners')) continue;
    const v = (root as Record<string, unknown>)[key];
    if (v && typeof v === 'object') {
      if (Array.isArray(v)) { for (const e of v) texturesOf(e, out, seen, depth - 1, buffers); } else texturesOf(v, out, seen, depth - 1, buffers);
    }
  }
}

/** Frees every geometry, material, texture and shadow of `scene` (and `extra`, more scenes or things to free); with
 * `renderer`, the buffers three frees with no geometry too: each instanced mesh's instances and colours, and the
 * buffers its nodes read (three frees a shared geometry's with its first object's only: the trees' chunks, many meshes
 * on one geometry, left their instance buffers, a quarter of a GB a trip). The scene itself is emptied. */
export function disposeScene(scene: THREE.Object3D, extra: readonly Freeable[] = [], renderer?: THREE.WebGPURenderer): { geometries: number; materials: number; textures: number; buffers: number } {
  const geometries = new Set<Freeable>(), materials = new Set<Freeable>(), textures = new Set<THREE.Texture>(), seen = new Set<unknown>(), buffers = new Set<THREE.BufferAttribute>();
  // (Gathered first, freed after: an object's own dispose() may take it out of its parent mid-walk.)
  const objects: THREE.Object3D[] = [];
  scene.traverse(o => { objects.push(o); });
  for (const o of objects) {
    const m = o as THREE.Mesh, light = o as THREE.DirectionalLight;
    if (m.geometry) geometries.add(m.geometry);
    for (const material of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { materials.add(material); texturesOf(material, textures, seen, 200, buffers); }
    const inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh) { buffers.add(inst.instanceMatrix); if (inst.instanceColor) buffers.add(inst.instanceColor); }
    if (light.isLight) {
      // (A light's shadow node, and its maps, are freed on the light's 'dispose' event: three's lights have no
      // dispose(). The cascades' own lights are in the scene too, gathered above before the cascade node lets them go.)
      light.dispatchEvent({ type: 'dispose' } as never);
      const node = (light.shadow as unknown as { shadowNode?: Freeable & { _shadowNodes?: Freeable[] } } | undefined)?.shadowNode;
      // (A cascade shadow node's own per-cascade shadow nodes and their maps: three r186's CSMShadowNode.dispose leaves
      // them, 134 MB of maps a world.)
      for (const n of node?._shadowNodes ?? []) n.dispose();
      node?.dispose();
      light.shadow?.dispose();
    }
    (o as unknown as Partial<Freeable>).dispose?.();
  }
  for (const g of geometries) g.dispose();
  for (const material of materials) material.dispose();
  // (A render target's texture freed with its target: the texture alone leaves the target's depth and its own entry.)
  for (const t of textures) { (t as THREE.Texture & { renderTarget?: Freeable }).renderTarget?.dispose(); t.dispose(); }
  for (const e of extra) e.dispose();
  // (three's own store of the GPU's buffers: no public call frees one buffer, BufferAttribute has no dispose().)
  const store = (renderer as unknown as { _attributes?: { delete(a: THREE.BufferAttribute): unknown } } | undefined)?._attributes;
  if (store) for (const b of buffers) store.delete(b);
  scene.clear();
  return { geometries: geometries.size, materials: materials.size, textures: textures.size, buffers: buffers.size };
}

/** A geometry of its own for one instanced mesh, on `src`'s buffers (no copy). three frees, with a geometry, the buffers
 * of the one object first drawn with it (its instances, kept by three where nothing else can reach them), so a
 * geometry shared by many instanced meshes (the woods' chunks) left all the others' instances on the GPU when freed:
 * each mesh on a geometry of its own, freed with it. (Freeing it frees the shared buffers too: the woods' meshes are
 * made again rarely, and their next draw sends them again.) */
export function sharedGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new (src.constructor as typeof THREE.BufferGeometry)();
  g.setIndex(src.index);
  for (const [name, a] of Object.entries(src.attributes)) g.setAttribute(name, a);
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.boundingSphere = src.boundingSphere;
  g.boundingBox = src.boundingBox;
  g.drawRange = { ...src.drawRange };
  return g;
}

/** Every texture the materials of `scene` hold, as a property or deep in a node graph (for uploading them ahead). */
export function texturesInScene(scene: THREE.Object3D): THREE.Texture[] {
  const textures = new Set<THREE.Texture>(), seen = new Set<unknown>();
  scene.traverse(o => {
    const m = (o as THREE.Mesh).material;
    for (const material of Array.isArray(m) ? m : m ? [m] : []) texturesOf(material, textures, seen);
  });
  return [...textures];
}
