/**
 * Treatment A (a video game's VFX lab): flipbooks. The fireball, the smoke column, the earth plume and the ground fires
 * are a few large cards playing sheets baked from an animated noise volume (bake.ts); the debris is the game's own CPU
 * streaks. Shared scorch, light splat and flash (kit.ts).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import type { Treatment } from './bench';
import { columnFlipbook, dirtFlipbook, fireballFlipbook, flamesFlipbook, sheet } from './layers';
import { shell } from './shell';
import fireUrl from './sheets/fire.png?url';
import smokeUrl from './sheets/smoke.png?url';
import flameUrl from './sheets/flame.png?url';

/** Treatment A. */
export function treatmentA(scene: THREE.Scene, heightAt: (x: number, y: number) => number): Treatment {
  const fire = sheet(fireUrl), smoke = sheet(smokeUrl), flame = sheet(flameUrl);
  return shell(scene, heightAt, [columnFlipbook(smoke), dirtFlipbook(smoke), fireballFlipbook(fire), flamesFlipbook(flame)], true);
}
