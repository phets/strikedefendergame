/**
 * The day's post chain pinned (a video game; src/render/look/postChain.ts dayPost): each configuration's last pass
 * walked node by node (its kind, and a uniform's or a constant's value) and summed to one number, the numbers as they
 * were on main d3696b39 before the chain was taken out of daylight.ts, pinned again for three r187 (its own nodes
 * changed under the same chain: no VarNode round its TSL functions' values, TSL's operands widened to a common type,
 * the SSR node's mirrorBias default 0.5 to 0, unread with SSR not stochastic). A refactor that keeps every node keeps
 * them; a changed node, value or order changes one.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { dayPost } from '../../src/render/look/postChain';
import { markLayer } from '../../src/render/marks/markLayer';
import { emptyAtlas } from '../../src/render/marks/faces';
import { markUniforms } from '../../src/render/marks/markNode';

/** A renderer stand-in: building the chain's nodes needs none of the GPU. */
const renderer = () => ({ getPixelRatio: () => 1, getSize: (v: THREE.Vector2) => v.set(1, 1) }) as unknown as THREE.WebGPURenderer;

/** A node's own value, where it holds one (a uniform's, a constant's), as text. */
function valueOf(n: { value?: unknown }): string {
  const v = n.value;
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return String(v);
  const a = (v as { toArray?(): number[] }).toArray?.();
  return a ? a.map(x => +x.toFixed(6)).join(',') : (v as { isTexture?: boolean }).isTexture ? 'texture' : typeof v;
}

/** The graph under `root`, depth first, each node once: its kind and value, a node met again by its first place. */
function walk(root: THREE.Node | null): string {
  const seen = new Map<object, number>(), out: string[] = [];
  const visit = (n: THREE.Node) => {
    const at = seen.get(n);
    if (at !== undefined) { out.push(`@${at}`); return; }
    seen.set(n, seen.size);
    const own = n as unknown as { type?: string; constructor: { name: string }; value?: unknown; getChildren?(): Iterable<THREE.Node> };
    out.push(`${own.type ?? own.constructor.name}(${valueOf(own)})`);
    for (const c of own.getChildren?.() ?? []) visit(c);
    out.push(')');
  };
  if (root) visit(root);
  return out.join(' ');
}

/** FNV-1a over `text`, as eight hex digits. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) { h ^= text.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** The configurations the picture settings use (quality.ts RUNGS: full, TRAA only, plain, plain with FXAA, sharpened). */
const CONFIGS = [{ ao: true, traa: true }, { ao: false, traa: true }, { ao: false, traa: false }, { ao: false, traa: false, fxaa: true }, { ao: false, traa: false, sharpen: true }] as const;

describe('the day post chain, pinned', () => {
  it('builds the same graph for every configuration, with and without the marks and the overlay', () => {
    const sums: string[] = [];
    for (const withParts of [false, true]) {
      const overlay = withParts ? { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() } : undefined;
      const marks = withParts ? { gpu: markLayer({ x0: 0, y0: -3200, size: 6400 }, emptyAtlas()).gpu, u: markUniforms() } : undefined;
      const post = dayPost(renderer(), new THREE.Scene(), new THREE.PerspectiveCamera(), overlay, marks);
      for (const c of CONFIGS) { post.configure(c); sums.push(fnv(walk(post.output.node))); }
      post.setMood(1, 0.5, 1, 0.25);
      sums.push(fnv(walk(post.output.node)));
    }
    expect(sums.join(' ')).toBe('2bb9f17d 53568f3c ab986e1d 5a782c21 69f87d79 e71bc3df c784940e 15013aec 2e3c8115 a7c200a0 35d0896a 4fc49432');
  });
});
