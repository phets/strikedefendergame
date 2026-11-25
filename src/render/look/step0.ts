/**
 * The look trial's step 0 (the engine track's scope): every risky piece of the look at once on three r186's WebGPU
 * renderer, to know on the first day that it holds. A 4 km ground; a million instanced trees (low cones, the forest's
 * worst case as a triangle count) casting into four shadow cascades; the post chain: ambient occlusion (GTAO), bloom,
 * AgX tone mapping, temporal antialiasing (TRAA). A development page (look/step0.html), never in the game's build.
 *
 * tools/look/measure.mjs opens it headless and reads `window.__look`: the adapter, what it falls short of, and the
 * frame times (CPU, and the GPU's own where timestamp queries exist).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { mrt, normalView, output, pass, velocity } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { gpuShortfall } from '../gpuNeeds';

/** How many trees: the forest's worst case for a 16 × 12 km area's near view. */
const TREES = 1_000_000;
/** The patch's side, m. */
const SIDE = 4000;

/** The page's report to the measuring tool. */
interface Look { ready: boolean; adapter: string; shortfall: string[]; trees: number; frames(n: number): Promise<{ cpuMs: number; gpuMs: number | null }> }
declare global { interface Window { __look: Partial<Look> } }
window.__look = { ready: false };

/** A seeded number from 0 to 1 (the same forest every time). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** The forest: TREES cones scattered in clumps over the patch, each its own size and turn. */
function forest(): THREE.InstancedMesh {
  const geo = new THREE.ConeGeometry(3, 14, 6, 1).translate(0, 7, 0), mat = new THREE.MeshStandardMaterial({ color: 0x2f4a26, roughness: 0.9 });
  const mesh = new THREE.InstancedMesh(geo, mat, TREES), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const rnd = seeded(7);
  for (let i = 0; i < TREES; i++) {
    const cx = (Math.floor(i / 2000) % 22) / 22, cz = Math.floor(i / 44000) / 23;
    p.set((cx + rnd() * 0.06 - 0.5) * SIDE, 0, (cz + rnd() * 0.06 - 0.5) * SIDE);
    const k = 0.6 + rnd() * 0.6;
    mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 6.28), s.set(k, k, k)));
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The sun with four shadow cascades over the patch. */
function sun(scene: THREE.Scene): void {
  const light = new THREE.DirectionalLight(0xfff2dd, 3);
  light.position.set(-1200, 1500, -800);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 6000;
  Object.assign(light.shadow.camera, { left: -3000, right: 3000, top: 3000, bottom: -3000 });
  light.shadow.shadowNode = new CSMShadowNode(light, { cascades: 4, maxFar: 4000, mode: 'practical' });
  scene.add(light, new THREE.HemisphereLight(0xbfd6ff, 0x3a3326, 1.2));
}

/** The post chain: the scene with its normals and motion, GTAO multiplied in, bloom added, AgX (the renderer's tone
 * mapping) and TRAA last. */
function postChain(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): THREE.RenderPipeline {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: normalView, velocity }));
  const color = scenePass.getTextureNode('output'), depth = scenePass.getTextureNode('depth');
  const occlusion = ao(depth, scenePass.getTextureNode('normal'), camera).getTextureNode().r;
  const lit = color.mul(occlusion);
  const glowing = lit.add(bloom(lit, 0.2, 0.3, 0.9));
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = traa(glowing, depth, scenePass.getTextureNode('velocity'), camera);
  return pipeline;
}

/** A GPU limits object (its values are getters on a prototype) as a plain record. */
function limitsOf(l: object): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k in l) out[k] = (l as Record<string, number>)[k]!;
  return out;
}

/** The scene made, drawn every frame, and its numbers handed to the page's report. */
async function start(): Promise<void> {
  /** The adapter as far as this reads it (the page has no WebGPU typings). */
  type Adapter = { info: { vendor: string; architecture: string; description: string }; features: Iterable<string>; limits: Record<string, number> };
  const gpu = (navigator as { gpu?: { requestAdapter(o: object): Promise<Adapter | null> } }).gpu;
  const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU adapter');
  window.__look.adapter = `${adapter.info.vendor} ${adapter.info.architecture} ${adapter.info.description}`.trim();
  window.__look.shortfall = gpuShortfall({ features: adapter.features, limits: limitsOf(adapter.limits) });
  const renderer = new THREE.WebGPURenderer({ antialias: false, trackTimestamp: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.AgXToneMapping;
  await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('three chose a backend other than WebGPU');
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 10, 20000);
  scene.background = new THREE.Color(0x9fb9d6);
  scene.fog = new THREE.Fog(0x9fb9d6, 2000, 9000);
  camera.position.set(-600, 450, 900);
  camera.lookAt(0, 0, 0);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIDE * 2, SIDE * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6f7d45, roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground, forest());
  sun(scene);
  const pipeline = postChain(renderer, scene, camera);
  window.__look.trees = TREES;
  window.__look.frames = async n => {
    let cpu = 0, gpuMs = 0, gpuN = 0;
    for (let k = 0; k < n; k++) {
      const t0 = performance.now();
      camera.position.x += 0.5;
      camera.lookAt(0, 0, 0);
      pipeline.render();
      await renderer.resolveTimestampsAsync('render');
      cpu += performance.now() - t0;
      const ms = (renderer.info.render as { timestamp?: number }).timestamp;
      if (typeof ms === 'number' && ms > 0) { gpuMs += ms; gpuN++; }
    }
    return { cpuMs: cpu / n, gpuMs: gpuN ? gpuMs / gpuN : null };
  };
  for (let k = 0; k < 5; k++) pipeline.render();
  window.__look.ready = true;
}

start().catch(e => { window.__look.ready = true; window.__look.shortfall = [`failed: ${String(e)}`]; });
