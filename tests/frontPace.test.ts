/**
 * The video game's tests: the front mission's pace (src/missions/front/m1.json, src/balance.json frontRules; tuned
 * for the owner's first play, 2026-12-09), pinned loosely: a calm opening, our first platoon in the line in time, and
 * how the mission ends for a player who does nothing, a good one and a middling one. The player is a stand-in, not a
 * bot: it knocks out one of the enemy's line tanks every so many seconds, the most hurt on the stretch where we are
 * pushed back furthest. The ranges are wide on purpose: they catch a pace that has drifted, not a number retuned.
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
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
// (The mission as the page plays it: with its patch's buildings, which the tanks stand beside and drive round.)
const houses = Object.values((JSON.parse(readFileSync(`${DIR}/structures.json`, 'utf8')) as { patches: Record<string, never[]> }).patches)[0]!;
const m = MISSIONS['front-1']!, MINUTE = 60;

/** The enemy's line tank the stand-in knocks out: the most hurt on the stretch where we are pushed back furthest. */
function pickOf(s: Battle): Vehicle | undefined {
  let pick: Vehicle | undefined;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    const d = pick ? s.front!.line[v.stretch]! - s.front!.line[pick.stretch!]! : -1;
    if (d < 0 || (d === 0 && v.hp < pick!.hp)) pick = v;
  }
  return pick;
}

/** The mission played by the stand-in, a tank knocked out every `every` s (0: nothing done), for 20 minutes at most:
 * how it ended, when (s), our tanks in the line and the enemy's at 60 s, when our first platoon joined (s), and how
 * many of the enemy's vehicles gave up, cut off. */
function play(every: number) {
  const { battle: s, balance: b } = startMission(graph, B, m, undefined, [], area, houses);
  let out: ReturnType<typeof outcomeOf>, next = every, at60 = [0, 0], joined = 0;
  for (let k = 0; k < 20 * MINUTE * STEPS_PER_SECOND && !(out = outcomeOf(s, m)); k++) {
    stepBattle(s, b);
    if (k === 60 * STEPS_PER_SECOND) at60 = [s.front!.ours.filter(t => t.hp > 0 && t.stretch >= 0).length, s.vehicles.filter(v => v.hp > 0 && v.stretch !== undefined).length];
    if (!joined && s.front!.ours.some(t => t.id.startsWith('p0-') && t.stretch >= 0)) joined = s.time;
    if (!every || s.time < next) continue;
    next += every;
    const v = pickOf(s);
    if (v) { v.hp = 0; v.by = 'stand-in'; s.kills++; }
  }
  return { out, time: s.time, at60, joined, gaveUp: s.front!.gaveUp.length };
}

describe('the front mission’s pace', () => {
  it('opens calm, brings our first platoon in time, and is lost by an idle player between 5 and 7 minutes', () => {
    const idle = play(0);
    expect(idle.at60[0]).toBeGreaterThanOrEqual(15);
    expect(idle.at60[1]).toBeGreaterThanOrEqual(15);
    // (Joined: off its road. Its tanks peel off one after another, the first up to `stagger.peel` m sooner.)
    expect(idle.joined).toBeGreaterThan(55);
    expect(idle.joined).toBeLessThan(125);
    expect(idle.out).toBe('lost');
    expect(idle.time).toBeGreaterThan(4.5 * MINUTE);
    expect(idle.time).toBeLessThan(7.5 * MINUTE);
  });

  it('is won by good play between 5 and 10 minutes', () => {
    const good = play(12);
    expect(good.out).toBe('won');
    // (Sooner since the tanks bound, 2026-12-10: a stretch that goes forward no longer has all its tanks driving under fire.)
    expect(good.time).toBeGreaterThan(4.5 * MINUTE);
    expect(good.time).toBeLessThan(10.5 * MINUTE);
  });

  it('is decided for middling play by about a quarter of an hour', () => {
    let gaveUp = 0;
    for (const every of [30, 40]) {
      const middling = play(every);
      gaveUp += middling.gaveUp;
      expect(middling.out, `${every}`).toBeDefined();
      expect(middling.time, `${every}`).toBeLessThan(15.5 * MINUTE);
    }
    // (A rule that never fires in play does not exist for the player: a gap flowed through cuts a group off.)
    expect(gaveUp).toBeGreaterThan(0);
  });
});
