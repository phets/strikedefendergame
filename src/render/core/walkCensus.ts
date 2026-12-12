/**
 * The scene walks counted (in the strike video game; the walks' cut, 2026-12-09): over the next frames, how many times
 * the renderer renders the world scene a frame, how many objects three's matrix walk (`updateMatrixWorld`) and its cull
 * walk (the drawing pipeline's `project`) visit a frame, and both by the world's containers (the scene's children and the clipping
 * group's), with the objects each holds and those whose matrix three still composes on every walk. The measures'
 * census (tools/walkProfile.mjs); never play.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** One container's share of the walks, a frame on average. */
interface WalkShare { objects: number; autoMatrix: number; matrixVisits: number; cullVisits: number }

/** The walks a frame: render calls of the world scene, visits of each walk, and by container. */
export interface WalkCensus { renders: number; matrixVisits: number; cullVisits: number; objects: number; autoMatrix: number; by: Record<string, WalkShare> }

/** The renderer's private cull walk (three r187: its drawing pipeline's `project`). */
interface Culling { project(object: THREE.Object3D, ...rest: unknown[]): void }

/** The world's container `object` lies under (the scene's child, or the clipping group's), and its child under that,
 * named (an unnamed one by its type and place among its siblings). */
function containerOf(scene: THREE.Object3D, object: THREE.Object3D): string {
  const isRoot = (o: THREE.Object3D | null) => !o || o === scene || (o as THREE.ClippingGroup).isClippingGroup;
  if (isRoot(object)) return '(roots)';
  const path: THREE.Object3D[] = [];
  for (let o: THREE.Object3D | null = object; !isRoot(o); o = o!.parent) path.push(o!);
  const nameOf = (o: THREE.Object3D) => o.name || `${o.type}#${o.parent?.children.indexOf(o) ?? 0}`;
  const top = path[path.length - 1]!, next = path[path.length - 2];
  return next ? `${nameOf(top)}/${nameOf(next)}` : `${nameOf(top)}`;
}

/** The walks over the next `frames` frames of `scene` drawn by `renderer`, a frame on average. */
export async function walkCensus(renderer: THREE.WebGPURenderer, scene: THREE.Object3D, frames = 8): Promise<WalkCensus> {
  const by = new Map<string, WalkShare>(), shareOf = (o: THREE.Object3D) => {
    const key = containerOf(scene, o);
    let s = by.get(key);
    if (!s) { s = { objects: 0, autoMatrix: 0, matrixVisits: 0, cullVisits: 0 }; by.set(key, s); }
    return s;
  };
  let objects = 0, autoMatrix = 0;
  scene.traverse(o => { objects++; const s = shareOf(o); s.objects++; if (o.matrixAutoUpdate) { autoMatrix++; s.autoMatrix++; } });
  let renders = 0, matrixVisits = 0, cullVisits = 0;
  const proto = THREE.Object3D.prototype, ownMatrix = proto.updateMatrixWorld, culling = (renderer as unknown as { drawingPipeline: Culling }).drawingPipeline, ownCull = culling.project, ownRender = renderer.render;
  // (Only the world scene's walks counted: the overlay's and the shelf's scenes are their own.)
  let inWorld = false;
  renderer.render = function (this: THREE.WebGPURenderer, s: THREE.Object3D, c: THREE.Camera) {
    const was = inWorld; inWorld = s === scene; if (inWorld) renders++;
    try { return ownRender.call(this, s, c); } finally { inWorld = was; }
  } as THREE.WebGPURenderer['render'];
  proto.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean) {
    if (inWorld) { matrixVisits++; shareOf(this).matrixVisits++; }
    ownMatrix.call(this, force);
  };
  culling.project = function (this: unknown, object: THREE.Object3D, ...rest: unknown[]) {
    if (inWorld) { cullVisits++; shareOf(object).cullVisits++; }
    ownCull.call(this, object, ...rest);
  };
  try {
    for (let k = 0; k < frames; k++) await new Promise(r => requestAnimationFrame(r));
  } finally {
    renderer.render = ownRender;
    proto.updateMatrixWorld = ownMatrix;
    culling.project = ownCull;
  }
  const per = (n: number) => +(n / frames).toFixed(1);
  const rows = [...by].sort((p, q) => q[1].cullVisits + q[1].matrixVisits - p[1].cullVisits - p[1].matrixVisits);
  return {
    renders: per(renders), matrixVisits: per(matrixVisits), cullVisits: per(cullVisits), objects, autoMatrix,
    by: Object.fromEntries(rows.map(([k, s]) => [k, { objects: s.objects, autoMatrix: s.autoMatrix, matrixVisits: per(s.matrixVisits), cullVisits: per(s.cullVisits) }])),
  };
}
