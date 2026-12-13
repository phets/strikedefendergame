/**
 * The video game's tests: the effects' two-sided transparent layers drawn in one pass where that draws the same pixels
 * (src/render/units/explosions/gpuFx.ts isSinglePass, src/render/units/flightFx.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { attribute, float, uniform, vec3, vec4 } from 'three/tsl';
import * as layers from '../../src/render/units/explosions/blastLayers';
import { isSinglePass, type ParticleSpec } from '../../src/render/units/explosions/gpuFx';

/** Each exported layer of the blasts, made (with a blank sheet where one is asked for). */
const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
const specs = Object.entries(layers).flatMap(([name, make]) => {
  if (typeof make !== 'function' || make.length > 2) return [];
  let spec: unknown;
  try { spec = (make as (t: THREE.Texture) => unknown)(tex); } catch { return []; }
  return spec && typeof spec === 'object' && 'vertex' in spec && 'fragment' in spec ? [[name, spec as ParticleSpec] as const] : [];
});

/** Whether `spec`'s vertex gives a streak's tail (built on stand-in nodes). */
function givesTail(spec: ParticleSpec): boolean {
  const v = attribute<'float'>('pid', 'float'), u = uniform(0);
  const p = spec.vertex({ pid: v, seed: u, scale: u.add(46), age: u, origin: vec3(0, 0, 0), random: () => float(0.5), time: u, busy: u, wet: u } as never);
  return !!p.tail;
}

describe('the effects drawn in one pass where it draws the same pixels', () => {
  it('finds the blasts\' layers', () => {
    expect(specs.length).toBeGreaterThan(6);
  });

  it('draws a layer of quads turned to the camera in one pass, and a layer of streaks in three\'s two', () => {
    let streaks = 0;
    for (const [name, spec] of specs) {
      const tail = givesTail(spec);
      if (tail) streaks++;
      expect({ name, single: isSinglePass(spec) }).toEqual({ name, single: !tail });
    }
    // (The blasts have no streaks since the owner's review of 2026-12-13; a stand-in streak keeps the rule pinned.)
    const streak: ParticleSpec = { streaks: true, count: 1, lifeS: 1, vertex: ({ origin }) => ({ at: origin, tail: origin, size: float(1), life: float(0), data: vec4(0) }), fragment: () => ({ rgb: vec3(0), a: float(0) }) };
    expect({ tail: givesTail(streak), single: isSinglePass(streak) }).toEqual({ tail: true, single: false });
    expect(streaks).toBe(0);
  });
});
