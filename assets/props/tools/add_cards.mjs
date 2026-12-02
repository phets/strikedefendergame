/**
 * A prop kit's cards (the strike video game's far level, cards.py) added to the kit itself: the card nodes of
 * `cards.glb` and their atlas material merged into `<kit>_kit.glb`'s scene, the kit's own nodes, meshes and textures left
 * as they were (no Blender round trip through the whole kit).
 *
 *   node assets/props/tools/add_cards.mjs <kit>_kit.glb <cards.glb> <out kit.glb>
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, unpartition } from '@gltf-transform/functions';

const [kitPath, cardsPath, outPath] = process.argv.slice(2);
if (!kitPath || !cardsPath || !outPath) throw new Error('add_cards: node add_cards.mjs <kit.glb> <cards.glb> <out.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const kit = await io.read(kitPath), cards = await io.read(cardsPath);
const root = kit.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0];
const had = new Set(root.listScenes());
mergeDocuments(kit, cards);
for (const s of root.listScenes()) {
  if (had.has(s)) continue;
  for (const n of s.listChildren()) { s.removeChild(n); scene.addChild(n); }
  s.dispose();
}
await kit.transform(unpartition());
const names = scene.listChildren().map(n => n.getName());
const missing = names.filter(n => !n.endsWith('_card') && !n.endsWith('_lod1') && !names.includes(`${n}_card`));
if (missing.length) throw new Error(`add_cards: no card for ${missing.join(', ')}`);
await io.write(outPath, kit);
console.log(outPath, names.length, 'nodes,', names.filter(n => n.endsWith('_card')).length, 'cards');
