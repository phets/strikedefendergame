/**
 * The chapter screen's transport case (a video game prop; assets/props/zarges, 3D Models): the nodes the game moves
 * and dresses, by name, with their pivots where the parts turn, at the case's real size.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO, type Node } from '@gltf-transform/core';

/** The case's file, read once. */
const doc = new NodeIO().read('assets/props/zarges/zarges.glb');
/** A node of the case by name. */
async function node(name: string): Promise<Node> {
  const found = (await doc).getRoot().listNodes().find(n => n.getName() === name);
  if (!found) throw new Error(`no node ${name}`);
  return found;
}
/** A node's mesh's bounds in its parent's frame (its translation added), metres. */
/** A point, metres. */
type Vec3 = [number, number, number];
async function bounds(name: string): Promise<{ min: Vec3; max: Vec3 }> {
  const n = await node(name), t = n.getTranslation(), min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of n.getMesh()!.listPrimitives()) {
    const pos = p.getAttribute('POSITION')!, lo = pos.getMin([]), hi = pos.getMax([]);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, lo[k]! + t[k]!); max[k] = Math.max(max[k]!, hi[k]! + t[k]!); }
  }
  return { min, max };
}

describe('the transport case', () => {
  it('has every part the game moves or dresses, under its root', async () => {
    const names = (await doc).getRoot().listNodes().map(n => n.getName());
    for (const name of ['zarges', 'base', 'lid', 'latch_1', 'latch_2', 'latch_3', 'handle_l', 'handle_r', 'runner_1', 'runner_2',
      'base_inner_floor', 'lid_inner_floor', 'lid_stencil_area']) expect(names).toContain(name);
    expect((await node('lid')).getParentNode()?.getName()).toBe('zarges');
    for (const name of ['runner_1', 'runner_2', 'lid_inner_floor', 'lid_stencil_area']) expect((await node(name)).getParentNode()?.getName()).toBe('lid');
  });

  it('is a real case\'s size, the base\'s floor at y = 0', async () => {
    const base = await bounds('base');
    expect(base.min[1]).toBeCloseTo(0.004, 3);
    expect(base.max[0] - base.min[0]).toBeGreaterThan(0.79);
    expect(base.max[0] - base.min[0]).toBeLessThan(0.81);
    expect(base.max[2] - base.min[2]).toBeGreaterThan(0.59);
    expect(base.max[2] - base.min[2]).toBeLessThan(0.61);
  });

  it('hinges the lid on its back edge, latches to the front (+Z), handles on the ends', async () => {
    const lid = (await node('lid')).getTranslation();
    expect(lid[1]).toBeCloseTo(0.3, 3);                         // the rim's top
    expect(lid[2]).toBeLessThan(-0.3);                          // behind the back wall
    for (const k of [1, 2, 3]) expect((await node(`latch_${k}`)).getTranslation()[2]).toBeGreaterThan(0.3);
    expect((await node('handle_l')).getTranslation()[0]).toBeLessThan(-0.4);
    expect((await node('handle_r')).getTranslation()[0]).toBeGreaterThan(0.4);
  });

  it('keeps the inner floors and the stencil\'s patch flat', async () => {
    for (const name of ['base_inner_floor', 'lid_inner_floor', 'lid_stencil_area']) {
      const b = await bounds(name);
      expect(b.max[1] - b.min[1]).toBeLessThan(1e-4);
    }
  });

  it('stays under 40,000 triangles', async () => {
    let tris = 0;
    for (const m of (await doc).getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices()!.getCount() / 3;
    expect(tris).toBeLessThan(40000);
  });
});
