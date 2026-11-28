/**
 * A look scene let go in full (a video game; the one-page plan, src/game/stage.ts): a world freed when its place is no
 * longer picked leaves nothing on the GPU (on the owner's laptop, two worlds' worth is a crash). Every object's
 * geometry and material, every texture a material holds, by its slots or deep in its node graph (the look's materials
 * read their textures through TSL nodes, which no slot names), every light's shadow, every instanced mesh's buffers.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** What a material slot or a node may hold, as far as freeing goes. */
interface Holder { isTexture?: boolean; isNode?: boolean; isTextureNode?: boolean; value?: unknown; getChildren?(): Iterable<Holder>; dispose?(): void }

/** Every texture `m` holds: in its slots (map, normalMap ...) and in its nodes (colorNode ... and all below them).
 * `seen`, the nodes already walked: shared across a scene's materials, each node is walked once (the look's materials
 * share most of their graphs: walked whole for each, freeing a world took about a second of the table's frames). */
export function texturesOf(m: THREE.Material, into = new Set<THREE.Texture>(), seen = new Set<Holder>()): Set<THREE.Texture> {
  const take = (v: unknown) => { if ((v as Holder | null)?.isTexture) into.add(v as THREE.Texture); };
  const walk = (root: Holder) => {
    const todo = [root];
    while (todo.length) {
      const n = todo.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      if (n.isTextureNode) take(n.value);
      for (const c of n.getChildren?.() ?? []) if (!seen.has(c)) todo.push(c);
    }
  };
  for (const v of Object.values(m) as (Holder | null)[]) {
    take(v);
    if (v?.isNode) walk(v);
  }
  return into;
}

/** Frees everything under `roots` and the materials in `also` (twins swapped out of a mesh: the plain ground, the
 * plain houses), and their textures. */
export function freeScene(roots: readonly THREE.Object3D[], also: readonly THREE.Material[] = []): void {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(also), textures = new Set<THREE.Texture>();
  // (Gathered first, freed after: an object's own dispose() may take others out of the scene mid-walk, a cascade shadow
  // node its lights.)
  const objects: THREE.Object3D[] = [];
  for (const root of roots) root.traverse(o => { objects.push(o); });
  for (const o of objects) {
    const m = o as THREE.Mesh & { isLight?: boolean };
    if (m.geometry) geometries.add(m.geometry);
    for (const mt of [m.material].flat()) if (mt) materials.add(mt);
    // Lights (their shadows' maps), instanced and batched meshes (their own buffers).
    (o as Holder).dispose?.();
  }
  for (const root of roots) { const b = (root as THREE.Scene).background as Holder | null; if (b?.isTexture) textures.add(b as unknown as THREE.Texture); }
  const seen = new Set<Holder>();
  for (const m of materials) texturesOf(m, textures, seen);
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) t.dispose();
}
