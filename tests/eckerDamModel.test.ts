/**
 * The Ecker dam of 1985 (a video game landmark; assets/landmarks/ecker-dam-1985, 3D Models): what Rendering places, one
 * mesh a structure, each with its place from the crest's middle, the crest's real length and line.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

const FILE = 'assets/landmarks/ecker-dam-1985/ecker.glb';
const NODES = ['wall', 'valve_house', 'basin', 'foot_house', 'waterworks', 'border', 'gdr_fence'];

describe('the Ecker dam of 1985', () => {
  it('has each structure as one mesh under 3,500 triangles, with its place from the crest\'s middle', async () => {
    const root = (await new NodeIO().read(FILE)).getRoot();
    const top = root.listNodes().find(n => n.getName() === 'eckerdam')!;
    expect(top.listChildren().map(n => n.getName()).sort()).toEqual([...NODES].sort());
    for (const n of top.listChildren()) {
      const prims = n.getMesh()!.listPrimitives();
      expect(prims).toHaveLength(1);
      expect(prims[0]!.getIndices()!.getCount() / 3).toBeLessThan(3500);
      expect((n.getExtras() as { at: number[] }).at).toHaveLength(2);
    }
  });

  it('runs the crest 235 m at 41 degrees, at 559 m NN, with the wall about 55 m high over the valley', async () => {
    const root = (await new NodeIO().read(FILE)).getRoot();
    const top = root.listNodes().find(n => n.getName() === 'eckerdam')!;
    const extras = top.getExtras() as { bearing: number; crestNN: number };
    expect(extras.bearing).toBeCloseTo(41, 0);
    expect(extras.crestNN).toBe(559);
    const wall = root.listNodes().find(n => n.getName() === 'wall')!;
    const pos = wall.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!;
    const min = pos.getMin([]); const max = pos.getMax([]);
    expect(Math.hypot(max[0]! - min[0]!, max[2]! - min[2]!)).toBeGreaterThan(235);
    expect(min[1]!).toBeLessThan(-54);
  });
});
