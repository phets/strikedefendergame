/**
 * @module
 * A fallen building played (collapse.ts): its pieces posed at their time into the fall, its burst and heap with them,
 * and the dust it raises.
 */

import type { LoosePuff } from '../units/smokeTypes';
import { HEAP, rise } from './collapseHeap';
import { pose } from './boneClip';
import { sineHash } from '../hash';
import { OFF, type Down, type Piece } from './collapseShared';

/** The dust: when it starts after the fall begins, s; how long it hangs, s; a building's puffs at most, all buildings' at most and a piece's at least; their size (m) from and
 * to; how fast it rises (m/s); its drift with the wind (m/s, x and y); its colour (linear) and density. */
export const DUST = { after: 0.6, s: 10, most: 36, all: 72, least: 6, from: 5, to: 22, rise: 0.9, drift: [0.9, 0.45], colour: [0.5, 0.47, 0.42], density: 0.75 } as const;

/** `down` drawn `t` s into its fall (before it, standing whole): its pieces posed (only while the pose changes) and its
 * dust added to `dust`. */
export function playDown(down: Down, t: number, dust: LoosePuff[], share: number = DUST.most): void {
  const at = Math.max(0, t);
  for (const p of down.pieces) {
    const shown = Math.min(Math.max(0, t - p.delay), p.duration);
    if (shown === p.shown || p.isSettled) continue;
    p.shown = shown;
    pose(p.clip, OFF.has('anim') ? 0 : shown);
  }
  if (down.burst && at !== down.shown) down.burst.at(t);
  if (down.heap && at !== down.shown) {
    rise(down.heap.mound, down.heap.height, t);
    // (Its kit pieces and stubs heaped on it as it finishes rising, in the dust.)
    if (!down.heap.isHeaped && t >= HEAP.rise * HEAP.piecesAt) { down.heap.pool?.add(down.heap.pieces); down.heap.isHeaped = true; }
  }
  down.shown = at;
  // (A building's dust shared among its pieces, at most DUST.most puffs: four barn pieces' 72 puffs, close to the camera,
  // made frames of 16 to 23 ms at their thickest.)
  const each = Math.max(DUST.least, Math.floor(share / Math.max(1, down.pieces.length)));
  if (!OFF.has('dust')) for (const p of down.pieces) dustOf(p, t - p.delay - DUST.after, dust, each);
}

/** The dust of piece `p`, `a` s after it starts: `puffs` puffs from the heap, rising slowly, drifting, spreading and thinning
 * over DUST.s. */
function dustOf(p: Piece, a: number, dust: LoosePuff[], puffs: number): void {
  if (a < 0 || a > DUST.s) return;
  const f = a / DUST.s, spread = 0.6 + 0.8 * Math.sqrt(f), size = DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), density = DUST.density * (1 - f) ** 0.7;
  for (let k = 0; k < puffs; k++) {
    const u = sineHash(k, p.x), w = sineHash(k + 101, p.y), turn = u * Math.PI * 2, reach = p.r * (0.3 + 1.4 * w) * spread;
    dust.push({ x: p.x + Math.cos(turn) * reach + DUST.drift[0] * a, y: p.y + Math.sin(turn) * reach + DUST.drift[1] * a, z: p.z + 1 + DUST.rise * a * (0.4 + w), size, f, colour: DUST.colour, density, seed: (u + w) % 1 });
  }
}
