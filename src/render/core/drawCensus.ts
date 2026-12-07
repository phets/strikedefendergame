/**
 * The draws counted by kind (in the strike video game; C2 of the graphics plan, 2026-12-07): over the next frames,
 * every object the renderer draws is counted under the names of the scene's containers above it, split into the
 * world pass and the shadow passes. The measures' census (tools/drawCensus.mjs) of where a frame's draws go; never
 * play.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** One kind's draws a frame: in the world pass, in the shadow passes. */
interface DrawCount { main: number; shadow: number; sample?: string }

/** The object's kind: the names of up to `depth` containers below the scene above it, and its own type. */
export function kindOf(object: THREE.Object3D, depth = 3): string {
  const names: string[] = [];
  for (let o: THREE.Object3D | null = object.parent; o?.parent; o = o.parent) names.push(o.name || o.type);
  return [...names.reverse().slice(0, depth), object.type].join('/');
}

/** One drawn object told apart (the census's sample of a kind): its name, its material's, its vertices, where. */
function sampleOf(object: THREE.Object3D): string {
  const m = object as THREE.Mesh, mat = m.material as THREE.Material | undefined, v = m.geometry?.attributes.position?.count ?? 0, e = object.matrixWorld.elements;
  return `${object.name || '-'} ${mat?.type ?? ''}:${mat?.name || '-'} v${v}${(m as THREE.InstancedMesh).isInstancedMesh ? ` x${(m as THREE.InstancedMesh).count}` : ''} @${Math.round(e[12]!)},${Math.round(e[13]!)},${Math.round(e[14]!)} in ${object.parent?.name || object.parent?.type}(${object.parent?.children.length ?? 0})`;
}

/** The renderer's draws over the next `frames` frames, a frame on average, by kind (`kindOf`; an instanced mesh
 * drawn with no instances, `(empty)`: three's whole work for a draw, then nothing drawn). */
export async function drawCensus(renderer: THREE.WebGPURenderer, frames = 4): Promise<Record<string, DrawCount>> {
  const counts = new Map<string, DrawCount>(), draw = renderer.renderObject;
  renderer.renderObject = function (this: THREE.WebGPURenderer, ...a: Parameters<THREE.WebGPURenderer['renderObject']>) {
    const [object, scene] = a, shadow = (scene.overrideMaterial as { isShadowPassMaterial?: boolean } | null)?.isShadowPassMaterial === true;
    const empty = (object as THREE.InstancedMesh).isInstancedMesh && (object as THREE.InstancedMesh).count === 0;
    const key = `${kindOf(object)}${empty ? ` (empty, ${sampleOf(object).split(' @')[0]})` : ''}`, c = counts.get(key) ?? { main: 0, shadow: 0, sample: sampleOf(object) };
    if (shadow) c.shadow++; else c.main++;
    counts.set(key, c);
    return draw.apply(this, a);
  };
  try {
    for (let k = 0; k < frames; k++) await new Promise(r => requestAnimationFrame(r));
  } finally {
    renderer.renderObject = draw;
  }
  const per = (n: number) => +(n / frames).toFixed(1);
  return Object.fromEntries([...counts].sort((p, q) => q[1].main + q[1].shadow - p[1].main - p[1].shadow).map(([k, c]) => [k, { main: per(c.main), shadow: per(c.shadow), sample: c.sample }]));
}
