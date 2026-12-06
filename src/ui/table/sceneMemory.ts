/**
 * What the chapter screen's scenes hold on the GPU (a video game's map room of sand tables, tableScreen.ts): every
 * shadow caster's program key kept steady, and a scene's lamps, geometries, materials and textures freed (a model
 * file's shared parts kept). Plain three.js helpers with no table state.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** Every opaque shadow caster in `scene` given a tiny alpha test (Rendering's battle fix, lookView.ts steadyShadowKeys):
 * three copies each caster's alpha test onto its one shadow material, and flipping between zero and not (the plates'
 * painted faces test their alpha, the boxes and models do not) made every caster after it work its program key out
 * again, each frame. */
export function fixShadowKeys(scene: THREE.Object3D): void {
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow) return;
    for (const m of [mesh.material].flat()) if (m.alphaTest === 0) m.alphaTest = 1e-4;
  });
}

/** Frees what `scene` holds on the GPU: its lamps' shadow maps, its geometries, materials and their textures (a model
 * file's parts kept: they stay for the page). */
export function freeScene(scene: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  scene.traverse(o => {
    // (A lamp's shadow map is a render target of its own.)
    const light = o as THREE.SpotLight;
    if (light.isLight) { light.shadow?.dispose(); light.dispose(); }
    const mesh = o as THREE.Mesh, kept = mesh.userData as { shared?: boolean; dark?: THREE.Material };
    if (!mesh.isMesh) return;
    // (A model file's parts stay on the GPU for the page, as its file stays loaded: tableScene.ts `loaded`; only the
    // darkened copies the table made are its own.)
    if (kept.shared) { kept.dark?.dispose(); return; }
    mesh.geometry.dispose();
    const all = [mesh.material, ...Object.values(mesh.userData as Record<string, unknown>)].flat().filter((q): q is THREE.Material => q instanceof THREE.Material);
    for (const material of all) {
      for (const v of Object.values(material)) {
        if (v instanceof THREE.Texture) textures.add(v);
        // (A node material holds its textures inside its nodes: the room's concrete, the far tables' paint.)
        else if ((v as { isNode?: boolean } | null)?.isNode) (v as THREE.Node).traverse(n => { const tex = (n as { value?: unknown }).value; if (tex instanceof THREE.Texture) textures.add(tex); });
      }
      material.dispose();
    }
  });
  for (const t of textures) t.dispose();
  // (Emptied too: whatever still holds the object then holds nothing heavy.)
  scene.clear();
}
