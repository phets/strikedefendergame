/**
 * Treatment C (a video game's VFX lab): GPU particles. Everything is many small particles worked out in the vertex
 * shader (gpuFx.ts): a fireball of soft puffs, sparks, chunks with smoke trails, dirt clods and the earth plume, the
 * column, the ground fires. Shared scorch, light splat and flash (kit.ts).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import type { Treatment } from './bench';
import { chunks, chunkTrails, columnSoft, dirtClods, dirtPlume, fireballSoft, flamesSoft, sparks } from './layers';
import { shell } from './shell';

/** Treatment C. */
export function treatmentC(scene: THREE.Scene, heightAt: (x: number, y: number) => number): Treatment {
  return shell(scene, heightAt, [columnSoft(), dirtPlume(), dirtClods(), chunkTrails(), chunks(), fireballSoft(), flamesSoft(), sparks()]);
}
