/**
 * The video game's tests: an act that ends on ground reached (src/rules/front.ts changeAct, isGroundReached; the
 * Geisa campaign plan's G6) and a foothold over the river that widens (src/rules/frontRiver.ts isWidened), on the
 * try-out front-crossing (the Ulster through Geisa on the big table, the town bridge on the middle stretch): the
 * counter-attack's act begins once a stretch of ours stands across the river, not at a time; a stretch without a
 * bridge goes over once the one beside it stands across; and in a whole battle our line crosses by the bridge,
 * widens to both stretches without one, and no tank is ever in the water.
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
import { isCounter } from '../src/rules/state';
import { isGroundReached } from '../src/rules/front';
import { loadMission } from '../src/rules/dataFiles';
import { frameOf } from '../src/rules/frontFrame';
import { atRiver, topOf } from '../src/rules/frontRiver';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { CHAPTER_OF, MISSIONS } from '../src/missions';
import file from '../src/missions/front/crossing.json';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads, graph = roadGraph(roads);
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers);
const houses = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches['patch-geisa-wide']!;
const m = MISSIONS['front-crossing']!, MINUTE = 60, BRIDGE = { x: 914, y: -4228 };

const start = () => startMission(graph, B, m, undefined, [], area, houses);

/** How often the try-out's stand-in knocks out a line tank, s; and how many of each counter-attack column it knocks
 * out on its road (the column answered: unanswered, the heavier column breaks the shoulder, 2026-12-12). Every 22 s,
 * not 25 as before the enemy's stand-off (2026-12-14): his columns no longer drive through our line's fire to reach
 * his, so more of them stand in it, and standing tanks trade fire slowly; the player's calls make up the difference. */
const STAND_IN_S = 22, ANSWER = 3;

/** Whether (x, y) is in a river's water. */
function isInWater(x: number, y: number): boolean {
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < r.width / 2) return true;
  }
  return false;
}

describe('an act that ends on ground reached', () => {
  it('begins the counter-attack once a stretch of ours stands across the river, at whatever time', () => {
    const { battle: s, balance: b } = start(), bank = b.front!.banks![1]!;
    expect(b.front!.acts!.map(a => a.ground)).toEqual([{ across: 1 }, undefined]);
    s.front!.line[1] = bank.far - 1;
    stepBattle(s, b);
    expect(s.front!.act ?? 0).toBe(0);
    s.front!.line[1] = bank.far + 1;
    stepBattle(s, b);
    expect(s.front!.act).toBe(1);
    // (The counter-attack's columns from so long after the act begins.)
    expect(s.nextColumn).toBeCloseTo(s.time + m.acts![1]!.waves!.first, 5);
  });

  it('reads a line so far along the strip, on so many stretches or all', () => {
    const f = start().balance.front!;
    expect(isGroundReached(f, [500, 610, 600], { line: 600, of: 2 })).toBe(true);
    expect(isGroundReached(f, [500, 610, 600], { line: 600 })).toBe(false);
    expect(isGroundReached(f, [f.banks![0]!.far, 0, 0], { across: 1 })).toBe(true);
  });

  it('is one of a time, a crossing or a line', () => {
    const acts = (until: object) => ({ ...file, acts: [{ ...file.acts[0], until }, file.acts[1]] });
    expect(() => loadMission(acts({ t: 60, across: 1 }), 'crossing.json')).toThrow(/one of t, across or line/);
    expect(() => loadMission(acts({ across: 0 }), 'crossing.json')).toThrow(/until\.across/);
    expect(() => loadMission(acts({ across: 1, of: 2 }), 'crossing.json')).toThrow(/until\.of: only with line/);
    expect(loadMission(acts({ line: 600, of: 2 }), 'crossing.json').acts![0]!.until).toEqual({ line: 600, of: 2 });
  });
});

