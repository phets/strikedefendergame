/**
 * The marks laid after the grade and the tone map (a video game; src/render/look/postChain.ts dayPost): the last pass
 * tone maps the world itself, so the marks' screen colours are laid on the finished picture, not drained or greyed.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { dayPost } from '../src/render/look/postChain';
import { markLayer } from '../src/render/marks/markLayer';
import { emptyAtlas } from '../src/render/marks/faces';
import { markUniforms } from '../src/render/marks/markNode';

/** A renderer stand-in: building the chain's nodes needs none of the GPU. */
const renderer = () => ({ getPixelRatio: () => 1, getSize: (v: THREE.Vector2) => v.set(1, 1) }) as unknown as THREE.WebGPURenderer;
const isToneMapped = (n: THREE.Node | null) => !!(n as { isRenderOutputNode?: boolean } | null)?.isRenderOutputNode;
/** Whether the tone map is in `n`'s graph (the full chain's last pass gives fire its colour back after it: glare.ts). */
const tonesItself = (n: THREE.Node | null, depth = 8): boolean => !!n && (isToneMapped(n) || (depth > 0 && [...(n as unknown as { getChildren(): Iterable<THREE.Node> }).getChildren()].some(c => tonesItself(c, depth - 1))));

describe('the marks after the tone map', () => {
  it('leaves the pipeline to the last pass, which tone maps the world itself', () => {
    const post = dayPost(renderer(), new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(post.output.transformed).toBe(false);
    expect(tonesItself(post.output.node)).toBe(true);
    post.configure({ ao: false, traa: false });
    expect(isToneMapped(post.output.node)).toBe(true);
  });
  it('lays the marks on the tone-mapped picture, on every rung of the chain', () => {
    const marks = { gpu: markLayer({ x0: 0, y0: -3200, size: 6400 }, emptyAtlas()).gpu, u: markUniforms() };
    const overlay = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera() };
    const post = dayPost(renderer(), new THREE.Scene(), new THREE.PerspectiveCamera(), overlay, marks);
    for (const o of [{ ao: true, traa: true }, { ao: false, traa: true }, { ao: false, traa: false }, { ao: false, traa: false, fxaa: true }, { ao: false, traa: false, sharpen: true }, { ao: false, traa: false, sharpen: true, fxaa: true }]) {
      post.configure(o);
      expect(post.output.transformed).toBe(false);
      // (The marks' picture over the tone-mapped one, not the tone map over the marks.)
      expect(isToneMapped(post.output.node)).toBe(false);
    }
  });
});
