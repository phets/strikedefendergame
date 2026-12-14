/**
 * The video game's tests: a bridge to take and hold (src/rules/frontTake.ts; the owner, 2026-12-13, of ULSTER: "Yes,
 * take the bridge"). ULSTER names its made crossing, on the road stretch; it is ours once our line there stands on the
 * far bank; the mission is won only once the advance and the bridge have been held `hold.stand` s on end; and a
 * `take` that names no crossing fails at load.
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
  it('names ULSTER’s made crossing, on the road stretch, ours once our line stands on its far bank', () => {
    const { battle: s, balance: b } = start(), f = b.front!, t = takeOf(f)!;
    expect(f.take).toBe(0);
    expect(t.stretch).toBe(3);
    expect(Math.hypot(t.mid.x - 867, t.mid.y + 3812)).toBeLessThan(5);
    expect(f.banks![3]!.isBridged).toBe(true);
    expect(isTaken(s)).toBe(false);
    s.front!.line[3] = f.banks![3]!.near;
    expect(isTaken(s)).toBe(false);
    s.front!.line[3] = f.banks![3]!.far;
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
    front.line[3] = f.banks![3]!.far;
    watchTake(s, f, front, true);
    expect(front.takenAt).toBe(s.time);
    front.line[3] = f.banks![3]!.near;
    watchTake(s, f, front, true);
    expect(front.takenAt).toBeUndefined();
    // (The advance short of its edges: no count either.)
    front.line[3] = f.banks![3]!.far;
    watchTake(s, f, front, false);
    expect(front.takenAt).toBeUndefined();
  });

  it('refuses at load a take that names no crossing', () => {
    const json = JSON.parse(readFileSync('src/missions/geisa/m2.json', 'utf8')) as { front: { take: number; crossings?: unknown } };
    expect(loadMission(json, 'm2.json')).toBe(json);
    json.front.take = 1;
    expect(() => loadMission(json, 'm2.json')).toThrow('front.take');
    delete json.front.crossings;
    expect(() => loadMission(json, 'm2.json')).toThrow('front.take: names a crossing');
  });
});
