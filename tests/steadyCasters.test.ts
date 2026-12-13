/**
 * The shadow casters' test given where they are made (src/render/core/steadyCasters.ts): every opaque caster takes it,
 * once, a material's own test kept; the battle's command posts take it as they are made, not on a frame in play.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CASTER_ALPHA_TEST, steadyCaster, steadyShadowKeys } from '../src/render/core/steadyCasters';
import { createCommandPost } from '../src/render/units/commandPost';

const mesh = (isCaster: boolean, alphaTest = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial({ alphaTest }));
  m.castShadow = isCaster;
  return m;
};

describe('steadyCaster', () => {
  it('gives a material without a test the casters\' test, and keeps one it has', () => {
    const bare = new THREE.MeshStandardNodeMaterial(), leaf = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5 });
    steadyCaster([bare, leaf]);
    expect(bare.alphaTest).toBe(CASTER_ALPHA_TEST);
    expect(leaf.alphaTest).toBe(0.5);
  });
});

describe('steadyShadowKeys', () => {
  it('keys every caster under a root, never a mesh that casts no shadow', () => {
    const root = new THREE.Group(), caster = mesh(true), other = mesh(false), deep = mesh(true);
    root.add(caster, other, new THREE.Group().add(deep));
    steadyShadowKeys(root);
    expect((caster.material as THREE.Material).alphaTest).toBe(CASTER_ALPHA_TEST);
    expect((deep.material as THREE.Material).alphaTest).toBe(CASTER_ALPHA_TEST);
    expect((other.material as THREE.Material).alphaTest).toBe(0);
  });
  it('passes over a material it has seen', () => {
    const root = new THREE.Group(), caster = mesh(true), done = new WeakSet<THREE.Material>([caster.material as THREE.Material]);
    root.add(caster);
    steadyShadowKeys(root, done);
    expect((caster.material as THREE.Material).alphaTest).toBe(0);
  });
});

describe('a command post', () => {
  it('has every shadow caster keyed as it is made (none left for the view\'s sweep in play)', () => {
    const scene = new THREE.Scene();
    createCommandPost(scene, () => 0, []);
    let casters = 0;
    scene.traverse(o => {
      if (!(o as THREE.Mesh).isMesh || !o.castShadow) return;
      casters++;
      for (const m of [(o as THREE.Mesh).material].flat()) expect(m.alphaTest).toBeGreaterThan(0);
    });
    expect(casters).toBeGreaterThan(0);
  });
});
