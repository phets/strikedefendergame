/**
 * The video game's tests: BORDER's attack called off (src/rules/frontCallOff.ts; the owner, 2026-12-21: "Mission 1 is
 * won unexpectedly ... columns heading towards the border but the game finishes"). Once the push is spent with the
 * line standing, no column and no refill is sent any more, every vehicle on a road turns back and leaves by its
 * entry, and the mission is won once the line has stood its while since: never with a column driving toward the
 * border.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import manifest from '../src/audio/voices/manifest.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { isFrontWon } from '../src/rules/front';
import { isCalledOff, isCallingOff, isLeft } from '../src/rules/frontCallOff';
import { holdLeftOf } from '../src/rules/frontReserve';
import { ATTACK_OVER_S } from '../src/game/radio/controller';
import { lastPushOf } from '../src/rules/frontSources';
import { placeAlong } from '../src/rules/road';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile, type River, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import type { StructureRow } from '../src/rules/buildings';
import { newRadioWatch, radioEvents } from '../src/game/radioEvents';
import { clipsFor } from '../src/audio/radioVoice';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const rivers = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: (River & { kind: string })[] }).lines.filter(l => l.kind === 'river');
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const rows = (JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, StructureRow[]> }).patches['patch-geisa-wide']!;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, rivers, {}, border);
const m = MISSIONS['geisa-hold']!;
/** Whether no vehicle of the enemy's is on a road in battle `s` (each knocked out, in his line, or gone). */
const isRoadClear = (s: Battle) => !s.vehicles.some(v => v.hp > 0 && !v.at && v.stretch === undefined && !isLeft(v));
const start = () => startMission(roadGraph(roads), B, m, undefined, [], area, rows);

/** Every column knocked out the moment it is on the map, and his line's tanks on a stretch the moment it gives (as
 * tests/frontSources.test.ts): the line never gives. The tanks driving up to fill his line are left alone. */
const clear = (s: Battle) => { for (const v of s.vehicles) if ((v.wave >= 0 && v.along >= 0 && !v.isTurned) || (v.at && v.stretch !== undefined && s.front!.flow[v.stretch]! < 0)) v.hp = 0; };

/** Battle played until the attack is called off (the push spent, the line standing). */
function untilCalledOff(): { s: Battle; b: Balance } {
  const { battle: s, balance: b } = start();
  const last = lastPushOf(b.waves);
  while (!isCalledOff(s) && s.time < 1200) { stepBattle(s, b); clear(s); expect(isFrontWon(s)).toBe(false); }
  expect(isCalledOff(s)).toBe(true);
  expect(s.sent).toBeGreaterThan(last);
  return { s, b };
}

describe('BORDER’s attack called off', () => {
  it('is a push front’s only', () => {
    expect(isCallingOff(start().battle)).toBe(true);
  });

  it('sends no column and no refill once called off, and turns back every vehicle on a road', () => {
    const { s, b } = untilCalledOff();
    const onRoad = s.vehicles.filter(v => v.hp > 0 && !v.at && v.stretch === undefined);
    // (His refills were on the roads: they turn back too.)
    expect(onRoad.length).toBeGreaterThan(0);
    for (const v of onRoad) expect(v.isTurned).toBe(true);
    expect(s.nextColumn).toBe(Infinity);
    const sent = s.sent, count = s.vehicles.length;
    // (His line's tanks knocked out now are replaced by nobody.)
    for (const v of s.vehicles) if (v.at && v.stretch !== undefined) { v.hp = 0; break; }
    for (let t = 0; t < 120 / 0.02; t++) stepBattle(s, b);
    expect(s.sent).toBe(sent);
    expect(s.vehicles.length).toBe(count);
  });

  it('drives the turned vehicles back down their roads, facing the way they came, until they leave by their entry', () => {
    const { s, b } = untilCalledOff();
    const turned = s.vehicles.filter(v => v.isTurned && v.hp > 0 && v.along > 0);
    expect(turned.length).toBeGreaterThan(0);
    const v = turned[0]!, was = v.along, road = placeAlong(s.routes[v.route]!, v.along).heading;
    expect(Math.cos(vehiclePlace(s, v).heading - road)).toBeCloseTo(-1, 5);
    for (let t = 0; t < 5 / 0.02; t++) stepBattle(s, b);
    expect(v.along).toBeLessThan(was);
    while (!isRoadClear(s) && s.time < 3000) stepBattle(s, b);
    expect(isRoadClear(s)).toBe(true);
    for (const q of turned) if (q.hp > 0) { expect(isLeft(q)).toBe(true); expect(q.stretch).toBeUndefined(); }
  });

  it('is won its while after the call-off, with every vehicle still on a road driving away from the border', () => {
    const { s, b } = untilCalledOff();
    const at = s.time, stand = b.front!.hold.stand;
    while (!isFrontWon(s) && s.time < at + 600) {
      stepBattle(s, b); clear(s);
      for (const v of s.vehicles) if (v.hp > 0 && !v.at && v.stretch === undefined && v.along >= 0) expect(v.isTurned).toBe(true);
    }
    expect(isFrontWon(s)).toBe(true);
    expect(s.time - at).toBeGreaterThanOrEqual(stand - 0.1);
  });

  it('has the controller say it once, and the attack over once just before the win, each with its line in the manifest', () => {
    const { battle: s, balance: b } = start();
    const w = newRadioWatch(s), said: string[] = [];
    let overAt = -1;
    while (!isFrontWon(s) && s.time < 1500) {
      stepBattle(s, b); clear(s);
      for (const e of radioEvents(w, s, b, m)) if (e.is === 'calledOff' || e.is === 'attackOver') { said.push(e.is); if (e.is === 'attackOver') overAt = s.time; }
    }
    expect(isFrontWon(s)).toBe(true);
    expect(holdLeftOf(s)).toBe(0);
    expect(said).toEqual(['calledOff', 'attackOver']);
    expect(s.time - overAt).toBeGreaterThan(ATTACK_OVER_S - 1);
    const has = (f: string) => manifest.clips.some(c => c.file === f);
    for (const is of said) expect(clipsFor({ t: 0, priority: 1, by: 'control', is }, m.id, has).length, is).toBe(1);
  });
});
