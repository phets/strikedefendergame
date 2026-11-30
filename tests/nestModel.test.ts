/**
 * The nest team's model (a video game asset; assets/props/nest, 3D Models): what Rendering drives in it, one skinned
 * mesh (one draw), the three soldiers' root bones and the three clips by name and length.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';

const file = 'assets/props/nest/nest.glb';

describe('the nest team\'s model', () => {
  it('is one skinned mesh under 2,000 triangles, each soldier placed by his own root', async () => {
    const doc = await new NodeIO().read(file), root = doc.getRoot();
    const meshes = root.listMeshes();
    expect(meshes.map(m => m.getName())).toEqual(['nest_team']);
    const prim = meshes[0]!.listPrimitives()[0]!;
    expect(prim.getAttribute('JOINTS_0')).toBeTruthy();
    expect(prim.getIndices()!.getCount() / 3).toBeLessThan(2000);
    const names = root.listNodes().map(n => n.getName());
    for (const who of ['gunner', 'loader', 'rifle']) expect(names).toContain(`${who}_root`);
  });

  it('has the run, kneel and aim clips, at their lengths', async () => {
    const doc = await new NodeIO().read(file);
    const length = (name: string) => {
      const a = doc.getRoot().listAnimations().find(x => x.getName() === name)!;
      return Math.max(...a.listSamplers().map(s => s.getInput()!.getMax([])[0]! - s.getInput()!.getMin([])[0]!));
    };
    expect(length('run')).toBeCloseTo(0.625, 1);
    expect(length('kneel')).toBeCloseTo(0.8, 1);
    expect(length('aim')).toBeCloseTo(2, 1);
  });
});
