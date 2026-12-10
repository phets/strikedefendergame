/**
 * The video game's tests: the profiling scene (`profile-1`, src/missions/profile/m1.json; the owner, 2026-12-10: "a
 * dedicated mission with lots and lots of units and action ... for profiling"), pinned by its rules only: it loads, it
 * is busy with no player, it is the same battle every run (its director's calls are by the game's time alone,
 * src/game/profileDirector.ts), it has no outcome, and no list a player sees holds it.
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
import { loadMission } from '../src/rules/dataFiles';
import { stepBattle } from '../src/rules/step';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, MISSIONS, OUTER } from '../src/missions';
import { chapterOf, isTrial } from '../src/game/places';
import { aimAlong, createProfileDirector } from '../src/game/profileDirector';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985', m = MISSIONS['profile-1']!;
const read = (file: string): unknown => JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8'));
const graph = roadGraph((read('network.json') as { roads: never[] }).roads);
const area = makeArea(read('ground.json') as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
// (As the page plays it: with its patch's buildings and the area's houses, which the drop's teams land on.)
const buildings = (read('structures.json') as { patches: Record<string, never[]> }).patches['patch-geisa']!;
const houses = (read('houses.json') as { places: [number, number, number][] }).places;

/** The scene run `seconds` s with its director and no player, on a table of its own. */
function run(seconds: number): Battle {
  const { battle: s, balance: b } = startMission(graph, structuredClone(B), m, undefined, houses, area, buildings);
  const director = createProfileDirector(m.profiling!);
  for (let k = 0; k < seconds * STEPS_PER_SECOND; k++) { director.order(s, b); stepBattle(s, b); }
  return s;
}

/** The battle's state as one number (as tests/frontGolden.test.ts). */
function hashOf(s: Battle): string {
  const text = JSON.stringify({ ...s, cfg: undefined, routes: undefined, fleet: s.fleet.map(q => q.id), rng: s.rng.state }, (_, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v));
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
  return (h >>> 0).toString(16);
}

describe('the profiling scene, profile-1', () => {
  it('is in no list a player sees: a trial chapter of its own, off the sand table, never saved', () => {
    const c = chapterOf('profile-1')!;
    expect(c.id).toBe('profile');
    expect(isTrial(c)).toBe(true);
    expect(OUTER.chapters).not.toContain(c.id);
    expect(CHAPTERS.flatMap(q => q.missions)).not.toContain('profile-1');
    expect(c.pay).toEqual({ win: 0, star: 0, killShare: 0, unspentShare: 0 });
    expect(m.pay).toEqual({ win: 0, star: 0 });
  });

  it('is the same busy battle every run, with no player and no outcome', () => {
    const s = run(70), again = run(70);
    expect(hashOf(again)).toBe(hashOf(s));
    // Busy: some 3 times the busiest mission a player has (82 vehicles, HARZ 3 left alone), on four roads at once,
    // with every kind of call made, aircraft in the air and shot down, wrecks, and the drop's teams in their houses.
    const live = s.vehicles.filter(v => v.hp > 0);
    expect(s.vehicles.length + s.front!.ours.length).toBeGreaterThanOrEqual(240);
    expect(new Set(live.filter(v => !v.at && v.along > 0).map(v => v.route % 4)).size).toBe(4);
    expect(s.vehicles.length - live.length).toBeGreaterThanOrEqual(60);
    expect(s.flown).toBeGreaterThanOrEqual(20);
    expect(s.falls.length).toBeGreaterThanOrEqual(1);
    expect(s.units.length).toBeGreaterThanOrEqual(3);
    expect(s.fleet.map(a => a.template).sort()).toEqual(['buff', 'c130', 'heavy', 'hog', 'pig', 'viper']);
    expect(outcomeOf(s, m)).toBeUndefined();
  }, 60000);

  it('moves its camera along its path by the game’s time alone', () => {
    const keys = m.profiling!.camera, camera = { at: { x: 0, y: 0 }, az: 0, el: 0, dist: 0 };
    aimAlong(keys, -5, camera);
    expect(camera).toEqual({ at: { x: keys[0]!.at[0], y: keys[0]!.at[1] }, az: keys[0]!.az, el: keys[0]!.el, dist: keys[0]!.dist });
    aimAlong(keys, (keys[0]!.t + keys[1]!.t) / 2, camera);
    expect(camera.dist).toBeCloseTo((keys[0]!.dist + keys[1]!.dist) / 2);
    aimAlong(keys, 1e6, camera);
    expect(camera.dist).toBe(keys[keys.length - 1]!.dist);
  });

  it('fails a plan with a call laid on nothing the director knows', () => {
    expect(() => loadMission({ ...m, profiling: { ...m.profiling!, calls: [{ asset: 'hog', first: 1, every: 5, on: 'town' }] } }, 'a test')).toThrow(/profiling\.calls\[0\]\.on/);
  });
});
