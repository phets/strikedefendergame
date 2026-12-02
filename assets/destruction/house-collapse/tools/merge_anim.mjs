/**
 * The building-collapse prototype's export, finished (the strike video game; a prototype, not a game asset): every
 * animation gathered into ONE, `collapse` (Blender's exporter can write one per piece), and the keys a straight line
 * between their neighbours already gives dropped (gltf-transform's resample). The uvs are kept: no texture uses them in
 * the file, so a plain prune would drop them.
 *
 *     node assets/destruction/house-collapse/tools/merge_anim.mjs <collapse_x.glb> [more ...]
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
  const one = doc.createAnimation(process.env.CLIP ?? 'collapse');     // (CLIP=breach: the dam's)
  for (const a of all) {
    for (const s of a.listSamplers()) one.addSampler(s);
    for (const c of a.listChannels()) one.addChannel(c);
    a.dispose();
  }
  for (const c of one.listChannels()) {                              // the scale channels: always 1, dropped
    if (c.getTargetPath() === 'scale') { c.getSampler()?.dispose(); c.dispose(); }
  }
  // the keys a line between their neighbours gives within TOLERANCE dropped (2e-3: about 2 cm and 0.2 degrees on a
  // house's pieces); the uvs kept, as no texture uses them here
  await doc.transform(resample({ tolerance: Number(process.env.TOLERANCE ?? 2e-3) }), prune({ keepAttributes: true }));
  await io.write(file, doc);
  const keys = one.listSamplers().reduce((n, s) => n + s.getInput().getCount(), 0);
  console.log(file, 'animations', root.listAnimations().length, 'channels', one.listChannels().length, 'keys', keys, 'bytes', statSync(file).size);
}
