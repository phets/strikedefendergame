/**
 * A dam-break flood as the rules read it (a video game's rules; the owner, 2026-12-02: "We are working on the dam
 * breaking and flooding animations. This means we will keep the DAM mission!"): from the flood's frames (Rendering's
 * solver, tools/flood/damBreak.py, packed/flood/flood.json and flood.bin: per frame each cell's depth, cm, then its
 * velocity), every cell the flood wets that was dry before the breach, with when the water first stands over `wet` m
 * there (s after the breach), the deepest it gets (cm) and when it falls back under `wet` after that (s; never: the
 * frames' end). Written as the area's flood-<name>.json, a few thousand cells, so the rules never read the frames'
 * 75 MB (src/rules/dam.ts). Pure arithmetic, the same every run:
 *
 *   npx vite-node tools/bake/floodRules.ts <area> <name> [packed flood folder, packed/flood]
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FloodCell, FloodFile } from '../../src/rules/dam';

/** The flood frames' header (packed/flood/flood.json: only what this step reads). */
interface FloodHead { box: { x0: number; y0: number }; cell: number; n: number; frameS: number; frames: number }

/** The flood file's format. */
export const FLOOD_VERSION = 'flood-rules-1';
/** The depth a cell counts as wet from, m (the rules' least: under it a vehicle drives on). */
export const WET_M = 0.3;

/** The wetted cells of `depth` (one Uint16Array of cm a frame, `n` x `n` cells), each frame `frameS` s apart. */
export function floodCells(depth: readonly Uint16Array[], n: number, frameS: number, wet = WET_M): FloodCell[] {
  const cells: FloodCell[] = [], cm = wet * 100;
  for (let k = 0; k < n * n; k++) {
    if (depth[0]![k]! > cm) continue;
    let first = -1, deepest = 0, peak = 0, dry = depth.length;
    for (let f = 0; f < depth.length; f++) {
      const d = depth[f]![k]!;
      if (d > cm && first < 0) first = f;
      if (d > deepest) { deepest = d; peak = f; }
    }
    if (first < 0) continue;
    for (let f = peak; f < depth.length; f++) if (depth[f]![k]! <= cm) { dry = f; break; }
    cells.push([Math.floor(k / n), k % n, first * frameS, deepest, dry * frameS]);
  }
  return cells;
}

// (Run by the baker; never under the tests, which import floodCells.)
if (!process.env.VITEST) {
  const [area, name, dir = 'packed/flood'] = process.argv.slice(2);
  if (!area || !name) throw new Error('floodRules: npx vite-node tools/bake/floodRules.ts <area> <name> [folder]');
  const head = JSON.parse(readFileSync(`${dir}/flood.json`, 'utf8')) as FloodHead, raw = readFileSync(`${dir}/flood.bin`), per = head.n * head.n * 4;
  if (raw.length !== head.frames * per) throw new Error(`floodRules: ${dir}/flood.bin is ${raw.length} bytes, not ${head.frames * per}`);
  const depth = Array.from({ length: head.frames }, (_, f) => new Uint16Array(raw.buffer.slice(raw.byteOffset + f * per, raw.byteOffset + f * per + head.n * head.n * 2)));
  const cells = floodCells(depth, head.n, head.frameS);
  const out: FloodFile = { version: FLOOD_VERSION, about: `the ${name} dam-break flood for the rules (tools/bake/floodRules.ts): wetted cells [row south to north, column, arrival s, deepest cm, dry again s]`, x0: head.box.x0, y0: head.box.y0, cell: head.cell, n: head.n, wet: WET_M, cells };
  writeFileSync(`areas/${area}/flood-${name}.json`, JSON.stringify(out));
  console.log(`floodRules: ${area} ${name}, ${cells.length} cells`);
}
