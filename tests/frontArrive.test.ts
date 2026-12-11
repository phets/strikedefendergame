/**
 * The video game's tests: the stretch an arriving group joins (src/rules/frontArrive.ts weakest; the Geisa campaign
 * plan's G11), on a line that starts bent: each stretch is measured along its own run, from its start to its far
 * edge, never by its raw depth along the strip; our platoons pass by a stretch already standing on its bank.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission, type Mission } from '../src/rules/mission';
import { weakest } from '../src/rules/frontArrive';
import { frameOf } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River } from '../src/area/area';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const EVEN = [0, 0, 0, 0, 0];

/** Mission `id`'s front at its start, with our line standing at `line` (one figure a stretch) and, for front-1, the
 * start line bent to `at`. */
function frontAt(id: string, line: number[], at?: number[]) {
  const m = MISSIONS[id]!, mission: Mission = at ? { ...m, front: { ...m.front!, ours: { ...m.front!.ours, at } } } : m;
  const { battle: s, balance: b } = startMission(graph, B, mission, undefined, [], area);
  s.front!.line.splice(0, line.length, ...line);
  return { f: b.front!, front: s.front! };
}

describe('the stretch an arrival joins (G11)', () => {
  it('weighs a bent line by each stretch’s own run, not by its depth along the strip', () => {
    // (front-1's start bent back 50 m a stretch; our line come 10, 60, 20, 30 and 40 m from it: by raw depth our
    // platoons would go to stretch 4, the least, and red's columns to stretch 0, the greatest.)
    const at = [300, 250, 200, 150, 100], { f, front } = frontAt('front-1', [310, 310, 220, 180, 140], at), q = frameOf(f);
    expect(weakest(f, q, front, 1, EVEN)).toBe(0);
    expect(weakest(f, q, front, -1, EVEN)).toBe(1);
  });

  it('sends our platoons past a stretch already standing on its bank while another is open', () => {
    // (front-crossing: stretches 0 and 2 have no bridge and wait on their bank; stretch 1, further along its own run,
    // is the only one still open.)
    const probe = frontAt('front-crossing', []), bank = probe.f.banks!;
    const { f, front } = frontAt('front-crossing', [bank[0]!.near, bank[1]!.near - 20, bank[2]!.near]);
    expect(weakest(f, frameOf(f), front, 1, [0, 0, 0])).toBe(1);
  });
});
