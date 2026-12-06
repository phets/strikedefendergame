/**
 * A fallen building's dust (a video game; src/render/destruction/collapsePlay.ts, out of collapse.ts in code review
 * R10): the puffs playDown raises are the very puffs collapse.ts's dustOf raised before the split, worked out here
 * with its formula, for pieces settled (so no clip is posed) at several times into the fall.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { DUST, playDown } from '../../src/render/destruction/collapsePlay';
import type { Down, Piece } from '../../src/render/destruction/collapseShared';
import type { LoosePuff } from '../../src/render/units/smokeTypes';
import { sineHash } from '../../src/render/hash';

/** collapse.ts's dustOf as it was. */
function oldDust(p: Piece, a: number, dust: LoosePuff[], puffs: number): void {
  if (a < 0 || a > DUST.s) return;
  const f = a / DUST.s, spread = 0.6 + 0.8 * Math.sqrt(f), size = DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), density = DUST.density * (1 - f) ** 0.7;
  for (let k = 0; k < puffs; k++) {
    const u = sineHash(k, p.x), w = sineHash(k + 101, p.y), turn = u * Math.PI * 2, reach = p.r * (0.3 + 1.4 * w) * spread;
    dust.push({ x: p.x + Math.cos(turn) * reach + DUST.drift[0] * a, y: p.y + Math.sin(turn) * reach + DUST.drift[1] * a, z: p.z + 1 + DUST.rise * a * (0.4 + w), size, f, colour: DUST.colour, density, seed: (u + w) % 1 });
  }
}

test('a fallen building raises the dust it raised before the split', () => {
  const pieces = [{ x: 512.5, y: -4830.25, z: 301.5, r: 7.5, delay: 0 }, { x: 520, y: -4822, z: 302, r: 5, delay: 0.4 }, { x: 498.75, y: -4841, z: 300.25, r: 9, delay: 1.1 }]
    .map(q => ({ ...q, clip: null as never, duration: 4, shown: 4, isSettled: true }) as Piece);
  for (const t of [0.5, 1, 2.3, 6.8, 10.4, 12]) for (const share of [DUST.most, 20, 6]) {
    const down: Down = { group: new THREE.Group(), pieces, burst: null, t: 0, shown: -1 }, now: LoosePuff[] = [], was: LoosePuff[] = [];
    playDown(down, t, now, share);
    const each = Math.max(DUST.least, Math.floor(share / pieces.length));
    for (const p of pieces) oldDust(p, t - p.delay - DUST.after, was, each);
    expect(now).toEqual(was);
  }
});
