/**
 * The packed models and textures' loaders (tools/bake/pack.ts: KTX2 / Basis Universal): one KTX2 loader for the page,
 * its transcoder three's own (three/examples/jsm/libs/basis), told what the GPU supports; and a glTF loader that reads
 * KTX2 textures with it.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import { isLaptopRung, startRungOf } from './quality';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

/** The page's KTX2 loader, once the renderer has told it what the GPU supports. */
let ktx2: KTX2Loader | null = null;

/** The KTX2 loader for `renderer` (made once). */
export function ktx2Loader(renderer: THREE.WebGPURenderer): KTX2Loader {
  // The folder with its slash (the URL loses it, and the loader appends the file's name straight on).
  const dir = new URL('../../../node_modules/three/examples/jsm/libs/basis/', import.meta.url).href.replace(/\/?$/, '/');
  if (!ktx2) {
    ktx2 = new KTX2Loader().setTranscoderPath(dir).detectSupport(renderer as never);
    if (isLaptopRung(startRungOf(renderer))) dropTopLevel(ktx2);
  }
  return ktx2;
}

/** A glTF loader that reads KTX2 textures (ktx2Loader first). */
export function gltfLoader(): GLTFLoader {
  if (!ktx2) throw new Error('ktx2Loader(renderer) first');
  return new GLTFLoader().setKTX2Loader(ktx2);
}

/** The smallest top level kept when the top is dropped (a texture this small or smaller keeps its own). */
const KEEP_SIDE = 512;

/** `loader`'s textures made without their top level, a quarter of the memory (the lead's laptop budget, 600 MB for the
 * table and a world: the models' textures were 234 MB of it at the full level): each texture's mip chain from its
 * second level on, the texture half as wide and high (its first level was drawn only up close on a 1,920 px screen,
 * and the laptop's rungs draw 0.5 to 0.7 of the page's pixels). A texture with one level, or a top level of KEEP_SIDE
 * or smaller, kept as made. */
function dropTopLevel(loader: KTX2Loader): void {
  type Made = THREE.CompressedTexture & { mipmaps: { width: number; height: number }[]; image: { width: number; height: number } };
  const own = (loader as unknown as { _createTextureFrom(r: unknown, c: unknown): Made | Promise<never> })._createTextureFrom.bind(loader);
  (loader as unknown as { _createTextureFrom(r: unknown, c: unknown): unknown })._createTextureFrom = (r: unknown, c: unknown) => {
    const t = own(r, c);
    if (t instanceof Promise || !t.isCompressedTexture || (t as unknown as { isCompressedCubeTexture?: boolean }).isCompressedCubeTexture) return t;
    const levels = t.mipmaps;
    if (levels.length > 1 && Math.max(levels[0]!.width, levels[0]!.height) > KEEP_SIDE) {
      levels.shift();
      t.image.width = levels[0]!.width;
      t.image.height = levels[0]!.height;
    }
    return t;
  };
}
