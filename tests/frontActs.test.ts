/**
 * The video game's tests: front missions in acts (src/rules/front.ts changeAct; the build plan 2's A3), on front-3
 * (FARM as "hold, then advance", src/missions/front/m3.json): the act changes at its time and the picture's view says
 * which act is played and when the next begins; the mission is never won before its last act; a forecast's copy
 * carries the act; the columns go on from the new act's own waves, whose rows repeat; our reserve comes as two
 * platoons at once, to different stretches; and front-3 is a trial mission that is lost when left alone.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { cloneBattle, isCounter, isTogether, waveRow } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { frontViewOf } from '../src/rules/front';
import { frameOf } from '../src/rules/frontFrame';
import { loadMission } from '../src/rules/dataFiles';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-3']!, HOLD_S = m.acts![0]!.until!.t!, second = m.acts![1]!;
const start = () => startMission(graph, B, m, undefined, [], area);

describe('a front mission in acts', () => {
  it('changes act at its time, and the view says which act is played and when the next begins', () => {
    const { battle: s, balance: b } = start();
    runFor(s, b, HOLD_S - 1);
    expect(frontViewOf(s)!.act).toEqual({ n: 0, of: 2, goal: 'hold', next: HOLD_S });
    expect(s.front!.ours.some(t => t.id.startsWith('p'))).toBe(false);
    runFor(s, b, 2);
    expect(frontViewOf(s)!.act).toEqual({ n: 1, of: 2, goal: 'advance' });
    // A forecast's copy carries the act.
    expect(cloneBattle(s).front!.act).toBe(1);
    // Our reserve is on its road at once: two platoons, one move.
    const reserve = s.front!.ours.filter(t => t.id.startsWith('p'));
    expect(reserve.length).toBe(second.arrive!.tanks * second.arrive!.platoons!);
    expect(new Set(reserve.map(t => t.move))).toEqual(new Set([0]));
    runFor(s, b, 90);
    expect(s.front!.joins.p0).toBeDefined();
    expect(s.front!.joins.p1).toBeDefined();
    expect(s.front!.joins.p1).not.toBe(s.front!.joins.p0);
  });

  it('is never won before its last act', () => {
    const { battle: s, balance: b } = start(), top = frameOf(b.front!).length;
    s.front!.line = s.front!.line.map(() => top);
    expect(outcomeOf(s, m)).toBeUndefined();
    s.front!.act = 1;
    expect(outcomeOf(s, m)).toBe('won');
  });

  it('goes on from the new act’s own waves, whose rows repeat', () => {
    const { battle: s, balance: b } = start(), w = b.waves!, own = m.waves.list.length, rows = own + second.waves!.list.length;
    expect(b.front!.acts!.map(a => a.wave)).toEqual([0, own]);
    expect(w.loopFrom).toBe(own);
    // (The first act's last wave sent, no column comes until the next act; then its first, so long after.)
    runFor(s, b, HOLD_S - 1);
    expect([s.sent, s.nextColumn]).toEqual([own, Infinity]);
    runFor(s, b, 2 + second.waves!.first);
    expect(s.sent).toBeGreaterThan(own);
    expect(s.vehicles.some(v => v.wave === own)).toBe(true);
    const list = second.waves!.list;
    expect(list.map((_, k) => [isCounter(w, own + k), isTogether(w, own + k)])).toEqual(list.map(q => [!!q.counter, !!q.with]));
    // Past the list the last act's rows come again, from its first.
    expect(list.map((_, k) => waveRow(w, rows + k, rows))).toEqual(list.map((_, k) => own + k));
    expect(list.map((_, k) => isCounter(w, rows + k))).toEqual(list.map(q => !!q.counter));
  });

  it('refuses acts that cannot be played: a last act that is not the advance, a first with its own waves', () => {
    expect(() => loadMission({ ...m, acts: [m.acts![0], { ...second, goal: 'hold' }] }, 'a test')).toThrow(/acts\[1\]\.goal/);
    expect(() => loadMission({ ...m, acts: [{ ...m.acts![0], waves: second.waves }, second] }, 'a test')).toThrow(/acts\[0\]\.waves/);
  });
});

describe('front-3, FARM as hold, then advance', () => {
  it('is a trial mission beside the original, with a pincer and a counter-attack column', () => {
    expect(CHAPTER_OF['front-3']!.id).toBe('front');
    expect(CHAPTERS.some(c => c.missions.includes('front-3'))).toBe(false);
    expect(MISSIONS['geisa-3']!.front).toBeUndefined();
    const waves = [...m.waves.list, ...second.waves!.list];
    expect(waves.some(q => q.with)).toBe(true);
    expect(waves.some(q => q.counter)).toBe(true);
  });

  it('is lost when left alone', () => {
    const { battle: s, balance: b } = start();
    for (let t = 0; t < 900 && !outcomeOf(s, m); t += 10) runFor(s, b, 10);
    expect(outcomeOf(s, m)).toBe('lost');
  });
});
