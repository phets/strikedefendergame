/**
 * Fewer draws (in the strike video game; C2 of the graphics plan): the renderer's scene walk passes over an instanced
 * mesh with no instances (src/render/core/rendererInternals.ts skipEmptyInstances), walks it again once it has some,
 * walks one with children as three does, and walks them all with the measures' switch off; the draw census
 * (src/render/core/drawCensus.ts) names a drawn object by the containers above it.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { setSkipEmpty, skipEmptyInstances } from '../../src/render/core/rendererInternals';
import { kindOf } from '../../src/render/core/drawCensus';

/** A stand-in renderer whose own scene walk notes what it is given (three r187's drawing pipeline's `project`, walking
 * children through `this.project` too). */
function walker() {
  const seen: THREE.Object3D[] = [];
  const drawingPipeline = {
    project(this: { project(o: THREE.Object3D): void }, object: THREE.Object3D) {
      seen.push(object);
      for (const child of object.children) this.project(child);
    },
  };
  skipEmptyInstances({ drawingPipeline } as unknown as THREE.Renderer);
  return { seen, walk: (o: THREE.Object3D) => (drawingPipeline as { project(o: THREE.Object3D): void }).project(o) };
}

/** An instanced mesh with room for 4, `n` of them used. */
function pool(n: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicNodeMaterial(), 4);
  mesh.count = n;
  return mesh;
}

describe('fewer draws', () => {
  afterEach(() => setSkipEmpty(true));

  it("wraps the walk three runs: its drawing pipeline's own `project`, recursing through `this.project`", () => {
    // (The r187 upgrade moved the walk out of the renderer's `_projectObject`, and the skip wrapped a method nothing
    // called: every empty pool drawn again in every pass. Moved again, this fails before the skip goes quiet.)
    const walk = THREE.StandardDrawingPipeline.prototype.project.toString();
    expect(walk).toMatch(/this\.project\(\s*children\[\s*i\s*\]/);
  });

  it('passes over an empty instanced mesh and walks it again once it has instances', () => {
    const { seen, walk } = walker(), scene = new THREE.Scene(), empty = pool(0), plain = new THREE.Mesh();
    scene.add(empty, plain);
    walk(scene);
    expect(seen).toEqual([scene, plain]);
    empty.count = 2;
    seen.length = 0;
    walk(scene);
    expect(seen).toEqual([scene, empty, plain]);
  });

  it('walks an empty instanced mesh with children, and every one with the switch off', () => {
    const { seen, walk } = walker(), scene = new THREE.Scene(), parent = pool(0), child = new THREE.Mesh(), empty = pool(0);
    parent.add(child);
    scene.add(parent, empty);
    walk(scene);
    expect(seen).toEqual([scene, parent, child]);
    setSkipEmpty(false);
    seen.length = 0;
    walk(scene);
    expect(seen).toEqual([scene, parent, child, empty]);
  });

  it('names a drawn object by the containers above it and its type', () => {
    const scene = new THREE.Scene(), a = new THREE.Group(), b = new THREE.Group(), mesh = new THREE.Mesh();
    a.name = 'collapses';
    scene.add(a); a.add(b); b.add(mesh);
    expect(kindOf(mesh)).toBe('collapses/Group/Mesh');
    expect(kindOf(mesh, 1)).toBe('collapses/Mesh');
  });
});
