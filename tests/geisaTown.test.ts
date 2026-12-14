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
import { depthOf, frameOf, leftOf, onStretch, pointOf } from '../src/rules/frontFrame';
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

  it('starts the bridgehead where mission 2’s win leaves it, at the B278’s bridge south-west of Borsch', () => {
    // (Mission 2's stretch 0 at its far edge, less `won`: its line at the win, over the B278's bridge (the owner,
    // 2026-12-14: "Yes, from B278"). Each end of mission 4's stretch 0 lies on it, within 10 m.)
    const m2 = MISSIONS['geisa-nw']!.front!, f = m.front!, q2 = frameOf(m2), line2 = q2.length - B.frontRules!.won;
    const at0 = onStretch(f.ours.at, 0);
    for (const across of [leftOf(f, 0), leftOf(f, 1)]) {
      const p = pointOf(f, at0, across);
      expect(Math.abs(depthOf(m2, q2, p.x, p.y) - line2)).toBeLessThan(10);
    }
    // (And no crossing made for the game: its stretches cross by the map's bridges or not at all.)
    expect(f.crossings ?? []).toEqual([]);
  });

  it('is the Geisa chapter’s mission 4 on the big table', () => {
    expect(CHAPTER_OF['geisa-town']!.id).toBe('geisa');
    expect(CHAPTER_OF['geisa-town']!.missions.indexOf('geisa-town')).toBe(3);
    expect(CHAPTER_OF['geisa-town']!.patch).toBe('patch-geisa-wide');
  });
});
