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
import { apartOf } from '../src/rules/frontFrame';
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
  it('finds A’s big halls, the sheds left out; B, a source with no buildings zone, has none and is never flattened', () => {
    const { battle: s, balance: b } = start();
    const [a, off] = b.front!.sources!;
    const zone = zoneOf(b, a!);
    expect(zone.length).toBeGreaterThanOrEqual(6);
    for (const st of zone) expect(st.reach).toBeGreaterThanOrEqual(a!.reach!);
    expect(off!.box).toBeUndefined();
    expect(zoneOf(b, off!)).toEqual([]);
    expect(isFlattened(s, off!)).toBe(false);
  });

  it('sends a zone’s columns until its big buildings are all destroyed, then none; the source with no buildings zone goes on', () => {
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
    // (Every column knocked out the moment it is on the map, and his line's tanks on a stretch the moment it gives: the
    // line never gives. The second since the enemy's stand-off, 2026-12-14: the tanks that fill his line no longer drive
    // through our line's fire to it, so a stretch's count may turn against ours with no column.)
    const clear = () => { for (const v of s.vehicles) if (v.wave >= 0 || (v.at && v.stretch !== undefined && s.front!.flow[v.stretch]! < 0)) v.hp = 0; };
    while (s.sent <= last) { stepBattle(s, b); clear(); expect(isFrontWon(s)).toBe(false); }
    expect(isPushSpent(s)).toBe(true);
    const spentAt = s.time;
    // (Its while from the last time a stretch gave: one may still give once after the push is spent, and be answered.)
    while (!isFrontWon(s) && s.time < spentAt + 2 * b.front!.hold.stand) { stepBattle(s, b); clear(); }
    expect(isFrontWon(s)).toBe(true);
    expect(s.time - spentAt).toBeGreaterThanOrEqual(b.front!.hold.stand - 0.1);
    expect(isPush(w, last)).toBe(true);
  });

  it('is lost the moment the enemy’s line stands across the border', () => {
    const { battle: s, balance: b } = start();
    stepBattle(s, b);
    expect(isBorderCrossed(s)).toBe(false);
    const f = b.front!, k = 2;
    s.front!.line[k] = f.holds![k]! + f.border - apartOf(f, s.front!, k) - 1;
    expect(isBorderCrossed(s)).toBe(true);
    stepBattle(s, b);
    expect(isLost(s)).toBe(true);
  });

  it('keeps red’s line full: each line tank lost is replaced by one driving up a road to the same stretch', () => {
    const { battle: s, balance: b } = start();
    const f = b.front!, kept = (k: number) => s.vehicles.filter(v => v.hp > 0 && v.wave < 0 && v.type === f.theirs.type && (v.refill ?? v.stretch) === k).length;
    stepBattle(s, b);
    const k = 2, want = (f.theirs.each as number[])[k]! + f.theirs.refill!.queued;
    expect(kept(k)).toBe(want);
    // (The queued ones are already on the road at the start.)
    expect(s.vehicles.filter(v => v.refill === k && !v.at && v.along > 0).length).toBe(f.theirs.refill!.queued);
    const line = s.vehicles.find(v => v.hp > 0 && v.wave < 0 && v.stretch === k && v.at && v.type === f.theirs.type)!;
    line.hp = 0;
    const before = s.vehicles.length;
    stepBattle(s, b);
    const sent = s.vehicles.slice(before);
    expect(sent.length).toBe(1);
    expect(sent[0]!.refill).toBe(k);
    expect(sent[0]!.along).toBeLessThanOrEqual(0);
    expect(kept(k)).toBe(want);
    // (It drives up and joins the line of its own stretch.)
    while (!sent[0]!.at && s.time < 600) { stepBattle(s, b); for (const v of s.vehicles) if (v.wave >= 0) v.hp = 0; }
    expect(sent[0]!.stretch).toBe(k);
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
