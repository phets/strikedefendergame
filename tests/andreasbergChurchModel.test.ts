/**
 * The Martini-Kirche of Sankt Andreasberg and its bell tower (a video game landmark; assets/landmarks/andreasberg-church,
 * 3D Models): what Rendering places, one mesh a structure, each with its place and the OSM building it is.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

describe('the Martini-Kirche of Sankt Andreasberg', () => {
  it('has the church and the bell tower, each one mesh with its place and its OSM building', async () => {
    const root = (await new NodeIO().read('assets/landmarks/andreasberg-church/church.glb')).getRoot();
    const top = root.listNodes().find(n => n.getName() === 'martinikirche')!;
    expect(top.listChildren().map(n => n.getName()).sort()).toEqual(['bell_tower', 'church']);
    for (const n of top.listChildren()) {
      expect(n.getMesh()!.listPrimitives()).toHaveLength(1);
      const e = n.getExtras() as { at: number[]; osm: number };
      expect(e.at).toHaveLength(2);
      expect(e.osm).toBeGreaterThan(0);
    }
    const church = root.listNodes().find(n => n.getName() === 'church')!;
    const max = church.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!.getMax([]);
    expect(max[1]).toBeGreaterThan(15);
  });
});
