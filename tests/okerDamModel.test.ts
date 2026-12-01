/**
 * The Oker dam of 1985 (a video game landmark; assets/landmarks/oker-dam-1956, 3D Models): what Rendering places, one
 * mesh a structure, each with its place from the crest's middle, the crest's height and the wall's depth.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

const FILE = 'assets/landmarks/oker-dam-1956/oker.glb';
const NODES = ['wall', 'spillway', 'basin', 'winch_house'];

describe('the Oker dam of 1985', () => {
  it('has each structure as one mesh under 3,500 triangles, with its place from the crest\'s middle', async () => {
    const root = (await new NodeIO().read(FILE)).getRoot();
    const top = root.listNodes().find(n => n.getName() === 'okerdam')!;
    expect(top.listChildren().map(n => n.getName()).sort()).toEqual([...NODES].sort());
    for (const n of top.listChildren()) {
      const prims = n.getMesh()!.listPrimitives();
      expect(prims).toHaveLength(1);
      expect(prims[0]!.getIndices()!.getCount() / 3).toBeLessThan(3500);
      expect((n.getExtras() as { at: number[] }).at).toHaveLength(2);
    }
  });

  it('has its crest at 418.2 m NN on the Oker, the wall reaching the stilling basin at 353 m', async () => {
    const root = (await new NodeIO().read(FILE)).getRoot();
    const extras = root.listNodes().find(n => n.getName() === 'okerdam')!.getExtras() as { lat: number; lon: number; crestNN: number };
    expect(extras.crestNN).toBeCloseTo(418.2, 1);
    expect(extras.lat).toBeCloseTo(51.851, 2);
    expect(extras.lon).toBeCloseTo(10.458, 2);
    const wall = root.listNodes().find(n => n.getName() === 'wall')!;
    const min = wall.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!.getMin([]);
    expect(min[1]!).toBeLessThan(353 - 418.2);
  });
});
