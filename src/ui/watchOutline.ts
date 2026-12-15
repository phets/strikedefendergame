/**
 * The stopwatch's outline on its picture (in the strike video game; the laptop's check of #703, 2026-12-14: the block
 * that keeps presses on the watch from the map was the picture's whole box, so a press a few px off the drawn watch,
 * by its round rim or its bow, reached neither the watch nor the map). The outline is the convex hull of the shown
 * meshes' corners as the watch's own camera sees them, 0 to 1 across and down its picture; the block is clipped to it
 * (a clip-path clips hit testing too), so a press outside the drawn watch reaches the map.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** A point across and down a picture, 0 to 1 from its top left. */
interface Uv { u: number; v: number }

/** The convex hull of `points` (Andrew's monotone chain), counter-clockwise in u right, v down; fewer than three
 * points or all on a line give what is left of them. */
export function hullOf(points: readonly Uv[]): Uv[] {
  const p = [...points].sort((a, b) => a.u - b.u || a.v - b.v);
  if (p.length < 3) return p;
  const cross = (o: Uv, a: Uv, b: Uv) => (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
  const lower: Uv[] = [], upper: Uv[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q); }
  for (let k = p.length - 1; k >= 0; k--) { const q = p[k]!; while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q); }
  lower.pop(); upper.pop();
  return [...lower, ...upper];
}

/** The outline of the shown meshes under `root` (a mesh hidden, or under a hidden parent, left out: as the watch's
 * frame is fitted) as `camera` sees them: the hull of the vertices their triangles use, 0 to 1 across and down the camera's picture. */
export function outlineOf(root: THREE.Object3D, camera: THREE.Camera): Uv[] {
  root.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const pts: Uv[] = [], v = new THREE.Vector3();
  root.traverse(o => {
    const m = o as THREE.Mesh;
    let shown = m.isMesh === true;
    for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible;
    const at = shown ? m.geometry?.getAttribute('position') : undefined;
    if (!at) return;
    // (Only the vertices its triangles use: a part taken out of a mesh's index, the hidden pusher's sleeve, stays out.)
    const index = m.geometry.getIndex(), n = index ? index.count : at.count;
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(at, index ? index.getX(k) : k).applyMatrix4(m.matrixWorld).project(camera);
      pts.push({ u: (v.x + 1) / 2, v: (1 - v.y) / 2 });
    }
  });
  return hullOf(pts);
}

/** The CSS clip-path of `outline` on an element laid over the picture, its corners in % of the element's box (none
 * with fewer than three corners: the block's whole box). */
export function clipPathOf(outline: readonly Uv[]): string {
  if (outline.length < 3) return 'none';
  const pc = (x: number) => `${(Math.min(1, Math.max(0, x)) * 100).toFixed(2)}%`;
  return `polygon(${outline.map(q => `${pc(q.u)} ${pc(q.v)}`).join(', ')})`;
}
