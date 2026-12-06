/**
 * The shadow pass's material kept from changing its version (a video game; src/render/core/steadyShadowPass.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { steadyShadowPass } from '../src/render/core/steadyShadowPass';

describe('steadyShadowPass', () => {
  it('keeps a shadow material its version as casters flip its alpha test', () => {
    const scene = new THREE.Scene(), shadow = new THREE.NodeMaterial() as THREE.NodeMaterial & { isShadowPassMaterial: boolean };
    shadow.isShadowPassMaterial = true;
    steadyShadowPass(scene);
    scene.overrideMaterial = shadow;
    const v = shadow.version;
    for (const t of [0.5, 0, 1e-4, 0]) shadow.alphaTest = t;
    expect(shadow.version).toBe(v);
    expect(shadow.alphaTest).toBe(0);
    expect(scene.overrideMaterial).toBe(shadow);
  });
  it('leaves any other override as three has it', () => {
    const scene = new THREE.Scene(), plain = new THREE.MeshBasicMaterial();
    steadyShadowPass(scene);
    scene.overrideMaterial = plain;
    const v = plain.version;
    plain.alphaTest = 0.5;
    expect(plain.version).toBe(v + 1);
    scene.overrideMaterial = null;
    expect(scene.overrideMaterial).toBeNull();
  });
});
