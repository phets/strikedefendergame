/**
 * The operations room's props placed (in the strike video game; the ops-room main screen, `?room=ops`, P5): 3D Models'
 * props (packed/room/ops-props.glb, assets/room/README.md) set at the spots the room's code gives, then the still ones
 * merged into one mesh (one draw on the props' atlas); the pull-down screens' fabric and slats and the whiteboard's
 * face stay meshes of their own, named, for the code to draw on and roll.
 *
 * - **A spot** names a prop (the file's node), its place in the room (its origin: assets/room/README.md) and its turn
 *   about the vertical (the prop's front, glTF's +Z, turned to (sin, 0, cos)), and may stretch it along its x (the
 *   railing, cut to its run).
 * - **The lightmap's UV (uv1):** each placed still prop gets a cell of its own in a square grid over 0..1 (P6's bake).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { floats } from './roomModules';

/** A prop's spot: the file's node `prop`, its origin's place `at`, its turn `yaw` (rad), its stretch along its x, the
 * name its mesh keeps (a moving or drawn part: not merged), or the name its whole node tree keeps (`live`: placed as
 * it is, its child nodes' names, pivots and empties kept, for the code to animate: the clock's hands, the
 * monitor's glass, the smoke's and the steam's origins). */
export interface PropSpot { prop: string; at: THREE.Vector3; yaw: number; stretch?: number; keep?: string; live?: string }

/** The node tree `node` placed whole at `at` (its matrix in the file kept under it), named `name`. */
function liveTree(node: THREE.Object3D, at: THREE.Matrix4, name: string): THREE.Object3D {
  const c = node.clone(true);
  at.clone().multiply(node.matrixWorld).decompose(c.position, c.quaternion, c.scale);
  c.name = name;
  c.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    // (A lightmapped mesh named by its placement too: the bake finds each by its name, and the same prop placed twice
    // (the phones) gave two of one name. The placement after its own name: a name starting with the table's carried
    // prefix is moved with the table's top (roomModules.ts bedUnder), and the tree's root already is. The moving parts
    // (no lightmap UV) keep theirs: the code looks them up.)
    if (mesh.geometry.getAttribute('uv1')) mesh.name = `${mesh.name} (${name})`;
  });
  return c;
}

/** The props of the file `file` (its nodes by name) set at `spots`: the still ones merged into one mesh a material, the
 * kept ones (`keep`) each its own mesh by that name. A spot whose node the file lacks is skipped. */
export function propsOf(file: THREE.Object3D, spots: readonly PropSpot[]): THREE.Group {
  const g = new THREE.Group(), merging = new Map<THREE.Material, THREE.BufferGeometry[]>();
  g.name = 'ops room props';
  file.updateMatrixWorld(true);
  const still = spots.filter(s => !s.keep).length, side = Math.ceil(Math.sqrt(still)) || 1, up = new THREE.Vector3(0, 1, 0);
  let k = 0;
  for (const s of spots) {
    const node = file.getObjectByName(s.prop);
    if (!node) continue;
    const at = new THREE.Matrix4().compose(s.at, new THREE.Quaternion().setFromAxisAngle(up, s.yaw), new THREE.Vector3(s.stretch ?? 1, 1, 1));
    if (s.live) { g.add(liveTree(node, at, s.live)); continue; }
    node.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = floats(mesh.geometry).applyMatrix4(at.clone().multiply(mesh.matrixWorld)), material = mesh.material as THREE.Material;
      if (s.keep) {
        const kept = new THREE.Mesh(geo, material);
        // (A child mesh (a contact card) named after its own node too: every mesh's name its own, for the bake.)
        kept.name = mesh === node ? s.keep : `${s.keep}: ${mesh.name}`; kept.castShadow = kept.receiveShadow = true;
        g.add(kept);
        return;
      }
      // (Its lightmap's UV moved into its own cell of the grid.)
      const uv1 = geo.getAttribute('uv1') as THREE.BufferAttribute | undefined, cx = (k % side) / side, cy = Math.floor(k / side) / side;
      if (uv1) for (let i = 0; i < uv1.count; i++) uv1.setXY(i, cx + uv1.getX(i) / side, cy + uv1.getY(i) / side);
      merging.set(material, [...(merging.get(material) ?? []), geo]);
    });
    if (!s.keep) k++;
  }
  for (const [material, parts] of merging) {
    const merged = mergeGeometries(parts);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = 'ops room props (still)'; mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
