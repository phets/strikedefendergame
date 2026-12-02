/**
 * A staged collapse's one clip cut into its stages (the strike video game; tools/collapse.py with STAGED=1): `damaged`
 * (0 to S1), `burning` (S1 to S2) and `collapse` (S2 to the end), each starting at time 0 in the pose the one before
 * ends in (its keys shifted, a key made at each cut by the line between its neighbours), so a stage plays on from
 * where the last left the building. Run after tools/merge_anim.mjs (and tools/far_lod.mjs, which reads one clip).
 *
 *     node split_stages.mjs <staged .glb> [more ...]          (S1 = 2, S2 = 5 s; STAGES="2,5" to change them)
 *
 * Rewrites each file in place.
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const [S1, S2] = (process.env.STAGES ?? '2,5').split(',').map(Number);

/** Sampler `s`'s value at time t (linear; quaternions normalised). */
function at(s, t) {
  const ts = s.getInput().getArray(), vs = s.getOutput().getArray(), n = s.getOutput().getElementSize();
  if (t <= ts[0]) return Array.from(vs.slice(0, n));
  if (t >= ts[ts.length - 1]) return Array.from(vs.slice((ts.length - 1) * n));
  let i = 0;
  while (ts[i + 1] < t) i++;
  const u = (t - ts[i]) / (ts[i + 1] - ts[i]);
  const a = Array.from(vs.slice(i * n, i * n + n)), b = Array.from(vs.slice((i + 1) * n, (i + 1) * n + n));
  if (n === 4 && a.reduce((d, x, k) => d + x * b[k], 0) < 0) b.forEach((x, k) => { b[k] = -x; });
  const r = a.map((x, k) => x + (b[k] - x) * u);
  if (n === 4) { const l = Math.hypot(...r); return r.map(x => x / l); }
  return r;
}

for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot(), whole = root.listAnimations()[0];
  const end = Math.max(...whole.listSamplers().map(s => s.getInput().getArray().at(-1)));
  for (const [name, t0, t1] of [['damaged', 0, S1], ['burning', S1, S2], ['collapse', S2, end]]) {
    const clip = doc.createAnimation(name);
    for (const c of whole.listChannels()) {
      const s = c.getSampler(), ts = Array.from(s.getInput().getArray()), n = s.getOutput().getElementSize();
      const keep = [t0, ...ts.filter(t => t > t0 + 1e-4 && t < t1 - 1e-4), t1];
      const vals = keep.flatMap(t => at(s, t));
      const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(keep.map(t => t - t0))).setBuffer(s.getInput().getBuffer());
      const output = doc.createAccessor().setType(n === 4 ? 'VEC4' : 'VEC3').setArray(new Float32Array(vals)).setBuffer(s.getOutput().getBuffer());
      const ns = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
      clip.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(c.getTargetNode()).setTargetPath(c.getTargetPath()).setSampler(ns));
    }
  }
  whole.dispose();
  for (const x of root.listExtensionsUsed()) if (x.extensionName === 'EXT_meshopt_compression') x.dispose();
  await doc.transform(prune({ keepAttributes: true }));
  await io.write(file, doc);
  console.log(file, root.listAnimations().map(a => `${a.getName()} ${a.listSamplers()[0]?.getInput().getArray().at(-1)?.toFixed(2)} s`).join(', '));
}
