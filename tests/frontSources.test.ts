/**
 * The video game's tests: BORDER's rules (src/rules/frontSources.ts, the owner's mission 1 answers of 2026-12-12). A
 * zone's columns roll out of its big buildings until every one is destroyed; the front is won by breaking the push
 * (every push column sent or cut, none left on a road, the line standing); the enemy's line across the border loses
 * it; our platoons join the thinnest stretch; the flatten star counts the zones flattened.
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
import { isLost } from '../src/rules/refusal';
import { isFrontWon } from '../src/rules/front';
import { isBorderCrossed } from '../src/rules/frontObjective';
import { thinnest } from '../src/rules/frontArrive';
import { flattenedOf, isFlattened, isPush, isPushSpent, lastPushOf, sourceOfWave, zoneOf } from '../src/rules/frontSources';
import { loadMission } from '../src/rules/dataFiles';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import type { StructureRow } from '../src/rules/buildings';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const rows = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, StructureRow[]> }).patches['patch-geisa-wide']!;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const m = MISSIONS['geisa-hold']!;
const start = () => startMission(roadGraph(roads), B, m, undefined, [], area, rows);

/** Every big building of source `id` destroyed. */
function flatten(s: Battle, id: string): void {
  const z = s.cfg.front!.sources!.find(q => q.id === id)!;
  for (const st of zoneOf(s.cfg, z)) s.wrecks[st.index] = st.hp;
}

/** The waves (from 0) of the list rolling out of source `id`, sent by the time `s` has sent `n`. */
const wavesFrom = (s: Battle, id: string, n: number): number[] => Array.from({ length: n }, (_, k) => k).filter(k => sourceOfWave(s.cfg.waves!, k) === id);

describe('BORDER’s sources', () => {
  it('finds each zone’s big buildings, the sheds left out', () => {
    const { balance: b } = start();
    for (const z of b.front!.sources!) {
      const zone = zoneOf(b, z);
      expect(zone.length).toBeGreaterThanOrEqual(4);
      for (const st of zone) expect(st.reach).toBeGreaterThanOrEqual(z.reach);
    }
  });

  it('sends a zone’s columns until its big buildings are all destroyed, then none; the other zone goes on', () => {
    const { battle: s, balance: b } = start();
    flatten(s, 'A');
    expect(isFlattened(s, b.front!.sources![0]!)).toBe(true);
    expect(flattenedOf(s)).toBe(1);
    while (s.sent < 20) stepBattle(s, b);
    const a = wavesFrom(s, 'A', s.sent), bb = wavesFrom(s, 'B', s.sent);
    expect(a.length).toBeGreaterThan(0);
    expect(bb.length).toBeGreaterThan(0);
    for (const n of a) expect(s.vehicles.some(v => v.wave === n)).toBe(false);
    for (const n of bb) expect(s.vehicles.some(v => v.wave === n)).toBe(true);
  });

  it('is won once the push is spent and the line has stood its while, not before', () => {
    const { battle: s, balance: b } = start();
    const w = b.waves!, last = lastPushOf(w);
    expect(last).toBeGreaterThan(0);
    // (Every column knocked out the moment it is on the map: the line never gives.)
    const clear = () => { for (const v of s.vehicles) if (v.wave >= 0) v.hp = 0; };
    while (s.sent <= last) { stepBattle(s, b); clear(); expect(isFrontWon(s)).toBe(false); }
    expect(isPushSpent(s)).toBe(true);
    const spentAt = s.time;
    while (!isFrontWon(s) && s.time < spentAt + 60) { stepBattle(s, b); clear(); }
    expect(isFrontWon(s)).toBe(true);
    expect(s.time - spentAt).toBeGreaterThanOrEqual(b.front!.hold.stand - 0.1);
    expect(isPush(w, last)).toBe(true);
  });

  it('is lost the moment the enemy’s line stands across the border', () => {
    const { battle: s, balance: b } = start();
    stepBattle(s, b);
    expect(isBorderCrossed(s)).toBe(false);
    const f = b.front!, k = 2;
    s.front!.line[k] = f.holds![k]! + f.border - f.theirs.gap - 1;
    expect(isBorderCrossed(s)).toBe(true);
    stepBattle(s, b);
    expect(isLost(s)).toBe(true);
  });

  it('sends our platoons to the stretch where ours are fewest against theirs', () => {
    const { battle: s, balance: b } = start();
    const f = b.front!, ours = Array.from({ length: f.stretches }, () => 3), theirs = Array.from({ length: f.stretches }, () => 2);
    theirs[6] = 4;
    expect(thinnest(f, s.front!, ours, theirs)).toBe(6);
    ours[9] = 1; theirs[9] = 2;
    expect(thinnest(f, s.front!, ours, theirs)).toBe(9);
    expect(thinnest(f, s.front!, ours, theirs, 1 << 9)).toBe(6);
  });

  it('refuses a list whose repeated rows take in the push', () => {
    const copy = structuredClone(m) as unknown as { waves: { loopFrom?: number } };
    copy.waves.loopFrom = 0;
    expect(() => loadMission(copy, 'm1.json')).toThrow(/loopFrom/);
  });
});
