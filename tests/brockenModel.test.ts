/**
 * The Brocken summit of 1985 (a video game landmark; assets/landmarks/brocken-1985, 3D Models): what Rendering places,
 * one mesh a structure, each with its place on the summit, the wall's element and its course.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

const NODES = ['newtower', 'oldtower', 'moschee', 'gru', 'hvamast', 'weather', 'station', 'post', 'wolkenhaeuschen', 'wall_element', 'gate'];

describe('the Brocken summit of 1985', () => {
  it('has each structure as one mesh under 3,000 triangles, with its place on the summit', async () => {
    const root = (await new NodeIO().read('assets/landmarks/brocken-1985/brocken.glb')).getRoot();
    const top = root.listNodes().find(n => n.getName() === 'brocken')!;
    const names = top.listChildren().map(n => n.getName());
    expect(names.sort()).toEqual([...NODES].sort());
    for (const n of top.listChildren()) {
      const prims = n.getMesh()!.listPrimitives();
      expect(prims).toHaveLength(1);
      expect(prims[0]!.getIndices()!.getCount() / 3).toBeLessThan(3000);
      expect((n.getExtras() as { at: number[] }).at).toHaveLength(2);
    }
  });

  it('carries the new tower to 123 m and the wall\'s course round the summit', async () => {
    const root = (await new NodeIO().read('assets/landmarks/brocken-1985/brocken.glb')).getRoot();
    const tower = root.listNodes().find(n => n.getName() === 'newtower')!;
    const max = tower.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!.getMax([]);
    expect(max[1]).toBeCloseTo(123, 0);
    const course = (root.listNodes().find(n => n.getName() === 'brocken')!.getExtras() as { wallCourse: number[][] }).wallCourse;
    expect(course.length).toBeGreaterThan(20);
  });
});
