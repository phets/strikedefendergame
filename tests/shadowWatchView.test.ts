/**
 * The shadow watch (src/render/core/shadowWatch.ts) follows the camera only for cascades: a plain sun's map is drawn
 * through its light's own camera, the same wherever the view stands, so a moved or shaken camera keeps it; a moved
 * caster, the sun moved, or the sun in cascades and the camera moved draw it again.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { createShadowWatch } from '../src/render/core/shadowWatch';

/** A scene with a sun and one caster, a camera, and the watch over them. */
function world(isCascaded: boolean) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.5, 1, 5000), sun = new THREE.DirectionalLight();
  sun.position.set(100, 300, 50);
  sun.castShadow = true;
  if (isCascaded) sun.shadow.shadowNode = new CSMShadowNode(sun, { cascades: 4, maxFar: 4000, mode: 'practical' });
  const house = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 10), new THREE.MeshBasicMaterial());
  house.castShadow = true;
  scene.add(sun, sun.target, house);
  camera.position.set(0, 200, 400);
  camera.lookAt(0, 0, 0);
  scene.updateMatrixWorld(true);
  const settings = {}, watch = createShadowWatch(scene, camera, sun);
  // (The first frame draws; the second, nothing moved, keeps.)
  watch.isStill(settings);
  return { scene, camera, sun, house, isStill: () => watch.isStill(settings) };
}

describe('the shadow watch', () => {
  it('keeps a plain sun\'s map while only the camera moves or shakes', () => {
    const w = world(false);
    expect(w.isStill()).toBe(true);
    w.camera.position.x += 3; w.camera.updateMatrixWorld();
    expect(w.isStill()).toBe(true);
    w.camera.zoom = 1.02; w.camera.updateProjectionMatrix();
    expect(w.isStill()).toBe(true);
  });

  it('draws a plain sun\'s map again when a caster or the sun moves', () => {
    const w = world(false);
    expect(w.isStill()).toBe(true);
    w.house.position.y -= 1; w.house.updateMatrixWorld();
    expect(w.isStill()).toBe(false);
    expect(w.isStill()).toBe(true);
    w.sun.position.x += 10;
    expect(w.isStill()).toBe(false);
  });

  it('draws cascades again when the camera moves (they follow it)', () => {
    const w = world(true);
    expect(w.isStill()).toBe(true);
    w.camera.position.x += 3; w.camera.updateMatrixWorld();
    expect(w.isStill()).toBe(false);
    expect(w.isStill()).toBe(true);
  });
});
