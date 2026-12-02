/**
 * The strike video game's village AAA kit, after Blender's export: the materials finished as the game draws them.
 * `village_aaa` and `village_aaa_burnt`: occlusion from the ORM's red (the same texture as metal-rough), alpha-tested at
 * 0.5, double-sided; the burnt one's base colour darkened to soot.
 *
 *     node post.mjs <kit.glb>      (rewritten in place)
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const file = process.argv[2];
const doc = await io.read(file);
for (const m of doc.getRoot().listMaterials()) {
  const mr = m.getMetallicRoughnessTexture();
  if (mr && !m.getOcclusionTexture()) m.setOcclusionTexture(mr);
  m.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
  if (m.getName().endsWith('_burnt')) m.setBaseColorFactor([0.2, 0.18, 0.16, 1]).setRoughnessFactor(1);
}
await io.write(file, doc);
console.log('post', file, doc.getRoot().listMaterials().map(m => m.getName()).join(', '));
