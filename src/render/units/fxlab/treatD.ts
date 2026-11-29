/**
 * Treatment D (a video game's VFX lab): the hybrid. A's baked fireball and ground flames, B's lit noisy spheres for the
 * column and the earth plume, C's GPU sparks, chunks with trails and dirt clods, with a few of C's soft hot puffs
 * inside the fireball for its first half second. Shared scorch, light splat and flash (kit.ts).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import type { Treatment } from './bench';
import { chunks, chunkTrails, columnImpostor, dirtClods, dirtImpostor, fireballFlipbook, fireballSoft, flamesFlipbook, sheet, sparks } from './layers';
import { shell } from './shell';
import fireUrl from './sheets/fire.png?url';
import flameUrl from './sheets/flame.png?url';

/** Treatment D. */
export function treatmentD(scene: THREE.Scene, heightAt: (x: number, y: number) => number): Treatment {
  const fire = sheet(fireUrl), flame = sheet(flameUrl);
  return shell(scene, heightAt, [columnImpostor(), dirtImpostor(), dirtClods(50), chunkTrails(), chunks(), fireballFlipbook(fire, 6), fireballSoft(30), flamesFlipbook(flame), sparks(140)]);
}
