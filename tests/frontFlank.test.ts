/**
 * The video game's tests: the front's open flank (src/rules/frontFlank.ts), on the try-out mission front-flank's real
 * ground: a flank column stands beyond the strip's open side, round the end of our line, facing into the strip and
 * counted on the edge stretch; left alone it turns the flank (the edge stretch is the first driven back onto our
 * edge), which a player who deals with it prevents; the enemy's group on the edge stretch is not cut off on its open
 * side; and a flank column needs the front's open flank in the mission's file.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle, Vehicle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { loadMission } from '../src/rules/dataFiles';
import { acrossOf, depthOf, frameOf, leftOf } from '../src/rules/frontFrame';
import { flankFacing } from '../src/rules/frontFlank';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTER_OF, CHAPTERS, MISSIONS } from '../src/missions';
import file from '../src/missions/front/flank.json';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-flank']!, MINUTE = 60;

const start = () => startMission(graph, B, m, undefined, [], area, houses);
const flankers = (s: Battle): Vehicle[] => s.vehicles.filter(v => v.flank && v.hp > 0);

/** The mission played for 15 minutes at most; `isDealtWith`: every 20 s a stand-in knocks out in turn one vehicle of
 * the flank columns (on its road on the map, or standing round our corner) and one of the enemy's line. How it ended,
 * and the stretch that was first driven back onto our edge (-1: none). */
function play(isDealtWith: boolean): { out: ReturnType<typeof outcomeOf>; time: number; first: number } {
  const { battle: s, balance: b } = start(), waves = b.waves!;
  let out: ReturnType<typeof outcomeOf>, next = 20, n = 0, first = -1;
  for (let k = 0; k < 15 * MINUTE * STEPS_PER_SECOND && !(out = outcomeOf(s, m)); k++) {
    stepBattle(s, b);
    if (first < 0) first = s.front!.line.findIndex(d => d <= 0.5);
    if (!isDealtWith || s.time < next) continue;
    next += 20;
    const inLine = s.vehicles.find(q => q.hp > 0 && q.stretch !== undefined && !q.flank);
    const v = (n++ % 2 ? undefined : s.vehicles.find(q => q.hp > 0 && (q.flank || (q.wave >= 0 && !q.at && q.along > 0 && !!waves.flank?.[q.wave % waves.flank.length])))) ?? inLine;
    if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
  }
  return { out, time: s.time, first };
}

describe('the open flank', () => {
  it('stands a flank column beyond the strip’s open side, round our line’s end, facing into the strip', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f);
    runFor(s, b, 2 * MINUTE + 20);
    const there = flankers(s).filter(v => !v.path);
    expect(there.length).toBeGreaterThanOrEqual(2);
    for (const v of there) {
      // (Left of the leftmost stretch, about the mission's `off` out; no further from our line's end than a gap.)
      expect(acrossOf(f, q, v.at!.x, v.at!.y)).toBeLessThan(leftOf(f, 0) - 50);
      expect(Math.abs(depthOf(f, q, v.at!.x, v.at!.y) - s.front!.line[0]!)).toBeLessThan(f.theirs.gap + f.spots.back);
      expect(v.stretch).toBe(0);
      expect(Math.cos(v.facing! - flankFacing(f, q))).toBeGreaterThan(0.9);
    }
  });

  it('is turned when left alone, and holds for a player who deals with the flank and the line; the same every run', () => {
    const idle = play(false), held = play(true), again = play(true);
    expect(idle.out).toBe('lost');
    // (The line is rolled up from its open side: the edge stretch is the first on our edge.)
    expect(idle.first).toBe(0);
    expect(held.out).toBe('won');
    expect(again).toEqual(held);
  });

  it('never cuts off the enemy’s group on the edge stretch from its open side', () => {
    const { battle: s, balance: b } = start(), front = s.front!;
    // (Our line beside it stands a gap past it: on a closed strip its group would give up at once.)
    front.line[1] = front.line[0]! + b.front!.theirs.gap + 5;
    stepBattle(s, b);
    expect(front.gaveUp).toHaveLength(0);
    const closed = startMission(graph, B, { ...m, front: { ...m.front!, flank: undefined } } as typeof m, undefined, [], area, houses);
    closed.battle.front!.line[1] = closed.battle.front!.line[0]! + closed.balance.front!.theirs.gap + 5;
    stepBattle(closed.battle, closed.balance);
    expect(closed.battle.front!.gaveUp.length).toBeGreaterThan(0);
  });

  it('refuses a flank column in a mission whose front has no open flank', () => {
    expect(() => loadMission({ ...file, front: { ...file.front, flank: undefined } }, 'flank.json')).toThrow(/flank column needs the open flank/);
    expect(() => loadMission({ ...file, front: { ...file.front, flank: { side: 'up' } } }, 'flank.json')).toThrow(/front\.flank\.side/);
  });

  it('is a trial mission, opened by its address only', () => {
    expect(CHAPTER_OF['front-flank']!.id).toBe('front');
    expect(CHAPTERS.some(c => c.missions.includes('front-flank'))).toBe(false);
  });
});
