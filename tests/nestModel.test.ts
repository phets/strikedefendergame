/**
 * The nest's kit (a video game asset; assets/props/nest, 3D Models): what Rendering draws, one mesh (one draw), no
 * people, no animation, the launcher aimed out along +Z.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

describe('the nest\'s kit', () => {
  it('is one static mesh under 1,000 triangles, set on the roof and aimed out along +Z', async () => {
    const root = (await new NodeIO().read('assets/props/nest/nest.glb')).getRoot();
    const meshes = root.listMeshes();
    expect(meshes.map(m => m.getName())).toEqual(['nest_kit']);
    expect(root.listAnimations()).toHaveLength(0);
    expect(root.listSkins()).toHaveLength(0);
    const prim = meshes[0]!.listPrimitives()[0]!;
    expect(prim.getIndices()!.getCount() / 3).toBeLessThan(1000);
    const pos = prim.getAttribute('POSITION')!;
    const min = pos.getMin([]), max = pos.getMax([]);
    expect(min[1]).toBeGreaterThan(-0.01);                      // nothing under the roof
    expect(max[2]).toBeGreaterThan(1.0);                        // the launcher's muzzle out along +Z
  });
});
