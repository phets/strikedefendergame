/**
 * The video game's tests: a bridge to take and hold (src/rules/frontTake.ts; the owner, 2026-12-13, of ULSTER: "Yes,
 * take the bridge"; 2026-12-14: the bridge "is the key to mission 2"). ULSTER names the B278's bridge over the Ulster
 * south-west of Borsch (the area's road r15558), on its north stretch; it is ours once our line there stands on the
 * far bank; the mission is won only once the advance and the bridge have been held `hold.stand` s on end; and a
 * `take` that is no line fails at load.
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
import { isTaken, isTakeHeld, takeOf, watchTake } from '../src/rules/frontTake';
import { loadMission } from '../src/rules/dataFiles';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const ulster = MISSIONS['geisa-nw']!;
const start = (m = ulster) => startMission(roadGraph(roads), B, m, undefined, [], area, []);

/** Every enemy vehicle knocked out as it comes but red's line south of the road, which stands unhurt (as
 * tests/frontObjective.test.ts plays ULSTER): our pushing stretches go on to their edges, the south holds. */
function clear(s: Battle): void { for (const v of s.vehicles) if (v.stretch !== 4) v.hp = 0; else v.hp = Math.max(v.hp, 1); }

/** Battle `s` played (cleared) until `isDone`, 15 minutes at most. */
function playUntil(s: Battle, b: Balance, isDone: () => boolean): void {
  for (let n = 0; n < 900 * STEPS_PER_SECOND && !isDone(); n++) { clear(s); stepBattle(s, b); }
}

describe('a bridge to take and hold', () => {
  it('names the B278’s real bridge over the Ulster, the area’s road r15558, and no crossing made for the game', () => {
    const b278 = roads.find(r => r.id === 'r15558')!, f = ulster.front!;
    // (The map's bridge on the federal road: a primary road flagged a bridge, its line the mission's to take.)
    expect(b278.bridge).toBe(true);
    expect((b278 as Road & { cls?: string }).cls).toBe('primary');
    expect(f.take).toEqual(b278.pts);
    // (It crosses the Ulster: the river's line runs between its two ends.)
    const ulsterLines = rivers.flatMap(l => l.pts.slice(1).map((p, k) => [l.pts[k]!, p] as const));
    const [a, c] = [b278.pts[0]!, b278.pts[b278.pts.length - 1]!];
    const side = (p: readonly number[], q: readonly number[], r: readonly number[]) => Math.sign((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!));
    expect(ulsterLines.some(([p, q]) => side(p, q, a) !== side(p, q, c) && side(a, c, p) !== side(a, c, q))).toBe(true);
    // (The crossing once made for the game north-east of Geisa's town is gone.)
    expect(f.crossings ?? []).toEqual([]);
  });

  it('lies on the north stretch, the one that crosses; ours once our line stands on its far bank', () => {
    const { battle: s, balance: b } = start(), f = b.front!, t = takeOf(f)!;
    expect(t.stretch).toBe(0);
    expect(Math.hypot(t.mid.x - 1478.7, t.mid.y + 2718.5)).toBeLessThan(1);
    expect(f.banks![0]!.isBridged).toBe(true);
    expect(f.edge).toEqual(['strip', 'river', 'river', 'river', 'river']);
    expect(isTaken(s)).toBe(false);
    s.front!.line[0] = f.banks![0]!.near;
    expect(isTaken(s)).toBe(false);
    s.front!.line[0] = f.banks![0]!.far;
    expect(isTaken(s)).toBe(true);
  });

  it('is won only once the advance and the bridge have been held hold.stand s on end, the same play without it at once', () => {
    const { battle: s, balance: b } = start(), f = b.front!;
    playUntil(s, b, () => s.front!.takenAt !== undefined);
    const from = s.front!.takenAt!;
    expect(isTaken(s)).toBe(true);
    expect(isFrontWon(s)).toBe(false);
    while (s.time - from < f.hold.stand - 0.5) { clear(s); stepBattle(s, b); expect(isFrontWon(s)).toBe(false); }
    playUntil(s, b, () => isFrontWon(s));
    expect(isTakeHeld(s)).toBe(true);
    expect(s.time - from).toBeCloseTo(f.hold.stand, 1);
    // (The same mission naming no bridge, played the same: won the moment the advance reaches its edges.)
    const rest = { ...ulster.front! };
    delete rest.take;
    const plain = start({ ...ulster, front: rest });
    playUntil(plain.battle, plain.balance, () => isFrontWon(plain.battle));
    expect(plain.battle.front!.takenAt).toBeUndefined();
    expect(plain.battle.time).toBeCloseTo(from, 1);
  });

  it('starts the count again when the bridge or an edge is lost', () => {
    const { battle: s, balance: b } = start(), f = b.front!, front = s.front!;
    front.line[0] = f.banks![0]!.far;
    watchTake(s, f, front, true);
    expect(front.takenAt).toBe(s.time);
    front.line[0] = f.banks![0]!.near;
    watchTake(s, f, front, true);
    expect(front.takenAt).toBeUndefined();
    // (The advance short of its edges: no count either.)
    front.line[0] = f.banks![0]!.far;
    watchTake(s, f, front, false);
    expect(front.takenAt).toBeUndefined();
  });

  it('refuses at load a take that is no line bank to bank', () => {
    const json = JSON.parse(readFileSync('src/missions/geisa/m2.json', 'utf8')) as { front: { take: unknown } };
    expect(loadMission(json, 'm2.json')).toBe(json);
    json.front.take = 0;
    expect(() => loadMission(json, 'm2.json')).toThrow('front.take');
    json.front.take = [[1486.5, -2731.5]];
    expect(() => loadMission(json, 'm2.json')).toThrow('front.take: a line of two points or more');
  });
});
