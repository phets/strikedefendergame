/**
 * In the strike video game: the baked patches' woods with their stands' borders blended (trees.ts, blendStands; the
 * owner, 2026-12-04), without baking them again from the old game's dump: each tree inside a wood (its spot's forest share
 * in weights.bin over half, its scale an inner tree's, at least 0.9: a wood's edge stays as it was) keeps its place, size and turn; only a spruce or a beech near a stand's border may trade
 * places with the other. The bake now does the same as it places them.
 *
 *   node tools/bake/blendStands.ts <patch folder>...
 *
 * @module
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { blendStands } from './trees.ts';

/** The forest's channel in the first weights layer (patch.ts MATERIALS: meadow, field, forest, ...). */
const FOREST = 2;

/** Blends one patch folder's trees.bin in place; returns how many trees changed. */
function blendPatch(dir: string): { trees: number; changed: number } {
  const meta = JSON.parse(readFileSync(`${dir}/patch.json`, 'utf8')) as { box: { x0: number; y0: number }; weights: { step: number; n: number } };
  const weights = readFileSync(`${dir}/weights.bin`), bin = readFileSync(`${dir}/trees.bin`);
  const trees = new Float32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const { step, n } = meta.weights, { x0, y0 } = meta.box;
  let changed = 0;
  for (let k = 0; k < trees.length; k += 6) {
    const x = trees[k]!, y = trees[k + 1]!, variant = trees[k + 5]!;
    const i = Math.round((x - x0) / step), j = Math.round((y - y0) / step);
    if (i < 0 || j < 0 || i >= n || j >= n || weights[(j * n + i) * 4 + FOREST]! < 128 || trees[k + 3]! < 0.9) continue;
    const next = blendStands(x, y, variant);
    if (next !== variant) { trees[k + 5] = next; changed++; }
  }
  writeFileSync(`${dir}/trees.bin`, Buffer.from(trees.buffer));
  return { trees: trees.length / 6, changed };
}

for (const dir of process.argv.slice(2)) console.log(dir, blendPatch(dir));
