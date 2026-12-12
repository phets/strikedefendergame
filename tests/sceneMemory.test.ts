/**
 * The chapter screen's scene memory (a video game's map room, src/ui/table/sceneMemory.ts): the shadow casters' alpha
 * test made steady, and a scene freed of its lamps, geometries, materials and textures, a model file's shared parts
 * kept but the darkened copies the table made of them freed.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { add, texture } from 'three/tsl';
import { freeScene, fixShadowKeys } from '../src/ui/table/sceneMemory';

/** Counts each thing's dispose events. */
function watched<T extends THREE.EventDispatcher<{ dispose: object }>>(thing: T): T & { freed: number } {
  const w = Object.assign(thing, { freed: 0 });
  w.addEventListener('dispose', () => { w.freed++; });
  return w;
}

describe('the scene memory', () => {
  it('gives every shadow caster without one a tiny alpha test, and leaves the rest', () => {
    const cast = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ alphaTest: 0.5 })]);
    const still = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    cast.castShadow = true;
    const scene = new THREE.Group().add(cast, still);
    fixShadowKeys(scene);
    const [a, b] = cast.material as THREE.Material[];
    expect(a!.alphaTest).toBe(1e-4);
    expect(b!.alphaTest).toBe(0.5);
    expect((still.material as THREE.Material).alphaTest).toBe(0);
  });

  it('frees the geometries, materials, textures (in a node too) and lamps, then empties the scene', () => {
    const map = watched(new THREE.Texture()), inNode = watched(new THREE.Texture());
    const plain = watched(new THREE.MeshStandardMaterial({ map })), node = watched(new THREE.MeshStandardNodeMaterial());
    node.colorNode = texture(inNode);
    const spare = watched(new THREE.MeshBasicMaterial());
    const g1 = watched(new THREE.BoxGeometry()), g2 = watched(new THREE.BoxGeometry());
    const one = new THREE.Mesh(g1, plain), two = new THREE.Mesh(g2, node);
    two.userData.spare = spare;
    const lamp = new THREE.SpotLight(), shadow = lamp.shadow, shadowFreed = { n: 0 };
    shadow.dispose = () => { shadowFreed.n++; };
    const scene = new THREE.Group().add(one, two, lamp);
    freeScene(scene);
    expect([map, inNode, plain, node, spare, g1, g2].map(t => t.freed)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    // (Freed by freeScene and again by the lamp's own dispose: harmless, as on main.)
    expect(shadowFreed.n).toBeGreaterThan(0);
    expect(scene.children).toHaveLength(0);
  });

  it('finds a texture deep in node graphs shared between materials, walking each node once', () => {
    // (A diamond 40 deep: every level reached by two paths, 2^40 paths to its texture, as three's Node.traverse walks
    // them; each node once here: sceneMemory.ts texturesInNodes.)
    const deep = watched(new THREE.Texture());
    let n: THREE.Node<'vec4'> = texture(deep);
    for (let k = 0; k < 40; k++) n = add(n, n) as THREE.Node<'vec4'>;
    const a = watched(new THREE.MeshStandardNodeMaterial()), b = watched(new THREE.MeshStandardNodeMaterial());
    a.colorNode = n; b.colorNode = n;
    freeScene(new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), a), new THREE.Mesh(new THREE.BoxGeometry(), b)));
    expect([deep.freed, a.freed, b.freed]).toEqual([1, 1, 1]);
  });

  it('keeps a model file\'s shared parts and frees only the darkened copy the table made', () => {
    const geometry = watched(new THREE.BoxGeometry()), material = watched(new THREE.MeshStandardMaterial()), dark = watched(new THREE.MeshStandardMaterial());
    const part = new THREE.Mesh(geometry, material);
    part.userData = { shared: true, dark };
    freeScene(new THREE.Group().add(part));
    expect(geometry.freed).toBe(0);
    expect(material.freed).toBe(0);
    expect(dark.freed).toBe(1);
  });
});
