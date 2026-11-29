/**
 * Treatment B (a video game's VFX lab): procedural TSL. The fireball, the smoke column and the earth plume are a few
 * large cards shaded as noisy spheres lit by the sun in the shader, white-hot veins cooling to orange, red and smoke;
 * the ground fires are noise flames; no texture. The debris is the game's own CPU streaks. Shared scorch, light splat
 * and flash (kit.ts).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import type { Treatment } from './bench';
import { columnImpostor, dirtImpostor, fireballImpostor, flamesNoise } from './layers';
import { shell } from './shell';

/** Treatment B. */
export function treatmentB(scene: THREE.Scene, heightAt: (x: number, y: number) => number): Treatment {
  return shell(scene, heightAt, [columnImpostor(), dirtImpostor(), fireballImpostor(), flamesNoise()], true);
}
