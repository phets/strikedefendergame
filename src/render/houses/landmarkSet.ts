/**
 * A patch's landmarks from one model (in the strike video game; the lead, 2026-12-01: "place the Martini-Kirche in
 * patch-andreasberg in place of the map's generic hall and the bell tower's house"): the model's root sits at its
 * place in the area's frame (its `extras.lat` and `lon` by tools/bake/openArea.ts's frame), each child node at its
 * `extras.at` (metres east and north of it) on the drawn ground, its plinth reaching the lowest ground under it; the
 * map's buildings each one stands on are left out (the house its middle falls in). Lit, shadowed and graded as the
 * world is: its materials are the file's.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { gltfLoader } from '../look/ktx2';
import { hideFarLevels, isInsideRing } from './summit';

/** A model of landmarks: its file in packed/, its root node's name, and the root's place in the area's frame, m. */
export interface LandmarkSet { file: string; root: string; origin: { x: number; y: number } }
/** The Martini-Kirche of Sankt Andreasberg and its bell tower (3D Models' #384: 51.7094996 N, 10.5192144 E, by the
 * harz-1985 frame round 51.78 N, 10.59 E). */
export const ANDREASBERG: LandmarkSet = { file: 'landmarks/andreasberg_church.glb', root: 'martinikirche', origin: { x: -4875.11, y: -7848.07 } };
/** The patches that have such landmarks, by name. */
export const LANDMARK_SETS: Readonly<Record<string, LandmarkSet>> = { 'patch-andreasberg': ANDREASBERG };

/** One landmark placed: its name, its middle in the area's frame (m) and the object standing. */
export interface PlacedLandmark { name: string; x: number; y: number; object: THREE.Object3D }

/** A landmark's mark: its name, its middle and its outline (the convex hull of its model seen from above), the area's
 * frame, m. */
export interface LandmarkMark { name: string; x: number; y: number; hull: [number, number][] }

/** Whether the map building of outline `ring` (x, y pairs, m) is one a landmark stands in place of: it holds the
 * landmark's middle, or it overlaps the landmark's outline (a corner of either inside the other: a house drawn into the
 * church's side, over its porch). */
export function isReplaced(ring: ArrayLike<number>, marks: readonly LandmarkMark[]): boolean {
  const pairs: [number, number][] = [];
  let cx = 0, cy = 0;
  for (let k = 0; k + 1 < ring.length; k += 2) { pairs.push([ring[k]!, ring[k + 1]!]); cx += ring[k]!; cy += ring[k + 1]!; }
  cx /= pairs.length || 1; cy /= pairs.length || 1;
  return marks.some(m => isInsideRing(pairs, m.x, m.y) || (m.hull.length > 2 && (isInsideRing(m.hull, cx, cy) || pairs.some(([x, y]) => isInsideRing(m.hull, x, y)) || m.hull.some(([x, y]) => isInsideRing(pairs, x, y)))));
}

/** The convex hull of `points` ([x, y]), counter-clockwise (Andrew's monotone chain). */
export function convexHull(points: readonly (readonly [number, number])[]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const half = (list: typeof p) => { const h: (readonly [number, number])[] = []; for (const q of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return p.length < 3 ? p.map(q => [q[0], q[1]]) : [...half(p), ...half([...p].reverse())].map(q => [q[0], q[1]]);
}

/** `o`'s outline seen from above, its own frame (x east, y north of its origin): the hull of its meshes' vertices. */
function outlineOf(o: THREE.Object3D): [number, number][] {
  const v = new THREE.Vector3(), pts: [number, number][] = [], inverse = new THREE.Matrix4().copy(o.matrixWorld).invert(), m = new THREE.Matrix4();
  o.traverse(q => {
    const mesh = q as THREE.Mesh;
    if (!mesh.isMesh) return;
    m.multiplyMatrices(inverse, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(m); pts.push([v.x, -v.z]); }
  });
  return convexHull(pts);
}

/** The landmarks of `s` loaded from `url`: their middles (for leaving the map's buildings out) and `place`, which stands
 * them on the drawn ground `groundAt`. */
export async function landmarkSet(url: string, s: LandmarkSet): Promise<{ marks: LandmarkMark[]; place(groundAt: (x: number, y: number) => number): { group: THREE.Group; placed: PlacedLandmark[] } }> {
  const gltf = await gltfLoader().loadAsync(url), root = gltf.scene.getObjectByName(s.root) ?? gltf.scene;
  const nodes = root.children.filter(o => Array.isArray((o.userData as { at?: unknown }).at));
  root.updateMatrixWorld(true);
  const marks: LandmarkMark[] = nodes.map(o => { const [e, n] = (o.userData as { at: [number, number] }).at, x = s.origin.x + e, y = s.origin.y + n; return { name: o.name, x, y, hull: outlineOf(o).map(([u, w]) => [x + u, y + w] as [number, number]) }; });
  return {
    marks,
    place(groundAt) {
      const group = new THREE.Group(), box = new THREE.Box3(), placed: PlacedLandmark[] = [];
      group.name = 'landmarks';
      nodes.forEach((o, k) => {
        const { x, y } = marks[k]!;
        // (Its own box, at the origin: the lowest drawn ground under its corners and middle, so no plinth floats.)
        o.position.set(0, 0, 0);
        o.updateMatrixWorld(true);
        box.setFromObject(o);
        const under = [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z], [0, 0]].map(([dx, dz]) => groundAt(x + dx!, y - dz!));
        o.position.set(x, Math.min(...under), -y);
        o.traverse(q => { q.castShadow = q.receiveShadow = true; });
        hideFarLevels(o);
        group.add(o);
        placed.push({ name: o.name, x, y, object: o });
      });
      return { group, placed };
    },
  };
}
