/**
 * Whether the trees' stand-ins stand upright (a video game; the owner's laptop drew every stand-in upside down on the
 * lowest rung, 2026-12-01: its picture, a render target, sampled with its rows the wrong way up). A tree's near level
 * and its stand-in are drawn alone, from the same camera as the stand-in's picture (forest.ts), and their outlines
 * compared as drawn and with one of them turned over: an upright stand-in matches its tree; one drawn upside down
 * matches it turned over. Both pictures read back the same way, so the readback's own row order cancels out.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { TreeFile } from './treeStands';

/** The check's pictures' side, px. */
const SIZE = 64;

/** How well two outlines agree (`a`, `b`: RGBA rows of `size` px, a pixel in the outline when its alpha is over a
 * half), as drawn and with `b`'s rows turned over: each their shared pixels over all the pixels either holds (0 to 1). */
export function outlineAgreement(a: Uint8Array, b: Uint8Array, size: number): { upright: number; flipped: number } {
  let both = 0, either = 0, bothFlipped = 0, eitherFlipped = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const inA = a[4 * (y * size + x) + 3]! > 127, inB = b[4 * (y * size + x) + 3]! > 127, inFlipped = b[4 * ((size - 1 - y) * size + x) + 3]! > 127;
    if (inA && inB) both++;
    if (inA || inB) either++;
    if (inA && inFlipped) bothFlipped++;
    if (inA || inFlipped) eitherFlipped++;
  }
  return { upright: either ? both / either : 0, flipped: eitherFlipped ? bothFlipped / eitherFlipped : 0 };
}

/** Tree `f`'s near level and its stand-in `standIn` (one instance, at the origin, its own size), each drawn alone by
 * `renderer` from the camera of the stand-in's picture (`width` by `height` m), their outlines compared. */
export async function standInAgreement(renderer: THREE.WebGPURenderer, f: TreeFile, standIn: THREE.Object3D, size: { width: number; height: number }): Promise<{ upright: number; flipped: number }> {
  const camera = new THREE.OrthographicCamera(-size.width / 2, size.width / 2, size.height, 0, -100, 100);
  camera.position.set(0, 0, 50);
  const rt = new THREE.RenderTarget(SIZE, SIZE, { type: THREE.UnsignedByteType });
  rt.texture.name = 'standInCheck';
  const was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  const draw = async (o: THREE.Object3D) => {
    const scene = new THREE.Scene();
    scene.add(o, new THREE.HemisphereLight(0xffffff, 0x404040, 2));
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    await renderer.renderAsync(scene, camera);
    return new Uint8Array((await renderer.readRenderTargetPixelsAsync(rt, 0, 0, SIZE, SIZE)) as Uint8Array);
  };
  const tree = new THREE.Group();
  for (const p of f.near) tree.add(new THREE.Mesh(p.geometry, p.material));
  const a = await draw(tree), b = await draw(standIn);
  renderer.setRenderTarget(was);
  renderer.setClearColor(clear, alpha);
  rt.dispose();
  return outlineAgreement(a, b, SIZE);
}
