/**
 * The video game's tests: the front's pincers (src/rules/frontArrive.ts; the build plan 2's A2), on front-1's ground
 * with a second road: waves sent together come at once, each on its own road, and feed different stretches; a column
 * that chooses counts the columns still on their roads; each arriving column's cue has the marks' shape; and front-1
 * and front-2, which have no pincer, step exactly as before (their whole state pinned by a hash taken on main).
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
import { startMission, type Mission } from '../src/rules/mission';
import { columnCuesOf, turnOf } from '../src/rules/frontArrive';
import { loadMission } from '../src/rules/dataFiles';
import type { ColumnCue } from '../src/ui/columnCues';
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { runFor } from './support/battle';

const B = balance as unknown as Balance;
const groundOf = (dir: string) => ({ graph: roadGraph(JSON.parse(readFileSync(`areas/${dir}/network.json`, 'utf8')).roads), area: makeArea(JSON.parse(readFileSync(`areas/${dir}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`areas/${dir}/ground.bin`))) });
const GEISA = groundOf('pointalpha-1985'), m = MISSIONS['front-1']!;
const T72 = ['t72', 't72', 't72'];

/** front-1 with a second road (a track from the north-east), its lines held still and level, no platoon of ours, every column
 * choosing its stretch as soon as it is on the map, and the waves `list`. */
function twoRoads(list: Mission['waves']['list']): Mission {
  const ours = { ...m.front!.ours, arrive: { ...m.front!.ours.arrive!, first: 1e9 } };
  return { ...m, entries: { ...m.entries, north: [2154, -3942] }, waves: { ...m.waves, first: 1, list },
    front: { ...m.front!, ours, move: { ...B.frontRules!.move, step: 0, max: 1e-9, free: 1e-9 }, join: { choose: 1e5, leave: B.frontRules!.join.leave } } };
}

/** The battle's state as one number (as tests/frontGolden.test.ts). */
function hashOf(s: Battle): string {
  const text = JSON.stringify({ ...s, cfg: undefined, routes: undefined, fleet: s.fleet.map(q => q.id), rng: s.rng.state }, (_, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v));
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
  return (h >>> 0).toString(16);
}

describe('the front’s pincers', () => {
  it('sends the waves of one move together, each on its own road, to different stretches', () => {
    const { battle: s, balance: b } = startMission(GEISA.graph, B, twoRoads([{ entry: 'east', mix: T72 }, { entry: 'north', mix: T72, with: true }, { entry: 'east', mix: T72 }]), undefined, [], GEISA.area);
    runFor(s, b, 3);
    expect(s.sent).toBe(2);
    const [a, c] = [s.vehicles.find(v => v.wave === 0)!, s.vehicles.find(v => v.wave === 1)!];
    expect(a.route).not.toBe(c.route);
    // (Level lines, the same tanks on every stretch: alone, both would take the same one.)
    const joins = s.front!.joins;
    expect(joins.e0).toBeDefined();
    expect(joins.e1).toBeDefined();
    expect(joins.e1).not.toBe(joins.e0);
    // Their cues: the marks' shape, a pincer each, one move, each ending at its own stretch's enemy line.
    const cues: ColumnCue[] = columnCuesOf(s);
    expect(cues.map(q => [q.kind, q.move, q.stretch])).toEqual([['pincer', 'm0', joins.e0], ['pincer', 'm0', joins.e1]]);
    expect(cues.map(q => q.to)).toEqual([turnOf(s, 0), turnOf(s, 1)]);
    for (const q of cues) expect(Math.hypot(q.to.x - q.from.x, q.to.y - q.from.y)).toBeGreaterThan(100);
    // The wave after the move comes at its own time, alone: a join.
    runFor(s, b, m.waves.every);
    expect(s.sent).toBe(3);
    expect(columnCuesOf(s).find(q => q.stretch === s.front!.joins.e2 && q.kind === 'join' && q.move === undefined)).toBeDefined();
  });

  it('a column that chooses counts the columns still on their roads', () => {
    const { battle: s, balance: b } = startMission(GEISA.graph, B, twoRoads([{ entry: 'east', mix: T72 }, { entry: 'north', mix: T72, before: 1 }]), undefined, [], GEISA.area);
    runFor(s, b, 4);
    expect(s.vehicles.filter(v => v.wave >= 0 && v.at).length).toBe(0);
    expect([s.front!.joins.e0, s.front!.joins.e1]).toEqual([0, 1]);
    expect(columnCuesOf(s).map(q => q.kind)).toEqual(['join', 'join']);
  });

  it('refuses a first wave sent with the one before it', () => {
    expect(() => loadMission({ ...m, waves: { ...m.waves, list: [{ entry: 'east', mix: T72, with: true }] } }, 'a test')).toThrow(/waves\.list\[0\]\.with/);
  });
});

describe('the front missions without a pincer, re-pinned after giving up was removed, for the HOG’s one charge and for the enemy’s stand-off (2026-12-14)', () => {
  it.each([['front-1', 'pointalpha-1985', '18c8931f'], ['front-2', 'luebeck-1985', '20c42438']])('%s steps to the same state', (id, dir, hash) => {
    const { graph, area } = dir === 'pointalpha-1985' ? GEISA : groundOf(dir);
    const { balance: b, battle: s } = startMission(graph, B, MISSIONS[id]!, undefined, [], area);
    runFor(s, b, 400);
    expect(hashOf(s)).toBe(hash);
  });
});
