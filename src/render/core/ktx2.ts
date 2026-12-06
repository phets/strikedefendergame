/**
 * The packed models and textures' loaders (tools/bake/pack.ts: KTX2 / Basis Universal): one KTX2 loader for the page,
 * its transcoder three's own (three/examples/jsm/libs/basis), told what the GPU supports; and a glTF loader that reads
 * KTX2 textures with it, and meshopt-compressed buffers (EXT_meshopt_compression: three's decoder, its wasm inside the
 * module, so the one-file build needs no fetch for it; a baked animation's keys at half the size, destruction-prototypes
 * A, 2026-12-01).
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** The page's KTX2 loader, once the renderer has told it what the GPU supports. */
let ktx2: KTX2Loader | null = null;

/** The KTX2 loader for `renderer` (made once). */
export function ktx2Loader(renderer: THREE.WebGPURenderer): KTX2Loader {
  // The folder with its slash (the URL loses it, and the loader appends the file's name straight on).
  const dir = new URL('../../../node_modules/three/examples/jsm/libs/basis/', import.meta.url).href.replace(/\/?$/, '/');
  if (!ktx2) ktx2 = new KTX2Loader().setTranscoderPath(dir).detectSupport(renderer as never);
  return ktx2;
}

/** Whether the meshopt decoder's workers are started. */
let meshoptWorkers = false;

/** A glTF loader that reads KTX2 textures (ktx2Loader first) and meshopt-compressed buffers, the latter decoded in two
 * workers (the houses' collapse bakes, 8 MB, decoded on the main thread stalled a battle's opening by a frame of
 * 120 ms). */
export function createGltfLoader(): GLTFLoader {
  if (!ktx2) throw new Error('ktx2Loader(renderer) first');
  if (!meshoptWorkers && typeof Worker !== 'undefined') { MeshoptDecoder.useWorkers(2); meshoptWorkers = true; }
  return new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
}
