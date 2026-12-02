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
export type FarClass = 'houses' | 'landmarks' | 'props';

/** Each class's switch, by its size on the screen (its longest side, px, at 1080p: about 1712 / distance px a metre):
 * under it the far level is drawn; `band`, the share either side where the renderer cross-fades the two (hysteresis);
 * `cull`, the props' size under which none is drawn. Measured on the dolly over Geisa (tools/lodShots.mjs and
 * lodSheet.py, 150-2000 m): the size from which the far level changes no more of the frame than two shots of the near
 * level do (0.2-0.5% of the pixels by more than 16 of 255): the houses from 1,300 m (the median house, 13.3 m, 18 px),
 * the landmarks from 400 m (Geisa's church, 35.5 m, 150 px), the props' cards from 300 m (a car, 4 m, 24 px). */
export const FAR_LEVEL_PX = { houses: 18, landmarks: 150, props: 24, cull: 8, band: 0.15 } as const;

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
