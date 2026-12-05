/**
 * The far levels drawn by force, for measuring them (the strike video game's LOD plan): the page's `far` option names
 * the classes drawn at their far level whatever their size on the screen (`?far=houses,landmarks,props`), so a shot of
 * each level can be taken from the same place and the switch measured on the two (tools/lodShots.mjs). Without it
 * every class draws its near level, as before; the renderer's own switch by size on the screen replaces this.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** A class with a far level. */
type FarClass = 'houses' | 'landmarks' | 'props';

/** The classes the page draws at their far level. */
export const FAR_FORCED: ReadonlySet<FarClass> = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('far') ?? '').split(',').filter((c): c is FarClass => c === 'houses' || c === 'landmarks' || c === 'props'));

/** Under `o`, each `<structure>_far` drawn in its structure's place: the structure's own mesh given the far level's
 * geometry (or its own mesh children hidden), the far node itself left hidden. */
export function showFarLevels(o: THREE.Object3D): void {
  const fars: THREE.Object3D[] = [];
  o.traverse(q => { if (q.name.endsWith('_far')) fars.push(q); });
  for (const far of fars) {
    const near = far.parent, farMesh = far as THREE.Mesh;
    if (!near) continue;
    if ((near as THREE.Mesh).isMesh && farMesh.isMesh) { (near as THREE.Mesh).geometry = farMesh.geometry; far.visible = false; continue; }
    for (const c of near.children) if (c !== far && (c as THREE.Mesh).isMesh) c.visible = false;
    far.visible = true;
  }
}
