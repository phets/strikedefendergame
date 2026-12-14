/**
 * The video game's tests: the hold (src/rules/frontReserve.ts), on the try-out mission front-hold's real ground: the
 * enemy's reserve is a finite list held back out of play and his columns are taken from it; the mission is not won while any of
 * it remains, is won once it is spent and every stretch still stands, is lost as every front mission when left alone,
 * and is the same battle every run.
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
import { outcomeOf, startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { isHoldWon, isReserveSpent, watchHold } from '../src/rules/frontReserve';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTER_OF, CHAPTERS, MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-hold']!, RESERVE = m.front!.reserve!.mix.length, HOLD = B.frontRules!.hold, MINUTE = 60;

const start = () => startMission(graph, B, m, undefined, [], area, houses);
const left = (s: Battle) => s.front!.reserve!.length;

/** The mission played for 15 minutes at most by a stand-in that knocks out one of the enemy's line tanks every
 * `every` s (0: nothing done): how it ended and when, s. */
function play(every: number): { out: ReturnType<typeof outcomeOf>; time: number; spentAt: number } {
  const { battle: s, balance: b } = start();
  let out: ReturnType<typeof outcomeOf>, next = every, spentAt = 0;
  for (let k = 0; k < 15 * MINUTE * STEPS_PER_SECOND && !(out = outcomeOf(s, m)); k++) {
    stepBattle(s, b);
    if (!spentAt && isReserveSpent(s)) spentAt = s.time;
    if (!every || s.time < next) continue;
    next += every;
    const v = s.vehicles.find(q => q.hp > 0 && q.stretch !== undefined);
    if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
  }
  return { out, time: s.time, spentAt };
}

describe('the hold: the enemy’s reserve in view', () => {
  it('puts none of the reserve on the table at the start: no park (the owner, 2026-12-11)', () => {
    const { battle: s } = start();
    expect(left(s)).toBe(RESERVE);
    expect(s.vehicles.some(v => v.id.startsWith('r'))).toBe(false);
  });

  it('takes every column from the reserve, driving in by its road from the table’s edge, never more than it holds', () => {
    const { battle: s, balance: b } = start();
    runFor(s, b, m.waves.first + 5);
    const first = s.vehicles.filter(v => v.wave === 0);
    expect(first).toHaveLength(m.waves.list[0]!.mix.length);
    // (From the table's edge by its road, five seconds' drive at the most: off it only to join the line, whose
    // stand-off, src/rules/frontFrame.ts standOffOf, puts it near that edge here.)
    expect(first.every(v => v.id.startsWith('r0-') && (v.at === undefined || v.stretch !== undefined) && v.along <= 5 * b.column.speed)).toBe(true);
    expect(left(s)).toBe(RESERVE - first.length);
    // (Several columns of three by 4:45; no vehicle is ever made for a column: the enemy is his line and his reserve.)
    runFor(s, b, 4 * MINUTE);
    expect(s.sent).toBeGreaterThanOrEqual(3);
    expect(s.vehicles.filter(v => /^c\d/.test(v.id))).toHaveLength(0);
    expect(left(s)).toBe(RESERVE - s.sent * 3);
  });
});

describe('the hold: how it ends', () => {
  it('is not won while any of the reserve remains, though every stretch stands and the enemy’s line is gone', () => {
    const { battle: s, balance: b } = start();
    for (const v of s.vehicles) if (v.stretch !== undefined) v.hp = 0;
    runFor(s, b, m.waves.first - 5);
    expect(left(s)).toBe(RESERVE);
    expect(s.front!.stoodAt).toBeUndefined();
    expect(outcomeOf(s, m)).toBeUndefined();
  });

  it('counts a stretch as standing no further than the slack behind its start, for the whole stand', () => {
    const { battle: s, balance: b } = start(), f = b.front!, front = s.front!, at = m.front!.ours.at as number;
    for (const v of s.vehicles) v.hp = 0;
    front.reserve = [];
    front.line[1] = at - HOLD.slack - 1;
    watchHold(s, f, front);
    expect(front.stoodAt).toBeUndefined();
    front.line[1] = at - HOLD.slack + 1;
    watchHold(s, f, front);
    expect(front.stoodAt).toBe(s.time);
    s.time += HOLD.stand - 1;
    expect(isHoldWon(s)).toBe(false);
    // (A stretch going back does not stand: the count begins again.)
    front.flow[2] = -1;
    watchHold(s, f, front);
    expect(front.stoodAt).toBeUndefined();
    front.flow[2] = 0;
    watchHold(s, f, front);
    s.time += HOLD.stand;
    expect(isHoldWon(s)).toBe(true);
    expect(outcomeOf(s, m)).toBe('won');
  });

  it('is won by a player who keeps the line once the reserve is spent, the same every run, and lost when left alone', () => {
    // (Every 18 s, not 20 as before the stand-off, 2026-12-14: his columns no longer drive through our line's fire to
    // reach his, so more of them stand in it, and standing tanks trade fire slowly; the player's calls make up the difference.)
    const held = play(18), again = play(18), idle = play(0);
    expect(held.out).toBe('won');
    // (Its last column leaves near 7:40; the win comes the stand after the line last gave way, never before.)
    expect(held.spentAt).toBeGreaterThan(m.waves.first + 5 * m.waves.every);
    expect(held.time).toBeGreaterThanOrEqual(held.spentAt + HOLD.stand - 1);
    expect(held.time).toBeLessThan(11 * MINUTE);
    expect(again).toEqual(held);
    expect(idle.out).toBe('lost');
  });

  it('is a trial mission, opened by its address only', () => {
    expect(CHAPTER_OF['front-hold']!.id).toBe('front');
    expect(CHAPTERS.some(c => c.missions.includes('front-hold'))).toBe(false);
  });
});
