/**
 * The video game's tests: the front's river (src/rules/frontRiver.ts), on the try-out mission front-river's real
 * ground (the Ulster through Geisa, the town bridge): the river's cells are no ground to a tank and the bridge's are
 * driven over; a stretch's line stops on its bank, a bridged one goes on unless the mission's far edge follows the
 * river; the mission is won with every stretch's line on its bank; and in a whole battle no tank is ever in the
 * water, nor one of ours on the bridge.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { loadMission } from '../src/rules/dataFiles';
import { frameOf, leftOf } from '../src/rules/frontFrame';
import { canStand, wayOn } from '../src/rules/frontGround';
import { atRiver, topOf } from '../src/rules/frontRiver';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { CHAPTER_OF, CHAPTERS, MISSIONS } from '../src/missions';
import file from '../src/missions/front/river.json';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-river']!, MINUTE = 60, BRIDGE = { x: 914, y: -4228 };

const start = () => startMission(graph, B, m, undefined, [], area, houses);

/** Whether (x, y) is in a river's water. */
function isInWater(x: number, y: number): boolean {
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < r.width / 2) return true;
  }
  return false;
}

/** The mission played for 15 minutes at most by a stand-in that knocks out one of the enemy's line tanks every 30 s:
 * how it ended, and how many times a tank off its road was in the water away from the bridge, or one of ours on it. */
function play(): { out: ReturnType<typeof outcomeOf>; time: number; line: number[]; wet: number; oursOnBridge: number } {
  const { battle: s, balance: b } = start();
  let out: ReturnType<typeof outcomeOf>, next = 30, wet = 0, oursOnBridge = 0;
  for (let k = 0; k < 15 * MINUTE * STEPS_PER_SECOND && !(out = outcomeOf(s, m)); k++) {
    stepBattle(s, b);
    for (const v of s.vehicles) if (v.hp > 0 && v.at && isInWater(v.at.x, v.at.y) && Math.hypot(v.at.x - BRIDGE.x, v.at.y - BRIDGE.y) > 30) wet++;
    for (const t of s.front!.ours) if (t.hp > 0 && (t.along === undefined || t.along >= 0) && isInWater(t.x, t.y)) { if (Math.hypot(t.x - BRIDGE.x, t.y - BRIDGE.y) > 30) wet++; else oursOnBridge++; }
    if (s.time < next) continue;
    next += 30;
    const v = s.vehicles.find(q => q.hp > 0 && q.stretch !== undefined);
    if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
  }
  return { out, time: s.time, line: s.front!.line.map(Math.round), wet, oursOnBridge };
}

describe('the river on the front’s ground', () => {
  it('finds where the river crosses each stretch, and the town bridge on the middle one', () => {
    const f = start().balance.front!, g = f.ground!;
    expect(f.banks!.map(q => q?.isBridged)).toEqual([false, true, false]);
    expect(g.bridges).toHaveLength(1);
    expect(Math.hypot((g.bridges![0]!.a.x + g.bridges![0]!.b.x) / 2 - BRIDGE.x, (g.bridges![0]!.a.y + g.bridges![0]!.b.y) / 2 - BRIDGE.y)).toBeLessThan(15);
    f.banks!.forEach((bank, k) => {
      // (No tank stands in the water between a stretch's two banks, nor on the bridge.)
      expect(canStand(g, (bank!.near + bank!.far) / 2, leftOf(f, k) + f.width / 2)).toBe(false);
      expect(bank!.near).toBeLessThan(frameOf(f).length - f.won);
    });
  });

  it('lets a tank over the river by the bridge only', () => {
    const f = start().balance.front!, g = f.ground!, from = g.bridges![0]!.a, to = g.bridges![0]!.b, way = wayOn(g, f, from, to, 1, 0)!;
    expect(way).not.toBeNull();
    let least = Infinity;
    for (let k = 0; k < way.length; k += 2) { expect(isInWater(way[k]!, way[k + 1]!) && Math.hypot(way[k]! - BRIDGE.x, way[k + 1]! - BRIDGE.y) > 30).toBe(false); least = Math.min(least, Math.hypot(way[k]! - BRIDGE.x, way[k + 1]! - BRIDGE.y)); }
    expect(least).toBeLessThan(20);
    // (With the bridge's cells closed there is no way at all.)
    const shut = { ...g, pass: g.pass.map((p, n) => (p > 0 && g.worth[n]! < -1e8 ? 0 : p)) };
    expect(wayOn(shut, f, from, to, 1, 0)).toBeNull();
  });
});

describe('a line at the river', () => {
  it('stops on the bank; where a bridge crosses it goes on, unless the far edge follows the river', () => {
    const f = start().balance.front!, bank = f.banks!, open = { ...f, edge: undefined };
    // (Front-river's far edge is the river: every stretch stops on its near bank, the bridged one too.)
    expect([0, 1, 2].map(k => topOf(f, k))).toEqual(bank.map(q => q!.near));
    expect(atRiver(f, 1, bank[1]!.near - 1, bank[1]!.near + 5)).toBe(bank[1]!.near);
    // (Without it the bridged stretch goes on to the strip's far edge; the others still stop.)
    expect(topOf(open, 1)).toBe(frameOf(f).length - f.won);
    expect(topOf(open, 0)).toBe(bank[0]!.near);
    // (The enemy's line, once on the far bank of a stretch without a bridge, never comes back over the water.)
    const held = bank[0]!.far - f.theirs.gap;
    expect(atRiver(open, 0, held + 2, held - 3)).toBe(held);
    expect(atRiver(open, 1, held + 2, held - 3)).toBe(held - 3);
  });

  it('a far edge one a stretch: the bridged stretch crosses, its river neighbours stop on their banks unwidened', () => {
    const f = start().balance.front!, bank = f.banks!, mixed = { ...f, edge: ['river', 'strip', 'river'] as ('river' | 'strip')[] };
    const across = [bank[0]!.near, bank[1]!.far + 50, bank[2]!.near];
    expect(topOf(mixed, 1, across)).toBe(frameOf(f).length - f.won);
    // (With the bridged stretch across, a whole-strip front widens its neighbours; a river stretch keeps its bank.)
    expect(topOf({ ...f, edge: undefined }, 0, across)).toBe(frameOf(f).length - f.won);
    expect([0, 2].map(k => topOf(mixed, k, across))).toEqual([bank[0]!.near, bank[2]!.near]);
  });
});

describe('front-river, the try-out', () => {
  it('is won with every stretch on its bank; no tank ever in the water, none of ours on the bridge; the same every run', () => {
    const one = play(), again = play(), f = start().balance.front!;
    expect(one.out).toBe('won');
    expect(one.line).toEqual(f.banks!.map(q => q!.near));
    expect(one.wet).toBe(0);
    expect(one.oursOnBridge).toBe(0);
    expect(one.time).toBeGreaterThan(6 * MINUTE);
    expect(one.time).toBeLessThan(11 * MINUTE);
    expect(again).toEqual(one);
  });

  it('refuses a far edge that is not the river, and is a trial mission', () => {
    expect(() => loadMission({ ...file, front: { ...file.front, edge: 'road' } }, 'river.json')).toThrow(/front\.edge/);
    expect(CHAPTER_OF['front-river']!.id).toBe('front');
    expect(CHAPTERS.some(c => c.missions.includes('front-river'))).toBe(false);
  });
});
