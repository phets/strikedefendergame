/**
 * The building-collapse prototype's export, finished (the strike video game; a prototype, not a game asset): Blender's
 * glTF exporter writes one animation per chunk; this gathers every chunk's channels into ONE animation, `collapse`,
 * and drops the keys a straight line between their neighbours already gives (gltf-transform's resample).
 *
 *     node assets/proto/house-collapse/tools/merge_anim.mjs <collapse_x.glb> [more ...]
 *
 * Rewrites each file in place and prints its animations, channels, keys and bytes.
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { resample, prune } from '@gltf-transform/functions';
import { statSync } from 'node:fs';

const io = new NodeIO();
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot(), all = root.listAnimations();
  const one = doc.createAnimation('collapse');
  for (const a of all) {
    for (const s of a.listSamplers()) one.addSampler(s);
    for (const c of a.listChannels()) one.addChannel(c);
    a.dispose();
  }
  await doc.transform(resample({ tolerance: 1e-4 }), prune());
  await io.write(file, doc);
  const keys = one.listSamplers().reduce((n, s) => n + s.getInput().getCount(), 0);
  console.log(file, 'animations', root.listAnimations().length, 'channels', one.listChannels().length, 'keys', keys, 'bytes', statSync(file).size);
}
