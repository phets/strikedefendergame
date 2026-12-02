/**
 * A staged fall's fire points (the strike video game; Rendering's flames and the smoke's foot at the burning stage):
 * empties `fire_0` (the wall blown in at the hit), `fire_1` (the corner or gable that crumbles, at the upper floor) and
 * `fire_2` (the hole in the roof over the hit), in the rest frame (glTF: x along the ridge, +Y up, the front, `f`,
 * toward +Z), added under the file's root. Its building's measures are read from `house.glb` beside it.
 *
 *     node add_fires.mjs <archetype dir>        (its staged_<side>.glb and staged_<side>_far.glb rewritten, uncompressed:
 *                                                meshopt them after)
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

for (const dir of process.argv.slice(2)) {
  // the house's corners on the ground and its height (its own vertices: an L's corners are real ones)
  const house = await io.read(join(dir, 'house.glb'));
  const pts = [];
  for (const n of house.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    const W = n.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION');
      for (let i = 0; i < a.getCount(); i++) {
        const [x, y, z] = a.getElement(i, []);
        pts.push([W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]]);
      }
    }
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), zs = pts.map(p => p[2]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), top = Math.max(...ys);
  const nearest = (x, z) => pts.filter(p => p[1] < 0.5).reduce((b, p) => (Math.hypot(p[0] - x, p[2] - z) < Math.hypot(b[0] - x, b[2] - z) ? p : b));
  const upper = Math.min(top - 1.0, Math.max(3.5, top * 0.55));
  for (const side of ['f', 'b', 'l', 'r']) {
    // (the bake's sides in glTF: f the front, +Z; b -Z; l the -X gable; r the +X gable; corners as tools/collapse.py's)
    const hit = { f: [(x0 + x1) / 2, 2.0, z1], b: [(x0 + x1) / 2, 2.0, z0], l: [x0, 2.0, (z0 + z1) / 2], r: [x1, 2.0, (z0 + z1) / 2] }[side];
    const cn = { f: nearest(x1, z1), b: nearest(x0, z0), l: [x0, 0, (z0 + z1) / 2], r: [x1, 0, (z0 + z1) / 2] }[side];
    const roof = side === 'f' || side === 'b' ? [hit[0], top - 1.5, (hit[2] + (z0 + z1) / 2) / 2] : [hit[0] + (side === 'l' ? 1.5 : -1.5), top - 1.5, hit[2]];
    for (const far of ['', '_far']) {
      const file = join(dir, `staged_${side}${far}.glb`);
      if (!existsSync(file)) continue;
      const doc = await io.read(file), root = doc.getRoot().getDefaultScene().listChildren()[0];
      for (const n of root.listChildren()) if (n.getName().startsWith('fire_')) n.dispose();
      [hit, [cn[0], upper, cn[2]], roof].forEach((p, k) => root.addChild(doc.createNode(`fire_${k}`).setTranslation(p.map(v => +v.toFixed(2))).setExtras({ attach: 'fire', stage: k === 1 ? 'burning' : 'damaged' })));
      for (const x of doc.getRoot().listExtensionsUsed()) if (x.extensionName === 'EXT_meshopt_compression') x.dispose();
      await io.write(file, doc);
      console.log(file, 'fire', [hit, [cn[0], upper, cn[2]], roof].map(p => p.map(v => v.toFixed(1)).join(',')).join(' | '));
    }
  }
}
