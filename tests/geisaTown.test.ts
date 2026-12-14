/**
 * The video game's tests: the enemy's reserve in view in a mission in acts (src/rules/frontReserve.ts; the Geisa
 * campaign's mission 4, geisa-town): the park stands from the first second, the counter-attack's act takes its
 * columns from it, and the mission is won by the last act's advance, not by holding (the park need not be spent).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { isFrontWon } from '../src/rules/front';
import { topOf } from '../src/rules/frontRiver';
import { frameOf, leftOf, onStretch, pointOf } from '../src/rules/frontFrame';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { CHAPTER_OF, MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches['patch-geisa-wide']!;
const m = MISSIONS['geisa-town']!;

const start = () => startMission(roadGraph(roads), B, m, undefined, [], area, houses);
const left = (s: Battle) => s.front!.reserve!.length;

describe('the enemy’s reserve in a mission in acts', () => {
  it('feeds the counter-attack’s columns from the reserve, and the advance wins with the reserve not yet spent', () => {
    const { battle: s, balance: b } = start(), f = b.front!, all = m.front!.reserve!.mix.length;
    expect(left(s)).toBe(all);
    // (The counter-attack's act begun at once: our line across at the made crossing and the town bridge, beside the
    // bridgehead mission 2 left us east of the B278.)
    expect(s.front!.line[0]).toBeGreaterThan(f.banks![0]!.far);
    s.front!.line[1] = f.banks![1]!.far + 1;
    s.front!.line[2] = f.banks![2]!.far + 1;
    stepBattle(s, b);
    expect(s.front!.act).toBe(1);
    // (Its first two columns, sent together, taken from the reserve; no column of new vehicles beside it.)
    const sent = s.sent, list = m.acts![1]!.waves!.list;
    while (s.sent < sent + 2) stepBattle(s, b);
    expect(left(s)).toBe(all - list[0]!.mix.length - list[1]!.mix.length);
    expect(s.vehicles.some(v => v.id.startsWith('c'))).toBe(false);
    // (Every stretch at its far edge: won, as the last act's advance, while the reserve still holds vehicles.)
    s.front!.line.fill(frameOf(f).length - f.won);
    expect(s.front!.line.every((d, k) => d >= topOf(f, k, s.front!.line))).toBe(true);
    expect(left(s)).toBeGreaterThan(0);
    expect(isFrontWon(s)).toBe(true);
  });

  it('starts its bridgehead east of the B278, slanted along it', () => {
    // (Each end of stretch 0's start line, within 10 m. It was mission 2's stretch 3 at its win while ULSTER crossed by
    // a bridge made for the game at Geisa's north-east corner; since ULSTER takes the B278's real bridge 1.1 km north
    // (2026-12-14), the chain to mission 2's win is the owner's to settle, and mission 4's start is pinned on its own.)
    const f = m.front!, at0 = onStretch(f.ours.at, 0);
    const ends = [leftOf(f, 0), leftOf(f, 1)].map(across => pointOf(f, at0, across));
    expect(Math.hypot(ends[0]!.x - 1613, ends[0]!.y + 3515)).toBeLessThan(10);
    expect(Math.hypot(ends[1]!.x - 1367, ends[1]!.y + 3785)).toBeLessThan(10);
  });

  it('is the Geisa chapter’s mission 4 on the big table', () => {
    expect(CHAPTER_OF['geisa-town']!.id).toBe('geisa');
    expect(CHAPTER_OF['geisa-town']!.missions.indexOf('geisa-town')).toBe(3);
    expect(CHAPTER_OF['geisa-town']!.patch).toBe('patch-geisa-wide');
  });
});
