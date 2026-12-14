/**
 * @module
 * In the strike video game: the sun's shadow cache (src/render/core/shadowWatch.ts) and its use (setSunShadows).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { markShadowsChanged, createShadowWatch } from '../../src/render/core/shadowWatch';
import { setSunShadows } from '../../src/render/look/daylight';

/** A scene with one house (a mesh) and three trees (instances), both casting, and its camera. */
function world() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 1, 5000);
  const house = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(), new THREE.MeshStandardMaterial(), 3);
  for (let i = 0; i < 3; i++) trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 10, 0, 0));
  house.castShadow = trees.castShadow = true;
  scene.add(house, trees, camera);
  const sun = new THREE.DirectionalLight();
  sun.position.set(1000, 2000, 500);
  scene.add(sun, sun.target);
  camera.position.set(0, 100, 200);
  scene.updateMatrixWorld();
  const settings = { shadows: true }, watch = createShadowWatch(scene, camera, sun);
  return { scene, camera, house, trees, sun, settings, watch: { isStill: (held: object = settings) => watch.isStill(held) } };
}

describe('shadowWatch', () => {
  it('is still from the second frame on while nothing moves', () => {
    const { watch } = world();
    expect(watch.isStill()).toBe(false);
    expect([watch.isStill(), watch.isStill(), watch.isStill()]).toEqual([true, true, true]);
  });

  it('stays still while only the camera moves or shakes, for a plain map (drawn through its light\'s own camera)', () => {
    const { watch, camera } = world();
    watch.isStill();
    camera.position.x += 1;
    camera.updateMatrixWorld();
    expect(watch.isStill()).toBe(true);
    camera.zoom = 1.02;
    camera.updateProjectionMatrix();
    expect(watch.isStill()).toBe(true);
  });

  it('is not still the frame the camera moves, for cascades (they follow it)', () => {
    const { watch, camera, sun } = world();
    sun.shadow.shadowNode = new CSMShadowNode(sun, { cascades: 4, maxFar: 4000, mode: 'practical' });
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
    watch.isStill();
    house.visible = true;
    house.castShadow = false;
    expect(watch.isStill()).toBe(false);
  });

  it('is not still the frame the graphics settings change (paused, a shadow lever moved), and picks up new casters', () => {
    const { watch, scene, settings } = world();
    watch.isStill();
    expect(watch.isStill()).toBe(true);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    tower.castShadow = true;
    scene.add(tower);
    const changed = { ...settings, standInShadows: true };
    expect(watch.isStill(changed)).toBe(false);
    tower.position.x = 5;
    scene.updateMatrixWorld();
    expect(watch.isStill(changed)).toBe(false);
    expect(watch.isStill(changed)).toBe(true);
  });

  it('is not still the frame a shape changes in a shader (the woods scorched)', () => {
    const { watch } = world();
    watch.isStill();
    markShadowsChanged();
    expect(watch.isStill()).toBe(false);
    expect(watch.isStill()).toBe(true);
  });

  it('is not still the frame the sun or its target moves', () => {
    const { watch, sun } = world();
    watch.isStill();
    sun.position.x += 10;
    expect(watch.isStill()).toBe(false);
    expect(watch.isStill()).toBe(true);
    sun.target.position.z += 10;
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
