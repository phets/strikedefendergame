/**
 * C3, the CPU cut (a video game; 2026-12-07): the measures' switch (src/render/core/cpuCut.ts) and the shelf's still
 * pieces merged (src/ui/shelf/stillMerge.ts): the same things drawn, fewer objects, and the switch putting them back as
 * they were.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { followCpuCut, holdShelfDrawing, isCpuCut, isShelfDrawnAlways, setCpuCut } from '../../src/render/core/cpuCut';
import { mergeStill, stillMeshesOf } from '../../src/ui/shelf/stillMerge';

afterEach(() => setCpuCut(true));

describe('the CPU cut', () => {
  it('is on in play, and tells its followers at once and at every change', () => {
    expect(isCpuCut()).toBe(true);
    const seen: boolean[] = [];
    followCpuCut(on => seen.push(on));
    setCpuCut(false);
    setCpuCut(true);
    expect(seen).toEqual([true, false, true]);
  });

  it('holds the shelf drawing every frame only while the measures ask', () => {
    expect(isShelfDrawnAlways()).toBe(false);
    holdShelfDrawing(true);
    expect(isShelfDrawnAlways()).toBe(true);
    holdShelfDrawing(false);
    expect(isShelfDrawnAlways()).toBe(false);
  });

  it('merges still pieces one mesh a material, the originals taken out and put back by the switch', () => {
    const scene = new THREE.Scene(), wood = new THREE.MeshStandardMaterial(), brass = new THREE.MeshStandardMaterial(), geometry = new THREE.BoxGeometry(1, 1, 1);
    const bay = new THREE.Group();
    bay.position.x = 5;
    scene.add(bay);
    const rails = [0, 1, 2].map(k => { const m = new THREE.Mesh(geometry, wood); m.position.z = k; bay.add(m); return m; });
    const lone = new THREE.Mesh(geometry, brass);
    bay.add(lone);
    mergeStill(scene, [...rails, lone]);
    const merged = scene.children.filter(o => o.name === 'still merged') as THREE.Mesh[];
    expect(merged).toHaveLength(1);
    expect(merged[0]!.material).toBe(wood);
    expect(merged[0]!.geometry.attributes.position!.count).toBe(geometry.attributes.position!.count * 3);
    // (In the scene's frame: the bay's place in the merged geometry.)
    merged[0]!.geometry.computeBoundingBox();
    expect(merged[0]!.geometry.boundingBox!.min.x).toBeCloseTo(4.5, 6);
    expect(rails.every(m => m.parent === null)).toBe(true);
    // (A material with one piece stays as it is.)
    expect(lone.parent).toBe(bay);
    setCpuCut(false);
    expect(rails.every(m => m.parent === bay)).toBe(true);
    expect(merged[0]!.parent).toBe(null);
  });

  it('finds the still meshes of a model: shown leaves, none under a moving part, none with a point hung under them', () => {
    const root = new THREE.Group(), material = new THREE.MeshStandardMaterial(), geometry = new THREE.BoxGeometry(1, 1, 1);
    const hull = new THREE.Mesh(geometry, material), fin = new THREE.Mesh(geometry, material), prop = new THREE.Mesh(geometry, material);
    const blade = new THREE.Mesh(geometry, material), hidden = new THREE.Mesh(geometry, material), smokeHolder = new THREE.Mesh(geometry, material);
    hidden.visible = false;
    smokeHolder.add(new THREE.Object3D());
    prop.add(blade);
    hull.add(fin);
    root.add(hull, prop, hidden, smokeHolder);
    // (The hull has the fin under it: not a leaf, so it stays; the fin is.)
    expect(stillMeshesOf(root, [prop])).toEqual([fin]);
  });

  it('merges pieces whose attributes are quantized and indexed, and keeps apart those whose attributes differ', () => {
    const scene = new THREE.Scene(), material = new THREE.MeshStandardMaterial();
    // (A file's quantized positions: 16-bit integers read as -1 to 1.)
    const quantized = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Int16Array([0, 0, 0, 32767, 0, 0, 0, 32767, 0]), 3, true));
      g.setIndex([0, 1, 2]);
      return g;
    };
    const a = new THREE.Mesh(quantized(), material), b = new THREE.Mesh(quantized(), material);
    b.position.y = 2;
    const withUv = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material), alsoUv = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    withUv.geometry.deleteAttribute('uv');
    scene.add(a, b, withUv, alsoUv);
    mergeStill(scene, [a, b, withUv, alsoUv]);
    const merged = scene.children.filter(o => o.name === 'still merged') as THREE.Mesh[];
    expect(merged).toHaveLength(1);
    const position = merged[0]!.geometry.attributes.position!;
    expect(position.count).toBe(6);
    expect(position.getX(1)).toBeCloseTo(1, 4);
    expect(position.getY(5)).toBeCloseTo(3, 4);
    // (The boxes, one with a uv and one without, stay as they were.)
    expect(withUv.parent).toBe(scene);
    expect(alsoUv.parent).toBe(scene);
  });
});