describe('a foothold that widens', () => {
  it('lets a stretch without a bridge over the river once the one beside it stands across', () => {
    const f = start().balance.front!, bank = f.banks!, top = frameOf(f).length - f.won;
    expect(bank.map(q => q?.isBridged)).toEqual([false, true, false]);
    const short = [bank[0]!.near, bank[1]!.far - 1, bank[2]!.near], across = [bank[0]!.near, bank[1]!.far, bank[2]!.near];
    expect([0, 2].map(k => topOf(f, k, short))).toEqual([bank[0]!.near, bank[2]!.near]);
    expect([0, 2].map(k => topOf(f, k, across))).toEqual([top, top]);
    expect(atRiver(f, 0, bank[0]!.near, bank[0]!.near + 1, short)).toBe(bank[0]!.near);
    expect(atRiver(f, 0, bank[0]!.near, bank[0]!.near + 1, across)).toBe(bank[0]!.near + 1);
    // (Stretch by stretch: once stretch 0 stands across, a stretch beside it may follow.)
    expect(topOf({ ...f, banks: [bank[0]!, { ...bank[0]!, isBridged: false }, bank[2]!] }, 1, [bank[0]!.far, 0, 0])).toBe(top);
  });
});

describe('front-crossing, the try-out', () => {
  /** The mission played for 16 minutes at most by a stand-in that knocks out one of the enemy's line tanks every
   * 25 s (STAND_IN_S), and three of each counter-attack column on its road: how it ended, when the counter-attack began, whether each stretch without a bridge went over, and how
   * many times a tank was in the water away from the bridge. */
  function play(): { out: ReturnType<typeof outcomeOf>; time: number; counterAt: number; widened: boolean[]; wet: number } {
    const { battle: s, balance: b } = start(), bank = b.front!.banks!;
    let out: ReturnType<typeof outcomeOf>, next = STAND_IN_S, wet = 0, counterAt = -1;
    const widened = [false, false, false], answered: Record<number, number> = {};
    for (let k = 0; k < 16 * MINUTE * STEPS_PER_SECOND && !(out = outcomeOf(s, m)); k++) {
      stepBattle(s, b);
      if (counterAt < 0 && s.front!.act === 1) counterAt = s.time;
      for (const v of s.vehicles) if (v.hp > 0 && !v.at && v.along > 0 && v.wave >= 0 && isCounter(s.cfg.waves!, v.wave) && (answered[v.wave] ?? 0) < ANSWER) { v.hp = 0; v.by = 'stand-in'; s.kills++; answered[v.wave] = (answered[v.wave] ?? 0) + 1; }
      s.front!.line.forEach((d, j) => { if (d > bank[j]!.far) widened[j] = true; });
      for (const v of s.vehicles) if (v.hp > 0 && v.at && isInWater(v.at.x, v.at.y) && Math.hypot(v.at.x - BRIDGE.x, v.at.y - BRIDGE.y) > 30) wet++;
      for (const t of s.front!.ours) if (t.hp > 0 && (t.along === undefined || t.along >= 0) && isInWater(t.x, t.y) && Math.hypot(t.x - BRIDGE.x, t.y - BRIDGE.y) > 30) wet++;
      if (s.time < next) continue;
      next += STAND_IN_S;
      const v = s.vehicles.find(q => q.hp > 0 && q.stretch !== undefined);
      if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
    }
    return { out, time: s.time, counterAt, widened, wet };
  }

  it('crosses by the bridge, widens to both banks’ stretches, and is won; no tank in the water; the same every run', () => {
    const one = play();
    expect(one.out).toBe('won');
    expect(one.counterAt).toBeGreaterThan(2 * MINUTE);
    expect(one.widened).toEqual([true, true, true]);
    expect(one.wet).toBe(0);
    expect(play()).toEqual(one);
  });

  it('is a trial mission on the big table', () => {
    expect(CHAPTER_OF['front-crossing']!.id).toBe('front');
    expect((m as { patch?: string }).patch).toBe('patch-geisa-wide');
  });
});
