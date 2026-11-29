/**
 * A treatment of the explosion look-dev put together (a video game's VFX lab): the shared ground kit (scorch, light
 * splat, flash), its GPU particle layers, and, if asked, the game's own CPU debris streaks (booms.ts's step 4, drawn by
 * flightFx.ts as hot streaks) for the treatments that keep them.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import type { BurstPose, Xyz } from '../../view';
import type { FxExtra } from '../flightFx';
import type { LoosePuff } from '../smoke';
import { sunDirection } from '../../look/daylight';
import type { Treatment } from './bench';
import { particleLayer, setFxFrame, type ParticleSpec } from './gpuFx';
import { effectsOf, groundKit, hash } from './kit';
import { FIRES_S, sunView } from './layers';

/** The light the fire throws on the ground after the flash (0 to 1): the fireball's, then the ground fires' flicker. */
export const fireLight = (age: number, time: number) => (1 - Math.min(1, Math.max(0, (age - 0.1) / 2))) ** 1.5 * 0.9 + (age > 0.35 && age < FIRES_S ? 0.22 * (0.8 + 0.2 * Math.sin(time * 11) * Math.sin(time * 6.3)) * Math.min(1, (FIRES_S - age) / 3) : 0);

/** A treatment from its particle layers; `cpuDebris`: the game's own debris streaks too. */
export function shell(scene: THREE.Scene, heightAt: (x: number, y: number) => number, specs: readonly ParticleSpec[], cpuDebris = false): Treatment {
  const kit = groundKit(scene, heightAt), layers = specs.map(s => particleLayer(scene, s)), effects = effectsOf();
  const rounds: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], sparks: { at: Xyz }[] = [];
  const extra: FxExtra = { rounds, sparks, trails: [], flashes: [] };
  const sun = sunDirection();
  let dip = 0;
  return {
    update(hits: readonly BurstPose[], time: number, camera: THREE.PerspectiveCamera) {
      setFxFrame(time, camera, innerHeight);
      sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      kit.update(hits, time, camera, age => fireLight(age, time));
      const list = effects(hits);
      for (const L of layers) L.place(list);
      rounds.length = sparks.length = 0;
      dip = 0;
      for (const h of hits) {
        const age = time - h.t;
        if (age >= 0 && age < 0.08) dip = Math.max(dip, 1 - age / 0.08);
        if (!cpuDebris || age < 0 || age > 2.4) continue;
        // (booms.ts's debris, as the game draws it: hot streaks on ballistic arcs.)
        const seed = hash(h.x, h.y), g = h.z;
        for (let k = 0; k < 14; k++) {
          const h1 = hash(seed * 13 + k, 2.3), h2 = hash(seed * 7 + k, 5.9), az = h1 * 2 * Math.PI, el = 0.8 + 0.6 * h2, v = 32 * (0.5 + 0.7 * hash(k, seed));
          const at = (a: number): Xyz => ({ x: h.x + Math.cos(az) * Math.cos(el) * v * a, y: h.y + Math.sin(az) * Math.cos(el) * v * a, z: g + 1 + Math.sin(el) * v * a - 0.5 * 14 * a * a });
          const head = at(age);
          if (head.z < g) continue;
          rounds.push({ from: at(Math.max(0, age - 0.08)), to: head, alpha: Math.max(0, 1 - age / 2.4), px: 2.5 });
          if (age < 1) sparks.push({ at: head });
        }
      }
    },
    puffs: [] as LoosePuff[],
    extra,
    dip: () => dip,
    dispose() { kit.dispose(); for (const L of layers) L.dispose(); },
  };
}
