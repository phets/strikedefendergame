/**
 * The shared instanced-quad layer (a video game; src/render/units/quadLayer.ts) builds the very mesh the explosions'
 * `layer` (booms.ts) and the flight effects' `quads` (flightFx.ts) built by hand before: the same quad, tint array,
 * count, draw order and settings, so nothing on screen changes.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createQuadLayer } from '../../src/render/units/quadLayer';

/** booms.ts's layer as it was, before quadLayer. */
function oldLayer(scene: THREE.Scene, max: number, mat: THREE.Material, flat: boolean, order: number) {
  const geo = new THREE.PlaneGeometry(1, 1);
  if (flat) geo.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4);
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.count = 1;
  mesh.renderOrder = order;
  scene.add(mesh);
  return { mesh, tint };
}

/** What a layer's mesh is made of, to compare two. */
function traitsOf(mesh: THREE.InstancedMesh) {
  const g = mesh.geometry, tint = g.getAttribute('aTint') as THREE.InstancedBufferAttribute;
  return {
    position: [...g.getAttribute('position').array], normal: [...g.getAttribute('normal').array], uv: [...g.getAttribute('uv').array],
    index: [...g.index!.array], tint: [tint.itemSize, tint.array.length, tint.usage], count: mesh.count, order: mesh.renderOrder,
    culled: mesh.frustumCulled, shadows: [mesh.castShadow, mesh.receiveShadow], instances: mesh.instanceMatrix.count, inScene: !!mesh.parent,
  };
}

describe('quadLayer', () => {
  it('builds what booms.ts built, flat and upright', () => {
    const mat = new THREE.MeshBasicNodeMaterial();
    for (const flat of [false, true]) {
      const was = oldLayer(new THREE.Scene(), 300, mat, flat, 7), now = createQuadLayer(new THREE.Scene(), 300, mat, { isFlat: flat, count: 1, order: 7 });
      expect(traitsOf(now.mesh)).toEqual(traitsOf(was.mesh));
      expect(now.tint).toBe(now.attr.array);
    }
  });

  it('builds what flightFx.ts built (upright, none drawn, no shadows)', () => {
    const now = createQuadLayer(new THREE.Scene(), 64, new THREE.MeshBasicNodeMaterial(), { count: 0, order: 6 });
    expect(now.mesh.count).toBe(0);
    expect([now.mesh.castShadow, now.mesh.receiveShadow]).toEqual([false, false]);
    expect(now.tint.length).toBe(64 * 4);
  });
});
