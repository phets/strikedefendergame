/**
 * The page's one canvas and one WebGPU renderer (a video game; the one-page plan of 2026-11-27): the sand table, the
 * map room and the battle draw through the same device, so the laptop's integrated graphics hold one device's memory
 * and nothing is handed between pages. Each screen keeps its own scene and post chain and sets what it needs on the
 * renderer when it starts drawing (its tone mapping, its pixel ratio); the renderer is never disposed while the page
 * lives.
 *
 * @module
 */
import { loadGraphics } from '../render/core/graphicsSettings';
import * as THREE from 'three/webgpu';
import { serialCompile } from '../render/core/serialCompile';

/** The page's canvas (on the page, behind every screen's panels) and its renderer, initialised. */
export interface Gpu { readonly canvas: HTMLCanvasElement; readonly renderer: THREE.WebGPURenderer }

/** Whether this browser can draw with WebGPU: the API, and an adapter for this machine's graphics. */
export async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  try { return !!(await gpu?.requestAdapter()); } catch { return false; }
}

/** The most textures a shader stage may read that the game asks for: the ground's full material reads 16, WebGPU's
 * default, and its near and far one (G5, src/render/look/world/nearFarGround.ts) a 17th, the bake. */
const TEXTURES_A_STAGE = 24;

/** The device's limits asked beyond WebGPU's defaults, as far as this machine's adapter offers them (none where it
 * offers no more: the ground is then drawn in full, groundBake.ts). */
async function roomierLimits(): Promise<Record<string, number>> {
  type Adapter = { limits: { maxSampledTexturesPerShaderStage: number } };
  try {
    const adapter = await (navigator as { gpu?: { requestAdapter(o?: object): Promise<Adapter | null> } }).gpu?.requestAdapter({ powerPreference: 'high-performance' });
    const most = adapter?.limits.maxSampledTexturesPerShaderStage ?? 16;
    return most > 16 ? { maxSampledTexturesPerShaderStage: Math.min(most, TEXTURES_A_STAGE) } : {};
  } catch { return {}; }
}

/** The page's gpu once made (one a page). */
let made: Promise<Gpu> | null = null;

/** The page's gpu, made on the first call: a canvas over the whole window and its renderer (no MSAA: the look's post
 * chain antialiases; GPU timestamps only where `timestamps`, the trial pages: on some integrated chips' drivers they
 * cost). Fails where the renderer is not WebGPU's (three would fall back to WebGL2; the game does not). */
export function pageGpu(options: { timestamps?: boolean } = {}): Promise<Gpu> {
  made ??= (async () => {
    const canvas = document.body.appendChild(document.createElement('canvas'));
    // (GPU timestamps where the measures ask, or where the player keeps the stats overlay on: its GPU panel reads them;
    // turned on in the panel, they start with the next load.)
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: !!options.timestamps || loadGraphics().stats, powerPreference: 'high-performance', requiredLimits: await roomierLimits() });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    await renderer.init();
    if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('WebGPU is required');
    // (Its compiles one at a time: r187's yield inside compileAsync, serialCompile.ts.)
    serialCompile(renderer);
    // The device's counts, for the checks' memory over several trips (tools/smokeOwner.mjs).
    (window as { __pageGpu?: { memory(): object } }).__pageGpu = { memory: () => ({ ...renderer.info.memory }) };
    return { canvas, renderer };
  })();
  return made;
}
