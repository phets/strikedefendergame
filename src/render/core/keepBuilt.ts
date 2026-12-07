/**
 * Keeps every material's built shader state three makes (in the strike video game; SHADOWS ONCE's press, 2026-12-07):
 * three r186 builds a lit material's nodes again for each set of lights in the scene, and drops what it built as soon
 * as no object draws with it. SHADOWS ONCE shows one sun and hides the other (staticSun.ts), so every press dropped one
 * whole set of the world's built materials and built the other again on the main thread: the picture froze 11 to 16 s
 * on the laptop at each switch. Kept, both sets built at load (lookView.ts warmBehind) and a press only picks them up.
 * (Both suns kept in the scene and switched by their strength instead cost preset 5 1.3 to 3.2 ms a frame on the laptop,
 * the other sun's shadow map read by every lit material, and three drew with a destroyed shadow map.)
 *
 * Beside `keepPipelines` (rendererInternals.ts); its own file while that one is the C3 work's.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** The renderer's private part read here (three r186's `NodeManager`): built states by their render objects' key. */
interface Internals {
  _nodes: { nodeBuilderCache: Map<unknown, { usedTimes: number }> };
}

/** Keeps every built material state `renderer` makes (three drops one when no object uses it), until the returned
 * function is called: then three drops them as before, and those no object uses now are dropped at once (a view closed:
 * its materials' states are not kept past it). */
export function keepBuilt(renderer: THREE.Renderer): () => void {
  const cache = (renderer as unknown as Internals)._nodes.nodeBuilderCache;
  const own = cache.delete;
  cache.delete = () => false;
  return () => {
    if (cache.delete === own) return;
    // (Own property gone: the Map's own `delete` again.)
    delete (cache as { delete?: unknown }).delete;
    for (const [key, state] of [...cache]) if (state.usedTimes <= 0) cache.delete(key);
  };
}
