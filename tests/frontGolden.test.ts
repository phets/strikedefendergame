/**
 * The video game's tests: the missions without a front step exactly as they did before the front's rules came
 * (the moving front's build plan, G1): GATE (geisa-1) and the endless battle (`?mission=free`), each run idle on the
 * real roads and its whole state pinned by a hash taken on main before src/rules/front.ts existed. Every later slice
 * of the front keeps these green, or says why the twelve missions changed.
 *
 * Changed by the side-hit rule (G4a, src/rules/armour.ts): only through the fleet's copies of the weapons, which now
 * carry `direct` (the idle runs strike nothing); with `direct` left out, the hashes are main's before it (8d84ef68,
 * e00b05ae).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { newBattle, routesOf, type Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance;
const graph = roadGraph(JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')).roads);

/** The battle's state as one number: everything it holds but its table and routes, its numbers rounded to the
 * micrometre (so a platform's last bit never fails it), hashed (FNV-1a, 32 bits). */
function hashOf(s: Battle): string {
  const text = JSON.stringify({ ...s, cfg: undefined, routes: undefined, rng: s.rng.state }, (_, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v));
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
  return (h >>> 0).toString(16);
}

describe('the missions without a front, as before the front’s rules', () => {
  it('GATE steps to the same state', () => {
    const { balance: b, battle: s } = startMission(graph, B, MISSIONS['geisa-1']!);
    runFor(s, b, 240);
    expect(s.front).toBeUndefined();
    expect(hashOf(s)).toBe('2e6fa7f7');
  });
  it('the endless battle steps to the same state', () => {
    const b = structuredClone(B), s = newBattle(routesOf(graph, b), b, 1985);
    runFor(s, b, 240);
    expect(hashOf(s)).toBe('a31ff4ad');
  });
});
