/**
 * The aircraft's skin under the day's sky probe (src/render/units/aircraftSkin.ts), in the strike video game: the probe
 * is blue overhead, pale at the horizon, warm and darker below (the undersides' fill), brighter towards the sun; the
 * skin reads it and is painted metal.
 *
 * @module
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { aircraftSkin, glassUnderSky, PROBE, probeColour, SKIN, skyProbe } from '../src/render/units/aircraftSkin';

const SUN = new THREE.Vector3(0, 0.6, -0.8).normalize();
const at = (x: number, y: number, z: number) => probeColour(x, y, z, SUN, [0, 0, 0]);
const sum = (c: number[]) => c[0]! + c[1]! + c[2]!;

describe('the sky probe', () => {
  it('is blue overhead and pale at the horizon', () => {
    const up = at(0, 1, 0), horizon = at(1, 0, 0);
    expect(up[2]).toBeGreaterThan(up[0]! * 2);
    expect(horizon[0]).toBeGreaterThan(up[0]!);
  });
  it('is the ground, warm and darker, straight down (the undersides lit, not black)', () => {
    const down = at(0, -1, 0);
    down.forEach((v, k) => expect(v).toBeCloseTo(PROBE.ground[k]!, 6));
    expect(down[0]).toBeGreaterThan(down[2]!);
    expect(sum(down)).toBeGreaterThan(0.5);
    expect(sum(down)).toBeLessThan(sum(at(1, 0.05, 0)));
  });
  it('glows towards the sun', () => {
    expect(sum(at(SUN.x, SUN.y, SUN.z))).toBeGreaterThan(sum(at(-SUN.x, SUN.y, -SUN.z)));
  });
  it('is one small equirectangular texture, made once', () => {
    const t = skyProbe();
    expect(t).toBe(skyProbe());
    expect(t.mapping).toBe(THREE.EquirectangularReflectionMapping);
    expect(t.image.width).toBe(t.image.height * 2);
  });
});

describe('the skin', () => {
  it('keeps the model maps and reads the sky probe', () => {
    const map = new THREE.Texture(), orm = new THREE.Texture();
    const src = new THREE.MeshStandardMaterial({ map, roughnessMap: orm, metalnessMap: orm, aoMap: orm });
    const skin = aircraftSkin(src);
    expect(skin.map).toBe(map);
    expect(skin.aoMap).toBe(orm);
    // (The sky worked out in the shader: no picture to prefilter.)
    expect(skin.envMap).toBeNull();
    expect(skin.envNode).not.toBeNull();
    expect(aircraftSkin(new THREE.MeshStandardMaterial()).envNode).toBe(skin.envNode);
    expect(skin.envMapIntensity).toBe(SKIN.env);
    expect(skin.roughnessNode).not.toBeNull();
    expect(skin.metalnessNode).not.toBeNull();
  });
  it('is painted metal without an ORM map', () => {
    const skin = aircraftSkin(new THREE.MeshStandardMaterial());
    expect(skin.metalness).toBe(SKIN.metal);
    expect(skin.roughness).toBeLessThan(1);
  });
});

describe('the glass canopy', () => {
  it("stays the model's blended glass and shows the sky", () => {
    const src = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.45, roughness: 0.04 });
    const glass = glassUnderSky(src);
    expect(glass).toBe(src);
    expect(glass.transparent).toBe(true);
    expect(glass.opacity).toBe(0.45);
    expect(glass.envMap).toBe(skyProbe());
  });
});
