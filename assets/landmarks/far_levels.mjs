/**
 * A landmark model's far levels (the strike video game's LOD plan) hung in the model: each `<structure>_far` mesh of
 * far_levels.py's file becomes a child node `<structure>_far` (extras `{ of, lod: 2 }`) of its structure, in its frame,
 * so it moves with the structure wherever the loader places it; the loaders hide it until the renderer switches
 * levels. The model's other nodes, meshes and textures are left as they are (the far meshes' own materials are
 * swapped for their structures' own, so the paint is one). Earlier `_far` children are replaced.
 *
 *   node assets/landmarks/far_levels.mjs <model.glb> <far.glb> <out model.glb>
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';

const [modelPath, farPath, outPath] = process.argv.slice(2);
if (!modelPath || !farPath || !outPath) throw new Error('far_levels: node far_levels.mjs <model.glb> <far.glb> <out.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(modelPath), root = doc.getRoot();
for (const n of root.listNodes()) if (n.getName().endsWith('_far')) { n.getMesh()?.dispose(); n.dispose(); }
const had = new Set(root.listNodes()), scenes = new Set(root.listScenes());
mergeDocuments(doc, await io.read(farPath));
const byName = new Map([...had].map(n => [n.getName(), n]));
const added = [];
for (const n of root.listNodes()) {
  if (had.has(n) || !n.getMesh() || !n.getName().endsWith('_far')) continue;
  const of = n.getName().slice(0, -4), near = byName.get(of);
  if (!near?.getMesh()) throw new Error(`far_levels: no structure ${of} for ${n.getName()}`);
  // The near level's materials, primitive by primitive in order (the decimated copy kept their order).
  const mats = near.getMesh().listPrimitives().map(p => p.getMaterial());
  n.getMesh().listPrimitives().forEach((p, k) => p.setMaterial(mats[Math.min(k, mats.length - 1)]));
  for (const parent of n.listParents()) if (parent.propertyType === 'Node' || parent.propertyType === 'Scene') parent.removeChild(n);
  n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]).setExtras({ of, lod: 2 });
  near.addChild(n);
  added.push(n.getName());
}
for (const s of root.listScenes()) if (!scenes.has(s)) s.dispose();
await doc.transform(prune(), unpartition());
await io.write(outPath, doc);
console.log(outPath, 'far levels:', added.join(', '));
