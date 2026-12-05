/**
 * @module
 * In the strike video game: the sun's shadow cache (src/render/look/shadowWatch.ts) and its use (setSunShadows).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { shadowWatch } from '../../src/render/look/shadowWatch';
import { setSunShadows } from '../../src/render/look/daylight';

/** A scene with one house (a mesh) and three trees (instances), both casting, and its camera. */
function world() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 1, 5000);
  const house = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(), new THREE.MeshStandardMaterial(), 3);
  for (let i = 0; i < 3; i++) trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 10, 0, 0));
  house.castShadow = trees.castShadow = true;
  scene.add(house, trees, camera);
  camera.position.set(0, 100, 200);
  scene.updateMatrixWorld();
  return { scene, camera, house, trees, watch: shadowWatch(scene, camera) };
}

describe('shadowWatch', () => {
  it('is still from the second frame on while nothing moves', () => {
    const { watch } = world();
    expect(watch.isStill()).toBe(false);
    expect([watch.isStill(), watch.isStill(), watch.isStill()]).toEqual([true, true, true]);
  });

  it('is not still the frame the camera moves', () => {
    const { watch, camera } = world();
    watch.isStill();
    camera.position.x += 1;
    expect(watch.isStill()).toBe(false);
    expect(watch.isStill()).toBe(true);
  });

  it('is not still the frame a caster moves or hides', () => {
    const { watch, scene, house } = world();
    watch.isStill();
    house.position.y = 2;
    scene.updateMatrixWorld();
    expect(watch.isStill()).toBe(false);
    house.visible = false;
    expect(watch.isStill()).toBe(false);
  });

  it('follows an instance that moves, and not a builder marking unmoved instances changed', () => {
    const { watch, trees } = world();
    watch.isStill();
    trees.instanceMatrix.needsUpdate = true;
    expect(watch.isStill()).toBe(true);
    trees.setMatrixAt(1, new THREE.Matrix4().makeTranslation(12, 0, 0));
    trees.instanceMatrix.needsUpdate = true;
    expect(watch.isStill()).toBe(false);
  });
});

describe('setSunShadows', () => {
  it('stops drawing the maps while still, keeps them used, and draws at once when turned on', () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    setSunShadows(sun, true, true);
    expect([sun.shadow.autoUpdate, sun.shadow.intensity]).toEqual([false, 1]);
    setSunShadows(sun, true, false);
    expect(sun.shadow.autoUpdate).toBe(true);
    setSunShadows(sun, false);
    expect([sun.shadow.autoUpdate, sun.shadow.intensity]).toEqual([false, 0]);
    sun.shadow.needsUpdate = false;
    setSunShadows(sun, true, true);
    expect([sun.shadow.autoUpdate, sun.shadow.intensity, sun.shadow.needsUpdate]).toEqual([false, 1, true]);
  });
});
